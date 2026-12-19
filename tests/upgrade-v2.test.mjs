import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { connectionConfig, completionPayload, extractJsonObject } from '../lib/model-provider.mjs';
import { renderLatexHtml, sanitizePdfText, hasLatexMath, isDisplayEquationLine, rowsToDisplayLatex, reconstructInlineMath, protectedLine, restoreTerms, detectDisplayEquations, isValidLatex } from '../public/paper-math.js';
import { extractVisualsFromPrimitives, parseCaptionLabel, detectFrontmatter, isAuthorOrAffiliationText, orderReadingLines, detectPageChrome, joinPdfLine, isBodyTitle } from '../public/paper-layout.js';
import { pageLines, shouldBreakParagraph, mergeCrossPageSections } from '../public/paper-pdf.js';
import { heading } from '../public/paper-content.js';
import katex from 'katex';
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

test('figureHtml preserves original figure/table without overlay and shows translated caption underneath', () => {
  const html = figureHtml(
    {
      kind: 'figure',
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
  assert.match(html, /原图保留 · 仅译图注/);
  assert.match(html, /图 1\. 包含损失函数/);

  const tableHtml = figureHtml(
    {
      kind: 'table',
      title: 'Table 1',
      caption: 'Table 1. Comparison on ImageNet.',
      captionZh: '',
      labels: []
    },
    1,
    { id: 's0' },
    esc,
    true,
    false,
    ''
  );
  assert.match(tableHtml, /原表保留 · 仅译表注/);
  assert.match(tableHtml, /翻译表注/);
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

  const allowedMediaTypes = new Set(['paper', 'demo', 'repo', 'video', 'guide', 'gif']);
  let migratedVideoCount = 0;
  let migratedGuideCount = 0;

  for (const id of cardKeys) {
    assert.ok(leafIds.has(id), `Card ${id} must exist in atlas leaf nodes`);
    const card = RESEARCH_CARDS[id];
    const sum = card.researchStyle.reduce((acc, item) => acc + item.percentage, 0);
    assert.equal(sum, 100, `researchStyle percentages for ${id} must sum to 100`);
    assert.ok(Array.isArray(card.media) && card.media.length >= 2 && card.media.length <= 6, `Card ${id} must have 2-6 media entries`);
    for (const m of card.media) {
      assert.ok(allowedMediaTypes.has(m.type), `Media type in ${id} must be valid (got ${JSON.stringify(m.type)})`);
      assert.ok(typeof m.title === 'string' && m.title.trim().length > 0, `Media title in ${id} must be non-empty`);
      assert.ok(typeof m.tag === 'string' && m.tag.trim().length > 0, `Media tag in ${id} must be non-empty`);
      if (m.source !== undefined) assert.ok(typeof m.source === 'string' && m.source.trim().length > 0, `Media source in ${id} must be non-empty when present`);
      if (m.meta !== undefined) assert.ok(typeof m.meta === 'string' && m.meta.trim().length > 0, `Media meta in ${id} must be non-empty when present`);
      assert.match(m.url, /^https?:\/\//, `Media URL in ${id} must be a valid http(s) URL (got ${JSON.stringify(m.url)})`);
      const parsed = new URL(m.url);
      assert.ok(parsed.protocol === 'https:' || parsed.protocol === 'http:', `Media URL in ${id} must use http(s)`);
      if (m.type === 'video') migratedVideoCount++;
      if (m.type === 'guide') migratedGuideCount++;
    }
  }
  assert.ok(migratedVideoCount > 0, 'Migrated Chinese video entries should be present in RESEARCH_CARDS');
  assert.ok(migratedGuideCount > 0, 'Migrated Chinese guide entries should be present in RESEARCH_CARDS');
  assert.ok(kernelCard.media.some(m => m.type === 'guide' && m.source && m.meta), 'Flagship card cs-1-1-1 should include a verified Chinese guide with source and meta');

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

test('vector figures, tall booktabs tables, bottom-captioned tables, and IEEE TABLE I are cleanly separated from body prose', () => {
  const vp = { width: 612, height: 792, transform: [1, 0, 0, -1, 0, 792] };
  const mkLine = (x, end, y, text, h = 10, extra = {}) => ({
    x, end, y, h, baseY: y, baseH: h, text, rotated: false,
    items: [{ str: text, height: h, width: end - x, transform: [h, 0, 0, h, x, y] }],
    ...extra
  });

  // Caption parser must distinguish real captions from running prose referencing a figure
  assert.equal(parseCaptionLabel('Fig. 1. Training curves across epochs.')?.kind, 'figure');
  assert.equal(parseCaptionLabel('TABLE I')?.kind, 'table');
  assert.equal(parseCaptionLabel('Table 2: Ablation results on ImageNet.')?.kind, 'table');
  assert.equal(parseCaptionLabel('Figure 1 shows that our method converges rapidly.'), null);
  assert.equal(parseCaptionLabel('Table 2 compares all baselines under the same budget.'), null);

  // Case A: Vector matplotlib-style plot with rotated Y-axis label, X-axis ticks, subfigure labels, and 2-line caption
  const bodyAbove = mkLine(60, 540, 740, 'In this section, we evaluate convergence speed and generalization across all benchmarks.');
  const yAxisRot = mkLine(72, 82, 580, 'Accuracy (%)', 9, { rotated: true });
  const xTick1 = mkLine(140, 160, 515, '0.2', 8);
  const xTick2 = mkLine(280, 300, 515, '0.6', 8);
  const subCapA = mkLine(150, 250, 496, '(a) Training loss', 9);
  const figCap1 = mkLine(60, 520, 476, 'Fig. 1. Vector convergence curves comparing our proposed method against', 9);
  const figCap2 = mkLine(60, 380, 464, 'strong baselines across three standard datasets.', 9);
  const bodyBelow = mkLine(60, 540, 430, 'Figure 1 shows that our method converges significantly faster than prior baselines.');
  const figLines = [bodyAbove, yAxisRot, xTick1, xTick2, subCapA, figCap1, figCap2, bodyBelow];
  const figPrimitives = {
    images: [],
    forms: [],
    // Plot frame + multiple curve segments forming a vector cluster at [95, 525, 510, 690]
    vectors: [
      [95, 525, 97, 690],
      [95, 525, 510, 527],
      [110, 540, 260, 640],
      [260, 640, 490, 675]
    ],
    rules: [],
    mathRules: [],
    shadedRects: []
  };
  const figVisuals = extractVisualsFromPrimitives(figLines, figPrimitives, vp);
  assert.equal(figVisuals.length, 1);
  assert.equal(figVisuals[0].kind, 'figure');
  assert.equal(figVisuals[0].title, 'Fig. 1');
  assert.match(figVisuals[0].caption, /Vector convergence curves.*three standard datasets\.$/);
  const figMembers = new Set(figVisuals[0].members);
  assert.ok(figMembers.has(yAxisRot), 'rotated Y-axis label must stay inside figure');
  assert.ok(figMembers.has(xTick1) && figMembers.has(xTick2), 'X-axis ticks must stay inside figure');
  assert.ok(figMembers.has(subCapA), 'subfigure label must stay inside figure');
  assert.ok(figMembers.has(figCap1) && figMembers.has(figCap2), 'multi-line caption must belong to figure');
  assert.ok(!figMembers.has(bodyAbove) && !figMembers.has(bodyBelow), 'body prose must never be absorbed into figure');

  // Case B: Tall booktabs table (140pt body between \midrule and \bottomrule + \cmidrule) + bottom-captioned table
  const t1Cap = mkLine(60, 420, 720, 'Table 1: Main benchmark comparison across eight models.', 9);
  const t1Header = mkLine(70, 520, 696, 'Model        Acc@1    Acc@5    FLOPs', 9);
  const t1Rows = Array.from({ length: 8 }, (_, idx) =>
    mkLine(70, 510, 670 - idx * 16, `Baseline-${idx + 1}    ${(75 + idx).toFixed(1)}%    ${(90 + idx * 0.5).toFixed(1)}%    ${(1.2 + idx * 0.3).toFixed(1)}G`, 9)
  );
  const midProse = mkLine(60, 540, 500, 'As summarized in Table 1, our model outperforms all eight baselines while reducing computation.');
  // Bottom-captioned table (NeurIPS / ICLR style)
  const t2Header = mkLine(80, 500, 430, 'Variant       F1       Latency', 9);
  const t2Row1 = mkLine(80, 500, 412, 'Full          91.2     4.1ms', 9);
  const t2Row2 = mkLine(80, 500, 396, 'w/o Norm      88.4     3.9ms', 9);
  const t2Cap = mkLine(80, 460, 368, 'Table 2. Ablation study on normalization components.', 9);
  const tableLines = [t1Cap, t1Header, ...t1Rows, midProse, t2Header, t2Row1, t2Row2, t2Cap];
  const tableRules = [
    [60, 708, 540, 708.8], // Table 1 \toprule
    [220, 692, 420, 692.6], // Table 1 \cmidrule
    [60, 686, 540, 686.8], // Table 1 \midrule
    [60, 546, 540, 546.8], // Table 1 \bottomrule (140pt below \midrule!)
    [70, 444, 520, 444.8], // Table 2 \toprule
    [70, 424, 520, 424.8], // Table 2 \midrule
    [70, 386, 520, 386.8]  // Table 2 \bottomrule (above Table 2 caption!)
  ];
  const tableVisuals = extractVisualsFromPrimitives(tableLines, { images: [], forms: [], vectors: [], rules: tableRules, mathRules: [], shadedRects: [] }, vp);
  assert.equal(tableVisuals.length, 2);
  const vis1 = tableVisuals.find(v => v.title === 'Table 1');
  const vis2 = tableVisuals.find(v => v.title === 'Table 2');
  assert.ok(vis1 && vis2);
  const m1 = new Set(vis1.members);
  assert.ok(m1.has(t1Header) && t1Rows.every(r => m1.has(r)), 'all 8 rows of tall booktabs table must be captured');
  assert.ok(!m1.has(midProse), 'prose between tables must stay in body');
  const m2 = new Set(vis2.members);
  assert.ok(m2.has(t2Header) && m2.has(t2Row1) && m2.has(t2Row2) && m2.has(t2Cap), 'bottom-captioned table must be captured above its caption');

  // Case C: IEEE TABLE I two-line caption
  const ieeeCap1 = mkLine(260, 320, 680, 'TABLE I', 9);
  const ieeeCap2 = mkLine(160, 440, 666, 'COMPARISON OF CLASSIFICATION ACCURACY', 9);
  const ieeeRow1 = mkLine(100, 480, 640, 'Method       Dataset A       Dataset B', 9);
  const ieeeRow2 = mkLine(100, 480, 624, 'Ours         94.5%           92.1%', 9);
  const ieeeVisuals = extractVisualsFromPrimitives(
    [ieeeCap1, ieeeCap2, ieeeRow1, ieeeRow2],
    { images: [], forms: [], vectors: [], rules: [[90, 654, 500, 654.8], [90, 616, 500, 616.8]], mathRules: [], shadedRects: [] },
    vp
  );
  assert.equal(ieeeVisuals.length, 1);
  assert.equal(ieeeVisuals[0].title, 'TABLE I');
  assert.equal(ieeeVisuals[0].caption, 'TABLE I COMPARISON OF CLASSIFICATION ACCURACY');
});

test('authors and affiliations on Page 1 and in prose are detected and excluded from translation', () => {
  const vp = { width: 612, height: 792 };
  const mkLine = (x, end, y, text, h = 10) => ({ x, end, y, h, text, rotated: false, items: [] });
  const page1 = [
    mkLine(140, 470, 730, 'Attention Is All You Need', 16),
    mkLine(100, 510, 695, 'Ashish Vaswani*, Noam Shazeer*, Niki Parmar, Jakob Uszkoreit', 10),
    mkLine(150, 460, 678, 'Google Brain, Department of Computer Science, Stanford University', 9.5),
    mkLine(180, 430, 664, '{avaswani, noam}@google.com', 9),
    mkLine(275, 335, 625, 'Abstract', 11),
    mkLine(60, 540, 608, 'The dominant sequence transduction models are based on complex recurrent neural networks.', 10)
  ];
  const fm = detectFrontmatter(page1, vp, 10);
  assert.ok(!fm.has(page1[0]), 'title is kept as title');
  assert.ok(fm.has(page1[1]), 'authors line must be frontmatter');
  assert.ok(fm.has(page1[2]), 'affiliation line must be frontmatter');
  assert.ok(fm.has(page1[3]), 'email line must be frontmatter');
  assert.ok(!fm.has(page1[4]) && !fm.has(page1[5]), 'Abstract and body prose must never be frontmatter');

  // Text-level classifier checks
  assert.equal(isAuthorOrAffiliationText('Ashish Vaswani*, Noam Shazeer*, Niki Parmar'), true);
  assert.equal(isAuthorOrAffiliationText('1 Department of Computer Science, Tsinghua University, Beijing, China'), true);
  assert.equal(isAuthorOrAffiliationText('J. Smith, Senior Member, IEEE, and A. Doe, Fellow, IEEE'), true);
  assert.equal(isAuthorOrAffiliationText('Correspondence to: alice@mit.edu'), true);
  // Real research sentences mentioning institutions must STILL be translated!
  assert.equal(isAuthorOrAffiliationText('We evaluate our model on the Stanford Question Answering dataset.'), false);
  assert.equal(isAuthorOrAffiliationText('The Stanford dataset contains 100,000 question-answer pairs.'), false);
  assert.equal(isAuthorOrAffiliationText('ImageNet was created at Stanford University and contains 14M images.'), false);
});

test('2D equation detection, inline fractions, summation limits, subscript line grouping, and KaTeX validation work accurately', () => {
  // 1) Subscripts/superscripts stay on the same line in pageLines instead of shattering into fragments
  const assembled = pageLines([
    { str: 'We compute ', width: 55, height: 10, transform: [10, 0, 0, 10, 50, 600], fontName: 'F1' },
    { str: 'x', width: 6, height: 10, transform: [10, 0, 0, 10, 106, 600], fontName: 'CMMI10' },
    { str: 'i', width: 4, height: 6.5, transform: [6.5, 0, 0, 6.5, 112.2, 597], fontName: 'CMMI7' },
    { str: '2', width: 4, height: 6.5, transform: [6.5, 0, 0, 6.5, 112.5, 604], fontName: 'CMR7' },
    { str: 'for each sample.', width: 72, height: 10, transform: [10, 0, 0, 10, 120, 600], fontName: 'F1' }
  ]);
  assert.equal(assembled.length, 1, 'subscript and superscript must not split a prose line');
  const inlineLatex = reconstructInlineMath(assembled);
  assert.match(inlineLatex, /\$x_\{i\}\^\{2\}\$/);

  // 2) False-positive guards: hyphenated model names, URLs, dates, citations, and inline metric/math prose are NOT display equations
  for (const nonEq of [
    'GPT-4', 'ResNet-50', 'k-NN', 'F1-score', 'self-attention', 'and/or', '2024-05-01',
    'https://github.com/org/repo', 'Smith (2020)', 'where x denotes the hidden representation.',
    'on A100, our decode throughput improves by 4.25×,',
    'and results in a 1.25× end-to-end throughput',
    '6.29×, resulting in end-to-end speedup of 1.91×.',
    'and parallelism strategies demonstrating up to 1.91×',
    'A100 GPU compared to the A6000 GPU (≈ 156 vs. ≈ 53,',
    'improvement of 1.27× at P : D = 14 (≈ C/(B−1) = 256/17)',
    'P : D = C/(B−1). As we increase sequence length, the batch'
  ]) {
    assert.equal(isDisplayEquationLine({ text: nonEq }), false, `Should NOT classify "${nonEq}" as display equation`);
  }

  // Numbered list items & numeric table cells must NOT be mistaken for section headings
  assert.equal(heading('1. We introduce chunked-prefills, which splits a prefill request into'), null);
  assert.equal(heading('2. We propose decode-maximal batching which allows de-'), null);
  assert.equal(heading('3) Evaluating our method on pipeline parallelism'), null);
  assert.equal(heading('48 Deployment'), null);
  assert.equal(heading('80 Simulation'), null);
  assert.equal(parseCaptionLabel('Table 2. We present a detailed analysis of the overheads of'), null);
  assert.ok(heading('1 Introduction'), 'true numbered section heading still matches');
  assert.ok(heading('2.1 Chunked-Prefills'), 'true subsection heading still matches');

  // Hanging-indent numbered list lines stay in the same paragraph instead of splitting after line 1
  const listL1 = { x: 325.4, end: 559.2, y: 375.1, h: 10, text: '4. Extensive evaluation over multiple models, hardware,' };
  const listL2 = { x: 337.8, end: 558.0, y: 363.1, h: 10.2, text: 'and parallelism strategies demonstrating up to 1.91×' };
  assert.equal(shouldBreakParagraph(listL1, listL2, 317.9), false);

  // De-hyphenation merges syllable-split words (pro-cesses, re-sults, in-crease, de-codes) while keeping real compounds (low-pass, chunked-prefills)
  assert.equal(joinPdfLine('the prefill phase that pro-', 'cesses all the input tokens'), 'the prefill phase that processes all the input tokens');
  assert.equal(joinPdfLine('and re-', 'sults in a 1.25× speedup'), 'and results in a 1.25× speedup');
  assert.equal(joinPdfLine('allows inefficient de-', 'codes to piggyback'), 'allows inefficient decodes to piggyback');
  assert.equal(joinPdfLine('is to in-', 'crease batch size'), 'is to increase batch size');
  assert.equal(joinPdfLine('uses chunked-', 'prefills for batching'), 'uses chunked-prefills for batching');

  // Inline prose item containing "4.25×" must stay translatable plain text rather than wrapping prose inside $...$
  const multRow = {
    x: 50, end: 290, y: 500, h: 10, baseY: 500, baseH: 10,
    text: 'improves by 4.25×, and results in a 1.25×',
    items: [{ str: 'improves by 4.25×, and results in a 1.25×', width: 240, height: 10, transform: [10, 0, 0, 10, 50, 500] }]
  };
  assert.equal(reconstructInlineMath([multRow]), 'improves by 4.25×, and results in a 1.25×');

  // 3) 2D inline fraction inside a wider equation: Attention(Q, K, V) = softmax( QK^T / sqrt(d_k) ) V (1)
  const eqRows = [
    { x: 100, end: 265, y: 500, h: 10, text: 'Attention(Q, K, V) = softmax(', items: [
      { str: 'Attention(Q, K, V) = softmax(', height: 10, width: 165, transform: [10, 0, 0, 10, 100, 500] }
    ] },
    { x: 278, end: 312, y: 510, h: 10, text: 'QK T', items: [
      { str: 'QK', height: 10, width: 22, transform: [10, 0, 0, 10, 278, 510] },
      { str: 'T', height: 7, width: 6, transform: [7, 0, 0, 7, 301, 514] }
    ] },
    { x: 280, end: 310, y: 491, h: 10, text: '√d k', items: [
      { str: '√d', height: 10, width: 16, transform: [10, 0, 0, 10, 280, 491] },
      { str: 'k', height: 7, width: 5, transform: [7, 0, 0, 7, 297, 488] }
    ] },
    { x: 320, end: 342, y: 500, h: 10, text: ') V', items: [
      { str: ') V', height: 10, width: 22, transform: [10, 0, 0, 10, 320, 500] }
    ] },
    { x: 500, end: 518, y: 500, h: 10, text: '(1)', items: [
      { str: '(1)', height: 10, width: 18, transform: [10, 0, 0, 10, 500, 500] }
    ] }
  ];
  const fracBar = [274, 503, 316, 503.8];
  const reconstructed = rowsToDisplayLatex(eqRows, [fracBar]);
  assert.match(reconstructed, /\\frac\{QK\^\{T\}\}\{\\sqrt\{d_\{k\}\}\}/);
  assert.match(reconstructed, /\\tag\{1\}/);
  // Verify the generated LaTeX compiles cleanly in real KaTeX!
  const katexHtml = katex.renderToString(reconstructed, { displayMode: true, throwOnError: true });
  assert.match(katexHtml, /katex-display/);
  assert.equal(isValidLatex(reconstructed), true);

  // 4) detectDisplayEquations captures numerator "1" above fraction bar + summation upper/lower limits without leaking into prose
  const vp = { width: 612, height: 792, transform: [1, 0, 0, -1, 0, 792] };
  const mk = (x, end, y, text, h = 10) => ({
    x, end, y, h, baseY: y, baseH: h, text, rotated: false,
    items: [{ str: text, height: h, width: end - x, transform: [h, 0, 0, h, x, y] }]
  });
  const proseBefore = mk(60, 520, 620, 'The empirical risk over all training samples is defined as follows:');
  const eqLhs = mk(160, 198, 560, 'L(θ) =', 10);
  const eqNum = mk(210, 218, 569, '1', 9);
  const eqDen = mk(209, 219, 550, 'N', 9);
  const eqUpper = mk(238, 246, 574, 'N', 7);
  const eqSum = mk(234, 250, 558, '∑', 14);
  const eqLower = mk(234, 252, 545, 'i=1', 7);
  const eqTerm = mk(256, 310, 560, 'ℓ(f(x_i), y_i)', 10);
  const eqNumTag = mk(500, 518, 560, '(2)', 10);
  const proseAfter = mk(60, 520, 515, 'where θ denotes the learnable model parameters.');
  const { groups, lineToGroup } = detectDisplayEquations(
    [proseBefore, eqUpper, eqNum, eqLhs, eqSum, eqTerm, eqNumTag, eqDen, eqLower, proseAfter],
    [[206, 562, 222, 562.8]],
    vp,
    10
  );
  assert.equal(groups.length, 1, 'entire equation with fraction + summation limits should be 1 group');
  assert.ok(!lineToGroup.has(proseBefore) && !lineToGroup.has(proseAfter), 'surrounding prose stays out of equation');
  assert.ok(lineToGroup.has(eqNum) && lineToGroup.has(eqDen), 'numerator 1 and denominator N must be inside equation');
  assert.ok(lineToGroup.has(eqUpper) && lineToGroup.has(eqLower), 'summation limits must be inside equation');
  assert.match(groups[0].latex, /\\frac\{1\}\{N\}/);
  assert.match(groups[0].latex, /\\sum_\{i=1\}\^\{N\}/);
  assert.match(groups[0].latex, /\\tag\{2\}/);
  assert.ok(katex.renderToString(groups[0].latex, { displayMode: true, throwOnError: true }).includes('katex-display'));

  // 5) Reading order & page chrome filtering
  const chrome = detectPageChrome([
    mk(15, 28, 400, 'arXiv:2401.12345v1 [cs.LG]', 9),
    { ...mk(15, 28, 400, 'arXiv:2401.12345v1 [cs.LG]', 9), rotated: true },
    mk(180, 420, 760, 'Published as a conference paper at ICLR 2025', 8),
    mk(298, 312, 32, '4', 9),
    mk(60, 520, 600, 'Normal body text line inside the paper.', 10)
  ], vp);
  assert.equal(chrome.size, 3, 'rotated arXiv stamp, top running header, and bottom page number are filtered');

  const ordered = orderReadingLines([
    mk(120, 490, 720, 'Full Width Title Line', 16),
    mk(320, 550, 620, 'Right col line 1 with enough text.', 10),
    mk(60, 290, 620, 'Left col line 1 with enough text.', 10),
    mk(320, 550, 605, 'Right col line 2 with enough text.', 10),
    mk(60, 290, 605, 'Left col line 2 with enough text.', 10),
    mk(320, 550, 590, 'Right col line 3 with enough text.', 10),
    mk(60, 290, 590, 'Left col line 3 with enough text.', 10),
    mk(320, 550, 575, 'Right col line 4 with enough text.', 10),
    mk(60, 290, 575, 'Left col line 4 with enough text.', 10)
  ], vp);
  assert.equal(ordered[0].text, 'Full Width Title Line');
  assert.ok(ordered.slice(1, 5).every(l => l.text.startsWith('Left col')));
  assert.ok(ordered.slice(5, 9).every(l => l.text.startsWith('Right col')));

  // 6) Cross-page section & paragraph stitching keeps a logical section intact across PDF page breaks
  const mergedSecs = mergeCrossPageSections([
    { id: 's0', title: '第 1 页', level: 1, page: 1, isHeading: false, text: 'Author Name\n\nAbstract text.' },
    {
      id: 's1', title: '2.2 The prefill and decode phases', level: 2, page: 2, isHeading: true,
      text: 'Transformer inference begins with the prefill phase.\n\nIn this phase, B denotes the batch size, L denotes the',
      visuals: [{ title: 'Figure 2', rect: [0.1, 0.1, 0.4, 0.2], caption: 'Fig 2' }]
    },
    {
      id: 's2', title: '第 3 页', level: 1, page: 3, isHeading: false,
      text: 'sequence length, and H denotes the hidden dimension.\n\n$$y = W x$$\n\nNext paragraph on page 3.',
      equations: { 1: { raw: 'y = W x', latex: 'y = W x', refined: false } },
      facsimiles: { 1: [0.2, 0.4, 0.3, 0.05] },
      visuals: [{ title: 'Table 1', rect: [0.1, 0.5, 0.4, 0.2], caption: 'Table 1' }],
      footnotes: [{ marker: '1', text: 'Footnote from page 3.' }]
    },
    { id: 's3', title: '2.3 Multi-GPU LLM Inference', level: 2, page: 3, isHeading: true, text: 'Next section starts cleanly.' }
  ]);
  assert.equal(mergedSecs.length, 3);
  assert.equal(mergedSecs[0].title, '论文信息与摘要');
  assert.equal(mergedSecs[0].isHeading, true);
  assert.equal(mergedSecs[1].title, '2.2 The prefill and decode phases');
  assert.equal(mergedSecs[1].page, 2);
  assert.equal(mergedSecs[1].endPage, 3);
  assert.match(mergedSecs[1].text, /L denotes the sequence length, and H denotes the hidden dimension\./);
  assert.ok(mergedSecs[1].equations?.[2], 'equation index remaps accurately after stitching cross-page paragraph');
  assert.equal(mergedSecs[1].facsimilePages?.[2], 3, 'remapped equation crop preserves original page 3');
  assert.equal(mergedSecs[1].visuals.length, 2);
  assert.equal(mergedSecs[1].visuals[0].page, 2);
  assert.equal(mergedSecs[1].visuals[1].page, 3);
  assert.equal(mergedSecs[1].footnotes.length, 1);

  // Abstract must always remain a TOC body heading even when a PDF outline starts at Introduction
  assert.equal(isBodyTitle('Abstract', false, true), true);
  assert.equal(isBodyTitle('摘要', false, true), true);
  const foldedAbs = mergeCrossPageSections([
    { id: 's0', title: 'Paper Title', level: 2, page: 1, isHeading: false, text: 'Paper Title\n\nAlice Smith, Bob Lee\nStanford University', frontmatterRows: [1], noTranslateRows: [1] },
    { id: 's1', title: 'Abstract', level: 1, page: 1, isHeading: true, text: 'Large language models require efficient serving.' },
    { id: 's2', title: 'Introduction', level: 1, page: 1, isHeading: true, text: 'In this paper we study inference.' }
  ]);
  assert.equal(foldedAbs.length, 2);
  assert.equal(foldedAbs[0].title, 'Abstract');
  assert.equal(foldedAbs[0].isHeading, true);
  assert.ok(foldedAbs[0].frontmatterRows.includes(1));
  assert.match(foldedAbs[0].text, /Large language models require efficient serving\./);
});
