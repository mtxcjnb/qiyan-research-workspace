const STORAGE_KEY = 'qiyan-course-progress-v2';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

/* ======================== 数据定义 ======================== */

const stage1Scenarios = [
  {
    id: 's1',
    label: '场景 A · 跑通教程代码',
    text: '照着 GitHub 教程配好环境，把一份公开代码跑通并截图提交了课程大作业。',
    answer: 'homework',
    rightNote: '判断准确！跑通已有教程能帮你熟悉工具，但没有提出待检验的问题，也没有做对比来产生新证据。',
    wrongNote: '这更像课程作业。科研不仅要让代码跑起来，更要提出一个待检验的问题，并通过公平对比拿出证据。'
  },
  {
    id: 's2',
    label: '场景 B · 50 道题对比提示词',
    text: '想知道“让模型一步步思考”有没有用，在 50 道数学题上对比了两种提示词的准确率，并统计了常见错因。',
    answer: 'research',
    rightNote: '判断准确！别看规模不大，它完整具备「可检验问题 + 公平对比 + 可复查证据」，已经是很棒的入门科研了。',
    wrongNote: '其实这已经算科研了！它有明确问题、控制变量的公平对比和可复查的错因统计，科研不等于一定要发顶会。'
  },
  {
    id: 's3',
    label: '场景 C · 汇总科普文章',
    text: '搜集了 10 篇科普公众号文章，把里面的观点重新排版，拼成了一份 3000 字的课程综述。',
    answer: 'homework',
    rightNote: '判断准确！整理二手科普有助于了解背景，但缺少一手学术原文核查与可验证的对比判断。',
    wrongNote: '这更像资料整理。科研综述需要追溯一手学术论文、核对实验条件并比较不同方法的证据边界。'
  },
  {
    id: 's4',
    label: '场景 D · 让 AI “补全”实验数据',
    text: '实验只跑了一半，于是让大模型根据论文常见趋势“推算”出剩下的对比表数字，直接放进了汇报里。',
    answer: 'homework',
    rightNote: '抓得太准了！这不仅不是科研，还触碰了学术不端红线。AI 可以帮你写代码、读论文，但绝不能捏造实验证据。',
    wrongNote: '千万注意！让 AI 编造或补全未实际运行得到的实验数据属于学术造假。真科研的每条数字都必须可复查。'
  }
];

const workshopTopics = [
  {
    id: 'fakenews',
    field: '计算机 / NLP',
    title: 'AI 写假新闻怎么识别',
    raw: 'AI 写假新闻怎么识别？',
    query: 'LLM generated fake news detection',
    objects: ['中文社交媒体短新闻', '英文科普与健康资讯', '图文混排新闻帖'],
    comparisons: ['人工特征 + 传统分类器', '通用大模型零样本判别', '微调后的轻量判别模型'],
    metrics: ['假新闻识别 F1 分数', '跨主题泛化准确率', '误判真实新闻的假阳率']
  },
  {
    id: 'nightphoto',
    field: '计算机视觉',
    title: '手机夜景拍照怎么更清晰',
    raw: '手机夜景拍照怎么更清晰？',
    query: 'low-light image enhancement mobile photography',
    objects: ['手机端单帧极暗夜景照片', '手持多帧夜景 RAW 图像', '逆光人像低照度画面'],
    comparisons: ['传统直方图均衡增强', '经典轻量化暗光增强网络', '多帧对齐降噪融合方法'],
    metrics: ['PSNR / SSIM 图像保真度', '手机端单张推理耗时（ms）', '主观清晰度与噪点评分']
  },
  {
    id: 'shortvideo',
    field: '计算传播 / 推荐',
    title: '短视频推荐为什么越刷越窄',
    raw: '短视频推荐为什么越刷越窄？',
    query: 'filter bubble short video recommendation diversity',
    objects: ['新注册用户的冷启动信息流', '连续刷 100 条后的兴趣分布', '跨学科知识类短视频推荐'],
    comparisons: ['纯点击率排序推荐', '加入多样性重排的推荐策略', '基于探索-利用平衡的推荐'],
    metrics: ['推荐内容类别覆盖度与熵值', '用户完播率与长期留存', '跨类别内容点击比例']
  },
  {
    id: 'aitutor',
    field: '教育科学 / 心理',
    title: 'AI 助教真的能帮学生学会吗',
    raw: '用 AI 助教做题，学生真的学进去了吗？',
    query: 'AI tutor student learning transfer randomized experiment',
    objects: ['大学高数习题课练习', '编程入门课的代码调试任务', '高中物理概念迁移测验'],
    comparisons: ['无 AI 自主练习对照组', '直接给出答案的通用 AI 聊天', '分步苏格拉底式启发 AI 助教'],
    metrics: ['撤去 AI 后的独立新题正确率', '一周后的知识保持率', '学生自我效能感与求助行为']
  },
  {
    id: 'heatisland',
    field: '环境 / 城市科学',
    title: '城市绿化怎样最有效降温',
    raw: '夏天城市里种什么、怎么种最凉快？',
    query: 'urban heat island green space cooling effect microclimate',
    objects: ['高密度老城区商业街道', '大学校园广场与步行道', '城市口袋公园与周边社区'],
    comparisons: ['无遮阴硬化路面对照点', '单一草坪绿化区域', '乔木遮阴 + 透水铺装组合'],
    metrics: ['午后 14:00 地表与 1.5m 气温降幅', '热舒适度指数（UTCI）改善值', '单位绿化面积降温效率']
  }
];

