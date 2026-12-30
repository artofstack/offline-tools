// Offline Tools 설치 exe 의 런처. Windows 기본 .NET Framework 4 의 csc.exe 로 컴파일한다 (C# 5 문법만).
// exe 모양: [런처][payload.zip][manifest.json][zip 길이 u64][manifest 길이 u32]["OTSETUP1"]
// lib/setup.js 의 writeSetup 과 같은 모양을 읽는다.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Offline Tools Setup")]
[assembly: System.Reflection.AssemblyProduct("Offline Tools")]

namespace OfflineTools
{
    public class ToolEntry
    {
        public string id { get; set; }
        public string name { get; set; }
        public string description { get; set; }
        public string version { get; set; }
        public string tag { get; set; }
    }

    public class Manifest
    {
        public int format { get; set; }
        public string builtAt { get; set; }
        public List<ToolEntry> tools { get; set; }
    }

    public class Receipt
    {
        public string tag { get; set; }
        public string version { get; set; }
        public string installedAt { get; set; }
    }

    class Payload
    {
        const string Magic = "OTSETUP1";
        const int TrailerSize = 8 + 4 + 8;

        public readonly string ExePath;
        public readonly Manifest Manifest;
        readonly long zipStart;
        readonly long zipLength;

        Payload(string exePath, Manifest manifest, long zipStart, long zipLength)
        {
            ExePath = exePath;
            Manifest = manifest;
            this.zipStart = zipStart;
            this.zipLength = zipLength;
        }

        public static Payload Open(string exePath)
        {
            using (var file = File.OpenRead(exePath))
            using (var reader = new BinaryReader(file))
            {
                if (file.Length < TrailerSize) return null;
                file.Seek(-TrailerSize, SeekOrigin.End);
                long zipLength = reader.ReadInt64();
                int manifestLength = reader.ReadInt32();
                if (Encoding.ASCII.GetString(reader.ReadBytes(8)) != Magic) return null;
                long manifestStart = file.Length - TrailerSize - manifestLength;
                long zipStart = manifestStart - zipLength;
                if (manifestLength <= 0 || zipLength <= 0 || zipStart < 0) return null;
                file.Seek(manifestStart, SeekOrigin.Begin);
                var json = Encoding.UTF8.GetString(reader.ReadBytes(manifestLength));
                var manifest = new JavaScriptSerializer().Deserialize<Manifest>(json);
                if (manifest == null || manifest.format != 1 || manifest.tools == null) return null;
                return new Payload(exePath, manifest, zipStart, zipLength);
            }
        }

        // 도구 폴더(<dir>\<id>\...)를 모두 푼다.
        public void ExtractTo(string dir)
        {
            Directory.CreateDirectory(dir);
            var zip = Path.Combine(dir, "payload.zip");
            using (var source = File.OpenRead(ExePath))
            using (var target = File.Create(zip))
            {
                source.Seek(zipStart, SeekOrigin.Begin);
                var buffer = new byte[1 << 20];
                long left = zipLength;
                while (left > 0)
                {
                    int read = source.Read(buffer, 0, (int)Math.Min(buffer.Length, left));
                    if (read <= 0) throw new IOException("설치 파일이 중간에 잘렸습니다. 다시 복사하세요.");
                    target.Write(buffer, 0, read);
                    left -= read;
                }
            }
            ZipFile.ExtractToDirectory(zip, Path.Combine(dir, "tools"));
            File.Delete(zip);
        }
    }

    // 이 런처로 설치한 도구의 기록. 런처 밖에서 설치한 도구는 모른다.
    static class Receipts
    {
        static readonly string FilePath = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Offline Tools", "installed.json");

