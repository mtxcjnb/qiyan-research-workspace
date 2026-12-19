import {heading,paragraphs,sentences} from './paper-content.js';
import {
  pageLayout,
  isBodyTitle,
  detectFootnotes,
  detectFrontmatter,
  detectPageChrome,
  orderReadingLines,
  isAuthorOrAffiliationText,
  joinPdfLine
} from './paper-layout.js';
import {
  sanitizePdfText,
  isMathFontName,
  detectDisplayEquations,
  reconstructInlineMath
} from './paper-math.js';

export const layoutVersion = 12;
let database;
const tasks = new WeakMap();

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
          const list=map.get(n)||[];list.push({title:item.title.trim(),level,left:d[1]?.name==='XYZ'?d[2]:null,top:d[1]?.name==='XYZ'?d[3]:null});map.set(n,list);
        }
      } catch { /* A broken PDF destination does not invalidate the rest of its outline. */ }
      await visit(item.items,level+1);
    }
  }
  await visit(await pdf.getOutline(),1);return map;
}

function resolveFontInfo(rawItem, styles = {}, page = null) {
  const fontKey = rawItem.fontName || '';
  const styleFamily = styles?.[fontKey]?.fontFamily || '';
  let realName = '';
  try {
    if (fontKey && page?.commonObjs?.has?.(fontKey)) {
      realName = page.commonObjs.get(fontKey)?.name || '';
    }
  } catch { /* ignore unavailable font obj */ }
  const combined = `${realName} ${styleFamily} ${fontKey}`;
  return {
    isMathFont: isMathFontName(combined),
    fontLabel: realName || styleFamily || fontKey
  };
}

