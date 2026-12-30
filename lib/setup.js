import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, link, mkdir, mkdtemp, open, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { download } from './http.js';
import { recordSetups } from './history.js';
import { listArchive, runFile, zipFolders } from './run.js';
import { assertSigner } from './signature.js';
import { parseRelease, tools } from './tools.js';

const MB = 1024 * 1024;
const TOKEN = /\{\{([^{}\s]+)\}\}/g;
// cmd 는 UTF-8 한글을 코드 페이지대로 깨뜨린다. .ps1 은 BOM 을 붙이면 PowerShell 5.1 도 제대로 읽는다.
const ASCII_ONLY = new Set(['.cmd', '.bat']);
const LAUNCHER_SRC = fileURLToPath(new URL('../launcher/Setup.cs', import.meta.url));
const ICON = fileURLToPath(new URL('../assets/icon.ico', import.meta.url));
const CSC = join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');

// 설치 exe 모양: [런처][payload.zip][manifest.json][zip 길이 u64][manifest 길이 u32]["OTSETUP1"].
// launcher/Setup.cs 의 Payload 가 같은 모양을 읽는다.
const MAGIC = 'OTSETUP1';
const TRAILER = 8 + 4 + 8;
const SETUP_PREFIX = 'offline-tools-setup-';
// 파일 이름이 배포 기록의 키라서 초까지 넣는다. 분까지만 넣으면 1분 안에 두 번 만들 때 앞의 exe 를 덮어쓴다.
// 2026-11-06 16:07:05 → offline-tools-setup-2026-11-06-160705.exe
const setupName = (builtAt) => `${SETUP_PREFIX}${builtAt.replace(' ', '-').replaceAll(':', '')}.exe`;
const isSetupName = (name) => name.startsWith(SETUP_PREFIX) && name.endsWith('.exe');
// 저장 위치에는 만든 날짜별 폴더를 둔다. → <저장 위치>/2026-11-06/offline-tools-setup-2026-11-06-160705.exe
const DAY_DIR = /^\d{4}-\d{2}-\d{2}$/;
const setupPath = (outDir, builtAt) => join(outDir, builtAt.slice(0, 10), setupName(builtAt));
// exe 를 만들 때마다 만든 지 이만큼 지난 exe 를 지운다.
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

const today = () => new Date().toLocaleDateString('sv-SE');
const now = () => new Date().toLocaleString('sv-SE').slice(0, 19);

// 설치 exe 뒤에 붙인 manifest 를 읽는다. 모양이 맞지 않으면 null.
export async function readSetupManifest(path) {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    if (size < TRAILER) return null;
    const trailer = Buffer.alloc(TRAILER);
    await file.read(trailer, 0, TRAILER, size - TRAILER);
    if (trailer.toString('ascii', 12) !== MAGIC) return null;
    const length = trailer.readInt32LE(8);
    const json = Buffer.alloc(length);
    await file.read(json, 0, length, size - TRAILER - length);
    return JSON.parse(json.toString('utf8'));
  } finally {
    await file.close();
  }
}

async function readdirOrEmpty(dir) {
  try {
    return await readdir(dir);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return [];
    throw err;
  }
}

// exe 는 <저장 위치>/<YYYY-MM-DD>/ 에 있다.
async function listSetups(outDir) {
  const days = (await readdirOrEmpty(outDir)).filter((name) => DAY_DIR.test(name));
  const found = (await Promise.all(days.map(async (day) => (await readdirOrEmpty(join(outDir, day))).filter(isSetupName).map((name) => join(outDir, day, name))))).flat();
  const setups = await Promise.all(
    found.map(async (path) => {
      const [info, manifest] = await Promise.all([stat(path), readSetupManifest(path).catch(() => null)]);
      return manifest && { file: basename(path), path, size: info.size, builtAt: info.mtime.toISOString(), tools: manifest.tools };
    }),
  );
  return setups.filter(Boolean).sort((a, b) => b.builtAt.localeCompare(a.builtAt));
}

