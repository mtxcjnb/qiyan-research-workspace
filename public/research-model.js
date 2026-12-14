export const now = () => new Date().toISOString();
export const uid = prefix => `${prefix}-${globalThis.crypto.randomUUID()}`;
export const fieldLabels = {
  title: '方案名称', topic: '研究主题', question: '研究问题', hypothesis: '研究假设', variables: '自变量与因变量',
  controls: '对照条件', data: '数据来源与划分', metrics: '评价指标', steps: '实验步骤',
  resources: '设备、技能与预算', changeReason: '本次修改原因'
};
function isReferenceHeading(title) {
  return /^(?:(?:\d+(?:\.\d+)?[.、]?\s*)?(?:references|bibliography|acknowledg(?:e)?ments?|参考文献|致谢))\s*$/i.test(String(title || '').trim());
}

function isNumberedLine(line) {
  return /^\s*(?:\[\d+\]|\(?\d{1,3}\)?[.、)\s])/.test(line);
}

function matchNumberedHeading(line, nextLine, inReferences) {
  if (inReferences) return null;
  const match = line.match(/^\s*((?:[1-9]|1\d|20)(?:\.\d{1,2}){0,2}[.、]|(?:[1-9]|1\d|20)\.\d{1,2})\s+(.{2,45})$/);
  if (!match) return null;
  const title = match[2].trim();
  if (/[。；;，,？！?!:：.]$/.test(title)) return null;
  if (/\b(?:et\s+al|vol\.|pp\.|doi:|arxiv|https?:|proceedings|conference|journal|ieee|acm|springer|elsevier)\b|\(\d{4}\)|,\s*[A-Z]\./i.test(title)) return null;
  if (nextLine && isNumberedLine(nextLine)) return null;
  return `${match[1]} ${title}`.trim();
}

export function splitText(text) {
  const normalized = String(text).replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const lines = normalized.split('\n');
  const sections = [];
  let section = { id: 'section-1', title: '正文', text: '' };
  let inReferences = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nextLine = lines[i + 1] || '';
    const mdHeading = line.match(/^\s{0,3}#{1,3}\s+(.+)$/);
    const numberedTitle = mdHeading ? null : matchNumberedHeading(line, nextLine, inReferences);
    const headingTitle = mdHeading ? mdHeading[1].trim() : numberedTitle;
    if (headingTitle) {
      if (section.text.trim()) sections.push({ ...section, text: section.text.trim() });
      section = { id: `section-${sections.length + 1}`, title: headingTitle, text: '' };
      if (isReferenceHeading(headingTitle)) inReferences = true;
    } else {
      if (isReferenceHeading(line)) inReferences = true;
      section.text += line + '\n';
    }
  }
  if (section.text.trim()) sections.push({ ...section, text: section.text.trim() });
  return sections.length ? sections : [{ id: 'section-1', title: '正文', text: normalized }];
}

