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

export const MAJOR_TO_CATEGORY = Object.freeze({
  // 计算机与信息 (8)
  cs: 'cs-info',
  se: 'cs-info',
  ai: 'cs-info',
  ds: 'cs-info',
  ne: 'cs-info',
  iot: 'cs-info',
  eie: 'cs-info',
  ce: 'cs-info',
  // 电气、自动与机械 (6)
  oe: 'ee-mech',
  eea: 'ee-mech',
  auto: 'ee-mech',
  me: 'ee-mech',
  ve: 'ee-mech',
  mci: 'ee-mech',
  // 能动、材料与土木环化 (6)
  epe: 'energy-mat-civil',
  civil: 'energy-mat-civil',
  mse: 'energy-mat-civil',
  chemeng: 'energy-mat-civil',
  env: 'energy-mat-civil',
  food: 'energy-mat-civil',
  // 基础理学 (5)
  math: 'science',
  phys: 'science',
  chem: 'science',
  bio: 'science',
  stat: 'science',
  // 医学与健康 (5)
  clin: 'medicine',
  stom: 'medicine',
  nurs: 'medicine',
  pharm: 'medicine',
  tcm: 'medicine',
  // 人文与法学 (5)
  chn: 'humanities-law',
  eng: 'humanities-law',
  jour: 'humanities-law',
  hist: 'humanities-law',
  law: 'humanities-law',
  // 经济与管理 (5)
  econ: 'econ-mgmt',
  fin: 'econ-mgmt',
  iet: 'econ-mgmt',
  acct: 'econ-mgmt',
  ba: 'econ-mgmt'
});

export const CATEGORY_PROFILES = Object.freeze({
  'cs-info': {
    introHeading: '先看懂 · 科普小视频与技术博客',
    deepHeading: '再深入 · 论文与工程实践',
    videoLabel: 'B站 · 科普与原理讲解',
    videoSuffix: '原理',
    guideLabel: '知乎 · 中文技术博客',
    guideSuffix: '详解'
  },
  'ee-mech': {
    introHeading: '先看懂 · 原理动画与工程导读',
    deepHeading: '再深入 · 论文与实践资料',
    videoLabel: 'B站 · 原理动画与公开课',
    videoSuffix: '原理',
    guideLabel: '知乎 · 工程原理导读',
    guideSuffix: '原理'
  },
  'energy-mat-civil': {
    introHeading: '先看懂 · 原理动画与工程导读',
    deepHeading: '再深入 · 论文与实践资料',
    videoLabel: 'B站 · 公开课与原理解析',
    videoSuffix: '原理',
    guideLabel: '知乎 · 工程科普与导读',
    guideSuffix: '科普'
  },
  science: {
    introHeading: '先看懂 · 科普视频与中文导读',
    deepHeading: '再深入 · 论文与参考资料',
    videoLabel: 'B站 · 科普视频与可视化',
    videoSuffix: '科普',
    guideLabel: '知乎 · 中文科普与导读',
    guideSuffix: '原理'
  },
  medicine: {
    introHeading: '先看懂 · 医学科普与临床导读',
    deepHeading: '再深入 · 论文与参考资料',
    videoLabel: 'B站 · 医学科普与讲解',
    videoSuffix: '科普',
    guideLabel: '知乎 · 医学科普与导读',
    guideSuffix: '解读'
  },
  'humanities-law': {
    introHeading: '先看懂 · 名师公开课与中文导读',
    deepHeading: '再深入 · 论文与参考资料',
    videoLabel: 'B站 · 名师公开课与导读',
    videoSuffix: '公开课',
    guideLabel: '知乎 · 中文导读与讨论',
    guideSuffix: '导读'
  },
  'econ-mgmt': {
    introHeading: '先看懂 · 名师公开课与中文导读',
    deepHeading: '再深入 · 论文与参考资料',
    videoLabel: 'B站 · 名师公开课与讲解',
    videoSuffix: '公开课',
    guideLabel: '知乎 · 中文导读与分析',
    guideSuffix: '解读'
  }
});

const DEFAULT_PROFILE = Object.freeze({
  introHeading: '先看懂 · 科普视频与中文导读',
  deepHeading: '再深入 · 论文与实践资料',
  videoLabel: 'B站 · 科普与讲解视频',
  videoSuffix: '科普',
  guideLabel: '知乎 · 中文入门导读',
  guideSuffix: '解读'
});

