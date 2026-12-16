// The updater intentionally never launches a browser. The Android plugin only
// accepts a fixed cache filename and validates its package and signing identity.
export const UPDATE_CACHE_FILE = 'app-latest.apk';
export function createUpdater({ isAndroid, isAvailable, filesystem, installer, cacheDirectory, url }) {
  async function installCached() {
    if (!isAndroid() || !isAvailable()) throw new Error('Системная установка доступна только в Android-приложении с установленным модулем обновления.');
    return installer.install();
  }
  async function downloadAndInstall(onProgress = () => {}) {
    if (!isAndroid() || !isAvailable()) throw new Error('Системная установка доступна только в Android-приложении с установленным модулем обновления.');
    let listener;
    try {
      listener = await filesystem.addListener('progress', event => {
        if (event.url !== url) return;
        onProgress(event.contentLength > 0 ? Math.min(100, Math.floor(event.bytes / event.contentLength * 100)) : 0);
      });
      await filesystem.downloadFile({url, path:UPDATE_CACHE_FILE, directory:cacheDirectory, progress:true, connectTimeout:20000, readTimeout:120000});
      const file = await filesystem.stat({path:UPDATE_CACHE_FILE, directory:cacheDirectory});
      if (file.size < 100000) throw new Error('Скачанный файл слишком мал. Повторите загрузку.');
      return await installCached();
    } finally {
      if (listener) await listener.remove().catch(() => {});
    }
  }
  return {downloadAndInstall, installCached};
}
