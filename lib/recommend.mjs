export const clean = value => String(value ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
export const normalizeDoi = value => String(value ?? '').trim().toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '').replace(/^doi:\s*/, '');
export const aliases = {
  '图神经网络': 'graph neural networks', '图算法': 'graph algorithms', '推荐系统': 'recommender systems',
  '知识图谱': 'knowledge graph', '机器学习': 'machine learning', '深度学习': 'deep learning',
  '自然语言处理': 'natural language processing', '计算机视觉': 'computer vision',
  '大语言模型': 'large language models', '大模型': 'large language models',
  '目标检测': 'object detection', '强化学习': 'reinforcement learning',
  '数据结构': 'data structures', '联邦学习': 'federated learning', '医学图像': 'medical imaging',
  '时间序列': 'time series forecasting', '图神经网络在推荐系统中的应用': 'graph neural networks recommender systems',
  '自动几何定理证明': 'automated geometric theorem proving',
  '几何定理自动证明': 'automated geometric theorem proving',
  '智能体的任务执行与可靠性': 'AI agent task evaluation reliability',
  '高效推理与模型服务': 'LLM inference serving latency throughput',
  '后量子密码迁移': 'post-quantum cryptography migration',
  '叠层光伏': 'perovskite silicon tandem solar cells',
  '暗能量观测': 'dark energy spectroscopic survey cosmology',
  '数据驱动天气预报': 'machine learning weather forecasting',
  '脑连接图谱': 'brain connectome mapping',
  '自动化与职业任务': 'AI automation occupational tasks labor',
  '智能辅导与迁移': 'intelligent tutoring systems learning transfer',
  '数字人文与古卷释读': 'digital humanities Herculaneum scroll virtual unwrapping',
  '低资源语言记录': 'low-resource language automatic speech recognition',
  '具身智能': 'embodied AI robotics', '多模态大模型': 'multimodal large language models',
  '检索增强生成': 'retrieval augmented generation', '扩散模型': 'diffusion models',
  '智能体': 'AI agents', '大模型推理': 'LLM reasoning inference',
  '因果推断': 'causal inference', '异常检测': 'anomaly detection',
  '对比学习': 'contrastive learning', '持续学习': 'continual learning',
  '模型压缩': 'model compression quantization pruning', '代码生成': 'code generation LLM',
  '蛋白质结构预测': 'protein structure prediction', '药物发现': 'AI drug discovery'
};

export function translateQuery(q) {
  const trimmed = String(q ?? '').trim();
  if (!trimmed) return '';
  if (aliases[trimmed]) return aliases[trimmed];
  // Partial / compound Chinese translation fallback for common terms + suffixes (e.g. "图神经网络综述")
  if (/[\u4e00-\u9fff]/.test(trimmed)) {
    const matched = [];
    let remainder = trimmed;
    const sortedKeys = Object.keys(aliases).sort((a, b) => b.length - a.length);
    for (const zh of sortedKeys) {
      if (remainder.includes(zh)) {
        matched.push(aliases[zh]);
        remainder = remainder.replaceAll(zh, ' ');
      }
    }
    if (matched.length) {
      if (/综述|回顾|进展|概述/.test(remainder)) matched.push('survey review');
      if (/应用|实践|案例/.test(remainder)) matched.push('application');
      if (/优化|加速|高效/.test(remainder)) matched.push('optimization efficiency');
      if (/评测|基准|可靠性/.test(remainder)) matched.push('benchmark evaluation');
      const leftoverAscii = remainder.match(/[A-Za-z0-9][A-Za-z0-9+-]*/g) || [];
      return [...new Set([...matched, ...leftoverAscii])].join(' ').trim();
    }
  }
  return trimmed;
}

const SURVEY_FALSE_POSITIVE = /\b(?:book review|peer review|code review|film review|product review|review of the book)\b/i;
const SURVEY_TITLE_RE = /\b(?:survey|review|overview|tutorial|primer|taxonomy|state[- ]of[- ]the[- ]art)\b|综述/i;
const SURVEY_ABSTRACT_RE = /\b(?:in this survey|this survey|this review paper|we review|comprehensive review|systematic review|we provide a comprehensive overview|we present a taxonomy)\b/i;
const APP_TITLE_RE = /\b(?:application|applications|case study|applied|deployment|in practice|real[- ]world)\b|应用/i;
const APP_ABSTRACT_RE = /\b(?:real[- ]world deployment|industrial deployment|clinical application|case study in)\b/i;

