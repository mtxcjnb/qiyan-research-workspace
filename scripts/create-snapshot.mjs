import { mkdir, writeFile } from 'node:fs/promises';
const dois = [
  '10.1109/TNNLS.2020.2978386', '10.1016/j.aiopen.2021.01.001',
  '10.1109/TNN.2008.2005605', '10.1145/3292500.3330961',
  '10.1109/TNNLS.2023.3281716', '10.1016/j.ins.2021.12.077',
  '10.1007/s11280-021-00878-3', '10.1109/TNNLS.2022.3161030',
  '10.1145/3469379.3469387'
];
const items = [];
for (const doi of dois) {
  const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`Crossref ${response.status}: ${doi}`);
  const { message: x } = await response.json();
  items.push(Object.fromEntries(['DOI', 'title', 'author', 'published', 'type', 'URL', 'reference', 'container-title', 'score'].filter(k => k in x).map(k => [k, x[k]])));
  console.log(`${items.length}/${dois.length}: ${x.title[0]} (${x.reference?.length || 0} references)`);
}
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/gnn-snapshot.json', import.meta.url), JSON.stringify({
  query: '图神经网络', englishQuery: 'graph neural networks', fetchedAt: new Date().toISOString(),
  source: 'Crossref REST API', selection: '人工选取九篇图神经网络相关论文；引用关系来自 Crossref 原始参考文献 DOI，并非全领域统计。', items
}, null, 2));
