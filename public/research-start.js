const STORAGE_KEY = 'qiyan-course-progress-v2';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

/* ======================== 数据定义 ======================== */

const stage1Scenarios = [
  {
    id: 's1',
    label: '场景 A · 把开源代码跑通了',
    text: '花了一周末配好环境，照着 GitHub 教程把一篇顶会论文的开源代码跑通了，还出了和论文一样的图，交上去当了课程大作业。',
    answer: 'homework',
    resultLabel: '不算科研',
    explain: '这叫“复现”，是做科研前练手的基本功，非常值得做，但它本身还不算科研。因为你只是顺着别人修好的路走了一遍，还没有回答任何新问题。如果下一步你顺手试了试“换个自己的数据集怎么就跑崩了？”，那才算踩进科研大门。'
  },
  {
    id: 's2',
    label: '场景 B · 拿 50 道题测提示词',
    text: '刷到有人说“让 AI 一步步想，做数学题会更准”，你半信半疑，找了 50 道题分别用两种问法测了一遍，算了正确率，还翻看错题总结了它老在哪些步骤犯糊涂。',
    answer: 'research',
    resultLabel: '算科研',
    explain: '别小看这个小实验，它已经有了科研的完整骨架：有明确的猜想、有对照实验、有自己跑出来的数据，还有对错因的分析。哪怕规模不大、暂时发不了论文，你也是在用实证的方式回答一个真问题。'
  },
  {
    id: 's3',
    label: '场景 C · 攒了一篇长综述',
    text: '为了交期末论文，搜了十几篇知乎高赞和公众号科普，把各家观点理顺、换个说法重新排版，凑出一篇 3000 字、看起来挺像样的“行业综述”。',
    answer: 'homework',
    resultLabel: '不算科研',
    explain: '这属于“资料整理”或者“二手搬运”。一来科普文章为了好懂，往往省掉了关键条件甚至带有偏差；二来你只是把别人的话拼到一起，既没有追到原始论文去核对，也没有提出自己的判断。'
  },
  {
    id: 's4',
    label: '场景 D · 让 AI “估”出缺的实验数',
    text: '组会前一天晚上，对比实验还有两组没跑完。你觉得看前面趋势结果八九不离十，就让大模型顺着表格规律“推算”了几个看着合理的数字填进去，打算先应付过汇报再说。',
    answer: 'homework',
    resultLabel: '不算科研（而且踩红线了）',
    explain: '这不只是不算科研，而是实打实的学术造假。不管模型推得有多“合理”，没跑出来的数字就是编的。实验没跑完直接跟老师说“这两组还在跑，明天补结果”就行——在科研里，慢一点不丢人，编数据才是一票否决。'
  }
];

