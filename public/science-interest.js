// Keep the student's wording for display. Only expand the model request.
const alias = /(?<![a-z0-9])(?:ai\s*4\s*s|(?:ai|artificial intelligence)\s+for\s+science)(?![a-z0-9])|人工智能驱动的科学研究|人工智能赋能科学研究/i;
export const scienceLenses = { overview:'先看全貌，比较不同科学应用', weather:'只看天气预报', materials:'只看材料性质预测' };
const vocabulary = {
  weather: /天气|气象|气温|降[雨水]|风速|大气|气压|风场|weather|meteorolog|precipitation|rainfall|air temperature/i,
  materials: /材料|晶[体格]|导[电热]|带隙|合金|硬度|弹性模量|material|crystal|band\s?gap|alloy|conductivity/i
};
export function scienceScope(input, lens='overview') {
  const interest=input.normalize('NFKC').trim();
  const match=interest.match(alias);
  if (!match) return null;
  if (/ai\s+for\s+(?!science\b)[a-z]+/i.test(interest)) return null;
  const bare=interest.toLowerCase()===match[0].toLowerCase();
  const qualifier=interest.replace(match[0],'').replace(/^[\s:：·/，,]*(?:在|用于|应用于)?\s*|(?:中的应用|的应用|方向)\s*$/g,'').trim();
  const explicit=/^(?:天气预报|气象预报|weather forecasting)$/i.test(qualifier) ? 'weather'
    : /^(?:材料性质预测|材料性能预测|materials? property prediction)$/i.test(qualifier) ? 'materials' : 'custom';
  const key=bare ? (Object.hasOwn(scienceLenses,lens)?lens:'overview') : explicit;
  const label=bare ? scienceLenses[key] : interest;
  const task=key==='overview' ? '比较人工智能用观测或模拟数据预测科学量的不同应用。每个方向指出预测什么、AI做什么、以什么为比较基准。'
    : '只在以上范围内比较不同任务或方法，保留用户写明的对象和限制。每个方向用通俗的话写出科学问题和AI的作用。';
  const full=`AI for Science（人工智能用于科学研究）。兴趣：${interest}。范围：${bare?label:'以上完整描述'}。${task}`;
  return { bare, key, label, request:full.length<=200 ? full : interest };
}
export function scopedOptions(options, scope) {
  const pattern=vocabulary[scope.key];
  return pattern ? options.filter(o=>pattern.test(o.name+' '+o.problem)) : options;
}

// Editorial examples used only in demo mode. All four compare a predicted
// physical quantity with a measurement or reference under shared conditions.
const examples = {
  weather:[
    ['次日气温预测','历史气温能帮模型比“明天和今天一样热”预测得更准吗？','气象站的逐日温度记录','当天气温','air temperature forecasting machine learning'],
    ['降雨概率预测','用历史天气观测训练的模型，能比当地同期降雨频率更准确地预测降雨概率吗？','历史观测与降水记录','当地同期降雨频率','machine learning precipitation probability forecasting']
  ],
  materials:[
    ['晶体带隙预测','模型能根据晶体结构，比同类材料的平均值更准确地估计带隙吗？','公开晶体结构与带隙数据','同类材料的平均带隙','machine learning crystal band gap prediction'],
    ['材料导热率预测','模型能根据材料成分，比简单的线性模型更准确地估计导热率吗？','公开材料成分与导热率数据','线性回归预测','machine learning material thermal conductivity prediction']
  ]
};
export function demoScienceSuggestion(scope) {
  const rows=scope.key==='overview' ? [examples.weather[0],examples.materials[0]] : examples[scope.key];
  if (!rows) return null;
  return { field:'AI for Science（人工智能用于科学研究）', aiSource:{provider:'mock',isDemo:true}, options:rows.map(([name,problem,need,baseline,en])=>({
    name, problem, need, baseline, en, zh:name+' 机器学习', synonym:'',
    reason:`用${need}训练或评估预测模型，研究的任务是${name}。`,
    method:`在相同的测试数据上比较模型和“${baseline}”的预测误差。`
  })) };
}
