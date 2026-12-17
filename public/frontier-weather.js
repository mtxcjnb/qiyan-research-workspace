import { buildAtlasIndex, searchAtlas } from './atlas-search.js';
import { RESEARCH_CARDS, hasResearchCard } from './research-cards.js';
import { createResearchDetailDrawer } from './research-detail-drawer.js';

const input = document.querySelector('#atlas-interest');
const suggestions = document.querySelector('#atlas-suggestions');
const atlasRoot = document.querySelector('#atlas-root');
const atlasHeading = document.querySelector('#atlas-heading');
const atlasDesc = document.querySelector('#atlas-desc');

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

let atlasData = null;
let searchIndex = [];
let activeCategory = 'all';
let activeMajorId = 'cs';
let selectedLeafId = '';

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

function findTopicNode(topicId) {
  if (!atlasData) return null;
  for (const major of atlasData.majors) {
    for (const domain of major.domains) {
      for (const sub of domain.subfields) {
        for (const topic of sub.topics) {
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
  }
  return null;
}

function renderCategories() {
  const cats = atlasData.categories || [];
  const totalMajors = atlasData.majors.length;
  const counts = {};
  for (const m of atlasData.majors) counts[m.category] = (counts[m.category] || 0) + 1;

  return `<div class="atlas-cat-bar" role="tablist" aria-label="按学科门类筛选专业">
    <button type="button" class="atlas-cat-pill ${activeCategory === 'all' ? 'is-active' : ''}" data-atlas-cat="all" role="tab" aria-selected="${activeCategory === 'all'}">全部专业 <span>${totalMajors}</span></button>
    ${cats.map(cat => `
      <button type="button" class="atlas-cat-pill ${activeCategory === cat.id ? 'is-active' : ''}" data-atlas-cat="${esc(cat.id)}" role="tab" aria-selected="${activeCategory === cat.id}">${esc(cat.name)} <span>${counts[cat.id] || 0}</span></button>
    `).join('')}
  </div>`;
}

function renderMajorDock() {
  const visibleMajors = activeCategory === 'all'
    ? atlasData.majors
    : atlasData.majors.filter(m => m.category === activeCategory);

  return `<div class="atlas-major-dock" role="list" aria-label="专业列表">
    ${visibleMajors.map(m => {
      const selected = m.id === activeMajorId;
      return `<button type="button" role="listitem" class="atlas-major-tile ${selected ? 'is-selected' : ''}" data-atlas-major="${esc(m.id)}" aria-pressed="${selected}">
        <strong class="atlas-major-name">${esc(m.name)}</strong>
        <span class="atlas-major-meta">${m.domains.length} 领域 · ${m.topicCount} 课题</span>
        ${m.en ? `<span class="atlas-major-en">${esc(m.en)}</span>` : ''}
      </button>`;
    }).join('')}
  </div>`;
}

function renderMajorTree(major, { openDomainId = '' } = {}) {
  if (!major) return '';
  const defaultOpenId = openDomainId || major.domains[0]?.id || '';
  return `<section class="atlas-tree-panel" aria-label="${esc(major.name)}四层方向图谱">
    <header class="atlas-tree-head">
      <div>
        <div class="atlas-tree-title-row">
          <h3>${esc(major.name)}</h3>
          ${major.en ? `<span class="atlas-tree-en">${esc(major.en)}</span>` : ''}
        </div>
        <p class="atlas-tree-sub">${major.domains.length} 个二级核心领域 · ${major.domains.reduce((s, d) => s + d.subfields.length, 0)} 个三级方向 · ${major.topicCount} 个四级研究课题（点击任意四级课题查看详情卡）</p>
        ${major.sampleQuestion ? `<p class="atlas-sample-q"><strong>选题示例：</strong>${esc(major.sampleQuestion)}</p>` : ''}
      </div>
      <div class="atlas-tree-tools">
        <button type="button" class="outline-button" data-atlas-expand="all">展开全部领域</button>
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

function renderAtlas(options = {}) {
  if (!atlasRoot || !atlasData) return;
  const visibleMajors = activeCategory === 'all'
    ? atlasData.majors
    : atlasData.majors.filter(m => m.category === activeCategory);
  if (!visibleMajors.some(m => m.id === activeMajorId)) {
    activeMajorId = visibleMajors[0]?.id || atlasData.majors[0]?.id || '';
  }
  const activeMajor = atlasData.majors.find(m => m.id === activeMajorId) || atlasData.majors[0];

  atlasRoot.innerHTML = renderCategories() + renderMajorDock() + renderMajorTree(activeMajor, options);
  syncSelectedLeafHighlight();
}

function navigateToHit(hit) {
  if (!atlasData || !hit) return;
  if (activeCategory !== 'all' && hit.categoryId !== activeCategory) {
    activeCategory = 'all';
  }
  activeMajorId = hit.majorId;
  renderAtlas({ openDomainId: hit.domainId || '' });

  requestAnimationFrame(() => {
    if (hit.level === 4 && hit.topicId) {
      const btn = atlasRoot.querySelector(`.atlas-topic-btn[data-topic-id="${CSS.escape(hit.topicId)}"]`);
      btn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const node = findTopicNode(hit.topicId);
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

function renderSearchResults(query) {
  if (!suggestions) return;
  suggestions.replaceChildren();
  const trimmed = String(query || '').trim();
  if (!trimmed || !searchIndex.length) return;

  const hits = searchAtlas(searchIndex, trimmed, {
    limit: 14,
    categoryId: 'all',
    cardChecker: hasResearchCard
  });

  if (!hits.length) {
    suggestions.innerHTML = '<p class="atlas-no-hit">学科库内未找到匹配项，可缩短关键词或切换到「直接搜文献」实时查询公开数据库。</p>';
    return;
  }

  const head = `<div class="atlas-search-meta">库内模糊匹配到 ${hits.length} 条结果（点击定位到对应层级或打开详解卡）</div>`;
  const list = `<div class="atlas-hit-list">${hits.map((hit, idx) => `
    <button type="button" class="atlas-hit-item" data-hit-idx="${idx}">
      <span class="atlas-hit-top">
        <span class="atlas-hit-level">${esc(LEVEL_LABELS[hit.level] || '方向')}</span>
        <strong>${esc(hit.title)}</strong>
        ${hit.hasCard ? '<span class="atlas-card-badge">详解</span>' : ''}
        ${hit.breadcrumb.length ? `<span class="atlas-hit-path">${esc(hit.breadcrumb.join(' / '))}</span>` : ''}
      </span>
      ${hit.keywords ? `<span class="atlas-hit-kw">${esc(hit.keywords)}</span>` : ''}
    </button>
  `).join('')}</div>`;
  suggestions.innerHTML = head + list;

  suggestions.querySelectorAll('[data-hit-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const hit = hits[Number(btn.dataset.hitIdx)];
      navigateToHit(hit);
    });
  });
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
      const node = findTopicNode(topicBtn.dataset.topicId);
      if (!node) return;
      selectedLeafId = node.id;
      syncSelectedLeafHighlight();
      drawer.open(node);
    }
  });
}

if (input) {
  input.addEventListener('input', () => renderSearchResults(input.value));
}

async function initAtlas() {
  if (!atlasRoot) return;
  atlasRoot.innerHTML = '<p class="atlas-loading">正在载入 40 个专业四层方向图谱…</p>';
  try {
    const res = await fetch('/data/discipline-atlas.json');
    if (!res.ok) throw new Error('图谱数据加载失败');
    atlasData = await res.json();
    searchIndex = buildAtlasIndex(atlasData, RESEARCH_CARDS);
    if (atlasHeading && atlasData.stats) {
      atlasHeading.textContent = `学科全景图 · ${atlasData.stats.majors} 个专业 / ${atlasData.stats.topics} 个研究课题`;
    }
    if (atlasDesc) {
      atlasDesc.textContent = '按「专业 → 核心领域 → 细分方向 → 研究课题」四层组织，支持库内模糊查找；点击任意四级课题可打开详情卡片或直接检索文献。';
    }
    renderAtlas();
    if (input?.value.trim()) renderSearchResults(input.value);
  } catch (err) {
    atlasRoot.innerHTML = `<p class="atlas-no-hit">${esc(err.message || '学科图谱加载失败，请刷新重试。')}</p>`;
  }
}

initAtlas();