export function sampleDocument() {
  return {
    id: 'teaching-graph-01', title: '图上的邻居信息，是否总能帮助分类？', topic: '图神经网络',
    source: '启研原创教学示例 · 合成数据 · 非已发表论文', kind: 'teaching', createdAt: now(),
    sections: [
      { id: 'problem', title: '01 / 研究问题', text: '当节点特征受到噪声干扰时，利用邻居的信息能否提高节点分类的准确率？\n\n我们构造 8 个节点，真实标签为 [0,0,0,1,1,1,0,1]，一维特征为 [0.1,0.65,0.4,0.8,0.6,0.35,0.25,0.9]。节点 1 和 5 的特征与标签不一致。\n\n只看自身特征的基线：特征不小于 0.5 时预测为类别 1，否则预测为类别 0。这个例子用于理解信息聚合，不能代表真实图神经网络的性能。' },
      { id: 'method', title: '02 / 方法与假设', text: '把相同标签的节点连接起来，形成两个各有 4 个节点的组。对每个节点，计算邻居特征的均值。\n\n更新特征 = α × 自身特征 + (1 − α) × 邻居特征均值。本示例先令 α = 0.5，再用同一个 0.5 阈值分类。\n\n关键假设：邻居信息与节点标签相关。注意：本例使用真实标签构图，带有强烈的教学简化，真实实验不应使用测试标签构图，否则存在标签泄漏。' },
      { id: 'results', title: '03 / 表 1：对照与结果', text: '表 1（合成数据，8 个节点）\n方法                  正确数      准确率\n仅用自身特征          6 / 8       75.0%\n邻居均值混合 α=0.5    8 / 8       100.0%\n\n两个方法使用相同节点、特征和分类阈值。你可以在「实验分析」中查看 AI 对本示例实验设置、对照结果与局限性的自动拆解。\n\n该结果只说明在这个人为构造的同标签邻接结构中，邻居信息可纠正两处特征噪声。它没有证明真实任务中总能提升，也没有报告重复实验或置信区间。' },
      { id: 'limitations', title: '04 / 局限与替代解释', text: '作者在这份教学示例中明确指出：样本只有 8 个；图的边依赖真实标签；没有独立测试集；没有多次随机重复；没有与其他方法比较。\n\n潜在替代解释：性能提高可能主要来自人为设计的图结构，而不是聚合公式本身足够有效。这是待检验的解释，不是已经验证的结论。\n\n读者可以提出：如果邻居标签不相似，平均邻居特征是否反而引入噪声？什么样的划分和构图方式能避免标签泄漏？' },
      { id: 'future', title: '05 / 下一步研究', text: '可尝试在不使用测试标签构图的真实公开数据上，固定训练/验证/测试划分，比较仅用特征的模型与引入邻居信息的模型。\n\n设计自变量：跨类别边的比例，或混合权重 α。保持数据划分、训练预算和指标一致，加入打乱边的对照，多次运行并报告均值和离散程度。\n\n先用小规模合成数据检查实现，再讨论真实任务、数据许可、计算资源和时间预算。' }
    ]
  };
}

