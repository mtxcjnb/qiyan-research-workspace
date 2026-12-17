import {heading} from './paper-content.js';

const nonBody=/^(?:fig(?:ure)?\.?\s*\d|table\s+\d|algorithm\s+\d|authors?\b|acknowledg|references$|bibliography$|参考文献|致谢)|\bet al\.$/i;
const caption=/^(Fig(?:ure)?\.?\s*\d+[a-z]?|Table\s+\d+|[图表]\s*\d+)(?:\s*[.：:]\s*|\s{2,})/i;
const COMPOUND_HYPHEN_STEM=/^(?:low|high|non|sub|pre|post|self|real|well|full|half|open|closed|multi|single|double|cross|inter|intra|semi|anti|auto|meta|micro|macro|zero|one|two|three|first|second|third|step|end|time|data|user|long|short|large|small|fine|coarse|left|right|top|bottom|all|mid|bi|tri|co|re|un|de|near|far|in|out|up|down|off|on|over|under|by|ex|pro|pan|quasi|pseudo|hyper|super|ultra|infra|extra|trans|counter|cyber|neuro|bio|geo|eco|electro|magneto|opt|photo|thermo|hydro|aero|astro|chemo|socio|psycho|physio|cardio|hemo|immuno|patho|pharmaco|radio|spatio|tempo|visuo|audio|sensori|motor)$/i;

export function joinPdfLine(existing, next) {
  const chunk = String(next || '').trim();
  if (!chunk) return existing || '';
  if (!existing) return chunk;
  const trimmed = existing.trimEnd();
  const hyphen = trimmed.match(/([A-Za-z]{2,})-$/);
  if (hyphen && /^[a-z]/.test(chunk)) {
    if (COMPOUND_HYPHEN_STEM.test(hyphen[1])) return trimmed + chunk;
    return trimmed.slice(0, -1) + chunk;
  }
  return trimmed + ' ' + chunk;
}

function bounds(matrix,box){
  const points=[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]].map(([x,y])=>[matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]]);
  return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
}
const union=boxes=>[Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))];
function intersects(b,x,y){return x>=b[0]-1 && x<=b[2]+1 && y>=b[1]-1 && y<=b[3]+1;}

async function graphics(page,lib){
  const list=await page.getOperatorList(), stack=[],images=[],rules=[],mathRules=[];
  const O=lib.OPS;let matrix=[1,0,0,1,0,0],depth=0,formRoot=null;
  for(let i=0;i<list.fnArray.length;i++){
    const op=list.fnArray[i],a=list.argsArray[i];
    if(op===O.save || op===O.paintFormXObjectBegin)stack.push(matrix);
    if(op===O.transform)matrix=lib.Util.transform(matrix,a);
    if(op===O.paintFormXObjectBegin){
      if(a?.[0])matrix=lib.Util.transform(matrix,a[0]);
      if(!depth && a?.[1]){const box=bounds(matrix,a[1]);images.push(box);formRoot=box;}
      depth++;
    }
    if([O.paintImageXObject,O.paintInlineImageXObject,O.paintImageMaskXObject].includes(op)){
      if(!depth){const box=bounds(matrix,[0,0,1,1]);box.raster=true;images.push(box);}
      else if(formRoot){formRoot.raster=true;}
    }
    if(op===O.constructPath && a?.[2]){
      const b=bounds(matrix,a[2]);
      const rw=b[2]-b[0], rh=b[3]-b[1];
      if(rw>28 && rh<2.4)rules.push(b);
      if(rw>=6 && rw<=280 && rh<2.2)mathRules.push(b);
    }
    if(op===O.paintFormXObjectEnd){depth--;if(!depth)formRoot=null;}
    if(op===O.restore || op===O.paintFormXObjectEnd)matrix=stack.pop()||[1,0,0,1,0,0];
  }
  return {images:images.filter(b=>b[2]-b[0]>20 && b[3]-b[1]>14),rules,mathRules};
}