const paperBlocks = [
  {
    id: 'abstract',
    title: '1. 标题与摘要',
    subtitle: 'Title & Abstract',
    pass: '第 1 遍 · 30 秒',
    focus: '只抓 3 件事：这篇论文要解决什么痛点？提出了什么核心思路？最终在什么条件下效果提升了多少？',
    aiHelp: '在启研「阅读空间」里，可以让 AI 逐段中英翻译摘要，快速判断它和你的研究问题相不相关。',
    pitfall: '不要一上来就逐词查词典精翻，先判断“值不值得继续花 20 分钟精读”。'
  },
  {
    id: 'figures',
    title: '2. 图表与结论',
    subtitle: 'Figures, Tables & Conclusion',
    pass: '第 1 遍 · 3 分钟',
    focus: '看架构图（通常 Fig.1/2）理解数据怎么流转；看主实验表（Table 1）确认提升幅度和对比对手。',
    aiHelp: '阅读空间会自动裁出 PDF 图表，还能用 OCR + 模型把图里的英文标签翻译成中文叠加查看。',
    pitfall: '别只盯着标粗的最高分！顺眼看清对比基线是不是太弱、横纵坐标单位有没有做手脚。'
  },
  {
    id: 'method',
    title: '3. 方法设计',
    subtitle: 'Method / Approach',
    pass: '第 2 遍 · 精读',
    focus: '弄清楚「输入是什么 → 作者到底改了哪一步 → 输出是什么」，用自己的话画出 3 步流程图。',
    aiHelp: '遇到看不懂的英文段落或术语，直接在阅读空间划词点「问 AI」，系统会带着原句上下文给你通俗解释。',
    pitfall: '遇到满屏希腊字母公式别慌，阅读空间会保留原页公式图片；先读文字弄懂模块动机，再回头看公式。'
  },
  {
    id: 'experiments',
    title: '4. 实验与局限',
    subtitle: 'Experiments & Limitations',
    pass: '第 2 遍 · 核查',
    focus: '逐项核对数据集、基线方法、消融实验（去掉某模块会怎样）以及文末作者承认的不足之处。',
    aiHelp: '切到「实验分析」，系统会按 8 个维度自动梳理实验步骤与证据，点「查看原文 →」可秒跳回对应段落。',
    pitfall: '很多人跳过 Limitations（局限性），其实那里往往直接藏着最适合本科生切入的新课题！'
  }
];

const abstractQuizData = {
  steps: [
    { role: 'problem', label: '研究痛点', hint: '找指出“现有方法哪里不行 / 存在什么难题”的句子。' },
    { role: 'method', label: '核心方法', hint: '找介绍“本文提出了什么新做法或框架”的句子。' },
    { role: 'result', label: '实验结论', hint: '找给出“在什么数据集上取得了什么具体结果”的句子。' }
  ],
  sentences: [
    {
      id: 'a1',
      role: 'problem',
      en: 'While LLM-generated news appears increasingly fluent, existing surface-frequency detectors suffer severe accuracy drops when evaluated on paraphrased articles from unseen topics.',
      text: '大语言模型生成的新闻文本越来越逼真，但现有基于表面词频的检测器在面对改写后的新主题时准确率会大幅下降。',
      explain: '点明了当前痛点：传统词频检测器在跨主题、改写场景下容易失效。'
    },
    {
      id: 'a2',
      role: 'method',
      en: 'To address this gap, we propose FactStyle, a lightweight dual-branch framework combining factual consistency verification with syntactic style contrast.',
      text: '为此，本文提出一种结合事实一致性核查与句法风格对比的轻量双分支检测框架 FactStyle。',
      explain: '清楚说明了本文核心方法：双分支框架 FactStyle。'
    },
    {
      id: 'a3',
      role: 'result',
      en: 'Across three public cross-domain fake-news benchmarks, FactStyle improves average F1 by 8.4% while running 6× faster than zero-shot LLM classifiers.',
      text: '在 3 个公开跨领域假新闻数据集上的实验表明，FactStyle 将平均 F1 分数提升了 8.4%，同时推理速度比大模型判别快 6 倍。',
      explain: '给出了可核查的实验结论：数据集数量、F1 提升幅度和速度对比。'
    }
  ]
};

const bugItems = [
  {
    id: 'b1',
    isBug: false,
    text: '① 数据收集：从公开渠道整理了 2,000 条中文短信并完成人工标注。',
    note: '这是正常的数据准备步骤（后续只需说明标注标准和正负样本比例即可）。'
  },
  {
    id: 'b2',
    isBug: true,
    bugName: '数据泄漏 (Data Leakage)',
    text: '② 划分方式：为了提升效果，把 200 条测试集短信提前放进训练集一起做特征标准化和参数微调。',
    note: '抓到了！测试集混入训练过程就是典型的「数据泄漏」，相当于考前偷看原题答案，99% 的分数完全虚高。'
  },
  {
    id: 'b3',
    isBug: true,
    bugName: '缺少公平基线 (No Baseline)',
    text: '③ 对比实验：直接汇报本模型 99% 的准确率，没有与任何简单规则或经典模型做同条件对比。',
    note: '抓到了！如果 2,000 条短信里 98% 本来就是正常短信，一个“全部猜正常”的傻瓜规则也能拿到 98% 准确率！必须给出基线和 F1 等指标。'
  },
  {
    id: 'b4',
    isBug: false,
    text: '④ 实验记录：固定了随机种子，并保存了完整的预处理与评测脚本。',
    note: '这是非常好的科研习惯，有利于别人复现你的实验结果。'
  }
];

const defaultTemplate = {
  t1: '我一开始以为，特征越多或模型越复杂，预测效果一定更好。',
  t2: '但精读这篇论文并核对实验分析卡后发现，在样本较少时简单基线反而更稳（见第 4 节表 2）。',
  t3: '所以下一步我想验证：如果换到跨领域公开数据集且固定相同划分，这个结论是否还成立？'
};

const starterChecklist = [
  { id: 'c1', text: '在「文献探索」带入刚定好的研究问题，或点「载入示例」看懂多源检索与推荐阅读路线' },
  { id: 'c2', text: '去「阅读空间」打开英文双语示例（或导入 1 篇 PDF），体验原页对照、划词高亮/批注与问 AI' },
  { id: 'c3', text: '在「实验分析」展开论文实验卡，点开「核对依据 → 查看原文」检查数据集、基线与结论边界' },
  { id: 'c4', text: '打开「成长档案」，用上面的 3 句模板记下你的第 1 条科研反思' }
];

