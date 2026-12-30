import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOOLS_DIR = fileURLToPath(new URL('../tools', import.meta.url));
const SAFE_NAME = /^[\w.-]+$/;

// tools/<id>/ 폴더 하나가 도구 하나다. id 는 폴더 이름.
async function loadTools() {
  const entries = await readdir(TOOLS_DIR, { withFileTypes: true });
  const ids = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  return Promise.all(
    ids.map(async (id) => {
      const { default: tool } = await import(pathToFileURL(join(TOOLS_DIR, id, 'index.js')).href);
      if (!SAFE_NAME.test(id) || !tool?.name || typeof tool.latest !== 'function') {
        throw new Error(`tools/${id}/index.js 는 name 과 latest() 를 내보내야 합니다`);
      }
      const templateDir = join(TOOLS_DIR, id, 'bundle');
      // 설치 exe 는 도구마다 bundle/install-offline.ps1 을 실행한다.
      if (!existsSync(join(templateDir, 'install-offline.ps1'))) throw new Error(`tools/${id}/bundle/install-offline.ps1 이 없습니다`);
      return { ...tool, id, templateDir };
    }),
  );
}

export const tools = await loadTools();

export function getTool(id) {
  const tool = tools.find((t) => t.id === id);
  if (!tool) throw new Error(`없는 도구: ${id}`);
  return tool;
}

// 도구가 돌려준 최신 버전 정보를 확인한다. 이 뒤의 코드는 이 모양을 믿는다.
export function parseRelease(tool, release) {
  const fail = (why) => {
    throw new Error(`tools/${tool.id}/index.js latest(): ${why}`);
  };
  if (!release?.version) fail('version 이 없습니다');
  if (!SAFE_NAME.test(release.tag ?? '')) fail(`tag 는 파일 이름에 쓸 수 있는 글자만 됩니다: ${release.tag}`);
  if (!release.downloads?.length) fail('downloads 가 비어 있습니다');
  const files = new Set();
  for (const d of release.downloads) {
    if (!SAFE_NAME.test(d.file ?? '') || files.has(d.file)) fail(`파일 이름이 잘못됐거나 겹칩니다: ${d.file}`);
    if (!/^https:\/\//.test(d.url ?? '')) fail(`https 주소가 아닙니다: ${d.url}`);
    if (d.signer !== undefined && (typeof d.signer !== 'string' || !d.signer)) fail(`signer 는 서명한 곳의 이름(문자열)이어야 합니다: ${d.file}`);
    files.add(d.file);
  }
  return {
    version: String(release.version),
    tag: release.tag,
    components: release.components ?? [{ name: tool.name, version: String(release.version) }],
    downloads: release.downloads.map((d) => ({ file: d.file, url: d.url, sha256: d.sha256?.toLowerCase() ?? null, size: Number.isFinite(d.size) ? d.size : null, signer: d.signer ?? null })),
    vars: release.vars ?? {},
    notice: release.notice ?? null,
  };
}
