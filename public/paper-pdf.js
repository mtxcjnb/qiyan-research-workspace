import {heading,paragraphs,sentences} from './paper-content.js';
import {pageLayout,isBodyTitle,detectFootnotes,joinPdfLine} from './paper-layout.js';
import {applyMathLayout,sanitizePdfText,isDisplayEquationLine,isEquationFragment,rowsToDisplayLatex,brokenText} from './paper-math.js';
export const layoutVersion=6;
let database;
const tasks=new WeakMap();
async function files(storeName, mode, action) {
  database ||= new Promise((resolve,reject)=>{
    const r=indexedDB.open('qiyan-paper-originals',2);
    r.onupgradeneeded=()=>{
      if(!r.result.objectStoreNames.contains('pdf'))r.result.createObjectStore('pdf');
      if(!r.result.objectStoreNames.contains('paper-data'))r.result.createObjectStore('paper-data');
    };
    r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);
  }).catch(e=>{database=null;throw e;});
  const db=await database;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,mode),req=action(tx.objectStore(storeName));
    tx.oncomplete=()=>resolve(req.result);tx.onerror=tx.onabort=()=>reject(tx.error);
  });
}
export const storePdf=(id,file)=>files('pdf','readwrite',s=>s.put(file,id));
export const getPdf=id=>files('pdf','readonly',s=>s.get(id));
export const deletePdf=id=>files('pdf','readwrite',s=>s.delete(id)).catch(()=>{});
export const storePaperData=(id,data)=>files('paper-data','readwrite',s=>s.put(data,id));
export const getPaperData=id=>files('paper-data','readonly',s=>s.get(id));
export const deletePaperData=id=>files('paper-data','readwrite',s=>s.delete(id)).catch(()=>{});
export async function openPdf(file) {
  const lib=await import('/vendor/pdf.mjs');
  lib.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.mjs';
  const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
    cMapUrl:'/pdf-assets/cmaps/',cMapPacked:true,standardFontDataUrl:'/pdf-assets/standard_fonts/',
    wasmUrl:'/pdf-assets/wasm/',useSystemFonts:true});
  const pdf=await task.promise;tasks.set(pdf,task);return pdf;
}
async function bookmarks(pdf) {
  const map=new Map();
  async function visit(items,level) {
    for(const item of items||[]){
      try {
        const d=typeof item.dest==='string'?await pdf.getDestination(item.dest):item.dest;
        if(d){
          const n=typeof d[0]==='number'?d[0]+1:(await pdf.getPageIndex(d[0]))+1;
          const list=map.get(n)||[];list.push({title:item.title.trim(),level,top:d[1]?.name==='XYZ'?d[3]:null});map.set(n,list);
        }
      } catch { /* A broken PDF destination does not invalidate the rest of its outline. */ }
      await visit(item.items,level+1);
    }
  }
  await visit(await pdf.getOutline(),1);return map;
}
function pageLines(items) {
  const lines=[];let line;
  for(const rawItem of items){
    const str=sanitizePdfText(rawItem.str||'');
    if(!str.trim())continue;
    const t=str===rawItem.str?rawItem:{...rawItem,str};
    const [,,,,x,y]=t.transform,h=Math.max(1,t.height);
    if(!line || Math.abs(y-line.y)>h*.52 || x-line.end>h*2.8 || x<line.x-3){
      line={x,y,h,end:x,text:'',items:[]};lines.push(line);
    }
    line.text+=(line.text && x-line.end>h*.12?' ':'')+t.str;
    line.items.push(t);line.end=x+t.width;
  }
  return lines;
}
export function shouldBreakParagraph(prev, curr, colLeft = null) {
  if (!prev) return false;
  const gap = prev.y - curr.y;
  const prevText = (prev.text || '').trim();
  const currText = (curr.text || '').trim();
  const endsSentence = /[.!?。！？:]["”’)\]]?$/.test(prevText);
  if (gap < 0) {
    // Column wrap: merge seamlessly when previous column ended mid-sentence and next column isn't indented/list-started
    const indented = colLeft !== null && (curr.x - colLeft) > curr.h * 0.85;
    const listStart = /^(?:\d+[.)]\s|[a-z]\)\s|[•●▪\-]\s|\[\d+\]\s)/.test(currText);
    return endsSentence || indented || listStart;
  }
  if (gap > Math.max(curr.h, prev.h) * 1.65) return true;
  if (curr.x - prev.x > curr.h * 0.9 && !/[A-Za-z]-$/.test(prevText)) return true;
  if (endsSentence && prev.end - curr.end < -curr.h * 2) return true;
  return false;
}
export async function parsePdf(file) {
  const pdf=await openPdf(file);
  try {
    if(pdf.numPages>200)throw Error('PDF 超过 200 页，请拆分或仅保留核心章节后导入。');
    const MAX_TEXT_CHARS=500000;
    const outline=await bookmarks(pdf),sections=[],lib=await import('/vendor/pdf.mjs');let length=0;
    const entriesInOrder=[...outline.entries()].sort(([a],[b])=>a-b).flatMap(([,entries])=>entries);
    const firstBody=entriesInOrder.findIndex(e=>/^(?:abstract$|摘要$|(?:1[.、]?\s+)?introduction$|引言$|1[.、]?\s+\p{L})/iu.test(e.title));
    const bodyEntries=new Set(entriesInOrder.slice(Math.max(0,firstBody)));
    const author=(await pdf.getMetadata().catch(()=>null))?.info?.Author?.toLowerCase()||'';
    let inReferences=false;
    for(let n=1;n<=pdf.numPages;n++){
      if(length>=MAX_TEXT_CHARS){
        sections.push({id:'s'+sections.length,title:'第 '+n+' 页',level:1,page:n,text:'',isHeading:false,textSkipped:true});
        continue;
      }
      const page=await pdf.getPage(n),lines=pageLines((await page.getTextContent()).items);
      const vp=page.getViewport({scale:1});
      const pageStarts=new Map();
      const figures=await pageLayout(page,lines,lib),owners=new Map(), rowLines=new Map();
      const {footnoteLines,footnotes}=detectFootnotes(lines,figures.rules||[],vp,figures,inReferences);
      const bodyLines=lines.filter(l=>!footnoteLines.has(l));
      const leftMargin=bodyLines.length?Math.min(...bodyLines.filter(l=>l.x<vp.width*.48).map(l=>l.x)):0;
      const rightMarginCandidates=bodyLines.filter(l=>l.x>=vp.width*.46).map(l=>l.x);
      const rightMargin=rightMarginCandidates.length?Math.min(...rightMarginCandidates):null;
      const heights=bodyLines.map(l=>l.h).sort((a,b)=>a-b),median=heights[Math.floor(heights.length/2)]||12;
      const entries=outline.get(n)||[], anchors=new Map();
      const norm=s=>s.toLowerCase().replace(/\s/g,'');
      for(const entry of entries){
        let at=lines.findIndex(l=>norm(l.text)===norm(entry.title));
        if(at<0 && Number.isFinite(entry.top) && lines.length)at=lines.reduce((best,l,i)=>Math.abs(l.y-entry.top)<Math.abs(lines[best].y-entry.top)?i:best,0);
        if(at<0)at=0;
        const bucket=anchors.get(at)||[];bucket.push(entry);anchors.set(at,bucket);
      }
      let cur,prev;
      let afterFormula=false;
      const start=(h,i)=>{afterFormula=false;cur={id:'s'+sections.length,title:h.title,level:h.level,page:n,y:lines[i]?.y,text:''};cur.isHeading=isBodyTitle(h.title,bodyEntries.has(h),outline.size>0) && !(h.title.length>3 && author.includes(h.title.toLowerCase()));
        if(/^(?:(?:\d+(?:\.\d+)*[.、]?\s*)?(?:references|bibliography|参考文献))\s*$/i.test(h.title.trim()))inReferences=true;
        if(lines[i] && h.title===lines[i].text && !entries.includes(h))pageStarts.set(cur,lines[i]);sections.push(cur);prev=null;};
      for(let i=0;i<Math.max(lines.length,1);i++){
        const l=lines[i];
        const list=anchors.get(i);
        if(list)for(const h of list)start(h,i);
        if(l && footnoteLines.has(l))continue;
        const h=l && (heading(l.text) || (l.h>median*1.19 && l.text.length<90?{title:l.text,level:2}:null));
        if(!list && h)start(h,i);
        if(!cur)start({title:'第 '+n+' 页',level:1},i);
        if(l)owners.set(l,cur);
        if(!l || ((list||h) && norm(l.text)===norm(cur.title)))continue;
        const formula=isDisplayEquationLine(l,median);
        if(formula){
          // Group stacked numerator/denominator, summation limits, aligned rows, and right-margin equation tags into one equation block.
          const group=[l];
          while(i+1<lines.length && !anchors.has(i+1) && !footnoteLines.has(lines[i+1])){
            const next=lines[i+1];
            const prevRow=group.at(-1);
            const sameBaseline=Math.abs(next.y-prevRow.y)<Math.max(median,prevRow.h)*.82;
            const stackedBelow=prevRow.y-next.y>0 && prevRow.y-next.y<Math.max(median,prevRow.h)*2.15;
            if(sameBaseline || (stackedBelow && (isDisplayEquationLine(next,median) || isEquationFragment(next)))){
              group.push(lines[++i]);
              continue;
            }
            break;
          }
          const box=[...vp.convertToViewportPoint(Math.min(...group.map(t=>t.x))-3,Math.min(...group.map(t=>t.y-t.h*.4))),...vp.convertToViewportPoint(Math.max(...group.map(t=>t.end))+3,Math.max(...group.map(t=>t.y+t.h*1.25)))];
          const number=cur.text?cur.text.split(/\n\s*\n/).length:0;
          rowLines.set(cur.id+':'+number,{section:cur,index:number,rows:group});
          (cur.facsimiles||={})[number]=[Math.min(box[0],box[2])/vp.width,Math.min(box[1],box[3])/vp.height,Math.abs(box[2]-box[0])/vp.width,Math.abs(box[3]-box[1])/vp.height];
          const rawEq=group.map(t=>t.text.trim()).filter(Boolean).join('\n');
          const localLatex=rowsToDisplayLatex(group,figures.mathRules||[]);
          (cur.equations||={})[number]={
            raw:rawEq,
            latex:localLatex,
            hasBroken:brokenText(rawEq),
            needsRefine:brokenText(rawEq) || group.length>1 || /[\\/]/.test(rawEq),
            refined:false
          };
          cur.text+=(cur.text?'\n\n':'')+`$$${localLatex || rawEq}$$`;
          prev=null;afterFormula=true;continue;
        }
        const colLeft=(rightMargin!==null && l.x>=vp.width*.46)?rightMargin:leftMargin;
        const para=shouldBreakParagraph(prev,l,colLeft);
        if(!cur.text || para || afterFormula){
          cur.text+=(cur.text?'\n\n':'')+l.text.trim();
        } else {
          cur.text=joinPdfLine(cur.text,l.text);
        }
        prev=l;afterFormula=false;
        const index=cur.text.split(/\n\s*\n/).length-1;
        const key=cur.id+':'+index;
        if(!rowLines.has(key))rowLines.set(key,{section:cur,index,rows:[]});
        rowLines.get(key).rows.push(l);
        length+=l.text.length;
      }
      if(footnotes.length){
        const pageSections=sections.filter(s=>s.page===n);
        const owner=pageSections.at(-1);
        if(owner)owner.footnotes=footnotes;
      }
      const covered=new Set();
      for(const {members,...figure} of figures){
        members.forEach(l=>covered.add(l));
        const owner=members.map(l=>owners.get(l)).find(Boolean)||sections.find(s=>s.page===n);
        (owner.visuals||=[]).push(figure);
      }
      for(const [s,l] of pageStarts){
        if(covered.has(l)){s.isHeading=false;continue;}
        if(!s.isHeading && l.text.length>24 && /[.!?。]$/.test(l.text) && !/et al\.$/i.test(l.text))s.leadText=l.text;
      }
      for(const {section,index,rows} of rowLines.values()){
        if(rows.every(l=>covered.has(l)))(section.hiddenRows||=[]).push(index);
      }
      applyMathLayout(rowLines,vp,figures.mathRules||[]);
      page.cleanup();
    }
    return sections;
  } finally {await tasks.get(pdf).destroy();}
}
let cached=null,serial=0;
// Link the text layer to the same sentence identifiers used by the bilingual view.
function visibleMarks(doc,page,items,marks){
  const compact=s=>s.replace(/\s+/g,'');
  const plain=items.map(t=>compact(t.str||'')).join('');
  const ranges=[];let cursor=0;
  for(const sec of doc.sections.filter(s=>s.page===page)){
    paragraphs(sec).forEach((p,i)=>sentences(p).forEach((sentence,j)=>{
      const raw=compact(sentence);
      if(!raw)return;
      const at=plain.indexOf(raw,cursor);if(at<0)return;
      cursor=at+raw.length;
      for(const m of marks){
        for(const part of m.parts.filter(r=>r.key===sec.id+':'+i+':'+j)){
          ranges.push({start:at+(m.lang==='en'?compact(sentence.slice(0,part.from)).length:0),
            end:at+(m.lang==='en'?compact(sentence.slice(0,part.to)).length:raw.length),kind:m.kind,id:m.id});
        }
      }
    }));
  }
  return ranges;
}
export async function paintPdf(host,doc,sec,marks=[],sections=[sec]) {
  const token=++serial;
  try{
    if(cached?.id!==doc.id){
      const file=await getPdf(doc.id);if(!file)throw Error('原 PDF 在当前浏览器中不可用，请重新导入。');
      const pdf=await openPdf(file);
      if(!host.isConnected || serial!==token){await tasks.get(pdf).destroy();return;}
      if(cached){URL.revokeObjectURL(cached.url);await tasks.get(cached.pdf).destroy();}
      cached={id:doc.id,pdf,url:URL.createObjectURL(file)};
    }
    const {pdf,url}=cached, page=await pdf.getPage(sec.page||1);
    if(!host.isConnected || serial!==token)return;
    const native=host.closest('.ps-paper')?.querySelector('[data-original]');if(native)native.href=url+'#page='+(sec.page||1);
    const vp=page.getViewport({scale:1}),view=page.getViewport({scale:Math.min(2.4,Math.max(1,host.clientWidth*devicePixelRatio/vp.width))});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
    canvas.setAttribute('aria-label','PDF 原页 '+sec.page);
    await page.render({canvas,viewport:view}).promise;
    if(!host.isConnected || serial!==token)return;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+vp.width+' '+vp.height);
    const items=(await page.getTextContent()).items;
    const pins=new Map();
    const marksOnPage=visibleMarks(doc,sec.page,items,marks);let pos=0;
    for(const item of items){
      const start=pos;pos+=(item.str||'').replace(/\s+/g,'').length;
      if(!item.str?.trim() || !item.width)continue;
      const [x,y]=vp.convertToViewportPoint(item.transform[4],item.transform[5]);
      for(const mark of marksOnPage.filter(m=>m.end>start&&m.start<pos)){
        const a=Math.max(start,mark.start),b=Math.min(pos,mark.end),len=Math.max(1,pos-start),h=item.height||12;
        if(!pins.has(mark.id))pins.set(mark.id,y/vp.height);
        const left=x+item.width*(a-start)/len,width=item.width*(b-a)/len;
        const note=mark.kind==='note',under=mark.kind==='underline';
        const shape=document.createElementNS(svg.namespaceURI,note?'line':'rect');
        const style=note
          ? {x1:left,x2:left+width,y1:y+3.4,y2:y+3.4,stroke:'#2659a6','stroke-width':1.2,'stroke-dasharray':'1 2','stroke-linecap':'round'}
          : {x:left,y:under?y+1:y-h,width,height:under?1.4:h*1.15,fill:under?'#087768':'#f9cc38',opacity:under ? .9 : .32};
        Object.entries({...style,'data-mid':mark.id,'data-text-top':y-h,'pointer-events':'none'}).forEach(([k,v])=>shape.setAttribute(k,v));
        svg.append(shape);
      }
      const node=document.createElementNS(svg.namespaceURI,'text');
      Object.entries({x,y,'font-size':item.height||12,textLength:Math.abs(item.width),lengthAdjust:'spacingAndGlyphs'}).forEach(([k,v])=>node.setAttribute(k,v));
      node.textContent=item.str;svg.append(node);
    }
    host.replaceChildren(canvas,svg);
    svg.addEventListener('click',event=>{
      if(window.getSelection()?.toString())return;
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
      const ids=[...svg.querySelectorAll('[data-mid]')].filter(r=>{
        const b=r.getBBox();return point.x>=b.x && point.x<=b.x+b.width && point.y>=Number(r.dataset.textTop)-1 && point.y<=b.y+b.height+2;
      }).map(r=>r.dataset.mid);
      if(ids.length)host.dispatchEvent(new CustomEvent('paper-mark-click',{bubbles:true,detail:[...new Set(ids)]}));
    });
    const positions=[];
    for(const m of marks){
      let y=m.pdfAnchor?.page===sec.page?m.pdfAnchor.y:pins.get(m.id);
      if(y==null)continue;
      if(m.kind!=='note')continue;
      const pin=document.createElement('button');pin.className='ps-note-pin';pin.type='button';pin.dataset.ps='manage-mark';pin.dataset.mids=m.id;
      pin.textContent='批注';pin.title=m.note;pin.setAttribute('aria-label','查看批注：'+m.note);
      const gap=22/Math.max(1,canvas.getBoundingClientRect().height);
      while(positions.some(p=>Math.abs(p-y)<gap))y+=gap;
      positions.push(y);pin.style.top=Math.min(98,100*y)+'%';host.append(pin);
    }
    sections.forEach(paintCrops);
  } catch(e){if(host.isConnected)host.textContent='原页预览未完成。'+e.message;}
}