export function classifyPaper({ title = '', abstract = '', venue = '', oaType = '' }) {
  const cleanTitle = clean(title);
  const cleanAbstract = clean(abstract);
  const cleanVenue = clean(venue);
  const normalizedOaType = String(oaType || '').toLowerCase();

  if (!SURVEY_FALSE_POSITIVE.test(cleanTitle)) {
    if (normalizedOaType === 'review') return 'survey';
    if (SURVEY_TITLE_RE.test(cleanTitle)) return 'survey';
    if (/\b(?:reviews?|surveys?)\b/i.test(cleanVenue) && !/peer|book/i.test(cleanVenue)) return 'survey';
    if (cleanAbstract && SURVEY_ABSTRACT_RE.test(cleanAbstract.slice(0, 700))) return 'survey';
  }
  if (APP_TITLE_RE.test(cleanTitle)) return 'application';
  if (cleanAbstract && APP_ABSTRACT_RE.test(cleanAbstract.slice(0, 700))) return 'application';
  return 'method';
}

const TYPE_LABELS = { survey: '综述论文', method: '方法 / 研究', application: '应用研究' };

export function normalizeWorks(items) {
  const seen = new Set();
  return (items || []).flatMap((x, index) => {
    if (!x || typeof x !== 'object') return [];
    const isUnified = Boolean(x.sourcesList || x.openalexId || x.arxivId || (typeof x.title === 'string' && x.id));
    const doi = normalizeDoi(isUnified ? x.doi : x.DOI);
    const openalexId = isUnified ? (x.openalexId || null) : null;
    const arxivId = isUnified ? (x.arxivId || null) : null;
    const id = isUnified ? (doi || x.id || openalexId || arxivId) : doi;
    const title = clean(Array.isArray(x.title) ? x.title[0] : x.title);
    if (!id || !title || seen.has(id)) return [];
    seen.add(id);

    const abstract = isUnified ? clean(x.abstract || '') : clean(x.abstract || '');
    const venue = isUnified
      ? (clean(x.venue) || '未提供出版来源')
      : (clean(x['container-title']?.[0]) || '未提供出版来源');
    const oaType = isUnified ? (x.oaType || '') : clean(x.type || '').toLowerCase();
    const type = classifyPaper({ title, abstract, venue, oaType });
    const year = isUnified
      ? (Number(x.year) || null)
      : (Number(x.published?.['date-parts']?.[0]?.[0]) || null);

    const authors = isUnified
      ? (Array.isArray(x.authors) ? x.authors.slice(0, 6).map(clean).filter(Boolean) : [])
      : (x.author || []).slice(0, 5).map(a => clean([a.given, a.family].filter(Boolean).join(' '))).filter(Boolean);

    const references = isUnified
      ? [...new Set((x.references || []).map(r => (String(r).startsWith('openalex:') ? String(r) : normalizeDoi(r))).filter(Boolean))]
      : [...new Set((x.reference || []).map(r => normalizeDoi(r.DOI)).filter(Boolean))];

    const citedByCountRaw = isUnified ? x.citedByCount : x['is-referenced-by-count'];
    const citedByCount = citedByCountRaw !== null && citedByCountRaw !== undefined && Number.isFinite(Number(citedByCountRaw))
      ? Number(citedByCountRaw)
      : null;

    const url = isUnified
      ? (x.url || (doi ? `https://doi.org/${encodeURI(doi)}` : ''))
      : `https://doi.org/${encodeURI(id)}`;

    return [{
      id,
      doi: doi || null,
      openalexId,
      arxivId,
      title,
      abstract,
      year,
      type,
      typeLabel: TYPE_LABELS[type],
      authors,
      venue,
      url,
      pdfUrl: isUnified ? (x.pdfUrl || null) : null,
      isOpenAccess: isUnified ? Boolean(x.isOpenAccess || x.pdfUrl) : false,
      topics: isUnified && Array.isArray(x.topics) ? x.topics.slice(0, 4) : [],
      sourcesList: isUnified && Array.isArray(x.sourcesList) ? x.sourcesList : ['Crossref'],
      citedByCount,
      relevanceRank: isUnified && Number.isFinite(x.relevanceRank) ? x.relevanceRank : index + 1,
      relevanceScore: isUnified && Number.isFinite(x.relevanceScore) ? x.relevanceScore : null,
      references,
      referenceCount: isUnified ? (x.referenceCount ?? references.length) : (x.reference?.length || 0)
    }];
  });
}

