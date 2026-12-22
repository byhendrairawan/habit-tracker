import type { ReleaseInfo } from './app';

/** Info rilis untuk pemeriksa pembaruan di aplikasi, dari variabel lingkungan. */
export function releaseFromEnv(env = process.env): ReleaseInfo {
  return {
    notes: env.RELEASE_NOTES,
    url: env.RELEASE_URL,
    downloads: { android: env.DOWNLOAD_ANDROID_URL, windows: env.DOWNLOAD_WINDOWS_URL, linux: env.DOWNLOAD_LINUX_URL },
  };
}
