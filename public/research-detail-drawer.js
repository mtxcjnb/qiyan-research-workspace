const cardCache = new Map();
const inFlightCards = new Map();

async function fetchResearchCard(nodeId) {
  const cleanId = String(nodeId || '').trim();
  if (!cleanId) return null;
  if (cardCache.has(cleanId)) return cardCache.get(cleanId);
  if (inFlightCards.has(cleanId)) return inFlightCards.get(cleanId);

  const req = fetch(`/api/atlas/card/${encodeURIComponent(cleanId)}`)
    .then(async res => {
      if (res.status === 404) {
        cardCache.set(cleanId, null);
        return null;
      }
      if (!res.ok) throw new Error(`详情卡加载失败（HTTP ${res.status}）`);
      const data = await res.json();
      cardCache.set(cleanId, data);
      return data;
    })
    .finally(() => {
      inFlightCards.delete(cleanId);
    });

  inFlightCards.set(cleanId, req);
  return req;
}

const STYLE_COLORS = ['#0f766e', '#2563eb', '#d97706', '#7c3aed', '#0891b2'];

const MEDIA_META = {
  video: { icon: '▶', label: '视频讲解' },
  demo: { icon: '⚡', label: '在线体验' },
  paper: { icon: '📄', label: '代表论文' },
  gif: { icon: '◉', label: '动态演示' }
};

function escHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

function safeExternalUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return ['https:', 'http:'].includes(u.protocol) ? u.href : '';
  } catch {
    return '';
  }
}

function renderStars(level) {
  const n = Math.max(1, Math.min(5, Number(level) || 1));
  return `<span class="rd-stars" aria-label="设备依赖 ${n} / 5 星">${
    Array.from({ length: 5 }, (_, i) => `<span class="rd-star ${i < n ? 'is-on' : ''}" aria-hidden="true">★</span>`).join('')
  }</span>`;
}

function renderCardContent(card, node) {
  const breadcrumb = (card.breadcrumb?.length ? card.breadcrumb : node.breadcrumb || []).join(' → ');
  const styles = Array.isArray(card.researchStyle) ? card.researchStyle : [];
  const totalPct = styles.reduce((sum, item) => sum + (Number(item.percentage) || 0), 0) || 100;

  const progressSegments = styles.map((item, idx) => {
    const pct = Math.max(0, Number(item.percentage) || 0);
    const width = (pct / totalPct) * 100;
    const color = STYLE_COLORS[idx % STYLE_COLORS.length];
    return `<span class="rd-style-seg" style="width:${width.toFixed(2)}%;background:${color}" title="${escHtml(item.label)} ${pct}%"></span>`;
  }).join('');

  const styleLegend = styles.map((item, idx) => {
    const color = STYLE_COLORS[idx % STYLE_COLORS.length];
    return `<span class="rd-style-tag"><i style="background:${color}" aria-hidden="true"></i>${escHtml(item.label)} <b>${escHtml(item.percentage)}%</b></span>`;
  }).join('');

  const mediaHtml = (card.media || []).map(item => {
    const meta = MEDIA_META[item.type] || MEDIA_META.video;
    const href = safeExternalUrl(item.url);
    if (href) {
      return `<a class="rd-media-item is-live" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">
        <span class="rd-media-icon" aria-hidden="true">${meta.icon}</span>
        <span class="rd-media-body"><strong>${escHtml(item.title)}</strong><small>${escHtml(item.tag || meta.label)}</small></span>
        <span class="rd-media-badge is-open">打开 ↗</span>
      </a>`;
    }
    return `<div class="rd-media-item is-pending" aria-disabled="true">
      <span class="rd-media-icon" aria-hidden="true">${meta.icon}</span>
      <span class="rd-media-body"><strong>${escHtml(item.title)}</strong><small>${escHtml(item.tag || meta.label)}</small></span>
      <span class="rd-media-badge">资源收录中</span>
    </div>`;
  }).join('');

  const prereqs = (card.threshold?.prerequisites || []).map(p => `<span class="rd-tag">${escHtml(p)}</span>`).join('');
  const venues = (card.threshold?.topVenues || []).map(v => `<span class="rd-venue">${escHtml(v)}</span>`).join('');
  const searchQuery = [card.englishTitle || node.en || card.title].filter(Boolean).join(' ');

  return `
    <header class="rd-head">
      <div class="rd-head-copy">
        ${breadcrumb ? `<div class="rd-breadcrumb">${escHtml(breadcrumb)}</div>` : ''}
        <h2 id="rd-drawer-title">${escHtml(card.title)}</h2>
        ${card.englishTitle ? `<p class="rd-en-title">${escHtml(card.englishTitle)}</p>` : ''}
      </div>
      <button type="button" class="icon-button rd-close" data-rd-close aria-label="关闭详情面板">✕</button>
    </header>

    <div class="rd-body">
      <section class="rd-section rd-analogy">
        <h3>一句话看懂</h3>
        <blockquote>${escHtml(card.analogy)}</blockquote>
      </section>

      <section class="rd-section">
        <h3>日常工作流</h3>
        <div class="rd-workflow">
          <div class="rd-wf-step">
            <span class="rd-wf-label">输入</span>
            <p>${escHtml(card.workflow?.input || '')}</p>
          </div>
          <span class="rd-wf-arrow" aria-hidden="true">↓</span>
          <div class="rd-wf-step is-core">
            <span class="rd-wf-label">核心动作</span>
            <p>${escHtml(card.workflow?.action || '')}</p>
          </div>
          <span class="rd-wf-arrow" aria-hidden="true">↓</span>
          <div class="rd-wf-step">
            <span class="rd-wf-label">输出</span>
            <p>${escHtml(card.workflow?.output || '')}</p>
          </div>
        </div>
      </section>

      <section class="rd-section">
        <h3>科研画风占比</h3>
        <div class="rd-style-bar" role="img" aria-label="科研画风分布">${progressSegments}</div>
        <div class="rd-style-legend">${styleLegend}</div>
      </section>

      <section class="rd-section">
        <h3>直观资料</h3>
        <div class="rd-media-list">${mediaHtml || '<p class="rd-muted">暂无补充资料。</p>'}</div>
      </section>

      <section class="rd-section rd-threshold">
        <h3>入门门槛评估</h3>
        <dl class="rd-threshold-list">
          <div class="rd-threshold-row">
            <dt>前置技能</dt>
            <dd class="rd-tag-wrap">${prereqs}</dd>
          </div>
          <div class="rd-threshold-row">
            <dt>设备依赖</dt>
            <dd class="rd-hardware">${renderStars(card.threshold?.hardwareLevel)}<span class="rd-hw-note">（${escHtml(card.threshold?.hardwareNote || '')}）</span></dd>
          </div>
          <div class="rd-threshold-row">
            <dt>核心顶会 / 期刊</dt>
            <dd class="rd-tag-wrap">${venues}</dd>
          </div>
        </dl>
      </section>

      ${node.keywords ? `<section class="rd-section"><h3>常见检索关键词</h3><p class="rd-keywords-text">${escHtml(node.keywords)}</p></section>` : ''}
    </div>

    <footer class="rd-foot">
      <button type="button" class="primary-button" data-rd-search="${escHtml(searchQuery)}">检索该方向文献 ↗</button>
      <button type="button" class="outline-button" data-rd-close>关闭</button>
    </footer>
  `;
}