function parseFootnoteMarker(line, median) {
  const text = (line.text || '').trim();
  if (!text || caption.test(text) || /^\d{1,4}$/.test(text)) return null;
  const first = line.items?.[0];
  const restItem = line.items?.find(t => t !== first && t.str?.trim());
  const isSuperscriptFirst = Boolean(
    first && restItem
    && first.height < Math.max(line.h, restItem.height) * 0.88
    && first.transform[5] > restItem.transform[5] + Math.max(line.h, restItem.height) * 0.06
    && /^(?:\d{1,2}|[*†‡§¶])$/.test(first.str.trim())
  );
  if (isSuperscriptFirst) {
    const marker = first.str.trim();
    const body = text.slice(marker.length).trim();
    if (body.length >= 6) return { marker, text: body, strong: true };
  }
  // Superscript digit/symbol glued directly to capitalized prose: e.g. "5The low-pass slow wave filter..."
  const glued = text.match(/^(\d{1,2}|[*†‡§¶])(?=[A-Z\u4e00-\u9fff])/);
  if (glued) {
    const body = text.slice(glued[1].length).trim();
    if (body.length >= 8) return { marker: glued[1], text: body, strong: true };
  }
  // Spaced marker in smaller font: e.g. "5 The low-pass...", "* Corresponding author...", "1. Manuscript received..."
  if (line.h <= median * 0.93) {
    const spaced = text.match(/^(\d{1,2}|[*†‡§¶])[.)]?\s+([A-Z\u4e00-\u9fff].{6,})$/);
    if (spaced && !/^(?:Table|Fig|Figure|Algorithm|Section|Theorem|Lemma|Proposition)\b/i.test(spaced[2])) {
      return { marker: spaced[1], text: spaced[2].trim(), strong: false };
    }
    if (/^(?:Manuscript received|Digital Object Identifier|Correspondence|Corresponding author|Email:|E-mail:|Preprint\.|Accepted |Published |Supported by|This work was supported|Equal contribution|注[：:])/i.test(text)) {
      return { marker: '注', text, strong: true };
    }
  }
  return null;
}

