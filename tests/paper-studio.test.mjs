import test from 'node:test';
import assert from 'node:assert/strict';
import {textSections,evidenceCards,englishSample,sampleTranslations,sentences} from '../public/paper-content.js';
import {protectedLine,restoreTerms,brokenText} from '../public/paper-math.js';
import {modelTask} from '../lib/model-tasks.mjs';

test('empty parent headings and nested markdown headings retain navigation targets',()=>{
  const sections=textSections('# Methods\n## Model\n### Baseline\nWe compare two models.\n\nThe baseline uses eight nodes.');
  assert.deepEqual(sections.map(s=>s.level),[1,2,3]);
  const hit=evidenceCards({sections})[1];
  assert.equal(hit.sid,sections[2].id);
  assert.ok(sections[2].text.includes(hit.quote));
});
test('sample aligns to sentences and provider translations are validated before caching',async()=>{
  englishSample.sections.forEach((s,i)=>assert.equal(sentences(s.text).length,sampleTranslations[i].length));
  const data={lines:['Apples are red.','The baseline is blue.']};
  await assert.rejects(modelTask('paper.translate',data,{},async()=>'{"lines":["一句"]}'),{status:502});
  const out=await modelTask('paper.translate',data,{},async()=>'{"lines":["苹果是红色的。","基线是蓝色的。"]}');
  assert.equal(out.lines.length,2);
});
test('a mistranslated subscript or missing matrix cannot enter the translation cache',()=>{
  const {masked,terms}=protectedLine('Weights 𝑊₁ and 𝑊₂ have shapes [ℎ, 4ℎ] and [4ℎ, ℎ].');
  assert.equal(terms.length,4);assert.ok(masked.includes('[[M4]]'));
  assert.equal(restoreTerms('权重[[M1]]、[[M2]]的形状为[[M3]]和[[M4]]。',terms),'权重𝑊₁、𝑊₂的形状为[ℎ, 4ℎ]和[4ℎ, ℎ]。');
  assert.throws(()=>restoreTerms('[[M1]][[M2]][[M3]][[M3]]',terms));
  assert.throws(()=>restoreTerms('[[M1]][[M2]]',terms));assert.equal(brokenText('权重�'),true);
});
test('detailed experimental explanations resolve each individual point to evidence',async()=>{
  const sections=textSections('# Procedure\nWe compare the models using the same input.'),cards=evidenceCards({sections}).map(c=>c.name);
  const data={title:'Methods',edition:2,cards,sections};
  const point={sourceId:'E1',label:'选择相同输入',explanation:'保持输入不变，再比较模型。'};
  const invoke=()=>modelTask('paper.experiment',data,{},async()=>JSON.stringify({items:cards.map((_,i)=>({points:i===1?[point]:[]}))}));
  const result=await invoke();assert.equal(result.items[1].points[0].quote,sections[0].text);assert.deepEqual(result.items[3].points,[]);
  point.sourceId='absent';await assert.rejects(invoke(),{status:502});
});
test('analysis links only verified paragraph quotes; chat receives quoted passage and history',async()=>{
  const sections=textSections('# Method\nThis study compares two rules.');
  const data={title:'Demo',sections,cards:evidenceCards({sections}).slice(0,5).map(c=>c.name)};
  const item={sourceId:'E1',explanation:'两种规则作对照'};
  const get=()=>modelTask('paper.experiment',data,{},async()=>JSON.stringify({items:Array(5).fill(item)}));
  assert.equal((await get()).items[0].sid,'s0');item.sourceId='E999';
  await assert.rejects(get(),{status:502});
  const res=await modelTask('paper.chat',{context:'A baseline',history:[{role:'user',text:'Earlier'}],quote:'baseline',question:'why?'},{},async messages=>{
    assert.match(messages[1].content,/Earlier/);return '{"answer":"先确认对照条件。"}';
  });
  assert.ok(res.answer);
});
test('long multi-section paper stays within model budget and skips numbered references',async()=>{
  const longPara='We compare our algorithm against the strong baseline on benchmark dataset splits with accuracy metrics and Table 1 results, noting key limitations. '.repeat(25);
  const sections=[
    ...Array.from({length:40},(_,i)=>({id:'s'+i,title:`${i+1}. Section ${i+1}`,text:longPara,page:i+1})),
    {id:'sRef',title:'10. References',text:'[1] Ref paper about baseline dataset accuracy. '.repeat(400),page:41}
  ];
  const cards=evidenceCards({sections}).map(c=>c.name);
  let captured='';
  const res=await modelTask('paper.experiment',{title:'Long Paper',edition:2,cards,sections},{},async messages=>{
    captured=messages[1].content;
    return JSON.stringify({items:cards.map((_,i)=>({points:i===0?[{sourceId:'E1',label:'基线对比',explanation:'基于实验原文对比基线。'}]:[]}))});
  });
  assert.ok(captured.length<55000,'prompt payload should stay well under model budget');
  assert.ok(!captured.includes('sRef'),'numbered references section should be excluded');
  assert.equal(res.items[0].points.length,1);
});