const INTRO_MEDIA_TYPES = new Set(['video', 'guide', 'gif']);

const INTRO_MEDIA_META = {
  video: { icon: '▶', badge: '精选视频', cta: '观看 ↗', kindClass: 'video' },
  guide: { icon: '✦', badge: '中文导读', cta: '阅读 ↗', kindClass: 'guide' },
  gif: { icon: '◉', badge: '动态演示', cta: '查看 ↗', kindClass: 'gif' }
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

function parseUrlHost(href) {
  try {
    return new URL(href).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function resolveMajorId(card, node) {
  const direct = String(node?.majorId || '').trim().toLowerCase();
  if (direct && Object.hasOwn(MAJOR_TO_CATEGORY, direct)) return direct;
  const rawId = String(card?.nodeId || node?.id || '').trim().toLowerCase();
  const prefix = rawId.split('-')[0];
  if (prefix && Object.hasOwn(MAJOR_TO_CATEGORY, prefix)) return prefix;
  return '';
}

export function resolveDisciplineCategory(card, node) {
  const explicit = String(node?.categoryId || '').trim();
  if (explicit && Object.hasOwn(CATEGORY_PROFILES, explicit)) return explicit;
  const majorId = resolveMajorId(card, node);
  return majorId ? MAJOR_TO_CATEGORY[majorId] : '';
}

function getDisciplineProfile(card, node) {
  const cat = resolveDisciplineCategory(card, node);
  return (cat && CATEGORY_PROFILES[cat]) || DEFAULT_PROFILE;
}

function buildCleanCoreTopic(card, node) {
  const raw = String(card?.title || node?.title || '').trim();
  let cleaned = raw
    .replace(/（[^）]*）/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[「」『』《》【】""'']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length > 11 && /[、，,/与和及]/.test(cleaned)) {
    const parts = cleaned
      .split(/[、，,/]+|\s*(?:与|和|及)\s*/)
      .map(s => s.trim())
      .filter(Boolean);
    if (parts.length) {
      let picked = parts[0];
      if (picked.length <= 4 && parts[1] && (picked.length + parts[1].length + 1) <= 12) {
        picked = `${picked} ${parts[1]}`;
      }
      cleaned = picked;
    }
  }

  cleaned = cleaned.replace(/[、，,/]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned) return cleaned;

  const bc = card?.breadcrumb?.length ? card.breadcrumb : (node?.breadcrumb || []);
  const fallback = String(bc[bc.length - 1] || card?.englishTitle || node?.en || '').trim();
  return fallback;
}

function composeDenoisedQuery(core, suffix) {
  const c = String(core || '').trim();
  const s = String(suffix || '').trim();
  if (!c) return s;
  if (!s || c.includes(s)) return c;
  return `${c} ${s}`;
}

export function buildQuickSearchLinks(card, node) {
  const profile = getDisciplineProfile(card, node);
  const core = buildCleanCoreTopic(card, node);
  if (!core) return [];

  const videoQuery = composeDenoisedQuery(core, profile.videoSuffix);
  const guideQuery = composeDenoisedQuery(core, profile.guideSuffix);

  return [
    {
      kind: 'video',
      icon: '▶',
      label: profile.videoLabel,
      query: videoQuery,
      url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(videoQuery)}`
    },
    {
      kind: 'guide',
      icon: '✦',
      label: profile.guideLabel,
      query: guideQuery,
      url: `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(guideQuery)}`
    }
  ];
}

function inferSourceName(host) {
  if (!host) return '';
  if (host.endsWith('bilibili.com') || host === 'b23.tv') return '哔哩哔哩';
  if (host === 'github.com' || host.endsWith('.github.com')) return 'GitHub';
  if (host === 'gitlab.com') return 'GitLab';
  if (host === 'gitee.com') return 'Gitee';
  if (host === 'arxiv.org') return 'arXiv';
  if (host === 'openalex.org') return 'OpenAlex';
  if (host === 'datatracker.ietf.org' || host === 'ietf.org') return 'IETF';
  if (host === 'zenodo.org') return 'Zenodo';
  if (host.endsWith('plos.org')) return 'PLOS';
  if (host === 'aeaweb.org') return 'AEA';
  if (host === 'cnblogs.com' || host.endsWith('.cnblogs.com')) return '博客园';
  return '';
}

function dedupeMetaParts(parts, excludeText = '') {
  const seen = new Set();
  const excludeNorm = String(excludeText || '').trim().toLowerCase();
  const out = [];
  for (const raw of parts) {
    const text = String(raw || '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (key === excludeNorm || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.join(' · ');
}

function renderIntroCuratedItem(item, category) {
  const meta = INTRO_MEDIA_META[item.type] || INTRO_MEDIA_META.video;
  const href = safeExternalUrl(item.url);
  const host = href ? parseUrlHost(href) : '';
  const title = item.title || item.label || '';
  const badge = item.type === 'guide' && category === 'cs-info' && /博客|教程/.test(String(item.tag || ''))
    ? item.tag
    : meta.badge;
  const source = item.source || inferSourceName(host);
  const subParts = [source, item.meta].filter(Boolean);
  const subMeta = subParts.length
    ? dedupeMetaParts(subParts, badge)
    : dedupeMetaParts([item.tag], badge);

  if (href) {
    return `<a class="rd-media-item is-live is-curated" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">
      <span class="rd-media-icon is-curated" aria-hidden="true">${meta.icon}</span>
      <span class="rd-media-body">
        <span class="rd-media-kicker">
          <span class="rd-kind-pill is-${escHtml(meta.kindClass)}">${escHtml(badge)}</span>
          ${subMeta ? `<span class="rd-meta-text">${escHtml(subMeta)}</span>` : ''}
        </span>
        <strong>${escHtml(title)}</strong>
      </span>
      <span class="rd-media-badge is-open">${escHtml(meta.cta)}</span>
    </a>`;
  }

  return `<div class="rd-media-item is-pending" aria-disabled="true">
    <span class="rd-media-icon" aria-hidden="true">${meta.icon}</span>
    <span class="rd-media-body">
      <span class="rd-media-kicker">
        <span class="rd-kind-pill is-${escHtml(meta.kindClass)}">${escHtml(badge)}</span>
        ${subMeta ? `<span class="rd-meta-text">${escHtml(subMeta)}</span>` : ''}
      </span>
      <strong>${escHtml(title)}</strong>
    </span>
    <span class="rd-media-badge">资源收录中</span>
  </div>`;
}

function classifyDeepMedia(item, host) {
  const isRepo = item.type === 'repo'
    || host === 'github.com'
    || host.endsWith('.github.com')
    || host === 'gitlab.com'
    || host === 'gitee.com';
  if (isRepo) {
    const badge = '开源仓库';
    const subMeta = dedupeMetaParts([item.source || inferSourceName(host), item.meta, item.tag], badge);
    return { icon: '</>', kindClass: 'repo', badge, subMeta };
  }

  if (host.endsWith('wikipedia.org')) {
    const badge = '维基百科';
    const langHint = host.startsWith('zh.') ? '中文 · 需国际网络' : '英文 · 需国际网络';
    const subMeta = dedupeMetaParts([langHint, item.meta], badge);
    return { icon: 'W', kindClass: 'wiki', badge, subMeta };
  }

  if (item.type === 'paper') {
    const badge = item.tag || '代表论文';
    const subMeta = dedupeMetaParts([item.source || inferSourceName(host), item.meta], badge);
    return { icon: '📄', kindClass: 'paper', badge, subMeta };
  }

  const badge = item.tag && item.tag !== '百科词条' ? item.tag : '参考资料/标准';
  const subMeta = dedupeMetaParts([item.source || inferSourceName(host), item.meta], badge);
  return { icon: '⚡', kindClass: 'demo', badge, subMeta };
}

function renderDeepMediaItem(item) {
  const href = safeExternalUrl(item.url);
  const host = href ? parseUrlHost(href) : '';
  const title = item.title || item.label || '';
  const info = classifyDeepMedia(item, host);

  if (href) {
    return `<a class="rd-media-item is-live" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">
      <span class="rd-media-icon is-${escHtml(info.kindClass)}" aria-hidden="true">${escHtml(info.icon)}</span>
      <span class="rd-media-body">
        <span class="rd-media-kicker">
          <span class="rd-kind-pill is-${escHtml(info.kindClass)}">${escHtml(info.badge)}</span>
          ${info.subMeta ? `<span class="rd-meta-text">${escHtml(info.subMeta)}</span>` : ''}
        </span>
        <strong>${escHtml(title)}</strong>
      </span>
      <span class="rd-media-badge is-open">打开 ↗</span>
    </a>`;
  }

  return `<div class="rd-media-item is-pending" aria-disabled="true">
    <span class="rd-media-icon is-${escHtml(info.kindClass)}" aria-hidden="true">${escHtml(info.icon)}</span>
    <span class="rd-media-body">
      <span class="rd-media-kicker">
        <span class="rd-kind-pill is-${escHtml(info.kindClass)}">${escHtml(info.badge)}</span>
        ${info.subMeta ? `<span class="rd-meta-text">${escHtml(info.subMeta)}</span>` : ''}
      </span>
      <strong>${escHtml(title)}</strong>
    </span>
    <span class="rd-media-badge">资源收录中</span>
  </div>`;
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

  const category = resolveDisciplineCategory(card, node);
  const profile = getDisciplineProfile(card, node);
  const allMedia = Array.isArray(card.media) ? card.media : [];
  const introItems = allMedia.filter(item => INTRO_MEDIA_TYPES.has(item?.type));
  const liveIntroCount = introItems.filter(item => Boolean(safeExternalUrl(item?.url))).length;
  const deepItems = allMedia.filter(item => item && !INTRO_MEDIA_TYPES.has(item.type));

  const curatedIntroHtml = introItems.map(item => renderIntroCuratedItem(item, category)).join('');
  const quickLinks = buildQuickSearchLinks(card, node);
  const quickSearchHtml = quickLinks.length ? `
    <div class="rd-quick-box ${introItems.length ? 'has-curated' : ''}">
      <div class="rd-quick-head">
        <span>${introItems.length ? '拓展直达检索' : '中文入门直达检索'}</span>
        <small>预填降噪词 · 外部站内检索</small>
      </div>
      <div class="rd-quick-grid">
        ${quickLinks.map(q => `
          <a class="rd-quick-pill is-${escHtml(q.kind)}" href="${escHtml(q.url)}" target="_blank" rel="noopener noreferrer" title="${escHtml(`直达检索：${q.query}`)}">
            <span class="rd-quick-top">
              <span class="rd-quick-icon" aria-hidden="true">${q.icon}</span>
              <strong>${escHtml(q.label)}</strong>
              <span class="rd-quick-arrow" aria-hidden="true">↗</span>
            </span>
            <span class="rd-quick-query">搜「${escHtml(q.query)}」</span>
          </a>
        `).join('')}
      </div>
    </div>` : '';

  const deepMediaHtml = deepItems.map(item => renderDeepMediaItem(item)).join('');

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

      <section class="rd-section rd-layer rd-layer-intro">
        <div class="rd-layer-head">
          <h3>${escHtml(profile.introHeading)}</h3>
          ${liveIntroCount ? `<span class="rd-layer-pill is-curated">含 ${liveIntroCount} 条精选</span>` : '<span class="rd-layer-pill">直达检索</span>'}
        </div>
        ${curatedIntroHtml ? `<div class="rd-media-list rd-curated-list">${curatedIntroHtml}</div>` : ''}
        ${quickSearchHtml}
      </section>

      <section class="rd-section rd-layer rd-layer-deep">
        <div class="rd-layer-head">
          <h3>${escHtml(profile.deepHeading)}</h3>
        </div>
        <div class="rd-media-list">${deepMediaHtml || '<p class="rd-muted">暂无补充资料。</p>'}</div>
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
          const nodeId = contributeBtn.dataset.rdContribute || '';
          const majorId = resolveMajorId(null, { id: nodeId });
          const sourcePath = majorId ? `data/research-cards/${majorId}.json` : 'data/research-cards/<majorId>.json';
          hint.hidden = false;
          hint.textContent = `节点编号：${nodeId}。可在 ${sourcePath} 中按该编号补充卡片数据（含一句话类比、工作流、中文入门视频/导读与入门门槛），再运行构建脚本更新。`;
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
