import { createResearchDetailDrawer } from './research-detail-drawer.js';

const input = document.querySelector('#atlas-interest');
const suggestions = document.querySelector('#atlas-suggestions');
const atlasRoot = document.querySelector('#atlas-root');
const atlasHeading = document.querySelector('#atlas-heading');
const atlasDesc = document.querySelector('#atlas-desc');
const atlasPanel = document.querySelector('#atlas-panel');
const atlasTabBtn = document.querySelector('#atlas-mode');

const LEVEL_LABELS = { 1: '专业', 2: '领域', 3: '方向', 4: '课题' };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

function triggerLiteratureSearch(queryText) {
  const clean = String(queryText || '').trim().slice(0, 150);
  if (!clean) return;
  document.querySelector('#direct-mode')?.click();
  const queryInput = document.querySelector('#query-input');
  if (!queryInput) return;
  queryInput.value = clean;
  queryInput.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('#search-form')?.requestSubmit();
  requestAnimationFrame(() => document.querySelector('#results-region')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

let metaData = null;
let metaPromise = null;
let cardIdSet = null;
let cardIdsPromise = null;
const majorCache = new Map();

function hasResearchCard(nodeId) {
  return Boolean(nodeId && cardIdSet && cardIdSet.has(nodeId));
}

async function loadCardIds() {
  if (cardIdSet) return cardIdSet;
  if (!cardIdsPromise) {
    cardIdsPromise = fetch('/api/atlas/card-ids')
      .then(res => {
        if (!res.ok) throw new Error('详情卡索引加载失败');
        return res.json();
      })
      .then(data => {
        cardIdSet = new Set(Array.isArray(data?.ids) ? data.ids : []);
        return cardIdSet;
      })
      .catch(() => {
        cardIdsPromise = null;
        return null;
      });
  }
  return cardIdsPromise;
}
let activeCategory = 'cs-info';
let activeMajorId = 'cs';
let selectedLeafId = '';
let searchTimer = null;
let searchController = null;

const drawer = createResearchDetailDrawer({
  onSearch: triggerLiteratureSearch,
  onClose: () => {
    selectedLeafId = '';
    syncSelectedLeafHighlight();
  }
});

function syncSelectedLeafHighlight() {
  if (!atlasRoot) return;
  atlasRoot.querySelectorAll('.atlas-topic-btn[data-topic-id]').forEach(btn => {
    const active = Boolean(selectedLeafId && btn.dataset.topicId === selectedLeafId);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function findTopicNodeInMajor(major, topicId) {
  if (!major) return null;
  for (const domain of major.domains || []) {
    for (const sub of domain.subfields || []) {
      for (const topic of sub.topics || []) {
        if (topic.id === topicId) {
          return {
            id: topic.id,
            title: topic.name,
            en: topic.en || '',
            keywords: topic.keywords || '',
            breadcrumb: [major.name, domain.name, sub.name],
            majorId: major.id,
            domainId: domain.id,
            subfieldId: sub.id
          };
        }
      }
    }
  }
  return null;
}

async function loadMeta() {
  if (metaData) return metaData;
  if (!metaPromise) {
    metaPromise = fetch('/data/atlas-meta.json')
      .then(res => {
        if (!res.ok) throw new Error('学科目录加载失败');
        return res.json();
      })
      .then(data => {
        metaData = data;
        if (atlasHeading && data.stats) {
          atlasHeading.textContent = `学科全景图 · ${data.stats.majors} 个专业 / ${data.stats.topics} 个研究课题`;
        }
        if (atlasDesc) {
          atlasDesc.textContent = '按门类选专业，逐层展开「领域 → 方向 → 课题」；支持库内模糊查找，点击四级课题查看详情卡。';
        }
        return data;
      })
      .catch(err => {
        metaPromise = null;
        throw err;
      });
  }
  return metaPromise;
}

async function loadMajor(majorId) {
  const cleanId = String(majorId || '').replace(/[^a-z0-9-]/gi, '');
  if (!cleanId) return null;
  if (majorCache.has(cleanId)) return majorCache.get(cleanId);
  const res = await fetch(`/data/atlas/${cleanId}.json`);
  if (!res.ok) throw new Error('专业方向加载失败');
  const data = await res.json();
  majorCache.set(cleanId, data);
  return data;
}

function renderCategories() {
  const cats = metaData.categories || [];
  const totalMajors = metaData.majors.length;
  const counts = {};
  for (const m of metaData.majors) counts[m.category] = (counts[m.category] || 0) + 1;

  return `<div class="atlas-cat-bar" role="tablist" aria-label="按学科门类筛选专业">
    ${cats.map(cat => `
      <button type="button" class="atlas-cat-pill ${activeCategory === cat.id ? 'is-active' : ''}" data-atlas-cat="${esc(cat.id)}" role="tab" aria-selected="${activeCategory === cat.id}">${esc(cat.name)} <span>${counts[cat.id] || 0}</span></button>
    `).join('')}
    <button type="button" class="atlas-cat-pill ${activeCategory === 'all' ? 'is-active' : ''}" data-atlas-cat="all" role="tab" aria-selected="${activeCategory === 'all'}">全部专业 <span>${totalMajors}</span></button>
  </div>`;
}

function renderMajorDock() {
  const visibleMajors = activeCategory === 'all'
    ? metaData.majors
    : metaData.majors.filter(m => m.category === activeCategory);

  return `<div class="atlas-major-dock" role="list" aria-label="专业列表">
    ${visibleMajors.map(m => {
      const selected = m.id === activeMajorId;
      return `<button type="button" role="listitem" class="atlas-major-tile ${selected ? 'is-selected' : ''}" data-atlas-major="${esc(m.id)}" aria-pressed="${selected}">
        <strong class="atlas-major-name">${esc(m.name)}</strong>
        <span class="atlas-major-meta">${m.domainCount} 领域 · ${m.topicCount} 课题</span>
        ${m.en ? `<span class="atlas-major-en">${esc(m.en)}</span>` : ''}
      </button>`;
    }).join('')}
  </div>`;
}

function renderMajorTree(major, { openDomainId = '' } = {}) {
  if (!major) return '<div class="atlas-tree-panel"><p class="atlas-loading">正在载入专业方向…</p></div>';
  const defaultOpenId = openDomainId || major.domains[0]?.id || '';
  return `<section class="atlas-tree-panel" aria-label="${esc(major.name)}四层方向图谱">
    <header class="atlas-tree-head">
      <div>
        <div class="atlas-tree-title-row">
          <h3>${esc(major.name)}</h3>
          ${major.en ? `<span class="atlas-tree-en">${esc(major.en)}</span>` : ''}
        </div>
        <p class="atlas-tree-sub">${major.domains.length} 个二级核心领域 · ${major.subfieldCount} 个三级方向 · ${major.topicCount} 个四级研究课题（点击任意四级课题查看详情卡）</p>
        ${major.sampleQuestion ? `<p class="atlas-sample-q"><strong>选题示例：</strong>${esc(major.sampleQuestion)}</p>` : ''}
      </div>
      <div class="atlas-tree-tools">
        <button type="button" class="outline-button" data-atlas-expand="all">展开全部</button>
        <button type="button" class="outline-button" data-atlas-expand="collapse">收起</button>
      </div>
    </header>

    <div class="atlas-domain-list">
      ${major.domains.map((domain, idx) => {
        const domainTopics = domain.subfields.reduce((s, sf) => s + sf.topics.length, 0);
        const isOpen = domain.id === defaultOpenId;
        return `<details class="atlas-domain" data-domain-id="${esc(domain.id)}" ${isOpen ? 'open' : ''}>
          <summary>
            <span class="atlas-domain-index">${String(idx + 1).padStart(2, '0')}</span>
            <span class="atlas-domain-title">
              <strong>${esc(domain.name)}</strong>
              ${domain.en ? `<small>${esc(domain.en)}</small>` : ''}
            </span>
            <span class="atlas-domain-count">${domain.subfields.length} 方向 · ${domainTopics} 课题</span>
          </summary>
          <div class="atlas-domain-body">
            ${domain.subfields.map(sub => `
              <div class="atlas-subfield" data-subfield-id="${esc(sub.id)}">
                <div class="atlas-subfield-head">
                  <h4>${esc(sub.name)}</h4>
                  ${sub.en ? `<span>${esc(sub.en)}</span>` : ''}
                </div>
                <div class="atlas-topic-grid">
                  ${sub.topics.map(topic => {
                    const hasCard = hasResearchCard(topic.id);
                    const active = selectedLeafId === topic.id;
                    return `<button type="button" class="atlas-topic-btn ${active ? 'is-active' : ''} ${hasCard ? 'has-card' : ''}" data-topic-id="${esc(topic.id)}" aria-pressed="${active}">
                      <span class="atlas-topic-top">
                        <strong>${esc(topic.name)}</strong>
                        ${hasCard ? '<span class="atlas-card-badge">详解</span>' : ''}
                      </span>
                      ${topic.keywords ? `<span class="atlas-topic-kw">${esc(topic.keywords)}</span>` : ''}
                    </button>`;
                  }).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </details>`;
      }).join('')}
    </div>
  </section>`;
}

async function renderAtlas(options = {}) {
  if (!atlasRoot || !metaData) return;
  const visibleMajors = activeCategory === 'all'
    ? metaData.majors
    : metaData.majors.filter(m => m.category === activeCategory);
  if (!visibleMajors.some(m => m.id === activeMajorId)) {
    activeMajorId = visibleMajors[0]?.id || metaData.majors[0]?.id || '';
  }
  const targetId = activeMajorId;
  const cached = majorCache.get(targetId) || null;
  atlasRoot.innerHTML = renderCategories() + renderMajorDock() + renderMajorTree(cached, options);
  syncSelectedLeafHighlight();

  if (!cached && targetId) {
    try {
      const loaded = await loadMajor(targetId);
      if (activeMajorId === targetId && atlasRoot) {
        atlasRoot.innerHTML = renderCategories() + renderMajorDock() + renderMajorTree(loaded, options);
        syncSelectedLeafHighlight();
      }
    } catch (err) {
      const panel = atlasRoot.querySelector('.atlas-tree-panel');
      if (panel) panel.innerHTML = `<p class="atlas-no-hit">${esc(err.message || '加载失败，请重试。')}</p>`;
    }
  }
}

async function navigateToHit(hit) {
  if (!hit) return;
  await Promise.all([loadMeta(), loadCardIds()]);
  if (activeCategory !== 'all' && hit.categoryId && hit.categoryId !== activeCategory) {
    activeCategory = hit.categoryId;
  }
  activeMajorId = hit.majorId;
  const major = await loadMajor(hit.majorId);
  await renderAtlas({ openDomainId: hit.domainId || '' });

  requestAnimationFrame(() => {
    if (hit.level === 4 && hit.topicId) {
      const btn = atlasRoot.querySelector(`.atlas-topic-btn[data-topic-id="${CSS.escape(hit.topicId)}"]`);
      btn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const node = findTopicNodeInMajor(major, hit.topicId);
      if (node) {
        selectedLeafId = node.id;
        syncSelectedLeafHighlight();
        drawer.open(node);
      }
      return;
    }
    if (hit.level === 3 && hit.subfieldId) {
      const el = atlasRoot.querySelector(`.atlas-subfield[data-subfield-id="${CSS.escape(hit.subfieldId)}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (hit.level === 2 && hit.domainId) {
      const el = atlasRoot.querySelector(`.atlas-domain[data-domain-id="${CSS.escape(hit.domainId)}"]`);
      if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      return;
    }
    atlasRoot.querySelector('.atlas-tree-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

async function runLibrarySearch(rawQuery) {
  if (!suggestions) return;
  const trimmed = String(rawQuery || '').trim();
  searchController?.abort();
  if (!trimmed) {
    suggestions.replaceChildren();
    return;
  }
  const ctrl = new AbortController();
  searchController = ctrl;
  try {
    const qs = new URLSearchParams({ q: trimmed, limit: '14' });
    const res = await fetch(`/api/atlas/search?${qs}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error('检索失败');
    const { hits = [] } = await res.json();
    if (ctrl !== searchController) return;

    if (!hits.length) {
      suggestions.innerHTML = '<p class="atlas-no-hit">学科库内未找到匹配项，可缩短关键词或切换到「直接搜文献」查询公开数据库。</p>';
      return;
    }

    const head = `<div class="atlas-search-meta">库内模糊匹配到 ${hits.length} 条结果（点击定位层级或打开详情卡）</div>`;
    const list = `<div class="atlas-hit-list">${hits.map((hit, idx) => `
      <button type="button" class="atlas-hit-item" data-hit-idx="${idx}">
        <span class="atlas-hit-top">
          <span class="atlas-hit-level">${esc(LEVEL_LABELS[hit.level] || '方向')}</span>
          <strong>${esc(hit.title)}</strong>
          ${hit.hasCard ? '<span class="atlas-card-badge">详解</span>' : ''}
          ${hit.breadcrumb?.length ? `<span class="atlas-hit-path">${esc(hit.breadcrumb.join(' / '))}</span>` : ''}
        </span>
        ${hit.keywords ? `<span class="atlas-hit-kw">${esc(hit.keywords)}</span>` : ''}
      </button>
    `).join('')}</div>`;
    suggestions.innerHTML = head + list;

    suggestions.querySelectorAll('[data-hit-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        navigateToHit(hits[Number(btn.dataset.hitIdx)]);
      });
    });
  } catch (err) {
    if (err.name === 'AbortError') return;
    suggestions.innerHTML = '<p class="atlas-no-hit">库内查找暂不可用，请重试。</p>';
  }
}

async function ensureAtlasLoaded() {
  if (!atlasRoot) return;
  if (metaData && majorCache.has(activeMajorId)) return;
  if (!metaData) {
    atlasRoot.innerHTML = '<p class="atlas-loading">正在载入学科目录…</p>';
  }
  try {
    await Promise.all([loadMeta(), loadCardIds()]);
    await renderAtlas();
    if (input?.value.trim()) runLibrarySearch(input.value);
  } catch (err) {
    atlasRoot.innerHTML = `<p class="atlas-no-hit">${esc(err.message || '学科图谱加载失败，请刷新重试。')}</p>`;
  }
}

if (atlasRoot) {
  atlasRoot.addEventListener('click', event => {
    const catBtn = event.target.closest('[data-atlas-cat]');
    if (catBtn) {
      activeCategory = catBtn.dataset.atlasCat;
      renderAtlas();
      return;
    }
    const majorBtn = event.target.closest('[data-atlas-major]');
    if (majorBtn) {
      activeMajorId = majorBtn.dataset.atlasMajor;
      renderAtlas();
      return;
    }
    const expandBtn = event.target.closest('[data-atlas-expand]');
    if (expandBtn) {
      const open = expandBtn.dataset.atlasExpand === 'all';
      atlasRoot.querySelectorAll('.atlas-domain').forEach(d => { d.open = open; });
      return;
    }
    const topicBtn = event.target.closest('[data-topic-id]');
    if (topicBtn) {
      const major = majorCache.get(activeMajorId);
      const node = findTopicNodeInMajor(major, topicBtn.dataset.topicId);
      if (!node) return;
      selectedLeafId = node.id;
      syncSelectedLeafHighlight();
      drawer.open(node);
    }
  });
}

if (input) {
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runLibrarySearch(input.value), 120);
  });
}

// Lazy-load atlas only when the Discipline Atlas tab is actually opened.
if (atlasTabBtn) {
  atlasTabBtn.addEventListener('click', () => ensureAtlasLoaded());
}
if (atlasPanel) {
  const observer = new MutationObserver(() => {
    if (!atlasPanel.hidden) ensureAtlasLoaded();
  });
  observer.observe(atlasPanel, { attributes: true, attributeFilter: ['hidden'] });
  if (!atlasPanel.hidden) ensureAtlasLoaded();
}