const workshopTopics = [
  {
    id: 'fakenews',
    field: '计算机 / NLP',
    title: '怎么揪出 AI 写的假新闻？',
    raw: '怎么揪出 AI 写的假新闻？',
    query: 'LLM generated fake news detection',
    objects: ['微博 / 小红书上的短消息', '英文健康科普长文', '带配图的图文假消息'],
    comparisons: ['老派做法：挑关键词特征 + 传统分类器', '直接问大模型（零样本判别）', '拿假新闻专门练过的小模型（微调判别模型）'],
    metrics: ['抓得准不准、有没有漏网（F1 分数）', '换个陌生领域还灵不灵（跨主题准确率）', '会不会老把真新闻当成假的（误报率 / 假阳率）']
  },
  {
    id: 'nightphoto',
    field: '计算机视觉',
    title: '手机拍夜景怎么不糊？',
    raw: '手机拍夜景怎么不糊？',
    query: 'low-light image enhancement mobile photography',
    objects: ['手机端单帧极暗夜景照片', '手持多帧夜景 RAW 图像', '逆光人像低照度画面'],
    comparisons: ['传统直方图均衡增强', '经典轻量化暗光增强网络', '多帧对齐降噪融合方法'],
    metrics: ['PSNR / SSIM 图像保真度', '手机端单张推理耗时（ms）', '主观清晰度与噪点评分']
  },
  {
    id: 'shortvideo',
    field: '计算传播 / 推荐',
    title: '短视频为啥越刷越单一？',
    raw: '短视频为啥越刷越单一？',
    query: 'filter bubble short video recommendation diversity',
    objects: ['新注册用户的冷启动信息流', '连续刷 100 条后的兴趣分布', '跨学科知识类短视频推荐'],
    comparisons: ['纯点击率排序推荐', '加入多样性重排的推荐策略', '基于探索-利用平衡的推荐'],
    metrics: ['推荐内容类别覆盖度与熵值', '用户完播率与长期留存', '跨类别内容点击比例']
  },
  {
    id: 'aitutor',
    field: '教育 / 心理',
    title: 'AI 当助教真能帮人学会吗？',
    raw: 'AI 当助教真能帮人学会吗？',
    query: 'AI tutor student learning transfer randomized experiment',
    objects: ['大学高数习题课练习', '编程入门课的代码调试任务', '高中物理概念迁移测验'],
    comparisons: ['无 AI 自主练习对照组', '直接给出答案的通用 AI 聊天', '分步苏格拉底式启发 AI 助教'],
    metrics: ['撤去 AI 后的独立新题正确率', '一周后的知识保持率', '学生自我效能感与求助行为']
  },
  {
    id: 'heatisland',
    field: '环境 / 城市',
    title: '种树真能给城市降温吗？',
    raw: '种树真能给城市降温吗？',
    query: 'urban heat island green space cooling effect microclimate',
    objects: ['高密度老城区商业街道', '大学校园广场与步行道', '城市口袋公园与周边社区'],
    comparisons: ['无遮阴硬化路面对照点', '单一草坪绿化区域', '乔木遮阴 + 透水铺装组合'],
    metrics: ['午后 14:00 地表与 1.5m 气温降幅', '热舒适度指数（UTCI）改善值', '单位绿化面积降温效率']
  }
];

const paperBlocks = [
  {
    id: 'abstract',
    title: '1. 标题和摘要',
    subtitle: 'Title & Abstract',
    pass: '第 1 遍 · 30 秒筛无关的',
    focus: '就找三个问题的答案：以前的方法卡在哪了？作者打算怎么破？最后效果到底咋样？',
    aiHelp: '在启研「阅读空间」里，直接让 AI 把摘要翻成中英对照，半分钟就能看清这篇跟你要做的事沾不沾边。',
    pitfall: '千万别一上来就开着词典逐词精翻。先花半分钟决定“这篇值不值得接着看”，不相关就直接关掉，别心疼。'
  },
  {
    id: 'figures',
    title: '2. 图表和结论',
    subtitle: 'Figures, Tables & Conclusion',
    pass: '第 1 遍 · 3 分钟看大概',
    focus: '翻到全文最显眼的那张方法流程图（通常是 Fig.1 或 Fig.2）和主实验表，再扫一眼结尾的 Conclusion，基本就能摸清作者到底干了啥、赢了多少。',
    aiHelp: '看不懂图表里的缩写和坐标轴？在「阅读空间」里直接框选图表问 AI，让它用大白话讲一遍这张图想说明什么。',
    pitfall: '别光盯着作者标粗的最高分看，顺眼瞄一下表里的对比对象——它是不是只挑了几个很老的弱对手来比？'
  },
  {
    id: 'method',
    title: '3. 具体做法',
    subtitle: 'Method / Approach',
    pass: '第 2 遍 · 细抠思路',
    focus: '确定要精读这篇后，重点盯住“它和以前的做法到底差在哪一步”。公式一时推不懂没关系，先搞明白每个模块输入什么、输出什么。',
    aiHelp: '遇到一长串公式或绕口的英文长难句，丢给 AI 拆解步骤，或者让它举个具体的数字例子带你走一遍流程。',
    pitfall: 'AI 讲完之后，合上译文试着用自己的话复述一遍。复述不出来，说明只是“看懂了中文”，其实还没真懂。'
  },
  {
    id: 'experiments',
    title: '4. 实验和短板',
    subtitle: 'Experiments & Limitations',
    pass: '第 2 遍 · 查靠不靠谱',
    focus: '看实验是在什么数据、什么显卡上跑的，以及作者在文末（Limitations）自己承认了哪些搞不定的情况——这些坑往往就是你下一步能做的新题目。',
    aiHelp: '可以让 AI 把文中的数据集名称、评测指标和作者提到的局限性理成一张清单，省得来回翻页找。',
    pitfall: 'AI 经常会把局限性总结得太笼统。真想拿这篇当参考，最好自己去原文扫一眼实验设置，确认你的电脑和算力到底能不能复现。'
  }
];