function renderFallbackContent(node) {
  const breadcrumb = (node.breadcrumb || []).join(' → ');
  const keywordTags = String(node.keywords || '')
    .split(/[、,，/]+/)
    .map(s => s.trim())
    .filter(Boolean);
  const searchQuery = node.en || node.title;

  return `
    <header class="rd-head">
      <div class="rd-head-copy">
        ${breadcrumb ? `<div class="rd-breadcrumb">${escHtml(breadcrumb)}</div>` : ''}
        <h2 id="rd-drawer-title">${escHtml(node.title)}</h2>
        ${node.en ? `<p class="rd-en-title">${escHtml(node.en)}</p>` : ''}
      </div>
      <button type="button" class="icon-button rd-close" data-rd-close aria-label="关闭详情面板">✕</button>
    </header>

    <div class="rd-body">
      ${keywordTags.length ? `
        <section class="rd-section">
          <h3>方向关键词</h3>
          <div class="rd-tag-wrap">${keywordTags.map(k => `<span class="rd-tag">${escHtml(k)}</span>`).join('')}</div>
        </section>` : ''}

      <section class="rd-placeholder">
        <div class="rd-placeholder-badge">编写中</div>
        <h3>该方向详解卡片正在编写中</h3>
        <p>目前你可以先参考上方技术关键词直接检索代表文献，或参与补充该方向的通俗类比、日常工作流、硬件门槛与顶会信息。</p>
        <div class="rd-placeholder-actions">
          <button type="button" class="outline-button" data-rd-contribute="${escHtml(node.id)}">我是该方向学长姐，参与补充</button>
        </div>
        <p class="rd-contribute-hint" id="rd-contribute-hint" hidden></p>
      </section>
    </div>

    <footer class="rd-foot">
      <button type="button" class="primary-button" data-rd-search="${escHtml(searchQuery)}">按此方向检索文献 ↗</button>
      <button type="button" class="outline-button" data-rd-close>关闭</button>
    </footer>
  `;
}

function renderLoadingContent(node) {
  const breadcrumb = (node.breadcrumb || []).join(' → ');
  return `
    <header class="rd-head">
      <div class="rd-head-copy">
        ${breadcrumb ? `<div class="rd-breadcrumb">${escHtml(breadcrumb)}</div>` : ''}
        <h2 id="rd-drawer-title">${escHtml(node.title)}</h2>
        ${node.en ? `<p class="rd-en-title">${escHtml(node.en)}</p>` : ''}
      </div>
      <button type="button" class="icon-button rd-close" data-rd-close aria-label="关闭详情面板">✕</button>
    </header>
    <div class="rd-body">
      <section class="rd-placeholder" aria-live="polite">
        <h3>正在加载详情卡…</h3>
        <p>正在按需获取该研究方向的通俗类比、工作流与核验外链。</p>
      </section>
    </div>
    <footer class="rd-foot">
      <button type="button" class="outline-button" data-rd-close>关闭</button>
    </footer>
  `;
}

