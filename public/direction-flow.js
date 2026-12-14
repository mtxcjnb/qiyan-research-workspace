import { fields, reference, matchFields, directionOptions, selectedDirections, blankDraft, ideas, terms, describe } from './direction-model.js';
import { scienceScope, scienceLenses, scopedOptions, demoScienceSuggestion } from './science-interest.js';

const key = 'qiyan-directions-v2';
const contextFields = { object: '研究对象', scene: '应用场景', comparison: '比较条件', period: '时间范围', data: '可用数据', skills: '已有基础' };
const beginnerInterestChips = [
  { label: '为什么短视频越刷越停不下来？', value: '为什么短视频推荐总让人停不下来？想了解推荐系统' },
  { label: '大模型为什么会一本正经地胡说八道？', value: '大语言模型为什么会产生幻觉，怎么检测和减少？' },
  { label: '怎么用 AI 预测极端天气或新材料？', value: 'AI for Science' },
  { label: '怎么根据论文引用关系找必读文献？', value: '怎么根据论文引用关系找必读文献？想了解图神经网络' }
];

function polishTopicPhrase(raw) {
  let text = String(raw || '').trim()
    .replace(/^(?:我想研究|我想了解|我想知道|我想做|我很好奇|想研究|想了解|想知道|关于|请问|有没有)\s*/u, '')
    .replace(/[？?！!。.;；]+$/gu, '')
    .trim();
  if (text.length > 28) {
    const firstClause = text.split(/[，,。；;？?！!]/u).find(part => part.trim().length >= 4);
    if (firstClause) text = firstClause.trim();
  }
  return text || String(raw || '').trim();
}

function polishDemoSuggestion(interest, suggestion) {
  if (!suggestion?.aiSource?.isDemo || suggestion.curated || !Array.isArray(suggestion.options)) return suggestion;
  const topic = polishTopicPhrase(interest);
  return {
    ...suggestion,
    field: topic,
    options: [
      {
        name: '概念界定与主流综述',
        problem: `围绕「${topic}」，学术界通常如何界定核心问题、技术路线与典型应用场景？`,
        reason: '先把日常想法转化为清晰的学术概念与研究边界，快速找到入门综述。',
        method: '对照 2–3 篇高被引综述，整理核心定义、任务分类与常见挑战。',
        need: '入门综述或前沿进展论文',
        baseline: '不同技术路线对比',
        zh: `${topic} 综述`, en: '', synonym: topic
      },
      {
        name: '核心方法与评测基准',
        problem: `针对「${topic}」，近期代表性方法如何改进效果，采用哪些公开数据集和指标评测？`,
        reason: '聚焦“怎么做”和“怎么评”，快速找出主流基线与可复现实验思路。',
        method: '选取 2–3 篇代表性方法论文，对比架构设计、基线对照与消融结果。',
        need: '代表性研究论文与公开数据集',
        baseline: '领域经典基线方法',
        zh: topic, en: '', synonym: `${topic} 方法 评测`
      }
    ]
  };
}

