import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { githubDir } from './config.js';
import { fetchJson } from './http.js';

// GitHub API 는 로그인 없이 공인 IP 하나에 1시간 60회까지만 답한다. 같은 IP 를 쓰는 PC 가 이 횟수를 나눠 쓴다.
// 확인한 릴리스를 파일에 두고 이 시간 안에는 다시 묻지 않는다. 앱을 다시 켜도 남는다.
const FRESH_MS = 10 * 60_000;

const formatTime = (ms) => new Date(ms).toLocaleString('sv-SE').slice(0, 16);

// 한도를 다 써서 거절한 응답이면 다시 물을 수 있는 시각(ms), 아니면 null. 분 단위로 보여 주므로 올림한다.
function limitedUntil(response) {
  if (response?.headers.get('x-ratelimit-remaining') !== '0') return null;
  return Math.ceil(Number(response.headers.get('x-ratelimit-reset')) / 60) * 60_000;
}

// 저장한 릴리스 { checkedAt, release }. 없거나 깨졌으면 null 이고, 다시 물어서 채운다.
async function readSaved(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function save(file, release) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ checkedAt: Date.now(), release }, null, 2));
}

async function load(repo) {
  const file = join(githubDir(), `${repo.replace('/', '-')}.json`);
  const saved = await readSaved(file);
  if (saved && Date.now() - saved.checkedAt < FRESH_MS) return saved.release;
  try {
    const { tag_name, assets = [] } = await fetchJson(`https://api.github.com/repos/${repo}/releases/latest`);
    const release = { tag_name, assets: assets.map(({ name, browser_download_url, digest, size }) => ({ name, browser_download_url, digest, size })) };
    // 저장하지 못해도 확인한 버전은 쓸 수 있다.
    await save(file, release).catch(() => {});
    return release;
  } catch (err) {
    const until = limitedUntil(err.response);
    if (!until) throw err;
    const retry = `${formatTime(until)} 이후 새로고침하면 다시 확인합니다.`;
    if (!saved) throw new Error(`GitHub 조회 한도를 다 썼습니다. ${retry}`);
    return { ...saved.release, notice: `GitHub 조회 한도를 다 써서 ${formatTime(saved.checkedAt)} 에 확인한 버전을 보여 줍니다. ${retry}` };
  }
}

// 겹친 요청은 하나로 합친다. 횟수를 아끼고, 같은 파일을 동시에 쓰지 않는다.
const running = new Map();

// repo('소유자/이름')의 최신 릴리스 { tag_name, assets, notice }.
// notice 는 한도에 걸려 예전에 확인한 릴리스를 돌려줄 때만 있다.
export function fetchLatestRelease(repo) {
  if (!running.has(repo)) running.set(repo, load(repo).finally(() => running.delete(repo)));
  return running.get(repo);
}
