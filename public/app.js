const api = window.offlineTools;
const MB = 1024 * 1024;
const SELECTED_KEY = 'offline-tools:selected';

// 상태는 도구마다 마지막으로 배포한 버전으로 정한다(lib/setup.js statusOf).
// label: 목록 오른쪽 칸에 쓰는 짧은 말, hint: 상세 화면의 설명(할 일이 없으면 없음).
const STATUS = {
  current: { tone: 'good', label: '✓ 배포함', hint: null },
  outdated: { tone: 'warning', label: '새 버전', hint: (t) => `배포한 exe 에는 ${t.history[0].version} 이 들어 있습니다. 업데이트 exe 를 만들면 새 버전이 들어갑니다.` },
  new: { tone: 'warning', label: '배포 안 함', hint: () => '아직 배포한 적이 없습니다. 업데이트 exe 를 만들면 들어갑니다.' },
  unknown: { tone: 'critical', label: '확인 실패', hint: () => '최신 버전을 확인하지 못했습니다.' },
};

// 배포할 것이 있는 상태. 처음에 체크돼 있다.
const PENDING = ['new', 'outdated'];
const GROUPS = [
  { title: '배포할 새 버전', statuses: PENDING },
  { title: '확인 실패', statuses: ['unknown'] },
  { title: '최신 버전 배포함', statuses: ['current'] },
];

const listEl = document.getElementById('tool-list');
const setupEl = document.getElementById('setup');
const summaryEl = document.getElementById('bundle-summary');
const detailEl = document.getElementById('detail');
const outDirEl = document.getElementById('out-dir');
const updatedEl = document.getElementById('updated');
const refreshBtn = document.getElementById('refresh');

let snapshot = null;
let selectedId = readSelected();
// exe 에 넣을 도구 id. 저장하지 않고, 새로 불러올 때마다 배포할 도구로 다시 정한다.
let chosen = new Set();
// 설치 exe 만들기 상태. 진행 중이면 { running, kind, message }, 끝나면 { ok, message, path }.
let build = null;

function readSelected() {
  try {
    return localStorage.getItem(SELECTED_KEY);
  } catch {
    return null;
  }
}

function select(id) {
  selectedId = id;
  try {
    localStorage.setItem(SELECTED_KEY, id);
  } catch {}
  markCurrent();
  drawDetail();
}

