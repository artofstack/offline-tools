import { app } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const configFile = () => join(app.getPath('userData'), 'config.json');

// 받은 설치 파일. 같은 버전으로 exe 를 다시 만들 때 다시 받지 않는다.
export const cacheDir = () => join(app.getPath('userData'), 'cache');

// GitHub 에서 마지막으로 확인한 릴리스. 저장소마다 파일 하나.
export const githubDir = () => join(app.getPath('userData'), 'github');

// 도구마다 마지막으로 배포한 버전의 기록. exe 가 지워져도 남는다.
export const historyFile = () => join(app.getPath('userData'), 'history.json');

// 만든 설치 exe 를 모으는 곳. 개발 실행은 프로젝트의 dist, 설치본은 문서\Offline Tools.
// 설치 폴더 안에 두면 앱을 업데이트하거나 지울 때 함께 지워진다.
const defaultOutDir = () =>
  app.isPackaged ? join(app.getPath('documents'), 'Offline Tools') : fileURLToPath(new URL('../dist', import.meta.url));

// { outDir }
async function readConfig() {
  try {
    return JSON.parse(await readFile(configFile(), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw new Error(`설정 파일을 읽지 못했습니다 (${configFile()}): ${err.message}`);
  }
}

async function updateConfig(change) {
  const config = { ...(await readConfig()), ...change };
  await mkdir(dirname(configFile()), { recursive: true });
  await writeFile(configFile(), JSON.stringify(config, null, 2));
}

export async function getOutDir() {
  return (await readConfig()).outDir || defaultOutDir();
}

export const setOutDir = (outDir) => updateConfig({ outDir });
