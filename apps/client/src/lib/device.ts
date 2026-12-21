import { platformId } from './platform';

/** Nama perangkat yang mudah dikenali di daftar "Perangkat tersambung". */
export function deviceInfo(): { name: string; platform: 'android' | 'windows' | 'linux' | 'web' } {
  const platform = platformId();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (platform === 'android') {
    // UA WebView: "Linux; Android 14; Pixel 8 Build/..." -> "Pixel 8"
    const m = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(ua);
    const model = m?.[1]?.trim();
    return { platform, name: model && model !== 'K' ? `Android · ${model}` : 'Android' };
  }
  if (platform === 'windows') return { platform, name: 'Windows · aplikasi desktop' };
  if (platform === 'linux') return { platform, name: 'Linux · aplikasi desktop' };
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return { platform, name: `Web · ${browser}${os ? ` di ${os}` : ''}` };
}
