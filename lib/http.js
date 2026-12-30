import { net } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const JSON_TIMEOUT_MS = 15_000;
const DOWNLOAD_TIMEOUT_MS = 30 * 60_000;

// Chromium 네트워크를 써서 Windows 프록시 설정을 따른다.
async function fetchOk(url, timeout) {
  const res = await net.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${res.statusText}: ${url}`), { response: res });
  return res;
}

export async function fetchJson(url) {
  return (await fetchOk(url, JSON_TIMEOUT_MS)).json();
}

export async function fetchText(url) {
  return (await fetchOk(url, JSON_TIMEOUT_MS)).text();
}

// 화면의 크기 표시용. 서버가 알려 주지 않으면 undefined.
export async function fetchSize(url) {
  try {
    const res = await net.fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(JSON_TIMEOUT_MS) });
    const size = Number(res.headers.get('content-length'));
    return res.ok && size > 0 ? size : undefined;
  } catch {
    return undefined;
  }
}

// 받으면서 SHA-256 을 계산해 돌려준다. onProgress(받은 바이트, 전체 바이트 또는 0).
export async function download(url, file, onProgress) {
  const res = await fetchOk(url, DOWNLOAD_TIMEOUT_MS);
  const total = Number(res.headers.get('content-length')) || 0;
  const hash = createHash('sha256');
  let received = 0;
  await pipeline(
    Readable.fromWeb(res.body),
    async function* measure(source) {
      for await (const chunk of source) {
        hash.update(chunk);
        received += chunk.length;
        onProgress(received, total);
        yield chunk;
      }
    },
    createWriteStream(file),
  );
  return hash.digest('hex');
}