const glossaryCategories = [
  { id: 'all', label: '全部 (12)' },
  { id: 'experiment', label: '实验与指标' },
  { id: 'paper', label: '论文与发表' },
  { id: 'ai', label: 'AI 与规范' }
];

const glossaryTerms = [
  {
    term: 'Baseline',
    zh: '基线方法',
    cat: 'experiment',
    plain: '用来当“参照物”的基础方案，证明你的新方法确实比老办法更好。',
    analogy: '就像测新跑鞋快不快，得先穿着普通运动鞋跑一趟当参照。'
  },
  {
    term: 'Ablation Study',
    zh: '消融实验',
    cat: 'experiment',
    plain: '把模型里的某个模块逐个拆掉重跑，看看少了它效果会掉多少。',
    analogy: '就像做菜时不放盐或不放蒜各炒一盘，验证到底是谁让菜变香的。'
  },
  {
    term: 'SOTA',
    zh: '当前最优 (State of the Art)',
    cat: 'experiment',
    plain: '目前在某个公开测试榜上成绩最好的方法，但不代表它在所有场景都最好。',
    analogy: '就像某项田径赛事的“当前世界纪录保持者”。'
  },
  {
    term: 'Overfitting',
    zh: '过拟合',
    cat: 'experiment',
    plain: '模型把训练集里的细节和噪声死记硬背下来，一遇到新数据就考砸。',
    analogy: '就像只背会了模拟卷答案，一换新题就不会做。'
  },
  {
    term: 'Data Leakage',
    zh: '数据泄漏',
    cat: 'experiment',
    plain: '本该保密的测试集信息意外混进了训练或特征处理步骤，导致成绩虚高。',
    analogy: '就像考前不小心把正式考卷混进了平时练习册里。'
  },
  {
    term: 'p-value / 显著性',
    zh: '统计显著性',
    cat: 'experiment',
    plain: '衡量“两组分数差异只是碰巧运气好”的概率有多小，通常要配合样本量和效应量一起看。',
    analogy: '就像抛硬币连出 3 次正面可能是巧合，但连出 20 次正面就大概率硬币有问题。'
  },
  {
    term: 'Dataset',
    zh: '数据集',
    cat: 'paper',
    plain: '按统一格式收集整理、用于训练和测试方法的数据集合，通常分训练/验证/测试集。',
    analogy: '就像一套分好“平时练习、模拟考、正式考”的标准化题库。'
  },
  {
    term: 'DOI',
    zh: '数字对象唯一标识',
    cat: 'paper',
    plain: '每篇正式学术论文的“永久身份证号”，哪怕网站换域名也能通过它找到原文。',
    analogy: '就像每本书背后独一无二的 ISBN 书号。'
  },
  {
    term: 'Peer Review',
    zh: '同行评审',
    cat: 'paper',
    plain: '论文正式发表前，由同领域其他研究者匿名挑刺、核查方法与证据是否站得住脚。',
    analogy: '就像菜品上菜单前，先请几位资深大厨盲测打分提意见。'
  },
  {
    term: 'Preprint (arXiv)',
    zh: '预印本',
    cat: 'paper',
    plain: '研究者在正式同行评审通过前先公开分享的论文手稿，更新快但更需要读者自己核查严谨性。',
    analogy: '就像导演放出的“抢先试映版”，能早看但还没经过正式影评审查。'
  },
  {
    term: 'Hallucination',
    zh: '大模型幻觉',
    cat: 'ai',
    plain: '大模型一本正经地编造不存在的论文、DOI、公式或实验数字的现象。',
    analogy: '就像一个极其自信但没看书的同学，把猜出来的答案讲得头头是道。'
  },
  {
    term: 'Reproducibility',
    zh: '可复现性',
    cat: 'ai',
    plain: '别人按照论文写的步骤、代码、数据和随机种子重跑一遍，能否得到一致的结论。',
    analogy: '就像一份写清克数和火候的菜谱，换个人照做也能炒出同样的味道。'
  }
];

/* ======================== 状态管理 ======================== */

function defaultState() {
  return {
    s1: {},
    s2: {
      topicId: 'fakenews',
      object: 0,
      comparison: null,
      metric: null,
      custom: { raw: '', object: '', comparison: '', metric: '', query: '' }
    },
    s3: { activeBlock: 'abstract', visitedBlocks: ['abstract'], matchedRoles: [], bilingual: false },
    s4: { weatherPick: null, weatherView: 'one', viewed30: false, sliderTemp: 15, bugClicks: [] },
    s5: { checks: [], template: { ...defaultTemplate } }
  };
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY)) || JSON.parse(localStorage.getItem('qiyan-course-progress-v1'));
    if (!raw || typeof raw !== 'object') return defaultState();
    const base = defaultState();
    return {
      s1: raw.s1 && typeof raw.s1 === 'object' ? raw.s1 : base.s1,
      s2: {
        ...base.s2,
        ...(raw.s2 || {}),
        custom: { ...base.s2.custom, ...(raw.s2?.custom || {}) }
      },
      s3: {
        activeBlock: raw.s3?.activeBlock || 'abstract',
        visitedBlocks: Array.isArray(raw.s3?.visitedBlocks) ? raw.s3.visitedBlocks : ['abstract'],
        matchedRoles: Array.isArray(raw.s3?.matchedRoles) ? raw.s3.matchedRoles : [],
        bilingual: Boolean(raw.s3?.bilingual)
      },
      s4: {
        weatherPick: raw.s4?.weatherPick || null,
        weatherView: raw.s4?.weatherView === 'thirty' ? 'thirty' : 'one',
        viewed30: Boolean(raw.s4?.viewed30),
        sliderTemp: Number.isFinite(Number(raw.s4?.sliderTemp)) ? Number(raw.s4.sliderTemp) : 15,
        bugClicks: Array.isArray(raw.s4?.bugClicks) ? raw.s4.bugClicks : []
      },
      s5: {
        checks: Array.isArray(raw.s5?.checks) ? raw.s5.checks : [],
        template: { ...defaultTemplate, ...(raw.s5?.template || {}) }
      }
    };
  } catch {
    return defaultState();
  }
}

