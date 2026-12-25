import { createServiceClient } from '../lib/db/client.js';
import { upsertPosts } from '../lib/db/posts.js';
import { ingestHn } from '../lib/sources/ingestHn.js';
import { createChat } from '../lib/summarize/llmClient.js';
import { makeBatchedTranslate } from '../lib/summarize/batchTranslate.js';

async function main() {
  const client = createServiceClient();
  const translate = makeBatchedTranslate(createChat()); // gom lô → ít lượt gọi AI

  const result = await ingestHn({
    upsert: (posts) => upsertPosts(client, posts),
    translate,
  });
  console.log('Ingest Hacker News xong:', result);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