// 만든 지 일주일 지난 exe 를 지우고, 비게 된 날짜 폴더도 지운다. 지운 개수를 돌려준다.
// 우리가 만든 exe(manifest 가 있는 것)만 지운다. 실행 중이라 못 지운 exe 는 다음에 만들 때 다시 지운다.
async function removeOldSetups(outDir) {
  const cutoff = Date.now() - KEEP_MS;
  let removed = 0;
  for (const day of (await readdirOrEmpty(outDir)).filter((name) => DAY_DIR.test(name))) {
    const dir = join(outDir, day);
    for (const name of (await readdirOrEmpty(dir)).filter(isSetupName)) {
      const path = join(dir, name);
      try {
        if ((await stat(path)).mtimeMs >= cutoff || !(await readSetupManifest(path))) continue;
        await rm(path);
        removed++;
      } catch (err) {
        if (!['ENOENT', 'EBUSY', 'EPERM'].includes(err.code)) throw err;
      }
    }
    await rmdir(dir).catch(() => {});
  }
  return removed;
}

// 도구마다 마지막으로 배포한 버전(delivered)과 최신 버전을 견준다.
// new: 배포한 적 없음, outdated: 예전 버전을 배포함, current: 최신 버전을 배포함, unknown: 최신 버전 확인 실패.
function statusOf(release, delivered) {
  if (!release) return 'unknown';
  if (!delivered) return 'new';
  return delivered.tag === release.tag ? 'current' : 'outdated';
}

// exe 에 들어갈 크기. 받아 둔 파일이 있으면 그 크기, 없으면 latest() 가 알려 준 크기. 모르면 null.
async function sizeOf(tool, release, cacheDir) {
  let total = 0;
  for (const d of release.downloads) {
    const cached = await stat(join(cacheDir, tool.id, release.tag, d.file)).then((s) => s.size, () => d.size);
    if (cached == null) return null;
    total += cached;
  }
  return total;
}

export async function describeTools(outDir, cacheDir, historyFile) {
  const [releases, setups] = await Promise.all([
    Promise.all(
      tools.map((tool) =>
        Promise.resolve()
          .then(() => tool.latest())
          .then((release) => ({ release: parseRelease(tool, release) }), (err) => ({ error: err.message })),
      ),
    ),
    listSetups(outDir),
  ]);
  // 기록은 exe 가 지워져도 남으니, 지워진 exe 는 path 를 null 로 둔다.
  const builds = await recordSetups(historyFile, setups);
  const pathOf = new Map(setups.map((s) => [s.file, s.path]));
  const sizes = await Promise.all(tools.map((tool, i) => (releases[i].release ? sizeOf(tool, releases[i].release, cacheDir) : null)));
  return {
    outDir,
    generatedAt: new Date().toISOString(),
    setups,
    tools: tools.map((tool, i) => {
      const { id, name, description, platform, homepage } = tool;
      const history = builds.flatMap((b) => {
        const t = b.tools.find((x) => x.id === id);
        return t ? [{ version: t.version, tag: t.tag, builtAt: b.builtAt, file: b.file, path: pathOf.get(b.file) ?? null }] : [];
      });
      return { id, name, description, platform, homepage, size: sizes[i], ...releases[i], history, status: statusOf(releases[i].release, history[0]) };
    }),
  };
}

export function isSetupPath(path, outDir) {
  const day = dirname(resolve(path));
  return dirname(day) === resolve(outDir) && DAY_DIR.test(basename(day)) && isSetupName(basename(path));
}

function render(text, vars, name) {
  return text.replace(TOKEN, (_, key) => {
    if (!(key in vars)) throw new Error(`${name}: 채울 값이 없습니다 {{${key}}}`);
    return vars[key];
  });
}

// tools/<id>/bundle/ 의 파일을 {{값}} 을 채워 넣는다. 줄바꿈은 CRLF.
async function writeTemplates(tool, dir, vars) {
  for (const name of await readdir(tool.templateDir)) {
    const source = (await readFile(join(tool.templateDir, name), 'utf8')).replace(/^\uFEFF/, '');
    const text = render(source, vars, name).replace(/\r?\n/g, '\r\n');
    if (ASCII_ONLY.has(extname(name).toLowerCase())) {
      if (/[^\x00-\x7f]/.test(text)) throw new Error(`${name}: cmd 파일에는 영문(ASCII)만 쓸 수 있습니다`);
      await writeFile(join(dir, name), text, 'ascii');
    } else {
      await writeFile(join(dir, name), `\uFEFF${text}`, 'utf8');
    }
  }
}