let state = loadState();
let glossaryOpen = new Set(['Baseline', 'Hallucination']);
let glossaryCat = 'all';
let glossarySearch = '';

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

function stageDone(num) {
  if (num === 1) return stage1Scenarios.every(item => state.s1[item.id] === item.answer);
  if (num === 2) {
    if (state.s2.topicId === 'custom') {
      const c = state.s2.custom;
      return Boolean(c.object.trim() && c.comparison.trim() && c.metric.trim());
    }
    return state.s2.object !== null && state.s2.comparison !== null && state.s2.metric !== null;
  }
  if (num === 3) return state.s3.matchedRoles.length === 3;
  if (num === 4) {
    const foundBugs = bugItems.filter(b => b.isBug && state.s4.bugClicks.includes(b.id)).length;
    return Boolean(state.s4.weatherPick) && state.s4.viewed30 && foundBugs === 2;
  }
  if (num === 5) return state.s5.checks.length >= 1;
  return false;
}

function buildExploreLink() {
  if (state.s2.topicId === 'custom') {
    const c = state.s2.custom;
    const obj = c.object.trim() || '目标研究对象';
    const cmp = c.comparison.trim() || '现有基线方法';
    const met = c.metric.trim() || '核心评价指标';
    const query = (c.query.trim() || c.raw.trim() || obj).slice(0, 140);
    const question = `在「${obj}」场景下，与「${cmp}」相比，新方法能否在「${met}」上取得更稳健的提升？`;
    const params = new URLSearchParams({ q: query, from: 'course', question });
    return { href: `index.html?${params.toString()}#explore`, query, question };
  }
  const topic = workshopTopics.find(t => t.id === state.s2.topicId) || workshopTopics[0];
  const obj = state.s2.object !== null ? topic.objects[state.s2.object] : topic.objects[0];
  const cmp = state.s2.comparison !== null ? topic.comparisons[state.s2.comparison] : topic.comparisons[0];
  const met = state.s2.metric !== null ? topic.metrics[state.s2.metric] : topic.metrics[0];
  const question = `在「${obj}」场景下，与「${cmp}」相比，新方法能否在「${met}」上取得更稳健的提升？`;
  const params = new URLSearchParams({ q: topic.query, from: 'course', question });
  return { href: `index.html?${params.toString()}#explore`, query: topic.query, question };
}

/* ======================== 渲染函数 ======================== */

function renderProgress() {
  let doneCount = 0;
  for (let i = 1; i <= 5; i++) {
    const done = stageDone(i);
    if (done) doneCount++;
    const pill = document.querySelector(`[data-stage-pill="${i}"]`);
    if (pill) {
      pill.classList.toggle('done', done);
      pill.querySelector('span').textContent = done ? '✓' : String(i);
    }
    const status = document.querySelector(`[data-stage-status="${i}"]`);
    if (status) {
      status.classList.toggle('done', done);
      status.textContent = done ? '已通关 ✓' : '待完成';
    }
  }
  document.getElementById('progress-count').textContent = `${doneCount} / 5`;
  document.getElementById('progress-fill').style.width = `${(doneCount / 5) * 100}%`;

  const badge = document.getElementById('graduation-badge');
  const title = document.getElementById('graduation-title');
  const desc = document.getElementById('graduation-desc');
  const cta = document.getElementById('go-explore-cta');
  const explore = buildExploreLink();
  cta.href = explore.href;
  cta.textContent = stageDone(2) ? '带第 2 关定好的问题去探索文献 ↗' : '带示例研究问题去探索文献 ↗';

  if (doneCount === 5) {
    badge.textContent = '🎉 恭喜全通关 · 5 / 5 关';
    title.textContent = '你已经掌握本科生科研入门核心思维！';
    desc.textContent = `你的研究问题已就绪：「${explore.question}」——现在就可以一键带入文献探索，或去阅读空间体验中英双语精读与实验核查卡。`;
  } else if (doneCount >= 3) {
    badge.textContent = `进展顺利 · 已完成 ${doneCount} / 5 关`;
    title.textContent = '马上就能去工作台实战了！';
    desc.textContent = '你可以继续点完剩下关卡解锁全通关，也可以随时带上当前定好的问题去文献探索或阅读空间练手。';
  } else {
    badge.textContent = `已完成 ${doneCount} / 5 关`;
    title.textContent = '学完一关就可以去工作台练手！';
    desc.textContent = '你可以带上第 2 关定好的研究问题去检索真实文献，也可以先打开阅读空间试读英文双语示例并查看实验卡。';
  }
}

function renderStage1() {
  const host = document.getElementById('stage1-scenarios');
  host.innerHTML = stage1Scenarios.map(item => {
    const picked = state.s1[item.id];
    const isRight = picked === item.answer;
    return `<article class="scenario-card">
      <div class="scenario-label">${esc(item.label)}</div>
      <p class="scenario-text">${esc(item.text)}</p>
      <div class="scenario-actions">
        <button type="button" class="outline-button ${picked === 'research' ? (isRight ? 'picked-right' : 'picked-wrong') : ''}" data-s1-id="${item.id}" data-s1-pick="research">算科研</button>
        <button type="button" class="outline-button ${picked === 'homework' ? (isRight ? 'picked-right' : 'picked-wrong') : ''}" data-s1-id="${item.id}" data-s1-pick="homework">不算科研</button>
      </div>
      ${picked ? `<div class="scenario-feedback ${isRight ? 'is-right' : 'is-wrong'}"><strong>${isRight ? '✓ 判断准确：' : '△ 再想想：'}</strong>${esc(isRight ? item.rightNote : item.wrongNote)}</div>` : ''}
    </article>`;
  }).join('');

  const allAnswered = stage1Scenarios.every(item => Boolean(state.s1[item.id]));
  document.getElementById('stage1-formula').hidden = !allAnswered;
}