// Assemble PDF text items into lines while preserving subscripts/superscripts, tall math operators,
// rotated axis labels/watermarks, and math-font ratios.
export function pageLines(items, styles = {}, page = null) {
  const lines = [];
  let line = null;
  for (const rawItem of items || []) {
    const str = sanitizePdfText(rawItem.str || '');
    if (!str.trim()) continue;
    const [a = 1, b = 0, c = 0, d = 1, x = 0, y = 0] = rawItem.transform || [];
    const fontSize = Math.max(Math.hypot(a, b), Math.hypot(c, d), rawItem.height || 0, 1);
    const rotated = Math.abs(b) > Math.abs(a) * 0.25 || Math.abs(c) > Math.abs(d) * 0.25;
    const width = Math.max(0, rawItem.width || 0);
    const { isMathFont } = resolveFontInfo(rawItem, styles, page);
    const t = {
      ...rawItem,
      str,
      height: rawItem.height || fontSize,
      width,
      isMathFont,
      rotated
    };

    let canJoin = false;
    let isAttachedScript = false;
    if (line && !rotated && !line.rotated) {
      const refH = Math.max(line.baseH, fontSize);
      const hOk = x >= line.x - 3 && (x - line.end) <= refH * 2.45;
      const sameBaseline = Math.abs(y - line.baseY) <= refH * 0.48;
      isAttachedScript = fontSize < line.baseH * 0.88
        && y >= line.baseY - line.baseH * 0.58
        && y <= line.baseY + line.baseH * 0.96
        && x >= line.end - line.baseH * 0.45
        && x <= line.end + line.baseH * 1.15;
      const vOverlap = Math.min(y + fontSize, line.baseY + line.baseH) - Math.max(y, line.baseY);
      const tallMathAligned = !sameBaseline
        && vOverlap > Math.min(fontSize, line.baseH) * 0.30
        && (fontSize > line.baseH * 1.15 || line.baseH > fontSize * 1.15)
        && x >= line.x - 4
        && (x - line.end) <= refH * 2.2;
      canJoin = hOk && (sameBaseline || isAttachedScript || tallMathAligned);
    }

    if (!canJoin) {
      line = {
        x,
        y,
        h: fontSize,
        baseY: y,
        baseH: fontSize,
        end: x + width,
        rotated,
        text: '',
        items: [],
        mathChars: 0,
        totalChars: 0,
        mathFontRatio: 0
      };
      lines.push(line);
    }

    const gap = line.items.length ? (x - line.end) : 0;
    const needSpace = Boolean(
      line.text
      && !isAttachedScript
      && !line.text.endsWith(' ')
      && !str.startsWith(' ')
      && gap > line.baseH * 0.13
    );
    line.text += (needSpace ? ' ' : '') + str;
    line.items.push(t);
    line.end = Math.max(line.end, x + width);
    if (!rotated && fontSize >= line.baseH * 0.88) {
      line.baseH = Math.max(line.baseH, fontSize);
      line.baseY = y;
      line.y = y;
      line.h = line.baseH;
    }
    const charLen = str.replace(/\s+/g, '').length;
    line.totalChars += charLen;
    if (isMathFont) line.mathChars += charLen;
    line.mathFontRatio = line.mathChars / Math.max(1, line.totalChars);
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
  const prevIsListStart = /^(?:\d+[.)]\s+|[a-z]\)\s+|[•●▪\-–—]\s+|\[\d+\]\s+)/.test(prevText);
  const hangingIndent = prevIsListStart && !endsSentence && curr.x > prev.x && (curr.x - prev.x) <= curr.h * 2.8;
  if (curr.x - prev.x > curr.h * 0.9 && !/[A-Za-z]-$/.test(prevText) && !hangingIndent) return true;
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
      const page=await pdf.getPage(n);
      const vp=page.getViewport({scale:1});
      const textContent=await page.getTextContent();
      const lines=pageLines(textContent.items,textContent.styles,page);

      // 1) Extract figures, tables, algorithms, and their captions BEFORE body text assembly
      const figures=await pageLayout(page,lines,lib,vp);
      const visualLines=new Set(figures.flatMap(v=>v.members||[]));

      // 2) Filter out vertical margin stamps, page numbers, and running conference headers
      const chromeLines=detectPageChrome(lines,vp,visualLines);

      // 3) Extract footnotes (excluding visuals & chrome)
      const {footnoteLines,footnotes}=detectFootnotes(lines,figures.rules||[],vp,figures,inReferences,chromeLines,n===1);

      // 4) Pure body lines in true 1-column / 2-column reading order (ZERO figure/table/caption/footnote/watermark leakage)
      const rawBodyLines=lines.filter(l=>!visualLines.has(l) && !chromeLines.has(l) && !footnoteLines.has(l) && !l.rotated);
      const orderedLines=orderReadingLines(rawBodyLines,vp);

      const leftCandidates=orderedLines.filter(l=>l.x<vp.width*.48).map(l=>l.x);
      const leftMargin=leftCandidates.length?Math.min(...leftCandidates):0;
      const rightCandidates=orderedLines.filter(l=>l.x>=vp.width*.46).map(l=>l.x);
      const rightMargin=rightCandidates.length?Math.min(...rightCandidates):null;
      const heights=(orderedLines.length?orderedLines:lines).map(l=>l.h).sort((a,b)=>a-b);
      const median=heights[Math.floor(heights.length/2)]||11;

      // 5) On Page 1, identify authors, affiliations, emails, and venue metadata so they are NEVER translated
      const frontmatterLines=n===1?detectFrontmatter(orderedLines,vp,median,author):new Set();

      // 6) Extract standalone display equations with 2D fraction/limit reconstruction BEFORE paragraph building
      const {lineToGroup:eqMap}=detectDisplayEquations(orderedLines,figures.mathRules||[],vp,median,frontmatterLines);

      const entries=outline.get(n)||[], anchors=new Map();
      const norm=s=>String(s||'').toLowerCase().replace(/\s+/g,'');
      // Require whitespace or section punctuation after section numbers / uppercase Roman numerals so words starting with I/V/X/L/C/D/M are never corrupted!
      const stripSecNum=s=>String(s||'').replace(/^(?:§\s*)?(?:\d+(?:\.\d+)*[.、)]?\s+|[IVXLCM]+[.、)]\s*|[IVXLCM]+\s+)/,'').toLowerCase().replace(/\s+/g,'');
      const midX=vp.width*0.5;
      const twoColPage=orderedLines.some(l=>l.end<midX-4) && orderedLines.some(l=>l.x>midX+4);
      for(const entry of entries){
        const targetNorm=norm(entry.title), targetStripped=stripSecNum(entry.title);
        // 1) Exact match, 2) Match ignoring leading section numbers (e.g. "4 SARATHI: ..." vs "Sarathi: ..."),
        // 3) Wrapped multi-line heading match
        let at=orderedLines.findIndex(l=>norm(l.text)===targetNorm);
        if(at<0 && targetStripped.length>=3){
          at=orderedLines.findIndex(l=>stripSecNum(l.text)===targetStripped);
        }
        if(at<0 && targetStripped.length>=6){
          at=orderedLines.findIndex((l,idx)=>{
            const combined=stripSecNum(l.text+(orderedLines[idx+1]?' '+orderedLines[idx+1].text:''));
            return combined.startsWith(targetStripped) && stripSecNum(l.text).length>=3;
          });
        }
        // 4) Column-aware XYZ coordinate fallback (never jump to the opposite column at the same y!)
        if(at<0 && Number.isFinite(entry.top) && orderedLines.length){
          const inRight=twoColPage && Number.isFinite(entry.left) && entry.left>=vp.width*0.44;
          const inLeft=twoColPage && Number.isFinite(entry.left) && entry.left<vp.width*0.44;
          const candidates=orderedLines.map((l,i)=>({l,i})).filter(({l})=>{
            const cx=(l.x+l.end)/2;
            if(inRight)return cx>=midX-12;
            if(inLeft)return cx<=midX+12;
            return true;
          });
          const pool=candidates.length?candidates:orderedLines.map((l,i)=>({l,i}));
          at=pool.reduce((best,cur)=>Math.abs(cur.l.y-entry.top)<Math.abs(best.l.y-entry.top)?cur:best,pool[0]).i;
        }
        if(at<0)at=0;
        const bucket=anchors.get(at)||[];bucket.push(entry);anchors.set(at,bucket);
      }

      const pageStarts=new Map();
      const rowLines=new Map();
      const emittedEq=new Set();
      let cur=null, prev=null, afterSpecial=false, inFrontmatterPara=false;

      const start=(h,i)=>{
        afterSpecial=false;
        inFrontmatterPara=false;
        cur={id:'s'+sections.length,title:h.title,level:h.level,page:n,y:orderedLines[i]?.y ?? vp.height,text:''};
        cur.isHeading=isBodyTitle(h.title,bodyEntries.has(h),outline.size>0) && !(h.title.length>3 && author.includes(h.title.toLowerCase()));
        if(/^(?:(?:\d+(?:\.\d+)*[.、]?\s*)?(?:references|bibliography|参考文献))\s*$/i.test(h.title.trim()))inReferences=true;
        if(orderedLines[i] && h.title===orderedLines[i].text && !entries.includes(h))pageStarts.set(cur,orderedLines[i]);
        sections.push(cur);
        prev=null;
      };

      for(let i=0;i<Math.max(orderedLines.length,1);i++){
        const l=orderedLines[i];
        const list=anchors.get(i);
        if(list)for(const h of list)start(h,i);
        const isFm=Boolean(l && frontmatterLines.has(l));
        const isEq=Boolean(l && eqMap.has(l));
        // Support IEEE/ACM inline abstract line: "Abstract—Large language models..." or "Abstract. ..."
        const inlineAbs=l && !isFm && !isEq && !list && n<=2 ? l.text.trim().match(/^(abstract|摘要)\s*[—–\-.:：]\s*(.+)$/i) : null;
        if(inlineAbs){
          start({title:inlineAbs[1],level:1},i);
          const restText=inlineAbs[2].trim();
          if(restText){
            cur.text=restText;
            const syntheticLine={...l,text:restText,items:[]};
            rowLines.set(cur.id+':0',{section:cur,index:0,rows:[syntheticLine]});
            prev=l;afterSpecial=false;inFrontmatterPara=false;
            length+=restText.length;
          }
          continue;
        }
        const rawHeading=l && !isFm && !isEq && !isAuthorOrAffiliationText(l.text) && (heading(l.text) || (l.h>median*1.19 && l.text.length<90?{title:l.text,level:2}:null));
        // Only split into a new section when the heading is genuinely a body heading (avoid swallowing numbered list items!)
        const h=rawHeading && (isBodyTitle(rawHeading.title,false,outline.size>0) || (l.h>median*1.15 && !/[.,;:-]$/.test(rawHeading.title.trim()))) ? rawHeading : null;
        if(!list && h)start(h,i);
        if(!cur)start({title:'第 '+n+' 页',level:1},i);
        // Never drop a line unless its text is actually rendered as cur.title (cur.isHeading === true)
        if(!l || ((list||h) && cur.isHeading && (norm(l.text)===norm(cur.title) || stripSecNum(l.text)===stripSecNum(cur.title))))continue;

        // Emit display equation as its own isolated LaTeX block (never merged into prose)
        if(isEq){
          const eq=eqMap.get(l);
          if(emittedEq.has(eq))continue;
          emittedEq.add(eq);
          const number=cur.text?cur.text.split(/\n\s*\n/).length:0;
          if(eq.box)(cur.facsimiles||={})[number]=eq.box;
          (cur.equations||={})[number]={
            raw:eq.raw,
            latex:eq.latex,
            hasBroken:eq.hasBroken,
            needsRefine:eq.needsRefine,
            refined:false
          };
          cur.text+=(cur.text?'\n\n':'')+`$$${eq.latex || eq.raw}$$`;
          prev=null;afterSpecial=true;inFrontmatterPara=false;
          continue;
        }

        // Emit Page-1 author & affiliation block separately (marked noTranslateRows + frontmatterRows)
        if(isFm){
          const newBlock=!inFrontmatterPara || !prev || (prev.y-l.y)>Math.max(prev.h,l.h)*2.1 || (prev.y-l.y)<-10;
          if(!cur.text || newBlock){
            cur.text+=(cur.text?'\n\n':'')+l.text.trim();
          } else {
            cur.text+='\n'+l.text.trim();
          }
          const idx=cur.text.split(/\n\s*\n/).length-1;
          (cur.noTranslateRows||=[]);
          if(!cur.noTranslateRows.includes(idx))cur.noTranslateRows.push(idx);
          (cur.frontmatterRows||=[]);
          if(!cur.frontmatterRows.includes(idx))cur.frontmatterRows.push(idx);
          prev=l;afterSpecial=false;inFrontmatterPara=true;
          continue;
        }

        const colLeft=(rightMargin!==null && l.x>=vp.width*.46)?rightMargin:leftMargin;
        const para=inFrontmatterPara || afterSpecial || shouldBreakParagraph(prev,l,colLeft);
        if(!cur.text || para){
          cur.text+=(cur.text?'\n\n':'')+l.text.trim();
        } else {
          cur.text=joinPdfLine(cur.text,l.text);
        }
        prev=l;afterSpecial=false;inFrontmatterPara=false;
        const index=cur.text.split(/\n\s*\n/).length-1;
        const key=cur.id+':'+index;
        if(!rowLines.has(key))rowLines.set(key,{section:cur,index,rows:[]});
        rowLines.get(key).rows.push(l);
        length+=l.text.length;
      }

      // Apply inline LaTeX math reconstruction & secondary author/affiliation check to prose paragraphs
      for(const {section,index,rows} of rowLines.values()){
        const raw=rows.map(r=>r.text.trim()).reduce((acc,part)=>joinPdfLine(acc,part),'');
        if(isAuthorOrAffiliationText(raw)){
          (section.noTranslateRows||=[]);
          if(!section.noTranslateRows.includes(index))section.noTranslateRows.push(index);
          if(n===1){
            (section.frontmatterRows||=[]);
            if(!section.frontmatterRows.includes(index))section.frontmatterRows.push(index);
          }
          continue;
        }
        const formatted=reconstructInlineMath(rows);
        if(formatted && formatted!==raw)(section.mathRows||={})[index]=formatted;
      }

      for(const [s,l] of pageStarts){
        if(!s.isHeading && l.text.length>24 && /[.!?。]$/.test(l.text) && !/et al\.$/i.test(l.text) && !isAuthorOrAffiliationText(l.text)){
          s.leadText=l.text;
        }
      }

      const pageSections=sections.filter(s=>s.page===n);
      if(footnotes.length && pageSections.length){
        pageSections.at(-1).footnotes=footnotes;
      }

      // Attach each extracted visual (figure / table / algorithm) to the closest section starting above it on page n
      for(const {members,box,...figure} of figures){
        const above=pageSections.filter(s=>(s.y??vp.height)>=figure.y-30);
        const owner=above.at(-1) || pageSections[0];
        if(owner)(owner.visuals||=[]).push({...figure,page:n});
      }
      for(const s of pageSections){
        s.endPage=n;
        if(s.facsimiles){
          s.facsimilePages ||= {};
          for(const k of Object.keys(s.facsimiles))s.facsimilePages[k]=n;
        }
      }

      page.cleanup();
    }
    return mergeCrossPageSections(sections);
  } finally {await tasks.get(pdf).destroy();}
}

