import { execFile } from 'node:child_process';
import { join } from 'node:path';

// Git Bash 의 tar 가 PATH 앞에 있으면 C:\ 를 원격 호스트로 읽는다. Windows 의 tar 를 쓴다.
const TAR = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');

export function runFile(file, args, timeout = 5 * 60_000) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { message: `${err.message}\n${stderr}`.trim() }));
      else resolve(stdout);
    });
  });
}

// zip, tar.gz 안의 경로 목록. 폴더는 "a/" 처럼 / 로 끝난다.
export async function listArchive(file) {
  return (await runFile(TAR, ['-tf', file])).split(/\r?\n/).filter(Boolean);
}

export function zipFolders(zip, parent, folders) {
  return runFile(TAR, ['-a', '-cf', zip, '-C', parent, ...folders]);
}
