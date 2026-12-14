import {heading} from './paper-content.js';

const nonBody=/^(?:fig(?:ure)?\.?\s*\d|table\s+\d|algorithm\s+\d|authors?\b|acknowledg|references$|bibliography$|参考文献|致谢)|\bet al\.$/i;
const caption=/^(Fig(?:ure)?\.?\s*\d+[a-z]?|Table\s+\d+|[图表]\s*\d+)(?:\s*[.：:]\s*|\s{2,})/i;
function bounds(matrix,box){
  const points=[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]].map(([x,y])=>[matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]]);
  return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
}
const union=boxes=>[Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))];
function intersects(b,x,y){return x>=b[0]-1 && x<=b[2]+1 && y>=b[1]-1 && y<=b[3]+1;}

async function graphics(page,lib){
  const list=await page.getOperatorList(), stack=[],images=[],rules=[];
  const O=lib.OPS;let matrix=[1,0,0,1,0,0],depth=0;
  for(let i=0;i<list.fnArray.length;i++){
    const op=list.fnArray[i],a=list.argsArray[i];
    if(op===O.save || op===O.paintFormXObjectBegin)stack.push(matrix);
    if(op===O.transform)matrix=lib.Util.transform(matrix,a);
    if(op===O.paintFormXObjectBegin){
      if(a?.[0])matrix=lib.Util.transform(matrix,a[0]);
      if(!depth && a?.[1])images.push(bounds(matrix,a[1]));
      depth++;
    }
    if(!depth && [O.paintImageXObject,O.paintInlineImageXObject,O.paintImageMaskXObject].includes(op)){const box=bounds(matrix,[0,0,1,1]);box.raster=true;images.push(box);}
    if(!depth && op===O.constructPath && a?.[2]){
      const b=bounds(matrix,a[2]);
      if(b[2]-b[0]>45 && b[3]-b[1]<2)rules.push(b);
    }
    if(op===O.paintFormXObjectEnd)depth--;
    if(op===O.restore || op===O.paintFormXObjectEnd)matrix=stack.pop()||[1,0,0,1,0,0];
  }
  return {images:images.filter(b=>b[2]-b[0]>20 && b[3]-b[1]>14),rules};
}

export async function pageLayout(page,lines,lib) {
  const {images,rules}=await graphics(page,lib),captions=lines.filter(l=>caption.test(l.text));
  const visuals=[],vp=page.getViewport({scale:1});
  function add(box,title,cap,raster=false){
    const b=box.slice();
    if(cap){b[0]=Math.min(b[0],cap.x);b[2]=Math.max(b[2],cap.end);b[1]=Math.min(b[1],cap.y-2);b[3]=Math.max(b[3],cap.y+cap.h);}
    const screen=bounds(vp.transform,b);
    const rect=[screen[0]/vp.width,screen[1]/vp.height,(screen[2]-screen[0])/vp.width,(screen[3]-screen[1])/vp.height];
    if(rect[2]<=0 || rect[3]<=0)return;
    const labels=[],members=[];
    for(const l of lines){
      if(l!==cap && !intersects(b,(l.x+l.end)/2,l.y+l.h*.3))continue;
      members.push(l);
      if(!/[a-zA-Z]{2}/.test(l.text) || l.text.length>360)continue;
      const chunks=[];
      for(const t of l.items){
        const x=t.transform[4],previous=chunks.at(-1);
        if(previous && x-previous.end<l.h*.7){previous.text+=(x-previous.end>l.h*.12?' ':'')+t.str;previous.end=x+t.width;}
        else chunks.push({x,end:x+t.width,text:t.str});
      }
      for(const chunk of chunks){
        if(!/[a-zA-Z]{2}/.test(chunk.text))continue;
        const item=bounds(vp.transform,[chunk.x,l.y-l.h*.16,chunk.end,l.y+l.h*.9]);
        labels.push({text:chunk.text,x:(item[0]-screen[0])/(screen[2]-screen[0]),y:(item[1]-screen[1])/(screen[3]-screen[1]),w:(item[2]-item[0])/(screen[2]-screen[0]),h:(item[3]-item[1])/(screen[3]-screen[1])});
      }
    }
    visuals.push({rect,title,labels,members,raster});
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
  return visuals;
}

export function isBodyTitle(title,bookmarked,hasOutline){
  if(nonBody.test(title) || /^[\d\s:.]+$/.test(title))return false;
  if(bookmarked)return true;
  if(hasOutline)return false;
  if(/^(?:literature review|related work[s]?|background|methodology|experiments?(?: and results)?|evaluation|limitations?|future work|supplementary material|文献综述|相关工作|研究背景|研究方法|讨论|研究局限)$/i.test(title))return true;
  return !!heading(title) && !/^\d+\s+(?:short|long|tokens?|samples?|patients?)\b/i.test(title);
}