function renderStage2() {
  const isCustom = state.s2.topicId === 'custom';
  const topic = workshopTopics.find(t => t.id === state.s2.topicId) || workshopTopics[0];
  document.getElementById('workshop-topics').innerHTML = workshopTopics.map(t =>
    `<button type="button" class="topic-tab" data-topic-id="${t.id}" aria-pressed="${!isCustom && t.id === topic.id}"><small>${esc(t.field)}</small><span>${esc(t.title)}</span></button>`
  ).join('') + `<button type="button" class="topic-tab topic-tab-custom" data-topic-id="custom" aria-pressed="${isCustom}"><small>自主练习</small><span>＋ 自定义我的话题</span></button>`;

  const stepsHost = document.getElementById('workshop-steps');
  if (isCustom) {
    const c = state.s2.custom;
    stepsHost.innerHTML = `
      <div class="workshop-dim custom-dim">
        <h3>① 原始想法与限定对象</h3>
        <label class="custom-field"><span>最初的大白话想法</span><input type="text" data-custom-field="raw" maxlength="100" value="${esc(c.raw)}" placeholder="例如：校园外卖高峰期怎么送得更快？"></label>
        <label class="custom-field"><span>限定具体对象 / 场景 *</span><input type="text" data-custom-field="object" maxlength="100" value="${esc(c.object)}" placeholder="例如：大学校园午高峰 11:30–12:30 宿舍区订单"></label>
      </div>
      <div class="workshop-dim custom-dim">
        <h3>② 限定对比基准</h3>
        <label class="custom-field"><span>你要和谁做公平对比 *</span><input type="text" data-custom-field="comparison" maxlength="100" value="${esc(c.comparison)}" placeholder="例如：先来先服务的就近派单规则"></label>
        <label class="custom-field"><span>检索关键词（中/英文）</span><input type="text" data-custom-field="query" maxlength="120" value="${esc(c.query)}" placeholder="例如：campus food delivery routing peak hour"></label>
      </div>
      <div class="workshop-dim custom-dim">
        <h3>③ 限定衡量指标</h3>
        <label class="custom-field"><span>用什么可量化指标判断好坏 *</span><input type="text" data-custom-field="metric" maxlength="100" value="${esc(c.metric)}" placeholder="例如：平均配送时长与超时订单比例"></label>
        <p class="custom-tip">填完带 * 的 3 项，右侧会自动拼装成可检索的标准研究问题。</p>
      </div>
    `;
  } else {
    const dims = [
      { key: 'object', title: '① 限定研究对象', items: topic.objects },
      { key: 'comparison', title: '② 限定对比基准', items: topic.comparisons },
      { key: 'metric', title: '③ 限定衡量指标', items: topic.metrics }
    ];
    stepsHost.innerHTML = dims.map(dim => `
      <div class="workshop-dim">
        <h3>${esc(dim.title)}</h3>
        <div class="dim-options">
          ${dim.items.map((label, idx) =>
            `<button type="button" class="dim-chip" data-dim="${dim.key}" data-idx="${idx}" aria-pressed="${state.s2[dim.key] === idx}">${esc(label)}</button>`
          ).join('')}
        </div>
      </div>
    `).join('');
  }

  renderStage2Preview();
}

function renderStage2Preview() {
  const isCustom = state.s2.topicId === 'custom';
  const topic = workshopTopics.find(t => t.id === state.s2.topicId) || workshopTopics[0];
  const rawText = isCustom ? (state.s2.custom.raw.trim() || '我的自定义科研好奇心') : topic.raw;
  const objVal = isCustom ? state.s2.custom.object.trim() : (state.s2.object !== null ? topic.objects[state.s2.object] : '');
  const cmpVal = isCustom ? state.s2.custom.comparison.trim() : (state.s2.comparison !== null ? topic.comparisons[state.s2.comparison] : '');
  const metVal = isCustom ? state.s2.custom.metric.trim() : (state.s2.metric !== null ? topic.metrics[state.s2.metric] : '');

  const objHtml = objVal ? `<span class="q-hl">${esc(objVal)}</span>` : `<span class="q-placeholder">请在①确定对象</span>`;
  const cmpHtml = cmpVal ? `<span class="q-hl">${esc(cmpVal)}</span>` : `<span class="q-placeholder">请在②确定对比</span>`;
  const metHtml = metVal ? `<span class="q-hl">${esc(metVal)}</span>` : `<span class="q-placeholder">请在③确定指标</span>`;

  const explore = buildExploreLink();
  document.getElementById('workshop-preview').innerHTML = `
    <div class="quality-pills" aria-label="定题完整性检查">
      <span class="quality-pill ${objVal ? 'ok' : ''}">${objVal ? '✓' : '○'} 对象明确</span>
      <span class="quality-pill ${cmpVal ? 'ok' : ''}">${cmpVal ? '✓' : '○'} 对比公平</span>
      <span class="quality-pill ${metVal ? 'ok' : ''}">${metVal ? '✓' : '○'} 指标可测</span>
    </div>
    <div class="evolution-row">
      <div class="evolution-box">
        <small>最初的大白话想法</small>
        <p>“${esc(rawText)}”</p>
      </div>
      <div class="evolution-arrow" aria-hidden="true">→</div>
      <div class="evolution-box">
        <small>演化后的标准研究问题${stageDone(2) ? ' · 已成型 ✓' : ' · 请补齐 3 项'}</small>
        <p>在 ${objHtml} 场景下，与 ${cmpHtml} 相比，新方法能否在 ${metHtml} 上取得更稳健的提升？</p>
      </div>
    </div>
    <div class="preview-foot">
      <div class="preview-query">推荐检索词：<code>${esc(explore.query)}</code></div>
      <div class="preview-actions">
        <a class="primary-button" href="${esc(explore.href)}">带这个问题去文献探索 ↗</a>
        ${stageDone(2) ? '<a class="outline-button" href="#stage-3">下一关 · 论文骨架 ↓</a>' : ''}
      </div>
    </div>
  `;
}

