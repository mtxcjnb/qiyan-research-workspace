const REBUTTAL_STEPS = [
  {
    step: '01',
    title: '冷静通读与归类',
    desc: '收到审稿意见后先放 12 小时冷静，把所有审稿人的问题按「硬伤/数据实验」「机理/创新质疑」「写作/误解澄清」「小建议」四类建立清单，合并共性问题。'
  },
  {
    step: '02',
    title: '先排优先级，死磕高杠杆实验',
    desc: 'Rebuttal 窗口通常只有 7—14 天。优先攻克 5 分（边缘拒稿）审稿人指出的最核心疑虑，用最小但最公平的补充实验直接给出定量数字。'
  },
  {
    step: '03',
    title: '写好全局回应 + 逐点 Q&A',
    desc: '用简短的 General Response 汇总全部新增实验与 PDF 修改点（蓝字标出），再对每位审稿人按 W1/W2/Q1 编号逐条作答，先给结论再给依据。'
  },
  {
    step: '04',
    title: '礼貌跟进讨论期',
    desc: '在 OpenReview 讨论期及时回复审稿人的追问，明确提示“已更新正文第 X 页 / 附录 Y”，绝不争吵或指责审稿人“没看懂”。'
  }
];

const GOLDEN_RULES = [
  {
    badge: '原则 01',
    title: '先致谢共情，不带情绪辩论',
    body: '即使审稿人误读了正文，也先反思“是我们表述不够醒目”，用 “Thank you for pointing this out — we will clarify this more prominently in Section X” 化解对立。'
  },
  {
    badge: '原则 02',
    title: '结论先行 + 证据定位',
    body: '每条回复第一句就给出直接答案，紧接着列出新实验表格数字、理论推导或修订稿的具体章节与页码（并用蓝色高亮修订处），帮审稿人 30 秒核完。'
  },
  {
    badge: '原则 03',
    title: '坦诚局限，化漏洞为边界',
    body: '无法在几天内补完的大规模实验或方法前提（如需要开源白盒权重、计算开销权衡），不要强行粉饰，诚实写进 Limitations 反而更受 AC 与审稿人信任。'
  },
  {
    badge: '原则 04',
    title: '先解决“阻断录用”的 5 分项',
    body: 'ICLR 评分体系没有 7 分，从 5（偏拒）到 6（偏录）是跨过录用线的关键跃迁。把最宝贵的算力和篇幅集中打透决定分数走向的核心质疑。'
  }
];

const COMMON_PATTERNS = [
  {
    id: 'baseline',
    tag: '实验与基线',
    concern: '“缺少与最新 SOTA 基线的对比，或对比预算不公平。”',
    wrongWay: '“我们的方法定位不同，所以不需要和那个基线比；而且那个基线代码不好跑。”',
    rightWay: '在完全相同的数据划分、训练步数/算力预算下补跑至少 1—2 个最核心基线，给出简洁对照表；若实在无法复现，明确报告官方公开结果并注明设定差异。',
    template: 'Thank you for suggesting this important baseline. We have run [Baseline X] under the exact same data split and compute budget as our method. As shown in Table R1 below, our approach outperforms [Baseline X] by +X.X% while using similar inference cost. We have added these results to Table X (highlighted in blue).'
  },
  {
    id: 'ablation',
    tag: '消融与超参',
    concern: '“缺少核心模块的消融实验，不确定增益到底来自哪一部分或是否对超参敏感。”',
    wrongWay: '“直觉上每个模块都很重要，去掉任何一个效果肯定会下降。”',
    rightWay: '逐一移除核心模块、替换关键超参（如 top-k、阈值、权重 λ），用 3—5 行精简表格证明每个组件都有独立正贡献且在较宽区间内稳健。',
    template: 'We appreciate this suggestion. We conducted new ablations isolating each component and sweeping the key hyperparameter λ ∈ {0.1, 0.5, 1.0, 2.0} (Table R2). Removing [Module A] drops performance by X.X%, while performance remains stable within ±0.3% across a wide range of λ.'
  },
  {
    id: 'novelty',
    tag: '创新性辨析',
    concern: '“方法看起来只是现有组件 A 与 B 的简单组合，技术贡献不够明显。”',
    wrongWay: '“审稿人没有理解我们的深层创新，我们和前人完全不一样。”',
    rightWay: '大方承认与前作的渊源，用 3 栏对比（问题假设 / 机制设计 / 实证行为）指出前作失效的痛点，以及本文简洁设计为何能解决该瓶颈。',
    template: 'We thank the reviewer for noting the connection to [Prior Work]. While both build on [Shared Idea], [Prior Work] suffers from [Specific Bottleneck] because of [Reason]. Our key insight is [Core Difference], which resolves this issue with a simple formulation and yields consistent gains on [Hard Regime] (Section X).'
  },
  {
    id: 'leakage',
    tag: '严谨性与数据泄漏',
    concern: '“数据划分、特征预处理或评估脚本细节不清，担心存在数据泄漏或过拟合。”',
    wrongWay: '“我们保证没有数据泄漏，请相信我们的实验结果。”',
    rightWay: '第一时间给出可核查的数据划分流程（按时间/按实体严格隔离、仅在训练集拟合归一化参数）、多次随机种子均值±标准差，并指明附录与匿名代码位置。',
    template: 'To completely rule out data leakage, we strictly follow a chronological/entity-disjoint train/val/test split where all preprocessing statistics are fitted exclusively on the training set (detailed in Appendix X). We also report mean ± std across 5 random seeds in Table R3, confirming consistent improvements.'
  },
  {
    id: 'misread',
    tag: '审稿人误解澄清',
    concern: '“审稿人误读了某个公式、假设或忽略了正文/附录中已经做过的实验。”',
    wrongWay: '“这在正文第 4 页已经写得很清楚了，请审稿人仔细阅读原文。”',
    rightWay: '先感谢审稿人指出表达不够醒目的地方，在 Rebuttal 中用 3 句话直接复述核心结论与数字，再礼貌说明已在正文中加粗/前移到显眼位置。',
    template: 'Thank you for raising this question — we realize this point was not highlighted clearly enough in the original draft. In fact, we evaluate this setting in Section X (Table Y), showing that [Direct Concise Answer]. To make this immediately clear, we have moved the key takeaway to Section Z and clarified the notation.'
  }
];

