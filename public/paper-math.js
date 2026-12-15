// Keep the stored paragraph IDs and source text stable for existing annotations.
import {joinPdfLine} from './paper-layout.js';
const broken=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uFFFD\uE000-\uF8FF]|(?:Ã.|â€|ï¿½)/u;
const mathGlyph=/[\u{1D400}-\u{1D7FF}ℎ∑∏√∫∂∇≤≥]/u;
export function brokenText(s){return broken.test(s);}
function equation(s){
  return !/[a-z]{3,}\s+[a-z]{3,}/i.test(s) && (mathGlyph.test(s) || /[=∑∫]/.test(s));
}
function region(rows,vp){
  const items=rows.flatMap(r=>r.items);
  const points=items.flatMap(t=>{
    const x=t.transform[4],y=t.transform[5],h=t.height||10;
    return [vp.convertToViewportPoint(x-1.5,y-h*.32),vp.convertToViewportPoint(x+t.width+1.5,y+h*1.12)];
  });
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return [Math.min(...xs)/vp.width,Math.min(...ys)/vp.height,(Math.max(...xs)-Math.min(...xs))/vp.width,(Math.max(...ys)-Math.min(...ys))/vp.height];
}
function inlineText(rows){
  return rows.map(row=>{
    let cursor=0,out='';
    for(const t of row.items){
      const at=row.text.indexOf(t.str,cursor);
      if(at<0)return row.text;
      out+=row.text.slice(cursor,at);let s=t.str;
      const shift=t.transform[5]-row.y;
      if(t.height<row.h*.86 && Math.abs(shift)>row.h*.08 && /^[0-9+\-=()]+$/.test(s)){
        const glyphs=shift>0?'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾':'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎';
        s=[...s].map(c=>glyphs['0123456789+-=()'.indexOf(c)]).join('');
      }
      out+=s;cursor=at+t.str.length;
    }
    return (out+row.text.slice(cursor)).trim();
  }).reduce((acc, part) => joinPdfLine(acc, part), '');
}
export function applyMathLayout(rowsByParagraph,vp){
  let group=[];
  function flush(){
    if(!group.length)return;
    const first=group[0];
    (first.section.facsimiles||={})[first.index]=region(group.flatMap(g=>g.rows),vp);
    for(const entry of group.slice(1))(entry.section.hiddenRows||=[]).push(entry.index);
    group=[];
  }
  for(const entry of rowsByParagraph.values()){
    const {section,index,rows}=entry,raw=rows.map(l=>l.text.trim()).reduce((acc, part) => joinPdfLine(acc, part), '');
    if(section.hiddenRows?.includes(index)){flush();continue;}
    const standalone=equation(raw)||brokenText(raw)||section.facsimiles?.[index];
    const prev=group.at(-1);
    const near=prev && prev.section===section && Math.abs(prev.rows.at(-1).y-rows[0].y)<Math.max(24,rows[0].h*2.1);
    if(!near)flush();
    if(standalone || (near && /^\s*\(\d+[a-z]?\)\s*$/.test(raw))){group.push(entry);continue;}
    flush();
    const formatted=inlineText(rows);
    if(formatted!==raw)(section.mathRows||={})[index]=formatted;
  }
  flush();
}

// Use reversible placeholders so a language model never has to typeset a matrix or subscript.
export function protectedLine(text){
  const terms=[];
  const math=/\[[^\]\n]{1,68}\]|[\u{1D400}-\u{1D7FF}ℎ₀-₉⁰¹²³⁴-⁹][\u{1D400}-\u{1D7FF}ℎ₀-₉₊₋⁰¹²³⁴-⁹]*/gu;
  const masked=text.replace(math,s=>{
    if(!mathGlyph.test(s) && !/[₀-₉⁰¹²³⁴-⁹]/u.test(s))return s;
    terms.push(s);return '[[M'+terms.length+']]';
  });
  return {masked,terms};
}
export function restoreTerms(output,terms){
  const seen=new Set();
  const restored=output.replace(/\[\[M(\d+)\]\]/g,(tag,n)=>{
    const i=Number(n)-1;if(!terms[i]||seen.has(i))throw Error('数学符号对照不完整，请重试。');
    seen.add(i);return terms[i];
  });
  if(seen.size!==terms.length || brokenText(restored))throw Error('数学符号对照不完整，请重试。');
  return restored;
}