const abstractQuizData = {
  steps: [
    { role: 'problem', label: '前人卡在哪', hint: '找指出“以前的方法哪里不行 / 容易掉链子”的句子。' },
    { role: 'method', label: '作者怎么破', hint: '找介绍“作者做了什么新模型或新做法”的句子。' },
    { role: 'result', label: '效果怎么样', hint: '找给出“在什么数据集上测出来、提高了多少”的句子。' }
  ],
  sentences: [
    {
      id: 'a0',
      role: 'background',
      en: 'News articles generated by large language models have become increasingly realistic, making them hard to spot with the naked eye.',
      text: '现在大模型写的新闻越来越以假乱真，光靠肉眼已经很难分辨。',
      wrongNote: '这句只是交代大背景，还没说到以前的方法具体卡在哪哦，再往下看看。'
    },
    {
      id: 'a1',
      role: 'problem',
      en: 'Existing detectors mostly rely on surface word-frequency cues, yet their accuracy drops sharply when facing paraphrased text or unseen topics.',
      text: '以前不少检测工具主要靠盯字词频率，可只要换个新话题或者稍微改写几句，准确率就掉得很厉害。',
      explain: '点出了前人卡在哪：老检测工具只盯字词频率，换话题或改写后准确率就猛掉。'
    },
    {
      id: 'a2',
      role: 'method',
      en: 'We introduce FactStyle, a lightweight dual-branch detector that combines factual consistency checking with syntactic style comparison.',
      text: '我们做了一个轻量级的双路检测模型 FactStyle，一边查文章里的事实能不能对上，一边比对它的行文风格。',
      explain: '说清了作者怎么破：双路检测模型 FactStyle，一边查事实一致性，一边比对行文风格。'
    },
    {
      id: 'a3',
      role: 'result',
      en: 'Evaluated on three cross-domain fake news benchmarks, FactStyle improves average F1 by 8.4% while running 6× faster than LLM-based judges.',
      text: '在 3 个跨领域假新闻数据集上测下来，它的平均 F1 比现有方法高了 8.4%，跑起来还比直接拿大模型判断快 6 倍。',
      explain: '给出了具体效果：3 个跨领域数据集上平均 F1 提高 8.4%，速度还比大模型判断快 6 倍。'
    }
  ]
};

const bugItems = [
  {
    id: 'b1',
    isBug: false,
    text: '① 收集数据：从公开渠道整理了 2,000 条中文短信，并做了人工标注。',
    note: '这是正常的数据准备流程，后面补一句标注规则、垃圾短信和正常短信各占多少就行。'
  },
  {
    id: 'b2',
    isBug: true,
    bugName: '数据泄漏（Data Leakage）',
    text: '② 划分数据：为了效果更好，提前把 200 条测试短信混进训练集里，一起做了特征处理和调参。',
    note: '测试集混进训练过程，相当于考试前偷看了原题，99% 的分数根本站不住脚。'
  },
  {
    id: 'b3',
    isBug: true,
    bugName: '缺少公平基线（No Baseline）',
    text: '③ 对比实验：只报了自己模型 99% 的准确率，没拿任何简单规则或经典模型在同样条件下比一比。',
    note: '如果这 2,000 条短信里本来就有 98% 是正常短信，那哪怕闭着眼睛全判“正常”，准确率也有 98%。不放参照物、不看 F1 这类指标，单报准确率没意义。'
  },
  {
    id: 'b4',
    isBug: false,
    text: '④ 实验记录：固定了随机种子，也保存了完整的预处理和评测代码。',
    note: '这是很好的科研习惯，以后自己复盘或者别人复现都省心。'
  }
];

const legacyDefaultTemplate = {
  t1: '我一开始以为，特征越多或模型越复杂，预测效果一定更好。',
  t2: '但精读这篇论文并核对实验分析卡后发现，在样本较少时简单基线反而更稳（见第 4 节表 2）。',
  t3: '所以下一步我想验证：如果换到跨领域公开数据集且固定相同划分，这个结论是否还成立？'
};