export function newExperiment(seed = {}) {
  return { id: uid('experiment'), createdAt: now(), updatedAt: now(), form: { title: '', question: '', hypothesis: '', variables: '', controls: '', data: '', metrics: '', steps: '', resources: '', changeReason: '', ...seed },
    versions: [], related: [], relatedScope: '', assessment: null, code: '', codeTask: 'graph', codePrompt: '', runs: [] };
}
export function demoExperiment() {
  return newExperiment({ title: '邻居信息在什么条件下有帮助？', question: '随着跨类别边比例升高，邻居聚合相对仅用节点特征的优势是否会降低？',
    hypothesis: '当邻居标签不相似时，混合邻居信息可能降低准确率；需要通过对照和重复实验检验。', variables: '自变量：跨类别边比例和混合权重 α；因变量：准确率、Macro-F1；控制节点数与噪声强度。',
    controls: '仅用自身特征的基线、固定原图聚合、打乱边对照；保持阈值、数据划分和预算一致。', data: '先使用 8 节点教学合成数据检查实现，再选择许可允许的公开节点分类数据。测试标签不参与构图；固定训练/验证/测试划分。',
    metrics: '准确率、Macro-F1；每组条件重复 5 次，报告均值与标准差。', steps: '1. 检查数据与图结构\n2. 固定划分并记录随机种子\n3. 运行基线与邻居聚合\n4. 改变跨类别边比例与 α\n5. 比较误分类样本与资源消耗',
    resources: '已有个人电脑，Python 基础；先运行小规模 CPU 实验；预算 0—100 元，上限取决于真实数据规模。', changeReason: '初始方案：从阅读中的标签泄漏与适用条件问题出发。' });
}
export function versionDiff(before, after) {
  return Object.entries(fieldLabels).filter(([key]) => key !== 'changeReason' && (before?.[key] || '') !== (after?.[key] || '')).map(([key, label]) => ({ key, label, before: before?.[key] || '（未填写）', after: after?.[key] || '（未填写）' }));
}
export function saveExperimentVersion(experiment) {
  const previous = experiment.versions.at(-1);
  const changes = versionDiff(previous?.form, experiment.form);
  if (previous && !changes.length) return null;
  const version = { id: uid('version'), number: experiment.versions.length + 1, at: now(), form: structuredClone(experiment.form), changes };
  experiment.versions.push(version); experiment.updatedAt = now(); return version;
}
export function newGrowthRecord(data) {
  return { id: uid('growth'), at: now(), title: '新的思考', type: 'reflection', topic: '', initial: '', question: '', revised: '', evidence: '', unresolved: '', include: true, ...data };
}
export function buildReport(records, topic = '全部主题') {
  const selected = records.filter(r => r.include && (topic === '全部主题' || r.topic === topic));
  const list = (items, fallback) => items.length ? items.map(s => `- ${s}`).join('\n') : fallback;
  const concise = (text, limit = 300) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, limit);
  const grouped = (items, getText) => {
    const groups = new Map();
    for (const record of items) {
      const text = concise(getText(record), 500); if (!text) continue;
      if (!groups.has(text)) groups.set(text, []); groups.get(text).push(record.id);
    }
    return [...groups].map(([text, ids]) => `${text}〔记录 ${ids.join('、')}〕`);
  };
  const topics = [...new Set(selected.map(r => r.topic).filter(Boolean))];
  const changes = selected.filter(r => r.initial && r.revised && r.initial !== r.revised);
  const difficulties = grouped(selected.filter(r => r.type === 'experiment' && r.initial || r.type === 'reflection' && /困难|解决|调试|修复|失败/.test(r.evidence || '')), r => `${r.title}：${concise(r.evidence || r.revised)}`);
  const runs = selected.filter(r => r.type === 'code');
  if (runs.length) {
    const failures = runs.filter(r => /运行失败/.test(r.title)).length;
    difficulties.push(`代码实验有 ${runs.length - failures} 次完成、${failures} 次失败或停止。结果仅对应各次保存的代码与输入；报错和输出保留在原始运行快照中，不能仅凭后续成功认定所有问题已解决。〔记录 ${runs.map(r => r.id).join('、')}〕`);
  }
  return `# 启研 · 科研学习反思报告\n\n本报告基于你选择的 ${selected.length} 条实际记录整理，未调用真实 AI，不评定科研能力。重复问题已合并，完整交互与运行输出见原始记录。\n\n## 1. 本阶段探索了什么\n\n${list(topics, '尚未选择带研究主题的记录。')}\n\n## 2. 提出了哪些关键问题\n\n${list(grouped(selected.filter(r => r.question && r.type !== 'code'), r => r.question), '暂无关键问题记录，可在阅读或反思中补充。')}\n\n## 3. 哪些理解发生了变化，依据是什么\n\n${list(changes.map(r => `最初：${concise(r.initial)}\n  修正：${concise(r.revised)}\n  依据：${concise(r.evidence) || '尚未填写，需要补充判断依据。'}〔记录 ${r.id}〕`), '暂未记录明确的认识修正；不根据操作次数推断成长。')}\n\n## 4. 遇到了哪些困难，如何解决\n\n${list(difficulties, '暂无明确的困难与解决过程记录，可主动补充反思。')}\n\n## 5. 哪些问题仍待继续探索\n\n${list(grouped(selected.filter(r => r.unresolved), r => r.unresolved), '尚未填写待解决问题；这不表示所有问题都已解决。')}\n\n## 6. 下一阶段可以尝试什么\n\n${selected.length ? '优先验证上面仍未解决的问题；回到原论文或实验分析检查依据，并在下一次记录中注明哪些认识发生了变化。' : '先完成一篇论文的 AI 精读与实验分析，或新增一条自己的反思。'}\n\n## 原始记录索引\n\n${list(selected.map(r => `${r.id} · ${r.title} · ${r.at} · ${r.source?.label || '手动反思'}（${r.source?.page || 'growth'}）`), '无。')}\n`;
}