// Merge synthetic per-page continuation stubs ("第 N 页") back into their owning logical section
// so a section and any cross-page sentence/paragraph stay seamlessly together.
export function mergeCrossPageSections(sections) {
  if (!Array.isArray(sections) || !sections.length) return [];
  const hasRealHeadings = sections.some(s => s.isHeading);
  if (!hasRealHeadings) return sections;

  const out = [];
  for (const rawSec of sections) {
    const sec = {
      ...rawSec,
      endPage: rawSec.endPage || rawSec.page || 1,
      visuals: (rawSec.visuals || []).map(v => ({ ...v, page: v.page || rawSec.page || 1 })),
      footnotes: (rawSec.footnotes || []).map(fn => ({ ...fn }))
    };
    if (sec.facsimiles) {
      sec.facsimilePages = { ...(sec.facsimilePages || {}) };
      for (const k of Object.keys(sec.facsimiles)) sec.facsimilePages[k] ||= sec.page || 1;
    }

    const isPageStub = !sec.isHeading && /^第\s*\d+\s*页$/.test(String(sec.title || '').trim()) && !sec.textSkipped;
    if (isPageStub && out.length) {
      const prev = out.at(-1);
      prev.endPage = Math.max(prev.endPage || prev.page || 1, sec.endPage || sec.page || 1);

      const prevParas = paragraphs(prev);
      const nextParas = paragraphs(sec);
      const lastIdx = prevParas.length - 1;
      const prevSpecial = lastIdx < 0
        || Boolean(prev.equations?.[lastIdx] || prev.facsimiles?.[lastIdx] || prev.noTranslateRows?.includes(lastIdx) || prev.frontmatterRows?.includes(lastIdx) || prev.hiddenRows?.includes(lastIdx));
      const nextSpecial = !nextParas.length
        || Boolean(sec.equations?.[0] || sec.facsimiles?.[0] || sec.noTranslateRows?.includes(0) || sec.frontmatterRows?.includes(0) || sec.hiddenRows?.includes(0));
      const prevText = lastIdx >= 0 ? prevParas[lastIdx].trim() : '';
      const nextText = nextParas.length ? nextParas[0].trim() : '';
      const prevEndedSentence = /[.!?。！？:]["”’)\]]?$/.test(prevText) && !/[A-Za-z]-$/.test(prevText);
      const nextStartsList = /^(?:\d+[.)]\s+|[a-z]\)\s+|[•●▪\-–—]\s+|\[\d+\]\s+)/.test(nextText);
      const shouldStitch = !prevSpecial && !nextSpecial && !prevEndedSentence && !nextStartsList;

      let tailParas = nextParas;
      let startIdx = 0;
      let offset = prevParas.length;
      if (shouldStitch) {
        prevParas[lastIdx] = joinPdfLine(prevParas[lastIdx], nextParas[0]);
        if (prev.mathRows?.[lastIdx] || sec.mathRows?.[0]) {
          (prev.mathRows ||= {})[lastIdx] = joinPdfLine(prev.mathRows?.[lastIdx] || prevText, sec.mathRows?.[0] || nextText);
        }
        tailParas = nextParas.slice(1);
        startIdx = 1;
        offset = lastIdx;
      }

      prev.text = [...prevParas, ...tailParas].join('\n\n');

      for (const [k, eq] of Object.entries(sec.equations || {})) {
        const idx = Number(k);
        if (idx >= startIdx) (prev.equations ||= {})[idx + offset] = eq;
      }
      for (const [k, box] of Object.entries(sec.facsimiles || {})) {
        const idx = Number(k);
        if (idx >= startIdx) {
          (prev.facsimiles ||= {})[idx + offset] = box;
          (prev.facsimilePages ||= {})[idx + offset] = sec.facsimilePages?.[k] || sec.page || 1;
        }
      }
      for (const [k, m] of Object.entries(sec.mathRows || {})) {
        const idx = Number(k);
        if (idx >= startIdx) (prev.mathRows ||= {})[idx + offset] = m;
      }
      for (const field of ['hiddenRows', 'noTranslateRows', 'frontmatterRows']) {
        for (const idx of sec[field] || []) {
          if (idx >= startIdx) {
            (prev[field] ||= []);
            if (!prev[field].includes(idx + offset)) prev[field].push(idx + offset);
          }
        }
      }
      if (sec.visuals.length) (prev.visuals ||= []).push(...sec.visuals);
      if (sec.footnotes.length) (prev.footnotes ||= []).push(...sec.footnotes);
      continue;
    }

    out.push(sec);
  }

  // If section 0 is a non-heading Page-1 frontmatter preamble (title + authors/affiliations) right before Abstract,
  // fold its frontmatter rows neatly onto the top of Abstract so Abstract is the first section in the TOC.
  if (out.length >= 2 && !out[0].isHeading && (out[0].page || 1) === 1 && /^(?:abstract|summary|摘要)$/i.test(String(out[1].title || '').trim())) {
    const pre = out[0];
    const abs = out[1];
    const preParas = paragraphs(pre);
    const hasBodyProse = preParas.some((p, idx) =>
      !pre.frontmatterRows?.includes(idx)
      && !pre.noTranslateRows?.includes(idx)
      && p.length > 140
      && /[.!?。！？]/.test(p)
    );
    if (!hasBodyProse) {
      const shift = preParas.length;
      if (shift > 0) {
        const absParas = paragraphs(abs);
        abs.text = [...preParas, ...absParas].join('\n\n');
        const shiftObj = obj => obj ? Object.fromEntries(Object.entries(obj).map(([k, v]) => [Number(k) + shift, v])) : undefined;
        const shiftArr = arr => arr ? arr.map(idx => idx + shift) : [];
        if (abs.equations) abs.equations = shiftObj(abs.equations);
        if (abs.facsimiles) abs.facsimiles = shiftObj(abs.facsimiles);
        if (abs.facsimilePages) abs.facsimilePages = shiftObj(abs.facsimilePages);
        if (abs.mathRows) abs.mathRows = shiftObj(abs.mathRows);
        abs.hiddenRows = [...(pre.hiddenRows || []), ...shiftArr(abs.hiddenRows)];
        abs.noTranslateRows = [...new Set([...(pre.noTranslateRows || []), ...shiftArr(abs.noTranslateRows)])];
        abs.frontmatterRows = [...new Set([...(pre.frontmatterRows || []), ...shiftArr(abs.frontmatterRows)])];
      }
      if (pre.visuals?.length) abs.visuals = [...pre.visuals, ...(abs.visuals || [])];
      if (pre.footnotes?.length) abs.footnotes = [...pre.footnotes, ...(abs.footnotes || [])];
      abs.page = Math.min(pre.page || 1, abs.page || 1);
      out.shift();
    }
  }

  if (out.length > 1 && !out[0].isHeading) {
    out[0].title = '论文信息与摘要';
    out[0].isHeading = true;
    out[0].level = 1;
  }
  return out;
}