        public static Dictionary<string, Receipt> Load()
        {
            try
            {
                var map = new JavaScriptSerializer().Deserialize<Dictionary<string, Receipt>>(File.ReadAllText(FilePath, Encoding.UTF8));
                if (map != null) return map;
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
            return new Dictionary<string, Receipt>();
        }

        public static void Save(Dictionary<string, Receipt> map)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath));
            var tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, new JavaScriptSerializer().Serialize(map), new UTF8Encoding(false));
            if (File.Exists(FilePath)) File.Replace(tmp, FilePath, null);
            else File.Move(tmp, FilePath);
        }
    }

    enum ToolState { NotInstalled, Update, Current }

    class SetupForm : Form
    {
        static readonly Regex Ansi = new Regex("\x1b\\[[0-9;?]*[A-Za-z]");
        static readonly string PowerShell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");

        readonly Payload payload;
        readonly Dictionary<string, Receipt> receipts;
        readonly string workDir = Path.Combine(Path.GetTempPath(), "offline-tools-setup-" + Process.GetCurrentProcess().Id);
        readonly float scale;

        readonly ListView list = new ListView();
        readonly Label desc = new Label();
        readonly TextBox log = new TextBox();
        readonly Label status = new Label();
        readonly Button install = new Button();
        readonly Button close = new Button();
        bool running;
        bool extracted;

        public SetupForm(Payload payload)
        {
            this.payload = payload;
            receipts = Receipts.Load();
            using (var g = CreateGraphics()) scale = g.DpiX / 96f;

            Text = "Offline Tools 설치";
            Font = new Font("Malgun Gothic", 9f);
            AutoScaleMode = AutoScaleMode.None;
            ClientSize = Px(720, 520);
            MinimumSize = Px(560, 400);
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            var header = new Label
            {
                Dock = DockStyle.Top,
                Height = S(44),
                Padding = new Padding(S(12), S(10), S(12), 0),
                Text = "설치하거나 업데이트할 도구를 고르고 [설치 / 업데이트] 를 누르세요. 관리자 권한은 필요 없습니다.\n이 파일을 만든 날: " + payload.Manifest.builtAt,
            };

            list.Dock = DockStyle.Top;
            list.Height = S(150);
            list.View = View.Details;
            list.CheckBoxes = true;
            list.FullRowSelect = true;
            list.HideSelection = false;
            list.MultiSelect = false;
            list.Columns.Add("도구", S(150));
            list.Columns.Add("설치된 버전", S(200));
            list.Columns.Add("이 파일의 버전", S(200));
            list.Columns.Add("상태", S(110));
            foreach (var tool in payload.Manifest.tools)
            {
                var item = new ListViewItem(new[] { tool.name, "", tool.version, "" }) { Tag = tool };
                list.Items.Add(item);
                ShowState(item);
                item.Checked = State(tool) == ToolState.Update;
            }
            list.ItemChecked += delegate { UpdateButtons(); };
            list.SelectedIndexChanged += delegate
            {
                desc.Text = list.SelectedItems.Count > 0 ? ((ToolEntry)list.SelectedItems[0].Tag).description : "";
            };

            desc.Dock = DockStyle.Top;
            desc.Height = S(40);
            desc.Padding = new Padding(S(12), S(6), S(12), 0);
            desc.ForeColor = SystemColors.GrayText;

            log.Dock = DockStyle.Fill;
            log.Multiline = true;
            log.ReadOnly = true;
            log.ScrollBars = ScrollBars.Vertical;
            log.Font = new Font("Consolas", 9f);
            log.BackColor = SystemColors.Window;

            var bottom = new Panel { Dock = DockStyle.Bottom, Height = S(48), Padding = new Padding(S(12), S(10), S(12), S(10)) };
            close.Text = "닫기";
            close.Dock = DockStyle.Right;
            close.Width = S(90);
            close.Click += delegate { Close(); };
            install.Text = "설치 / 업데이트";
            install.Dock = DockStyle.Right;
            install.Width = S(130);
            install.Click += delegate { StartInstall(); };
            status.Dock = DockStyle.Fill;
            status.TextAlign = ContentAlignment.MiddleLeft;
            bottom.Controls.Add(status);
            bottom.Controls.Add(new Panel { Dock = DockStyle.Right, Width = S(8) });
            bottom.Controls.Add(install);
            bottom.Controls.Add(new Panel { Dock = DockStyle.Right, Width = S(8) });
            bottom.Controls.Add(close);

            var logPanel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(S(12), 0, S(12), 0) };
            logPanel.Controls.Add(log);
            var listPanel = new Panel { Dock = DockStyle.Top, Height = S(150), Padding = new Padding(S(12), 0, S(12), 0) };
            listPanel.Controls.Add(list);
            list.Dock = DockStyle.Fill;

            Controls.Add(logPanel);
            Controls.Add(desc);
            Controls.Add(listPanel);
            Controls.Add(header);
            Controls.Add(bottom);

            if (list.Items.Count > 0) list.Items[0].Selected = true;
            UpdateButtons();
            FormClosing += (s, e) =>
            {
                if (running) e.Cancel = MessageBox.Show(this, "설치 중입니다. 정말 닫을까요?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes;
            };
            FormClosed += delegate
            {
                try { if (Directory.Exists(workDir)) Directory.Delete(workDir, true); } catch { }
            };
        }

        int S(int px) { return (int)Math.Round(px * scale); }
        Size Px(int w, int h) { return new Size(S(w), S(h)); }

        ToolState State(ToolEntry tool)
        {
            Receipt r;
            if (!receipts.TryGetValue(tool.id, out r)) return ToolState.NotInstalled;
            return r.tag == tool.tag ? ToolState.Current : ToolState.Update;
        }

        void ShowState(ListViewItem item)
        {
            var tool = (ToolEntry)item.Tag;
            Receipt r;
            item.SubItems[1].Text = receipts.TryGetValue(tool.id, out r) ? r.version : "설치 기록 없음";
            var state = State(tool);
            item.SubItems[3].Text = state == ToolState.Current ? "최신" : state == ToolState.Update ? "업데이트" : "새로 설치";
            item.ForeColor = state == ToolState.Current ? SystemColors.GrayText : SystemColors.WindowText;
        }

        void UpdateButtons()
        {
            install.Enabled = !running && list.CheckedItems.Count > 0;
            close.Enabled = !running;
            list.Enabled = !running;
            if (!running) status.Text = list.CheckedItems.Count > 0 ? list.CheckedItems.Count + "개 선택" : "도구를 하나 이상 고르세요";
        }

        void AppendLog(string line)
        {
            if (line == null) return;
            line = Ansi.Replace(line, "");
            if (InvokeRequired) { BeginInvoke(new Action<string>(AppendLog), line); return; }
            log.AppendText(line + Environment.NewLine);
        }

        void SetStatus(string text)
        {
            if (InvokeRequired) { BeginInvoke(new Action<string>(SetStatus), text); return; }
            status.Text = text;
        }

        void StartInstall()
        {
            var items = list.CheckedItems.Cast<ListViewItem>().ToList();
            running = true;
            UpdateButtons();
            log.Clear();
            new Thread(() => InstallAll(items)) { IsBackground = true }.Start();
        }

        void InstallAll(List<ListViewItem> items)
        {
            var failed = new List<string>();
            try
            {
                if (!extracted)
                {
                    SetStatus("파일 푸는 중…");
                    AppendLog("파일 푸는 중: " + workDir);
                    payload.ExtractTo(workDir);
                    extracted = true;
                }
                foreach (var item in items)
                {
                    var tool = (ToolEntry)item.Tag;
                    SetStatus(tool.name + " 설치 중…");
                    AppendLog("");
                    AppendLog("=== " + tool.name + " " + tool.version + " ===");
                    int code = RunInstaller(tool);
                    if (code == 0)
                    {
                        receipts[tool.id] = new Receipt { tag = tool.tag, version = tool.version, installedAt = DateTime.Now.ToString("yyyy-MM-dd HH:mm") };
                        Receipts.Save(receipts);
                        AppendLog("✓ " + tool.name + " 설치 완료");
                        BeginInvoke(new Action(() => { ShowState(item); item.Checked = false; }));
                    }
                    else
                    {
                        failed.Add(tool.name);
                        AppendLog("! " + tool.name + " 설치 실패 (종료 코드 " + code + "). 위 메시지를 확인하세요.");
                    }
                }
            }
            catch (Exception ex)
            {
                failed.Add("준비");
                AppendLog("! " + ex.Message);
            }
            BeginInvoke(new Action(() =>
            {
                running = false;
                UpdateButtons();
                status.Text = failed.Count == 0 ? "✓ 모두 끝났습니다" : "! 실패: " + string.Join(", ", failed);
                MessageBox.Show(this,
                    failed.Count == 0 ? "설치가 끝났습니다. 새로 연 터미널부터 PATH 가 반영됩니다." : "일부 설치에 실패했습니다: " + string.Join(", ", failed) + "\n로그를 확인하세요.",
                    Text, MessageBoxButtons.OK, failed.Count == 0 ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
            }));
        }

        int RunInstaller(ToolEntry tool)
        {
            var dir = Path.Combine(workDir, "tools", tool.id);
            var script = Path.Combine(dir, "install-offline.ps1");
            if (!File.Exists(script)) throw new FileNotFoundException("설치 스크립트가 없습니다: " + script);
            // 리다이렉트된 PowerShell 5.1 은 콘솔 코드 페이지(OEM)로 쓴다.
            var oem = Encoding.GetEncoding(CultureInfo.CurrentCulture.TextInfo.OEMCodePage);
            var psi = new ProcessStartInfo(PowerShell, "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\"")
            {
                WorkingDirectory = dir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = oem,
                StandardErrorEncoding = oem,
            };
            using (var p = new Process { StartInfo = psi })
            {
                p.OutputDataReceived += (s, e) => AppendLog(e.Data);
                p.ErrorDataReceived += (s, e) => AppendLog(e.Data);
                p.Start();
                p.StandardInput.Close();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                p.WaitForExit();
                return p.ExitCode;
            }
        }
    }

    static class Program
    {
        [DllImport("user32.dll")]
        static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main()
        {
            try { SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Payload payload = null;
            try { payload = Payload.Open(Application.ExecutablePath); }
            catch (Exception ex)
            {
                MessageBox.Show("설치 파일을 읽지 못했습니다: " + ex.Message, "Offline Tools 설치", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            if (payload == null)
            {
                MessageBox.Show("설치할 도구가 들어 있지 않거나 파일이 손상됐습니다. 다시 복사하세요.", "Offline Tools 설치", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            Application.Run(new SetupForm(payload));
        }
    }
}