export function countCitations(papers) {
  const aliasToCanonical = new Map();
  for (const p of papers) {
    aliasToCanonical.set(p.id, p.id);
    if (p.doi) aliasToCanonical.set(p.doi, p.id);
    if (p.openalexId) aliasToCanonical.set(p.openalexId, p.id);
  }
  const sources = new Map();
  for (const source of papers) {
    const citedTargets = new Set();
    for (const ref of source.references || []) {
      const canonical = aliasToCanonical.get(ref) || ref;
      if (canonical === source.id) continue;
      citedTargets.add(canonical);
    }
    for (const target of citedTargets) {
      if (!sources.has(target)) sources.set(target, new Set());
      sources.get(target).add(source.id);
    }
  }
  return sources;
}

export function topologicalSort(nodes, edges) {
  const ids = new Set(nodes.map(n => n.id));
  const degree = new Map(nodes.map(n => [n.id, 0]));
  const graph = new Map(nodes.map(n => [n.id, new Set()]));
  for (const [a, b] of edges) {
    if (!ids.has(a) || !ids.has(b) || a === b || graph.get(a).has(b)) continue;
    graph.get(a).add(b); degree.set(b, degree.get(b) + 1);
  }
  const queue = nodes.filter(n => degree.get(n.id) === 0);
  const result = [];
  while (queue.length) {
    const node = queue.shift(); result.push(node);
    for (const next of graph.get(node.id)) {
      degree.set(next, degree.get(next) - 1);
      if (degree.get(next) === 0) queue.push(nodes.find(n => n.id === next));
    }
  }
  return { nodes: result.length === nodes.length ? result : nodes, hasCycle: result.length !== nodes.length };
}

function createsCycle(nodes, existingEdges, newEdge) {
  return topologicalSort(nodes, [...existingEdges, newEdge]).hasCycle;
}

export function makeRoute(papers) {
  const stageOf = p => p.type === 'survey' ? 0 : p.type === 'application' ? 2 : 1;
  const sorted = [...papers].sort((a, b) => stageOf(a) - stageOf(b) || (a.year ?? 9999) - (b.year ?? 9999) || (a.relevanceRank ?? 999) - (b.relevanceRank ?? 999));
  const selectedIds = new Set(sorted.map(p => p.id));

  // Start with pedagogical stage edges
  const edges = sorted.flatMap(a => sorted.filter(b => stageOf(a) < stageOf(b)).map(b => [a.id, b.id]));

  // Add genuine intra-list citation prerequisites (cited earlier paper -> citing later paper) within same stage
  const citationEdges = [];
  for (const paper of sorted) {
    for (const src of paper.sources || []) {
      if (!selectedIds.has(src.id) || src.id === paper.id) continue;
      const citingPaper = sorted.find(p => p.id === src.id);
      if (!citingPaper) continue;
      // Only add citation prerequisite paper -> citingPaper if stage is compatible and acyclic
      if (stageOf(paper) <= stageOf(citingPaper)) {
        const edge = [paper.id, citingPaper.id];
        const exists = edges.some(([a, b]) => a === edge[0] && b === edge[1]);
        if (!exists && !createsCycle(sorted, edges, edge)) {
          edges.push(edge);
          citationEdges.push(edge);
        } else if (exists) {
          citationEdges.push(edge);
        }
      }
    }
  }

  const { nodes, hasCycle } = topologicalSort(sorted, edges);
  const citedByInRoute = new Map();
  for (const [citedId, citingId] of citationEdges) {
    if (!citedByInRoute.has(citingId)) citedByInRoute.set(citingId, []);
    const citedPaper = sorted.find(p => p.id === citedId);
    if (citedPaper) citedByInRoute.get(citingId).push(citedPaper.title);
  }

  const rule = citationEdges.length
    ? `阅读路线结合了 ${citationEdges.length} 条真实引文先后关系（先读被引前作，再读后续工作）与“综述 → 方法 → 应用”的阶段建议。`
    : '规则建议：先综述建立背景，再按年份了解方法演进，最后阅读应用。阶段依赖是教学建议，未经逐篇先修关系验证。';

  return {
    hasCycle,
    edges,
    citationEdges,
    rule,
    steps: nodes.map((p, index) => {
      const prereqs = citedByInRoute.get(p.id) || [];
      const baseReason = p.type === 'survey'
        ? '先建立领域框架，梳理问题分类与常见方法。'
        : p.type === 'application'
          ? '结合具体任务，观察方法如何落地及如何评价。'
          : '按发表年份与脉络理解方法演进；关注问题、核心机制与实验比较。';
      const reason = prereqs.length
        ? `${baseReason}（引用了前序论文：${prereqs[0].slice(0, 48)}${prereqs[0].length > 48 ? '…' : ''}）`
        : baseReason;
      return {
        id: p.id,
        order: index + 1,
        stage: ['背景与全貌', '方法与演进', '应用与实践'][stageOf(p)],
        reason
      };
    })
  };
}