let cached=null,serial=0;
const pageCanvasCache=new Map();
const pageCanvasPending=new Map();

async function ensureCachedPdf(doc) {
  if (cached?.id === doc.id) return cached;
  const file = await getPdf(doc.id);
  if (!file) throw Error('原 PDF 在当前浏览器中不可用，请重新导入。');
  const pdf = await openPdf(file);
  if (cached) {
    URL.revokeObjectURL(cached.url);
    await tasks.get(cached.pdf).destroy();
    pageCanvasCache.clear();
    pageCanvasPending.clear();
  }
  cached = { id: doc.id, pdf, url: URL.createObjectURL(file) };
  return cached;
}

async function getPageCanvas(doc, pageNum) {
  const activeCanvas = document.querySelector('#ps-pdf canvas');
  if (activeCanvas && Number(activeCanvas.dataset.page) === pageNum) return activeCanvas;
  const key = `${doc.id}:${pageNum}`;
  if (pageCanvasCache.has(key)) return pageCanvasCache.get(key);
  if (pageCanvasPending.has(key)) return pageCanvasPending.get(key);
  const job = (async () => {
    const { pdf } = await ensureCachedPdf(doc);
    const page = await pdf.getPage(pageNum);
    const view = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(view.width);
    canvas.height = Math.ceil(view.height);
    await page.render({ canvas, viewport: view }).promise;
    if (pageCanvasCache.size >= 10) pageCanvasCache.delete(pageCanvasCache.keys().next().value);
    pageCanvasCache.set(key, canvas);
    return canvas;
  })().finally(() => pageCanvasPending.delete(key));
  pageCanvasPending.set(key, job);
  return job;
}