function progress(report, file) {
  let shown = -1;
  return (received, total) => {
    const mb = Math.floor(received / MB);
    if (mb === shown) return;
    shown = mb;
    report(`${file} 받는 중 ${mb}${total ? ` / ${Math.ceil(total / MB)}` : ''}MB`);
  };
}

// latest() 가 signer 를 정한 파일은 그곳의 유효한 서명이 있어야 한다.
async function checkSigners(tool, release, dir, report) {
  for (const d of release.downloads.filter((x) => x.signer)) {
    report(`${tool.name} ${d.file} 서명 확인 중`);
    try {
      await assertSigner(join(dir, d.file), d.signer);
    } catch (err) {
      throw new Error(`${tool.name}: ${d.file} ${err.message}. 받은 파일을 지웠습니다`);
    }
  }
}

// 받은 파일은 <cache>/<id>/<tag>/ 에 둔다. 다 받고 검사까지 끝난 폴더만 .part 를 뗀다.
// 같은 버전으로 다시 만들 때는 받지 않는다. 예전 버전 폴더는 지운다.
async function cachedDownloads(tool, release, cacheDir, report) {
  const toolCache = join(cacheDir, tool.id);
  const dir = join(toolCache, release.tag);
  const hashesFile = join(dir, '.sha256.json');
  let cached = null;
  try {
    cached = JSON.parse(await readFile(hashesFile, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (cached) {
    report(`${tool.name} ${release.version} 받아 둔 파일 사용`);
    // 서명 검사를 넣기 전에 받아 둔 파일도 있으니 다시 확인한다. 통과하지 못하면 다시 받지 않고 버린다.
    try {
      await checkSigners(tool, release, dir, report);
    } catch (err) {
      await rm(dir, { recursive: true, force: true });
      throw err;
    }
    return { dir, hashes: cached };
  }
  const part = `${dir}.part`;
  await rm(part, { recursive: true, force: true });
  await mkdir(part, { recursive: true });
  const hashes = {};
  for (const d of release.downloads) {
    const got = await download(d.url, join(part, d.file), progress(report, d.file));
    if (d.sha256 && got !== d.sha256) throw new Error(`${tool.name}: ${d.file} 체크섬이 맞지 않습니다. 다시 만들어 보세요`);
    hashes[d.file] = got;
  }
  try {
    await checkSigners(tool, release, part, report);
  } catch (err) {
    await rm(part, { recursive: true, force: true });
    throw err;
  }
  report(`${tool.name} 받은 파일 확인 중`);
  await tool.check?.(part, { listArchive });
  await writeFile(join(part, '.sha256.json'), JSON.stringify(hashes));
  await rm(dir, { recursive: true, force: true });
  await rename(part, dir);
  for (const name of await readdir(toolCache)) {
    if (name !== release.tag) await rm(join(toolCache, name), { recursive: true, force: true });
  }
  return { dir, hashes };
}

// 캐시의 큰 파일은 복사 대신 하드 링크로 묶음 폴더에 넣는다. 드라이브가 다르면 복사한다.
async function linkOrCopy(from, to) {
  try {
    await link(from, to);
  } catch (err) {
    if (err.code !== 'EXDEV' && err.code !== 'EPERM') throw err;
    await copyFile(from, to);
  }
}

async function stageTool(tool, staging, cacheDir, report) {
  report(`${tool.name} 최신 버전 확인 중`);
  let release;
  try {
    release = parseRelease(tool, await tool.latest());
  } catch (err) {
    throw new Error(`${tool.name}: ${err.message}`);
  }
  const { dir: cached, hashes } = await cachedDownloads(tool, release, cacheDir, report);
  const dir = join(staging, tool.id);
  await mkdir(dir);
  // 링크한 파일에 템플릿을 쓰면 캐시 원본까지 바뀐다.
  const templates = new Set(await readdir(tool.templateDir));
  const clash = release.downloads.find((d) => templates.has(d.file));
  if (clash) throw new Error(`tools/${tool.id}: bundle/${clash.file} 이 받을 파일과 이름이 같습니다`);
  for (const d of release.downloads) await linkOrCopy(join(cached, d.file), join(dir, d.file));
  const shaVars = Object.fromEntries(Object.entries(hashes).map(([file, sha]) => [`SHA256:${file}`, sha]));
  await writeTemplates(tool, dir, { ...release.vars, ...shaVars, VERSION: release.version, TAG: release.tag, BUILT_AT: today() });
  const label = release.components.length > 1 ? release.components.map((c) => `${c.name} ${c.version}`).join(', ') : release.version;
  return { id: tool.id, name: tool.name, description: tool.description ?? '', version: label, tag: release.tag };
}

async function compileLauncher(out) {
  await runFile(CSC, [
    '-nologo',
    '-preferreduilang:en-US',
    '-target:winexe',
    '-platform:anycpu',
    '-optimize+',
    '-codepage:65001',
    `-win32icon:${ICON}`,
    '-r:System.IO.Compression.dll',
    '-r:System.IO.Compression.FileSystem.dll',
    '-r:System.Web.Extensions.dll',
    '-r:System.Windows.Forms.dll',
    '-r:System.Drawing.dll',
    `-out:${out}`,
    LAUNCHER_SRC,
  ]);
}

async function writeSetup(target, launcher, zip, manifest) {
  const json = Buffer.from(JSON.stringify(manifest), 'utf8');
  const trailer = Buffer.alloc(TRAILER);
  trailer.writeBigInt64LE(BigInt((await stat(zip)).size), 0);
  trailer.writeInt32LE(json.length, 8);
  trailer.write(MAGIC, 12, 'ascii');
  await pipeline(
    async function* concat() {
      yield* createReadStream(launcher);
      yield* createReadStream(zip);
      yield json;
      yield trailer;
    },
    createWriteStream(target),
  );
}

async function build(outDir, cacheDir, ids, report) {
  const chosen = tools.filter((t) => ids.includes(t.id));
  if (!chosen.length) throw new Error('exe 에 넣을 도구를 하나 이상 고르세요');
  const staging = await mkdtemp(join(tmpdir(), 'offline-tools-setup-'));
  try {
    const entries = [];
    for (const tool of chosen) entries.push(await stageTool(tool, staging, cacheDir, report));

    report('설치 프로그램 컴파일 중');
    const launcher = join(staging, 'launcher.exe');
    await compileLauncher(launcher);

    report('압축하는 중');
    const zip = join(staging, 'payload.zip');
    await zipFolders(zip, staging, entries.map((e) => e.id));

    report('exe 만드는 중');
    const builtAt = now();
    const target = setupPath(outDir, builtAt);
    await mkdir(dirname(target), { recursive: true });
    // 다 쓴 뒤에 이름을 바꾼다. 중간에 끊겨도 반쯤 쓴 exe 가 남지 않는다.
    try {
      await writeSetup(`${target}.part`, launcher, zip, { format: 1, builtAt, tools: entries });
      await rename(`${target}.part`, target);
    } catch (err) {
      await rm(`${target}.part`, { force: true });
      if (err.code === 'EPERM' || err.code === 'EBUSY') {
        throw new Error(`exe 파일이 잠겨 있어 저장하지 못했습니다. 잠시 뒤에 다시 만드세요: ${target}`);
      }
      throw err;
    }
    const { size } = await stat(target);
    let message = `설치 exe 를 만들었습니다 (${(size / MB).toFixed(1)}MB)`;
    // 정리에 실패해도 exe 는 이미 만들었으니 실패로 돌리지 않는다.
    try {
      const removed = await removeOldSetups(outDir);
      if (removed) message += ` · 일주일 지난 exe ${removed}개를 지웠습니다`;
    } catch (err) {
      message += ` · 예전 exe 정리 실패: ${err.message}`;
    }
    return { ok: true, path: target, message };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

let running = null;

export function buildSetup(outDir, cacheDir, ids, report) {
  running ??= build(outDir, cacheDir, ids, report)
    .catch((err) => ({ ok: false, message: err.message }))
    .finally(() => {
      running = null;
    });
  return running;
}
