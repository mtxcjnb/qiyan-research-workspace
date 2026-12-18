import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { connectionConfig, completionPayload, extractJsonObject } from '../lib/model-provider.mjs';
import { renderLatexHtml, sanitizePdfText, hasLatexMath, isDisplayEquationLine, rowsToDisplayLatex, reconstructInlineMath, protectedLine, restoreTerms } from '../public/paper-math.js';
import { modelTask } from '../lib/model-tasks.mjs';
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

test('40-major 4-level discipline atlas validates split files, fuzzy search, and decoupled research cards', async () => {
  const meta = JSON.parse(await readFile(new URL('../public/data/atlas-meta.json', import.meta.url), 'utf8'));
  assert.equal(meta.majors.length, 40);
  assert.equal(meta.categories.length, 7);
  assert.ok(meta.stats.topics >= 1100);

  const majors = [];
  const leafIds = new Set();
  for (const m of meta.majors) {
    const raw = await readFile(new URL(`../public/data/atlas/${m.id}.json`, import.meta.url), 'utf8');
    assert.ok(Buffer.byteLength(raw) < 35000, `Per-major file ${m.id}.json should stay lightweight`);
    const major = JSON.parse(raw);
    majors.push(major);
    for (const d of major.domains) {
      for (const s of d.subfields) {
        for (const t of s.topics) leafIds.add(t.id);
      }
    }
  }
  const atlas = { categories: meta.categories, majors };

  const cardKeys = Object.keys(RESEARCH_CARDS);
  assert.equal(cardKeys.length, 1193);
  assert.equal(cardKeys.length, leafIds.size);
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
    assert.ok(Array.isArray(card.media) && card.media.length >= 2, `Card ${id} must have at least 2 media entries`);
    for (const m of card.media) {
      assert.match(m.url, /^https?:\/\//, `Media URL in ${id} must be a valid http(s) URL (got ${JSON.stringify(m.url)})`);
      const parsed = new URL(m.url);
      assert.ok(parsed.protocol === 'https:' || parsed.protocol === 'http:', `Media URL in ${id} must use http(s)`);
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

test('PDF formula separation keeps prose intact, extracts display equations with fraction bars, and masks inline LaTeX during translation', async () => {
  // 1. Prose containing inline math must NOT be ripped out as a display equation
  assert.equal(isDisplayEquationLine({ text: 'We set lr = 0.001 and observe that loss ≤ 0.5 across all layers.' }), false);
  assert.equal(isDisplayEquationLine({ text: 'In this section, we evaluate p < 0.05 on three datasets.' }), false);

  // 2. True display equations ARE identified
  assert.equal(isDisplayEquationLine({ text: 'L(θ) = ∑ x_i + λ‖θ‖ (1)' }), true);
  assert.equal(isDisplayEquationLine({ text: 'y = W x + b' }), true);

  // 3. Stacked PDF fraction rows with a horizontal vector rule reconstruct \frac{...}{...} and \tag{1}
  const numRow = { x: 180, end: 240, y: 512, h: 10, text: 'QK T', items: [
    { str: 'QK', height: 10, width: 22, transform: [10, 0, 0, 10, 180, 512] },
    { str: 'T', height: 7, width: 6, transform: [7, 0, 0, 7, 203, 516] }
  ] };
  const denRow = { x: 182, end: 238, y: 496, h: 10, text: '√d k', items: [
    { str: '√d', height: 10, width: 16, transform: [10, 0, 0, 10, 182, 496] },
    { str: 'k', height: 7, width: 5, transform: [7, 0, 0, 7, 199, 493] }
  ] };
  const tagRow = { x: 480, end: 498, y: 504, h: 10, text: '(1)', items: [
    { str: '(1)', height: 10, width: 18, transform: [10, 0, 0, 10, 480, 504] }
  ] };
  const fracRule = [176, 504, 244, 504.8];
  const displayLatex = rowsToDisplayLatex([numRow, denRow, tagRow], [fracRule]);
  assert.match(displayLatex, /\\frac\{QK\^\{T\}\}\{\\sqrt\{d_\{k\}\}|\\sqrt\{d\}_\{k\}\}/);
  assert.match(displayLatex, /\\tag\{1\}/);

  // 4. Inline PDF subscript/superscript & math symbols inside prose convert to $...$
  const proseRow = {
    x: 50, end: 360, y: 600, h: 10,
    text: 'We compute x i with α = 0.5 and complexity O(n log n).',
    items: [
      { str: 'We compute ', height: 10, width: 60, transform: [10, 0, 0, 10, 50, 600] },
      { str: 'x', height: 10, width: 6, transform: [10, 0, 0, 10, 111, 600] },
      { str: 'i', height: 7, width: 4, transform: [7, 0, 0, 7, 117, 597] },
      { str: ' with ', height: 10, width: 25, transform: [10, 0, 0, 10, 122, 600] },
      { str: 'α', height: 10, width: 6, transform: [10, 0, 0, 10, 148, 600] },
      { str: ' = 0.5 and complexity O(n log n).', height: 10, width: 140, transform: [10, 0, 0, 10, 155, 600] }
    ]
  };
  const inlineOut = reconstructInlineMath([proseRow]);
  assert.match(inlineOut, /\$x_\{i\}\$/);
  assert.match(inlineOut, /\$\\alpha\s*=\s*0\.5\$/);
  assert.match(inlineOut, /\$O\(n log n\)\$/);

  // 5. Formulas are strictly separated into [[M1]] placeholders before translation and restored verbatim
  const { masked, terms } = protectedLine(inlineOut);
  assert.equal(terms.length, 3);
  assert.doesNotMatch(masked, /\\alpha|O\(n log n\)/);
  assert.match(masked, /\[\[M1\]\].*\[\[M2\]\].*\[\[M3\]\]/);
  const zhRestored = restoreTerms('我们计算 [[M1]]，其中 [[M2]]，复杂度为 [[M3]]。', terms);
  assert.match(zhRestored, /\$x_\{i\}\$/);
  assert.match(zhRestored, /\$O\(n log n\)\$/);

  // 6. paper.latex task cleans raw PDF equations and strips outer $$
  const refined = await modelTask('paper.latex', { equations: ['QK^T / sqrt(d_k) (1)'], context: 'Scaled dot-product attention' }, {}, async () =>
    JSON.stringify({ equations: ['$$\\frac{QK^T}{\\sqrt{d_k}} \\tag{1}$$'] })
  );
  assert.equal(refined.equations[0], '\\frac{QK^T}{\\sqrt{d_k}} \\tag{1}');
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
