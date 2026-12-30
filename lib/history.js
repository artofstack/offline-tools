import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// 배포 기록: 만든 exe 마다 { file, builtAt, tools: [{ id, version, tag }] } 한 줄. file(exe 이름)이 키다.
// exe 는 일주일 뒤 지워지지만 기록은 남아서, 도구마다 마지막으로 배포한 버전을 안다.
async function readLedger(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw new Error(`배포 기록을 읽지 못했습니다 (${file}): ${err.message}`);
  }
  // 깨진 기록을 비어 있는 것으로 보면 지금까지의 배포 이력이 지워진다. 사람이 보게 멈춘다.
  try {
    const ledger = JSON.parse(text);
    if (!Array.isArray(ledger)) throw new Error('목록이 아닙니다');
    return ledger;
  } catch (err) {
    throw new Error(`배포 기록이 깨졌습니다 (${file}): ${err.message}`);
  }
}

// 불러오기가 겹치면(불러오는 중에 저장 위치를 바꿀 때) 한쪽이 덧붙인 것을 다른 쪽이 덮어쓴다. 한 번에 하나씩 쓴다.
let writing = Promise.resolve();

// 디스크에서 찾은 exe 중 기록에 없는 것을 덧붙이고, 모든 기록을 최신순으로 돌려준다. 몇 번을 불러도 결과가 같다.
export function recordSetups(file, setups) {
  const run = writing.then(() => merge(file, setups));
  writing = run.catch(() => {});
  return run;
}

async function merge(file, setups) {
  const ledger = await readLedger(file);
  const known = new Set(ledger.map((b) => b.file));
  const added = setups.filter((s) => !known.has(s.file));
  if (added.length) {
    for (const s of added) {
      ledger.push({ file: s.file, builtAt: s.builtAt, tools: s.tools.map(({ id, version, tag }) => ({ id, version, tag })) });
    }
    await mkdir(dirname(file), { recursive: true });
    // 쓰다 끊겨도 기록이 반쯤 남지 않게 임시 파일에 쓰고 이름을 바꾼다.
    await writeFile(`${file}.tmp`, JSON.stringify(ledger, null, 2));
    await rename(`${file}.tmp`, file);
  }
  return [...ledger].sort((a, b) => b.builtAt.localeCompare(a.builtAt));
}
