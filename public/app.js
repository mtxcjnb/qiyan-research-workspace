import { createResearchWorkspace } from './workspace.js';
import { createAISettings } from './api-settings.js';
import { createRebuttalGuide } from './rebuttal-guide.js';
import { revealPage, installInteractions } from './motion.js';
import { installDirections } from './direction-flow.js';

const paths = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  book: '<path d="M12 5v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2V4Z"/>',
  flask: '<path d="M9 3h6m-5 0v6L4.5 19a1.3 1.3 0 0 0 1.2 2h12.6a1.3 1.3 0 0 0 1.2-2L14 9V3M8 14h8"/>',
  sprout: '<path d="M12 21v-8m0 3c-7 0-9-5-8-10 6 0 9 4 8 10Zm0-4c0-6 3-10 9-10 1 6-2 10-9 10Z"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4V3Z"/>',
  list: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  sparkles: '<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3ZM20 2v4m-2-2h4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  'arrow-right': '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  sliders: '<path d="M3 6h6m4 0h8M3 18h10m4 0h4M9 3v6m4 6v6"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  link: '<path d="m10 13 4-4m-6 6-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m2 3a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-1 1"/>',
  external: '<path d="M14 3h7v7m0-7L10 14M10 4H4v16h16v-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  route: '<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h9a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h9"/>',
  file: '<path d="M14 2H5v20h14V7l-5-5Zm0 0v6h5M8 12h8M8 16h6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/>',
  message: '<path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/><path d="M8 10h8M8 14h5"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.file}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = id => document.getElementById(id);
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
$('filters').insertAdjacentHTML('afterbegin', '<label>数据模式<select id="source-filter"><option value="live">实时检索（公开学术数据库）</option><option value="snapshot">离线示例论文集（图神经网络）</option></select></label>');

