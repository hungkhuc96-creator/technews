import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ingestX } from './ingestX';
import type { NormalizedPost } from '../types';

const items = JSON.parse(
  readFileSync(fileURLToPath(new URL('./__fixtures__/x.json', import.meta.url)), 'utf-8'),
);

describe('ingestX', () => {
  it('tìm theo handles, chuẩn hóa rồi upsert', async () => {
    const seen: { q: string; max: number }[] = [];
    const inserted: NormalizedPost[] = [];
    const result = await ingestX(['MKBHD', 'verge', 'sama'], {
      search: async (q, max) => { seen.push({ q, max }); return items; },
      upsert: async (p) => { inserted.push(...p); return p.length; },
      maxPerQuery: 30,
    });
    expect(seen).toHaveLength(1);
    expect(seen[0].q).toContain('from:MKBHD');
    expect(seen[0].q).toContain('from:verge');
    expect(seen[0].q).toContain('-filter:retweets');
    expect(seen[0].max).toBe(30);
    expect(result.fetched).toBe(1);   // 3 item nhưng chỉ 1 tweet gốc
    expect(result.inserted).toBe(1);
    expect(inserted[0].sourceType).toBe('x');
  });

  it('handle đăng dày → query riêng với trần thấp', async () => {
    const seen: { q: string; max: number }[] = [];
    await ingestX(['elonmusk', 'sama'], {
      search: async (q, max) => { seen.push({ q, max }); return []; },
      upsert: async (p) => p.length,
      noisy: ['elonmusk'],
    });
    expect(seen).toHaveLength(2);
    expect(seen[0].q).not.toContain('elonmusk');
    expect(seen[1]).toMatchObject({ max: 5 });
    expect(seen[1].q).toContain('from:elonmusk');
  });

  it('1 query lỗi vẫn giữ kết quả các query khác', async () => {
    let n = 0;
    const result = await ingestX(['elonmusk', 'sama'], {
      search: async () => { if (n++ === 0) throw new Error('hỏng'); return items; },
      upsert: async (p) => p.length,
      noisy: ['elonmusk'],
    });
    expect(result.inserted).toBe(1);
    expect(result.error).toBeUndefined();
  });

  it('nhiều handle → chia thành nhiều query, mỗi query dưới giới hạn 512 ký tự của X', async () => {
    // 37 handle dài nhất có thể (15 ký tự) — trường hợp xấu nhất
    const handles = Array.from({ length: 37 }, (_, i) => `handle_dai_${String(i).padStart(4, '0')}`);
    const queries: string[] = [];
    await ingestX(handles, {
      search: async (q) => { queries.push(q); return []; },
      upsert: async (p) => p.length,
    });
    expect(queries.length).toBe(3); // 15+15+7
    for (const q of queries) {
      expect(q.length).toBeLessThanOrEqual(512);
      expect(q).toContain('-filter:retweets');
    }
    // không rơi rớt handle nào
    const joined = queries.join(' ');
    for (const h of handles) expect(joined).toContain(`from:${h}`);
  });

  it('actor lỗi thì trả inserted 0 và ghi nhận lỗi (không ném)', async () => {
    const result = await ingestX(['x'], {
      search: async () => { throw new Error('Apify down'); },
      upsert: async (p) => p.length,
    });
    expect(result.inserted).toBe(0);
    expect(result.error).toMatch(/Apify down/);
  });
});