export function installDirections({ ai, esc, run, toExperiment, toast, filters, restoreFilters }) {
  const get = id => document.getElementById(id);
  const directPane = get('direct-search-panel');
  const guidedPane = get('no-direction-tools');
  const atlasPane = get('atlas-panel');
  const flow = get('direction-flow');
  const directBtn = get('direct-mode');
  const browseBtn = get('browse-mode');
  const atlasBtn = get('atlas-mode');

  let state = { tab: 'direct', draft: blankDraft(), history: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.draft && Array.isArray(saved.history) && Array.isArray(saved.draft.chosen)) {
      const validTab = ['direct', 'guided', 'atlas'].includes(saved.tab) ? saved.tab : 'direct';
      state = { tab: validTab, draft: { ...blankDraft(), ...saved.draft }, history: saved.history.slice(0, 8) };
    }
  } catch { /* Start clean if storage is unreadable. */ }

  let suggestionRequest = null;
  let editingRefine = false;
  const draft = () => state.draft;

  function save() {
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { toast('本机存储空间不足，当前编辑仍保留在页面中。'); }
  }

  function refLink(id) {
    const entry = reference(id);
    if (!entry) return '';
    const [name, url, reason] = entry;
    return `<p class="flow-ref"><a href="${url}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a> · ${esc(reason)}</p>`;
  }

  function archive() {
    const copy = structuredClone(draft());
    if (copy.suggestion?.lens) copy.lensChoice = copy.suggestion.lens;
    if (!copy.field && !copy.custom && !copy.interest.trim()) return;
    const signature = JSON.stringify({ f: copy.field, i: copy.interest, q: copy.query, p: copy.question });
    const selectedFilters = filters();
    if (!state.history.some(h => JSON.stringify({ f: h.draft.field, i: h.draft.interest, q: h.draft.query, p: h.draft.question }) === signature)) {
      state.history.unshift({ time: new Date().toISOString(), draft: copy, filters: selectedFilters });
      state.history = state.history.slice(0, 8);
    }
  }

  function updateMode() {
    const tab = state.tab;
    if (directPane) directPane.hidden = tab !== 'direct';
    if (guidedPane) guidedPane.hidden = tab !== 'guided';
    if (atlasPane) atlasPane.hidden = tab !== 'atlas';

    if (directBtn) {
      directBtn.setAttribute('aria-selected', String(tab === 'direct'));
      directBtn.setAttribute('aria-pressed', String(tab === 'direct'));
    }
    if (browseBtn) {
      browseBtn.setAttribute('aria-selected', String(tab === 'guided'));
      browseBtn.setAttribute('aria-expanded', String(tab === 'guided'));
    }
    if (atlasBtn) {
      atlasBtn.setAttribute('aria-selected', String(tab === 'atlas'));
      atlasBtn.setAttribute('aria-pressed', String(tab === 'atlas'));
    }

    if (tab === 'guided') render();
  }

  function setTab(tab, focus = false) {
    const next = ['direct', 'guided', 'atlas'].includes(tab) ? tab : 'direct';
    if (state.tab !== next) {
      state.tab = next;
      save();
    }
    updateMode();
    if (focus) {
      const target = next === 'direct'
        ? get('query-input')
        : next === 'atlas'
          ? get('atlas-interest')
          : flow.querySelector('input, h2');
      target?.focus();
    }
  }

  function mode(guided, focus = false) {
    setTab(guided ? 'guided' : 'direct', focus);
  }

  function fieldSuggestionHint() {
    const d = draft();
    if (ai.isExpired()) return '<p class="flow-hint warn">模型连接已失效，<a href="#api">重新启用 API</a> 后可按兴趣定制方向，或直接用下方示例领域起步。</p>';
    const science = scienceScope(d.interest, d.lensChoice || d.suggestion?.lens);
    if (science) {
      const choices = Object.entries(scienceLenses).map(([k, label]) => `<option value="${k}" ${science.key === k ? 'selected' : ''}>${label}</option>`).join('');
      return `<div class="flow-inline-box"><strong>已识别为 AI for Science</strong>${science.bare ? `<label>聚焦子方向：<select id="science-lens">${choices}</select></label>` : `<span>范围：${esc(science.label)}</span>`}</div>`;
    }
    if (!ai.isDemo()) {
      return `<p class="flow-hint">已连接 <strong>${esc(ai.currentLabel())}</strong>：输入任何想法，回车即可生成 2–3 个可直接检索的具体研究方向。</p>`;
    }
    if (!d.interest.trim()) {
      return '<p class="flow-hint">当前为演示模式（使用内置选题库）；<a href="#api">接入大模型 API</a> 可对任意冷门或跨学科想法生成定制选题。</p>';
    }
    const matches = matchFields(d.interest);
    if (!matches.length) {
      return '<p class="flow-hint">将为你生成通用研究切入点与检索词；<a href="#api">接入大模型 API</a> 可生成更精准的细分方向。</p>';
    }
    return `<p class="flow-hint">已匹配内置领域：<strong>${matches.map(k => esc(fields[k].name)).join('、')}</strong>，点击下方按钮即可查看方向卡片。</p>`;
  }

  function renderStep1() {
    const d = draft();
    const curatedFields = Object.entries(fields);
    return `<form id="interest-step" class="guided-step1">
      <div class="guided-head">
        <h2>说说你好奇什么，我帮你拆成可检索的研究方向</h2>
        <p>不用想得很学术，一句日常困惑、一门课的知识点，或者一个模糊的大方向都可以。</p>
      </div>
      <div class="guided-input-row">
        <input required data-value="interest" maxlength="200" placeholder="例如：为什么大模型容易产生幻觉？或：想用 AI 做医学影像分析…" value="${esc(d.interest)}" aria-label="用自己的话描述兴趣">
        <button type="submit" class="primary-button">生成研究方向 →</button>
      </div>
      <div class="interest-chips" aria-label="生活化兴趣示例">
        <span>试试这样说：</span>
        ${beginnerInterestChips.map(chip => `<button type="button" class="interest-chip" data-flow="interest-chip" data-id="${esc(chip.value)}">${esc(chip.label)}</button>`).join('')}
      </div>
      <div id="interest-suggestion">${fieldSuggestionHint()}</div>
      <div class="quick-domains">
        <span class="quick-domains-label">或者直接点一个常见领域看方向：</span>
        <div class="quick-domain-grid">
          ${curatedFields.map(([k, f]) => `<button type="button" class="domain-card-btn" data-flow="field" data-id="${k}"><strong>${esc(f.name)}</strong><small>${esc(f.issue)}</small></button>`).join('')}
          <button type="button" class="domain-card-btn" data-flow="quick-science"><strong>AI for Science</strong><small>天气预报、材料预测等 AI 赋能科研</small></button>
        </div>
      </div>
    </form>`;
  }

  function buildDirectionPayload(optionId, option) {
    const d = draft();
    const query = (option.en || option.zh || d.custom || d.interest || '').trim().slice(0, 150);
    const label = [d.suggestion?.field || fields[d.field]?.name, option.name].filter(Boolean).join(' / ') || option.name;
    return {
      ...structuredClone(d),
      chosen: [optionId],
      question: option.problem || d.question || `围绕「${option.name}」的核心研究问题是什么？`,
      zh: option.zh || '',
      en: option.en || '',
      synonyms: option.synonym || '',
      query,
      label
    };
  }

  function renderRefineDrawer() {
    const d = draft();
    const chosen = selectedDirections(d);
    const candidateIdeas = ideas(d);
    return `<section class="refine-drawer" aria-label="微调研究问题与检索词">
      <div class="refine-drawer-head">
        <div>
          <h3>微调当前方向的问题与检索词</h3>
          <p>默认已为你填好检索词和初步问题；直接点击「确认并检索」即可，或按需修改。</p>
        </div>
        <button type="button" class="text-button" data-flow="close-refine">收起</button>
      </div>
      <div class="refine-core-grid">
        <label>实际用于检索的关键词（支持中英文）<input data-value="query" maxlength="150" value="${esc(d.query)}" placeholder="输入用于检索文献的关键词"></label>
        <div class="compose-pills">
          ${d.en ? `<button type="button" class="chip-mini" data-flow="compose" data-id="en">用英文词：${esc(d.en)}</button>` : ''}
          ${d.zh ? `<button type="button" class="chip-mini" data-flow="compose" data-id="zh">用中文词：${esc(d.zh)}</button>` : ''}
          ${d.synonyms ? `<button type="button" class="chip-mini" data-flow="compose" data-id="synonyms">用同义词：${esc(d.synonyms)}</button>` : ''}
        </div>
        <label>初步研究问题（可留作后续实验分析起点）<textarea rows="2" maxlength="1500" data-value="question" placeholder="你想通过文献回答什么具体问题？">${esc(d.question)}</textarea></label>
      </div>
      <details class="refine-advanced">
        <summary>进阶：补充研究对象、场景或对照条件，自动改写问题（可选）</summary>
        <div class="flow-inputs">${Object.entries(contextFields).map(([k, l]) => `<label>${l}<input data-value="${k}" maxlength="150" value="${esc(d[k])}"></label>`).join('')}</div>
        <div class="button-row"><button type="button" class="outline-button" data-flow="ideas">按以上条件刷新候选问题</button></div>
        <div class="idea-list">${candidateIdeas.map((item, i) => `<div class="idea-row"><p>${esc(item.text)}</p><button type="button" class="outline-button" data-flow="idea" data-id="${i}">采用此问题</button></div>`).join('')}</div>
      </details>
      ${chosen.length ? `<div class="refine-refs">${chosen.map(t => t.ref ? refLink(t.ref) : '').join('')}</div>` : ''}
      <div class="button-row refine-actions">
        <button type="button" class="primary-button" data-flow="search">按此检索文献 ↗</button>
        <button type="button" class="outline-button" data-flow="experiment">保存方向并去上传论文</button>
      </div>
    </section>`;
  }

  function renderStep2() {
    const d = draft();
    const options = directionOptions(d);
    const fieldName = d.suggestion?.field || fields[d.field]?.name || d.interest || '当前主题';
    const sourceBadge = d.suggestion
      ? (d.suggestion.aiSource?.isDemo
        ? (d.suggestion.curated ? '内置 AI4S 精选方向' : '本地规则切入点')
        : `模型生成 · ${ai.sourceLabel(d.suggestion.aiSource)}`)
      : '内置精选方向';

    return `<div class="guided-step2">
      <div class="guided-step2-head">
        <div>
          <div class="guided-kicker"><span>${esc(sourceBadge)}</span>${d.interest ? `<span>原始想法：${esc(d.interest)}</span>` : ''}</div>
          <h2>为你拆出「${esc(fieldName)}」的 ${options.length || 1} 个可检索方向</h2>
          <p>挑一个最合眼缘的，点<strong>「直接检索文献」</strong>马上出论文清单；也可以点「微调」修改问题和关键词。</p>
        </div>
        <button type="button" class="outline-button" data-flow="refine">← 换个兴趣重新生成</button>
      </div>

      ${options.length ? `<div class="direction-cards-grid">${options.map(([optId, t]) => {
        const active = d.chosen.includes(optId);
        const searchTerm = t.en || t.zh || t.name;
        return `<article class="direction-card ${active ? 'active' : ''}">
          <div class="direction-card-body">
            <h3>${esc(t.name)}</h3>
            <p class="direction-problem">${esc(t.problem)}</p>
            <p class="direction-reason"><strong>为什么相关：</strong>${esc(t.reason || ('关联 ' + (t.fields || []).map(id => fields[id]?.name).filter(Boolean).join('、')))}</p>
            <div class="direction-term-row"><span>推荐检索词</span><code>${esc(searchTerm)}</code></div>
            <details class="direction-more">
              <summary>查看研究思路、基线与所需材料</summary>
              <p><strong>思路：</strong>${esc(t.method)}</p>
              <p><strong>可比较基线：</strong>${esc(t.baseline || '领域经典方法')}</p>
              <p><strong>所需材料：</strong>${esc(t.need || t.data || '相关论文与公开数据')}</p>
              ${t.ref ? refLink(t.ref) : ''}
            </details>
          </div>
          <div class="direction-card-actions">
            <button type="button" class="primary-button" data-flow="quick-search" data-id="${esc(optId)}">直接检索文献 ↗</button>
            <button type="button" class="outline-button" data-flow="refine-card" data-id="${esc(optId)}">微调问题与词</button>
          </div>
        </article>`;
      }).join('')}</div>` : ''}

      <form id="custom-direction-form" class="custom-direction-bar">
        <label>都不太对胃口？直接写下你自己的方向，马上检索：
          <div class="guided-input-row">
            <input data-value="custom" maxlength="150" value="${esc(d.custom)}" placeholder="例如：图神经网络在药物分子性质预测中的应用">
            <button type="submit" class="outline-button">直接检索此方向 ↗</button>
          </div>
        </label>
      </form>

      ${editingRefine ? renderRefineDrawer() : ''}
    </div>`;
  }

  function render(focus = false) {
    const d = draft();
    const isStep2 = d.step >= 2 && (d.field || d.suggestion);
    flow.innerHTML = `${isStep2 ? renderStep2() : renderStep1()}
      ${state.history.length ? `<details class="flow-history"><summary>最近探索过的方向（${state.history.length}）</summary><div class="flow-history-list">${state.history.map((h, i) => `<button type="button" class="outline-button" data-flow="restore" data-id="${i}">${esc(describe(h.draft))}${h.draft.query ? ' · ' + esc(h.draft.query) : ''}</button>`).join('')}</div></details>` : ''}
      <p role="status" class="flow-status"></p>`;
    if (focus) flow.querySelector('h2, input')?.focus();
  }

  function announce(message) {
    const el = flow.querySelector('.flow-status');
    if (el) el.textContent = message;
  }

  function openField(id, suggestion = null) {
    const d = draft();
    if (d.field && d.field !== id) archive();
    state.draft = {
      ...blankDraft(),
      interest: d.interest,
      field: id,
      custom: id === 'custom' ? d.interest.trim() : '',
      step: 2,
      ...(suggestion ? { suggestion } : {})
    };
    editingRefine = false;
    save();
    render(true);
  }

  function refreshInterest() {
    suggestionRequest = null;
    const form = get('interest-step');
    if (!form) return;
    const btn = form.querySelector('[type=submit]');
    if (btn) { btn.disabled = false; btn.textContent = '生成研究方向 →'; }
    const box = get('interest-suggestion');
    if (box) box.innerHTML = fieldSuggestionHint();
    announce('');
  }

  async function generateDirections(form) {
    const d = draft();
    const interest = d.interest.trim();
    if (!interest) {
      const inputEl = form?.querySelector('[data-value=interest]');
      inputEl?.setCustomValidity('请先输入一句你的兴趣或想法，或点下方示例。');
      inputEl?.reportValidity();
      return;
    }
    if (ai.isExpired()) {
      announce('模型连接已失效，请到 API 设置重新启用，或切回演示模式。');
      return;
    }

    const science = scienceScope(interest, get('science-lens')?.value);
    if (ai.isDemo() && !science) {
      const matches = matchFields(interest);
      if (matches.length >= 1) {
        openField(matches[0]);
        return;
      }
    }

    if (suggestionRequest?.form === form) return;
    const ticket = { form };
    suggestionRequest = ticket;
    const button = form?.querySelector('[type=submit]');
    if (button) {
      button.disabled = true;
      button.textContent = ai.isDemo() ? '正在整理方向…' : 'AI 正在拆解研究方向…';
    }
    try {
      const curated = ai.isDemo() && science && demoScienceSuggestion(science);
      const rawSuggestion = curated || await ai.run('explore.suggest', { interest: science && !ai.isDemo() ? science.request : interest });
      const suggestion = curated ? rawSuggestion : polishDemoSuggestion(interest, rawSuggestion);
      if (science) {
        if (!suggestion.aiSource?.isDemo) {
          suggestion.options = scopedOptions(suggestion.options, science);
          if (suggestion.options.length < 2) throw new Error('在所选范围内可比较方向不足两个，请补充更具体的对象后重试。');
        }
        Object.assign(suggestion, { scopeRequest: science.request, lens: science.key, curated: Boolean(curated) });
      }
      if (suggestionRequest === ticket && state.tab === 'guided') {
        openField('suggested', suggestion);
      }
    } catch (error) {
      if (suggestionRequest !== ticket || state.tab !== 'guided') return;
      announce(`方向生成失败：${error.message}。可直接用你的描述检索。`);
    } finally {
      if (suggestionRequest === ticket) {
        suggestionRequest = null;
        if (button && button.isConnected) {
          button.disabled = false;
          button.textContent = '生成研究方向 →';
        }
      }
    }
  }

  function scope() {
    return { ...structuredClone(draft()), label: describe(draft()) };
  }

  async function runDirectionSearch(payload) {
    if (!payload.query?.trim()) {
      announce('请先填写检索关键词。');
      return;
    }
    state.draft = { ...draft(), ...payload };
    archive();
    save();
    announce(`正在检索「${payload.query}」…`);
    const result = await run(payload);
    if (result) {
      announce(`已返回 ${result.papers.length} 篇文献，已为你定位到下方结果区。`);
      const resultsEl = get('results-region');
      if (resultsEl) {
        requestAnimationFrame(() => resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    }
  }

  async function submit() {
    const d = draft();
    const query = (d.query || d.en || d.zh || d.custom || d.interest || '').trim();
    if (!query) {
      announce('请填写实际用于检索的关键词。');
      flow.querySelector('[data-value=query]')?.focus();
      return;
    }
    const payload = {
      ...scope(),
      query: query.slice(0, 150),
      question: d.question.trim() || `围绕「${query}」的核心方法与研究进展是什么？`
    };
    await runDirectionSearch(payload);
  }

  flow.addEventListener('submit', event => {
    event.preventDefault();
    if (event.target.id === 'interest-step') {
      generateDirections(event.target);
    } else if (event.target.id === 'custom-direction-form') {
      const custom = draft().custom.trim();
      if (!custom) {
        announce('请先填写你想检索的方向。');
        flow.querySelector('[data-value=custom]')?.focus();
        return;
      }
      runDirectionSearch({
        ...scope(),
        query: custom.slice(0, 150),
        question: `围绕「${custom}」，当前代表性研究与入门线索有哪些？`,
        label: custom
      });
    }
  });

  flow.addEventListener('input', event => {
    const name = event.target.dataset.value;
    if (!name) return;
    draft()[name] = event.target.value;
    if (name === 'interest') {
      event.target.setCustomValidity('');
      const box = get('interest-suggestion');
      if (box) box.innerHTML = fieldSuggestionHint();
    }
    save();
  });

  flow.addEventListener('change', event => {
    if (event.target.id === 'science-lens') {
      draft().lensChoice = event.target.value;
      save();
    }
  });

  flow.addEventListener('click', event => {
    const btn = event.target.closest('[data-flow]');
    if (!btn) return;
    const action = btn.dataset.flow;
    const id = btn.dataset.id;
    const d = draft();

    switch (action) {
      case 'interest-chip': {
        d.interest = id;
        const inputEl = flow.querySelector('[data-value=interest]');
        if (inputEl) { inputEl.value = id; inputEl.setCustomValidity(''); }
        save();
        generateDirections(get('interest-step'));
        return;
      }
      case 'quick-science': {
        d.interest = 'AI for Science';
        save();
        const curated = demoScienceSuggestion(scienceScope('AI for Science', 'overview'));
        openField('suggested', { ...curated, scopeRequest: 'AI for Science', lens: 'overview', curated: true });
        return;
      }
      case 'field':
        openField(id);
        return;
      case 'refine':
        d.step = 1;
        editingRefine = false;
        save();
        render(true);
        return;
      case 'quick-search': {
        const option = new Map(directionOptions(d)).get(id);
        if (!option) return;
        const payload = buildDirectionPayload(id, option);
        runDirectionSearch(payload);
        return;
      }
      case 'refine-card': {
        const option = new Map(directionOptions(d)).get(id);
        if (!option) return;
        const payload = buildDirectionPayload(id, option);
        Object.assign(d, {
          chosen: [id],
          question: payload.question,
          zh: payload.zh,
          en: payload.en,
          synonyms: payload.synonyms,
          query: payload.query
        });
        editingRefine = true;
        save();
        render();
        flow.querySelector('.refine-drawer [data-value=query]')?.focus();
        return;
      }
      case 'close-refine':
        editingRefine = false;
        render();
        return;
      case 'compose': {
        const words = String(d[id] || '').trim().replaceAll('；', ' ');
        if (!words) return;
        d.query = words.slice(0, 150);
        save();
        render();
        return;
      }
      case 'ideas':
        save();
        render();
        return;
      case 'idea': {
        const picked = ideas(d)[Number(id)];
        if (picked) { d.question = picked.text; save(); render(); }
        return;
      }
      case 'search':
        submit();
        return;
      case 'experiment': {
        const question = d.question.trim() || `围绕「${d.query || describe(d)}」的研究探索`;
        d.question = question;
        archive();
        save();
        toExperiment(scope());
        return;
      }
      case 'restore': {
        const previous = state.history[Number(id)];
        if (!previous) return;
        state.draft = { ...blankDraft(), ...structuredClone(previous.draft), step: previous.draft.field || previous.draft.suggestion ? 2 : 1 };
        restoreFilters(previous.filters);
        editingRefine = Boolean(state.draft.query);
        save();
        render(true);
        return;
      }
      default:
        return;
    }
  });

  if (directBtn) directBtn.onclick = () => setTab('direct', true);
  if (browseBtn) browseBtn.onclick = () => setTab('guided', true);
  if (atlasBtn) atlasBtn.onclick = () => setTab('atlas', true);

  updateMode();

  function resume(saved) {
    archive();
    state.draft = { ...blankDraft(), ...structuredClone(saved), step: 2 };
    editingRefine = true;
    state.tab = 'guided';
    save();
    updateMode();
  }

  return {
    mode,
    setTab,
    submit,
    resume,
    refreshInterest,
    get guided() { return state.tab === 'guided'; },
    get tab() { return state.tab; },
    scope
  };
}
