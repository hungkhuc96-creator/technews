import { createServiceClient } from '../lib/db/client.js';
import { upsertPosts } from '../lib/db/posts.js';
import { ingestX } from '../lib/sources/ingestX.js';
import { runActorGetItems } from '../lib/sources/apifyClient.js';
import { searchTweets } from '../lib/sources/xActors.js';
import { X_HANDLES, X_NOISY } from '../lib/sources/xSeeds.js';
import { createChat } from '../lib/summarize/llmClient.js';
import { makeBatchedTranslate } from '../lib/summarize/batchTranslate.js';

async function main() {
  const token = process.env.APIFY_TOKEN;
  if (!token) throw new Error('Thiếu APIFY_TOKEN trong .env.local');

  const client = createServiceClient();
  const translate = makeBatchedTranslate(createChat()); // gom lô → ít lượt gọi AI

  const result = await ingestX(X_HANDLES, {
    search: (query, max) =>
      searchTweets(query, max, (actor, input, maxUsd) =>
        runActorGetItems(actor, input, token, fetch, maxUsd),
      ),
    noisy: X_NOISY,
    upsert: (posts) => upsertPosts(client, posts),
    translate,      // dịch caption sang tiếng Việt khi nạp
  });
  console.log('Ingest X xong:', result);
  if (result.error) process.exitCode = 1; // hiện đỏ ở bước này thay vì chết âm thầm
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
