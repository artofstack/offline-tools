import { join } from 'node:path';
import { runFile } from './run.js';

const POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

// Windows 가 믿는 인증서로 서명됐는지(Valid)와 서명한 곳의 이름(CN)을 읽는다. exe, msi 에 쓴다.
async function readSignature(file) {
  const path = file.replaceAll("'", "''");
  const script = [
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    `$s = Get-AuthenticodeSignature -LiteralPath '${path}'`,
    '$cn = if ($s.SignerCertificate) { $s.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) }',
    '@{ status = [string]$s.Status; signer = $cn; message = $s.StatusMessage } | ConvertTo-Json -Compress',
  ].join('; ');
  return JSON.parse(await runFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], 60_000));
}

// 받은 파일이 정해 둔 곳의 유효한 서명을 가졌는지 확인한다. 아니면 throw.
// 공식 사이트가 뚫려 파일과 체크섬이 함께 바뀌어도, 개발사의 서명 인증서 없이는 이 검사를 통과하지 못한다.
export async function assertSigner(file, expected) {
  const { status, signer, message } = await readSignature(file);
  if (status === 'NotSigned') throw new Error('에 서명이 없습니다');
  if (status === 'HashMismatch') throw new Error('이 서명된 뒤에 바뀌었습니다');
  if (status !== 'Valid') throw new Error(`의 서명이 유효하지 않습니다 (${status}: ${message})`);
  if (signer !== expected) throw new Error(`을 서명한 곳이 ${expected} 가 아니라 ${signer} 입니다`);
}