const CATEGORY_LABELS = {
  all: '全部案例',
  theory: '动机澄清与数据核查',
  experiment: '实验补充与边界逆转',
  clarity: '误差分析与细节补全',
  novelty: '创新性辨析与图表优化',
  ablation: '消融实验与推理边界'
};

export function createRebuttalGuide({ esc, icon, toast }) {
  let activeTab = 'guide';
  let activeCategory = 'all';
  let curated = null;
  let curatedLoading = false;
  let curatedError = '';
  let liveVenue = 'ICLR.cc/2025/Conference';
  let liveQuery = '';
  let liveData = null;
  let liveLoading = false;
  let liveError = '';
  let mountTarget = null;

  const safeHref = u => {
    try {
      const p = new URL(u);
      return ['https:', 'http:'].includes(p.protocol) ? esc(p.href) : '#';
    } catch {
      return '#';
    }
  };

  async function ensureCurated() {
    if (curated || curatedLoading) return;
    curatedLoading = true;
    curatedError = '';
    try {
      const r = await fetch('/api/rebuttals?mode=curated');
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '案例加载失败');
      curated = d;
    } catch (e) {
      curatedError = e.message || '加载 ICLR 案例库失败，请稍后重试。';
    } finally {
      curatedLoading = false;
      if (mountTarget && location.hash === '#rebuttal') render(mountTarget);
    }
  }

  async function runLiveFetch() {
    if (liveLoading) return;
    liveLoading = true;
    liveError = '';
    if (mountTarget) render(mountTarget);
    try {
      const qs = new URLSearchParams({
        mode: 'live',
        venue: liveVenue,
        ...(liveQuery.trim() ? { q: liveQuery.trim() } : {}),
        limit: '6'
      });
      const r = await fetch('/api/rebuttals?' + qs);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '实时获取 OpenReview 讨论失败');
      liveData = d;
    } catch (e) {
      liveError = e.message || '当前网络暂时无法直连 OpenReview 公开接口，可切换查看「ICLR 真实案例库」。';
    } finally {
      liveLoading = false;
      if (mountTarget && location.hash === '#rebuttal') render(mountTarget);
    }
  }

  function renderGuideTab() {
    return `
      <section class="rb-section panel">
        <div class="rb-section-head">
          <div>
            <span class="rb-kicker">PEER REVIEW WORKFLOW</span>
            <h2>顶会 Rebuttal 4 步实战节奏</h2>
          </div>
          <button type="button" class="outline-button" data-rb-tab="cases">去看 ICLR 真实逆袭案例 →</button>
        </div>
        <div class="rb-timeline">
          ${REBUTTAL_STEPS.map(s => `
            <article class="rb-step-card">
              <span class="rb-step-num">${s.step}</span>
              <h3>${esc(s.title)}</h3>
              <p>${esc(s.desc)}</p>
            </article>
          `).join('')}
        </div>
      </section>

      <section class="rb-section panel">
        <div class="rb-section-head">
          <div>
            <span class="rb-kicker">GOLDEN RULES</span>
            <h2>高分 Rebuttal 的 4 条黄金法则</h2>
          </div>
        </div>
        <div class="rb-rules-grid">
          ${GOLDEN_RULES.map(r => `
            <article class="rb-rule-card">
              <span class="rb-pill">${esc(r.badge)}</span>
              <h3>${esc(r.title)}</h3>
              <p>${esc(r.body)}</p>
            </article>
          `).join('')}
        </div>
      </section>

      <section class="rb-section panel">
        <div class="rb-section-head">
          <div>
            <span class="rb-kicker">RESPONSE PLAYBOOK</span>
            <h2>5 类高频审稿质疑 · 避坑对照与英文模板</h2>
            <p class="rb-sub">对照审稿人常见尖锐提问，对比“容易降分的反例”与“高分回应策略”，一键复制可改写的英文句式。</p>
          </div>
        </div>
        <div class="rb-patterns">
          ${COMMON_PATTERNS.map((p, idx) => `
            <article class="rb-pattern-card">
              <div class="rb-pattern-top">
                <span class="rb-pill">${esc(p.tag)}</span>
                <h3>${esc(p.concern)}</h3>
              </div>
              <div class="rb-compare">
                <div class="rb-dont">
                  <strong>× 容易踩坑的写法</strong>
                  <p>${esc(p.wrongWay)}</p>
                </div>
                <div class="rb-do">
                  <strong>✓ 高分拆解动作</strong>
                  <p>${esc(p.rightWay)}</p>
                </div>
              </div>
              <div class="rb-template-box">
                <div class="rb-template-head">
                  <span>可复用英文回复模板</span>
                  <button type="button" class="outline-button rb-copy-btn" data-rb-copy="${idx}">复制英文模板</button>
                </div>
                <blockquote>${esc(p.template)}</blockquote>
              </div>
            </article>
          `).join('')}
        </div>
      </section>
    `;
  }

  function renderCasesTab() {
    if (curatedLoading) {
      return `<div class="panel rb-status-box"><span class="spinner"></span> 正在加载 ICLR OpenReview 真实案例库…</div>`;
    }
    if (curatedError) {
      return `<div class="panel rb-status-box"><p>${esc(curatedError)}</p><button type="button" class="outline-button" data-rb-retry-curated>重新加载</button></div>`;
    }
    const cases = curated?.cases || [];
    const filtered = activeCategory === 'all' ? cases : cases.filter(c => c.category === activeCategory);
    return `
      <section class="rb-section panel">
        <div class="rb-section-head">
          <div>
            <span class="rb-kicker">ICLR OPENREVIEW ARCHIVE</span>
            <h2>ICLR 公开顶会 Rebuttal 真实案例拆解（${cases.length} 例）</h2>
            <p class="rb-sub">每条案例均附 OpenReview 公开原帖链接，可直接前往核对完整审稿意见、作者逐条回复与最终评分变化。</p>
          </div>
          <button type="button" class="outline-button" data-rb-tab="live">实时检索 OpenReview ↗</button>
        </div>
        <div class="rb-filter-row" role="group" aria-label="按质疑类型筛选">
          ${Object.entries(CATEGORY_LABELS).map(([k, label]) => `
            <button type="button" class="rb-filter-chip ${activeCategory === k ? 'active' : ''}" data-rb-cat="${k}">${esc(label)}</button>
          `).join('')}
        </div>
        <div class="rb-cases-list">
          ${filtered.map((c, idx) => `
            <article class="rb-case-card">
              <div class="rb-case-meta">
                <span class="rb-venue-badge">${esc(c.venue)} · ${esc(c.decision)}</span>
                <span class="rb-score-badge">评分变化 ${esc(c.scoreBefore)} → ${esc(c.scoreAfter)}</span>
                <span class="rb-cat-tag">${esc(c.categoryLabel)}</span>
                <span class="rb-domain-tag">${esc(c.domain)}</span>
              </div>
              <h3 class="rb-case-title">${esc(c.title)}</h3>
              <div class="rb-case-grid">
                <div class="rb-case-col rb-col-review">
                  <h4>审稿人核心质疑（${esc(c.reviewerId)}）</h4>
                  <ul>${(c.reviewerConcerns || []).map(item => `<li>${esc(item)}</li>`).join('')}</ul>
                </div>
                <div class="rb-case-col rb-col-rebuttal">
                  <h4>作者 Rebuttal 关键打法</h4>
                  <ul>${(c.authorStrategy || []).map(item => `<li>${esc(item)}</li>`).join('')}</ul>
                </div>
              </div>
              <div class="rb-outcome">
                <strong>审稿人最终反馈：</strong>${esc(c.reviewerOutcome)}
              </div>
              <details class="rb-takeaways">
                <summary>展开可迁移经验（${(c.keyTakeaways || []).length} 条）与高分英文示范句式</summary>
                <ol>${(c.keyTakeaways || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol>
                ${c.reusablePhrase ? `
                  <div class="rb-template-box">
                    <div class="rb-template-head">
                      <span>从本案例提炼的回应句式</span>
                      <button type="button" class="outline-button rb-copy-btn" data-rb-case-copy="${esc(c.id)}">复制句式</button>
                    </div>
                    <blockquote>${esc(c.reusablePhrase)}</blockquote>
                  </div>
                ` : ''}
              </details>
              <div class="rb-case-foot">
                <a class="primary-button" href="${safeHref(c.openreviewUrl)}" target="_blank" rel="noopener noreferrer">查看 OpenReview 完整讨论原帖 ↗</a>
                <span class="rb-forum-id">Forum ID: ${esc(c.forumId)}</span>
              </div>
            </article>
          `).join('')}
        </div>
      </section>
    `;
  }

  function renderLiveTab() {
    const items = liveData?.items || [];
    return `
      <section class="rb-section panel">
        <div class="rb-section-head">
          <div>
            <span class="rb-kicker">LIVE OPENREVIEW CRAWLER</span>
            <h2>实时爬取 ICLR OpenReview 公开审稿与 Rebuttal 记录</h2>
            <p class="rb-sub">直接调用 OpenReview API v2 拉取指定届别与主题的公开论文、Official Review 弱点及 Author Rebuttal 回复（结果缓存 24 小时）。</p>
          </div>
        </div>
        <form id="rb-live-form" class="rb-live-form">
          <label>会议届别
            <select id="rb-venue-select">
              <option value="ICLR.cc/2025/Conference" ${liveVenue === 'ICLR.cc/2025/Conference' ? 'selected' : ''}>ICLR 2025</option>
              <option value="ICLR.cc/2024/Conference" ${liveVenue === 'ICLR.cc/2024/Conference' ? 'selected' : ''}>ICLR 2024</option>
              <option value="ICLR.cc/2026/Conference" ${liveVenue === 'ICLR.cc/2026/Conference' ? 'selected' : ''}>ICLR 2026</option>
            </select>
          </label>
          <label class="rb-query-field">主题关键词（选填，英文效果更佳）
            <input id="rb-query-input" maxlength="120" value="${esc(liveQuery)}" placeholder="例如：transformer, graph, diffusion, reasoning, rag…">
          </label>
          <button type="submit" class="primary-button" ${liveLoading ? 'disabled' : ''}>${liveLoading ? '正在拉取 OpenReview…' : '拉取公开 Rebuttal 记录 ↗'}</button>
        </form>
        ${liveError ? `
          <div class="rb-notice-warn">
            <p>ⓘ ${esc(liveError)}</p>
            <button type="button" class="outline-button" data-rb-tab="cases">切回内置 ICLR 真实案例库</button>
          </div>
        ` : ''}
        ${liveLoading ? `<div class="rb-status-box"><span class="spinner"></span> 正在从 OpenReview 公开接口拉取论文与审稿讨论串…</div>` : ''}
        ${!liveLoading && items.length ? `
          <div class="rb-cases-list">
            ${items.map(item => `
              <article class="rb-case-card">
                <div class="rb-case-meta">
                  <span class="rb-venue-badge">${esc(item.decision || item.venue)}</span>
                  ${item.avgRating != null ? `<span class="rb-score-badge">审稿均分 ${esc(item.avgRating)}（${esc(item.ratings.join(' / '))}）</span>` : ''}
                  ${item.scoreRaised ? `<span class="rb-cat-tag">含审稿人明确提分</span>` : ''}
                </div>
                <h3 class="rb-case-title">${esc(item.title)}</h3>
                ${item.reviews?.length ? `
                  <div class="rb-live-threads">
                    <h4>Official Review 关键意见（${item.reviews.length} 条）</h4>
                    ${item.reviews.slice(0, 2).map(rv => `
                      <div class="rb-thread-item">
                        <strong>${esc(rv.reviewer)}${rv.ratingLabel ? ` · ${esc(rv.ratingLabel)}` : ''}</strong>
                        <p>${esc(rv.weaknesses || rv.questions || '见 OpenReview 原帖')}</p>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
                ${item.rebuttals?.length ? `
                  <div class="rb-live-threads rb-live-rebuttal">
                    <h4>Author Rebuttal 回复摘录（${item.rebuttals.length} 条）</h4>
                    ${item.rebuttals.slice(0, 2).map(rb => `<p class="rb-thread-item">${esc(rb.text)}</p>`).join('')}
                  </div>
                ` : '<p class="rb-sub">该帖子未匹配到公开 Rebuttal 正文，可点击下方链接直接查看完整讨论。</p>'}
                <div class="rb-case-foot">
                  <a class="primary-button" href="${safeHref(item.openreviewUrl)}" target="_blank" rel="noopener noreferrer">打开 OpenReview 原帖 ↗</a>
                  <span class="rb-forum-id">Forum ID: ${esc(item.forumId)}</span>
                </div>
              </article>
            `).join('')}
          </div>
        ` : !liveLoading && !liveError ? `<p class="rb-sub rb-live-hint">点击上方「拉取公开 Rebuttal 记录」，将实时访问 OpenReview API v2 获取真实 ICLR 审稿意见与作者回复；如在校园网/离线环境下使用，建议直接浏览「ICLR 真实案例库」。</p>` : ''}
      </section>
    `;
  }

  function render(target) {
    mountTarget = target;
    if (!curated && !curatedLoading) ensureCurated();
    target.innerHTML = `
      <div class="rb-wrap">
        <div class="secondary-header rb-hero">
          <div class="eyebrow">PEER REVIEW &amp; REBUTTAL STUDIO</div>
          <h1>学会优雅而有力地回应审稿人。</h1>
          <p>掌握顶会 Rebuttal 的核心回应框架、高频质疑模板，并从 ICLR OpenReview 公开的真实逆袭讨论中拆解高分打法。</p>
        </div>
        <div class="rb-tabs" role="tablist" aria-label="Rebuttal 模块切换">
          <button type="button" role="tab" aria-selected="${activeTab === 'guide'}" class="rb-tab ${activeTab === 'guide' ? 'active' : ''}" data-rb-tab="guide">方法指南与回应模板</button>
          <button type="button" role="tab" aria-selected="${activeTab === 'cases'}" class="rb-tab ${activeTab === 'cases' ? 'active' : ''}" data-rb-tab="cases">ICLR 真实案例库${curated?.cases?.length ? `（${curated.cases.length}）` : ''}</button>
          <button type="button" role="tab" aria-selected="${activeTab === 'live'}" class="rb-tab ${activeTab === 'live' ? 'active' : ''}" data-rb-tab="live">实时检索 OpenReview</button>
        </div>
        ${activeTab === 'guide' ? renderGuideTab() : activeTab === 'cases' ? renderCasesTab() : renderLiveTab()}
      </div>
    `;
  }

  document.addEventListener('click', event => {
    const tabBtn = event.target.closest('[data-rb-tab]');
    if (tabBtn && mountTarget) {
      activeTab = tabBtn.dataset.rbTab;
      render(mountTarget);
      return;
    }
    const catBtn = event.target.closest('[data-rb-cat]');
    if (catBtn && mountTarget) {
      activeCategory = catBtn.dataset.rbCat;
      render(mountTarget);
      return;
    }
    if (event.target.closest('[data-rb-retry-curated]')) {
      curated = null;
      ensureCurated();
      return;
    }
    const copyPattern = event.target.closest('[data-rb-copy]');
    if (copyPattern) {
      const p = COMMON_PATTERNS[Number(copyPattern.dataset.rbCopy)];
      if (p?.template) {
        navigator.clipboard?.writeText(p.template).then(() => toast('已复制英文回应模板。')).catch(() => toast('请手动选中上方模板复制。'));
      }
      return;
    }
    const copyCase = event.target.closest('[data-rb-case-copy]');
    if (copyCase) {
      const c = (curated?.cases || []).find(x => x.id === copyCase.dataset.rbCaseCopy);
      if (c?.reusablePhrase) {
        navigator.clipboard?.writeText(c.reusablePhrase).then(() => toast('已复制案例示范句式。')).catch(() => toast('请手动选中上方句式复制。'));
      }
    }
  });

  document.addEventListener('submit', event => {
    if (event.target.id === 'rb-live-form') {
      event.preventDefault();
      liveVenue = document.getElementById('rb-venue-select')?.value || 'ICLR.cc/2025/Conference';
      liveQuery = document.getElementById('rb-query-input')?.value || '';
      runLiveFetch();
    }
  });

  return { render };
}