function renderStage3() {
  const active = paperBlocks.find(b => b.id === state.s3.activeBlock) || paperBlocks[0];
  document.getElementById('paper-skeleton').innerHTML = paperBlocks.map(block => {
    const visited = state.s3.visitedBlocks.includes(block.id);
    return `<button type="button" class="wire-block ${visited ? 'visited' : ''}" data-block-id="${block.id}" aria-pressed="${block.id === active.id}">
      <div><strong>${esc(block.title)}</strong><small>${esc(block.subtitle)}</small></div>
      <span class="wire-pass">${esc(block.pass)}</span>
    </button>`;
  }).join('');

  document.getElementById('skeleton-detail').innerHTML = `
    <div>
      <span class="mini-tag">${esc(active.pass)} · 已浏览 ${state.s3.visitedBlocks.length} / ${paperBlocks.length} 块</span>
      <h3>${esc(active.title)}（${esc(active.subtitle)}）</h3>
    </div>
    <div class="detail-row"><strong>先抓什么</strong>${esc(active.focus)}</div>
    <div class="detail-row ai-tip"><strong>在启研怎么用 AI 提速</strong>${esc(active.aiHelp)}</div>
    <div class="detail-row pitfall"><strong>避坑提醒（你来把关）</strong>${esc(active.pitfall)}</div>
  `;

  const langBtn = document.getElementById('toggle-abstract-lang');
  if (langBtn) {
    langBtn.setAttribute('aria-pressed', String(state.s3.bilingual));
    langBtn.textContent = state.s3.bilingual ? '仅看中文' : '显示中英对照';
  }

  const matched = state.s3.matchedRoles;
  const nextStep = abstractQuizData.steps.find(step => !matched.includes(step.role));
  const promptEl = document.getElementById('abstract-prompt');
  promptEl.textContent = nextStep
    ? `当前任务：点击代表【${nextStep.label}】的句子（${matched.length} / 3）`
    : '🎉 三要素全部找对！（3 / 3）';

  document.getElementById('abstract-sentences').innerHTML = abstractQuizData.sentences.map(s => {
    const isMatched = matched.includes(s.role);
    const stepInfo = abstractQuizData.steps.find(st => st.role === s.role);
    return `<button type="button" class="abstract-sentence ${isMatched ? 'matched' : ''}" data-sentence-id="${s.id}">
      ${isMatched ? `<span class="sentence-tag">✓ ${esc(stepInfo.label)}</span>` : ''}${state.s3.bilingual ? `<span class="sentence-en" lang="en">${esc(s.en)}</span>` : ''}<span class="sentence-zh">${esc(s.text)}</span>
    </button>`;
  }).join('');
}

function renderWeatherSliderNote(obs) {
  const errA = Math.abs(17 - obs);
  const errB = Math.abs(21.3 - obs);
  const winner = Math.abs(errA - errB) < 0.05
    ? '几乎打平（约 19.15℃ 是两者的胜负分界点）'
    : errA < errB
      ? `方法 A（沿用昨天）误差更小（领先 ${(errB - errA).toFixed(1)}℃）`
      : `方法 B（三日平均）误差更小（领先 ${(errA - errB).toFixed(1)}℃）`;
  return `若次日实测 ${obs}℃：方法 A 误差 ${errA.toFixed(1)}℃，方法 B 误差 ${errB.toFixed(1)}℃ → ${winner}。`;
}

function renderStage4() {
  document.querySelectorAll('[data-weather-pick]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.weatherPick === state.s4.weatherPick));
  });
  const reveal = document.getElementById('weather-reveal');
  if (!state.s4.weatherPick) {
    reveal.hidden = true;
  } else {
    reveal.hidden = false;
    const isThirty = state.s4.weatherView === 'thirty';
    const data = isThirty
      ? {
          aVal: '2.8℃', aWidth: 70, bVal: '2.1℃', bWidth: 52,
          note: '看连续 30 天平均绝对误差时，三日平均（2.1℃）反而比沿用昨天（2.8℃）更稳！只挑突变的那 1 天，会把一次巧合误当成规律。'
        }
      : {
          aVal: '2.0℃（|17 − 15|）', aWidth: 32, bVal: '6.3℃（|21.3 − 15|）', bWidth: 96,
          note: '只看这 1 天降温日，沿用昨天确实更准。但先别急着下结论——点右侧「看连续 30 天平均误差」，或拖动下方滑块试试！'
        };
    reveal.innerHTML = `
      <div class="weather-toggle-row">
        <button type="button" class="outline-button" data-weather-view="one" aria-pressed="${!isThirty}">只看这 1 天误差</button>
        <button type="button" class="outline-button" data-weather-view="thirty" aria-pressed="${isThirty}">看连续 30 天平均误差</button>
      </div>
      <div class="bar-chart">
        <div class="bar-row">
          <div class="bar-label"><span>方法 A：沿用昨天</span><span>误差 ${esc(data.aVal)}</span></div>
          <div class="bar-track"><div class="bar-fill" data-bar="a"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-label"><span>方法 B：三日平均</span><span>误差 ${esc(data.bVal)}</span></div>
          <div class="bar-track"><div class="bar-fill alt" data-bar="b"></div></div>
        </div>
      </div>
      <p class="weather-takeaway">${esc(data.note)}</p>
      <div class="weather-slider-box">
        <label for="weather-slider"><span>动手拖动次日实测气温，看胜负如何翻转：</span><strong id="weather-slider-val">${state.s4.sliderTemp}℃</strong></label>
        <input type="range" id="weather-slider" min="12" max="26" step="1" value="${state.s4.sliderTemp}">
        <output id="weather-slider-output" for="weather-slider">${esc(renderWeatherSliderNote(state.s4.sliderTemp))}</output>
      </div>
    `;
    const barA = reveal.querySelector('[data-bar="a"]');
    const barB = reveal.querySelector('[data-bar="b"]');
    if (barA) barA.style.width = `${data.aWidth}%`;
    if (barB) barB.style.width = `${data.bWidth}%`;
  }

  const foundBugs = bugItems.filter(b => b.isBug && state.s4.bugClicks.includes(b.id)).length;
  document.getElementById('bug-list').innerHTML = bugItems.map(item => {
    const clicked = state.s4.bugClicks.includes(item.id);
    const cls = clicked ? (item.isBug ? 'found-bug' : 'not-bug') : '';
    return `<button type="button" class="bug-item ${cls}" data-bug-id="${item.id}">
      <span>${esc(item.text)}</span>
      ${clicked ? `<span class="bug-note"><strong>${item.isBug ? `🚨 漏洞：${esc(item.bugName)} — ` : '✓ 没问题：'}</strong>${esc(item.note)}</span>` : ''}
    </button>`;
  }).join('');

  const summary = document.getElementById('bug-summary');
  summary.textContent = foundBugs === 2
    ? '🎉 已找出全部 2 处核心漏洞（数据泄漏 + 缺少公平基线）！以后在「实验分析」核对论文时记得重点查这两项。'
    : `已找出 ${foundBugs} / 2 处漏洞（提示：重点看“测试集有没有混进训练”以及“有没有跟简单基线对比”）。`;
}

