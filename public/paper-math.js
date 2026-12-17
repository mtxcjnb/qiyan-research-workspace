// Keep the stored paragraph IDs and source text stable for existing annotations.
import {joinPdfLine} from './paper-layout.js';
const broken=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uFFFD\uE000-\uF8FF]|(?:Ã.|â€|ï¿½)/u;
const mathGlyph=/[\u{1D400}-\u{1D7FF}ℎ∑∏√∫∂∇≤≥]/u;
const LIGATURES={"\uFB00":"ff","\uFB01":"fi","\uFB02":"fl","\uFB03":"ffi","\uFB04":"ffl","\uFB05":"ft","\uFB06":"st"};

export function sanitizePdfText(str){
  return String(str ?? '')
    .replace(/[\uFB00-\uFB06]/g, ch => LIGATURES[ch] || ch)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '')
    .replace(/\u00AD/g, '');
}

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

const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$)/g;

export function hasLatexMath(text){
  if (typeof text !== 'string' || !text) return false;
  MATH_TOKEN_RE.lastIndex = 0;
  return MATH_TOKEN_RE.test(text);
}

function renderSingleLatex(rawToken, esc){
  let expr = '';
  let displayMode = false;
  if (rawToken.startsWith('$$') && rawToken.endsWith('$$')) {
    expr = rawToken.slice(2, -2).trim();
    displayMode = true;
  } else if (rawToken.startsWith('\\[') && rawToken.endsWith('\\]')) {
    expr = rawToken.slice(2, -2).trim();
    displayMode = true;
  } else if (rawToken.startsWith('\\(') && rawToken.endsWith('\\)')) {
    expr = rawToken.slice(2, -2).trim();
  } else if (rawToken.startsWith('$') && rawToken.endsWith('$')) {
    expr = rawToken.slice(1, -1).trim();
    // Skip plain currency prices like "$100" or "$3.5"
    if (/^\d+(?:[.,]\d+)?$/.test(expr)) return esc(rawToken);
  }
  if (!expr) return esc(rawToken);
  const katex = globalThis.katex;
  if (katex && typeof katex.renderToString === 'function') {
    try {
      return katex.renderToString(expr, { displayMode, throwOnError: false, strict: 'ignore', trust: false });
    } catch { /* Fall back to escaped text. */ }
  }
  return displayMode
    ? `<span class="ps-math-fallback ps-math-block">${esc(expr)}</span>`
    : `<span class="ps-math-fallback">${esc(expr)}</span>`;
}

export function renderLatexHtml(text, esc, transformPlain = null){
  const source = String(text ?? '');
  if (!source) return '';
  const plain = s => (transformPlain ? transformPlain(s) : esc(s));
  if (!hasLatexMath(source)) return plain(source);
  MATH_TOKEN_RE.lastIndex = 0;
  let out = '';
  let last = 0;
  for (const match of source.matchAll(MATH_TOKEN_RE)) {
    const at = match.index ?? 0;
    if (at > last) out += plain(source.slice(last, at));
    out += renderSingleLatex(match[0], esc);
    last = at + match[0].length;
  }
  if (last < source.length) out += plain(source.slice(last));
  return out;
}