const STORAGE_KEY = 'qiyan-workspace-v1';
let store = { favorites: [], plan: [], history: [], lastResult: null, lastFilters: null };
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (saved && typeof saved === 'object') {
    for (const key of ['favorites', 'plan']) if (Array.isArray(saved[key])) store[key] = saved[key].filter(p => p && typeof p.id === 'string' && typeof p.title === 'string');
    if (Array.isArray(saved.history)) store.history = saved.history.filter(h => h && typeof h.query === 'string').slice(0, 8);
    if (saved.lastResult && Array.isArray(saved.lastResult.papers) && saved.lastResult.route?.steps && saved.lastResult.stats && saved.lastResult.provenance) store.lastResult = saved.lastResult;
    if (saved.lastFilters && typeof saved.lastFilters === 'object') store.lastFilters = saved.lastFilters;
  }
} catch { /* A broken browser cache never prevents starting the app. */ }
let currentData = store.lastResult;
if (currentData && !currentData.searchFilters && store.lastFilters) currentData.searchFilters = {...store.lastFilters};
let sort = 'smart';
let currentPage = '';
let controller;
let loading = false;
let toastTimer;
let lastDialogFocus;
let explorer;
const ai = createAISettings({
  esc, icon, toast,
  onChange: () => {
    updateAISearchBar();
    explorer?.refreshInterest();
    document.querySelectorAll('.demo-badge').forEach(badge => { badge.textContent = ai.currentLabel(); });
  }
});
const research = createResearchWorkspace({
  esc, icon, toast, showDialog, dateLabel, ai,
  getPage: () => currentPage,
  getTopic: () => currentData?.query || '',
  getPapers: () => currentData?.papers || [],
  getSearchDescription: () => currentData ? `${currentData.query} / ${currentData.mode === 'snapshot' ? '真实论文示例快照' : (currentData.provenance?.provider || 'OpenAlex + arXiv 实时检索')} / ${dateLabel(currentData.provenance.fetchedAt, true)}` : '',
  getLiteratureState: () => store,
  markRead: id => { const paper = store.plan.find(p => p.id === id); if (paper) { paper.done = true; persist(); } },
  addPaperToPlan: paper => {
    if (!paper?.id || !paper?.title) return false;
    if (isPlanned(paper.id)) { toast('该论文已在阅读计划中。'); return false; }
    store.plan.push({
      id: paper.id,
      title: paper.title,
      authors: paper.authors || [],
      venue: paper.venue || '未提供出版来源',
      year: paper.year || null,
      url: paper.url || '#',
      pdfUrl: paper.pdfUrl || null,
      abstract: paper.abstract || '',
      citedByCount: paper.citedByCount ?? null,
      type: 'method',
      typeLabel: '参考文献',
      frequency: 0,
      readOrder: store.plan.length + 1,
      reason: '从阅读空间参考文献一键加入',
      sources: [],
      sourcesList: paper.sourcesList || [],
      query: '参考文献跳转',
      done: false
    });
    persist();
    toast('已加入阅读计划。');
    return true;
  },
  search: query => { $('query-input').value = String(query).slice(0, 150); $('source-filter').value = 'live'; location.hash = '#explore'; search('live'); }
});
const rebuttalGuide = createRebuttalGuide({ esc, icon, toast });
explorer = installDirections({ ai, esc, toast, filters, restoreFilters, invalidate: clearSearch,
  run: direction => search('live', {direction}),
  toExperiment: direction => research.fromDirection(direction, currentData?.direction && currentData.direction.question === direction.question ? currentData : null)
});
function updateAISearchBar() {
  const statusEl = $('ai-search-status');
  const toggleEl = $('ai-search-toggle');
  if (!statusEl || !toggleEl) return;
  if (ai.isExpired()) {
    statusEl.innerHTML = '模型连接已失效，当前将使用多源学术综合排序 · <a href="#api">重新启用 API ↗</a>';
  } else if (ai.isDemo()) {
    statusEl.innerHTML = '当前为演示模式（使用 OpenAlex + arXiv 多源检索与本地词典）· <a href="#api">接入大模型开启自动中英改写与语义重排 ↗</a>';
  } else if (toggleEl.checked) {
    statusEl.innerHTML = `已接入 <strong>${esc(ai.currentLabel())}</strong>：检索前自动中英改写与扩展查询，检索后基于摘要语义重排并生成定制推荐理由。`;
  } else {
    statusEl.innerHTML = `已暂停 AI 优化（仅使用 OpenAlex + arXiv 多源学术检索与综合影响力排序，速度更快）。`;
  }
}
function setSearchFeedback(message, kind = 'info') {
  const el = $('search-feedback');
  if (!el) return;
  el.textContent = message;
  el.dataset.kind = kind;
  el.hidden = !message;
}
function friendlySearchError(message) {
  return String(message || '公开学术数据库暂时无法访问，请稍后重试。')
    .replace(/Crossref\s*REST\s*API|Crossref/gi, '公开学术数据库')
    .replace(/固定快照|示例快照|快照/g, '离线示例论文集');
}
function clearSearch() {
  controller?.abort();
  controller = null;
  loading = false;
  $('search-submit').disabled = false;
  $('search-submit').innerHTML = '探索文献' + icon('arrow-right');
  $('results-region').setAttribute('aria-busy', 'false');
  $('results-region').replaceChildren();
  document.querySelector('.flow-status')?.replaceChildren();
  $('search-error').hidden = true;
  setSearchFeedback('');
  if (currentData || store.lastResult) { currentData = null; store.lastResult = null; persist(); }
}
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); }
  catch { toast('浏览器存储不可用，本次修改仅保留在当前页面。'); }
  updateCounts();
}
function toast(message) {
  $('toast').textContent = message; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3300);
}
function updateCounts() {
  $('favorite-nav-count').textContent = store.favorites.length;
  $('plan-nav-count').textContent = store.plan.length;
}
function isFavorite(id) { return store.favorites.some(p => p.id === id); }
function isPlanned(id) { return store.plan.some(p => p.id === id); }
function paperById(id) {
  const first = currentPage === 'favorites' ? store.favorites : currentPage === 'plan' ? store.plan : currentData?.papers || [];
  return [...first, ...(currentData?.papers || []), ...store.favorites, ...store.plan].find(p => p.id === id);
}
function safeUrl(url) { try { const u = new URL(url); return u.protocol === 'https:' ? esc(u.href) : '#'; } catch { return '#'; } }
function dateLabel(value, time = false) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '未知时间';
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(date);
}
function paperContext(p) {
  const context = currentData?.papers.includes(p) ? currentData : null;
  return { ...p, direction: context?.direction || p.direction, searchFilters: context?.searchFilters || p.searchFilters, englishQuery: context?.englishQuery || p.englishQuery, requestedAt: context?.requestedAt || p.requestedAt, searchMode: context?.mode || p.searchMode, query: context?.query || p.query || '', provenance: context?.provenance || p.provenance,
    savedScope: context?.scope || p.savedScope, savedCandidateCount: context?.stats?.candidates || p.savedCandidateCount };
}
function formatNumber(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '';
  const num = Number(n);
  return num >= 10000 ? `${(num / 10000).toFixed(1)}w` : num.toLocaleString('en-US');
}
function paperCard(p, index) {
  const favorite = isFavorite(p.id), planned = isPlanned(p.id);
  const sourcesText = Array.isArray(p.sourcesList) && p.sourcesList.length ? p.sourcesList.join(' + ') : '';
  const hasGlobalCitations = p.citedByCount !== null && p.citedByCount !== undefined && Number.isFinite(Number(p.citedByCount));
  return `<article class="paper-card">
    <div class="paper-top"><span class="rank-label">${String(index + 1).padStart(2, '0')}</span><span class="paper-type ${esc(p.type)}">${esc(p.typeLabel)}</span><span class="paper-year">${esc(p.year || '年份未知')}</span><div class="paper-meta-pills">${p.llmRelevance !== undefined ? `<span class="paper-score-pill" title="大模型基于摘要评估的相关匹配度">AI 匹配 ${esc(p.llmRelevance)}</span>` : ''}${p.llmHighlight ? `<span class="paper-highlight-pill">${esc(p.llmHighlight)}</span>` : ''}${sourcesText ? `<span class="paper-source-pill">${esc(sourcesText)}</span>` : ''}</div></div>
    <button class="bookmark-button ${favorite ? 'selected' : ''}" data-action="favorite" data-id="${esc(p.id)}" aria-label="${favorite ? '取消收藏' : '收藏'}：${esc(p.title)}" aria-pressed="${favorite}" title="${favorite ? '取消收藏' : '收藏文献'}">${icon('bookmark')}</button>
    <button class="paper-title" data-action="detail" data-id="${esc(p.id)}">${esc(p.title)}</button>
    <div class="paper-authors" title="${esc(p.authors?.join(', ') || '')}">${esc(p.authors?.slice(0, 3).join(', ') || '作者信息未提供')}${p.authors?.length > 3 ? ' et al.' : ''}<span> · ${esc(p.venue)}</span></div>
    ${p.abstract ? `<p class="paper-abstract">${esc(p.abstract)}</p>` : ''}
    <div class="recommend-reason">${icon('sparkles')}<span>${p.aiReason ? '<strong>AI 导读：</strong>' : ''}${esc(p.reason)}</span></div>
    <div class="paper-bottom"><div class="paper-metrics-row">${hasGlobalCitations ? `<span class="citation-chip" title="OpenAlex / 学术数据库全球被引用次数">全球被引 <strong>${esc(formatNumber(p.citedByCount))}</strong></span>` : ''}<button class="frequency-button" data-action="evidence" data-id="${esc(p.id)}" title="查看候选集内引用依据">${icon('link')}候选互引 <strong>${esc(p.frequency)}</strong> 篇<span>· 依据 ↗</span></button></div><div class="paper-actions">${p.pdfUrl ? `<a class="pdf-link" href="${safeUrl(p.pdfUrl)}" target="_blank" rel="noopener noreferrer">${icon('file')}开放 PDF</a>` : ''}<a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer">来源${icon('external')}</a><button class="plan-button" data-action="open-reading" data-id="${esc(p.id)}">${icon('book')}开始阅读</button><button class="plan-button ${planned ? 'selected' : ''}" data-action="plan" data-id="${esc(p.id)}" aria-pressed="${planned}">${icon(planned ? 'check' : 'plus')}${planned ? '已加入计划' : '加入计划'}</button></div></div>
  </article>`;
}
function emptyState(title, message, action = 'explore', label = '去探索文献') {
  return `<div class="empty-state">${icon('book')}<h3>${esc(title)}</h3><p>${esc(message)}</p><button class="primary-button" data-action="${esc(action)}">${esc(label)}${icon('arrow-right')}</button></div>`;
}
function renderAIInsightBanner(d) {
  const aiInfo = d.aiSearch;
  if (!aiInfo || d.mode === 'snapshot') return '';
  const usedLLM = aiInfo.usedPlan || aiInfo.usedRerank;
  const queries = Array.isArray(aiInfo.queriesUsed) ? aiInfo.queriesUsed.filter(Boolean) : [];
  const followUps = Array.isArray(aiInfo.followUpQueries) ? aiInfo.followUpQueries.filter(Boolean) : [];
  if (!usedLLM && !aiInfo.notice && queries.length <= 1) return '';
  return `<section class="ai-insight-banner" aria-label="检索优化说明">
    <div class="ai-insight-head">${icon('sparkles')}<span>${usedLLM ? 'LLM 智能检索优化已生效' : '多源学术检索说明'}</span>${usedLLM && aiInfo.model ? `<span class="ai-insight-badge">${esc(aiInfo.model)}</span>` : ''}${aiInfo.usedPlan ? '<span class="ai-insight-badge">检索词改写与扩展</span>' : ''}${aiInfo.usedRerank ? '<span class="ai-insight-badge">摘要语义重排</span>' : ''}</div>
    ${aiInfo.searchSummary ? `<p class="ai-insight-summary">${esc(aiInfo.searchSummary)}</p>` : (usedLLM && aiInfo.intent ? `<p class="ai-insight-summary">${esc(aiInfo.intent)}</p>` : '')}
    ${queries.length ? `<div class="ai-insight-queries"><span>实际检索词：</span>${queries.map(q => `<span class="ai-query-pill">${esc(q)}</span>`).join('')}</div>` : ''}
    ${aiInfo.notice ? `<p class="ai-insight-notice">ⓘ ${esc(aiInfo.notice)}</p>` : ''}
    ${followUps.length ? `<div class="followup-chips"><span>继续深挖：</span>${followUps.map(q => `<button type="button" data-topic="${esc(q)}">${esc(q)} ↗</button>`).join('')}</div>` : ''}
  </section>`;
}

