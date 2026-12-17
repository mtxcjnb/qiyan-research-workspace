/**
 * 学科研究方向第四级（叶子节点）静态科研降维详情卡片映射表。
 *
 * 批量新增卡片方式：
 * 1. 在 public/data/discipline-atlas.json 中找到目标四级节点的 `id`（例如 "cs-1-1-1"）；
 * 2. 在下方 RESEARCH_CARDS 对象中以该 nodeId 为键追加一条符合结构的记录；
 * 3. 同一卡片中 researchStyle 各 percentage 之和应为 100；
 * 4. media 中暂未收录真实外链的条目请保持 url: ''，前端会自动显示“资源收录中”占位态。
 */

export const RESEARCH_CARDS = {
  'cs-1-1-1': {
    nodeId: 'cs-1-1-1',
    title: '算子开发与内核优化',
    englishTitle: 'Kernel Optimization',
    breadcrumb: ['计算机科学', '人工智能与机器学习', 'AI 基础设施'],
    analogy: '大模型运行就像厨师按菜谱做菜，算子开发就是帮厨师把“切菜、起锅、翻炒”合并成一步，通过榨干 GPU 显卡的硬件极限，让大模型生成速度翻倍、显存占用减半。',
    workflow: {
      input: 'PyTorch 等框架里写好的深度学习模型代码',
      action: '用 C++ / CUDA / Triton 重写底层计算逻辑，精细控制 GPU 显存读写与线程调度',
      output: '速度提升 2–5 倍的高性能自定义算子库（如 FlashAttention）'
    },
    researchStyle: [
      { label: '底层系统工程', percentage: 75 },
      { label: '硬件架构分析', percentage: 20 },
      { label: '数学公式推导', percentage: 5 }
    ],
    media: [
      {
        type: 'video',
        title: '观看 3 分钟动画：FlashAttention 是如何减少显卡显存搬运的？',
        url: '',
        tag: '3 分钟科普'
      },
      {
        type: 'demo',
        title: '在线体验：在 Colab 中用 30 行 Triton 代码写一个加速版 Softmax',
        url: '',
        tag: 'Colab 体验'
      }
    ],
    threshold: {
      prerequisites: ['C/C++ 编程基础', '计算机组成原理（理解缓存、线程与内存层级）'],
      hardwareLevel: 3,
      hardwareNote: '单张消费级 NVIDIA 显卡即可入门，无需百卡集群',
      topVenues: ['MLSys', 'OSDI', 'SOSP', 'ASPLOS']
    }
  },

  'cs-1-2-3': {
    nodeId: 'cs-1-2-3',
    title: '检索增强生成与长上下文',
    englishTitle: 'RAG & Long-Context',
    breadcrumb: ['计算机科学', '人工智能与机器学习', '自然语言处理与大语言模型'],
    analogy: '大模型本身像闭卷考试，容易记混细节；RAG 和长上下文就像允许它带一本可快速翻查的参考书进考场，先准确定位关键段落再作答，大幅降低胡编乱造的概率。',
    workflow: {
      input: '领域文档库（论文、百科、代码仓）与用户的复杂多跳问题',
      action: '设计文档切分、稠密/图结构检索与重排序流程，或改进长序列位置编码与注意力压缩策略',
      output: '答案带原文依据、事实准确率更高且推理开销可控的检索问答系统'
    },
    researchStyle: [
      { label: '实验设计与评测', percentage: 45 },
      { label: '系统工程与检索管线', percentage: 35 },
      { label: '模型与算法改进', percentage: 20 }
    ],
    media: [
      {
        type: 'video',
        title: '动画拆解：普通向量 RAG 与 GraphRAG 在多跳问答上的差别',
        url: '',
        tag: '原理动画'
      },
      {
        type: 'demo',
        title: '动手实验：对比 BM25、向量检索与 Reranker 在学术问答集上的召回率',
        url: '',
        tag: '评测 Notebook'
      }
    ],
    threshold: {
      prerequisites: ['Python 编程', '信息检索与向量相似度基础', 'PyTorch / HuggingFace 基本用法'],
      hardwareLevel: 2,
      hardwareNote: '可用公开 API 或单张 16GB/24GB 显卡跑中小规模模型验证',
      topVenues: ['ACL', 'EMNLP', 'SIGIR', 'NeurIPS']
    }
  },

  'cs-1-4-1': {
    nodeId: 'cs-1-4-1',
    title: '视觉-语言-动作模型',
    englishTitle: 'Vision-Language-Action Models (VLA)',
    breadcrumb: ['计算机科学', '人工智能与机器学习', '具身智能与机器人学习'],
    analogy: '传统机器人像按固定剧本跳舞，换个桌子就抓空；VLA 模型让机器人像人一样先看清桌面、听懂“把杯子放到托盘里”，再直接输出机械臂每一步该怎么动。',
    workflow: {
      input: '摄像头采集的实时画面、自然语言任务指令，以及人类遥操作示范轨迹数据',
      action: '在多模态大模型底座上接入动作解码头（离散 Token 或扩散策略），微调并评估跨场景泛化能力',
      output: '能在新物体、新摆放位置下完成抓取、折叠等任务的端到端控制策略'
    },
    researchStyle: [
      { label: '多模态模型训练', percentage: 45 },
      { label: '仿真与真机实验', percentage: 40 },
      { label: '控制与几何基础', percentage: 15 }
    ],
    media: [
      {
        type: 'video',
        title: '演示对比：从单任务模仿学习到通用 VLA 模型的跨桌面泛化',
        url: '',
        tag: '演示视频'
      },
      {
        type: 'demo',
        title: '仿真上手：在开源机械臂仿真环境中运行预训练 VLA 策略',
        url: '',
        tag: '仿真体验'
      }
    ],
    threshold: {
      prerequisites: ['Python 与 PyTorch', '深度学习与视觉-语言模型基础', '基础线性代数与三维坐标变换'],
      hardwareLevel: 4,
      hardwareNote: '仿真验证需中高端 GPU；真机实验通常依赖课题组机械臂平台',
      topVenues: ['RSS', 'CoRL', 'ICRA', 'CVPR']
    }
  }
};

export function getResearchCard(nodeId) {
  if (!nodeId || !Object.hasOwn(RESEARCH_CARDS, nodeId)) return null;
  return RESEARCH_CARDS[nodeId];
}

export function hasResearchCard(nodeId) {
  return Boolean(nodeId && Object.hasOwn(RESEARCH_CARDS, nodeId));
}
