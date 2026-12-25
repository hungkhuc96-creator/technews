import { normalizeTweets, type Tweet } from './x';
import type { NormalizedPost } from '../types';

export interface XIngestDeps {
  // Tìm tweet mới nhất cho 1 query (sản xuất: searchTweets — có nguồn dự phòng).
  search: (query: string, max: number) => Promise<Tweet[]>;
  upsert: (posts: NormalizedPost[]) => Promise<number>;
  maxPerQuery?: number; // trần tweet MỖI query — giữ THẤP để tiết kiệm chi phí Apify (§13)
  // Handle đăng quá dày (vd elonmusk): tách query riêng, trần thấp để không lấn người khác.
  noisy?: string[];
  maxNoisy?: number;
  // Dịch caption sang tiếng Việt (lưu vào title; text vẫn giữ bản gốc tiếng Anh).
  translate?: (text: string) => Promise<string>;
}

// X giới hạn câu tìm kiếm ~512 ký tự → gộp tối đa 15 handle/query (an toàn kể cả
// handle dài nhất 15 ký tự).
const HANDLES_PER_QUERY = 15;

function buildQueries(handles: string[]): string[] {
  const queries: string[] = [];
  for (let i = 0; i < handles.length; i += HANDLES_PER_QUERY) {
    const chunk = handles.slice(i, i + HANDLES_PER_QUERY);
    queries.push(`(${chunk.map((h) => `from:${h}`).join(' OR ')}) -filter:retweets -filter:replies`);
  }
  return queries;
}

export async function ingestX(
  handles: string[],
  deps: XIngestDeps,
): Promise<{ fetched: number; inserted: number; error?: string }> {
  const noisy = new Set(deps.noisy ?? []);
  const max = deps.maxPerQuery ?? 15;
  const jobs = [
    ...buildQueries(handles.filter((h) => !noisy.has(h))).map((q) => ({ q, max })),
    ...buildQueries(handles.filter((h) => noisy.has(h))).map((q) => ({ q, max: deps.maxNoisy ?? 5 })),
  ];

  try {
    const items: Tweet[] = [];
    let lastErr: unknown = null;
    let okCount = 0;
    for (const job of jobs) {
      try {
        items.push(...(await deps.search(job.q, job.max)));
        okCount++;
      } catch (err) {
        lastErr = err; // 1 query hỏng không làm mất các query khác
        console.warn('[ingestX] 1 query lỗi:', err instanceof Error ? err.message : err);
      }
    }
    if (!okCount && lastErr) throw lastErr;
    let posts = normalizeTweets(items);
    // Dịch caption sang tiếng Việt: title = bản dịch, text = bản gốc tiếng Anh.
    if (deps.translate) {
      posts = await Promise.all(
        posts.map(async (p) => {
          try {
            const vi = (await deps.translate!(p.title)).trim();
            return vi ? { ...p, title: vi, text: p.text || p.title } : p;
          } catch {
            return p; // dịch lỗi thì giữ nguyên bản gốc
          }
        }),
      );
    }
    const inserted = await deps.upsert(posts);
    return { fetched: posts.length, inserted };
  } catch (err) {
    console.warn('[ingestX] lỗi:', err);
    return { fetched: 0, inserted: 0, error: err instanceof Error ? err.message : String(err) };
  }
}
