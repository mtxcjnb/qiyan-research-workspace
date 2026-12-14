// PDF coordinates are normalized to the cropped source rectangle. Numeric ticks
// stay in the original pixels. Only mapped language labels receive an overlay.
export function figureHtml(figure,index,sec,esc,enabled,busy,error){
  const attrs=' data-sid="'+esc(sec.id)+'" data-index="'+index+'"';
  const labels=figure.labels.filter(l=>l.zh);
  return '<figure class="ps-visual"><figcaption><b>'+esc(figure.title)+'</b> · 原图对照</figcaption><div class="ps-figure-image"><canvas data-visual="'+index+'" aria-label="'+esc(figure.title)+'原图"></canvas><div class="ps-figure-overlay" '+(figure.original?'hidden':'')+'>'+
    figure.labels.map((l,i)=>l.zh?'<span data-label="'+i+'" title="'+esc(l.text+' → '+l.zh)+'">'+esc(l.zh)+'</span>':'').join('')+'</div></div>'+
    (labels.length?'<button class="ps-btn" data-ps="figure-toggle"'+attrs+'>'+ (figure.original?'看中文标注':'看原图')+'</button> <details><summary>原文与译名</summary><dl>'+[...new Map(labels.map(l=>[l.text,l])).values()].map(l=>'<dt>'+esc(l.text)+'</dt><dd>'+esc(l.zh)+'</dd>').join('')+'</dl></details>':'')+
    (!figure.done?'<button class="ps-btn" data-ps="figure-translate"'+attrs+(busy?' disabled':'')+'>'+(busy?'正在翻译图中标签…':'翻译图中文字')+'</button>':'')+
    (error?'<p role="status">'+esc(error)+'</p>':!enabled&&!figure.done?' <a href="#api">连接模型以翻译图表</a>':'')+'</figure>';
}
export function positionLabels(canvas,figure){
  for(const span of canvas.parentElement.querySelectorAll('[data-label]')){
    const l=figure.labels[Number(span.dataset.label)];
    span.style.left=(100*Math.max(0,l.x))+'%';span.style.top=(100*Math.max(0,l.y))+'%';
    span.style.maxWidth=(100*Math.max(.045,Math.min(1-l.x,l.w*1.18)))+'%';
    span.style.fontSize=Math.max(.95,100*Math.min(l.h*figure.rect[3]/figure.rect[2]*1.45,.033))+'cqw';
  }
}
export async function readImageLabels(canvas){
  const {default:Tesseract}=await import('/ocr/tesseract.js');
  const worker=await Tesseract.createWorker('eng',1,{workerPath:'/ocr/worker.js',corePath:'/ocr/core.wasm.js',langPath:'/ocr',workerBlobURL:false});
  try{
    await worker.setParameters({tessedit_pageseg_mode:'11'});
    const {data}=await worker.recognize(canvas,{}, {blocks:true});
    const labels=[];
    for(const b of data.blocks||[])for(const p of b.paragraphs)for(const l of p.lines){
      const text=l.text.trim(),r=l.bbox;
      if(l.confidence<60 || !/[A-Za-z]{2}/.test(text))continue;
      labels.push({text,x:r.x0/canvas.width,y:r.y0/canvas.height,w:(r.x1-r.x0)/canvas.width,h:(r.y1-r.y0)/canvas.height});
    }
    return labels;
  }finally{await worker.terminate();}
}