// Link the text layer to the same sentence identifiers used by the bilingual view.
function visibleMarks(doc,page,items,marks){
  const compact=s=>s.replace(/\s+/g,'');
  const plain=items.map(t=>compact(t.str||'')).join('');
  const ranges=[];let cursor=0;
  for(const sec of doc.sections.filter(s=>(s.page||1)<=page && (s.endPage||s.page||1)>=page)){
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
export async function pdfPageUrl(doc, pageNum = 1) {
  const { url } = await ensureCachedPdf(doc);
  return `${url}#page=${pageNum || 1}`;
}

export async function paintPdf(host,doc,sec,marks=[],sections=[sec],targetPage=null) {
  const token=++serial;
  const pageNum=targetPage || sec.page || 1;
  try{
    const {pdf,url}=await ensureCachedPdf(doc);
    if(!host.isConnected || serial!==token)return;
    const page=await pdf.getPage(pageNum);
    if(!host.isConnected || serial!==token)return;
    const native=host.closest('.ps-paper')?.querySelector('[data-original]');if(native)native.href=url+'#page='+pageNum;
    const vp=page.getViewport({scale:1}),view=page.getViewport({scale:Math.min(2.4,Math.max(1,(host.clientWidth||680)*devicePixelRatio/vp.width))});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
    canvas.dataset.page=String(pageNum);
    canvas.setAttribute('aria-label','PDF 原页 '+pageNum);
    await page.render({canvas,viewport:view}).promise;
    if(!host.isConnected || serial!==token)return;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+vp.width+' '+vp.height);
    const items=(await page.getTextContent()).items;
    const pins=new Map();
    const marksOnPage=visibleMarks(doc,pageNum,items,marks);let pos=0;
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
      let y=m.pdfAnchor?.page===pageNum?m.pdfAnchor.y:pins.get(m.id);
      if(y==null)continue;
      if(m.kind!=='note')continue;
      const pin=document.createElement('button');pin.className='ps-note-pin';pin.type='button';pin.dataset.ps='manage-mark';pin.dataset.mids=m.id;
      pin.textContent='批注';pin.title=m.note;pin.setAttribute('aria-label','查看批注：'+m.note);
      const gap=22/Math.max(1,canvas.getBoundingClientRect().height);
      while(positions.some(p=>Math.abs(p-y)<gap))y+=gap;
      positions.push(y);pin.style.top=Math.min(98,100*y)+'%';host.append(pin);
    }
    sections.forEach(s=>paintCrops(s,doc));
  } catch(e){if(host.isConnected)host.textContent='原页预览未完成。'+e.message;}
}

