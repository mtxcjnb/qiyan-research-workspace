import {uid,now} from './research-model.js';
import {paragraphs,sentences,english,evidenceCards,textSections,englishSample,sampleTranslations} from './paper-content.js';
import {brokenText,protectedLine,restoreTerms,renderLatexHtml,renderDisplayLatex,isValidLatex} from './paper-math.js';
import {isAuthorOrAffiliationText} from './paper-layout.js';
import {figureHtml} from './paper-figure.js';
import {getPdf,layoutVersion,storePdf,storePaperData,parsePdf,paintPdf,paintCrops,pdfPageUrl} from './paper-pdf.js';
import {extractPaperReferences,linkifyInlineCitations,scholarFallbackLinks} from './paper-references.js';

export function createPaperStudio({state,session,docNow,bridge,save,rerender,addRecord,isHydrating=()=>false,removeDocument=()=>{}}) {
  const {esc,ai,toast,showDialog}=bridge;
  let legacy='', expanded=null, selection=null, outlineClosed=false, refsOpen=false, refsTab='all', refsQuery='', translator, fileJob=0;
  const working=new Set(), errors=new Map(), refCache=new WeakMap(), resolvedRefs=new Map();
  function refIndexFor(doc){
    if(!doc)return {references:[],byKey:new Map(),byNumber:new Map(),byAuthorYear:new Map()};
    const cached=refCache.get(doc);
    if(cached && cached.secCount===doc.sections.length && cached.layoutVersion===doc.layoutVersion)return cached.data;
    const data=extractPaperReferences(doc);
    refCache.set(doc,{secCount:doc.sections.length,layoutVersion:doc.layoutVersion,data});
    return data;
  }
  const safeHref=u=>{try{const p=new URL(u);return ['https:','http:'].includes(p.protocol)?esc(p.href):'#';}catch{return '#';}};
  const $=id=>document.getElementById(id);
  const btn=(act,text,attrs='')=>'<button type="button" class="ps-btn" data-ps="'+act+'" '+attrs+'>'+text+'</button>';
  const options=(doc)=>(state.documents.length?state.documents.map(d=>'<option value="'+esc(d.id)+'" '+(d.id===doc?.id?'selected':'')+'>'+esc(d.title)+'</option>').join(''):'<option value="" selected disabled>暂无已导入论文</option>')+
    (state.documents.some(d=>d.id===englishSample.id)?'':'<option value=":sample">试读英文双语示例</option>');
  function isSectionMode(doc){return Boolean(doc?.sections?.some(s=>s.isHeading));}
  function currentSection(doc){return doc.sections.find(s=>s.id===session(doc).sectionId)||doc.sections[0];}
  function onPage(doc,sec){
    if(!sec)return [];
    if(isSectionMode(doc)){
      // Show the entire logical section seamlessly (if it's an empty container heading, include its immediate child subsections)
      const list=[sec];
      const hasBody=Boolean(sec.text?.trim() || sec.leadText?.trim() || sec.visuals?.length || sec.footnotes?.length);
      if(!hasBody){
        const idx=doc.sections.indexOf(sec);
        for(let k=idx+1;k<doc.sections.length;k++){
          const child=doc.sections[k];
          if((child.level||1)<=(sec.level||1))break;
          list.push(child);
          if(child.text?.trim() || child.visuals?.length)break;
        }
      }
      return list;
    }
    return doc.hasPdf && sec.page ? doc.sections.filter(s=>s.page===sec.page) : [sec];
  }
  function isCurrent(doc,sec){
    return alive(doc,'reading') && onPage(doc,currentSection(doc)).includes(sec);
  }
  function pageSpanLabel(sec){
    if(!sec?.page)return '';
    const end=sec.endPage || sec.page;
    return end>sec.page ? `第 ${sec.page}–${end} 页` : `第 ${sec.page} 页`;
  }
  function pager(doc,sec){
    const sectionMode=isSectionMode(doc);
    if(sectionMode){
      const index=doc.sections.indexOf(sec)+1, total=doc.sections.length;
      const span=doc.hasPdf && sec.page ? ' · 原文'+pageSpanLabel(sec) : '';
      return '<nav class="ps-pager" aria-label="正文翻节">'+btn('previous','← 上一节',index<=1?'disabled':'')+
        '<span aria-live="polite">第 '+index+' / '+total+' 节'+span+'</span>'+btn('next','下一节 →',index>=total?'disabled':'')+'</nav>';
    }
    const pdf=doc.hasPdf && sec.page, unit=pdf?'页':'节';
    const index=pdf?sec.page:doc.sections.indexOf(sec)+1;
    const total=pdf?doc.sections.at(-1).page:doc.sections.length;
    return '<nav class="ps-pager" aria-label="正文翻页">'+btn('previous','← 上一'+unit,index===1?'disabled':'')+
      '<span aria-live="polite">第 '+index+' / '+total+' '+unit+'</span>'+btn('next','下一'+unit+' →',index===total?'disabled':'')+'</nav>';
  }
  function turn(doc,sec,offset){
    const target=isSectionMode(doc)
      ? doc.sections[doc.sections.indexOf(sec)+offset]
      : (doc.hasPdf && sec.page?doc.sections.find(s=>s.page===sec.page+offset):doc.sections[doc.sections.indexOf(sec)+offset]);
    if(!target)return;
    window.getSelection()?.removeAllRanges();session(doc).sectionId=target.id;
    save();rerender();
    const nav=document.querySelector('.ps-pager'),active=offset===1?'next':'previous';
    (nav.querySelector('[data-ps="'+active+'"]:enabled')||nav.querySelector('button:enabled'))?.focus({preventScroll:true});
    nav.scrollIntoView({block:'nearest'});
  }
  function paperState(doc){
    const s=session(doc);
    return s.studio ||= {marks:[],translations:{},chat:{reading:[],experiment:[]},draft:{reading:doc.direction?.question||''},quotes:{}};
  }
  function makeCard(doc){
    if(!doc.sections.length)return;
    if(doc.study?.edition!==2)doc.study={edition:2,cards:evidenceCards(doc),previous:doc.study?.model?doc.study:undefined};
  }
  function alive(doc,page){return Boolean(doc) && bridge.getPage()===page && docNow()?.id===doc.id && legacy!==page;}
  function prepareExperimentSections(sections){
    const refIdx=sections.findIndex(s=>/^(?:(?:\d+(?:\.\d+)*[.、]?\s*)?(?:references|bibliography|acknowledg(?:e)?ments?|参考文献|致谢))\s*$/i.test(s.title?.trim()||''));
    const body=refIdx>0?sections.slice(0,refIdx):sections;
    const out=[];let total=0;const MAX_TOTAL=160000,MAX_SEC=14000;
    for(const {id,title,text,page} of body){
      if(!text?.trim())continue;
      const remain=MAX_TOTAL-total;if(remain<=200)break;
      const clipped=text.slice(0,Math.min(MAX_SEC,remain));
      total+=clipped.length;
      out.push({id,title,text:clipped,page});
    }
    return out;
  }
  function analyze(doc){
    makeCard(doc);
    const study=doc.study,key='study:'+doc.id;
    if(!study || ai.isDemo() || study.model || working.has(key) || errors.has(key) || !doc.sections.some(s=>s.text.trim()))return;
    working.add(key);
    ai.run('paper.experiment',{edition:2,title:doc.title,cards:study.cards.map(c=>c.name),sections:prepareExperimentSections(doc.sections)}).then(result=>{
      if(result.aiSource.isDemo)return;
      study.cards.forEach((card,i)=>{
        const hit=result.items[i];
        card.points=(hit?.points||[]).map(point=>{
          const sec=doc.sections.find(s=>s.id===point.sid),index=paragraphs(sec).findIndex(p=>p.includes(point.quote));
          return {...point,i:index,page:sec?.page};
        }).filter(p=>p.i>=0);
      });
      study.model=ai.sourceLabel(result.aiSource);delete study.previous;save();
    }).catch(e=>errors.set(key,e.message)).finally(()=>{
      working.delete(key);
      if(alive(doc,'experiment') && expanded===doc.id)refreshDetails(doc);
    });
  }
  function secKey(sec,i,j){return sec.id+':'+i+':'+j;}
  function readingRows(sec){return [...(sec.leadText?[{p:sec.leadText,i:-1}]:[]),...paragraphs(sec).map((p,i)=>({p:sec.mathRows?.[i]||p,i}))];}
  function footnoteRows(sec){return (sec.footnotes||[]).map((fn,k)=>({fn,i:'fn'+k,k}));}
  function linesOf(sec){return [...readingRows(sec).flatMap(({p,i})=>sentences(p).map((text,j)=>({text,i,j,key:secKey(sec,i,j)}))),...footnoteRows(sec).flatMap(({fn,i})=>sentences(fn.text).map((text,j)=>({text,i,j,key:secKey(sec,i,j)})))];}
  function translated(doc,sec,line) {
    if(doc.id===englishSample.id)return sampleTranslations[doc.sections.indexOf(sec)]?.[line.j];
    return paperState(doc).translations[line.key];
  }
  function isNoTranslateFootnote(sec, i) {
    if (typeof i !== 'string' || !i.startsWith('fn')) return false;
    const fn = sec.footnotes?.[Number(i.slice(2))];
    return Boolean(fn?.noTranslate || (fn?.text && isAuthorOrAffiliationText(fn.text)));
  }
  function standaloneLatexOf(text) {
    const s = String(text || '').trim();
    if (/^\$\$[\s\S]+\$\$$/.test(s)) return s.slice(2, -2).trim();
    if (/^\\\[[\s\S]+\\\]$/.test(s)) return s.slice(2, -2).trim();
    return '';
  }
  function isNoTranslateRow(sec, i, text = '') {
    if (sec.hiddenRows?.includes(i) || sec.equations?.[i] || sec.facsimiles?.[i]) return true;
    if (sec.noTranslateRows?.includes(i) || sec.frontmatterRows?.includes(i)) return true;
    if (isNoTranslateFootnote(sec, i)) return true;
    if (text && (standaloneLatexOf(text) || isAuthorOrAffiliationText(text))) return true;
    return false;
  }
  async function translate(doc,sec,allowDownload=false){
    if(!sec || doc.id===englishSample.id)return;
    const key='tr:'+doc.id+':'+sec.id, data=paperState(doc);
    const lines=linesOf(sec).filter(l=>!isNoTranslateRow(sec,l.i,l.text) && english(l.text) && !data.translations[l.key]);
    if(!lines.length || working.has(key)||errors.has(key))return;
    working.add(key);
    try {
      let engine;
      if(ai.isDemo()){
        if(!globalThis.Translator){if(allowDownload)throw Error('当前浏览器没有本地翻译服务，请在模型设置中启用接口。');return;}
        const opts={sourceLanguage:'en',targetLanguage:'zh'};
        const available=await Translator.availability(opts);
        if(available==='unavailable'){if(allowDownload)throw Error('当前浏览器无法提供英译中，请启用模型。');return;}
        if(!allowDownload && available!=='available')return;
        translator ||= Translator.create(opts).catch(e=>{translator=null;throw e;});
        engine=await translator;
      }
      async function translateBatch(batch) {
        if(!isCurrent(doc,sec))return;
        let outputs;
        try {
          const protectedLines=batch.map(l=>protectedLine(l.text));
          const input=protectedLines.map(l=>l.masked);
          outputs=engine?await Promise.all(input.map(s=>engine.translate(s))):(await ai.run('paper.translate',{lines:input})).lines;
          outputs=outputs.map((s,i)=>restoreTerms(s,protectedLines[i].terms));
          if(outputs.length!==batch.length)throw Error('翻译返回不完整，请重试。');
        } catch(e) {
          if(engine || batch.length===1 || !/不符合此功能的格式|被截断|翻译返回不完整|数学符号对照不完整/.test(e.message))throw e;
          const middle=Math.ceil(batch.length/2);
          await translateBatch(batch.slice(0,middle));
          await translateBatch(batch.slice(middle));
          return;
        }
        batch.forEach((line,i)=>data.translations[line.key]=outputs[i]);
        save();
        if(isCurrent(doc,sec))updateText(doc,sec);
      }
      for(let index=0;index<lines.length;){
        if(!isCurrent(doc,sec))break;
        const batch=[lines[index++]];let size=batch[0].text.length;
        while(index<lines.length && batch.length<6 && size+lines[index].text.length<2400){size+=lines[index].text.length;batch.push(lines[index++]);}
        await translateBatch(batch);
      }
    }catch(e){errors.set(key,e.message);}
    finally{working.delete(key);if(isCurrent(doc,sec))updateText(doc,sec);}
  }
  function markedText(data,line,lang,text,refIdx=null) {
    const ranges=data.marks.flatMap(m=>(m.parts||[]).filter(p=>p.key===line.key).map(p=>({
      from:m.lang===lang?p.from:0,to:m.lang===lang?p.to:text.length,kind:m.kind,id:m.id
    })));
    const stops=[...new Set([0,text.length,...ranges.flatMap(r=>[r.from,r.to])])].sort((a,b)=>a-b);
    return stops.slice(1).map((end,n)=>{
      const from=stops[n],active=ranges.filter(r=>r.from<=from && r.to>from);
      const rawSlice=text.slice(from,end);
      if(!active.length){
        return renderLatexHtml(rawSlice, esc, seg => refIdx ? linkifyInlineCitations(seg, refIdx, esc) : esc(seg));
      }
      const value=renderLatexHtml(rawSlice, esc);
      const kinds=[...new Set(active.map(m=>m.kind))];
      const classes=kinds.map(kind=>({highlight:'ps-highlight',underline:'ps-underline',note:'ps-comment-anchor'})[kind]).filter(Boolean);
      return '<span role="button" tabindex="0" data-ps="manage-mark" data-mids="'+esc(active.map(m=>m.id).join(' '))+'" title="'+esc(kinds.map(k=>markName[k]).join('、'))+' · 点击查看" class="'+classes.join(' ')+'">'+value+'</span>';
    }).join('');
  }
  const markName={highlight:'高亮',underline:'下划线',note:'批注'};
  function markActions(m){
    const attr='data-mid="'+esc(m.id)+'"';
    return (m.kind==='note'?btn('edit-mark','编辑批注',attr):'')+btn('remove-mark','移除'+(markName[m.kind]||'标记'),attr);
  }
  function inlineMarks(data,sec,index){
    const marks=data.marks.filter(m=>m.sid===sec.id && Number(m.index)===index);
    return marks.length?'<aside class="ps-inline-marks" aria-label="本段标记">'+marks.map(m=>'<div>'+(m.kind==='note'?'<b>我的批注</b><p>'+esc(m.note)+'</p>':'')+markActions(m)+'</div>').join('')+'</aside>':'';
  }
  document.addEventListener('paper-mark-click',e=>{const doc=docNow();if(doc && e.target===$('ps-pdf') && Array.isArray(e.detail))showMarks(doc,e.detail);});
  function showMarks(doc,ids){
    const chosen=paperState(doc).marks.filter(m=>ids.includes(m.id));if(!chosen.length)return;
    showDialog('<h2 id="dialog-title">此处的标记</h2>'+chosen.map(m=>'<article><b>'+esc(markName[m.kind])+'</b><blockquote>'+esc(m.quote)+'</blockquote>'+(m.note?'<p>'+esc(m.note)+'</p>':'')+markActions(m)+'</article>').join(''));
  }
  function body(doc,sec) {
    if(!sec)return '';
    const data=paperState(doc);
    const refIdx=refIndexFor(doc);
    const units=(row,lang)=>row.map(l=>{
      const text=lang==='en'?l.text:translated(doc,sec,l);
      return text?'<span data-unit="'+esc(l.key)+'" data-lang="'+lang+'">'+markedText(data,l,lang,text,refIdx)+'</span>':'';
    }).join('');
    let waiting=false;
    const blocks=readingRows(sec).map(({p,i})=>{
      const annotations=inlineMarks(data,sec,i);
      if(sec.hiddenRows?.includes(i))return annotations;
      if(sec.equations?.[i]){
        const eq=sec.equations[i];
        const eqKey='eq:'+doc.id+':'+sec.id;
        const hasCrop=Boolean(sec.facsimiles?.[i]);
        const rendered=eq.latex?renderDisplayLatex(eq.latex,esc):'';
        const openCrop=Boolean(hasCrop && (eq.hasBroken || !eq.latex || !isValidLatex(eq.latex)) && !eq.refined);
        return '<figure class="ps-equation-block" id="ps-para-'+esc(sec.id)+'-'+i+'">'+
          '<div class="ps-eq-head"><span>公式 · LaTeX'+(eq.refined?'（AI 已精修）':'')+'</span><div class="ps-eq-actions">'+
          (eq.latex?btn('copy-latex','复制 LaTeX','data-sid="'+esc(sec.id)+'" data-index="'+i+'"'):'')+
          (!ai.isDemo() && !eq.refined?btn('refine-eq',working.has(eqKey)?'精修中…':'AI 精修 LaTeX','data-sid="'+esc(sec.id)+'"'+(working.has(eqKey)?' disabled':'')):'')+
          '</div></div>'+
          (rendered?'<div class="ps-eq-render">'+rendered+'</div>':'<p class="ps-muted">该公式含特殊字体，请查看下方原页片段或连接模型精修为 LaTeX。</p>')+
          (hasCrop?'<details class="ps-eq-origin"'+(openCrop?' open':'')+'><summary>对照原页公式</summary><canvas data-formula="'+i+'" aria-label="原页公式对照"></canvas></details>':'')+
          '</figure>'+annotations;
      }
      if(sec.facsimiles?.[i])return '<figure class="ps-formula" id="ps-para-'+esc(sec.id)+'-'+i+'"><canvas data-formula="'+i+'" aria-label="原页公式或特殊字符"></canvas><figcaption>原页片段</figcaption></figure>'+annotations;
      const pureLatex=standaloneLatexOf(p);
      if(pureLatex){
        return '<figure class="ps-equation-block" id="ps-para-'+esc(sec.id)+'-'+i+'"><div class="ps-eq-head"><span>公式 · LaTeX</span></div><div class="ps-eq-render">'+renderDisplayLatex(pureLatex,esc)+'</div></figure>'+annotations;
      }
      const row=sentences(p).map((text,j)=>({key:secKey(sec,i,j),text,i,j}));
      const skipTranslate=Boolean(sec.noTranslateRows?.includes(i) || sec.frontmatterRows?.includes(i) || isAuthorOrAffiliationText(p));
      if(skipTranslate){
        return '<div class="ps-paragraph ps-frontmatter" id="ps-para-'+esc(sec.id)+'-'+i+'"><span class="ps-frontmatter-tag">作者与单位 · 保留原文</span><p>'+units(row,'en')+'</p>'+annotations+'</div>';
      }
      const zh=units(row,'zh');if(row.some(l=>english(l.text)&&!isAuthorOrAffiliationText(l.text)&&!translated(doc,sec,l)))waiting=true;
      return '<div class="ps-paragraph" id="ps-para-'+esc(sec.id)+'-'+i+'"><p>'+units(row,'en')+'</p>'+(zh?'<p class="ps-translation" lang="zh">'+zh+'</p>':'')+annotations+'</div>';
    }).join('');
    const fnRows=footnoteRows(sec);
    const footnotesHtml=fnRows.length?'<aside class="ps-footnotes" aria-label="本页脚注"><div class="ps-footnotes-head">本页脚注（'+fnRows.length+'）</div><ul class="ps-footnotes-list">'+fnRows.map(({fn,i})=>{
      const row=sentences(fn.text).map((text,j)=>({key:secKey(sec,i,j),text,i,j}));
      const skipFn=Boolean(fn.noTranslate || isAuthorOrAffiliationText(fn.text));
      const zh=skipFn?'':units(row,'zh');
      if(!skipFn && row.some(l=>english(l.text)&&!translated(doc,sec,l)))waiting=true;
      return '<li><span class="ps-fn-marker">'+esc(fn.marker)+'</span><div class="ps-fn-body"><p>'+units(row,'en')+'</p>'+(zh?'<p class="ps-translation" lang="zh">'+zh+'</p>':'')+'</div></li>';
    }).join('')+'</ul></aside>':'';
    const key='tr:'+doc.id+':'+sec.id;
    return (waiting?'<div class="ps-notice">'+(working.has(key)?'正在生成本节译文…':errors.has(key)?esc(errors.get(key)):ai.isDemo()?'启用模型可自动逐段中译。支持本机翻译的浏览器也可使用语言包。':'本节译文待生成。')+' <a href="#api">模型设置</a> '+btn('translate','翻译本节','data-sid="'+esc(sec.id)+'"')+'</div>':'')+((blocks+footnotesHtml)||(sec.textSkipped?'<p class="ps-muted">该页因全文超过 50 万字符提取上限未抽取纯文本，可直接查看上方 PDF 原页。</p>':doc.hasPdf && doc.layoutVersion===layoutVersion?'':'<p class="ps-muted">'+(doc.hasPdf?'本节没有可提取文字。图像和公式请看 PDF 原页；扫描件需要 OCR 后才能翻译。':'请选择下一级标题阅读正文。')+'</p>'));
  }
  function figures(doc,sec){
    const renderMath = text => renderLatexHtml(text, esc);
    return '<div id="ps-figures-'+esc(sec.id)+'">'+(sec.visuals||[]).map((f,i)=>{const key='figure:'+doc.id+':'+sec.id+':'+i;return figureHtml(f,i,sec,esc,!ai.isDemo(),working.has(key),errors.get(key),renderMath);}).join('')+'</div>';
  }
  function refreshFigure(doc,sec){
    const el=$('ps-figures-'+sec.id);if(!el || !isCurrent(doc,sec))return;
    el.outerHTML=figures(doc,sec);paintCrops(sec,doc);
  }
  async function translateFigure(doc,sec,i){
    const f=sec.visuals[i],key='figure:'+doc.id+':'+sec.id+':'+i;
    const caption=String(f?.caption||'').trim();
    if(!caption || f.captionZh || !english(caption) || working.has(key) || errors.has(key))return;
    if(ai.isDemo()){toast('请先在模型设置中连接 API。');return;}
    working.add(key);refreshFigure(doc,sec);
    try{
      const {masked,terms}=protectedLine(caption);
      const res=await ai.run('paper.translate',{lines:[masked]});
      if(res.aiSource.isDemo || !res.lines?.[0])throw Error('图/表注译文未返回，请重试。');
      const restored=restoreTerms(res.lines[0],terms);
      if(brokenText(restored))throw Error('图/表注译文含异常字符，请重试。');
      f.captionZh=restored;
      f.done=true;
      save();
    }catch(e){errors.set(key,e.message);}finally{working.delete(key);refreshFigure(doc,sec);}
  }
  function pageText(doc,sec){
    if(doc.hasPdf && doc.layoutVersion!==layoutVersion)return '<p role="status">'+esc(errors.get('layout:'+doc.id)||'正在从原 PDF 更新目录与图表布局…')+'</p>';
    return onPage(doc,sec).map(s=>'<section id="ps-text-'+esc(s.id)+'">'+(doc.hasPdf && s.isHeading?'<h3>'+esc(s.title)+'</h3>':'')+figures(doc,s)+'<div id="ps-lines-'+esc(s.id)+'">'+body(doc,s)+'</div></section>').join('');
  }
  function updateText(doc,sec){
    const area=$('ps-lines-'+sec.id);
    if(area && !(window.getSelection()?.toString() && area.contains(window.getSelection()?.anchorNode))){
      area.innerHTML=body(doc,sec);paintCrops(sec,doc);
    }
  }
  async function refineEquations(doc,sec){
    if(!sec || ai.isDemo())return;
    const entries=Object.entries(sec.equations||{}).filter(([,eq])=>eq && !eq.refined && (eq.raw || eq.latex));
    const key='eq:'+doc.id+':'+sec.id;
    if(!entries.length || working.has(key) || errors.has(key))return;
    working.add(key);
    if(isCurrent(doc,sec))updateText(doc,sec);
    try{
      const context=paragraphs(sec).filter((_,idx)=>!sec.equations?.[idx] && !sec.hiddenRows?.includes(idx) && !sec.frontmatterRows?.includes(idx)).join('\n').slice(0,2200);
      const rawList=entries.map(([,eq])=>{
        const raw=String(eq.raw||'').trim();
        const draft=String(eq.latex||'').trim();
        return raw && draft && raw!==draft ? `PDF原文:\n${raw}\n初步LaTeX草稿:\n${draft}` : (raw || draft);
      });
      const res=await ai.run('paper.latex',{equations:rawList,context});
      if(res.aiSource.isDemo || !Array.isArray(res.equations) || res.equations.length!==entries.length)return;
      entries.forEach(([,eq],idx)=>{
        const cleaned=String(res.equations[idx]||'').trim();
        if(cleaned && (isValidLatex(cleaned) || !isValidLatex(eq.latex))){
          eq.latex=cleaned;eq.refined=true;eq.hasBroken=false;
        }
      });
      save();
    }catch(e){errors.set(key,e.message);}
    finally{working.delete(key);if(isCurrent(doc,sec))updateText(doc,sec);}
  }
  let pageRender=0,pageWork=Promise.resolve();
  async function translatePage(doc,sec,renderId){
    for(const part of onPage(doc,sec)){
      if(pageRender!==renderId || !isCurrent(doc,part))return;
      if(!ai.isDemo())await refineEquations(doc,part);
      if(pageRender!==renderId || !isCurrent(doc,part))return;
      await translate(doc,part);
      if(!ai.isDemo()){
        for(let i=0;i<(part.visuals?.length||0);i++){
          if(pageRender!==renderId || !isCurrent(doc,part))return;
          await translateFigure(doc,part,i);
        }
      }
    }
  }
  function formatChatText(raw){
    return renderLatexHtml(raw, esc, seg => esc(seg).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>'));
  }
  function chatBox(doc,page) {
    if(!doc){
      return '<aside class="ps-chat"><header><h2>论文助手</h2><a href="#api">'+esc(ai.currentLabel())+'</a></header><p class="ps-muted">导入论文后，可基于整篇正文、图/表注或划词片段向助手提问。</p></aside>';
    }
    const d=paperState(doc), key='chat:'+page+doc.id;
    const msgs=d.chat[page]||[];
    return '<aside class="ps-chat"><header><h2>论文助手</h2><a href="#api">'+esc(ai.currentLabel())+'</a></header>'+(ai.isDemo() && (doc.hasPdf || doc.kind==='imported')?'<p class="ps-notice">论文问答需要连接模型。'+(ai.localAvailable()?btn('enable-local','启用本机 DeepSeek'):'<a href="#api">模型设置</a>')+'</p>':'')+'<p class="ps-muted">'+esc(doc.title)+' · 上下文：整篇正文</p><div class="ps-thread" aria-live="polite">'+(msgs.length?msgs.map(m=>'<article class="ps-msg '+(m.role==='user'?'ps-user':'')+'"><small>'+esc(m.role==='user'?'我':m.source||'论文助手')+'</small>'+(m.quote?'<blockquote>'+esc(m.quote)+'</blockquote>':'')+'<p>'+formatChatText(m.text)+'</p></article>').join(''):'<p class="ps-muted">'+(page==='reading'?'已自动载入整篇论文上下文。选中原文可点「问 AI」，或直接提问。':'可以问：作者比较了哪些基线？表里的指标怎么计算？')+'</p>')+'</div><form id="ps-chat-form">'+(d.quotes[page]?'<blockquote>'+esc(d.quotes[page])+' '+btn('clear-quote','移除引用')+'</blockquote>':'')+'<label class="ps-label" for="ps-message">向助手提问</label><textarea id="ps-message" rows="3" maxlength="3000" placeholder="输入关于本篇论文的问题…">'+esc(d.draft[page]||'')+'</textarea><button class="primary-button" '+(working.has(key)?'disabled':'')+'>'+(working.has(key)?'回答中…':'发送')+'</button></form></aside>';
  }
  function refreshChat(doc,page){
    const old=document.querySelector('.ps-chat');if(!old)return;
    const editing=document.activeElement?.id==='ps-message',cursor=$('ps-message')?.selectionStart;
    old.outerHTML=chatBox(doc,page);
    const t=document.querySelector('.ps-thread');t.scrollTop=t.scrollHeight;
    if(editing){$('ps-message').focus({preventScroll:true});$('ps-message').setSelectionRange(cursor,cursor);}
  }
  function notes(doc){
    const data=paperState(doc);
    return '<details class="ps-notes"><summary>我的标注与笔记（'+(data.marks.length+session(doc).notes.length)+'）</summary>'+
      data.marks.map(m=>'<article><button class="ps-link" data-ps="locate" data-sid="'+esc(m.sid)+'" data-index="'+m.index+'">'+esc(m.quote)+'</button><p>'+esc(m.note||({highlight:'高亮',underline:'下划线',note:'笔记'}[m.kind]))+'</p>'+btn('remove-mark','移除','data-mid="'+esc(m.id)+'"')+'</article>').join('')+
      session(doc).notes.map(n=>'<article><b>'+esc(n.sectionTitle||'已保存笔记')+'</b><p>'+esc(n.quote||'')+' '+esc(n.text||'')+'</p></article>').join('')+'</details>';
  }
  function referencesPanel(doc){
    const idx=refIndexFor(doc);
    if(!idx.references.length)return '';
    const related=idx.references.filter(r=>r.inRelatedWork);
    const list=(refsTab==='related'?related:idx.references).filter(r=>{
      if(!refsQuery.trim())return true;
      const q=refsQuery.trim().toLowerCase();
      return r.raw.toLowerCase().includes(q) || r.title.toLowerCase().includes(q) || r.label.toLowerCase().includes(q) || String(r.year||'').includes(q);
    });
    return '<section class="ps-refs-panel" id="ps-refs-panel" aria-label="参考文献与 Related Work 引文跳转" '+(refsOpen?'':'hidden')+'>'+
      '<div class="ps-refs-head"><div><h3>参考文献与引文一键跳转</h3><p class="ps-muted">点击正文中的 [编号] 或下方条目，可一键解析原文链接、开放 PDF，或直接去文献探索检索。</p></div>'+btn('toggle-refs','收起')+'</div>'+
      '<div class="ps-refs-controls"><div class="ps-refs-tabs">'+
      '<button type="button" class="ps-btn '+(refsTab==='all'?'ps-tab-active':'')+'" data-ps="refs-tab" data-tab="all">全部参考文献（'+idx.references.length+'）</button>'+
      '<button type="button" class="ps-btn '+(refsTab==='related'?'ps-tab-active':'')+'" data-ps="refs-tab" data-tab="related">Related Work 提及（'+related.length+'）</button>'+
      '</div><input type="search" id="ps-refs-search" class="ps-refs-search" value="'+esc(refsQuery)+'" placeholder="筛选编号、作者、标题或年份…"></div>'+
      '<div class="ps-refs-list">'+(list.length?list.slice(0,120).map(r=>{
        const firstMention=r.mentions.find(m=>m.isRelatedWork)||r.mentions[0];
        return '<article class="ps-ref-item"><div class="ps-ref-top"><span class="ps-ref-badge">'+esc(r.label)+'</span>'+(r.inRelatedWork?'<span class="ps-ref-rw">Related Work</span>':'')+(r.year?'<span class="ps-ref-year">'+esc(r.year)+'</span>':'')+'</div>'+
          '<div class="ps-ref-title">'+esc(r.title||r.raw.slice(0,120))+'</div>'+
          '<p class="ps-ref-raw">'+esc(r.raw)+'</p>'+
          '<div class="ps-ref-actions">'+
          (r.url?'<a class="ps-btn ps-btn-primary" href="'+safeHref(r.url)+'" target="_blank" rel="noopener noreferrer">直达原文 ↗</a>':'')+
          btn('cite-jump',r.url?'解析摘要与 PDF':'一键跳转 / 解析原文','data-cite-keys="'+esc(r.key)+'"')+
          btn('cite-explore','去文献探索检索','data-cite-query="'+esc((r.title&&r.title.length>=10?r.title:r.raw).slice(0,140))+'"')+
          (firstMention?btn('locate','定位正文'+(firstMention.isRelatedWork?' (Related Work)':''),'data-sid="'+esc(firstMention.sid)+'" data-index="'+firstMention.index+'"'):'')+
          '</div></article>';
      }).join(''):'<p class="ps-muted">当前筛选下没有匹配的参考文献。</p>')+'</div></section>';
  }
  function renderCiteCard(ref, resolvedState){
    const fb=resolvedState?.fallbackLinks||scholarFallbackLinks(ref);
    const p=resolvedState?.paper||null;
    const directUrl=p?.url||ref.url;
    const pdfUrl=p?.pdfUrl||(ref.arxivId?`https://arxiv.org/pdf/${encodeURI(ref.arxivId)}.pdf`:null);
    const searchQ=(p?.title||ref.title||ref.raw||'').slice(0,140);
    return '<article class="ps-cite-card"><div class="ps-ref-top"><span class="ps-ref-badge">'+esc(ref.label)+'</span>'+(ref.inRelatedWork?'<span class="ps-ref-rw">Related Work 提及</span>':'')+(p?.year||ref.year?'<span class="ps-ref-year">'+esc(p?.year||ref.year)+'</span>':'')+(p?.citedByCount!=null?'<span class="ps-ref-year">全球被引 '+esc(p.citedByCount)+'</span>':'')+'</div>'+
      '<h3>'+esc(p?.title||ref.title||ref.label)+'</h3>'+
      (p?.authors?.length?'<p class="ps-muted">'+esc(p.authors.join(', '))+(p.venue?' · '+esc(p.venue):'')+'</p>':'')+
      '<blockquote>'+esc(ref.raw)+'</blockquote>'+
      (p?.abstract?'<p class="ps-cite-abstract">'+esc(p.abstract)+'</p>':'')+
      (resolvedState?.loading?'<p class="ps-muted" role="status">正在从 OpenAlex / arXiv / Crossref 解析原文链接与开放 PDF…</p>':!p&&resolvedState?.done?'<p class="ps-muted">暂未从公开数据库自动匹配到元数据，可使用下方快捷入口一键直达学术搜索引擎。</p>':'')+
      '<div class="ps-ref-actions">'+
      (pdfUrl?'<a class="primary-button" href="'+safeHref(pdfUrl)+'" target="_blank" rel="noopener noreferrer">打开开放 PDF ↗</a>':'')+
      (directUrl?'<a class="'+(pdfUrl?'outline-button':'primary-button')+'" href="'+safeHref(directUrl)+'" target="_blank" rel="noopener noreferrer">打开论文原文 ↗</a>':'')+
      '<a class="outline-button" href="'+safeHref(fb.scholar)+'" target="_blank" rel="noopener noreferrer">Google Scholar ↗</a>'+
      '<a class="outline-button" href="'+safeHref(fb.semanticScholar)+'" target="_blank" rel="noopener noreferrer">Semantic Scholar ↗</a>'+
      btn('cite-explore','在启研检索此论文','data-cite-query="'+esc(searchQ)+'"')+
      (p?btn('cite-plan','加入阅读计划','data-cite-key="'+esc(ref.key)+'"'):'')+
      '</div></article>';
  }
  async function openCitationJump(doc, keys){
    const idx=refIndexFor(doc);
    const refs=keys.map(k=>idx.byKey.get(k)).filter(Boolean);
    if(!refs.length){toast('未在参考文献列表中找到该条目。');return;}
    const renderModal=()=>{
      showDialog('<h2 id="dialog-title">参考文献一键跳转（'+refs.length+' 篇）</h2><div class="ps-cite-modal">'+refs.map(r=>renderCiteCard(r, resolvedRefs.get(doc.id+':'+r.key)||{loading:true})).join('')+'</div>');
    };
    for(const r of refs){
      const ck=doc.id+':'+r.key;
      if(!resolvedRefs.has(ck))resolvedRefs.set(ck,{loading:true,done:false,paper:null,fallbackLinks:scholarFallbackLinks(r)});
    }
    renderModal();
    await Promise.all(refs.map(async r=>{
      const ck=doc.id+':'+r.key;
      const cur=resolvedRefs.get(ck);
      if(cur?.done)return;
      try{
        const qs=new URLSearchParams({
          ...(r.doi?{doi:r.doi}:{}),
          ...(r.arxivId?{arxiv:r.arxivId}:{}),
          ...(r.title?{title:r.title}:{}),
          ...(r.surname?{author:r.surname}:{}),
          ...(r.year?{year:String(r.year)}:{}),
          raw:r.raw.slice(0,260)
        });
        const resp=await fetch('/api/paper/resolve?'+qs);
        const json=await resp.json();
        resolvedRefs.set(ck,{loading:false,done:true,paper:json.paper||null,fallbackLinks:json.fallbackLinks||scholarFallbackLinks(r)});
      }catch{
        resolvedRefs.set(ck,{loading:false,done:true,paper:null,fallbackLinks:scholarFallbackLinks(r)});
      }
      if($('detail-dialog')?.open)renderModal();
    }));
  }
  function reader(doc){
      if(!doc){
      return '<div class="ps-head"><h1>阅读空间</h1><div>'+btn('import','导入论文')+'<select id="ps-document" aria-label="选择论文">'+options(null)+'</select></div></div><div class="ps-grid ps-fold"><article class="ps-paper"><h2>未打开论文</h2><p class="ps-muted">导入本地 PDF、Markdown 或 TXT 文件，或在文献探索中打开论文，即可对照原页、翻译正文与图/表注，并基于全文向助手提问。</p><div class="ps-empty-meta"><p>支持 30 MB、200 页以内的 PDF，以及 Markdown / TXT（上限 30 万字符），文件保存在当前浏览器本地数据库。</p><div class="ps-empty-actions">'+btn('import','导入论文')+'<a class="ps-btn" href="#explore">去文献探索 →</a></div></div></article>'+chatBox(null,'reading')+'</div>';
    }
    const loadingStored=isHydrating(doc)||(doc.storedInIdb && !doc.sections.length);
    const sec=currentSection(doc),s=session(doc);
    const pdf=doc.hasPdf && sec?.page;
    const sectionMode=isSectionMode(doc);
    const spanStart=sec?.page||1, spanEnd=Math.max(spanStart, sec?.endPage||spanStart);
    const pageSwitchBtns=spanEnd>spanStart
      ? '<div class="ps-pdf-pages">'+Array.from({length:Math.min(12,spanEnd-spanStart+1)},(_,k)=>{const p=spanStart+k;return '<button type="button" class="ps-btn'+(k===0?' ps-tab-active':'')+'" data-ps="pdf-page" data-page="'+p+'">第 '+p+' 页</button>';}).join('')+'</div>'
      : '';
    const originPreview=pdf
      ? '<details class="ps-origin"'+(sectionMode?'':' open')+'><summary>查看 PDF 原页（'+pageSpanLabel(sec)+'）</summary>'+pageSwitchBtns+'<div id="ps-pdf">点击展开查看原页…</div></details>'
      : '';
    const refIdx=refIndexFor(doc), refTotal=refIdx.references.length, rwTotal=refIdx.references.filter(r=>r.inRelatedWork).length;
    const nav='<aside class="ps-nav" '+(outlineClosed?'hidden':'')+'><h2>论文目录</h2><nav>'+(!doc.hasPdf || doc.sections.some(t=>t.isHeading)?'':'<small>未识别到可靠标题，可使用正文翻页。</small>')+doc.sections.filter(t=>!doc.hasPdf || t.isHeading).map(t=>'<button data-ps="locate" data-sid="'+esc(t.id)+'" data-level="'+Math.min(6,t.level||1)+'" '+(t.id===sec?.id?'aria-current="location"':'')+'>'+esc(t.title)+'</button>').join('')+'</nav></aside>';
    return '<div class="ps-head"><h1>阅读空间</h1><div>'+btn('import','导入论文')+btn('remove-doc','移除当前论文')+'<select id="ps-document" aria-label="选择论文">'+options(doc)+'</select></div></div><div class="ps-grid '+(outlineClosed?'ps-fold':'')+'">'+nav+
      '<article class="ps-paper"><div class="ps-tools"><div class="ps-tools-left">'+btn('outline',outlineClosed?'展开目录':'收起目录','aria-expanded="'+!outlineClosed+'"')+(refTotal?btn('toggle-refs','参考文献跳转（'+refTotal+(rwTotal?' · Related Work '+rwTotal:'')+'）','aria-expanded="'+refsOpen+'"'):'')+'</div>'+(pdf?'<a data-original target="_blank" rel="noopener">打开原 PDF ↗</a>':'')+'</div><h2>'+esc(doc.title)+'</h2><p class="ps-muted">'+esc(doc.source)+'</p>'+
      referencesPanel(doc)+
      (sec?pager(doc,sec)+(pdf?'':'<h3>'+esc(sec.title)+'</h3>')+originPreview+'<div id="ps-body">'+pageText(doc,sec)+'</div>'+notes(doc)+(s.analysis||s.noteDraft||s.unresolved||Object.keys(s.answerDrafts||{}).length?btn('history','以前的阅读作答与草稿'):'')+'<footer>'+btn('finish',s.finished?'已读完 · 查看实验卡':'读完 · 查看实验卡')+'</footer>':loadingStored?'<div class="ps-empty-meta"><p role="status">正在从浏览器本地数据库载入论文正文…</p></div>':'<div class="ps-empty-meta"><p>这篇论文目前只有目录信息。导入 PDF、Markdown 或 TXT 正文后，即可开启双语精读、标注与实验解读。</p><div class="ps-empty-actions">'+(doc.pdfUrl && /^https?:\/\//i.test(doc.pdfUrl)?'<a class="ps-btn" href="'+esc(doc.pdfUrl)+'" target="_blank" rel="noopener noreferrer">打开开放 PDF ↗</a>':'')+(doc.url && /^https?:\/\//i.test(doc.url)?'<a class="ps-btn" href="'+esc(doc.url)+'" target="_blank" rel="noopener noreferrer">打开论文来源页 ↗</a>':'')+btn('import','导入论文正文')+'</div></div>')+'</article>'+chatBox(doc,'reading')+'</div>'+
      '<div id="ps-picker" role="toolbar" aria-label="选区操作" hidden>'+btn('ask','问 AI')+btn('highlight','高亮')+btn('underline','下划线')+btn('note','写批注')+'</div>';
  }
  function details(doc){
    const study=doc.study;if(!study)return '';
    const key='study:'+doc.id;
    return '<div class="ps-sheet"><p class="ps-muted">'+esc(study.model||'本地原文线索')+(working.has(key)?' · 正在整理实验步骤与原文依据…':'')+'</p>'+(study.previous?'<details><summary>查看上一次实验解读</summary>'+study.previous.cards.map(c=>'<p><strong>'+esc(c.name)+'</strong> '+renderLatexHtml(c.explanation||c.tip, esc)+'</p>').join('')+'</details>':'')+ (errors.has(key)?'<p>'+esc(errors.get(key))+' '+btn('analysis','重试解读')+'</p>':'')+study.cards.map(c=>c.points?'<section><h3>'+esc(c.name)+'</h3>'+(c.points.length?'<ol class="ps-study-points">'+c.points.map(p=>'<li><strong>'+esc(p.label)+'</strong><p>'+renderLatexHtml(p.explanation, esc)+'</p><details><summary>核对依据'+(p.page?' · 第 '+esc(p.page)+' 页':'')+'</summary><blockquote>'+esc(p.quote)+'</blockquote>'+btn('locate','查看原文 →','data-sid="'+esc(p.sid)+'" data-index="'+p.i+'"')+'</details></li>').join('')+'</ol>':'<p>当前摘录未给出足够依据。</p><small>'+esc(c.tip)+'</small>')+'</section>':'<section><h3>'+esc(c.name)+'</h3><p>'+renderLatexHtml(c.explanation||c.tip, esc)+'</p>'+(c.quote?'<blockquote>'+esc(c.quote)+'</blockquote>'+btn('locate','查看原文 →','data-sid="'+esc(c.sid)+'" data-index="'+c.i+'"'):'<small>当前文字中没有找到明确依据，请核对原页。</small>')+'</section>').join('')+'</div>';
  }
  function refreshDetails(doc){const slot=$('ps-details');if(slot)slot.innerHTML=details(doc);}
  function experiment(doc) {
    const docs=state.documents.filter(d=>d.sections.length);docs.forEach(makeCard);
    const loadingAny=!docs.length && state.documents.some(d=>isHydrating(d)||(d.storedInIdb && !d.sections.length));
    if(expanded===null && docs.length)expanded=doc?.sections.length?doc.id:docs[0].id;
    const activeDoc=docs.find(d=>d.id===expanded)||docs[0]||null;
    return '<div class="ps-head"><div><h1>实验分析</h1><p>打开一篇论文，逐条核对研究问题、实验步骤、数据集、基线公平性、图表与结论边界。</p></div><div>'+btn('import','导入论文')+'</div></div><div class="ps-lab"><section class="ps-list">'+(docs.map(d=>{
      const open=expanded===d.id;
      return '<article class="ps-card"><button class="ps-cardhead" data-ps="card" data-doc="'+esc(d.id)+'" aria-expanded="'+open+'"><small>'+ (session(d).finished?'已读完':'阅读中')+'</small><strong>'+esc(d.title)+'</strong><span>'+ (open?'收起 −':'展开 +')+'</span></button>'+(open?'<div id="ps-details">'+details(d)+'</div>':'')+'</article>';
    }).join('')||(loadingAny?'<div class="ps-paper"><p role="status">正在从浏览器本地数据库载入论文正文…</p></div>':'<div class="ps-paper"><h2>还没有可分析的论文</h2><p class="ps-muted">导入一篇论文后，系统会自动按 8 个维度提炼带原文定位的实验解读卡。</p><div class="ps-empty-meta"><div class="ps-empty-actions">'+btn('import','导入论文正文')+'<a class="ps-btn" href="#explore">去文献探索找论文 →</a></div></div></div>'))+'</section>'+chatBox(activeDoc,'experiment')+'</div>';
  }
  function render(page,target){
    const doc=docNow();selection=null;const renderId=++pageRender;
    if(doc?.hasPdf && doc.layoutVersion!==layoutVersion)upgradeLayout(doc);
    if(page==='reading'&&legacy==='reading'&&doc)return false;
    if(page==='growth')return false;
    if(legacy && page!==legacy)legacy='';
    target.innerHTML='<div class="ps">'+(page==='reading'?reader(doc):experiment(doc))+'</div>';
    if(page==='reading' && doc){
      const sec=currentSection(doc);
      const activeSections=onPage(doc,sec);
      if(doc.hasPdf && sec?.page){
        const native=target.querySelector('[data-original]');
        if(native)pdfPageUrl(doc,sec.page).then(href=>{if(native.isConnected)native.href=href;}).catch(()=>{});
        const originEl=target.querySelector('.ps-origin');
        const pdfHost=$('ps-pdf');
        if(pdfHost){
          if(originEl?.open){
            paintPdf(pdfHost,doc,sec,paperState(doc).marks,activeSections,sec.page);
          } else {
            activeSections.forEach(s=>paintCrops(s,doc));
            originEl?.addEventListener('toggle',()=>{
              if(originEl.open && !pdfHost.querySelector('canvas')){
                pdfHost.textContent='正在载入原页…';
                paintPdf(pdfHost,doc,sec,paperState(doc).marks,activeSections,sec.page);
              }
            });
          }
        }
      }
      if(sec && (!doc.hasPdf||doc.layoutVersion===layoutVersion)){pageWork=pageWork.then(()=>translatePage(doc,sec,renderId)).catch(e=>{if(pageRender===renderId)toast(e.message);});analyze(doc);}
    }else if(page==='experiment' && doc && expanded===doc.id)analyze(doc);
    return true;
  }
  async function upgradeLayout(doc){
    const key='layout:'+doc.id;
    if(working.has(key)||errors.has(key))return;
    working.add(key);
    try{
      const file=await getPdf(doc.id);if(!file)throw Error('原 PDF 不在当前浏览器中。');
      const updated=await parsePdf(file);
      const oldVersion = Number(doc.layoutVersion || 0);
      const translations=paperState(doc).translations;
      const bySentence=new Map();
      // Only carry over sentence-matched translations from v10+ (older positional-key upgrades could misalign section IDs)
      if(oldVersion>=10){
        for(const oldSec of doc.sections){
          for(const line of linesOf(oldSec)){
            const zh=translations[line.key];
            if(zh && !brokenText(zh))bySentence.set(line.text.trim(),zh);
          }
        }
      }
      const nextTranslations={};
      updated.forEach(s=>{
        const old=doc.sections.find(x=>x.page===s.page && x.title===s.title) || doc.sections.find(x=>x.id===s.id);
        if(old){
          for(const f of s.visuals||[]){
            const cached=old.visuals?.find(v=>v.title===f.title && v.caption && v.caption===f.caption);
            if(cached?.captionZh){f.captionZh=cached.captionZh;f.done=true;}
          }
        }
        if(oldVersion>=10){
          for(const line of linesOf(s)){
            if(protectedLine(line.text).terms.length || isNoTranslateRow(s,line.i,line.text))continue;
            const prevZh=bySentence.get(line.text.trim());
            if(prevZh && !brokenText(prevZh))nextTranslations[line.key]=prevZh;
          }
        }
      });
      const activeSec=currentSection(doc);
      const activePage=activeSec?.page;
      doc.sections=updated;
      doc.sectionCount=updated.length;
      paperState(doc).translations=nextTranslations;
      if(!doc.sections.some(s=>s.id===session(doc).sectionId)){
        session(doc).sectionId=(doc.sections.find(s=>activeSec?.title && s.title===activeSec.title) || doc.sections.find(s=>activePage && (s.page||1)<=activePage && (s.endPage||s.page||1)>=activePage) || doc.sections[0])?.id||'';
      }
      doc.layoutVersion=layoutVersion;save();if(alive(doc,'reading'))rerender();
    } catch(e){errors.set(key,e.message);if(alive(doc,'reading'))toast('目录更新未完成：'+e.message);}
    finally{working.delete(key);}
  }
  function locate(doc,sid,index){
    legacy='';state.activeDocId=doc.id;session(doc).sectionId=sid;save();
    const jump=()=>{rerender();const node=$('ps-para-'+sid+'-'+(index??0))||$('ps-text-'+sid);node?.scrollIntoView({block:'nearest'});};
    if(bridge.getPage()!=='reading'){location.hash='reading';window.addEventListener('hashchange',jump,{once:true});}else jump();
  }
  function select(){
    const picker=$('ps-picker');if(!picker)return;
    const range=window.getSelection();
    if(!range?.rangeCount || range.isCollapsed){picker.hidden=true;selection=null;return;}
    const doc=docNow();if(!doc){picker.hidden=true;selection=null;return;}
    const r=range.getRangeAt(0),sec=currentSection(doc);
    const contains=(box)=>box?.contains(r.startContainer)&&box.contains(r.endContainer);
    if(!contains($('ps-body'))&&!contains($('ps-pdf'))){picker.hidden=true;return;}
    const quote=range.toString().trim().slice(0,2400);if(!quote)return;
    const parts=[];let lang='en';
    if(contains($('ps-body'))){
      const first=r.startContainer.parentElement?.closest('[data-lang]');lang=first?.dataset.lang||'en';
      for(const u of $('ps-body').querySelectorAll('[data-unit]')){
        if(!r.intersectsNode(u)||u.dataset.lang!==lang)continue;
        const offset=(node,pos)=>{const pre=document.createRange();pre.selectNodeContents(u);pre.setEnd(node,pos);return pre.toString().length;};
        const from=u.contains(r.startContainer)?offset(r.startContainer,r.startOffset):0,to=u.contains(r.endContainer)?offset(r.endContainer,r.endOffset):u.textContent.length;
        if(to>from)parts.push({key:u.dataset.unit,from,to});
      }
    }else{
      const compact=t=>t.replace(/\s+/g,'');
      const activePdfPage=Number($('ps-pdf')?.querySelector('canvas')?.dataset.page) || sec.page;
      const pages=doc.sections.filter(t=>(t.page||1)<=activePdfPage && (t.endPage||t.page||1)>=activePdfPage);
      for(const segment of pages){
        const hit=linesOf(segment).find(l=>compact(l.text).includes(compact(quote)));
        if(hit){const start=hit.text.indexOf(quote);parts.push({key:hit.key,from:Math.max(0,start),to:start<0?hit.text.length:start+quote.length});break;}
      }
    }
    const fields=parts[0]?.key.split(':');
    const box=$('ps-pdf')?.getBoundingClientRect(),anchor=r.getBoundingClientRect();
    const pdfAnchor=box && contains($('ps-pdf'))?{page:sec.page,y:(anchor.top-box.top)/box.height}:undefined;
    selection={docId:doc.id,pdfAnchor,sid:fields?.[0]||sec.id,index:Number(fields?.[1]||0),parts,quote,lang};
    picker.hidden=false;
    const rect=r.getBoundingClientRect();
    picker.style.left=Math.max(8,Math.min(innerWidth-picker.offsetWidth-8,rect.left))+'px';
    picker.style.top=Math.max(8,Math.min(innerHeight-picker.offsetHeight-8,rect.bottom+6))+'px';
  }
  document.addEventListener('pointerup',e=>{if(!e.target.closest('#ps-picker'))select();});
  document.addEventListener('keydown',e=>{if((e.target.matches('span[data-ps="manage-mark"]') || e.target.matches('span[data-ps="cite-jump"]')) && ['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();}});
  document.addEventListener('keyup',e=>{if(e.key==='Shift'||e.key.startsWith('Arrow'))select();if(e.key==='Escape'&&$('ps-picker'))$('ps-picker').hidden=true;});
  document.addEventListener('pointerdown',e=>{if(e.target.closest('#ps-picker'))e.preventDefault();});
  function applyMark(doc,entry,kind,note=''){
    paperState(doc).marks.push({...entry,kind,note,id:uid('mark')});save();window.getSelection()?.removeAllRanges();rerender();
  }
  function importForm(){
    ++fileJob;
    showDialog('<h2 id="dialog-title">导入论文</h2><form id="ps-import"><label class="ps-drop">选择 PDF、Markdown 或 TXT<input type="file" id="ps-file" accept=".pdf,.md,.txt"></label><details><summary>或粘贴正文</summary><label>标题（选填）<input id="ps-title" maxlength="200"></label><textarea id="ps-paste" rows="6" maxlength="300000" placeholder="粘贴正文，可使用 Markdown 各级标题"></textarea></details><p role="status" id="ps-status">PDF 原件与正文保存在当前浏览器数据库；PDF 最多 30 MB、200 页；纯文本最多 30 万字符。'+(ai.isDemo()?'当前使用演示模式。':'导入后，提取的正文会发给 '+esc(ai.currentLabel())+' 进行翻译和实验解读。')+'</p><button class="primary-button">导入并阅读</button></form>');
  }
  async function importPaper(form){
    const token=++fileJob, file=$('ps-file').files[0],prior=docNow(),linked=prior?.kind==='metadata';
    const pasted=$('ps-paste').value.trim(),title=$('ps-title').value.trim()||(linked?prior.title:file?.name.replace(/\.[^.]+$/,''))||pasted.split('\n')[0]?.replace(/^#+\s*/,'').slice(0,80);
    const status=$('ps-status'),submit=form.querySelector('[type=submit],button');submit.disabled=true;
    const valid=()=>token===fileJob && form.isConnected && $('detail-dialog').open;
    try {
      if(!file && !pasted)throw Error('请选择文件或粘贴正文。');
      if(file && (!/\.(?:pdf|txt|md)$/i.test(file.name)||file.size>30*1024*1024))throw Error('请选择 30 MB 以内的 PDF、Markdown 或 TXT。');
      if(!linked && state.documents.filter(d=>d.kind==='imported').length>=30)throw Error('当前浏览器已保存 30 份导入材料，可先移除不再需要的论文。');
      status.textContent='正在读取原文和章节…';
      const pdf=!!file && /\.pdf$/i.test(file.name),text=pdf?'':file?await file.text():pasted;
      if(!pdf && (!text.trim()||text.length>300000))throw Error('正文为空或超过 300,000 字符。');
      const sections=pdf?await parsePdf(file):textSections(text);
      if(!valid())return;
      const doc={...(linked?prior:{}),id:linked?prior.id:uid('document'),title,sections,layoutVersion:pdf?layoutVersion:undefined,kind:'imported',hasPdf:pdf,storedInIdb:true,sectionCount:sections.length,source:'用户导入 · '+(file?.name||'粘贴文本'),createdAt:now(),topic:prior?.topic||''};
      if(pdf)await storePdf(doc.id,file);
      if(!valid())return;
      makeCard(doc);
      await storePaperData(doc.id,{sections:doc.sections,study:doc.study,translations:{}}).catch(()=>{});
      const previous=state.activeDocId;
      if(linked)state.documents[state.documents.indexOf(prior)]=doc;else state.documents.push(doc);
      state.activeDocId=doc.id;
      if(!save()){state.activeDocId=previous;if(linked)state.documents[state.documents.indexOf(doc)]=prior;else state.documents.pop();throw Error('浏览器空间不足，本次未完成导入。');}
      expanded=doc.id;legacy='';$('detail-dialog').close();location.hash='reading';rerender();analyze(doc);
      toast(sections.some(s=>s.textSkipped)?'已导入（超出 50 万字符的末尾页保留 PDF 原页浏览），实验解读卡已同步。':'已导入，实验解读卡已同步。');
    }catch(e){if(valid())status.textContent=e.message;}finally{submit.disabled=false;}
  }
  function buildFullPaperContext(doc, sec) {
    const refIdx = doc.sections.findIndex(s => /^(?:(?:\d+(?:\.\d+)*[.、]?\s*)?(?:references|bibliography|acknowledg(?:e)?ments?|参考文献|致谢))\s*$/i.test(s.title?.trim() || ''));
    const bodySections = refIdx > 0 ? doc.sections.slice(0, refIdx) : doc.sections;
    const currentSet = new Set(onPage(doc, sec));
    const currentLabel = doc.hasPdf && sec?.page ? `第 ${sec.page} 页` : (sec?.title || '');
    const formatSection = s => {
      const head = `[${s.page ? `P${s.page} ` : ''}${s.title}${currentSet.has(s) ? '（当前阅读位置）' : ''}]`;
      const captions = (s.visuals || []).map(v => v.caption ? `${v.title} 注释：${v.caption}` : '').filter(Boolean).join('\n');
      const parts = [head, s.leadText || '', s.text || '', captions].filter(Boolean);
      return parts.join('\n');
    };
    const MAX_CONTEXT = 120000;
    const full = (currentLabel ? `当前阅读位置：${currentLabel}\n\n` : '') + bodySections.map(formatSection).join('\n\n');
    if (full.length <= MAX_CONTEXT) return full;

    // For very long documents (>120k chars), keep current page and opening sections intact, then budget remaining sections proportionally.
    const priority = new Set([...bodySections.slice(0, 2), ...currentSet]);
    let used = 0;
    const priorityBlocks = new Map();
    for (const s of bodySections) {
      if (!priority.has(s)) continue;
      const text = formatSection(s).slice(0, 25000);
      priorityBlocks.set(s, text);
      used += text.length + 2;
    }
    const others = bodySections.filter(s => !priority.has(s));
    const remain = Math.max(4000, MAX_CONTEXT - used - 200);
    const perOther = others.length ? Math.max(400, Math.floor(remain / others.length)) : 0;
    const merged = bodySections.map(s => priorityBlocks.get(s) ?? formatSection(s).slice(0, perOther)).join('\n\n');
    return `${currentLabel ? `当前阅读位置：${currentLabel}\n\n` : ''}${merged.slice(0, MAX_CONTEXT - 80)}\n\n[注：原文过长，已保留全文主要结构与当前阅读页完整内容]`;
  }
  async function ask(doc,page){
    const data=paperState(doc),question=$('ps-message').value.trim(),quote=data.quotes[page]||'',key='chat:'+page+doc.id;
    if(!question||working.has(key))return;
    if(ai.isDemo() && doc.hasPdf){toast('请先在模型设置中启用 API，问题与引用已保留。');location.hash='api';return;}
    const history=data.chat[page].slice(-8).map(({role,text})=>({role,text:text.slice(0,1600)}));
    const sec=currentSection(doc);
    const fullPaper = buildFullPaperContext(doc, sec);
    const expNotes = page === 'experiment'
      ? (doc.study?.cards || []).flatMap(c => (c.points || [c]).filter(p => p.quote).map(p => c.name + '：' + (p.explanation || '') + ' 原文 ' + p.quote)).join('\n').slice(0, 12000)
      : '';
    const context = expNotes ? `${expNotes}\n\n--- 全文正文 ---\n${fullPaper.slice(0, 108000)}` : fullPaper;
    working.add(key);data.chat[page].push({role:'user',text:question,quote});data.draft[page]='';data.quotes[page]='';save();refreshChat(doc,page);
    try{
      const res=await ai.run('paper.chat',{title:doc.title,context,history,question,quote,module:page});
      data.chat[page].push({role:'assistant',text:res.answer,source:ai.sourceLabel(res.aiSource)});
    }catch(e){data.chat[page].push({role:'assistant',text:'发送失败：'+e.message,source:'连接提示'});data.draft[page]||=question;data.quotes[page]||=quote;}
    finally{working.delete(key);save();if(alive(doc,page))refreshChat(doc,page);}
  }
  document.addEventListener('submit',e=>{
    if(e.target.id==='ps-import'){e.preventDefault();importPaper(e.target);}
    if(e.target.id==='ps-chat-form'){e.preventDefault();const doc=docNow();if(doc)ask(doc,bridge.getPage());}
  });
  document.addEventListener('input',e=>{
    if(e.target.id==='ps-message'){const doc=docNow();if(doc){paperState(doc).draft[bridge.getPage()]=e.target.value;save();}}
    if(e.target.id==='ps-refs-search'){
      refsQuery=e.target.value;
      const doc=docNow(), panel=$('ps-refs-panel');
      if(doc && panel){const pos=e.target.selectionStart;panel.outerHTML=referencesPanel(doc);const inp=$('ps-refs-search');if(inp){inp.focus();inp.setSelectionRange(pos,pos);}}
    }
  });
  document.addEventListener('change',e=>{
    if(e.target.id!=='ps-document')return;
    let id=e.target.value;if(!id)return;if(id===':sample'){state.documents.push(structuredClone(englishSample));id=englishSample.id;}
    state.activeDocId=id;expanded=id;save();rerender();
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-ps]');if(!b)return;
    const act=b.dataset.ps;
    if(act==='enable-local'){b.disabled=true;ai.useLocal().then(()=>rerender()).catch(err=>{b.disabled=false;toast(err.message);});return;}
    if(act==='import'){importForm();return;}
    if(act==='modern'){legacy='';rerender();return;}
    const doc=docNow();if(!doc)return;
    const data=paperState(doc),sec=currentSection(doc),page=bridge.getPage();
    if(act==='figure-translate'){
      const part=doc.sections.find(s=>s.id===b.dataset.sid),i=Number(b.dataset.index),f=part?.visuals?.[i];if(!f)return;
      errors.delete('figure:'+doc.id+':'+part.id+':'+i);translateFigure(doc,part,i);
    }
    if(act==='copy-latex'){
      const part=doc.sections.find(s=>s.id===b.dataset.sid),eq=part?.equations?.[Number(b.dataset.index)];
      if(eq?.latex){
        navigator.clipboard?.writeText(eq.latex).then(()=>toast('已复制 LaTeX 公式。')).catch(()=>toast(eq.latex));
      }
    }
    if(act==='refine-eq'){
      const part=doc.sections.find(s=>s.id===b.dataset.sid);
      if(part){errors.delete('eq:'+doc.id+':'+part.id);refineEquations(doc,part);}
    }
    if(act==='remove-doc'){
      if(confirm('确定从当前浏览器移除《'+doc.title+'》及其本地缓存吗？')){
        if(expanded===doc.id)expanded=null;
        removeDocument(doc.id);
        toast('已移除论文及本地缓存。');
      }
      return;
    }
    if(act==='outline'){outlineClosed=!outlineClosed;rerender();}
    if(act==='pdf-page'){
      const p=Number(b.dataset.page);
      const pdfHost=$('ps-pdf');
      if(p && pdfHost){
        b.parentElement?.querySelectorAll('[data-ps="pdf-page"]').forEach(btnEl=>btnEl.classList.toggle('ps-tab-active',btnEl===b));
        pdfHost.textContent='正在载入第 '+p+' 页…';
        paintPdf(pdfHost,doc,sec,data.marks,onPage(doc,sec),p);
      }
    }
    if(act==='toggle-refs'){refsOpen=!refsOpen;const panel=$('ps-refs-panel');if(panel)panel.hidden=!refsOpen;else rerender();}
    if(act==='refs-tab'){refsTab=b.dataset.tab||'all';const panel=$('ps-refs-panel');if(panel)panel.outerHTML=referencesPanel(doc);else rerender();}
    if(act==='cite-jump' && !window.getSelection()?.toString()){
      const keys=(b.dataset.citeKeys||'').split(',').filter(Boolean);
      if(keys.length)openCitationJump(doc,keys);
    }
    if(act==='cite-explore'){
      const q=(b.dataset.citeQuery||'').trim();
      if(q){if($('detail-dialog')?.open)$('detail-dialog').close();bridge.search?.(q);}
    }
    if(act==='cite-plan'){
      const resolved=resolvedRefs.get(doc.id+':'+(b.dataset.citeKey||''));
      if(resolved?.paper)bridge.addPaperToPlan?.(resolved.paper);
    }
    if(act==='locate')locate(doc,b.dataset.sid,b.dataset.index);
    if(act==='previous'||act==='next')turn(doc,sec,act==='next'?1:-1);
    if(act==='translate'){const part=doc.sections.find(s=>s.id===b.dataset.sid);if(part){errors.delete('tr:'+doc.id+':'+part.id);translate(doc,part,true);}}
    if(act==='ask'&&selection){data.quotes.reading=selection.quote;save();$('ps-picker').hidden=true;refreshChat(doc,page);$('ps-message').focus();}
    if(['highlight','underline','note'].includes(act)&&selection?.docId===doc.id){
      const entry={...selection};
      if(!entry.parts.length && act!=='note'){toast('请在原页下方的对照文字中选择要同步标记的句子。');return;}
      if(act==='note'){
        $('ps-picker').hidden=true;
        showDialog('<h2 id="dialog-title">写批注</h2><blockquote>'+esc(entry.quote)+'</blockquote><form id="ps-note-form"><textarea id="ps-note" required maxlength="4000" rows="4" placeholder="写下你的想法"></textarea><button class="primary-button">保存批注</button></form>');
        $('ps-note-form').onsubmit=ev=>{ev.preventDefault();const note=$('ps-note').value.trim();if(!note)return;$('detail-dialog').close();applyMark(doc,entry,act,note);};$('ps-note').focus();
      }else applyMark(doc,entry,act);
    }
    if(act==='manage-mark' && !window.getSelection()?.toString())showMarks(doc,b.dataset.mids.split(' '));
    if(act==='edit-mark'){
      const mark=data.marks.find(m=>m.id===b.dataset.mid);if(!mark)return;
      if($('detail-dialog')?.open)$('detail-dialog').close();
      showDialog('<h2 id="dialog-title">编辑批注</h2><form id="ps-edit-note"><textarea id="ps-note" required maxlength="4000">'+esc(mark.note)+'</textarea><button class="primary-button">保存批注</button></form>');
      $('ps-edit-note').onsubmit=e=>{e.preventDefault();const v=$('ps-note').value.trim();if(!v)return;mark.note=v;save();$('detail-dialog').close();rerender();};$('ps-note').focus();
    }
    if(act==='remove-mark'){
      data.marks=data.marks.filter(m=>m.id!==b.dataset.mid);save();if($('detail-dialog')?.open)$('detail-dialog').close();window.getSelection()?.removeAllRanges();rerender();toast('已移除标记');
    }
    if(act==='clear-quote'){data.quotes[page]='';save();refreshChat(doc,page);}
    if(act==='finish'){
      if(!session(doc).finished){session(doc).finished=true;if(doc.linkedPaperId)bridge.markRead(doc.linkedPaperId);
        addRecord({type:'reading',title:'完成阅读：'+doc.title,topic:doc.topic||doc.title,evidence:'阅读空间已标记读完；保存标注 '+data.marks.length+' 条。',source:{page:'reading',docId:doc.id,sectionId:sec.id,label:doc.title}});}
      makeCard(doc);expanded=doc.id;save();location.hash='experiment';
    }
    if(act==='card'){state.activeDocId=b.dataset.doc;expanded=expanded===b.dataset.doc?'':b.dataset.doc;save();rerender();}
    if(act==='analysis'){errors.delete('study:'+doc.id);analyze(doc);}
    if(act==='history'){legacy='reading';rerender();}
  });
  async function ingestExternal({ file = null, title = '', topic = '', text = '', filename = '粘贴文本', statusEl = null, navigateTo = '#reading' } = {}) {
    try {
      if (!file && !String(text || '').trim()) throw Error('请选择文件或粘贴正文。');
      if (file && (!/\.(?:pdf|txt|md)$/i.test(file.name) || file.size > 30 * 1024 * 1024)) throw Error('请选择 30 MB 以内的 PDF、Markdown 或 TXT。');
      if (state.documents.filter(d => d.kind === 'imported').length >= 30) throw Error('当前浏览器已保存 30 份导入材料，可先移除不再需要的论文。');
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.dataset.state = 'loading';
        statusEl.innerHTML = `<span class="spinner"></span><span>正在解析「${esc(file?.name || title || '论文')}」并构建目录与实验依据…</span>`;
      }
      const isPdf = Boolean(file && /\.pdf$/i.test(file.name));
      const rawText = isPdf ? '' : file ? await file.text() : String(text || '').trim();
      if (!isPdf && (!rawText.trim() || rawText.length > 300000)) throw Error('正文为空或超过 300,000 字符。');
      const sections = isPdf ? await parsePdf(file) : textSections(rawText);
      const resolvedTitle = String(title || '').trim()
        || file?.name.replace(/\.[^.]+$/, '')
        || rawText.split('\n')[0]?.replace(/^#+\s*/, '').slice(0, 80)
        || '导入论文';
      const doc = {
        id: uid('document'),
        title: resolvedTitle.slice(0, 200),
        sections,
        layoutVersion: isPdf ? layoutVersion : undefined,
        kind: 'imported',
        hasPdf: isPdf,
        storedInIdb: true,
        sectionCount: sections.length,
        source: '用户导入 · ' + (file?.name || filename),
        createdAt: now(),
        topic: String(topic || '').trim().slice(0, 150)
      };
      if (isPdf) await storePdf(doc.id, file);
      makeCard(doc);
      await storePaperData(doc.id, { sections: doc.sections, study: doc.study, translations: {} }).catch(() => {});
      const previous = state.activeDocId;
      state.documents.push(doc);
      state.activeDocId = doc.id;
      if (!save()) {
        state.activeDocId = previous;
        state.documents.pop();
        throw Error('浏览器空间不足，本次未完成导入。');
      }
      expanded = doc.id;
      legacy = '';
      if (statusEl) {
        statusEl.dataset.state = 'done';
        statusEl.textContent = `已导入《${doc.title}》，正在进入阅读空间…`;
      }
      if (navigateTo) location.hash = navigateTo;
      rerender();
      analyze(doc);
      toast(sections.some(s => s.textSkipped) ? '已导入（超出 50 万字符的末尾页保留 PDF 原页浏览），实验解读卡已同步。' : '已导入，阅读空间与实验解读卡已同步。');
      return true;
    } catch (error) {
      const msg = error.message || '导入失败，请检查文件格式。';
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.dataset.state = 'error';
        statusEl.textContent = msg;
      }
      toast(msg);
      return false;
    }
  }
  return {render,importForm,ingestExternal,setLegacy(page){legacy=page;},get legacy(){return legacy;}};
}