export function detectFootnotes(lines, rules, vp, visuals = [], inReferences = false) {
  const footnoteLines = new Set();
  const footnotes = [];
  if (!lines.length || inReferences) return { footnoteLines, footnotes };

  const coveredByVisual = new Set(visuals.flatMap(v => v.members || []));
  const bodyCandidates = lines.filter(l => !coveredByVisual.has(l) && l.text.trim().length >= 20);
  const heights = (bodyCandidates.length >= 4 ? bodyCandidates : lines).map(l => l.h).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)] || 10;

  // Exclude rules already belonging to detected table/figure visuals
  const visualBoxes = visuals.map(v => {
    const [rx, ry, rw, rh] = v.rect;
    return [rx * vp.width, (1 - ry - rh) * vp.height, (rx + rw) * vp.width, (1 - ry) * vp.height];
  });
  const fnRules = (rules || []).filter(r => {
    const rw = r[2] - r[0];
    if (rw < 28 || rw > vp.width * 0.68) return false;
    if (r[1] > vp.height * 0.45 || r[1] < vp.height * 0.04) return false;
    const inVisual = visualBoxes.some(vb => r[0] >= vb[0] - 8 && r[2] <= vb[2] + 8 && r[1] >= vb[1] - 8 && r[3] <= vb[3] + 8);
    return !inVisual;
  });

  // Partition lines into 1 or 2 columns so each column's bottom footnote zone is analyzed independently
  const nonVisual = lines.filter(l => !coveredByVisual.has(l));
  const mid = vp.width * 0.5;
  const leftLines = nonVisual.filter(l => (l.x + l.end) / 2 < mid);
  const rightLines = nonVisual.filter(l => (l.x + l.end) / 2 >= mid);
  const twoCol = leftLines.length >= 4 && rightLines.length >= 4
    && leftLines.filter(l => l.end <= vp.width * 0.54).length >= leftLines.length * 0.7
    && rightLines.filter(l => l.x >= vp.width * 0.46).length >= rightLines.length * 0.7;
  const columns = twoCol ? [leftLines, rightLines] : [nonVisual];

  for (const col of columns) {
    if (!col.length) continue;
    const sorted = [...col].sort((a, b) => b.y - a.y);
    const colMinX = Math.min(...sorted.map(l => l.x));
    const colMaxX = Math.max(...sorted.map(l => l.end));
    const colRules = fnRules
      .filter(r => r[2] > colMinX - 10 && r[0] < colMaxX + 10 && (r[2] - r[0]) <= (colMaxX - colMinX) * 0.95)
      .sort((a, b) => b[1] - a[1]);

    // 1) Rule-anchored footnotes: all lines below a footnote separator rule in this column
    let startIdx = -1;
    for (const rule of colRules) {
      const belowIdx = sorted.findIndex(l => l.y < rule[1] + 2);
      if (belowIdx < 0) continue;
      const below = sorted.slice(belowIdx).filter(l => !/^\d{1,4}$/.test(l.text.trim()));
      if (!below.length) continue;
      const smallRatio = below.filter(l => l.h <= median * 0.96).length / below.length;
      const hasMarker = Boolean(parseFootnoteMarker(below[0], median));
      if (hasMarker || smallRatio >= 0.7) {
        startIdx = belowIdx;
        break;
      }
    }

    // 2) Heuristic fallback (no vector rule detected): bottom 38% of page, smaller font or clear vertical gap + footnote marker
    if (startIdx < 0) {
      for (let i = 0; i < sorted.length; i++) {
        const l = sorted[i];
        if (l.y > vp.height * 0.38) continue;
        const parsed = parseFootnoteMarker(l, median);
        if (!parsed) continue;
        const prev = i > 0 ? sorted[i - 1] : null;
        const gap = prev ? prev.y - l.y : 0;
        const smaller = l.h <= median * 0.93;
        const separated = prev && gap > Math.max(median, prev.h) * 1.42;
        if (smaller || (parsed.strong && separated)) {
          startIdx = i;
          break;
        }
      }
    }

    if (startIdx < 0) continue;
    const zone = sorted.slice(startIdx);
    let current = null;
    for (const l of zone) {
      const raw = l.text.trim();
      if (!raw) continue;
      // Skip isolated page number at very bottom margin
      if (/^\d{1,4}$/.test(raw) && l.y < vp.height * 0.08) continue;
      // Stop if font abruptly returns to full body size without a footnote rule
      if (!colRules.length && current && l.h > median * 0.98 && !parseFootnoteMarker(l, median)) break;
      footnoteLines.add(l);
      const parsed = parseFootnoteMarker(l, median);
      if (parsed) {
        current = { marker: parsed.marker, text: parsed.text };
        footnotes.push(current);
      } else if (current) {
        current.text = joinPdfLine(current.text, raw);
      } else {
        current = { marker: '注', text: raw };
        footnotes.push(current);
      }
    }
  }

  return { footnoteLines, footnotes };
}

