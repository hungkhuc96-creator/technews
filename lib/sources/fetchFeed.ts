export type FetchImpl = typeof fetch;

export async function fetchFeed(
  url: string,
  fetchImpl: FetchImpl = fetch,
  headers: Record<string, string> = {},
  retryDelayMs = 3_000,
): Promise<string> {
  const get = () =>
    fetchImpl(url, {
      headers: { 'user-agent': 'nong-techfeed/0.1 (+https://example.com)', ...headers },
    });
  let res = await get();
  // 5xx thường chỉ là chập chờn (RSS YouTube hay trả 503) → thử lại tối đa 3 lần.
  for (let i = 1; i <= 3 && res.status >= 500; i++) {
    await new Promise((r) => setTimeout(r, retryDelayMs * i));
    res = await get();
  }
  if (!res.ok) {
    throw new Error(`fetchFeed ${url} thất bại: HTTP ${res.status}`);
  }
  return await res.text();
}
