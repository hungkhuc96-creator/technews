import type { NormalizedPost } from '../types';

// Dạng tweet chung — mỗi actor Apify tự quy đổi về dạng này (xem xActors.ts).
export interface Tweet {
  id?: string;
  url?: string;
  twitterUrl?: string;
  text?: string;
  createdAt?: string;
  lang?: string;
  retweetCount?: number;
  replyCount?: number;
  likeCount?: number;
  viewCount?: number;
  isRetweet?: boolean;
  isReply?: boolean;
  author?: { userName?: string; name?: string; profilePicture?: string };
  extendedEntities?: { media?: Array<{ media_url_https?: string; type?: string }> };
}

// Bỏ link t.co (link rút gọn của Twitter) khỏi text + gọn khoảng trắng.
function cleanText(s: string): string {
  return s.replace(/https?:\/\/t\.co\/\S+/g, '').replace(/\s+/g, ' ').trim();
}

// Tweet GIẢ do actor kaitoeasyapi chèn: khi kết quả ít, họ trả về 1 "mẫu giả"
// (id '-1', url .../unknown/status/-1, KHÔNG có author) để thu phí tối thiểu.
// Tweet thật luôn có author.userName → dùng đó để loại, kẻo lọt vào feed.
function isDummy(t: Tweet): boolean {
  return t.id === '-1' || !t.author?.userName;
}

// Có actor (danek) không đánh dấu retweet dù query đã lọc → nhận qua tiền tố "RT @".
function isRetweet(t: Tweet): boolean {
  return !!t.isRetweet || /^RT @\w+:/.test(t.text ?? '');
}

// Tweet "rác": quá ngắn VÀ không kèm link. Tweet ngắn có link thường trỏ tới
// bài báo nên giữ lại; còn các câu phản ứng kiểu "Amazing"/"Madness" thì bỏ.
function isJunk(t: Tweet): boolean {
  const raw = t.text ?? '';
  const cleaned = cleanText(raw);
  if (cleaned.length === 0) return true; // tweet chỉ có ảnh/link, không có chữ
  const hasLink = /https?:\/\//.test(raw);
  return !hasLink && cleaned.length < 40;
}

// Chuẩn hóa tweet → NormalizedPost. Bỏ retweet, reply và tweet rác (giữ tín hiệu gốc).
// X xếp theo ĐỘ MỚI (getFeed dùng recencyHeat cho source_type 'x') — metrics chỉ để hiển thị.
export function normalizeTweets(items: unknown[]): NormalizedPost[] {
  return (items as Tweet[])
    .filter((t) => t && t.id && !isDummy(t) && !isRetweet(t) && !t.isReply && !isJunk(t))
    .map((t) => {
      const handle = t.author?.userName ?? 'unknown';
      const cleanedText = cleanText(t.text ?? '');
      const metrics: NormalizedPost['metrics'] = {};
      if (t.likeCount) metrics.likes = t.likeCount;
      if (t.retweetCount) metrics.reposts = t.retweetCount;
      if (t.replyCount) metrics.comments = t.replyCount;
      if (t.viewCount) metrics.views = t.viewCount;
      return {
        sourceType: 'x',
        sourceName: `@${handle}`,
        externalId: String(t.id),
        title: cleanedText,
        text: cleanedText,
        url: t.url ?? t.twitterUrl ?? `https://x.com/${handle}/status/${t.id}`,
        author: t.author?.name ?? null,
        publishedAt: new Date(t.createdAt ?? Date.now()).toISOString(),
        lang: t.lang ?? null,
        metrics,
        imageUrl: t.extendedEntities?.media?.[0]?.media_url_https ?? null, // ẢNH/VIDEO trong bài
      } satisfies NormalizedPost;
    });
}