export async function pageLayout(page,lines,lib) {
  const {images,rules,mathRules}=await graphics(page,lib),captions=lines.filter(l=>caption.test(l.text));
  const visuals=[],vp=page.getViewport({scale:1});
  const usedCaptionLines=new Set();

  function collectCaptionLines(cap) {
    const group = [cap];
    usedCaptionLines.add(cap);
    const sameColumn = (a, b) => {
      const aMid = (a.x + a.end) / 2;
      const bMid = (b.x + b.end) / 2;
      const wide = (cap.end - cap.x) > vp.width * 0.52;
      if (wide) return true;
      return (aMid < vp.width * 0.5) === (bMid < vp.width * 0.5);
    };
    const candidates = lines
      .filter(l => l !== cap && !usedCaptionLines.has(l) && l.y < cap.y && sameColumn(cap, l))
      .sort((a, b) => b.y - a.y);
    let prev = cap;
    for (const l of candidates) {
      const gap = prev.y - l.y;
      if (gap <= 0 || gap > Math.max(prev.h, l.h) * 1.72) break;
      if (caption.test(l.text) || heading(l.text)) break;
      // Stop if font jumps back up to larger heading or noticeably wider body indent shift
      if (l.h > cap.h * 1.18) break;
      if (Math.abs(l.x - cap.x) > vp.width * 0.14 && l.x < cap.x - 16) break;
      group.push(l);
      usedCaptionLines.add(l);
      prev = l;
      if (group.length >= 10) break;
    }
    const text = group.map(l => l.text.trim()).reduce((acc, part) => joinPdfLine(acc, part), '');
    return { group, text };
  }

  function add(box,title,cap,raster=false){
    const b=box.slice();
    const captionInfo = cap ? collectCaptionLines(cap) : { group: [], text: '' };
    const screen=bounds(vp.transform,b);
    const rect=[screen[0]/vp.width,screen[1]/vp.height,(screen[2]-screen[0])/vp.width,(screen[3]-screen[1])/vp.height];
    if(rect[2]<=0 || rect[3]<=0)return;
    const members=[...captionInfo.group];
    const memberSet=new Set(members);
    for(const l of lines){
      if(memberSet.has(l))continue;
      if(!intersects(b,(l.x+l.end)/2,l.y+l.h*.3))continue;
      members.push(l);
      memberSet.add(l);
    }
    visuals.push({
      rect,
      title,
      caption: captionInfo.text,
      captionZh: '',
      labels: [],
      members,
      raster
    });
  }
  const remaining=new Set(images);
  for(const cap of captions){
    const table=/^(table|表)/i.test(cap.text);
    let parts=[];
    if(table){
      const near=rules.filter(b=>b[3]<cap.y+2 && cap.y-b[3]<vp.height*.4 && b[0]<cap.end && b[2]>cap.x).sort((a,b)=>b[3]-a[3]);
      if(near.length && cap.y-near[0][3]<35){
        parts=[near[0]];
        for(const rule of near.slice(1)){
          if(parts.at(-1)[1]-rule[3]>55 || Math.abs(rule[0]-near[0][0])>10 || Math.abs(rule[2]-near[0][2])>10)break;
          parts.push(rule);
        }
        if(parts.length<2)parts=[];
      }
    }
    if(!parts.length){
      const above=[...remaining].filter(b=>b[1]>=cap.y-3 && b[1]-cap.y<70).sort((a,b)=>a[1]-b[1]);
      if(above.length){
        parts=above.filter(b=>Math.abs(b[1]-above[0][1])<12);
        parts.forEach(b=>remaining.delete(b));
      }
    }
    if(!parts.length){
      // Borderless tables and vector diagrams without a Form XObject.
      // Stop at prose, another caption, or a large vertical gap.
      const sign=table?-1:1;
      const nearby=lines.filter(l=>l!==cap && (l.y-cap.y)*sign>0).sort((a,b)=>sign*(a.y-b.y));
      let last=cap.y;
      for(const l of nearby){
        if(Math.abs(l.y-last)>36 || caption.test(l.text) || l.text.length>95 || (l.text.length>48 && /[.!?]$/.test(l.text)))break;
        parts.push([l.x,l.y-l.h*.25,l.end,l.y+l.h]);last=l.y;
      }
      if(parts.length<2)parts=[];
    }
    if(parts.length)add(union(parts),cap.text.match(caption)[1],cap,parts.some(b=>b.raster));
  }
  for(const b of remaining)add(b,'图像',null,b.raster);
  visuals.rules = rules;
  visuals.mathRules = mathRules;
  return visuals;
}

export function isBodyTitle(title,bookmarked,hasOutline){
  if(nonBody.test(title) || /^[\d\s:.]+$/.test(title))return false;
  if(bookmarked)return true;
  if(hasOutline)return false;
  if(/^(?:literature review|related work[s]?|background|methodology|experiments?(?: and results)?|evaluation|limitations?|future work|supplementary material|文献综述|相关工作|研究背景|研究方法|讨论|研究局限)$/i.test(title))return true;
  return !!heading(title) && !/^\d+\s+(?:short|long|tokens?|samples?|patients?)\b/i.test(title);
}