function lexicalOverlap(paper, queryTerms) {
  if (!queryTerms.length) return 0;
  const titleText = `${paper.title || ''} ${(paper.topics || []).join(' ')}`.toLowerCase();
  const absText = (paper.abstract || '').toLowerCase();
  let hits = 0;
  for (const term of queryTerms) {
    if (titleText.includes(term)) hits += 1;
    else if (absText.includes(term)) hits += 0.55;
  }
  return Math.min(1, hits / queryTerms.length);
}

function extractQueryTerms(query = '', keyConcepts = []) {
  const stop = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'using', 'based', 'via', 'into', 'over', 'under', 'study', 'paper', 'papers', 'research', 'of', 'in', 'on', 'to', 'a', 'an']);
  const combined = `${query} ${(keyConcepts || []).join(' ')}`.toLowerCase();
  const tokens = combined.match(/[a-z0-9][a-z0-9+-]{1,}|[\u4e00-\u9fff]{2,}/g) || [];
  return [...new Set(tokens.filter(t => !stop.has(t)))].slice(0, 14);
}

function computeCompositeScore(paper, { maxRank, maxFreq, queryTerms, currentYear }) {
  // 1. Relevance signal (0..45)
  const denom = Math.max(10, maxRank - 1);
  const rankSignal = Math.max(0, 1 - (Math.max(1, paper.relevanceRank) - 1) / denom);
  const overlap = lexicalOverlap(paper, queryTerms);
  const relevancePoints = queryTerms.length
    ? (rankSignal * 22 + overlap * 23)
    : (rankSignal * 42);

  // 2. Global citation impact with recency fairness & topical relevance gating (0..35)
  // Gate citation boost by topical overlap so mega-cited generic papers (e.g. GPT-4) don't hijack specific topic queries.
  const relevanceGate = queryTerms.length ? (0.25 + 0.75 * overlap) : 1;
  let impactPoints = 0;
  if (paper.citedByCount !== null && paper.citedByCount !== undefined) {
    const rawImpact = Math.min(1, Math.log10(1 + Math.max(0, paper.citedByCount)) / 4); // ~10,000 cites saturates
    const age = paper.year ? Math.max(1, currentYear - paper.year + 1) : 5;
    const velocity = Math.min(1, Math.log10(1 + Math.max(0, paper.citedByCount) / age) / 2.7);
    impactPoints = (rawImpact * 20 + velocity * 15) * relevanceGate;
  } else if (paper.year && paper.year >= currentYear - 1) {
    // Fresh arXiv preprints don't have citations yet — give neutral recency credit
    impactPoints = 14 * relevanceGate;
  }

  // 3. Local citation network signal (0..12)
  const localPoints = maxFreq > 0 ? (paper.frequency / maxFreq) * 12 : 0;

  // 4. Metadata usability bonus (0..8)
  const metaPoints = (paper.abstract ? 4 : 0) + (paper.pdfUrl ? 3 : 0) + (paper.sourcesList?.length > 1 ? 1 : 0);

  return Math.round((relevancePoints + impactPoints + localPoints + metaPoints) * 10) / 10;
}

function buildRuleReason(p, isRichMode) {
  if (!isRichMode) {
    return p.frequency
      ? `在本次候选集合中，被 ${p.frequency} 篇不同来源论文引用，可作为当前主题的阅读线索。`
      : '来自当前主题候选集合；可识别的候选引用为 0，不代表论文没有引用或价值。';
  }
  const parts = [];
  if (p.citedByCount !== null && p.citedByCount >= 50) parts.push(`全球被引 ${p.citedByCount.toLocaleString('en-US')} 次`);
  else if (p.citedByCount !== null && p.citedByCount > 0) parts.push(`全球被引 ${p.citedByCount} 次`);
  if (p.frequency > 0) parts.push(`候选集内被 ${p.frequency} 篇论文引用`);
  if (p.type === 'survey') parts.push('适合作为领域入门综述');
  else if (p.year && p.year >= new Date().getFullYear() - 1) parts.push('近期前沿进展');
  if (p.pdfUrl) parts.push('提供开放获取 PDF');
  return parts.length
    ? `${parts.join('，')}。`
    : `与检索主题相关度较高（来源：${(p.sourcesList || ['学术数据库']).join(' + ')}）。`;
}

