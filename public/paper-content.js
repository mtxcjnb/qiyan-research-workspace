// Identifiers are local to a document. Paragraph and sentence order stays stable across views.
export function paragraphs(section) {
  return (section?.text || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
}
export function sentences(text) {
  if (typeof Intl.Segmenter === 'function') return Array.from(new Intl.Segmenter('en',{granularity:'sentence'}).segment(text), x => x.segment);
  return text.match(/[^.!?。！？]+[.!?。！？]*\s*|[.!?。！？]+/g) || [text];
}
export const english = text => (text.match(/[A-Za-z]{2,}/g)||[]).length >= 2 && (text.match(/\p{Script=Han}/gu)||[]).length < text.length * .12;
export function heading(line) {
  const s = String(line || '').trim();
  if (!s) return null;
  const md = s.match(/^(#{1,6})\s+(.+)/);
  if (md) return {level:md[1].length,title:md[2].trim()};
  if (s.length > 82) return null;
  if (/^(abstract|introduction|methods?|materials and methods|results?|discussion|references|conclusions?|acknowledg(?:e)?ments?|related work|background|evaluation|limitations?|appendix|摘要|引言|实验方法|实验结果|结论|参考文献)$/i.test(s)) return {level:1,title:s};
  // Match numbered section headings (e.g. "1 Introduction", "2.1 Baseline"), but NOT prose list items ("1. We propose...", "2) Decode-maximal...")
  const num = s.match(/^(\d+(?:\.\d+)*)(?:[.、]\s*|\s+)(\p{L}.*)$/u);
  if (num && !/[。；;!?,-]$/.test(s)) {
    const parts = num[1].split('.').map(Number);
    const validSecNum = parts[0] >= 1 && parts[0] <= 20 && parts.every(n => n >= 0 && n <= 30);
    const rest = num[2].trim();
    const words = rest.split(/\s+/);
    const endsDangling = /\b(?:a|an|the|to|of|in|on|for|with|by|and|or|into|onto|that|which|from|as|at|is|are|was|were|be|can|will|our|their)$/i.test(rest);
    const startsSentenceProse = /^(?:We|Our|This|That|These|Those|Here|It|They|First|Second|Third|Finally|Note)\s+[a-z]{2,}\b/.test(rest);
    const hasTrailingPeriodSentence = /\.$/.test(rest) && words.length >= 6;
    if (validSecNum && words.length <= 9 && !endsDangling && !startsSentenceProse && !hasTrailingPeriodSentence) {
      return {level:parts.length,title:s};
    }
  }
  return null;
}
export function textSections(text) {
  const list=[];
  let cur;
  for (const line of text.replace(/\r/g,'').trim().split('\n')) {
    const h=heading(line);
    if (h || !cur) { cur={id:'s'+list.length,...(h||{title:'正文',level:1}),text:''};list.push(cur); }
    if (!h) cur.text+=(cur.text?'\n':'')+line;
  }
  return list.map(s=>({...s,text:s.text.trim()}));
}
export const aspects=[
  {name:'研究问题',pattern:/研究问题|目的|旨在|we (?:study|investigate|aim)|objective|research question/i,tip:'作者想解释哪一种现象，或改善哪个结果？'},
  {name:'实验的基本步骤',pattern:/对照|基线|相比|比较|baseline|compar(?:e|ed|ison)|control group/i,tip:'沿着准备输入、运行方法、记录结果、对照解释的顺序，找作者实际做过的操作。'},
  {name:'数据集与工作负载',pattern:/数据集|准确率|样本|dataset|accuracy|metric|samples?|precision|recall/i,tip:'样本从哪里来？作者用真实记录还是合成输入，想模拟哪种使用场景？'},
  {name:'数据处理与控制条件',pattern:/preprocess|filter|split|trace|sampl|distribution|synthetic|controlled|划分|预处理|筛选|采样/i,tip:'从原始记录到实验输入，中间做了哪些处理？哪些条件保持相同？'},
  {name:'采用的方法与算法',pattern:/algorithm|policy|schedul|batching|mechanism|approach|模型|算法|策略/i,tip:'把一个输入代入作者的方法：先看什么、如何选择、最后输出什么？'},
  {name:'基线选择与公平性',pattern:/baseline|compar(?:e|ison)|state.of.the.art|against|ablation|基线|对照|消融/i,tip:'基线是拿来比较的已有方法。它代表哪种做法？双方是否使用相同输入和资源？'},
  {name:'评价指标与图表',pattern:/图\s*\d|表\s*\d|\b(?:fig(?:ure)?\.?|table)\s*[\dIVX]/i,tip:'先看图题、坐标和单位，再比较组别与误差范围。'},
  {name:'结论的边界',pattern:/局限|不确定|不能证明|仅|不能代表|未使用|limitation|uncertain|limited|cannot|only/i,tip:'哪些条件没有验证？哪些结论只适用于当前样本？'}
];
export function evidenceCards(doc) {
  const pool=doc.sections.flatMap(s=>paragraphs(s).map((p,i)=>({sid:s.id,i,p})));
  return aspects.map(({name,pattern,tip})=>{
    const hit=pool.find(x=>pattern.test(x.p));
    if(!hit)return {name,tip};
    const quote=sentences(hit.p).find(x=>pattern.test(x))?.trim() || hit.p;
    return {name,tip,sid:hit.sid,i:hit.i,quote:quote.slice(0,460)};
  });
}
export const englishSample={
 id:'studio-demo-en',kind:'teaching',title:'Can neighbours help classify a node?',source:'启研原创教学材料 · 预置中英对照 · 合成数据',topic:'图学习',
 sections:[
  {id:'intro',level:1,title:'1 Introduction',text:'We study whether neighbouring nodes can help classify a node when its own feature is noisy.'},
  {id:'method',level:1,title:'2 Methods',text:'We use eight nodes with binary labels. We connect nodes that share the same label.'},
  {id:'control',level:2,title:'2.1 Baseline',text:'The baseline uses only the feature of the target node. The comparison uses equal weights for the node and its neighbours.'},
  {id:'results',level:1,title:'3 Results',text:'Table 1 compares the two rules on the same eight nodes. Accuracy rises from six out of eight to eight out of eight.'},
  {id:'limits',level:2,title:'3.1 Limitations',text:'The graph uses the true labels to define its edges. This result cannot establish an advantage on new data.'}
 ]};
export const sampleTranslations=[
 ['我们研究当节点自身特征含有噪声时，邻居能否帮助判断它的类别。'],
 ['我们使用八个具有二元标签的节点。','我们将标签相同的节点连接起来。'],
 ['基线方法只使用目标节点自身的特征。','对照方法给节点自身与邻居的特征分配相同权重。'],
 ['表 1 在相同的八个节点上比较这两条分类规则。','正确分类的节点数从八个中的六个增加到八个。'],
 ['这张图使用真实标签确定节点之间的边。','这个结果无法证明该方法在新数据上仍有优势。']
];
