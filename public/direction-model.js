// Teaching examples selected by the project. Links are starting points for reading.
const references = {
  rec: ['Toward the Next Generation of Recommender Systems', 'https://doi.org/10.1109/TKDE.2005.99', '先读引言，比较协同过滤和基于内容的推荐。'],
  graph: ['A Comprehensive Survey on Graph Neural Networks', 'https://doi.org/10.1109/TNNLS.2020.2978386', '用综述中的定义辨认节点、边与信息聚合。'],
  text: ['Speech and Language Processing', 'https://web.stanford.edu/~jurafsky/slp3/', '从教材目录找词向量和文本分类的基础概念。'],
  retrieval: ['The Probabilistic Relevance Framework: BM25 and Beyond', 'https://doi.org/10.1561/1500000019', '从概览理解 BM25 如何用词频排序。'],
  sentence: ['Sentence-BERT', 'https://aclanthology.org/D19-1410/', '对照方法与实验，看作者如何比较句子表示。'],
  explain: ['Explainable Recommendation: A Survey and New Perspectives', 'https://doi.org/10.1561/1500000066', '先看解释类型，再查用户评价是怎样收集的。']
};
export const fields = {
  rec: {name:'推荐系统', tags:'推荐 视频 音乐 电商 购物 首页 内容 算法 个性化', object:'人与内容之间的偏好', issue:'为什么两个人看到的首页不同？', example:'比较热门歌曲榜与个性化歌单。', concept:'交互记录是一次点击、收听或评分。', ref:'rec'},
  text: {name:'语言与文本', tags:'语言 文字 文本 写作 搜索 问答 中文 外语 语文 翻译 评论', object:'文字如何表达含义', issue:'说法不一样，意思也能相近吗？', example:'找出两个问法不同的相似课程问题。', concept:'文本表示把句子转换成可比较的数值。', ref:'text'},
  graph: {name:'图机器学习', tags:'图论 图机器学习 图神经 网络 关系 社交 图结构 邻居 离散数学', object:'由节点和连线组成的关系', issue:'邻居的信息什么时候有帮助？', example:'根据论文间的引用关系判断论文类别。', concept:'节点表示研究对象，边表示关系。', ref:'graph'},
  search: {name:'信息检索', tags:'搜索 检索 排序 资料 图书馆 论文 查找 关键词', object:'问题与资料之间的相关性', issue:'为什么某条资料排在前面？', example:'比较课程资料库里两种搜索方式。', concept:'基线是用于比较的简单做法。', ref:'retrieval'}
};
export const directions = {
  neighbor: {name:'基于邻居的推荐', fields:['rec','graph'], problem:'相似用户喜欢的内容能否帮助推荐？', method:'比较邻居投票与热门榜。', need:'匿名交互记录、相似度概念', baseline:'热门榜', data:'公开评分数据或获准使用的匿名交互', zh:'协同过滤', en:'collaborative filtering', synonym:'neighborhood recommender', ref:'rec'},
  why: {name:'推荐解释', fields:['rec'], problem:'用户能否理解推荐理由？', method:'对比展示和隐藏理由的界面。', need:'同意参与的用户反馈、基本问卷设计', baseline:'无解释的同一列表', data:'同一列表的两种展示条件', zh:'可解释推荐', en:'explainable recommendation', synonym:'recommendation explanation', ref:'explain'},
  semantic: {name:'句子相似与语义检索', fields:['text','search','rec'], problem:'换一种问法还能找到相同内容吗？', method:'比较词面匹配和句向量。', need:'问句对、相关性标注', baseline:'关键词匹配', data:'带相关性标注的问句和资料', zh:'语义相似度', en:'semantic similarity', synonym:'sentence embeddings', ref:'sentence'},
  depth: {name:'图神经网络中的信息传播', fields:['graph'], problem:'增加传播层数会怎样改变节点表示？', method:'固定划分，只改变层数，观察表示和分类表现。', need:'图数据、节点特征与训练测试划分', baseline:'固定的一层模型', data:'带类别标注的引文图', zh:'图神经网络 信息传播', en:'graph neural networks message passing', synonym:'graph convolution oversmoothing', ref:'graph'},
  rank: {name:'词频与结果排序', fields:['text','search'], problem:'常见词会影响检索结果的顺序吗？', method:'比较简单词频排序和 BM25。', need:'文档集合、若干查询及人工相关性判断', baseline:'简单词频排序', data:'带查询和相关性判断的小型文档集', zh:'词频 检索排序', en:'term frequency retrieval ranking', synonym:'BM25 document retrieval', ref:'retrieval'}
};
export const reference = key => references[key];
export function matchFields(interest) {
  const text = interest.toLowerCase().trim();
  return Object.keys(fields).filter(key => fields[key].tags.split(' ').some(word => text.includes(word)));
}
export function available(field) {
  return Object.keys(directions).filter(key => directions[key].fields.includes(field));
}
export const blankDraft = () => ({step:1, interest:'', field:'', chosen:[], custom:'', object:'', scene:'', comparison:'', period:'', data:'', skills:'', question:'', zh:'', en:'', synonyms:'', query:''});
export function directionOptions(draft) {
  if (draft.field === 'suggested') return (draft.suggestion?.options || []).map((option,i) => ['option-'+i, option]);
  return available(draft.field).map(id => [id, directions[id]]);
}
export function selectedDirections(draft) {
  const options = new Map(directionOptions(draft));
  return draft.chosen.map(id => options.get(id)).filter(Boolean);
}
export function ideas(draft) {
  const selected = selectedDirections(draft);
  const subject = draft.object || draft.custom || draft.interest || fields[draft.field]?.name || '选定对象';
  const scene = draft.scene ? '在' + draft.scene + '中，' : '';
  const context = [draft.period && '时间限定为' + draft.period, draft.data && '使用' + draft.data].filter(Boolean).join('，');
  const candidates = selected.map(d => ({
    text: scene + '针对' + subject + '，' + (context ? context + '时，' : '') + '与' + (draft.comparison || d.baseline) + '相比，' + d.problem,
    why:'固定研究对象和比较条件，用一个可观察的问题限定「' + d.name + '」。'
  }));
  if (!selected.length) candidates.push({text:scene+'针对'+subject+'，'+(context ? context+'时，' : '')+'与'+(draft.comparison || '选定的对照条件')+'相比，能观察到什么差异？',why:'这是待改写的提问框架，需要自己补充观察指标和资料来源。'});
  candidates.push({text:scene+'关于'+subject+'，已有研究怎样选取'+(draft.comparison || selected[0]?.baseline || '比较对象')+'，使用了哪些数据与评价指标？',why:'先做文献调查，把任务缩小到核对对照条件、数据和评价指标。'});
  return candidates;
}
export function terms(draft) {
  const selected = selectedDirections(draft);
  return {zh:selected.map(d => d.zh).filter(Boolean).join('；') || draft.custom || draft.interest, en:selected.map(d => d.en).filter(Boolean).join(' '), synonyms:selected.map(d => d.synonym).filter(Boolean).join('；')};
}
export function describe(draft) {
  return [draft.suggestion?.field || fields[draft.field]?.name, ...selectedDirections(draft).map(d => d.name), draft.custom].filter(Boolean).join(' / ') || draft.interest || '未命名兴趣';
}
