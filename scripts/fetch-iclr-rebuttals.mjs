#!/usr/bin/env node
// Crawl public ICLR OpenReview discussions (reviews + author rebuttals) into a local JSON snapshot.
// Usage: node scripts/fetch-iclr-rebuttals.mjs --venue ICLR.cc/2025/Conference --query "reasoning" --limit 6
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createOpenReviewClient } from '../lib/openreview.mjs';

const args = process.argv.slice(2);
const arg = (flag, fallback = '') => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const venue = arg('--venue', 'ICLR.cc/2025/Conference');
const query = arg('--query', '');
const limit = Number(arg('--limit', '6')) || 6;
const outPath = arg('--out', fileURLToPath(new URL('../data/iclr-live-crawl.json', import.meta.url)));

const client = createOpenReviewClient({});
try {
  const result = await client.fetchLive({ venue, query, limit });
  await writeFile(outPath, JSON.stringify(result, null, 2), 'utf8');
  console.log(`Crawled ${result.items.length} OpenReview forums from ${venue} -> ${outPath}`);
} catch (error) {
  console.error('Crawl failed:', error.message);
  process.exit(1);
}
