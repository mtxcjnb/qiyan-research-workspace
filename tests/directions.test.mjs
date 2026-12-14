import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankDraft, fields, directions, matchFields, available, terms, ideas, describe, reference } from '../public/direction-model.js';
import { scienceScope, demoScienceSuggestion, scopedOptions } from '../public/science-interest.js';

test('AI4S aliases preserve the selected comparison scope and respect qualified descriptions', () => {
  for (const name of ['AI4S','ai4s','ＡＩ４Ｓ','AI for Science','Artificial Intelligence for Science']) {
    const scope=scienceScope(name,'weather');
    assert.equal(scope.key,'weather');
    assert.match(scope.request,/只看天气预报/);
    const options=demoScienceSuggestion(scope).options;
    assert.equal(scopedOptions([...options,{name:'材料带隙预测',problem:'比较材料性能'}],scope).length,2);
  }
  assert.equal(scienceScope('AI4S 在材料性质预测中的应用').key,'materials');
  assert.equal(scienceScope('AI4S 在天文学中的应用','weather').key,'custom');
  assert.match(scienceScope('AI4S 在天文学中的应用','weather').request,/天文学/);
  assert.equal(scienceScope('AI4Security'),null);
  assert.equal(scienceScope('AI4S (AI for Security)'),null);
  assert.equal(scienceScope('图神经网络'),null);
});

test('a familiar interest suggests possible fields without assigning a default', () => {
  assert.deepEqual(matchFields('为什么总给我推荐类似的音乐'), ['rec']);
  assert.deepEqual(matchFields('潮位'), []);
  assert.equal(blankDraft().field, '');
});

test('shared directions are reachable from each curated field and cite reading material', () => {
  for (const [id, direction] of Object.entries(directions)) {
    for (const field of direction.fields) {
      assert.ok(fields[field]);
      assert.ok(available(field).includes(id));
    }
    const [title, url, readingPurpose] = reference(direction.ref);
    assert.ok(title && readingPurpose);
    assert.equal(new URL(url).protocol, 'https:');
  }
  assert.ok(available('text').includes('semantic') && available('search').includes('semantic'));
});

test('a guided question uses the chosen conditions and supports an alternative literature inquiry', () => {
  const draft = {...blankDraft(),field:'graph',chosen:['depth'],object:'引文图',data:'固定划分',comparison:'一层模型',scene:'节点分类',period:'本次训练'};
  const candidates = ideas(draft);
  for (const condition of [draft.object,draft.data,draft.comparison,draft.scene,draft.period]) assert.ok(candidates[0].text.includes(condition));
  assert.ok(candidates.length > 1);
  assert.ok(terms(draft).en.includes('message passing'));
  assert.ok(describe(draft).includes('信息传播'));
});

test('uncovered topics keep the user wording and leave unknown translations open', () => {
  const draft = {...blankDraft(),interest:'家附近的潮位',field:'custom',custom:'同一地点的潮位变化'};
  assert.deepEqual(available(draft.field),[]);
  assert.equal(terms(draft).zh, draft.custom);
  assert.equal(terms(draft).en,'');
  assert.ok(ideas(draft).every(candidate=>candidate.text.includes(draft.custom)));
});
