import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { connectionConfig, completionPayload, extractJsonObject } from '../lib/model-provider.mjs';
import { renderLatexHtml, sanitizePdfText, hasLatexMath } from '../public/paper-math.js';
import { figureHtml } from '../public/paper-figure.js';
import { buildAtlasIndex, searchAtlas } from '../public/atlas-search.js';
import { RESEARCH_CARDS, getResearchCard, hasResearchCard } from '../public/research-cards.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

test('extractJsonObject parses plain, fenced, prose-wrapped, and thinking-tag model responses', () => {
  assert.deepEqual(extractJsonObject('{"ok":true}'), { ok: true });
  assert.deepEqual(extractJsonObject('好的，结果如下：\n```json\n{"ok":true,"n":2}\n```'), { ok: true, n: 2 });
  assert.deepEqual(extractJsonObject('<think>let me check...</think>\n{"answer":"hello"}'), { answer: 'hello' });
  assert.deepEqual(extractJsonObject('Here is the JSON: {"a": 1, "b": {"c": "x}"}} Thanks!'), { a: 1, b: { c: 'x}' } });
  assert.equal(extractJsonObject('plain text without json'), null);
});

test('local desktop mode allows custom ports and localhost compatible endpoints while public mode blocks them', () => {
  const localOllama = connectionConfig({
    provider: 'compatible',
    baseURL: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:14b',
    apiKey: 'ollama'
  }, { allowLocal: true });
  assert.equal(localOllama.endpoint.href, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(localOllama.allowLocal, true);

  const customPort = connectionConfig({
    provider: 'compatible',
    baseURL: 'https://relay.example.com:8443/v1',
    model: 'gpt-5-mini',
    apiKey: 'sk-relay-key'
  }, { allowLocal: true });
  assert.equal(customPort.endpoint.href, 'https://relay.example.com:8443/v1/chat/completions');
  assert.equal(completionPayload(customPort, [{ role: 'user', content: 'hi' }], { test: true }).max_completion_tokens, 1024);

  assert.throws(() => connectionConfig({
    provider: 'compatible',
    baseURL: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:14b',
    apiKey: 'ollama'
  }), { status: 400 });
});

test('LaTeX renderer handles inline/display math, skips currency, and PDF sanitizer cleans ligatures', () => {
  assert.equal(sanitizePdfText('efﬁcient ﬂow\u0007\u00AD test'), 'efficient flow test');
  assert.equal(hasLatexMath('Loss is $L = \\sum_i x_i^2$.'), true);
  const rendered = renderLatexHtml('Cost is $100 and formula is $E=mc^2$ and $$a^2+b^2=c^2$$.', esc);
  assert.match(rendered, /\$100/);
  assert.match(rendered, /ps-math-fallback/);
  assert.match(rendered, /ps-math-block/);
});

test('figureHtml preserves original figure without overlay and shows translated caption underneath', () => {
  const html = figureHtml(
    {
      title: 'Fig. 1',
      caption: 'Fig. 1. Architecture overview with loss $L$.',
      captionZh: '图 1. 包含损失函数 $L$ 的架构总览。',
      labels: []
    },
    0,
    { id: 's0' },
    esc,
    true,
    false,
    ''
  );
  assert.doesNotMatch(html, /ps-figure-overlay/);
  assert.doesNotMatch(html, /翻译图中文字/);
  assert.match(html, /原图 \/ 原表保留/);
  assert.match(html, /图 1\. 包含损失函数/);
});

test('40-major 4-level discipline atlas validates structure, fuzzy search, and decoupled research cards', async () => {
  const atlas = JSON.parse(await readFile(new URL('../public/data/discipline-atlas.json', import.meta.url), 'utf8'));
  assert.equal(atlas.majors.length, 40);
  assert.equal(atlas.categories.length, 7);
  assert.ok(atlas.stats.topics >= 1100);

  const leafIds = new Set();
  for (const m of atlas.majors) {
    for (const d of m.domains) {
      for (const s of d.subfields) {
        for (const t of s.topics) leafIds.add(t.id);
      }
    }
  }

  const cardKeys = Object.keys(RESEARCH_CARDS);
  assert.ok(cardKeys.length >= 3);
  assert.ok(hasResearchCard('cs-1-1-1'));
  const kernelCard = getResearchCard('cs-1-1-1');
  assert.equal(kernelCard.title, '算子开发与内核优化');
  assert.equal(kernelCard.englishTitle, 'Kernel Optimization');
  assert.equal(kernelCard.threshold.hardwareLevel, 3);

  for (const id of cardKeys) {
    assert.ok(leafIds.has(id), `Card ${id} must exist in atlas leaf nodes`);
    const card = RESEARCH_CARDS[id];
    const sum = card.researchStyle.reduce((acc, item) => acc + item.percentage, 0);
    assert.equal(sum, 100, `researchStyle percentages for ${id} must sum to 100`);
    for (const m of card.media) {
      assert.equal(m.url, '', `Unverified media URL in ${id} must remain empty`);
    }
  }

  const index = buildAtlasIndex(atlas, RESEARCH_CARDS);
  // Chinese fuzzy subsequence match
  const fuzzyZh = searchAtlas(index, '算子优化', { cardChecker: hasResearchCard });
  assert.equal(fuzzyZh[0]?.id, 'cs-1-1-1');
  assert.equal(fuzzyZh[0]?.hasCard, true);

  // English typo tolerance (Levenshtein)
  const fuzzyEn = searchAtlas(index, 'flshattention', { cardChecker: hasResearchCard });
  assert.ok(fuzzyEn.some(h => h.id === 'cs-1-1-1'));

  // Multi-word unordered search
  const multi = searchAtlas(index, 'gpu 算子', { cardChecker: hasResearchCard });
  assert.ok(multi.some(h => h.id === 'cs-1-1-1'));

  // Non-CS major search (e.g. Medicine / Economics)
  const didHits = searchAtlas(index, '双重差分');
  assert.ok(didHits.length > 0);
});

test('UI templates remove guided mode tab, simplify API presets, and load local KaTeX', async () => {
  const indexHtml = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const apiJs = await readFile(new URL('../public/api-settings.js', import.meta.url), 'utf8');
  assert.doesNotMatch(indexHtml, /id="browse-mode"|还没定方向|no-direction-tools/);
  assert.match(indexHtml, /id="direct-mode"/);
  assert.match(indexHtml, /id="atlas-mode"/);
  assert.match(indexHtml, /\/vendor\/katex\/katex\.min\.css/);
  assert.match(indexHtml, /\/vendor\/katex\/katex\.min\.js/);
  assert.doesNotMatch(apiJs, /fullName:\s*'通义千问|fullName:\s*'智谱|fullName:\s*'Kimi/);
  assert.match(apiJs, /OpenAI 兼容接口/);
});