// 고른 행 표시만 옮긴다. 목록을 다시 그리면 포커스가 풀려서 방향키로 이어서 움직일 수 없다.
function markCurrent() {
  for (const row of listEl.querySelectorAll('.tool-row')) {
    const current = row.dataset.id === selectedId ? 'true' : null;
    row.ariaCurrent = current;
    row.querySelector('.tool-item').ariaCurrent = current;
  }
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function button(text, className, onClick) {
  const el = element('button', className, text);
  el.type = 'button';
  el.addEventListener('click', onClick);
  return el;
}

const formatSize = (bytes) => `${(bytes / MB).toFixed(1)}MB`;
const formatTime = (iso) => {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const checkedAt = () => new Date(snapshot.generatedAt).toTimeString().slice(0, 8);

const chip = (tone, text) => element('span', `chip chip-${tone}`, text);

// 목록 둘째 줄: 이번 exe 에서 무엇이 바뀌는지. 배포함 상태는 묶음 제목이 말해 주므로 버전만 쓴다.
function versionLine(tool) {
  const el = element('span', 'tile-version');
  if (!tool.release) {
    el.classList.add('tone-critical');
    el.textContent = '! 최신 버전 확인 실패';
    el.title = tool.error ?? '';
    return el;
  }
  el.classList.add('num');
  const version = tool.release.version;
  if (tool.status === 'outdated') el.append(`${tool.history[0].version} → `, element('b', 'tone-warning', version));
  else if (tool.status === 'new') el.append(element('b', 'tone-warning', version), chip('warning', '처음 배포'));
  else el.textContent = version;
  if (tool.release.notice) el.append(Object.assign(chip('warning', '이전 확인'), { title: tool.release.notice }));
  return el;
}

// 왼쪽 꾸러미: 체크박스는 exe 에 넣을지, 나머지 칸은 오른쪽에 볼 도구를 고른다.
function toolRow(tool) {
  const item = element('li', 'tool-row');
  item.dataset.id = tool.id;

  const check = element('label', 'tool-check');
  const box = element('input');
  box.type = 'checkbox';
  box.checked = chosen.has(tool.id);
  box.disabled = Boolean(build?.running);
  box.setAttribute('aria-label', `${tool.name} 을 exe 에 넣기`);
  box.addEventListener('change', () => {
    if (box.checked) chosen.add(tool.id);
    else chosen.delete(tool.id);
    drawSetup();
  });
  check.append(box);

  const entry = button('', 'tool-item', () => select(tool.id));
  entry.title = STATUS[tool.status].label;
  entry.append(
    element('span', 'tile-name', tool.name),
    Object.assign(element('span', 'tile-size num', tool.size == null ? '—' : formatSize(tool.size)), { title: tool.size == null ? '크기는 받은 뒤 표시' : '' }),
    versionLine(tool),
  );

  item.append(check, entry);
  return item;
}

// 행 안에서 포커스를 받는 칸(체크박스나 도구)을 찾는다.
const focusTarget = (row, onCheckbox) => row?.querySelector(onCheckbox ? 'input' : '.tool-item');

// 위아래 방향키: 앞뒤 도구로 옮기고 오른쪽 상세도 따라간다. 체크박스에서 누르면 체크박스끼리 옮겨서 스페이스로 바로 체크할 수 있다.
function moveByArrow(event) {
  const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
  const from = event.target.closest('.tool-row');
  if (!step || !from || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
  const rows = [...listEl.querySelectorAll('.tool-row')];
  const to = rows[rows.indexOf(from) + step];
  if (!to) return;
  event.preventDefault();
  focusTarget(to, event.target.matches('input')).focus({ preventScroll: true });
  to.scrollIntoView({ block: 'nearest' });
  select(to.dataset.id);
}

function drawList() {
  const focused = document.activeElement;
  const focusedId = focused.closest('.tool-row')?.dataset.id;
  const rows = [];
  for (const group of GROUPS) {
    const members = snapshot.tools.filter((t) => group.statuses.includes(t.status));
    if (!members.length) continue;
    const head = element('li', 'tool-group');
    const title = element('h3', '', group.title);
    title.append(element('span', 'num', String(members.length)));
    head.append(title);
    const memberRows = members.map(toolRow);
    // 확인 실패한 도구는 exe 에 넣을 수 없으니 묶음 선택을 두지 않는다.
    if (!group.statuses.includes('unknown')) head.append(groupToggle(members, memberRows));
    rows.push(head, ...memberRows);
  }
  listEl.replaceChildren(...rows);
  markCurrent();
  // exe 만들기가 끝나 목록을 다시 그려도 보던 행에 포커스를 남긴다.
  if (focusedId) focusTarget(listEl.querySelector(`[data-id="${focusedId}"]`), focused.matches('input'))?.focus({ preventScroll: true });
}

// 묶음 제목 옆 "모두 선택 / 모두 해제". 목록을 다시 그리지 않아서 포커스가 그대로 남는다.
function groupToggle(members, memberRows) {
  const boxes = memberRows.map((r) => r.querySelector('input'));
  const allChosen = () => members.every((t) => chosen.has(t.id));
  const toggle = button('', 'group-toggle', () => {
    const on = !allChosen();
    for (const t of members) on ? chosen.add(t.id) : chosen.delete(t.id);
    for (const b of boxes) b.checked = on;
    sync();
    drawSetup();
  });
  toggle.disabled = Boolean(build?.running);
  const sync = () => {
    toggle.textContent = allChosen() ? '모두 해제' : '모두 선택';
  };
  for (const b of boxes) b.addEventListener('change', sync);
  sync();
  return toggle;
}

function buildMessage() {
  const el = element('p', 'build-message');
  el.id = 'build-progress';
  el.setAttribute('role', 'status');
  if (!build) {
    el.hidden = true;
    return el;
  }
  el.classList.add(build.running ? 'is-running' : build.ok ? 'is-ok' : 'is-problem');
  el.textContent = build.running ? build.message : `${build.ok ? '✓' : '!'} ${build.message}`;
  return el;
}

// 만들기 버튼 오른쪽에 붙는 개수와 크기.
function bundleSize(picked) {
  if (!picked.length) return '고른 도구 없음';
  const known = picked.filter((t) => t.size != null);
  const sum = `${picked.length}개 · ${formatSize(known.reduce((total, t) => total + t.size, 0))}`;
  const unknown = picked.length - known.length;
  return unknown ? `${sum} + 크기 모름 ${unknown}개` : sum;
}

// 목록 위 한 줄 요약: 전체 도구 중 배포할 새 버전과 확인 실패 개수, 없으면 모두 배포함.
function drawSummary() {
  const count = (statuses) => snapshot.tools.filter((t) => statuses.includes(t.status)).length;
  const pending = count(PENDING);
  const failed = count(['unknown']);
  const parts = [];
  if (pending) parts.push(['warning', `배포할 새 버전 ${pending}개`]);
  if (failed) parts.push(['critical', `확인 실패 ${failed}개`]);
  if (!parts.length) parts.push(['good', '✓ 모두 최신 버전 배포함']);
  summaryEl.replaceChildren(...parts.map(([tone, text]) => element('span', `tone-${tone}`, text)));
}

function buildButton(kind, text, className, tools) {
  const busy = build?.running && build.kind === kind;
  const ids = tools.map((t) => t.id);
  const btn = button('', className, () => startBuild(kind, ids));
  btn.append(element('span', 'btn-label', busy ? '만드는 중…' : text));
  if (!busy) btn.append(element('span', 'btn-meta', bundleSize(tools)));
  btn.disabled = Boolean(build?.running) || !ids.length;
  if (busy) btn.setAttribute('aria-busy', 'true');
  return btn;
}

function drawSetup() {
  drawSummary();
  const picked = snapshot.tools.filter((t) => chosen.has(t.id));
  const parts = [
    buildButton('update', '업데이트 exe 만들기', 'btn btn-build btn-primary', picked),
    buildButton('full', '전체 exe 만들기', 'btn btn-build', snapshot.tools),
    buildMessage(),
  ];

  const newest = snapshot.setups[0];
  const info = element('div', 'latest-setup');
  if (newest) {
    const facts = element('dl');
    const when = element('dd');
    when.append(mono(formatTime(newest.builtAt)), mono(formatSize(newest.size)));
    facts.append(element('dt', '', '최근 exe'), when);
    info.append(facts, button('위치 열기', 'btn btn-small', () => api.reveal(newest.path)));
  } else {
    info.append(element('span', 'muted', '아직 만든 설치 exe 가 없습니다.'));
  }
  parts.push(info, element('p', 'bundle-note', '체크한 도구만 exe 하나에 담습니다. 업데이트 exe 는 앞선 exe 를 모두 설치한 PC 용입니다. 새 PC 나 업데이트를 건너뛴 PC 에는 전체 exe 를 주세요.'));
  setupEl.replaceChildren(...parts);
}

function section(title, ...children) {
  const el = element('section', 'detail-section');
  el.append(element('h2', '', title), ...children);
  return el;
}

function table(headers, rows) {
  const el = element('table', 'data-table');
  const head = element('tr');
  head.append(...headers.map((h) => element('th', '', h)));
  el.append(element('thead'), element('tbody'));
  el.tHead.append(head);
  el.tBodies[0].append(...rows);
  const box = element('div', 'table-wrap');
  box.append(el);
  return box;
}

function row(...cells) {
  const tr = element('tr');
  tr.append(...cells.map((cell) => (cell instanceof Node ? wrap(cell) : element('td', '', cell))));
  return tr;
}

function wrap(node) {
  const td = element('td');
  td.append(node);
  return td;
}

const mono = (text) => element('span', 'num', text);

function drawDetail() {
  const tool = snapshot.tools.find((t) => t.id === selectedId);
  if (!tool) {
    detailEl.replaceChildren(element('p', 'detail-empty', '왼쪽에서 도구를 고르세요.'));
    return;
  }

  const head = element('header', 'detail-head');
  const meta = element('div', 'detail-meta');
  meta.append(element('span', '', tool.platform ?? ''));
  if (tool.homepage) {
    const a = element('a', 'mono', tool.homepage.replace(/^https:\/\//, ''));
    a.href = tool.homepage;
    a.target = '_blank';
    meta.append(a);
  }
  const title = element('div', 'detail-title');
  title.append(element('h1', '', tool.name));
  if (tool.release) title.append(mono(tool.release.version));
  head.append(title, element('p', 'detail-desc', tool.description ?? ''), meta);

  // 버전은 제목 옆에 있으니, 여기에는 구성 요소가 둘 이상일 때의 버전과 할 일만 둔다.
  const latest = [];
  if (!tool.release) latest.push(element('p', 'status-problem', `! ${tool.error}`));
  else {
    if (tool.release.components.length > 1) {
      const grid = element('dl', 'versions');
      for (const c of tool.release.components) {
        const cell = element('div');
        cell.append(element('dt', '', c.name), element('dd', 'num', c.version));
        grid.append(cell);
      }
      latest.push(grid);
    }
    if (tool.release.notice) latest.push(element('p', 'version-note tone-warning', tool.release.notice));
    const status = STATUS[tool.status];
    if (status.hint) latest.push(element('p', `version-note tone-${status.tone}`, status.hint(tool)));
  }

  const downloads = tool.release
    ? [table(['받을 파일', '확인 방법'], tool.release.downloads.map((d) => row(mono(d.file), [d.sha256 ? '공식 체크섬과 비교' : '받은 뒤 체크섬 기록', d.signer ? `${d.signer} 서명 확인` : '서명 확인 없음'].join(' · '))))]
    : [];

  const history = tool.history.length
    ? table(
        ['버전', '배포한 시각', 'exe', ''],
        tool.history.map((h, i) => {
          const version = element('span', '');
          version.append(mono(h.version));
          if (h.tag === tool.release?.tag) version.append(chip('good', '최신'));
          const where = h.path ? button('위치 열기', 'btn btn-small', () => api.reveal(h.path)) : element('span', 'muted', '지워짐');
          const tr = row(version, mono(formatTime(h.builtAt)), mono(h.file), where);
          if (i === 0) tr.classList.add('is-newest');
          return tr;
        }),
      )
    : element('p', 'muted', '아직 배포한 적이 없습니다.');

  const inner = element('div', 'detail-inner');
  inner.append(
    head,
    ...(latest.length ? [section('최신 버전', ...latest)] : []),
    ...(downloads.length ? [section('exe 에 넣을 파일', ...downloads)] : []),
    section('배포 이력', history),
  );
  detailEl.replaceChildren(inner);
}

function draw() {
  if (!snapshot) return;
  if (!snapshot.tools.some((t) => t.id === selectedId)) selectedId = snapshot.tools[0]?.id ?? null;
  outDirEl.textContent = snapshot.outDir;
  outDirEl.title = snapshot.outDir;
  drawList();
  drawSetup();
  drawDetail();
}

// 위쪽 막대의 확인 상태: 라벨, 고정폭 시각, 세로선으로 나눈 표시. AI Dashboard 와 같은 모양이다.
function setStatus({ label, time = '', note = '', tone = '' }) {
  updatedEl.replaceChildren(
    element('span', 'sync-label', label),
    ...(time ? [element('time', 'sync-value', time)] : []),
    ...(note ? [element('span', 'sync-note', note)] : []),
  );
  updatedEl.dataset.tone = tone;
  updatedEl.title = tone === 'error' ? note : '';
}

async function refresh() {
  refreshBtn.disabled = true;
  refreshBtn.setAttribute('aria-busy', 'true');
  setStatus(snapshot ? { label: '마지막 확인', time: checkedAt(), note: '확인 중', tone: 'busy' } : { label: '불러오는 중' });
  try {
    snapshot = await api.snapshot();
    chosen = new Set(snapshot.tools.filter((t) => PENDING.includes(t.status)).map((t) => t.id));
    setStatus({ label: '마지막 확인', time: checkedAt() });
    draw();
  } catch (err) {
    setStatus({ label: '! 불러오기 실패', note: err.message, tone: 'error' });
    if (!snapshot) detailEl.replaceChildren(element('p', 'detail-empty status-problem', `도구 목록을 불러오지 못했습니다. 새로고침을 눌러 다시 시도하세요. (${err.message})`));
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.removeAttribute('aria-busy');
  }
}

async function startBuild(kind, ids) {
  build = { running: true, kind, message: '시작하는 중' };
  draw();
  try {
    build = await api.build(ids);
  } catch (err) {
    build = { ok: false, message: err.message };
  }
  draw();
  await refresh();
}

api.onBuildProgress((text) => {
  if (!build?.running) return;
  build.message = text;
  const el = document.getElementById('build-progress');
  if (el) el.textContent = text;
});

// 사용자가 새로고침하거나 저장 위치를 바꾸면 끝난 exe 만들기 결과는 지운다.
// 만든 exe 는 '최근 exe' 줄에 남는다. 만들기 직후의 자동 새로고침은 결과를 남긴다.
function refreshByUser() {
  if (!build?.running) build = null;
  return refresh();
}

listEl.addEventListener('keydown', moveByArrow);
refreshBtn.addEventListener('click', refreshByUser);
document.getElementById('open-out-dir').addEventListener('click', () => api.openOutDir());
document.getElementById('choose-out-dir').addEventListener('click', async () => {
  if (await api.chooseOutDir()) refreshByUser();
});
refresh();