function renderStage5() {
  const t1 = document.getElementById('tpl-1');
  const t2 = document.getElementById('tpl-2');
  const t3 = document.getElementById('tpl-3');
  if (t1 && document.activeElement !== t1) t1.value = state.s5.template.t1;
  if (t2 && document.activeElement !== t2) t2.value = state.s5.template.t2;
  if (t3 && document.activeElement !== t3) t3.value = state.s5.template.t3;

  document.getElementById('starter-checklist').innerHTML = starterChecklist.map(item => {
    const checked = state.s5.checks.includes(item.id);
    return `<label class="check-row ${checked ? 'checked' : ''}">
      <input type="checkbox" data-check-id="${item.id}" ${checked ? 'checked' : ''}>
      <span>${esc(item.text)}</span>
    </label>`;
  }).join('');
}

function filteredGlossary() {
  const q = glossarySearch.trim().toLowerCase();
  return glossaryTerms.filter(item => {
    if (glossaryCat !== 'all' && item.cat !== glossaryCat) return false;
    if (!q) return true;
    return [item.term, item.zh, item.plain, item.analogy].some(v => v.toLowerCase().includes(q));
  });
}

function renderGlossary() {
  document.getElementById('glossary-cats').innerHTML = glossaryCategories.map(cat =>
    `<button type="button" class="glossary-cat" data-glossary-cat="${cat.id}" aria-pressed="${glossaryCat === cat.id}">${esc(cat.label)}</button>`
  ).join('');

  const visible = filteredGlossary();
  const allOpen = visible.length > 0 && visible.every(item => glossaryOpen.has(item.term));
  document.getElementById('toggle-all-glossary').textContent = allOpen ? '收起全部' : '展开全部';

  const grid = document.getElementById('glossary-grid');
  if (!visible.length) {
    grid.innerHTML = `<p class="glossary-empty">没有找到与「${esc(glossarySearch)}」匹配的术语，试试搜 baseline、消融、幻觉或 DOI。</p>`;
    return;
  }
  grid.innerHTML = visible.map(item => {
    const open = glossaryOpen.has(item.term);
    return `<button type="button" class="glossary-card" data-glossary="${esc(item.term)}" aria-expanded="${open}">
      <div class="glossary-term"><strong>${esc(item.term)}</strong><span>${esc(item.zh)}</span></div>
      ${open
        ? `<div class="glossary-body"><p><strong>大白话：</strong>${esc(item.plain)}</p><p><strong>类比：</strong>${esc(item.analogy)}</p></div>`
        : `<span class="glossary-hint">点击查看大白话解释与生活类比 ↓</span>`}
    </button>`;
  }).join('');
}

function renderAll() {
  renderStage1();
  renderStage2();
  renderStage3();
  renderStage4();
  renderStage5();
  renderGlossary();
  renderProgress();
}

/* ======================== 滚动高亮当前关 ======================== */

function setupScrollSpy() {
  const stages = [...document.querySelectorAll('[data-stage]')];
  if (!stages.length || typeof IntersectionObserver !== 'function') return;
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    const activeNum = visible.target.dataset.stage;
    document.querySelectorAll('[data-stage-pill]').forEach(pill => {
      pill.classList.toggle('current', pill.dataset.stagePill === activeNum);
    });
  }, { rootMargin: '-18% 0px -55% 0px', threshold: [0.1, 0.35, 0.6] });
  stages.forEach(s => observer.observe(s));
}

/* ======================== 事件绑定 ======================== */