export async function figureCanvas(doc,sec,figure){
  const file=await getPdf(doc.id),pdf=await openPdf(file);
  try{
    const page=await pdf.getPage(figure.page||sec.page),vp=page.getViewport({scale:1}),[x,y,w,h]=figure.rect;
    const scale=Math.min(3.5,2500/Math.max(w*vp.width,h*vp.height));
    const view=page.getViewport({scale}),canvas=document.createElement('canvas');
    canvas.width=Math.ceil(w*view.width);canvas.height=Math.ceil(h*view.height);
    await page.render({canvas,viewport:view,transform:[1,0,0,1,-x*view.width,-y*view.height]}).promise;
    return canvas;
  }finally{await tasks.get(pdf).destroy();}
}

function drawCrop(canvas, source, rect) {
  if (!canvas || !source || !rect) return;
  const [x, y, w, h] = rect;
  canvas.width = Math.max(1, Math.round(w * source.width));
  canvas.height = Math.max(1, Math.round(h * source.height));
  canvas.getContext('2d').drawImage(source, x * source.width, y * source.height, w * source.width, h * source.height, 0, 0, canvas.width, canvas.height);
}

export function paintCrops(sec, doc = null){
  const byPage = new Map();
  const enqueue = (pageNum, task) => {
    const list = byPage.get(pageNum) || [];
    list.push(task);
    byPage.set(pageNum, list);
  };
  for(const canvas of document.getElementById('ps-text-'+sec.id)?.querySelectorAll('canvas[data-visual]')||[]){
    const figure=sec.visuals?.[Number(canvas.dataset.visual)];
    if(!figure?.rect)continue;
    enqueue(figure.page || sec.page || 1, source => drawCrop(canvas, source, figure.rect));
  }
  if(sec.facsimiles){
    for(const canvas of document.getElementById('ps-lines-'+sec.id)?.querySelectorAll('canvas[data-formula]')||[]){
      const key=canvas.dataset.formula;
      const box=sec.facsimiles[key];
      if(!box)continue;
      enqueue(sec.facsimilePages?.[key] || sec.page || 1, source => drawCrop(canvas, source, box));
    }
  }
  if (!byPage.size) return;

  const activeCanvas = document.querySelector('#ps-pdf canvas');
  const activeDoc = doc || (cached ? { id: cached.id } : null);
  for (const [pageNum, tasksForPage] of byPage.entries()) {
    if (activeCanvas && Number(activeCanvas.dataset.page || sec.page) === pageNum) {
      tasksForPage.forEach(fn => fn(activeCanvas));
    } else if (activeDoc?.id) {
      getPageCanvas(activeDoc, pageNum).then(source => {
        tasksForPage.forEach(fn => fn(source));
      }).catch(() => {});
    }
  }
}
