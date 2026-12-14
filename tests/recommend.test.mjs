import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeDoi, normalizeWorks, countCitations, recommend, topologicalSort, translateQuery } from '../lib/recommend.mjs';

const work = (doi, title, references = [], year = 2020) => ({ DOI: doi, title: [title], published: { 'date-parts': [[year]] }, reference: references.map(DOI => ({ DOI })) });
const fixture = [
  work('10.x/a', 'A survey', ['10.x/b', '10.x/b', '10.x/a']),
  work('10.x/b', 'A method', []),
  work('10.x/c', 'Another method', ['HTTPS://DOI.ORG/10.X/B']),
  work('10.x/d', 'An application', ['10.x/a', '10.x/b']),
  work('10.x/e', 'New method', ['10.x/a'], 2024),
  work('10.x/f', 'Old method', [], 2008)
];

test('DOI normalizes URL, prefix, whitespace and case', () => {
  assert.equal(normalizeDoi(' HTTPS://DOI.ORG/10.X/A '), '10.x/a');
  assert.equal(normalizeDoi('doi: 10.X/A'), '10.x/a');
});
test('normalization deduplicates candidate papers before frequency counting', () => {
  assert.equal(normalizeWorks([...fixture, fixture[0]]).length, 6);
});
test('frequency counts distinct source DOIs, ignores duplicate references and self references', () => {
  const counts = countCitations(normalizeWorks([...fixture, fixture[0]]));
  assert.deepEqual([...counts.get('10.x/b')], ['10.x/a', '10.x/c', '10.x/d']);
  assert.deepEqual([...counts.get('10.x/a')], ['10.x/d', '10.x/e']);
});
test('ranking is by local frequency and evidence matches displayed number', () => {
  const result = recommend(fixture, { count: 5 });
  assert.equal(result.papers[0].id, '10.x/b');
  assert.equal(result.papers[0].frequency, 3);
  for (const p of result.papers) assert.equal(p.sources.length, p.frequency);
  assert.equal(result.stats.recommended, 5);
  assert.ok(result.papers.some(p => p.type === 'survey'));
});
test('reading route is independent from frequency rank', () => {
  const result = recommend(fixture, { count: 5 });
  assert.equal(result.route.steps[0].id, '10.x/a');
  assert.notEqual(result.route.steps[0].id, result.papers[0].id);
  assert.equal(new Set(result.route.steps.map(s => s.id)).size, 5);
});
test('filters preserve the explicitly stated candidate counting scope', () => {
  const result = recommend(fixture, { from: '2021', to: '2026' });
  assert.equal(result.stats.candidates, 6);
  assert.equal(result.papers.length, 1);
  assert.equal(result.papers[0].id, '10.x/e');
  assert.ok(result.warnings.some(w => w.includes('不足')));
});
test('unknown years are excluded when date filters are active', () => {
  const unknown = { DOI: '10.x/unknown', title: ['Unknown'] };
  assert.equal(recommend([unknown], { from: 2000 }).papers.length, 0);
  assert.equal(recommend([unknown]).papers.length, 1);
});
test('missing reference DOI never becomes fabricated frequency', () => {
  const result = recommend([{ ...work('10.x/a', 'Example'), reference: [{ unstructured: 'not a DOI' }] }]);
  assert.equal(result.papers[0].frequency, 0);
  assert.equal(result.stats.sourcesWithReferences, 1);
  assert.equal(result.stats.sourcesWithDoiReferences, 0);
  assert.ok(result.warnings.length);
});
test('topological sort respects dependencies and reports cycles', () => {
  const nodes = [{ id: 'c' }, { id: 'b' }, { id: 'a' }];
  assert.deepEqual(topologicalSort(nodes, [['a', 'b'], ['b', 'c'], ['a', 'b']]).nodes.map(n => n.id), ['a', 'b', 'c']);
  assert.equal(topologicalSort(nodes, [['a', 'b'], ['b', 'a']]).hasCycle, true);
});
test('empty input and narrow types remain valid', () => {
  assert.equal(recommend([]).papers.length, 0);
  assert.equal(recommend(fixture, { type: 'survey' }).papers.length, 1);
});
test('known Chinese topics translate deterministically and custom queries remain intact', () => {
  assert.equal(translateQuery('图神经网络'), 'graph neural networks');
  assert.equal(translateQuery('a specific question'), 'a specific question');
  const atlasChineseTopics = [
    '自动几何定理证明', '叠层光伏', '暗能量观测', '数据驱动天气预报',
    '脑连接图谱', '自动化与职业任务', '智能辅导与迁移', '数字人文与古卷释读', '低资源语言记录'
  ];
  for (const topic of atlasChineseTopics) {
    const translated = translateQuery(topic);
    assert.notEqual(translated, topic, `missing English alias for ${topic}`);
    assert.match(translated, /^[A-Za-z0-9\s-]+$/, `expected English query for ${topic}, got ${translated}`);
  }
});
test('real snapshot produces verifiable sources and covers both review and research', async () => {
  const snapshot = JSON.parse(await readFile(new URL('../data/gnn-snapshot.json', import.meta.url), 'utf8'));
  const result = recommend(snapshot.items);
  assert.equal(result.stats.candidates, 9);
  assert.equal(result.papers.length, 8);
  assert.ok(result.papers.some(p => p.frequency > 0));
  assert.ok(result.papers.some(p => p.type === 'survey'));
  assert.ok(result.papers.some(p => p.type === 'method'));
  const ids = new Set(normalizeWorks(snapshot.items).map(p => p.id));
  for (const p of result.papers) {
    assert.equal(p.sources.length, p.frequency);
    for (const s of p.sources) assert.ok(ids.has(s.id));
  }
});