function renderResults() {
  if (!currentData) {
    if (!loading && !explorer.guided && $('search-error').hidden) $('results-region').innerHTML = emptyState('还没有方向？先看看几个领域', '可以从推荐主题、课程问答或学科全景图开始，也可在上方输入中英文研究问题。', 'browse', '从兴趣开始');
    return;
  }
  const d = currentData, s = d.stats;
  const papers = [...d.papers].sort((a, b) => {
    if (sort === 'citations') return (b.citedByCount ?? -1) - (a.citedByCount ?? -1) || (b.score ?? 0) - (a.score ?? 0);
    if (sort === 'year') return (b.year || 0) - (a.year || 0) || (b.score ?? 0) - (a.score ?? 0);
    if (sort === 'reading') return a.readOrder - b.readOrder;
    if (sort === 'frequency') return b.frequency - a.frequency || (b.score ?? 0) - (a.score ?? 0) || a.relevanceRank - b.relevanceRank;
    return (b.llmRelevance ?? -1) - (a.llmRelevance ?? -1) || (b.score ?? 0) - (a.score ?? 0) || b.frequency - a.frequency || a.relevanceRank - b.relevanceRank;
  });
  const first = d.mode === 'snapshot';
  const hasOpenAccessStat = !first && s.openAccessCount !== undefined;
  const sortDesc = {
    smart: d.aiSearch?.usedRerank ? '当前由大模型结合摘要语义匹配度、全球影响力与引文网络综合排序。' : '综合主题相关性、全球被引影响力（含年份均衡）与候选集引文网络排序。',
    citations: '当前按全球被引用次数从高到低排列，便于快速定位领域高影响力代表作。',
    year: '当前按发表年份从新到旧显示，便于追踪近期前沿进展。',
    reading: '当前按建议阅读路线显示（先综述与被引前作，后方法与应用）。',
    frequency: '当前按候选集合内的局部互引频率排列。'
  }[sort] || '';
  $('results-region').innerHTML = `<div class="source-strip"><div class="source-strip-left"><span class="source-tag ${first ? '' : 'live'}">${first ? '离线示例论文集 · 真实论文' : d.provenance.cached ? `${esc(d.provenance.provider)} · 24 小时缓存` : `实时检索 · ${esc(d.provenance.provider)}`}</span><span>检索词：${esc(d.query)}${d.englishQuery && d.englishQuery !== d.query ? ' → ' + esc(d.englishQuery) : ''}</span>${d.direction ? `<span>探索范围：${esc(d.direction.label)} · ${esc(d.direction.question)}</span>` : ''}<span>筛选：${esc(filterLabel(d.searchFilters))}</span><span>·</span><span>数据获取 ${dateLabel(d.provenance.fetchedAt, true)}</span>${first ? '<button class="text-button" data-action="live-search">实时检索此主题 ↗</button>' : ''}</div><button class="text-button" data-action="scope">${icon('info')}数据与排序说明 ↗</button></div>
    ${renderAIInsightBanner(d)}
    <div class="stats-grid"><div class="stat-card"><div><span class="stat-label">跨源去重候选</span><span class="stat-value">${s.candidates}<small>篇文献</small></span></div><span class="stat-icon">${icon('layers')}</span></div><div class="stat-card"><div><span class="stat-label">精选阅读清单</span><span class="stat-value">${s.recommended}<small>篇推荐</small></span></div><span class="stat-icon">${icon('file')}</span></div><div class="stat-card"><div><span class="stat-label">${hasOpenAccessStat ? '开放获取 PDF' : '参考文献可识别'}</span><span class="stat-value">${hasOpenAccessStat ? s.openAccessCount : s.sourcesWithDoiReferences}<small>/ ${hasOpenAccessStat ? s.recommended : s.candidates} 篇</small></span></div><span class="stat-icon">${icon('link')}</span></div><div class="stat-card"><div><span class="stat-label">综述论文覆盖</span><span class="stat-value">${s.surveyCount}<small>篇入门线索</small></span></div><span class="stat-icon">${icon('book')}</span></div></div>
    <div class="content-grid"><section class="results-list-column" aria-labelledby="results-heading"><div class="result-heading"><h2 id="results-heading">为你推荐<span>${s.recommended} 篇文献</span></h2><select id="sort-select" class="sort-select" aria-label="清单显示顺序"><option value="smart" ${sort === 'smart' ? 'selected' : ''}>综合推荐排序</option><option value="citations" ${sort === 'citations' ? 'selected' : ''}>按全球被引排序</option><option value="year" ${sort === 'year' ? 'selected' : ''}>按年份从新到旧</option><option value="reading" ${sort === 'reading' ? 'selected' : ''}>按推荐阅读顺序</option><option value="frequency" ${sort === 'frequency' ? 'selected' : ''}>按候选互引排序</option></select></div><p class="section-subtitle">${esc(sortDesc)}</p><div class="paper-list">${papers.length ? papers.map(paperCard).join('') : emptyState('当前条件下没有推荐', '请放宽年份或论文类型，重新检索。', 'reset-search', '清除筛选并重试')}</div><div class="list-footnote"><p>${d.aiSearch?.usedRerank ? '所有论文元数据与引用数均来自公开学术数据库，大模型仅参与检索词优化、摘要重排与导读说明，不会编造文献。' : '当前由多源学术数据库（OpenAlex + arXiv）与综合影响力规则排序；接入大模型 API 可开启自动中英改写与语义重排。'}</p>${d.warnings.map(w => `<p>ⓘ ${esc(w)}</p>`).join('')}<button class="download-button" data-action="export-results">${icon('download')}导出文献与阅读路线</button></div></section>
    <aside class="route-sidebar" aria-label="阅读路线与推荐说明"><section class="route-panel"><h2 class="route-heading">${icon('route')}推荐阅读路线<span>READING PATH</span></h2><p class="route-desc">清单看相关与影响，路线看理解顺序。<br>先综述与被引前作，再方法与应用。</p><div class="route-steps">${d.route.steps.map((step, index) => {
      const p = d.papers.find(p => p.id === step.id);
      return `<div class="route-step"><span class="step-number">${step.order}</span><div><div class="route-stage">${esc(step.stage)}<span>${esc(p.year || '')}</span></div><button class="route-title" data-action="detail" data-id="${esc(p.id)}">${esc(p.title)}</button><p>${esc(step.reason)}</p></div></div>`;
    }).join('') || '<p class="route-note">等待符合条件的论文。</p>'}</div>${d.papers.length ? `<button class="route-add" data-action="plan-all">${icon('plus')}将整条路线加入阅读计划</button>` : ''}<p class="route-note">${esc(d.route.rule)}</p></section><section class="explain-panel"><h3 class="explain-title">${icon('info')}排序与筛选逻辑</h3><p>实时检索聚合 OpenAlex 与 arXiv（支持年份与类型下推），结合主题匹配、全球被引（含年份均衡）与引文网络排序；接入大模型后叠加检索词改写与摘要重排。</p><button data-action="scope">了解完整检索与排序依据 ↗</button></section></aside></div>`;
}
function renderLoading() {
  const aiActive = !ai.isDemo() && !ai.isExpired() && $('ai-search-toggle')?.checked !== false;
  $('results-region').setAttribute('aria-busy', 'true');
  $('results-region').innerHTML = `<div class="loading-state"><div class="loading-label"><span class="spinner"></span>${aiActive ? '正在由大模型优化检索词，并从 OpenAlex + arXiv 检索与重排…' : '正在从 OpenAlex + arXiv 检索文献并梳理阅读路线…'}</div><p class="loading-hint">${aiActive ? '包含检索词语义扩展、跨源论文拉取与摘要重排，通常耗时 4—12 秒。' : '多源并发检索通常耗时 1—4 秒。你也可以点击右上角「载入示例」浏览离线论文集。'}</p><div class="skeleton"></div><div class="skeleton"></div></div>`;
}
function filters() { return { from: $('from-year').value, to: $('to-year').value, type: $('type-filter').value, count: $('count-filter').value }; }
function filterLabel(f) {
  if (!f) return '旧记录未保存';
  const names = {all:'全部类型',survey:'综述论文',method:'方法 / 研究',application:'应用研究'};
  return [f.from || '不限起年', f.to || '不限止年', names[f.type] || f.type, f.count + ' 篇'].join(' / ');
}
function restoreFilters(saved) {
  if (!saved) return;
  $('from-year').value = saved.from || ''; $('to-year').value = saved.to || '';
  $('type-filter').value = saved.type || 'all'; $('count-filter').value = saved.count || '8';
}
function resetFilters() { restoreFilters({ type: 'all', count: '8' }); }

