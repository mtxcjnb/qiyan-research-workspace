import { buildReport, fieldLabels } from '../public/research-model.js';
import { chatCompletion, connectionConfig, extractJsonObject } from './model-provider.mjs';
import { modelTask } from './model-tasks.mjs';
import { translateQuery } from './recommend.mjs';

const cut = (value, max = 250) => String(value ?? '').trim().slice(0, max);
export const actions = ['paper.translate', 'paper.latex', 'paper.chat', 'paper.experiment', 'explore.suggest', 'search.plan', 'search.rerank', 'reading.analyze', 'reading.feedback', 'reading.summary', 'experiment.analyze', 'experiment.evaluate', 'code.generate', 'code.debug', 'growth.report'];

function exactQuote(text, max = 140) {
  const raw = String(text ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const firstBreak = trimmed.search(/\n{2,}/);
  const candidate = firstBreak > 20 ? trimmed.slice(0, firstBreak) : trimmed;
  return candidate.slice(0, max).trim();
}

function cleanLine(line) {
  return String(line ?? '').trim().replace(/\s{2,}/g, ' | ');
}

function splitSentences(text) {
  const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n').map(cleanLine).filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const line of lines) {
    const parts = line.includes(' | ')
      ? [line]
      : line.split(/(?<=[。！？])\s*|(?<=[!?])\s+|(?<!\d)(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
    for (const part of parts) {
      const key = part.replace(/\s+/g, ' ');
      if (!seen.has(key)) {
        seen.add(key);
        out.push(part);
      }
    }
  }
  return out;
}

function joinSentences(sentences) {
  let out = '';
  for (const s of sentences) {
    if (!out) { out = s; continue; }
    if (out.includes(' | ') || s.includes(' | ')) {
      out += '；' + s;
      continue;
    }
    const needSpace = /[A-Za-z0-9.,!?;:)]$/.test(out) || /^[A-Za-z0-9(]/.test(s);
    out += (needSpace ? ' ' : '') + s;
  }
  return out;
}

function summarizeText(text, max = 220) {
  const sentences = splitSentences(text);
  if (!sentences.length) return '';
  const picked = [];
  for (const s of sentences) {
    const candidate = joinSentences([...picked, s]);
    if (candidate.length > max && picked.length) break;
    picked.push(s);
    if (candidate.length >= Math.min(max, 120)) break;
  }
  return (joinSentences(picked) || sentences[0]).slice(0, max);
}

function normalizeSections(sections, maxSections = 80) {
  const valid = sections.filter(s => cut(s.text));
  if (valid.length <= maxSections) return valid;
  const head = valid.slice(0, maxSections - 1);
  const tail = valid.slice(maxSections - 1);
  const mergedText = tail.map(s => (s.title ? `${s.title}\n${s.text}` : s.text)).join('\n\n');
  return [...head, { id: tail[0].id, title: `${cut(tail[0].title, 60) || '后续章节'}（含合并章节）`, text: mergedText }];
}

function findMatchingLines(sections, pattern, limit = 3, { exclude = null, prefer = null } = {}) {
  const ordered = prefer
    ? [...sections.filter(prefer), ...sections.filter(s => !prefer(s))]
    : sections;
  const hits = [];
  const seen = new Set();
  for (const sec of ordered) {
    const parts = splitSentences(sec.text).filter(s => s.length >= 8);
    for (const part of parts) {
      if (exclude && exclude(part)) continue;
      if (pattern.test(part)) {
        const snippet = part.slice(0, 180);
        const key = snippet.replace(/\s+/g, ' ');
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({ section: sec, text: snippet });
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}

function extractKeyTerms(title, sections) {
  const corpus = `${title || ''}\n${sections.map(s => `${s.title}\n${s.text}`).join('\n')}`;
  const patterns = [
    { re: /图神经网络|GNN|邻居聚合|邻居信息/i, term: '邻居信息聚合', explanation: '利用节点周围相连邻居的特征来更新自身表示的核心思路。' },
    { re: /标签泄漏|data leakage|label leakage/i, term: '标签泄漏 (Label Leakage)', explanation: '测试集标签意外参与训练或构图过程，导致评测结果虚高。' },
    { re: /基线|baseline/i, term: '基线方法 (Baseline)', explanation: '用于对照参考的基础模型或简单方案，用来检验新方法是否真正带来提升。' },
    { re: /消融|ablation/i, term: '消融实验 (Ablation Study)', explanation: '逐一移除或替换方法中的某个组件，以验证每个模块对最终效果的实际贡献。' },
    { re: /准确率|accuracy|F1|precision|recall|AUC|MAE|RMSE|BLEU|ROUGE/i, term: '评价指标 (Metrics)', explanation: '用来定量衡量模型或实验方案表现好坏的标准，需结合任务特点综合判断。' },
    { re: /置信区间|标准差|重复实验|随机种子|p-value|显著性/i, term: '统计稳定性与重复性', explanation: '通过多次随机重复、报告均值与离散程度来排除单次偶然波动的影响。' },
    { re: /Transformer|注意力|attention/i, term: '注意力机制 (Attention)', explanation: '让模型根据上下文相关性动态分配权重，聚焦关键信息的计算机制。' },
    { re: /微调|fine-tun|预训练|pre-train/i, term: '预训练与微调', explanation: '先在大规模通用数据上学得基础表示，再在目标任务数据上适配优化的范式。' }
  ];
  const terms = [];
  for (const item of patterns) {
    if (item.re.test(corpus)) terms.push({ term: item.term, explanation: item.explanation });
    if (terms.length >= 5) break;
  }
  if (terms.length < 3) {
    for (const sec of sections) {
      const cleanTitle = cut(sec.title.replace(/^\d+\s*[/、.]\s*/, ''), 30);
      if (cleanTitle && !terms.some(t => t.term === cleanTitle)) {
        terms.push({ term: cleanTitle, explanation: summarizeText(sec.text, 100) || '论文中的核心章节概念。' });
      }
      if (terms.length >= 4) break;
    }
  }
  return terms;
}
const codeTemplates = {
  graph: `# 教学合成数据：图按标签人工构造，只用于演示，不可据此声称泛化性能\nfeatures = [0.1, 0.65, 0.4, 0.8, 0.6, 0.35, 0.25, 0.9]\nlabels = [0, 0, 0, 1, 1, 1, 0, 1]\ngroups = [[0, 1, 2, 6], [3, 4, 5, 7]]\nneighbors = {i: [j for group in groups if i in group for j in group if j != i] for i in range(len(labels))}\n\ndef accuracy(predictions, truth):\n    if len(predictions) != len(truth) or not truth:\n        raise ValueError("预测和标签须等长且非空")\n    return sum(a == b for a, b in zip(predictions, truth)) / len(truth)\n\nbaseline = [int(x >= 0.5) for x in features]\nprint("仅用自身特征:", format(accuracy(baseline, labels), ".1%"))\nfor alpha in [0.0, 0.25, 0.5, 0.75, 1.0]:\n    mixed = [alpha * features[i] + (1 - alpha) * sum(features[j] for j in neighbors[i]) / len(neighbors[i]) for i in range(len(labels))]\n    predicted = [int(x >= 0.5) for x in mixed]\n    print("alpha =", alpha, "准确率:", format(accuracy(predicted, labels), ".1%"))\nprint("提醒：未使用独立测试集；真实实验需避免标签泄漏。")`,
  metrics: `# 二分类指标演示，只使用 Python 标准库\ntruth = [0, 0, 1, 1, 1, 0, 1, 0]\npredicted = [0, 1, 1, 1, 0, 0, 1, 0]\nassert len(truth) == len(predicted) and len(truth) > 0\ntp = sum(t == 1 and p == 1 for t, p in zip(truth, predicted))\nfp = sum(t == 0 and p == 1 for t, p in zip(truth, predicted))\nfn = sum(t == 1 and p == 0 for t, p in zip(truth, predicted))\nprecision = tp / (tp + fp) if tp + fp else 0\nrecall = tp / (tp + fn) if tp + fn else 0\nf1 = 2 * precision * recall / (precision + recall) if precision + recall else 0\nprint("准确率:", sum(t == p for t, p in zip(truth, predicted)) / len(truth))\nprint("Precision:", precision, "Recall:", recall, "F1:", f1)`,
  split: `# 可复现数据划分演示\nimport random\nrandom.seed(42)\nindices = list(range(30))\nrandom.shuffle(indices)\ntrain, validation, test = indices[:18], indices[18:24], indices[24:]\nassert not (set(train) & set(test))\nassert not (set(validation) & set(test))\nprint("训练集:", train)\nprint("验证集:", validation)\nprint("测试集:", test)\nprint("检查通过：划分无重叠；不要根据测试集调参。")`
};

export function mockResponse(action, data = {}) {
  if (!actions.includes(action)) throw Object.assign(new Error('未知的 AI 任务。'), { status: 400 });
  const invalid = message => { throw Object.assign(new Error(message), { status: 400 }); };
  if (!data || typeof data !== 'object' || Array.isArray(data)) invalid('任务输入必须是对象。');
  if (action === 'explore.suggest') {
    if (typeof data.interest !== 'string' || !data.interest.trim() || data.interest.length > 200) invalid('请用 1 至 200 个字描述兴趣。');
    const interest = data.interest.trim();
    return { field:interest, options:[
      { name:'概念与应用', problem:`「${interest}」在不同资料里怎样定义，有哪些应用？`, reason:'从原始描述入手，先确定术语的含义。', method:'对照综述中的定义与应用实例。', need:'综述、教材或公开案例', baseline:'不同资料中的定义', zh:interest, en:'', synonym:'' },
      { name:'方法与评价', problem:`关于「${interest}」，已有研究怎样比较方法和评价结果？`, reason:'从已有工作中找出一个可比较的问题。', method:'选两项相关工作，列出各自的方法、数据与评价条件。', need:'两项相关工作的原文', baseline:'文献采用的基础方法', zh:interest, en:'', synonym:'' }
    ] };
  }
  if (action === 'paper.translate') {
    if (!Array.isArray(data.lines) || !data.lines.length || data.lines.length > 80 || !data.lines.every(s => typeof s === 'string' && s.length <= 8000)) invalid('翻译片段过长或为空。');
    return { lines: [] };
  }
  if (action === 'paper.latex') {
    if (!Array.isArray(data.equations) || !data.equations.length || data.equations.length > 30 || !data.equations.every(s => typeof s === 'string' && s.length <= 4000)) invalid('公式片段格式无效或过长。');
    return { equations: data.equations.map(s => s.trim()) };
  }
  if (action === 'paper.chat') {
    if (typeof data.question !== 'string' || !data.question.trim() || typeof data.context !== 'string') invalid('请输入问题。');
    const excerpt = cut(data.quote || data.context, 220);
    return { answer: excerpt ? '当前原文线索：\n“' + excerpt + '”\n\n试着指出这段里的比较对象，以及作者给出的证据。接入模型后可以针对你的问题继续解释。' : '当前没有可引用的正文。先导入可读文字，或连接模型后继续提问。' };
  }
  if (action === 'paper.experiment') {
    if (!Array.isArray(data.cards) || (data.edition === 2 ? data.cards.length !== 8 : data.cards.length !== 5) || !Array.isArray(data.sections) || !data.sections.every(s => s && typeof s.id === 'string' && typeof s.text === 'string')) invalid('实验解读的类别或正文格式不正确。');
    return { items: [] };
  }
  if (action === 'search.plan') {
    const query = cut(data.query, 180);
    if (!query) invalid('请填写要优化的检索词。');
    const translated = translateQuery(query);
    const expandedQueries = [];
    if (!/survey|review|综述/i.test(translated) && (data.type === 'all' || data.type === 'survey' || !data.type)) {
      expandedQueries.push(`${translated} survey review`);
    }
    return {
      intent: `围绕「${query}」检索代表性学术文献（本地词典规则）。`,
      primaryQuery: translated,
      expandedQueries,
      arxivQuery: translated,
      keyConcepts: translated.split(/\s+/).filter(w => w.length > 2).slice(0, 5)
    };
  }
  if (action === 'search.rerank') {
    if (!Array.isArray(data.candidates) || !data.candidates.length) invalid('缺少可供重排的候选论文列表。');
    const query = cut(data.query, 180);
    return {
      searchSummary: `本地模式按综合影响力、主题匹配度与引文网络整理了「${query || '当前主题'}」的候选文献。接入大模型 API 后可获得基于摘要的深度语义重排与定制推荐理由。`,
      rankings: data.candidates.slice(0, Math.min(20, Number(data.count) || 8)).map((c, idx) => ({
        id: String(c.id || ''),
        relevance: Math.max(50, 90 - idx * 3),
        type: ['survey', 'method', 'application'].includes(c.type) ? c.type : 'method',
        reason: c.citedByCount ? `全球被引 ${c.citedByCount} 次，与当前检索主题高度相关。` : '来自公开学术数据库高相关性检索结果。',
        highlight: c.type === 'survey' ? '入门综述' : '相关研究'
      })),
      followUpQueries: []
    };
  }
  if ((action === 'reading.analyze' || action === 'experiment.analyze') && (!Array.isArray(data.sections) || !data.sections.every(s => s && typeof s.id === 'string' && typeof s.title === 'string' && typeof s.text === 'string'))) invalid('正文格式无效，请确保每个章节包含编号、标题和文本。');
  if ((action === 'reading.analyze' || action === 'experiment.analyze') && data.sections.length > 300) invalid('正文章节数量过多，请精简或合并后再提交。');
  if (action === 'reading.summary' && data.answers !== undefined && (!Array.isArray(data.answers) || !data.answers.every(a => a && typeof a === 'object'))) invalid('阅读作答格式无效。');
  if (action === 'experiment.evaluate' && (!data.form || typeof data.form !== 'object' || Array.isArray(data.form) || Object.values(data.form).some(value => typeof value !== 'string'))) invalid('实验方案字段必须为文本。');
  if (action === 'experiment.evaluate' && data.related !== undefined && (!Array.isArray(data.related) || data.related.length > 10 || !data.related.every(p => p && typeof p.title === 'string'))) invalid('相关工作需为至多十篇带标题的文献。');
  if (action === 'growth.report' && (!Array.isArray(data.records) || !data.records.every(r => r && typeof r.id === 'string' && typeof r.title === 'string'))) invalid('成长记录格式无效。');
  if (action === 'reading.analyze') {
    if (!Array.isArray(data.sections) || !data.sections.some(s => cut(s.text))) throw Object.assign(new Error('请先导入或填写可阅读的正文。'), { status: 400 });
    const sections = normalizeSections(data.sections, 80);
    const title = cut(data.title, 160) || '已上传论文';
    const specs = [
      { category: '研究问题与动机', pattern: /问题|背景|动机|摘要|引言|introduction|abstract|motivation|problem/i, fallbackIdx: 0 },
      { category: '核心方法与思路', pattern: /方法|模型|架构|假设|机制|算法|method|approach|model|framework/i, fallbackIdx: 1 },
      { category: '关键发现与结论', pattern: /结果|实验|发现|结论|表\s*\d|evaluation|experiment|result|finding|conclusion|table/i, fallbackIdx: 2 },
      { category: '局限与可延伸方向', pattern: /局限|不足|未来|讨论|下一步|limitation|future|discussion|threat/i, fallbackIdx: 3 }
    ];
    const highlights = specs.map((spec, index) => {
      const section = sections.find(s => spec.pattern.test(s.title)) || sections.find(s => spec.pattern.test(s.text)) || sections[Math.min(spec.fallbackIdx, sections.length - 1)];
      const quote = exactQuote(section.text, 140);
      const summary = summarizeText(section.text, 220);
      const normSummary = summary.replace(/\s+/g, ' ').trim();
      const normQuote = quote.replace(/\s+/g, ' ').trim();
      const sentences = splitSentences(section.text).filter(s => s.length >= 8);
      const distinctPoints = sentences
        .map(s => s.slice(0, 120))
        .filter(s => {
          const norm = s.replace(/\s+/g, ' ').trim();
          return norm !== normSummary && norm !== normQuote;
        });
      const keyPoints = distinctPoints.length
        ? distinctPoints.slice(0, 3)
        : sentences.length > 1
          ? sentences.slice(1, 4).map(s => s.slice(0, 120))
          : ['本节内容较精炼，核心要点已概括在上方说明中，可点击原文锚点核对细节。'];
      return {
        id: `hl-${index + 1}`,
        category: spec.category,
        summary,
        keyPoints,
        anchor: { sectionId: section.id, sectionTitle: cut(section.title, 100), quote }
      };
    });
    const firstSummary = summarizeText(sections[0].text, 120);
    return {
      oneLineSummary: `《${title}》聚焦于：${firstSummary}`,
      overview: `本文共解析 ${sections.length} 个章节。核心内容涵盖「${highlights.map(h => h.anchor.sectionTitle).join('」「')}」等部分，已自动梳理问题动机、方法思路、关键结论与局限性，点击任意原文锚点可直接跳转对照原文。`,
      highlights,
      keyTerms: extractKeyTerms(title, sections),
      sectionSummaries: sections.slice(0, 12).map(s => ({
        sectionId: s.id,
        sectionTitle: cut(s.title, 100),
        takeaway: summarizeText(s.text, 150)
      })),
      disclaimer: '当前为本地演示模式自动提取的精读导览；接入真实大模型 API 后可获得更深入的语义解读，关键结论请以原文为准。'
    };
  }
  if (action === 'experiment.analyze') {
    if (!Array.isArray(data.sections) || !data.sections.some(s => cut(s.text))) throw Object.assign(new Error('请先导入或填写可阅读的正文。'), { status: 400 });
    const sections = normalizeSections(data.sections, 80);
    const expPattern = /实验|结果|评估|对照|基线|表\s*\d|图\s*\d|准确率|数据|experiment|evaluation|result|table|baseline|dataset|ablation|metric|accuracy|f1/i;
    const expSections = sections.filter(s => expPattern.test(s.title) || expPattern.test(s.text));
    const hasExperiments = expSections.length > 0;
    const primaryExp = expSections[0] || sections[Math.min(2, sections.length - 1)];

    const isQuestion = s => /[？?]$/.test(s.trim()) || /^(?:能否|是否|怎样|如何|为什么)/.test(s.trim());
    const isTableRow = s => /\|/.test(s);

    const datasetHits = findMatchingLines(sections, /数据|样本|节点|测试集|验证集|划分|dataset|sample|benchmark|split|corpus/i, 2, { exclude: isQuestion });
    const baselineHits = findMatchingLines(sections, /基线|对照|对比|比较|仅用|baseline|compar|control|benchmark|vs\.?/i, 2, { exclude: isQuestion });
    const metricHits = findMatchingLines(sections, /准确率|精确率|召回率|F1|误差|MAE|RMSE|AUC|指标|得分|accuracy|precision|recall|metric|score|\d+(?:\.\d+)?\s*%/i, 2, {
      exclude: isQuestion,
      prefer: s => /实验|结果|评估|对照|表\s*\d|experiment|evaluation|result|table/i.test(s.title)
    });
    const variableHits = findMatchingLines(sections, /变量|参数|权重|消融|阈值|α|alpha|比例|超参|ablation|hyperparameter|variable|parameter/i, 2, { exclude: isQuestion });
    const implHits = findMatchingLines(sections, /重复|种子|置信|标准差|CPU|GPU|时间|预算|代码|复现|seed|repeat|std|confidence|reproduc/i, 2, { exclude: isQuestion });
    const limitPattern = /局限|不足|缺陷|偏差|泄漏|替代解释|未证明|没有独立|没有.*重复|没有.*比较|样本(?:只有|较小|有限|过小)|未能|尚未|受限于|缺乏|风险|limitation|leakage|bias|threat|caveat|drawback|without (?:independent|repeated|control)|small sample/i;
    const limitHits = findMatchingLines(sections, limitPattern, 3, {
      exclude: s => isQuestion(s) || isTableRow(s),
      prefer: s => /局限|不足|讨论|风险|limitation|discussion|threat/i.test(s.title)
    });

    const keyResultSections = expSections.length ? expSections.slice(0, 3) : [primaryExp];
    const keyResults = keyResultSections.map((sec, idx) => ({
      title: cut(sec.title, 80) || `核心实验发现 ${idx + 1}`,
      finding: summarizeText(sec.text, 220),
      anchor: { sectionId: sec.id, sectionTitle: cut(sec.title, 100), quote: exactQuote(sec.text, 140) }
    }));

    const strengths = [];
    if (baselineHits.length) strengths.push(`设置了对照或基线比较：${baselineHits[0].text}`);
    if (metricHits.length) strengths.push(`采用了明确的定量评价指标：${metricHits[0].text}`);
    if (variableHits.length) strengths.push(`对关键变量或超参数进行了拆解分析：${variableHits[0].text}`);
    if (!strengths.length) strengths.push('正文结构清晰，便于结合原文章节定位核查论证过程。');

    const flaws = limitHits.length
      ? limitHits.map(h => h.text)
      : ['演示模式基于关键词提取，建议接入大模型 API 深度核查基线公平性、样本规模与统计显著性。'];

    const suggestions = [
      '在相同数据划分与计算预算下，补充强基线或消融对照，验证各核心组件的独立贡献。',
      '增加多随机种子重复实验并报告均值与离散程度（如标准差或置信区间），排除单次偶然波动。',
      '检查是否存在数据或标签泄漏，并在更大规模或跨分布公开数据集上验证结论的适用边界。'
    ];

    const joinHits = hits => hits.map(h => h.text).reduce((acc, cur) => {
      if (!acc) return cur;
      return /[。！？；]$/.test(acc) ? `${acc} ${cur}` : `${acc}；${cur}`;
    }, '');

    return {
      overview: hasExperiments
        ? `在上传的 ${sections.length} 个章节中，识别到 ${expSections.length} 个与实验设计或结果评估直接相关的章节（核心位于「${cut(primaryExp.title, 60)}」）。${summarizeText(primaryExp.text, 160)}`
        : '正文中未检测到明显的定量实验或数据评测章节，以下基于全文内容自动梳理可核查的实证线索与后续实验建议。',
      hasExperiments,
      setup: {
        datasets: datasetHits.length ? joinHits(datasetHits) : '原文未明确说明具体数据集规模或训练/验证/测试划分方式。',
        baselines: baselineHits.length ? joinHits(baselineHits) : '原文未明确说明对比基线或对照组设置。',
        metrics: metricHits.length ? joinHits(metricHits) : '原文未明确说明定量评价指标。',
        variables: variableHits.length ? joinHits(variableHits) : '原文未明确说明自变量调节或消融实验设计。',
        implementation: implHits.length ? joinHits(implHits) : '原文未明确说明算力环境、随机种子或重复实验次数。'
      },
      keyResults,
      rigor: {
        strengths,
        flaws,
        reproducibility: implHits.length
          ? `文中提及了部分实现或复现条件（${implHits[0].text}），仍建议核对完整代码、数据许可与超参数细节。`
          : '正文未提供完整的随机种子、重复次数或运行环境说明，直接复现前需补充核查实验细节。',
        suggestions
      },
      disclaimer: '当前为本地演示模式自动提取的实验分析；接入真实大模型 API 后可获得更深度的实验批判与复现评估，具体数值请以原文图表为准。'
    };
  }
  if (action === 'reading.feedback') {
    const answer = cut(data.answer, 8000);
    if (!answer) throw Object.assign(new Error('请先写下你的理解，再获取反馈。'), { status: 400 });
    const concrete = /原文|第.{0,5}[节页章]|表\s*\d|图\s*\d|“|「|[0-9]+\s*%|quote|section|table/i.test(answer);
    const reasoning = /因为|因此|但|依据|条件|由于|because|however|evidence/i.test(answer);
    return { comment: `已记录你的回答。${concrete ? '检测到定位或证据线索，建议核对引用是否准确。' : '建议补充章节、图表或原文片段，方便别人核对。'}${reasoning ? '检测到推理连接，下一步可以检查是否存在其他解释。' : '尝试补上从证据到判断的理由。'}`,
      nextQuestion: '如果改变数据条件或对照方式，你现在的判断还成立吗？', disclaimer: '演示反馈只检查表达结构，不判断答案正确性。' };
  }
  if (action === 'reading.summary') {
    const answers = Array.isArray(data.answers) ? data.answers.filter(a => cut(a.answer)) : [];
    return { understanding: answers.map(a => ({ question: cut(a.question, 400), answer: cut(a.answer, 1500), hintsUsed: Number(a.hintsUsed) || 0 })),
      unresolved: cut(data.unresolved, 3000), next: '回到证据尚不充分的章节；将一个未解决的问题转成可比较的实验方案。', disclaimer: '根据已保存回答整理，不推断你未表达的认识。' };
  }
  if (action === 'experiment.evaluate') {
    const f = data.form || {};
    if (!cut(f.question) || !cut(f.hypothesis)) throw Object.assign(new Error('请至少填写研究问题与研究假设。'), { status: 400 });
    const related = Array.isArray(data.related) ? data.related.slice(0, 10) : [];
    const repeat = /重复|种子|标准差|置信|repeat|seed/i.test(f.metrics + ' ' + f.steps);
    const split = /划分|测试集|验证集|split|test/i.test(f.data);
    return { scope: related.length ? `仅参考本次已关联的 ${related.length} 篇文献元数据，未读取全文，不能判定新颖性。` : '尚未关联相关工作；新颖性暂不能判断。', dimensions: [
      { dimension: '新颖性', evidence: related.length ? related.map(p => cut(p.title, 100)).join('；') : '缺少检索到的相关工作。', judgment: '待人工对比问题、方法与场景，不能据此声称首次提出。', uncertainty: '当前只比较标题和方案字段，未分析相关工作全文。', suggestion: '在相关工作中逐篇记录相似点与差异，限定检索词、来源和时间范围。' },
      { dimension: '可行性', evidence: `数据：${cut(f.data) || '未填写'}；资源：${cut(f.resources) || '未填写'}`, judgment: f.data && f.resources ? '已有数据和资源描述，仍需验证访问权限与运行条件。' : '数据或资源信息不足，暂不能确认。', uncertainty: '未实际下载数据，也未验证设备性能和所需技能。', suggestion: '先用小样本跑通基线，确认许可、依赖与数据获取方式。' },
      { dimension: '时间成本', evidence: `步骤：${cut(f.steps) || '未填写'}`, judgment: '演示估算：在已有可用数据、个人电脑、小规模 CPU 实验的假设下，准备 0.5—2 天，基线 1—3 天，比较与分析 1—3 天。', uncertainty: '不是根据真实数据规模测算；下载、清洗、学习与调试可能显著增加时间。', suggestion: '先完成一次小样本试跑，再按实际耗时修订每阶段范围。' },
      { dimension: '金钱与资源成本', evidence: `已填资源约束：${cut(f.resources) || '未提供'}`, judgment: '演示预算：已有设备、公开免费数据、只做小规模 CPU 验证时，新增费用约 0—100 元；不包含设备采购或大规模训练。', uncertainty: '尚未核实数据收费、算力单价和具体运行时长。', suggestion: '列出数据、设备与算力开支，并设置可接受的费用上限。' },
      { dimension: '实验严谨性', evidence: `对照：${cut(f.controls) || '未填写'}；指标：${cut(f.metrics) || '未填写'}`, judgment: `${f.controls ? '已描述对照条件。' : '需要补充基线和控制变量。'}${split ? '检测到数据划分描述。' : '建议明确训练/验证/测试划分。'}${repeat ? '检测到重复或不确定性报告安排。' : '建议增加随机重复与误差范围。'}`, uncertainty: '规则只检查字段与关键词，不保证实际方案公平，也不验证统计结论。', suggestion: '保持数据、预算与指标一致，避免测试标签泄漏；保留随机种子和失败样本。' }
    ], missing: Object.entries(fieldLabels).filter(([k]) => !['title', 'changeReason'].includes(k) && !cut(f[k])).map(([, label]) => label) };
  }
  if (action === 'code.generate') {
    const task = Object.hasOwn(codeTemplates, data.task) ? data.task : 'graph';
    return { code: codeTemplates[task], explanation: '演示服务返回所选任务的预置 Python 模板，不进行任意代码生成。你可以编辑后实际运行。', task };
  }
  if (action === 'code.debug') {
    const code = String(data.code || '').slice(0, 30000), error = cut(data.error, 4000);
    let fixed = code.replace(/\bpritn\s*\(/g, 'print(').replace(/\bprnit\s*\(/g, 'print(');
    const tips = /ZeroDivisionError/.test(error) ? '检查分母是否为零，为空数据与空邻居集合增加分支。' : /NameError/.test(error) ? '检查变量与函数拼写，以及使用前是否定义。' : /SyntaxError|IndentationError/.test(error) ? '检查冒号、括号与缩进；Python 同一代码块需要一致缩进。' : /ModuleNotFoundError|ImportError/.test(error) ? '初版只提供 Python 标准库；请移除第三方依赖或改用标准库实现。' : '先找到报错行，用最小输入复现，再检查输入类型、边界条件与预期输出。';
    return { code: fixed, changed: fixed !== code, explanation: `${tips}${fixed !== code ? '检测并修复了 print 的常见拼写错误，请再次运行验证。' : '未做自动修改。下面的代码保留原样，请按提示编辑。'}演示调试不是通用编程助手。` };
  }
  if (action === 'growth.report') return { markdown: buildReport(Array.isArray(data.records) ? data.records : [], cut(data.topic, 200) || '全部主题') };
}

export async function callAI(action, data, config, complete = chatCompletion, options = {}) {
  const connection = connectionConfig(config, options);
  const baseline = mockResponse(action, data);
  const isDemo = connection.provider === 'mock';
  const taskInput = (action === 'reading.analyze' || action === 'experiment.analyze') && Array.isArray(data?.sections) && data.sections.length > 80
    ? { ...data, sections: normalizeSections(data.sections, 80) }
    : data;
  const result = isDemo ? baseline : await modelTask(action, taskInput, baseline, messages => complete(connection, messages));
  return { provider: connection.provider, isDemo, model: connection.model, generatedAt: new Date().toISOString(), result };
}

export async function testAI(config, complete = chatCompletion, options = {}) {
  const connection = connectionConfig(config, options);
  if (connection.provider === 'mock') return { provider: 'mock', isDemo: true };
  const raw = await complete(connection, [{ role: 'system', content: '只返回一个合法 JSON 对象，不要附加任何解释或代码块。' }, { role: 'user', content: '请回复 JSON：{"ok":true}' }], { test: true });
  const parsed = extractJsonObject(raw);
  if (!parsed || parsed.ok !== true) {
    throw Object.assign(new Error('模型已连接，但未返回测试所需的 JSON，请换一个能稳定输出 JSON 的模型。'), { status: 422 });
  }
  return { provider: connection.provider, model: connection.model, isDemo: false };
}
