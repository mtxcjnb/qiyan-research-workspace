const input = document.querySelector('#atlas-interest');
const suggestions = document.querySelector('#atlas-suggestions');
const aliases = {
  'cs.AI': 'ai 人工智能 知识表示 自动推理 智能规划 单智能体 agent 寻路 路线规划 走迷宫',
  'cs.CL': 'ai nlp llm 自然语言 大模型 大语言模型 聊天机器人 机器翻译 生成式AI 语言模型 对话模型 幻觉',
  'cs.CV': 'ai cv 视觉模型 目标检测 场景理解 识图 识别照片 图像识别 人脸识别',
  'cs.LG': 'ai ml 机器学习 机学 深度学习 强化学习 泛化 自监督 表征学习',
  'cs.MA': 'ai agents 多智能体协作 智能体 多智能体 协作',
  'cs.RO': 'ai robot 具身智能 机械臂 机器人',
  'cs.IR': 'rag 检索增强生成 搜东西 搜索引擎 向量检索',
  'cs.OS': 'os 操作系统',
  'cs.AR': 'cpu 芯片 计组',
  'cs.DS': '算法 数据结构',
  'cs.NI': '互联网 路由器 网络',
  'cs.DB': '数据库 查数据',
  'cs.GR': '渲染 光追 光线追踪',
  'cs.MM': '多模态 图文检索 视听对齐',
  'cs.HC': '交互设计 界面 体验',
  'cs.SD': '音色 声音识别',
  'econ.EM': '因果推断 双重差分 政策效果',
  'econ.GN': '供求 物价 菜价',
  'eess.SP': '耳机 降噪 滤波',
  'eess.AS': '语音识别 人声分离 转文字',
  'eess.IV': '修复照片 修电影 图片降噪',
  'math.GR': '对称性 雪花',
  'math.GN': '甜甜圈 莫比乌斯',
  'math.NT': '素数 质数',
  'math.PR': '概率 随机 硬币',
  'math.NA': '四舍五入 误差',
  'math.DS': '蝴蝶效应',
  'astro-ph.EP': '行星 系外行星 找星球',
  'astro-ph.SR': '星星 恒星 太阳耀斑',
  'astro-ph.GA': '星系 银河系',
  'astro-ph.CO': '宇宙膨胀 宇宙起源',
  'physics.space-ph': '极光 太阳风',
  'physics.ao-ph': '天气 海风 海浪 气象',
  'physics.geo-ph': '地震 地球内部',
  'physics.optics': '光线 成像 衍射',
  'gr-qc': '黑洞 引力波 时空',
  'quant-ph': '量子纠缠 双缝',
  'cond-mat.soft': '泡沫 果冻 淀粉',
  'q-bio.NC': '大脑 记忆 神经元',
  'q-bio.BM': '蛋白质 折叠',
  'q-bio.PE': '进化 演化',
  'q-fin.TR': '订单簿 挂单',
  'q-fin.RM': '金融风险',
  'stat.AP': '抽样调查 民调',
  'stat.CO': '蒙特卡洛 撒豆子',
  'stat.ML': '统计学习 泛化 机器学习'
};

const normalize = text => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
const atlasLeaves = [...document.querySelectorAll('#atlas-panel .atlas-leaf')];

const topics = atlasLeaves.map(leaf => {
  const name = leaf.querySelector('summary strong')?.textContent || '';
  const group = leaf.closest('.atlas-branch')?.querySelector('summary strong')?.textContent || '';
  const desc = leaf.querySelector('p')?.textContent || '';
  const terms = [name, leaf.dataset.code, leaf.dataset.en, ...(aliases[leaf.dataset.code] || '').split(' ')]
    .filter(Boolean)
    .map(normalize);

  // Attach one-click literature search action to every direction leaf.
  if (!leaf.querySelector('button[data-atlas-query]')) {
    const actions = document.createElement('div');
    actions.className = 'atlas-leaf-actions';
    const searchBtn = document.createElement('button');
    searchBtn.type = 'button';
    searchBtn.className = 'primary-button atlas-search-btn';
    searchBtn.dataset.atlasQuery = leaf.dataset.en || name;
    searchBtn.textContent = '直接检索此方向 ↗';
    actions.append(searchBtn);
    if (leaf.dataset.code) {
      const codeBadge = document.createElement('span');
      codeBadge.className = 'atlas-code-badge';
      codeBadge.textContent = leaf.dataset.code;
      actions.append(codeBadge);
    }
    leaf.append(actions);
  }

  return { leaf, name, group, terms, text: normalize([group, ...terms, desc].join(' ')) };
});