async function search(mode = 'live', options = {}) {
  const query = mode === 'snapshot' ? '图神经网络' : (options.direction?.query ?? $('query-input').value).trim();
  if (!query) {
    setSearchFeedback('请先输入想探索的关键词，或点击右上角「载入示例」体验。', 'warn');
    $('query-input').focus();
    return;
  }
  const f = filters();
  $('source-filter').value = mode;
  if (f.from && f.to && Number(f.from) > Number(f.to)) { toast('起始年份不能晚于截止年份。'); return; }
  clearSearch();
  const requestedAt = new Date().toISOString();
  const thisController = new AbortController(); controller = thisController;
  loading = true; $('search-submit').disabled = true;
  $('search-submit').innerHTML = '<span class="spinner"></span>检索中';
  $('search-error').hidden = true; renderLoading();
  if (!options.initial && currentPage !== 'explore') location.hash = '#explore';
  $('query-input').value = query;
  try {
    const useAI = $('ai-search-toggle')?.checked === false ? '0' : '1';
    const queryParams = new URLSearchParams({
      q: query,
      mode,
      useAI,
      ...(options.direction?.question ? { question: options.direction.question.slice(0, 300) } : {}),
      ...f
    });
    const connection = mode === 'live' && useAI === '1' ? ai.getConnection?.() : null;
    const response = await fetch(`/api/search?${queryParams}`, connection
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ connection }), signal: thisController.signal }
      : { signal: thisController.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '检索失败，请稍后重试。');
    if (controller !== thisController) return;
    Object.assign(data, {direction: options.direction, searchFilters: f, requestedAt});
    currentData = data; sort = mode === 'snapshot' ? 'frequency' : 'smart';
    store.lastResult = data; store.lastFilters = f;
    if (!options.initial) {
      store.history = [{ query: data.query, mode, filters: f, direction: options.direction, time: requestedAt }, ...store.history.filter(h => h.query !== data.query || h.mode !== mode || h.direction?.question !== options.direction?.question || JSON.stringify(h.filters) !== JSON.stringify(f))].slice(0, 8);
    }
    persist(); renderResults(); return data;
  } catch (error) {
    if (error.name === 'AbortError' || controller !== thisController) return;
    $('search-error').textContent = friendlySearchError(error.message);
    const example = document.createElement('button');
    example.type = 'button';
    example.className = 'outline-button';
    example.dataset.action = 'example';
    example.textContent = '载入示例';
    $('search-error').append(example);
    $('search-error').hidden = false;
    $('results-region').innerHTML = emptyState('暂时没有获取到文献', '公开学术数据库暂时无法访问或未返回结果，可以修改关键词后重试，或点击「载入示例」浏览离线示例论文集。', 'retry', '按当前条件重试');
  } finally {
    if (controller === thisController) {
      loading = false; $('results-region').setAttribute('aria-busy', 'false'); $('search-submit').disabled = false;
      $('search-submit').innerHTML = `探索文献${icon('arrow-right')}`;
    }
  }
}

