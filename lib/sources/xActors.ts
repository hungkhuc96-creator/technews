import type { Tweet } from './x';

// Nguồn lấy tweet qua Apify (đều chạy được trên gói Free, đo thật 25/12/2026).
// Actor X hay bị đóng bất ngờ (kaitoeasyapi: 410 Gone) → luôn có ÍT NHẤT 2 nguồn.
export type RunActor = (
  actorId: string,
  input: Record<string, unknown>,
  maxChargeUsd: number,
) => Promise<unknown[]>;

interface XActor {
  id: string;
  usdPerTweet: number;
  input: (query: string, max: number) => Record<string, unknown>;
  toTweet: (item: any) => Tweet;
}

const num = (v: unknown): number | undefined => (v == null || v === '' ? undefined : Number(v));
const media = (url?: string) => (url ? { media: [{ media_url_https: url }] } : undefined);

export const X_ACTORS: XActor[] = [
  {
    id: 'scrape.badger~twitter-tweets-scraper', // chính
    usdPerTweet: 0.00015,
    input: (query, max) => ({
      mode: 'Advanced Search', query, query_type: 'Latest', max_results: max,
    }),
    toTweet: (i) => ({
      id: i.id,
      url: i.username && i.id ? `https://x.com/${i.username}/status/${i.id}` : undefined,
      text: i.full_text ?? i.text,
      createdAt: i.created_at,
      lang: i.lang,
      likeCount: num(i.favorite_count),
      retweetCount: num(i.retweet_count),
      replyCount: num(i.reply_count),
      viewCount: num(i.view_count),
      isRetweet: i.is_retweet,
      author: { userName: i.username, name: i.user_name },
      extendedEntities: media(i.media?.[0]?.preview_image_url ?? i.media?.[0]?.url),
    }),
  },
  {
    id: 'danek~twitter-scraper', // dự phòng
    usdPerTweet: 0.0003,
    input: (query, max) => ({ query, search_type: 'Latest', max_posts: max }),
    toTweet: (i) => ({
      id: i.tweet_id,
      url: i.screen_name && i.tweet_id ? `https://x.com/${i.screen_name}/status/${i.tweet_id}` : undefined,
      text: i.text,
      createdAt: i.created_at,
      lang: i.lang,
      likeCount: num(i.favorites),
      retweetCount: num(i.retweets),
      replyCount: num(i.replies),
      viewCount: num(i.views),
      author: { userName: i.screen_name, name: i.user_info?.name },
      extendedEntities: media(
        i.media?.photo?.[0]?.media_url_https ?? i.media?.video?.[0]?.media_url_https,
      ),
    }),
  },
];

// Trần tiền mỗi lượt gọi = đúng số tweet cần + phí khởi động. BẮT BUỘC: danek phớt lờ
// max_posts (xin 5 vẫn đẩy + tính tiền 20). Xấu nhất (toàn danek) ~$3/tháng, dưới $5 free.
const START_FEE_USD = 0.0002;

// Lấy tweet cho 1 query: nguồn chính lỗi HOẶC trả rỗng → sang nguồn dự phòng.
export async function searchTweets(
  query: string,
  max: number,
  run: RunActor,
  actors: XActor[] = X_ACTORS,
): Promise<Tweet[]> {
  let lastErr: Error | null = null;
  for (const actor of actors) {
    try {
      const items = await run(actor.id, actor.input(query, max), max * actor.usdPerTweet + START_FEE_USD);
      const tweets = items.slice(0, max).map(actor.toTweet).filter((t) => t.id);
      if (tweets.length) return tweets;
      console.warn(`[x] ${actor.id} trả rỗng → thử nguồn kế`);
    } catch (err) {
      lastErr = err as Error;
      console.warn(`[x] ${actor.id} lỗi → thử nguồn kế: ${lastErr.message}`);
    }
  }
  if (lastErr) throw lastErr;
  return []; // mọi nguồn đều chạy được nhưng thật sự không có tweet
}