document.addEventListener('click', event => {
  const s1Btn = event.target.closest('[data-s1-id]');
  if (s1Btn) {
    state.s1[s1Btn.dataset.s1Id] = s1Btn.dataset.s1Pick;
    saveState();
    renderStage1();
    renderProgress();
    return;
  }

  const topicBtn = event.target.closest('[data-topic-id]');
  if (topicBtn) {
    const nextId = topicBtn.dataset.topicId;
    if (state.s2.topicId !== nextId) {
      state.s2.topicId = nextId;
      if (nextId !== 'custom') {
        state.s2.object = 0;
        state.s2.comparison = null;
        state.s2.metric = null;
      }
      saveState();
      renderStage2();
      renderProgress();
    }
    return;
  }

  const dimBtn = event.target.closest('[data-dim]');
  if (dimBtn) {
    state.s2[dimBtn.dataset.dim] = Number(dimBtn.dataset.idx);
    saveState();
    renderStage2();
    renderProgress();
    return;
  }

  const blockBtn = event.target.closest('[data-block-id]');
  if (blockBtn) {
    const id = blockBtn.dataset.blockId;
    state.s3.activeBlock = id;
    if (!state.s3.visitedBlocks.includes(id)) state.s3.visitedBlocks.push(id);
    saveState();
    renderStage3();
    return;
  }

  if (event.target.id === 'toggle-abstract-lang') {
    state.s3.bilingual = !state.s3.bilingual;
    saveState();
    renderStage3();
    return;
  }

  if (event.target.id === 'reset-abstract-quiz') {
    state.s3.matchedRoles = [];
    const feedback = document.getElementById('abstract-feedback');
    if (feedback) feedback.hidden = true;
    saveState();
    renderStage3();
    renderProgress();
    return;
  }

  const sentenceBtn = event.target.closest('[data-sentence-id]');
  if (sentenceBtn) {
    const feedback = document.getElementById('abstract-feedback');
    const nextStep = abstractQuizData.steps.find(step => !state.s3.matchedRoles.includes(step.role));
    if (!nextStep) return;
    const sentence = abstractQuizData.sentences.find(s => s.id === sentenceBtn.dataset.sentenceId);
    if (!sentence) return;
    feedback.hidden = false;
    if (sentence.role === nextStep.role) {
      state.s3.matchedRoles.push(nextStep.role);
      feedback.className = 'quiz-feedback is-good';
      feedback.textContent = `✓ 找对了【${nextStep.label}】：${sentence.explain}`;
      saveState();
      renderStage3();
      renderProgress();
    } else {
      feedback.className = 'quiz-feedback is-warn';
      feedback.textContent = `还差一点：这一句不是【${nextStep.label}】。提示：${nextStep.hint}`;
    }
    return;
  }

  const weatherPickBtn = event.target.closest('[data-weather-pick]');
  if (weatherPickBtn) {
    state.s4.weatherPick = weatherPickBtn.dataset.weatherPick;
    saveState();
    renderStage4();
    renderProgress();
    return;
  }

  const weatherViewBtn = event.target.closest('[data-weather-view]');
  if (weatherViewBtn) {
    state.s4.weatherView = weatherViewBtn.dataset.weatherView;
    if (state.s4.weatherView === 'thirty') state.s4.viewed30 = true;
    saveState();
    renderStage4();
    renderProgress();
    return;
  }

  const bugBtn = event.target.closest('[data-bug-id]');
  if (bugBtn) {
    const id = bugBtn.dataset.bugId;
    if (!state.s4.bugClicks.includes(id)) state.s4.bugClicks.push(id);
    saveState();
    renderStage4();
    renderProgress();
    return;
  }

  const catBtn = event.target.closest('[data-glossary-cat]');
  if (catBtn) {
    glossaryCat = catBtn.dataset.glossaryCat;
    renderGlossary();
    return;
  }

  const glossaryBtn = event.target.closest('[data-glossary]');
  if (glossaryBtn) {
    const term = glossaryBtn.dataset.glossary;
    if (glossaryOpen.has(term)) glossaryOpen.delete(term);
    else glossaryOpen.add(term);
    renderGlossary();
    return;
  }

  if (event.target.id === 'toggle-all-glossary') {
    const visible = filteredGlossary();
    const allOpen = visible.length > 0 && visible.every(t => glossaryOpen.has(t.term));
    if (allOpen) visible.forEach(t => glossaryOpen.delete(t.term));
    else visible.forEach(t => glossaryOpen.add(t.term));
    renderGlossary();
    return;
  }

  if (event.target.id === 'reset-template') {
    state.s5.template = { ...defaultTemplate };
    saveState();
    renderStage5();
    return;
  }

  if (event.target.id === 'copy-template') {
    const text = [
      `【最初以为】${state.s5.template.t1.trim()}`,
      `【论文 / 实验证据】${state.s5.template.t2.trim()}`,
      `【下一步追问】${state.s5.template.t3.trim()}`
    ].join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      event.target.textContent = '已复制 ✓';
      setTimeout(() => { event.target.textContent = '复制 3 句模板'; }, 2000);
    }).catch(() => {
      event.target.textContent = '请手动选中复制';
      setTimeout(() => { event.target.textContent = '复制 3 句模板'; }, 2000);
    });
    return;
  }

  if (event.target.id === 'reset-progress') {
    state = defaultState();
    saveState();
    const feedback = document.getElementById('abstract-feedback');
    if (feedback) feedback.hidden = true;
    renderAll();
  }
});

document.addEventListener('input', event => {
  const customField = event.target.dataset?.customField;
  if (customField && Object.hasOwn(state.s2.custom, customField)) {
    state.s2.custom[customField] = event.target.value;
    saveState();
    renderStage2Preview();
    renderProgress();
    return;
  }

  if (event.target.id === 'weather-slider') {
    const val = Number(event.target.value);
    state.s4.sliderTemp = val;
    saveState();
    const valEl = document.getElementById('weather-slider-val');
    const outEl = document.getElementById('weather-slider-output');
    if (valEl) valEl.textContent = `${val}℃`;
    if (outEl) outEl.textContent = renderWeatherSliderNote(val);
    return;
  }

  if (['tpl-1', 'tpl-2', 'tpl-3'].includes(event.target.id)) {
    const key = event.target.id.replace('tpl-', 't');
    state.s5.template[key] = event.target.value;
    saveState();
    return;
  }

  if (event.target.id === 'glossary-search') {
    glossarySearch = event.target.value;
    renderGlossary();
  }
});

document.addEventListener('change', event => {
  const checkbox = event.target.closest('[data-check-id]');
  if (!checkbox) return;
  const id = checkbox.dataset.checkId;
  if (checkbox.checked) {
    if (!state.s5.checks.includes(id)) state.s5.checks.push(id);
  } else {
    state.s5.checks = state.s5.checks.filter(item => item !== id);
  }
  saveState();
  renderStage5();
  renderProgress();
});

renderAll();
setupScrollSpy();