const pages = { home: '科研工作台', explore: '文献探索', favorites: '文献收藏', plan: '阅读计划', reading: '阅读空间', experiment: '实验分析', rebuttal: 'Rebuttal 实战', growth: '成长档案', api: '模型 API 设置' };
function navigate() {
  if ((currentPage === 'api' || currentPage === 'home') && !['#api', '#home'].includes(location.hash)) $('secondary-view').replaceChildren();
  currentPage = location.hash.slice(1) || 'explore';
  updateAISearchBar();
  explorer.refreshInterest();
  if (!pages[currentPage]) currentPage = 'explore';
  $('breadcrumb-current').textContent = pages[currentPage]; document.title = `启研 · ${pages[currentPage]}`;
  $('explore-view').hidden = currentPage !== 'explore'; $('secondary-view').hidden = currentPage === 'explore';
  document.querySelectorAll('[data-page]').forEach(el => {
    const active = el.dataset.page === currentPage; el.classList.toggle('active', active);
    if (active) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
    el.title = pages[el.dataset.page];
  });
  updateCounts();
  if (currentPage !== 'explore') renderSecondary();
  else if (!loading) renderResults();
  revealPage($(currentPage === 'explore' ? 'explore-view' : 'secondary-view'));
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function secondaryHeader(eyebrow, title, subtitle) { return `<div class="secondary-header"><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>`; }
function renderSecondary() {
  const view = $('secondary-view');
  view.classList.remove('research-view');
  if (currentPage === 'home' || currentPage === 'api') { ai.render(view); return; }
  if (currentPage === 'rebuttal') { rebuttalGuide.render(view); return; }
  if (research.render(currentPage, view)) return;
  if (currentPage === 'favorites') {
    view.innerHTML = secondaryHeader('YOUR RESEARCH LIBRARY', '把值得读的，留在这里。', '收藏保存在当前浏览器，刷新页面后仍然保留。每篇文献保留收藏时的推荐与统计依据。') +
      `<div class="collection-toolbar"><span>共 ${store.favorites.length} 篇收藏文献</span><div class="button-row"><button class="outline-button" data-action="export-favorites">${icon('download')}导出收藏</button><button class="outline-button" data-action="explore">${icon('plus')}继续探索</button></div></div>` +
      (store.favorites.length ? `<div class="collection-grid">${store.favorites.map(paperCard).join('')}</div>` : emptyState('还没有收藏文献', '在推荐清单中点击书签，就能把感兴趣的论文留在这里。'));
  } else if (currentPage === 'plan') {
    const done = store.plan.filter(p => p.done).length;
    view.innerHTML = secondaryHeader('ONE PAPER AT A TIME', '沿着线索，慢慢读下去。', '按加入顺序建立自己的阅读计划。可以标记完成、移除文献，或回到来源阅读原文。') +
      `<div class="collection-toolbar"><span>共 ${store.plan.length} 篇 · 已完成 ${done} 篇</span><div class="button-row"><button class="outline-button" data-action="export-plan">${icon('download')}导出计划</button><button class="outline-button" data-action="explore">${icon('plus')}添加文献</button></div></div>` +
      (store.plan.length ? store.plan.map((p, index) => `<article class="plan-row ${p.done ? 'done' : ''}"><button class="plan-check ${p.done ? 'selected' : ''}" data-action="complete" data-id="${esc(p.id)}" aria-label="${p.done ? '标记为未读' : '标记为已读'}：${esc(p.title)}" aria-pressed="${Boolean(p.done)}">${p.done ? icon('check') : index + 1}</button><div class="plan-content"><span class="paper-type ${esc(p.type)}">${esc(p.typeLabel)}</span><button class="paper-title" data-action="detail" data-id="${esc(p.id)}">${esc(p.title)}</button><small>${esc(p.year || '年份未知')} · ${p.done ? '已完成阅读' : '等待阅读'} · ${esc(p.query || '自主收藏')}</small><div class="button-row"><a class="text-button" href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer">前往论文来源 ${icon('external')}</a></div></div><button class="icon-button" data-action="remove-plan" data-id="${esc(p.id)}" aria-label="移除：${esc(p.title)}" title="从计划移除">${icon('x')}</button></article>`).join('') : emptyState('阅读计划，从第一篇开始', '你可以单独添加论文，也可以一键加入完整的推荐阅读路线。'));
  }
}
function refreshViews() { updateCounts(); if (currentPage === 'explore') renderResults(); else renderSecondary(); }
function showDialog(html) {
  lastDialogFocus = document.activeElement;
  $('dialog-content').innerHTML = html;
  if (!$('detail-dialog').open) $('detail-dialog').showModal();
}
function paperDetail(id, evidenceOnly = false) {
  const p = paperById(id); if (!p) return;
  const context = currentData?.papers.includes(p) ? currentData : null;
  const candidates = context?.stats.candidates || p.savedCandidateCount || '原候选';
  const hasGlobalCitations = p.citedByCount !== null && p.citedByCount !== undefined && Number.isFinite(Number(p.citedByCount));
  showDialog(`<span class="paper-type ${esc(p.type)}">${esc(p.typeLabel)}${p.aiReason ? ' · AI 辅助判定' : ' · 元数据与规则判定'}</span><h2 id="dialog-title">${evidenceOnly ? '引用与排序依据' : esc(p.title)}</h2>${evidenceOnly ? `<p>${esc(p.title)}</p>` : `<p class="detail-meta">${esc(p.authors?.join(', ') || '作者信息未提供')}<br>${esc(p.venue)} · ${esc(p.year || '年份未知')}<br>标识：${esc(p.doi || p.id)}${p.sourcesList?.length ? ` · 数据源：${esc(p.sourcesList.join(' + '))}` : ''}</p>`}${!evidenceOnly && p.topics?.length ? `<div class="detail-topics">${p.topics.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}${!evidenceOnly && p.abstract ? `<h3>论文摘要</h3><div class="detail-abstract">${esc(p.abstract)}</div>` : ''}<div class="detail-grid">${hasGlobalCitations ? `<div><small>全球被引用次数</small>${esc(formatNumber(p.citedByCount))} 次</div>` : ''}<div><small>候选集内互引</small>${esc(p.frequency)} 篇不同来源论文</div><div><small>推荐阅读次序</small>第 ${esc(p.readOrder)} 篇</div></div><div class="detail-callout"><p>${esc(p.reason)}</p><p>查询条件 · ${esc(context?.englishQuery || p.englishQuery || p.query || '旧记录未保存')} · ${esc(filterLabel(context?.searchFilters || p.searchFilters))}</p>${(context?.direction || p.direction) ? `<p>起步问题 · ${esc((context?.direction || p.direction).question)}</p>` : ''}<p>统计范围：${esc(candidates)} 篇去重候选论文；支持 DOI 与 OpenAlex Work ID 引文匹配，排除自引。</p></div><h3>候选集内引用来源（${p.sources?.length || 0} 篇）</h3>${p.sources?.length ? `<ul class="evidence-list">${p.sources.map(s => `<li><a href="${safeUrl(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ↗</a><small>${esc(s.year || '年份未知')} · ${esc(s.id)}</small></li>`).join('')}</ul>` : '<p>本次候选集合中未匹配到互引来源（可能因论文较新或跨细分方向），可结合全球被引数与摘要综合判断。</p>'}<h3>建议怎样读</h3><p>${esc(context?.route.steps.find(s => s.id === id)?.reason || '先明确研究问题，再关注方法、实验和局限；结合自己的知识背景调整阅读次序。')}</p><p class="detail-meta">可前往阅读空间导入全文 PDF 进行 AI 精读与实验拆解。</p><div class="dialog-actions">${p.pdfUrl ? `<a class="primary-button" href="${safeUrl(p.pdfUrl)}" target="_blank" rel="noopener noreferrer">直接打开开放 PDF ↗</a>` : ''}<a class="${p.pdfUrl ? 'outline-button' : 'primary-button'}" href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer">打开论文来源 ↗</a><button class="outline-button" data-action="plan" data-id="${esc(p.id)}">${icon(isPlanned(p.id) ? 'check' : 'plus')}${isPlanned(p.id) ? '从计划中移除' : '加入阅读计划'}</button><button class="outline-button" data-action="open-reading" data-id="${esc(p.id)}">${icon('book')}在阅读空间打开</button></div>`);
}
function showScope() {
  if (!currentData) return;
  const d = currentData;
  showDialog(`<h2 id="dialog-title">每一个推荐，都有可核查的依据。</h2><h3>数据来自哪里</h3><p>${esc(d.provenance.selection)}</p><p>来源：${esc(d.provenance.provider)}。获取时间：${dateLabel(d.provenance.fetchedAt, true)}。${d.mode === 'snapshot' ? '这是内置的离线示例论文集，不是此次实时检索。' : `检索词：${esc((d.aiSearch?.queriesUsed || [d.englishQuery]).join(' / '))}。${d.provenance.cached ? '使用 24 小时内的本地缓存。' : '此次已实时查询公开学术数据库。'}`}</p><h3>综合排序与 LLM 优化</h3><div class="detail-callout"><p>${esc(d.scope)}</p></div><p>去重候选 ${d.stats.candidates} 篇；${d.stats.sourcesWithDoiReferences} 篇包含可识别参考文献，${d.stats.openAccessCount ?? 0} 篇推荐结果提供开放获取链接。年份与论文类型筛选已直接下推给学术数据库。</p><h3>阅读路线怎样生成</h3><p>${esc(d.route.rule)}</p><p>系统将候选论文间的真实引用先后关系（若有）与“综述 → 方法 → 应用”的阶段依赖结合为有向无环图，通过拓扑排序给出建议顺序。</p><h3>关于 AI 与模型设置</h3><p>未接入大模型时，检索完全免费运行在 OpenAlex + arXiv + 综合影响力排序之上；在 <a href="#api" data-action="api-settings">API 设置</a>接入 DeepSeek 或兼容大模型后，会自动开启检索词中英改写、扩展查询、摘要语义重排与延伸检索推荐，但模型不会编造不存在的论文或引用数。</p><div class="dialog-actions"><a href="https://docs.openalex.org/" target="_blank" rel="noopener noreferrer">OpenAlex 文档 ↗</a><a href="https://info.arxiv.org/help/api/index.html" target="_blank" rel="noopener noreferrer">arXiv API ↗</a></div>`);
}
function showAbout() {
  showDialog('<h2 id="dialog-title">关于启研 · 使用说明</h2><p>帮助本科生在文献探索、论文阅读、实验分析、Rebuttal 实战与成长反思之间形成连续的科研学习过程。</p><h3>核心功能</h3><ul><li>公开学术数据库（OpenAlex + arXiv）多源文献检索、离线示例论文集、学科全景图、收藏与阅读路线，并支持直接导入论文。</li><li>阅读空间支持 PDF 原页对照、自动识别图表与公式、脚注分离、中英逐段翻译、图中英文标签 OCR 翻译、划词标注、论文问答，以及参考文献 / Related Work 引文一键跳转。</li><li>实验分析自动按研究问题、实验步骤、数据集、预处理、算法、基线公平性、图表与结论边界 8 个维度提炼带原文定位的实验卡，并支持论文实验问答。</li><li>Rebuttal 实战提供审稿回复策略、高频质疑回应模板，以及来自 ICLR OpenReview 公开讨论的真实案例与实时检索。</li><li>成长档案记录、原始依据回溯、反思报告与资料备份。</li></ul><h3>模型 API</h3><p>默认使用无需密钥的演示模式。你也可以在 <a href="#api" data-action="api-settings">API 设置</a>接入 DeepSeek、通义千问、智谱 AI、Kimi 或兼容 API；API Key 仅保存在当前浏览器本地，不会存储在服务器上，退出重开或服务重启后自动复用。</p><h3>纯本地保存</h3><p>上传的论文原件、研究记录与 API 设置均仅保存在当前浏览器（localStorage / IndexedDB），不会存储在服务器上。请用备份功能保存副本；清除网站数据会删除本地记录。演示模式无需 API Key。</p>');
}
function download(name, text) {
  const blob = new Blob(['\uFEFF', text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已生成 Markdown 文件。');
}
function exportPapers(papers, title, includeRoute = false) {
  if (!papers.length) { toast('目前没有可导出的文献。'); return; }
  let text = `# ${title}\n\n导出时间：${dateLabel(new Date(), true)}\n\n`;
  if (includeRoute && currentData) text += `筛选：${filterLabel(currentData.searchFilters)}\n\n确认的问题：${currentData.direction?.question || '直接检索'}\n\n实际检索词：${currentData.englishQuery || currentData.query}\n\n`;
  if (includeRoute && currentData) text += `研究方向：${currentData.query}\n\n数据：${currentData.mode === 'snapshot' ? '真实论文固定快照' : 'Crossref 检索'}；获取于 ${dateLabel(currentData.provenance.fetchedAt, true)}\n\n${currentData.scope}\n\n`;
  text += papers.map((p, i) => `## ${i + 1}. ${p.title}\n\n- 年份：${p.year || '未知'}\n- 类型：${p.typeLabel}\n- 来源：[${p.id}](${p.url})${p.pdfUrl ? ` · [开放 PDF](${p.pdfUrl})` : ''}\n- 数据库：${p.sourcesList?.join(' + ') || '学术数据库'}\n- 全球被引：${p.citedByCount ?? '未提供'}\n- 候选互引：${p.frequency} 篇不同来源论文\n- 作者：${p.authors?.join(', ') || '未提供'}\n- 阅读次序：${p.readOrder}\n${typeof p.done === 'boolean' ? `- 阅读状态：${p.done ? '已完成' : '未完成'}\n` : ''}- 推荐理由：${p.reason}\n${p.abstract ? `- 摘要：${p.abstract}\n` : ''}- 引用来源：${p.sources?.map(s => `${s.title} (${s.id})`).join('；') || '未匹配'}\n`).join('\n');
  if (includeRoute && currentData) text += `\n## 建议阅读路线\n\n${currentData.route.rule}\n\n${currentData.route.steps.map(s => `${s.order}. ${currentData.papers.find(p => p.id === s.id).title} —— ${s.reason}`).join('\n')}\n`;
  text += '\n说明：频率不等于论文质量、全球引用量或新颖性；数据缺失可能使统计低估。\n';
  download(`启研-${title.replace(/[\\/:*?"<>|]/g, '_')}.md`, text);
}

$('search-form').addEventListener('submit', event => {
  event.preventDefault(); search($('source-filter').value);
});
const exploreFileInput = $('explore-paper-file');
const exploreDropzone = $('explore-dropzone');
const explorePasteForm = $('explore-paste-form');
if (exploreFileInput) {
  exploreFileInput.addEventListener('change', event => {
    const file = event.target.files?.[0];
    if (file) research.uploadPaperFile(file, { statusEl: $('explore-upload-status'), topic: currentData?.query || $('query-input').value.trim() });
    event.target.value = '';
  });
}
if (exploreDropzone) {
  exploreDropzone.addEventListener('click', () => exploreFileInput?.click());
  exploreDropzone.addEventListener('dragover', event => { event.preventDefault(); exploreDropzone.classList.add('dragover'); });
  exploreDropzone.addEventListener('dragleave', () => exploreDropzone.classList.remove('dragover'));
  exploreDropzone.addEventListener('drop', event => {
    event.preventDefault(); exploreDropzone.classList.remove('dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) research.uploadPaperFile(file, { statusEl: $('explore-upload-status'), topic: currentData?.query || $('query-input').value.trim() });
  });
}
if (explorePasteForm) {
  explorePasteForm.addEventListener('submit', event => {
    event.preventDefault();
    const title = $('explore-paste-title').value.trim();
    const topic = $('explore-paste-topic').value.trim() || currentData?.query || $('query-input').value.trim();
    const text = $('explore-paste-text').value.trim();
    if (!title || text.length < 20) { toast('请填写论文标题，并粘贴至少 20 个字符的正文。'); return; }
    research.uploadPaperText({ title, topic, text, filename: '粘贴正文', statusEl: $('explore-upload-status') }).then(ok => {
      if (ok) { $('explore-paste-title').value = ''; $('explore-paste-text').value = ''; }
    });
  });
}
$('query-input').addEventListener('input', () => {
  if ($('query-input').value.trim() !== '图神经网络') $('source-filter').value = 'live';
  if (currentData) setSearchFeedback('检索条件已变动，点击「探索文献」更新结果。', 'info');
  else setSearchFeedback('');
});
$('ai-search-toggle')?.addEventListener('change', () => {
  updateAISearchBar();
  if (currentData) setSearchFeedback('AI 检索优化开关已切换，点击「探索文献」更新结果。', 'info');
});
$('filters').addEventListener('input', () => {
  if (currentData) setSearchFeedback('筛选条件已变动，点击「探索文献」更新结果。', 'info');
});
$('filter-toggle').addEventListener('click', () => { const expanded = $('filter-toggle').getAttribute('aria-expanded') === 'true'; $('filter-toggle').setAttribute('aria-expanded', !expanded); $('filters').hidden = expanded; });
document.addEventListener('change', event => { if (event.target.id === 'sort-select') { sort = event.target.value; renderResults(); $('sort-select').focus(); } });
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault(); location.hash = '#explore'; explorer.mode(false);
    requestAnimationFrame(() => { $('query-input').focus(); $('query-input').select(); });
  }
});
$('close-dialog').addEventListener('click', () => $('detail-dialog').close());
$('detail-dialog').addEventListener('click', event => { if (event.target === $('detail-dialog')) { const r = $('detail-dialog').getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) $('detail-dialog').close(); } });
$('detail-dialog').addEventListener('close', () => { if (lastDialogFocus?.isConnected) lastDialogFocus.focus(); });
window.addEventListener('hashchange', navigate);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') ai.sync().then(changed => {
    updateAISearchBar();
    if (changed) explorer.refreshInterest();
  }).catch(() => {});
});
document.addEventListener('click', event => {
  const topic = event.target.closest('[data-topic]');
  if (topic) { $('query-input').value = topic.dataset.topic; search('live'); return; }
  const button = event.target.closest('[data-action]'); if (!button) return;
  const { action, id } = button.dataset;
  const p = id ? paperById(id) : null;
  switch (action) {
    case 'browse': explorer.mode(true,true); break;
    case 'scroll-upload': $('explore-upload-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); break;
    case 'retry': if (explorer.guided) explorer.submit(); else search($('source-filter').value); break;
    case 'about': showAbout(); break;
    case 'api-settings': $('detail-dialog').close(); break;
    case 'scope': showScope(); break;
    case 'example': resetFilters(); search('snapshot'); break;
    case 'live-search': search('live'); break;
    case 'reset-filters': resetFilters(); if (currentData) setSearchFeedback('筛选条件已重置，点击「探索文献」更新结果。', 'info'); break;
    case 'reset-search': { const mode = currentData?.mode || 'live'; resetFilters(); if(explorer.guided) explorer.submit(); else search(mode); break; }
    case 'explore': location.hash = '#explore'; break;
    case 'go-favorites': location.hash = '#favorites'; break;
    case 'go-plan': location.hash = '#plan'; break;
    case 'detail': paperDetail(id); break;
    case 'open-reading': if (p) research.openPaper(paperContext(p)); break;
    case 'evidence': paperDetail(id, true); break;
    case 'favorite':
      if (!p) break;
      if (isFavorite(id)) { store.favorites = store.favorites.filter(p => p.id !== id); toast('已取消收藏。'); }
      else { store.favorites.unshift(paperContext(p)); toast('已收藏，保存在当前浏览器。'); }
      persist(); refreshViews(); break;
    case 'plan':
      if (!p) break;
      if (isPlanned(id)) { store.plan = store.plan.filter(p => p.id !== id); toast('已从阅读计划移除。'); }
      else { store.plan.push({ ...paperContext(p), done: false }); toast('已加入阅读计划。'); }
      persist(); refreshViews(); if ($('detail-dialog').open) paperDetail(id); break;
    case 'plan-all': {
      let added = 0;
      for (const step of currentData?.route.steps || []) {
        const paper = currentData.papers.find(p => p.id === step.id);
        if (!isPlanned(paper.id)) { store.plan.push({ ...paperContext(paper), done: false }); added++; }
      }
      persist(); refreshViews(); toast(added ? `已按路线顺序加入 ${added} 篇论文。` : '这些论文已经在阅读计划中。'); break;
    }
    case 'remove-plan': store.plan = store.plan.filter(p => p.id !== id); persist(); renderSecondary(); toast('已从计划移除。'); break;
    case 'complete': { const paper = store.plan.find(p => p.id === id); if (paper) { paper.done = !paper.done; persist(); renderSecondary(); } break; }
    case 'export-results': if (currentData) exportPapers(currentData.papers, `${currentData.query}-文献与路线`, true); break;
    case 'export-favorites': exportPapers(store.favorites, '文献收藏'); break;
    case 'export-plan': exportPapers(store.plan, '阅读计划'); break;
    case 'history': {
      const history = store.history[Number(button.dataset.index)]; if (!history) break;
      restoreFilters(history.filters || {type:'all',count:'8'});
      if (history.direction) explorer.resume(history.direction);
      else { explorer.mode(false); $('query-input').value = history.query; }
      search(history.mode, {direction:history.direction}); break;
    }
  }
});

installInteractions();
updateCounts(); restoreFilters(store.lastFilters); ai.updateHeader(); updateAISearchBar();
ai.sync().catch(error => toast(error.message)).finally(() => {
  updateAISearchBar();
  if (!currentPage) navigate();
  else document.querySelectorAll('.demo-badge').forEach(badge => { badge.textContent = ai.currentLabel(); });
});
if (currentData) {
  $('query-input').value = currentData.query;
  $('source-filter').value = currentData.mode;
  renderResults();
} else {
  renderResults();
}

const incomingParams = new URLSearchParams(location.search);
const incomingQuery = incomingParams.get('q')?.trim();
if (incomingQuery) {
  const incomingQuestion = incomingParams.get('question')?.trim();
  const fromCourse = incomingParams.get('from') === 'course';
  if (location.hash !== '#explore') location.hash = '#explore';
  explorer.mode(false);
  $('query-input').value = incomingQuery.slice(0, 150);
  $('source-filter').value = 'live';
  setSearchFeedback(
    fromCourse
      ? `已从「科研入门课」带入${incomingQuestion ? `研究问题（${incomingQuestion}）与` : ''}检索词，点击「探索文献」即可开始检索！`
      : '已填入推荐检索词，点击「探索文献」即可开始检索。',
    'info'
  );
  requestAnimationFrame(() => $('query-input').focus());
  history.replaceState(null, '', `${location.pathname}#explore`);
}