export function applyLLMRerank(recommendation, rerankResult, options = {}) {
  if (!rerankResult || !Array.isArray(rerankResult.rankings) || !rerankResult.rankings.length) {
    return recommendation;
  }
  const pool = recommendation._eligiblePool || recommendation.papers;
  const byId = new Map(pool.map(p => [p.id, p]));
  const rankMap = new Map();
  for (const item of rerankResult.rankings) {
    if (!item || typeof item.id !== 'string' || !byId.has(item.id) || rankMap.has(item.id)) continue;
    rankMap.set(item.id, item);
  }
  if (!rankMap.size) return recommendation;

  const count = Math.max(5, Math.min(20, Number(options.count) || recommendation.papers.length || 8));
  const enriched = pool.map(p => {
    const ai = rankMap.get(p.id);
    if (!ai) return p;
    const validType = ['survey', 'method', 'application'].includes(ai.type) ? ai.type : p.type;
    const llmRelevance = Math.max(0, Math.min(100, Math.round(Number(ai.relevance) || 0)));
    const blendedScore = Math.round((llmRelevance * 0.68 + Math.min(100, p.score || 50) * 0.32) * 10) / 10;
    return {
      ...p,
      type: validType,
      typeLabel: TYPE_LABELS[validType],
      llmRelevance,
      llmHighlight: ai.highlight || '',
      score: blendedScore,
      reason: ai.reason || p.reason,
      aiReason: true
    };
  });

  enriched.sort((a, b) => (b.llmRelevance ?? -1) - (a.llmRelevance ?? -1) || (b.score ?? 0) - (a.score ?? 0) || a.relevanceRank - b.relevanceRank);

  let selected = enriched.slice(0, count);
  if ((!options.type || options.type === 'all') && selected.length >= 2) {
    for (const type of ['survey', 'method']) {
      if (selected.some(p => p.type === type)) continue;
      const replacement = enriched.find(p => p.type === type);
      if (replacement) {
        const replaceIndex = selected.findLastIndex(p => selected.filter(s => s.type === p.type).length > 1);
        if (replaceIndex >= 0) selected[replaceIndex] = replacement;
      }
    }
  }
  selected.sort((a, b) => (b.llmRelevance ?? -1) - (a.llmRelevance ?? -1) || (b.score ?? 0) - (a.score ?? 0) || a.relevanceRank - b.relevanceRank);

  const route = makeRoute(selected);
  selected = selected.map(p => ({ ...p, readOrder: route.steps.find(s => s.id === p.id).order }));

  const warnings = recommendation.warnings.filter(w => !w.includes('未识别到综述论文'));
  if (!selected.some(p => p.type === 'survey') && (!options.type || options.type === 'all')) {
    warnings.push('当前候选集合未识别到综述论文，可补充使用英文主题加 survey 检索。');
  }

  return {
    ...recommendation,
    papers: selected,
    route,
    stats: {
      ...recommendation.stats,
      recommended: selected.length,
      surveyCount: selected.filter(p => p.type === 'survey').length,
      openAccessCount: selected.filter(p => p.pdfUrl || p.isOpenAccess).length
    },
    warnings
  };
}

