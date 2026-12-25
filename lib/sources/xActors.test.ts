import { describe, it, expect, vi } from 'vitest';
import { searchTweets } from './xActors';
import { normalizeTweets } from './x';

const badger = {
  id: '1', full_text: 'Incredible new Camera app. Been playing with it today https://t.co/a',
  created_at: 'Fri Dec 25 02:25:35 +0000 2026', lang: 'en', username: 'markgurman',
  user_name: 'Mark Gurman', favorite_count: 5, view_count: 100, is_retweet: false,
  media: [{ type: 'video', preview_image_url: 'https://pbs.twimg.com/a.jpg' }],
};
const danek = {
  tweet_id: '1', text: badger.full_text, created_at: badger.created_at, lang: 'en',
  screen_name: 'markgurman', favorites: 5, views: '100', user_info: { name: 'Mark Gurman' },
  media: { photo: [{ media_url_https: 'https://pbs.twimg.com/a.jpg' }] },
};

describe('searchTweets', () => {
  it('nguồn chính chạy tốt → không gọi dự phòng', async () => {
    const run = vi.fn(async () => [badger]);
    expect(await searchTweets('q', 15, run)).toHaveLength(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['lỗi', async () => { throw new Error('410'); }],
    ['trả rỗng', async () => []],
  ])('nguồn chính %s → dùng danek', async (_ten, chinh) => {
    const run = vi.fn(async (id: string) => (id.startsWith('danek') ? [danek] : chinh()));
    expect(await searchTweets('q', 15, run)).toHaveLength(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('hai nguồn cho ra CÙNG một bài sau chuẩn hóa', async () => {
    const a = normalizeTweets(await searchTweets('q', 15, async () => [badger]));
    const b = normalizeTweets(
      await searchTweets('q', 15, async (id) => (id.startsWith('danek') ? [danek] : [])),
    );
    expect(a).toEqual(b);
    expect(a[0]).toMatchObject({
      sourceName: '@markgurman', externalId: '1', imageUrl: 'https://pbs.twimg.com/a.jpg',
      url: 'https://x.com/markgurman/status/1', metrics: { likes: 5, views: 100 },
      publishedAt: '2026-12-25T02:25:35.000Z',
    });
  });

  it('cả hai nguồn lỗi → ném lỗi', async () => {
    await expect(searchTweets('q', 15, async () => { throw new Error('sập'); })).rejects.toThrow('sập');
  });

  it('trần tiền theo số tweet cần, không vượt', async () => {
    const usd: number[] = [];
    await searchTweets('q', 5, async (_id, _in, maxUsd) => { usd.push(maxUsd); return []; });
    expect(usd[0]).toBeCloseTo(0.00095);
    expect(usd[1]).toBeCloseTo(0.0017);
  });

  it('bỏ retweet dù actor không đánh dấu', async () => {
    const rt = { ...danek, text: 'RT @Tesla: Chúc mừng Giáng sinh từ tất cả chúng tôi tại Tesla' };
    const t = await searchTweets('q', 5, async (id) => (id.startsWith('danek') ? [rt] : []));
    expect(normalizeTweets(t)).toHaveLength(0);
  });
});
