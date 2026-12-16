import { Capacitor, CapacitorHttp } from '@capacitor/core';

// Native requests avoid WebView/CORS limitations. Never send a GitHub token to another host.
export function createGithubRequest({ isNative, nativeHttp, fetchImpl }) {
  return async function githubRequest(url, options = {}) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.github.com' || parsed.port || parsed.username || parsed.password) {
      throw new Error('Недопустимый адрес GitHub API');
    }
    if (!isNative()) return fetchImpl(parsed.href, options);
    const headers = { ...options.headers };
    const result = await nativeHttp.request({
      url: parsed.href,
      method: options.method || 'GET',
      headers,
      ...(options.body !== undefined ? { data: options.body } : {}),
      connectTimeout: 15000,
      readTimeout: 30000,
    });
    return {
      status: result.status,
      ok: result.status >= 200 && result.status < 300,
      async json() {
        return typeof result.data === 'string' ? JSON.parse(result.data) : result.data;
      },
    };
  };
}

export const githubRequest = createGithubRequest({
  isNative: () => Capacitor.isNativePlatform(),
  nativeHttp: CapacitorHttp,
  fetchImpl: (...args) => fetch(...args),
});

export async function fetchGithubRepos(token, request = githubRequest) {
  const repos = [];
  for (let page = 1; page <= 100; page++) {
    const url = `https://api.github.com/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=pushed&page=${page}`;
    const response = await request(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
    if (!response.ok) {
      const error = new Error(`GitHub API: ${response.status}`);
      error.status = response.status;
      throw error;
    }
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error('GitHub вернул некорректный список репозиториев');
    repos.push(...batch);
    if (batch.length < 100) return repos;
  }
  throw new Error('Список слишком большой: не удалось загрузить все страницы');
}