export function recommend(items, options = {}) {
  const pool = normalizeWorks(items);
  const citations = countCitations(pool);
  const from = Number(options.from) || 0, to = Number(options.to) || 9999;
  const available = pool.filter(p =>
    (!from || (p.year !== null && p.year >= from))
    && (to === 9999 || (p.year !== null && p.year <= to))
    && (!options.type || options.type === 'all' || p.type === options.type)
  );

  // Detect rich multi-source mode (has global citation counts, abstracts, or non-Crossref sources)
  const isRichMode = Boolean(options.richMode) || pool.some(p =>
    p.citedByCount !== null || Boolean(p.abstract) || Boolean(p.pdfUrl) || (p.sourcesList || []).some(s => s !== 'Crossref')
  );
  const queryTerms = extractQueryTerms(options.query || '', options.keyConcepts || []);
  const maxRank = Math.max(1, ...available.map(p => p.relevanceRank || 1));
  const currentYear = new Date().getFullYear();

  const preliminary = available.map(p => {
    const sources = [...(citations.get(p.id) || [])].map(id => {
      const source = pool.find(x => x.id === id);
      return { id, title: source.title, year: source.year, url: source.url };
    });
    return { ...p, references: undefined, frequency: sources.length, sources };
  });

  const maxFreq = Math.max(0, ...preliminary.map(p => p.frequency));
  const ranked = preliminary.map(p => {
    const score = isRichMode
      ? computeCompositeScore(p, { maxRank, maxFreq, queryTerms, currentYear })
      : null;
    return {
      ...p,
      score,
      reason: buildRuleReason(p, isRichMode)
    };
  });

  const sortMode = options.sort || (isRichMode ? 'smart' : 'frequency');
  if (!isRichMode || sortMode === 'frequency') {
    ranked.sort((a, b) => b.frequency - a.frequency || a.relevanceRank - b.relevanceRank);
  } else if (sortMode === 'citations') {
    ranked.sort((a, b) => (b.citedByCount ?? -1) - (a.citedByCount ?? -1) || (b.score ?? 0) - (a.score ?? 0));
  } else if (sortMode === 'year') {
    ranked.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.score ?? 0) - (a.score ?? 0));
  } else {
    ranked.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.frequency - a.frequency || a.relevanceRank - b.relevanceRank);
  }

  const count = Math.max(5, Math.min(20, Number(options.count) || 8));
  let selected = ranked.slice(0, count);
  if ((!options.type || options.type === 'all') && selected.length >= 2) {
    for (const type of ['survey', 'method']) {
      if (selected.some(p => p.type === type)) continue;
      const replacement = ranked.find(p => p.type === type);
      if (replacement) {
        const replaceIndex = selected.findLastIndex(p => selected.filter(s => s.type === p.type).length > 1);
        if (replaceIndex >= 0) selected[replaceIndex] = replacement;
      }
    }
  }

  if (!isRichMode || sortMode === 'frequency') {
    selected.sort((a, b) => b.frequency - a.frequency || a.relevanceRank - b.relevanceRank);
  } else if (sortMode === 'citations') {
    selected.sort((a, b) => (b.citedByCount ?? -1) - (a.citedByCount ?? -1) || (b.score ?? 0) - (a.score ?? 0));
  } else if (sortMode === 'year') {
    selected.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.score ?? 0) - (a.score ?? 0));
  } else {
    selected.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.frequency - a.frequency || a.relevanceRank - b.relevanceRank);
  }

  const route = makeRoute(selected);
  selected = selected.map(p => ({ ...p, readOrder: route.steps.find(s => s.id === p.id).order }));

  const withReferences = pool.filter(p => p.referenceCount > 0).length;
  const withDoiReferences = pool.filter(p => p.references.length > 0).length;
  const openAccessCount = selected.filter(p => p.pdfUrl || p.isOpenAccess).length;

  return {
    papers: selected,
    _eligiblePool: options.includePool ? ranked.slice(0, 28) : undefined,
    route,
    stats: {
      candidates: pool.length,
      eligible: ranked.length,
      recommended: selected.length,
      sourcesWithReferences: withReferences,
      sourcesWithDoiReferences: withDoiReferences,
      identifiableReferences: citations.size,
      surveyCount: selected.filter(p => p.type === 'survey').length,
      openAccessCount
    },
    scope: isRichMode
      ? '综合排序融合主题相关性、全球被引影响力（含年份均衡）、候选集内引文网络及开放获取完整性；接入大模型后叠加语义重排与定制推荐理由。'
      : '频率 = 本次候选集合内引用该论文的不同来源论文数；按来源 DOI 去重，忽略自引，仅匹配参考文献中的 DOI。筛选不改变候选统计集合。',
    warnings: [
      ...(!isRichMode && withDoiReferences < pool.length ? ['部分候选论文未提供可识别的 DOI 参考文献，频率可能低估。'] : []),
      ...(ranked.length < 5 ? ['当前筛选下不足 5 篇，请放宽年份、类型或更换关键词。'] : []),
      ...(!selected.some(p => p.type === 'survey') && (!options.type || options.type === 'all') ? ['当前候选集合未识别到综述论文，可补充使用英文主题加 survey 检索。'] : [])
    ]
  };
}
