import { fetchLatestRelease } from '../../lib/github.js';

const WINDOWS_ASSET = /^Git-[\d.]+-64-bit\.exe$/;
const SETUP = 'Git-Setup.exe';

export default {
  name: 'Git',
  description: 'Git for Windows (Git Bash 포함). Program Files 에 설치된 Git 이 있으면 관리자 권한 창(UAC)을 띄워 그 자리를 업데이트하고, 없으면 관리자 권한 없이 %LOCALAPPDATA%\\Programs\\Git 에 설치합니다.',
  platform: 'Windows x64',
  homepage: 'https://git-scm.com/install/windows',

  async latest() {
    const release = await fetchLatestRelease('git-for-windows/git');
    // tag 는 v2.56.0.windows.4 모양이다. git --version 도 2.56.0.windows.4 로 보여 준다.
    const version = String(release.tag_name ?? '').replace(/^v/, '');
    const asset = release.assets?.find((a) => WINDOWS_ASSET.test(a.name));
    if (!version || !asset) throw new Error(`${release.tag_name} 에 64비트 설치 파일(Git-<버전>-64-bit.exe)이 없습니다`);
    const sha256 = asset.digest?.startsWith('sha256:') ? asset.digest.slice('sha256:'.length) : undefined;
    return {
      version,
      tag: `windows-x64-${version}`,
      notice: release.notice,
      downloads: [{ file: SETUP, url: asset.browser_download_url, sha256, size: asset.size, signer: 'Johannes Schindelin' }],
    };
  },
};