function renderErrorContent(node, message) {
  const breadcrumb = (node.breadcrumb || []).join(' → ');
  const searchQuery = node.en || node.title;
  return `
    <header class="rd-head">
      <div class="rd-head-copy">
        ${breadcrumb ? `<div class="rd-breadcrumb">${escHtml(breadcrumb)}</div>` : ''}
        <h2 id="rd-drawer-title">${escHtml(node.title)}</h2>
        ${node.en ? `<p class="rd-en-title">${escHtml(node.en)}</p>` : ''}
      </div>
      <button type="button" class="icon-button rd-close" data-rd-close aria-label="关闭详情面板">✕</button>
    </header>
    <div class="rd-body">
      <section class="rd-placeholder" role="alert">
        <h3>详情卡暂时加载失败</h3>
        <p>${escHtml(message || '网络波动或服务正在启动，请稍后重试。')}</p>
        <div class="rd-placeholder-actions">
          <button type="button" class="outline-button" data-rd-retry>重新加载</button>
        </div>
      </section>
    </div>
    <footer class="rd-foot">
      <button type="button" class="primary-button" data-rd-search="${escHtml(searchQuery)}">按此方向检索文献 ↗</button>
      <button type="button" class="outline-button" data-rd-close>关闭</button>
    </footer>
  `;
}

export function createResearchDetailDrawer({ onSearch, onClose, loadCard = fetchResearchCard } = {}) {
  let backdrop = null;
  let drawer = null;
  let currentNode = null;
  let previousFocus = null;
  let requestSeq = 0;

  function ensureMounted() {
    if (drawer && drawer.isConnected) return;
    backdrop = document.createElement('div');
    backdrop.className = 'rd-backdrop';
    backdrop.hidden = true;

    drawer = document.createElement('aside');
    drawer.className = 'rd-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-labelledby', 'rd-drawer-title');
    drawer.hidden = true;

    backdrop.addEventListener('click', close);
    drawer.addEventListener('click', event => {
      if (event.target.closest('[data-rd-close]')) {
        close();
        return;
      }
      const searchBtn = event.target.closest('[data-rd-search]');
      if (searchBtn) {
        const q = searchBtn.dataset.rdSearch;
        close();
        onSearch?.(q);
        return;
      }
      const retryBtn = event.target.closest('[data-rd-retry]');
      if (retryBtn && currentNode) {
        open(currentNode);
        return;
      }
      const contributeBtn = event.target.closest('[data-rd-contribute]');
      if (contributeBtn) {
        const hint = drawer.querySelector('#rd-contribute-hint');
        if (hint) {
          hint.hidden = false;
          hint.textContent = `节点编号：${contributeBtn.dataset.rdContribute}。可在 public/research-cards.js 中按该编号补充卡片数据（含一句话类比、工作流、画风占比与入门门槛）。`;
        }
      }
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && drawer && !drawer.hidden) {
        event.preventDefault();
        close();
      }
    });

    document.body.append(backdrop, drawer);
  }

  function open(node) {
    if (!node) return;
    ensureMounted();
    if (!drawer || drawer.hidden) previousFocus = document.activeElement;
    currentNode = node;
    const seq = ++requestSeq;

    const showDrawer = () => {
      backdrop.hidden = false;
      drawer.hidden = false;
      requestAnimationFrame(() => {
        backdrop.classList.add('is-open');
        drawer.classList.add('is-open');
        drawer.querySelector('.rd-close')?.focus({ preventScroll: true });
      });
    };

    if (loadCard === fetchResearchCard && cardCache.has(node.id)) {
      const card = cardCache.get(node.id);
      drawer.innerHTML = card ? renderCardContent(card, node) : renderFallbackContent(node);
      showDrawer();
      return;
    }

    drawer.innerHTML = renderLoadingContent(node);
    showDrawer();

    Promise.resolve()
      .then(() => loadCard(node.id))
      .then(card => {
        if (seq !== requestSeq || !currentNode || currentNode.id !== node.id) return;
        drawer.innerHTML = card ? renderCardContent(card, node) : renderFallbackContent(node);
      })
      .catch(err => {
        if (seq !== requestSeq || !currentNode || currentNode.id !== node.id) return;
        drawer.innerHTML = renderErrorContent(node, err?.message);
      });
  }

  function close() {
    requestSeq++;
    if (!drawer || drawer.hidden) return;
    backdrop.classList.remove('is-open');
    drawer.classList.remove('is-open');
    const finish = () => {
      if (!drawer.classList.contains('is-open')) {
        backdrop.hidden = true;
        drawer.hidden = true;
      }
    };
    setTimeout(finish, 200);
    currentNode = null;
    onClose?.();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }

  return {
    open,
    close,
    get currentId() { return currentNode?.id || ''; }
  };
}