export async function figureCanvas(doc,sec,figure){
  const file=await getPdf(doc.id),pdf=await openPdf(file);
  try{
    const page=await pdf.getPage(sec.page),vp=page.getViewport({scale:1}),[x,y,w,h]=figure.rect;
    const scale=Math.min(3.5,2500/Math.max(w*vp.width,h*vp.height));
    const view=page.getViewport({scale}),canvas=document.createElement('canvas');
    canvas.width=Math.ceil(w*view.width);canvas.height=Math.ceil(h*view.height);
    await page.render({canvas,viewport:view,transform:[1,0,0,1,-x*view.width,-y*view.height]}).promise;
    return canvas;
  }finally{await tasks.get(pdf).destroy();}
}
export function paintCrops(sec){
  const source=document.querySelector('#ps-pdf canvas');
  if(!source)return;
  for(const canvas of document.getElementById('ps-text-'+sec.id)?.querySelectorAll('canvas[data-visual]')||[]){
    const figure=sec.visuals[Number(canvas.dataset.visual)];
    const [x,y,w,h]=figure.rect;
    canvas.width=Math.max(1,Math.round(w*source.width));canvas.height=Math.max(1,Math.round(h*source.height));
    canvas.getContext('2d').drawImage(source,x*source.width,y*source.height,w*source.width,h*source.height,0,0,canvas.width,canvas.height);
  }
  if(!sec.facsimiles)return;
  for(const canvas of document.getElementById('ps-lines-'+sec.id)?.querySelectorAll('canvas[data-formula]')||[]){
    const [x,y,w,h]=sec.facsimiles[canvas.dataset.formula];
    canvas.width=Math.max(1,Math.round(w*source.width));canvas.height=Math.max(1,Math.round(h*source.height));
    canvas.getContext('2d').drawImage(source,x*source.width,y*source.height,w*source.width,h*source.height,0,0,canvas.width,canvas.height);
  }
}