const defaultTemplate = {
  t1: '我一开始觉得，加的特征越多、模型越复杂，预测效果肯定越好。',
  t2: '但精读这篇论文并核对实验卡片后发现，样本量不多的时候，简单基线反而更稳（见第 4 节表 2）。',
  t3: '所以下一步我想试一下：换一个跨领域的公开数据集，保持同样的数据划分，看看这个规律还成不成立。'
};

const starterChecklist = [
  { id: 'c1', text: '去「文献探索」输入刚定好的研究问题，或者点「载入示例」，看看怎么多源检索和排阅读顺序' },
  { id: 'c2', text: '去「阅读空间」打开英文双语示例（或传一篇自己的 PDF），试试原文对照、划词批注和侧边栏问 AI' },
  { id: 'c3', text: '去「实验分析」点开实验卡片，用「核对依据 → 查看原文」查一遍数据集、基线和结论范围' },
  { id: 'c4', text: '打开「成长档案」，用上面的 3 句模板写下你的第一条科研复盘' }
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
    plain: '拿来垫底对比的“参照物”。你提出的新方法到底好不好，得跟它比过才算数。',
    analogy: '想测新买的跑鞋能不能让你跑更快，总得先穿普通运动鞋跑一趟记个成绩。'
  },
  {
    term: 'Ablation Study',
    zh: '消融实验',
    cat: 'experiment',
    plain: '把模型里的部件一个个拆掉重跑，看看少了哪一块效果掉得最狠，用来证明每个设计都没白加。',
    analogy: '炒菜时分别试一盘不放盐、一盘不放蒜，一尝就知道到底是谁提的味。'
  },
  {
    term: 'SOTA',
    zh: '当前最优（State of the Art）',
    cat: 'experiment',
    plain: '目前在某个公开榜单上拿第一的方法。注意它只是“这个榜上最强”，换个场景不一定还行。',
    analogy: '某项田径比赛的“现任世界纪录保持者”，短跑第一不代表马拉松也第一。'
  },
  {
    term: 'Overfitting',
    zh: '过拟合',
    cat: 'experiment',
    plain: '模型把训练数据里的细枝末节和噪音全死记硬背下来了，练的时候满分，一换新数据就露馅。',
    analogy: '平时刷模拟卷把答案背得滚瓜烂熟，真上考场换了新题就抓瞎。'
  },
  {
    term: 'Data Leakage',
    zh: '数据泄漏',
    cat: 'experiment',
    plain: '本来该藏起来的测试数据，不小心混进了训练或预处理里，导致测出来的分数虚高。',
    analogy: '老师出题时不小心把期末原卷夹进了平时作业里，考高分也说明不了真水平。'
  },
  {
    term: 'p-value / 显著性',
    zh: '统计显著性',
    cat: 'experiment',
    plain: '用来估算“两组分数拉开差距，纯属运气好”的可能性有多大。光看它还不够，通常要结合样本量和实际差了多少一起看。',
    analogy: '抛硬币连出 3 次正面可能是巧合，但要是连出 20 次正面，八成是硬币本身有问题。'
  },
  {
    term: 'Dataset',
    zh: '数据集',
    cat: 'paper',
    plain: '按统一格式整理好、拿来训练和评测模型的一批资料，一般会拆成训练集、验证集和测试集。',
    analogy: '一套分好“课后练习、模拟考、正式考”的标准题库，各司其职不能混着用。'
  },
  {
    term: 'DOI',
    zh: '数字对象唯一标识',
    cat: 'paper',
    plain: '每篇正式发表论文的“永久身份证号”。哪怕期刊换了网址，搜这串号照样能找到原文。',
    analogy: '跟每本书封底那串独一无二的 ISBN 书号一个道理。'
  },
  {
    term: 'Peer Review',
    zh: '同行评审',
    cat: 'paper',
    plain: '论文正式发出来之前，先找同领域的专家匿名把关，挑挑毛病、看看方法和证据靠不靠谱。',
    analogy: '餐厅上新菜之前，先请几位资深大厨盲测打分，过关了才端给客人。'
  },
  {
    term: 'Preprint (arXiv)',
    zh: '预印本',
    cat: 'paper',
    plain: '还没走完同行评审、作者先发出来让大家看的手稿。胜在更新快，但质量参差不齐，看的时候得自己多留个心眼。',
    analogy: '电影正式公映前的“内部试映版”，能抢先看，但还没经过院线和影评人的正式检验。'
  },
  {
    term: 'Hallucination',
    zh: '大模型幻觉',
    cat: 'ai',
    plain: 'AI 脸不红心不跳地瞎编不存在的论文、DOI、公式或实验数据，看起来还特像那么回事。',
    analogy: '明明没看过书，却在讲台上自信满满地把蒙出来的答案讲得头头是道。'
  },
  {
    term: 'Reproducibility',
    zh: '可复现性',
    cat: 'ai',
    plain: '别人照着论文里写的步骤、代码和设置重新跑一遍，能不能得出差不多的结果。',
    analogy: '一份写清克数、火候和步骤的菜谱，换个人照做也能炒出八九不离十的味道。'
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
        template: Object.fromEntries(
          ['t1', 't2', 't3'].map(k => {
            const val = raw.s5?.template?.[k];
            return [k, !val || val === legacyDefaultTemplate[k] ? defaultTemplate[k] : val];
          })
        )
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
    const obj = c.object.trim() || '目标研究范围';
    const cmp = c.comparison.trim() || '现有对比方法';
    const met = c.metric.trim() || '核心衡量指标';
    const query = (c.query.trim() || c.raw.trim() || obj).slice(0, 140);
    const question = `针对「${obj}」，比起「${cmp}」，有没有办法把「${met}」做得更好？`;
    const params = new URLSearchParams({ q: query, from: 'course', question });
    return { href: `index.html?${params.toString()}#explore`, query, question };
  }
  const topic = workshopTopics.find(t => t.id === state.s2.topicId) || workshopTopics[0];
  const obj = state.s2.object !== null ? topic.objects[state.s2.object] : topic.objects[0];
  const cmp = state.s2.comparison !== null ? topic.comparisons[state.s2.comparison] : topic.comparisons[0];
  const met = state.s2.metric !== null ? topic.metrics[state.s2.metric] : topic.metrics[0];
  const question = `针对「${obj}」，比起「${cmp}」，有没有办法把「${met}」做得更好？`;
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
  cta.textContent = stageDone(2) ? '带着第 2 关定好的问题去搜文献 ↗' : '带着示例问题去搜文献 ↗';

  if (doneCount === 5) {
    badge.textContent = '🎉 已完成 5 / 5 关';
    title.textContent = '5 关全通啦，进工作台开干吧';
    desc.textContent = `你的研究问题已经定好：「${explore.question}」——现在就能直接拿去搜真实文献，或者去阅读空间试读双语示例、看实验卡片。`;
  } else if (doneCount >= 3) {
    badge.textContent = `已完成 ${doneCount} / 5 关`;
    title.textContent = '已经可以进工作台上手了';
    desc.textContent = '可以继续把剩下的关刷完，也可以随时带着刚才定好的问题去搜文献，或者去阅读空间练练手。';
  } else {
    badge.textContent = `已完成 ${doneCount} / 5 关`;
    title.textContent = '做完任意一关，就能进工作台上手了';
    desc.textContent = '可以直接带着第 2 关定好的问题去搜真实文献，也可以先到阅读空间试读双语示例、体验实验卡片。';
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
      ${picked ? `<div class="scenario-feedback ${isRight ? 'is-right' : 'is-wrong'}"><strong>${isRight ? `✓ 选对了（${esc(item.resultLabel)}）：` : `△ 其实是「${esc(item.resultLabel)}」：`}</strong>${esc(item.explain)}</div>` : ''}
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
  ).join('') + `<button type="button" class="topic-tab topic-tab-custom" data-topic-id="custom" aria-pressed="${isCustom}"><small>自己想一个</small><span>+ 填我自己的想法</span></button>`;

  const stepsHost = document.getElementById('workshop-steps');
  if (isCustom) {
    const c = state.s2.custom;
    stepsHost.innerHTML = `
      <div class="workshop-dim custom-dim">
        <h3>① 先圈范围：具体研究哪一类？</h3>
        <label class="custom-field"><span>一开始的宽泛想法</span><input type="text" data-custom-field="raw" maxlength="100" value="${esc(c.raw)}" placeholder="例如：校园外卖高峰期怎么送得更快？"></label>
        <label class="custom-field"><span>具体研究对象 / 场景 *</span><input type="text" data-custom-field="object" maxlength="100" value="${esc(c.object)}" placeholder="例如：大学校园午高峰 11:30–12:30 宿舍区订单"></label>
      </div>
      <div class="workshop-dim custom-dim">
        <h3>② 找个对手：跟谁比才算厉害？</h3>
        <label class="custom-field"><span>你要和谁比 *</span><input type="text" data-custom-field="comparison" maxlength="100" value="${esc(c.comparison)}" placeholder="例如：先来先服务的就近派单规则"></label>
        <label class="custom-field"><span>检索关键词（中/英文）</span><input type="text" data-custom-field="query" maxlength="120" value="${esc(c.query)}" placeholder="例如：campus food delivery routing peak hour"></label>
      </div>
      <div class="workshop-dim custom-dim">
        <h3>③ 定把尺子：怎么才算赢？</h3>
        <label class="custom-field"><span>用什么指标判断好坏 *</span><input type="text" data-custom-field="metric" maxlength="100" value="${esc(c.metric)}" placeholder="例如：平均配送时长与超时订单比例"></label>
        <p class="custom-tip">填完带 * 的 3 项，下面就会自动拼成一个能拿去搜论文的研究问题。</p>
      </div>
    `;
  } else {
    const dims = [
      { key: 'object', title: '① 先圈范围：具体研究哪一类？', items: topic.objects },
      { key: 'comparison', title: '② 找个对手：跟谁比才算厉害？', items: topic.comparisons },
      { key: 'metric', title: '③ 定把尺子：怎么才算赢？', items: topic.metrics }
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
  const rawText = isCustom ? (state.s2.custom.raw.trim() || '我自己想的研究想法') : topic.raw;
  const objVal = isCustom ? state.s2.custom.object.trim() : (state.s2.object !== null ? topic.objects[state.s2.object] : '');
  const cmpVal = isCustom ? state.s2.custom.comparison.trim() : (state.s2.comparison !== null ? topic.comparisons[state.s2.comparison] : '');
  const metVal = isCustom ? state.s2.custom.metric.trim() : (state.s2.metric !== null ? topic.metrics[state.s2.metric] : '');

  const objHtml = objVal ? `<span class="q-hl">${esc(objVal)}</span>` : `<span class="q-placeholder">待选范围</span>`;
  const cmpHtml = cmpVal ? `<span class="q-hl">${esc(cmpVal)}</span>` : `<span class="q-placeholder">待选对手</span>`;
  const metHtml = metVal ? `<span class="q-hl">${esc(metVal)}</span>` : `<span class="q-placeholder">待选尺子</span>`;
  const remaining = [objVal, cmpVal, metVal].filter(v => !v).length;

  const explore = buildExploreLink();
  document.getElementById('workshop-preview').innerHTML = `
    <div class="quality-pills" aria-label="定题完整性检查">
      <span class="quality-pill ${objVal ? 'ok' : ''}">${objVal ? '✓' : '○'} 范围清楚了</span>
      <span class="quality-pill ${cmpVal ? 'ok' : ''}">${cmpVal ? '✓' : '○'} 对手选好了</span>
      <span class="quality-pill ${metVal ? 'ok' : ''}">${metVal ? '✓' : '○'} 尺子定好了</span>
    </div>
    <div class="evolution-row">
      <div class="evolution-box">
        <small>一开始的宽泛想法</small>
        <p>“${esc(rawText)}”</p>
      </div>
      <div class="evolution-arrow" aria-hidden="true">→</div>
      <div class="evolution-box">
        <small>收窄后的研究问题${remaining === 0 ? ' · 已定好 ✓' : `（还差 ${remaining} 步）`}</small>
        <p>针对 ${objHtml}，比起 ${cmpHtml}，有没有办法把 ${metHtml} 做得更好？</p>
      </div>
    </div>
    <div class="preview-foot">
      <div class="preview-query">可以直接搜这些英文词：<code>${esc(explore.query)}</code></div>
      <div class="preview-actions">
        <a class="primary-button" href="${esc(explore.href)}">拿这个问题去搜论文 ↗</a>
        ${stageDone(2) ? '<a class="outline-button" href="#stage-3">下一关 · 怎么速读英文论文 ↓</a>' : ''}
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
    <div class="detail-row"><strong>重点看啥</strong>${esc(active.focus)}</div>
    <div class="detail-row ai-tip"><strong>AI 可以帮你干的</strong>${esc(active.aiHelp)}</div>
    <div class="detail-row pitfall"><strong>千万别偷懒的地方</strong>${esc(active.pitfall)}</div>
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
    ? `当前任务：点出说明【${nextStep.label}】的那一句（${matched.length} / 3）`
    : '3 个重点全找对啦（3 / 3）。';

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
    ? '几乎打平（19.15℃ 左右是两者的分界点）'
    : errA < errB
      ? `这一天方法 A（照搬昨天）更准，少偏了 ${(errB - errA).toFixed(1)}℃`
      : `这一天方法 B（三天平均）更准，少偏了 ${(errA - errB).toFixed(1)}℃`;
  return `如果明天实测 ${obs}℃：方法 A 差 ${errA.toFixed(1)}℃，方法 B 差 ${errB.toFixed(1)}℃ → ${winner}。`;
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
          aVal: '平均差 2.8℃', aWidth: 70, bVal: '平均差 2.1℃', bWidth: 52,
          note: '拉长到 30 天看，三天平均（2.1℃）反而比照搬昨天（2.8℃）稳得多。只盯着某一天下结论，很容易把碰巧蒙对当成真规律。'
        }
      : {
          aVal: '差了 2.0℃（|17 − 15|）', aWidth: 32, bVal: '差了 6.3℃（|21.3 − 15|）', bWidth: 96,
          note: '单看降温这一天，照搬昨天确实更接近。点一下旁边的「看连续 30 天平均」，或者拉动下面的滑块，看看换个温度结果会不会反过来。'
        };
    reveal.innerHTML = `
      <div class="weather-toggle-row">
        <button type="button" class="outline-button" data-weather-view="one" aria-pressed="${!isThirty}">只看这一天</button>
        <button type="button" class="outline-button" data-weather-view="thirty" aria-pressed="${isThirty}">看连续 30 天平均</button>
      </div>
      <div class="bar-chart">
        <div class="bar-row">
          <div class="bar-label"><span>方法 A（照搬昨天）</span><span>${esc(data.aVal)}</span></div>
          <div class="bar-track"><div class="bar-fill" data-bar="a"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-label"><span>方法 B（三天平均）</span><span>${esc(data.bVal)}</span></div>
          <div class="bar-track"><div class="bar-fill alt" data-bar="b"></div></div>
        </div>
      </div>
      <p class="weather-takeaway">${esc(data.note)}</p>
      <div class="weather-slider-box">
        <label for="weather-slider"><span>拖动滑块改一下明天实测气温，看看谁赢：</span><strong id="weather-slider-val">${state.s4.sliderTemp}℃</strong></label>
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
      ${clicked ? `<span class="bug-note"><strong>${item.isBug ? `🚨 抓到了：${esc(item.bugName)}。` : '✓ 没毛病。'}</strong>${esc(item.note)}</span>` : ''}
    </button>`;
  }).join('');

  const summary = document.getElementById('bug-summary');
  summary.textContent = foundBugs === 2
    ? '2 处硬伤全部找出（数据泄漏、缺少公平基线）。以后读论文看实验表，先拿这两条过一遍，能避开一大半坑。'
    : foundBugs === 1
      ? '已找出 1 / 2 处硬伤（还有 1 处，再看看数据划分和对比实验这两条）。'
      : '已找出 0 / 2 处硬伤（小提示：留意一下“测试集有没有偷跑进训练”以及“有没有跟简单方法做对比”）。';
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
        ? `<div class="glossary-body"><p><strong>说人话：</strong>${esc(item.plain)}</p><p><strong>举个例子：</strong>${esc(item.analogy)}</p></div>`
        : `<span class="glossary-hint">点开看人话解释和例子 ↓</span>`}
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
      feedback.textContent = sentence.role === 'background' && nextStep.role === 'problem' && sentence.wrongNote
        ? sentence.wrongNote
        : sentence.role === 'background'
          ? `这句只是交代大背景，不是【${nextStep.label}】哦。提示：${nextStep.hint}`
          : `还差一点：这一句不是【${nextStep.label}】。提示：${nextStep.hint}`;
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
      `【原本以为】${state.s5.template.t1.trim()}`,
      `【实际看到的证据】${state.s5.template.t2.trim()}`,
      `【下一步打算】${state.s5.template.t3.trim()}`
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
