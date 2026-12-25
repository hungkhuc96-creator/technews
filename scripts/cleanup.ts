import { createServiceClient } from '../lib/db/client.js';

// Dọn DB HẰNG NGÀY để không vượt 500 MB của Supabase Free: xóa cụm rỗng + cụm
// archive quá 14 ngày (kèm bài), và bài đứng riêng (YouTube/X/HN/Reddit) quá 21 ngày.
// Logic nằm trong hàm Postgres cleanup_db (migration 0005) → chạy 1 transaction.
const ARCHIVE_DAYS = 14;
const STANDALONE_DAYS = 21;

async function main() {
  const client = createServiceClient();
  const { data, error } = await client.rpc('cleanup_db', { archive_days: ARCHIVE_DAYS });
  if (error) throw new Error(`cleanup_db lỗi: ${error.message}`);
  console.log('Dọn DB xong:', data);

  // cleanup_db chỉ xóa bài báo chí theo cụm — bài đứng riêng phải dọn ở đây.
  const before = new Date(Date.now() - STANDALONE_DAYS * 86400_000).toISOString();
  const { error: delErr, count } = await client
    .from('posts')
    .delete({ count: 'exact' })
    .neq('source_type', 'press')
    .lt('fetched_at', before);
  if (delErr) throw new Error(`dọn bài đứng riêng lỗi: ${delErr.message}`);
  console.log(`Đã xóa ${count ?? 0} bài đứng riêng cũ hơn ${STANDALONE_DAYS} ngày.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
