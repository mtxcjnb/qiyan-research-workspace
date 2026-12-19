#!/usr/bin/env node
/**
 * Build public/research-cards.js from per-major JSON sources in data/research-cards/<majorId>.json
 * in deterministic public/data/atlas-meta.json + atlas topic order.
 *
 * Usage:
 *   node scripts/build-research-cards.mjs [--dir data/research-cards] [--dry-run]
 */

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const META_PATH = resolve(ROOT, 'public/data/atlas-meta.json');
const ATLAS_DIR = resolve(ROOT, 'public/data/atlas');
const OUT_PATH = resolve(ROOT, 'public/research-cards.js');

const CANONICAL_KEYS = [
  'nodeId',
  'title',
  'englishTitle',
  'breadcrumb',
  'analogy',
  'workflow',
  'researchStyle',
  'media',
  'threshold'
];
const CANONICAL_KEY_SET = new Set(CANONICAL_KEYS);

function parseArgs(argv) {
  const opts = { dir: 'data/research-cards', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--dir') opts.dir = argv[++i] || 'data/research-cards';
    else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

function escapeJsLineSeparators(jsonStr) {
  return jsonStr.replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function canonicalizeCard(card, nodeId) {
  const out = {};
  for (const k of CANONICAL_KEYS) {
    if (!Object.hasOwn(card, k)) {
      throw new Error(`Card ${nodeId} is missing required field "${k}"`);
    }
    out[k] = card[k];
  }
  for (const k of Object.keys(card)) {
    if (!CANONICAL_KEY_SET.has(k)) {
      throw new Error(`Card ${nodeId} has unknown field "${k}"`);
    }
  }
  out.workflow = {
    input: card.workflow.input,
    action: card.workflow.action,
    output: card.workflow.output
  };
  out.researchStyle = card.researchStyle.map(s => ({
    label: s.label,
    percentage: s.percentage
  }));
  out.media = card.media.map(m => {
    const item = {
      type: m.type,
      title: m.title,
      url: m.url,
      tag: m.tag
    };
    if (typeof m.source === 'string' && m.source.trim()) {
      item.source = m.source.trim();
    }
    if (typeof m.meta === 'string' && m.meta.trim()) {
      item.meta = m.meta.trim();
    }
    return item;
  });
  out.threshold = {
    prerequisites: [...card.threshold.prerequisites],
    hardwareLevel: card.threshold.hardwareLevel,
    hardwareNote: card.threshold.hardwareNote,
    topVenues: [...card.threshold.topVenues]
  };
  return out;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cardsDir = resolve(ROOT, opts.dir);
  const meta = JSON.parse(await readFile(META_PATH, 'utf8'));

  const entries = [];
  let majorCount = 0;

  for (const majorMeta of meta.majors) {
    const majorId = majorMeta.id;
    const atlas = JSON.parse(await readFile(resolve(ATLAS_DIR, `${majorId}.json`), 'utf8'));
    const cardPath = resolve(cardsDir, `${majorId}.json`);
    const cardMap = JSON.parse(await readFile(cardPath, 'utf8'));

    const expectedIds = new Set();
    for (const domain of atlas.domains || []) {
      for (const subfield of domain.subfields || []) {
        for (const topic of subfield.topics || []) {
          expectedIds.add(topic.id);
          if (!Object.hasOwn(cardMap, topic.id)) {
            throw new Error(`Missing card ${topic.id} in ${opts.dir}/${majorId}.json`);
          }
          const card = cardMap[topic.id];
          if (card.nodeId !== topic.id) {
            throw new Error(`Card nodeId mismatch for ${topic.id} in ${opts.dir}/${majorId}.json`);
          }
          entries.push([topic.id, canonicalizeCard(card, topic.id)]);
        }
      }
    }

    for (const k of Object.keys(cardMap)) {
      if (!expectedIds.has(k)) {
        throw new Error(`Unexpected extra card "${k}" in ${opts.dir}/${majorId}.json`);
      }
    }
    majorCount++;
  }

  const lines = [
    '/**',
    ' * 学科研究方向第四级（叶子节点）静态科研降维详情卡片映射表。',
    ' *',
    ' * 本文件由 scripts/build-research-cards.mjs 根据 data/research-cards/<majorId>.json',
    ' * 与 public/data/atlas-meta.json 确定的学科图谱顺序自动合并生成，请勿直接手工编辑。',
    ' *',
    ' * 修改与更新流程：',
    ' * 1. 编辑对应专业的 data/research-cards/<majorId>.json；',
    ' * 2. 运行 `node scripts/verify-cards.mjs <majorId> --check-links` 校验结构与外链；',
    ' * 3. 运行 `node scripts/build-research-cards.mjs` 重新生成本文件并执行 `npm test`。',
    ' */',
    '',
    'export const RESEARCH_CARDS = {'
  ];

  for (let i = 0; i < entries.length; i++) {
    const [id, card] = entries[i];
    const comma = i < entries.length - 1 ? ',' : '';
    lines.push(`  ${JSON.stringify(id)}: ${escapeJsLineSeparators(JSON.stringify(card))}${comma}`);
  }

  lines.push(
    '};',
    '',
    'export function getResearchCard(nodeId) {',
    '  if (!nodeId || !Object.hasOwn(RESEARCH_CARDS, nodeId)) return null;',
    '  return RESEARCH_CARDS[nodeId];',
    '}',
    '',
    'export function hasResearchCard(nodeId) {',
    '  return Boolean(nodeId && Object.hasOwn(RESEARCH_CARDS, nodeId));',
    '}',
    ''
  );

  const output = lines.join('\n');
  const rawBytes = Buffer.byteLength(output, 'utf8');
  const gzBytes = gzipSync(Buffer.from(output, 'utf8'), { level: 6 }).byteLength;

  if (!opts.dryRun) {
    await writeFile(OUT_PATH, output, 'utf8');
  }

  console.log(
    `[build-research-cards] ${opts.dryRun ? 'DRY RUN' : 'WROTE public/research-cards.js'} | ` +
    `majors: ${majorCount} | cards: ${entries.length} | raw: ${(rawBytes / 1024).toFixed(1)} KB | gzip: ${(gzBytes / 1024).toFixed(1)} KB`
  );
}

main().catch(err => {
  console.error('[build-research-cards] failed:', err.message);
  process.exit(1);
});