function scoreTopic(topic, q) {
  if (topic.terms.includes(q)) return 5;
  if (topic.terms.some(term => term.includes(q))) return 4;
  if (q.split(' ').every(word => topic.text.includes(word))) return 3;
  const compact = q.replace(/\s/g, '');
  if (topic.terms.some(term => term.length >= 2 && compact.includes(term))) return 2;
  if (/^[\p{Script=Han}]{2,12}$/u.test(compact) && new RegExp([...compact].join('.{0,2}')).test(topic.name)) return 1;
  return 0;
}

if (input && suggestions) {
  input.addEventListener('input', () => {
    suggestions.replaceChildren();
    const query = normalize(input.value).replace(/^我(?:想了解|想看看|对)|(?:比较|很)?感兴趣$/gu, '').trim();
    if (!query) return;
    const matches = topics
      .map(topic => ({ topic, score: scoreTopic(topic, query) }))
      .filter(hit => hit.score)
      .sort((a, b) => b.score - a.score);
    if (!matches.length) {
      suggestions.textContent = '没有匹配的方向，试试更短的关键词。';
      return;
    }
    for (const { topic } of matches.slice(0, 8)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'outline-button';
      button.textContent = topic.group + ' · ' + topic.name;
      button.addEventListener('click', () => {
        const branch = topic.leaf.closest('.atlas-branch');
        if (branch) branch.open = true;
        const archive = topic.leaf.closest('.atlas-subject');
        if (archive) archive.open = true;
        topic.leaf.open = true;
        topic.leaf.querySelector('summary')?.focus();
        topic.leaf.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      suggestions.append(button);
    }
  });
}

// The map and the discipline panels share the same native disclosure state.
const atlasGrid = document.querySelector('#atlas-panel .atlas-grid');
if (atlasGrid) {
  atlasGrid.addEventListener('click', event => {
    const choice = event.target.closest('button[data-atlas-query]');
    if (!choice) return;
    const queryText = choice.dataset.atlasQuery;
    document.querySelector('#direct-mode')?.click();
    const query = document.querySelector('#query-input');
    if (!query) return;
    query.value = queryText;
    query.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#search-form')?.requestSubmit();
    requestAnimationFrame(() => document.querySelector('#results-region')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  });

  const atlasBranches = [...atlasGrid.querySelectorAll(':scope > .atlas-branch')];
  const positions = [[18, 18], [50, 10], [82, 18], [15, 48], [85, 48], [18, 78], [50, 88], [82, 78]];
  if (atlasBranches.length === positions.length) {
    const atlasMap = document.createElement('div');
    atlasMap.className = 'discipline-map';
    const svgNS = 'http://www.w3.org/2000/svg';
    const drawing = document.createElementNS(svgNS, 'svg');
    drawing.setAttribute('viewBox', '0 0 100 100');
    drawing.setAttribute('preserveAspectRatio', 'none');
    drawing.setAttribute('aria-hidden', 'true');
    for (const [x, y] of positions) {
      const line = document.createElementNS(svgNS, 'line');
      for (const [key, value] of Object.entries({ x1: 50, y1: 48, x2: x, y2: y })) line.setAttribute(key, value);
      drawing.append(line);
    }
    atlasMap.append(drawing);
    const hub = document.createElement('div');
    hub.className = 'discipline-hub';
    hub.innerHTML = '<strong>学科全景</strong><small></small>';
    hub.querySelector('small').textContent = atlasGrid.querySelectorAll('.atlas-leaf').length + ' 个方向';
    atlasMap.append(hub);
    atlasBranches.forEach((branch, index) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'discipline-node';
      node.style.setProperty('--x', positions[index][0] + '%');
      node.style.setProperty('--y', positions[index][1] + '%');
      branch.id = 'discipline-panel-' + index;
      node.setAttribute('aria-controls', branch.id);
      const summary = branch.querySelector(':scope > summary');
      node.append(...[...summary.children].map(label => label.cloneNode(true)));
      node.setAttribute('aria-expanded', String(branch.open));
      node.addEventListener('click', () => {
        branch.open = !branch.open;
        if (branch.open) summary.focus();
      });
      branch.addEventListener('toggle', () => {
        node.setAttribute('aria-expanded', String(branch.open));
        if (!branch.open && document.activeElement === summary) node.focus();
      });
      atlasMap.append(node);
    });
    atlasGrid.before(atlasMap);
  }
}
