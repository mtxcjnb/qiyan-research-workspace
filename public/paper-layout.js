import {heading} from './paper-content.js';

const nonBody=/^(?:fig(?:ure)?\.?\s*(?:\d|[A-Z]\.?\d)|table\s+(?:\d|[IVXLCM]+|[A-Z]\.?\d)|algorithm\s+\d|authors?\b|acknowledg|references$|bibliography$|参考文献|致谢)|\bet al\.$/i;
const COMPOUND_HYPHEN_STEM=/^(?:low|high|non|sub|pre|post|self|real|well|full|half|open|closed|multi|single|double|cross|inter|intra|semi|anti|auto|meta|micro|macro|zero|one|two|three|first|second|third|step|end|time|data|user|long|short|large|small|fine|coarse|left|right|top|bottom|all|mid|bi|tri|co|re|un|de|near|far|in|out|up|down|off|on|over|under|by|ex|pro|pan|quasi|pseudo|hyper|super|ultra|infra|extra|trans|counter|cyber|neuro|bio|geo|eco|electro|magneto|opt|photo|thermo|hydro|aero|astro|chemo|socio|psycho|physio|cardio|hemo|immuno|patho|pharmaco|radio|spatio|tempo|visuo|audio|sensori|motor)$/i;

const CAPTION_LABEL_RE = /^(Fig(?:ure)?\.?\s*(?:[A-Z]\.?)?\d+(?:[.-]\d+)?[a-z]?|Table\s*(?:[A-Z]\.?)?(?:\d+(?:[.-]\d+)?|[IVXLCM]+)[a-z]?|Algorithm\s*(?:[A-Z]\.?)?\d+(?:[.-]\d+)?|Alg\.?\s*\d+|[图表]\s*(?:[A-Z]\.?)?\d+(?:[.-]\d+)?|算法\s*\d+)(?:\s*([.:：—–|])\s*|\s+|$)/i;
const EN_PROSE_AFTER_REF_RE = /^(?:shows?|demonstrates?|illustrates?|presents?|compares?|depicts?|displays?|summarizes?|reports?|lists?|gives?|plots?|visualizes?|indicates?|reveals?|confirms?|provides?|highlights?|contains?|describes?|explains?|outlines?|evaluates?|verifies?|validates?|is|was|are|were|can|could|may|might|will|would|has|have|had|in|on|at|to|for|of|and|or|as|with|from|also|further|clearly|above|below|left|right|top|bottom|respectively|\([^)]{1,16}\)\s+[a-z])/i;
const ZH_PROSE_AFTER_REF_RE = /^(?:展示|显示|给出|列出|比较|对比|说明|表明|描述|反映|总结|中|的|和|与|分别|可以|如|所示)/;

const RUNNING_HEADER_RE = /^(?:published\s+as\s+a\s+conference\s+paper|under\s+review\s+as\s+a\s+conference\s+paper|preprint\.?\s*(?:under\s+review|work\s+in\s+progress)?|accepted\s+(?:at|to|for)\b|proceedings\s+of\s+the\b|ieee\s+transactions\s+on\b|acm\s+transactions\s+on\b|journal\s+of\s+|advances\s+in\s+neural\s+information\s+processing|international\s+conference\s+on\b|arxiv:\d{4}\.\d{4,5})/i;

const AFFILIATION_ORG_RE = /\b(?:university|universit[äa]t|universit[ée]|institute|inst\.|department\s+of|dept\.?\s+of|school\s+of|college\s+of|faculty\s+of|laboratory|laboratories|lab\b|center\s+for|centre\s+for|research\s+(?:center|centre|lab|institute|group)|academy\s+of|hospital|clinic|medical\s+center|polytechnic|technische|ecole|école|cnrs|inria|csail|mila|eth\s+zurich|epfl|mit\b|stanford|berkeley|cmu\b|caltech|oxford|cambridge|tsinghua|peking|zhejiang|fudan|sjtu|ustc|bupt|cas\b|google(?:\s+(?:brain|research|deepmind))?|deepmind|openai|anthropic|meta\s+ai|microsoft(?:\s+research)?|nvidia|bytedance|alibaba|tencent|huawei|baidu|amazon|apple|ibm\s+research|salesforce|adobe\s+research|fair\b|corp\.|inc\.|ltd\.)\b|大学|学院|研究院|研究所|实验室|研究中心|重点实验室|科学院|附属医院|有限公司|科技集团/i;
const PROSE_VERB_RE = /\b(?:we\s+(?:propose|present|introduce|study|investigate|show|demonstrate|evaluate|compare|train|find|observe|analyze|develop|design|formulate|prove|achieve|use|conduct|perform|consider|focus)|in\s+this\s+(?:paper|work|study|article|section)|our\s+(?:method|model|approach|framework|results?|experiments?|analysis|contributions?)|the\s+(?:results?|experiments?|proposed|performance|accuracy|method|model|approach)|however|therefore|moreover|furthermore|specifically|importantly|experimental\s+results)\b/i;
const NARRATIVE_VERB_RE = /\b(?:is|are|was|were|has|have|had|can|could|will|would|may|might|contains?|includes?|provides?|uses?|requires?|achieves?|outperforms?|improves?|reduces?|increases?|shows?|demonstrates?|allows?|enables?|consists?|represents?|measured|evaluated|collected|trained|tested|created|built|proposed|introduced|published|released|available)\b/i;
const EMAIL_OR_URL_RE = /(?:[\w.{},-]+@[\w.-]+\.[A-Za-z]{2,}|(?:e-?mail|correspondence|contact)\s*[:：]|https?:\/\/\S+|www\.\S+|orcid\.org|github\.com\/\S+|huggingface\.co\/\S+)/i;
const AUTHOR_CRED_RE = /\b(?:senior\s+member|fellow|student\s+member|member),\s*ieee\b|equal\s+contribution|corresponding\s+author|work\s+done\s+(?:during|while)|intern(?:ship)?\s+at\b|is\s+with\s+the\b|are\s+with\s+the\b|was\s+with\s+the\b|通讯作者|共同第一作者/i;
const GEO_LOCATION_RE = /\b(?:usa|u\.s\.a\.|united\s+states|uk|united\s+kingdom|china|p\.r\.?\s*china|germany|switzerland|france|canada|japan|singapore|korea|australia|netherlands|italy|spain|sweden|israel|india|beijing|shanghai|shenzhen|hangzhou|hong\s+kong|london|paris|zurich|munich|tokyo|seoul|california|massachusetts|new\s+york|seattle|mountain\s+view|menlo\s+park|palo\s+alto|cambridge,\s*ma|princeton,\s*nj)\b/i;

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

export function parseCaptionLabel(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  const m = s.match(CAPTION_LABEL_RE);
  if (!m) return null;
  const label = m[1].replace(/\s+/g, ' ').trim();
  const punct = m[2] || '';
  const rest = s.slice(m[0].length).trim();
  const standalone = !rest;
  // Guard against Roman-numeral false match like "Table In this paper..."
  if (/^table\s+[IVXLCM]+$/i.test(label) && !punct && !standalone && !/^TABLE\s+[IVXLCM]+$/.test(label)) {
    if (/^[a-z]/.test(rest) || /^Table\s+(?:In|I)\b/.test(s)) return null;
  }
  if (!punct && !standalone) {
    if (EN_PROSE_AFTER_REF_RE.test(rest)) return null;
    if (ZH_PROSE_AFTER_REF_RE.test(rest) && rest.length > 16) return null;
    // Without punctuation, an English caption should not start with a lowercase prose word
    if (/^[a-z]/.test(rest)) return null;
  }
  // Guard against a sentence ending at line start like "Table 2. We present a detailed analysis..."
  if (punct === '.' && /^(?:We|Our|In\s+this|However|Therefore|Furthermore|Moreover|Next|Finally|Here)\s+[a-z]{2,}\b/.test(rest)) {
    return null;
  }
  const kind = /^(?:table|表)/i.test(label)
    ? 'table'
    : /^(?:alg|算法)/i.test(label)
      ? 'algorithm'
      : 'figure';
  return { kind, label, hasPunct: Boolean(punct), standalone, rest };
}

export function isAuthorOrAffiliationText(text) {
  const s = String(text || '').trim();
  if (!s || s.length > 700) return false;
  if (parseCaptionLabel(s)) return false;
  // Reject clear named section headings, but allow numbered affiliation lines like "1 Department of ..., University"
  if (/^(?:(?:\d+(?:\.\d+)*[.、)]?\s*)?(?:abstract|introduction|related\s+work|background|methods?|methodology|materials\s+and\s+methods|experiments?|evaluation|results?|discussion|conclusions?|limitations?|references|bibliography|acknowledg(?:e)?ments?|appendix|摘要|引言|相关工作|研究方法|实验|结果|讨论|结论|参考文献|致谢))\s*$/i.test(s)) return false;
  // Never misclassify clear running research prose sentences
  if (PROSE_VERB_RE.test(s)) return false;

  // Emails, URLs, ORCID, correspondence/equal-contribution lines
  if (EMAIL_OR_URL_RE.test(s) && s.length < 360) {
    const words = s.replace(/https?:\/\/\S+|[\w.{},-]+@[\w.-]+\.[A-Za-z]{2,}/g, '').match(/\b[A-Za-z]{3,}\b/g) || [];
    if (words.length <= 18) return true;
  }
  if (AUTHOR_CRED_RE.test(s) && s.length < 380) return true;

  // Institutional affiliations (with or without leading superscript numbers like "1 Department of ... University")
  if (AFFILIATION_ORG_RE.test(s)) {
    const sentencesCount = (s.match(/[.!?。！？](?:\s|$)/g) || []).length;
    const words = s.match(/\b[A-Za-z]{2,}\b/g) || [];
    const hasResearchClause = /\b(?:that|which|because|although|whereas|while|when|if|using|based\s+on|trained\s+on|evaluated\s+on|compared\s+to)\b/i.test(s);
    if (!hasResearchClause && !NARRATIVE_VERB_RE.test(s) && sentencesCount <= 2 && words.length <= 45) return true;
  }

  // City / Country / Postal code affiliation continuation lines (e.g. "Stanford, CA 94305, USA")
  if (GEO_LOCATION_RE.test(s) && s.length < 120 && !/[!?]$/.test(s)) {
    const words = s.match(/\b[A-Za-z]{2,}\b/g) || [];
    if (words.length <= 12 && !/\b(?:the|is|are|was|were|have|has|can|will|we|this|that)\b/i.test(s)) return true;
  }

  // Author name list heuristic: e.g. "Ashish Vaswani*, Noam Shazeer*, Niki Parmar" or "John Smith1, Jane Doe2, and Bob Lee1"
  const stripped = s
    .replace(/[\u00B9\u00B2\u00B3\u2070-\u2079*†‡§¶∗✉]/g, ' ')
    .replace(/\b(?:and|et\s+al\.?)\b/gi, ',')
    .replace(/\s+/g, ' ')
    .trim();
  const segments = stripped.split(/[,;·•]+/).map(x => x.trim()).filter(Boolean);
  if (segments.length >= 1 && segments.length <= 24 && !/[.!?。！？]$/.test(s)) {
    const isPersonName = seg => {
      const cleaned = seg.replace(/^\d+\s*|\s*\d+$/g, '').trim();
      if (!cleaned || cleaned.length > 42) return false;
      const parts = cleaned.split(/\s+/);
      if (parts.length < 2 || parts.length > 5) return false;
      return parts.every(p => /^(?:[A-Z]\.?|[A-Z][a-zA-Z'’-]{1,22}|(?:de|da|del|van|von|der|den|la|le|di|du|bin|al|el)\.?)$/.test(p));
    };
    const nameHits = segments.filter(isPersonName).length;
    if (segments.length >= 2 && nameHits >= Math.ceil(segments.length * 0.72)) return true;
    // Single-line multi-author block separated by spaces/superscripts without commas: "John Smith1 Jane Doe2 Bob Lee1"
    const supSplit = s.split(/(?:[\u00B9\u00B2\u00B3\u2070-\u2079*†‡§¶∗]+|\d+(?=\s+[A-Z]))/).map(x => x.trim()).filter(Boolean);
    if (supSplit.length >= 2 && supSplit.filter(isPersonName).length >= Math.ceil(supSplit.length * 0.7)) return true;
  }

  return false;
}

function bounds(matrix,box){
  const points=[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]].map(([x,y])=>[matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]]);
  return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
}
const union=boxes=>[Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))];
function intersects(b,x,y,pad=1){return x>=b[0]-pad && x<=b[2]+pad && y>=b[1]-pad && y<=b[3]+pad;}
function boxesTouch(a, b, padX = 12, padY = 12) {
  return a[0] <= b[2] + padX && a[2] >= b[0] - padX && a[1] <= b[3] + padY && a[3] >= b[1] - padY;
}
function boxOverlapArea(a, b) {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[2], b[2]), y1 = Math.min(a[3], b[3]);
  if (x1 <= x0 || y1 <= y0) return 0;
  return (x1 - x0) * (y1 - y0);
}
function isWhiteColor(op, args, O) {
  if (op === O.setFillGray) return Number(args?.[0]) >= 0.97;
  if (op === O.setFillRGBColor) {
    const [r, g, b] = args || [];
    if (typeof r === 'string') return /^#?f{6}$/i.test(r.trim());
    const max = Math.max(r ?? 0, g ?? 0, b ?? 0);
    const thresh = max > 1 ? 248 : 0.97;
    return r >= thresh && g >= thresh && b >= thresh;
  }
  if (op === O.setFillCMYKColor) {
    const [c, m, y, k] = args || [];
    return c <= 0.02 && m <= 0.02 && y <= 0.02 && k <= 0.02;
  }
  return null;
}

async function graphics(page,lib,vp){
  const list=await page.getOperatorList();
  const stack=[], images=[], forms=[], vectors=[], rules=[], vRules=[], mathRules=[], shadedRects=[];
  const O=lib.OPS;
  const pageArea = Math.max(1, vp.width * vp.height);
  let matrix=[1,0,0,1,0,0], depth=0, formRoot=null, fillWhite=false;
  const paintOps = new Set([O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  const fillOnlyOps = new Set([O.fill, O.eoFill]);
  const formDepthStack = [];

  for(let i=0;i<list.fnArray.length;i++){
    const op=list.fnArray[i], a=list.argsArray[i];
    if(op===O.save){
      stack.push({ matrix, fillWhite });
      continue;
    }
    if(op===O.restore){
      const prev = stack.pop();
      matrix = prev?.matrix || [1,0,0,1,0,0];
      fillWhite = prev?.fillWhite ?? false;
      continue;
    }
    if(op===O.transform){
      matrix=lib.Util.transform(matrix,a);
      continue;
    }
    const whiteCheck = isWhiteColor(op, a, O);
    if (whiteCheck !== null) {
      fillWhite = whiteCheck;
      continue;
    }
    if(op===O.paintFormXObjectBegin){
      stack.push({ matrix, fillWhite });
      if(a?.[0]) matrix=lib.Util.transform(matrix,a[0]);
      let pushedForm = false;
      if(!depth && a?.[1]){
        const box=bounds(matrix,a[1]);
        const bw=box[2]-box[0], bh=box[3]-box[1];
        const areaRatio=(bw*bh)/pageArea;
        // Ignore full-page form wrappers so we still inspect all figures/tables/rules inside them
        if(bw>20 && bh>14 && areaRatio < 0.72){
          box.isForm = true;
          forms.push(box);
          formRoot=box;
          depth++;
          pushedForm = true;
        }
      } else if (depth > 0) {
        depth++;
        pushedForm = true;
      }
      formDepthStack.push(pushedForm);
      continue;
    }
    if(op===O.paintFormXObjectEnd){
      const wasTracked = formDepthStack.pop();
      if(wasTracked){
        depth=Math.max(0, depth-1);
        if(!depth) formRoot=null;
      }
      const prev = stack.pop();
      matrix = prev?.matrix || [1,0,0,1,0,0];
      fillWhite = prev?.fillWhite ?? false;
      continue;
    }
    if([O.paintImageXObject,O.paintInlineImageXObject,O.paintImageMaskXObject].includes(op)){
      const box=bounds(matrix,[0,0,1,1]);
      const bw=box[2]-box[0], bh=box[3]-box[1];
      const areaRatio=(bw*bh)/pageArea;
      if(bw>16 && bh>14 && areaRatio < 0.88){
        if(!depth){
          box.raster=true;
          images.push(box);
        } else if(formRoot){
          formRoot.raster=true;
        }
      }
      continue;
    }
    if(op===O.constructPath && a?.[2]){
      const paintOp = a[0];
      // Skip clip-only paths (endPath) and non-painted paths
      if (paintOp !== undefined && !paintOps.has(paintOp)) continue;
      const isFillOnly = fillOnlyOps.has(paintOp);
      const b=bounds(matrix,a[2]);
      const rw=b[2]-b[0], rh=b[3]-b[1];
      if (!Number.isFinite(rw) || !Number.isFinite(rh)) continue;
      if (rw > vp.width * 0.94 && rh > vp.height * 0.82) continue;
      if (isFillOnly && fillWhite) continue;

      if(rw >= 22 && rh <= 3.2) rules.push(b);
      if(rw >= 4 && rw <= vp.width * 0.78 && rh <= 2.8) mathRules.push(b);
      if(rh >= 16 && rw <= 3.2) vRules.push(b);

      if(!depth){
        if(isFillOnly && rw >= 24 && rh >= 6 && rh <= vp.height * 0.52 && rw <= vp.width * 0.94){
          shadedRects.push(b);
        }
        // Collect vector graphics (charts, diagrams, arrows, boxes, vertical grid lines)
        if((rw >= 2 && rh >= 2) && (rw > 3.2 || rh > 3.2) && (rw * rh) < pageArea * 0.72){
          vectors.push(b);
        }
      }
      continue;
    }
  }
  return { images, forms, vectors, rules, vRules, mathRules, shadedRects };
}

function clusterGraphicPrimitives(primitives, vp) {
  const pageArea = Math.max(1, vp.width * vp.height);
  const items = [];
  for (const b of primitives.images || []) {
    items.push({ box: b.slice(0, 4), raster: true, form: false, count: 4 });
  }
  for (const b of primitives.forms || []) {
    items.push({ box: b.slice(0, 4), raster: Boolean(b.raster), form: true, count: 4 });
  }
  for (const b of primitives.vectors || []) {
    const rw = b[2] - b[0], rh = b[3] - b[1];
    // Skip very thin horizontal rules here (handled separately as table/header rules)
    if (rh <= 3.2 && rw >= 16) continue;
    items.push({ box: b.slice(0, 4), raster: false, form: false, count: 1 });
  }
  if (!items.length) return [];

  const used = new Uint8Array(items.length);
  const clusters = [];
  for (let i = 0; i < items.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let box = items[i].box.slice();
    let raster = items[i].raster;
    let form = items[i].form;
    let count = items[i].count;
    let changed = true;
    while (changed) {
      changed = false;
      for (let j = 0; j < items.length; j++) {
        if (used[j]) continue;
        if (boxesTouch(box, items[j].box, 10, 10)) {
          box = union([box, items[j].box]);
          raster ||= items[j].raster;
          form ||= items[j].form;
          count += items[j].count;
          used[j] = 1;
          changed = true;
        }
      }
    }
    const w = box[2] - box[0], h = box[3] - box[1];
    if ((w * h) > pageArea * 0.80) continue;
    // Keep rasters/forms >= 24x18, or vector clusters that genuinely look like diagrams/charts (not single bullets/math brackets)
    const valid = (raster || form)
      ? (w >= 24 && h >= 18)
      : ((w >= 44 && h >= 28 && count >= 2) || (w >= 70 && h >= 42));
    if (valid) clusters.push({ box, raster, form, count });
  }
  return clusters;
}

function detectColumns(lines, vp) {
  const mid = vp.width * 0.5;
  const usable = lines.filter(l => !l.rotated && (l.text || '').trim().length >= 8);
  const leftLines = usable.filter(l => (l.x + l.end) / 2 < mid && l.end <= vp.width * 0.55);
  const rightLines = usable.filter(l => (l.x + l.end) / 2 >= mid && l.x >= vp.width * 0.45);
  const twoCol = leftLines.length >= 4 && rightLines.length >= 4
    && (leftLines.length + rightLines.length) >= usable.length * 0.45;
  return { twoCol, mid };
}

export function orderReadingLines(lines, vp) {
  if (!lines.length) return [];
  const { twoCol, mid } = detectColumns(lines, vp);
  const sortTopDown = arr => [...arr].sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) <= Math.min(a.h || 10, b.h || 10) * 0.45) return a.x - b.x;
    return dy;
  });
  if (!twoCol) return sortTopDown(lines);

  // Split into full-width dividers (spanning well across page center) vs column lines
  const isFullWidth = l => {
    const w = l.end - l.x;
    const crossesCenter = l.x < mid - 14 && l.end > mid + 14;
    if (crossesCenter && w > vp.width * 0.34) return true;
    // Centered single-line headings/titles/authors across center on top of page
    const cx = (l.x + l.end) / 2;
    if (Math.abs(cx - mid) < vp.width * 0.12 && l.x < mid - 8 && l.end > mid + 8) return true;
    return false;
  };

  const full = sortTopDown(lines.filter(isFullWidth));
  const colLines = lines.filter(l => !isFullWidth(l));
  // Partition vertical space by full-width lines into bands; inside each band emit left col then right col
  const ordered = [];
  let upperBound = Infinity;
  const emitBand = (topY, botY) => {
    const inBand = colLines.filter(l => l.y < topY && l.y >= botY);
    if (!inBand.length) return;
    const left = sortTopDown(inBand.filter(l => (l.x + l.end) / 2 < mid));
    const right = sortTopDown(inBand.filter(l => (l.x + l.end) / 2 >= mid));
    ordered.push(...left, ...right);
  };
  for (const fw of full) {
    emitBand(upperBound, fw.y + 0.5);
    ordered.push(fw);
    upperBound = fw.y + 0.5;
  }
  emitBand(upperBound, -Infinity);
  // Deduplicate defensively preserving first occurrence
  const seen = new Set();
  return ordered.filter(l => {
    if (seen.has(l)) return false;
    seen.add(l);
    return true;
  });
}

export function detectPageChrome(lines, vp, visualLines = null) {
  const chrome = new Set();
  if (!lines.length) return chrome;
  for (const l of lines) {
    if (visualLines?.has(l)) continue;
    const s = (l.text || '').trim();
    if (!s) continue;
    // Vertical rotated margin stamps (e.g. arXiv sidebar watermark on left/right margin)
    if (l.rotated && (l.x < vp.width * 0.12 || l.x > vp.width * 0.88)) {
      chrome.add(l);
      continue;
    }
    // Standalone page numbers in top 6% or bottom 7% margin
    if (/^(?:[-–—]?\s*)?\d{1,4}(?:\s*[-–—])?$/.test(s) && (l.y < vp.height * 0.075 || l.y > vp.height * 0.935)) {
      chrome.add(l);
      continue;
    }
    // Running conference/journal headers at very top margin
    if (l.y > vp.height * 0.915 && RUNNING_HEADER_RE.test(s) && s.length < 130) {
      chrome.add(l);
      continue;
    }
  }
  return chrome;
}

export function detectFrontmatter(orderedLines, vp, median = 10, metadataAuthor = '') {
  const frontmatter = new Set();
  if (!orderedLines.length) return frontmatter;

  const isAbstractOrBodyStart = text => {
    const s = text.trim();
    if (/^(?:abstract|summary|synopsis|index\s+terms|keywords|key\s+words|摘要|关键词|引言)\b/i.test(s)) return true;
    if (/^(?:1(?:\.0)?|[IⅠ])[.、)]?\s+(?:introduction|overview|background|motivation|preliminaries|引言|绪论)/i.test(s)) return true;
    return false;
  };

  // Find where the main body (Abstract / Introduction / first real prose paragraph) begins on page 1
  let bodyStartIdx = orderedLines.findIndex(l => isAbstractOrBodyStart(l.text));
  if (bodyStartIdx < 0) {
    // Fallback: first genuine research prose line (not title, not author/affiliation)
    bodyStartIdx = orderedLines.findIndex((l, idx) => {
      if (idx === 0 && l.h >= median * 1.25) return false;
      const s = l.text.trim();
      if (s.length < 55) return false;
      if (isAuthorOrAffiliationText(s)) return false;
      return PROSE_VERB_RE.test(s) || (s.split(/\s+/).length >= 10 && /[,.;:]$/.test(s));
    });
  }
  if (bodyStartIdx <= 0) return frontmatter;

  const preamble = orderedLines.slice(0, bodyStartIdx);
  const maxH = Math.max(...preamble.map(l => l.h || median));
  // Identify paper title lines (largest font near top, significantly larger than body median)
  const titleThresh = Math.max(median * 1.24, maxH * 0.86);
  let sawTitle = false;
  let titleDone = false;

  for (let i = 0; i < preamble.length; i++) {
    const l = preamble[i];
    const s = l.text.trim();
    if (!s) continue;
    // Skip very top venue/preprint banner into frontmatter so it isn't translated
    if (!sawTitle && RUNNING_HEADER_RE.test(s)) {
      frontmatter.add(l);
      continue;
    }
    const isTitleLine = !titleDone && l.h >= titleThresh && !EMAIL_OR_URL_RE.test(s) && !AFFILIATION_ORG_RE.test(s);
    if (isTitleLine) {
      sawTitle = true;
      continue;
    }
    if (sawTitle) titleDone = true;
    // Everything between the title and Abstract/Introduction in top ~62% of page 1 is authors/affiliations/emails
    if (sawTitle && l.y >= vp.height * 0.34) {
      if (!PROSE_VERB_RE.test(s) || isAuthorOrAffiliationText(s)) {
        frontmatter.add(l);
        continue;
      }
    }
    if (isAuthorOrAffiliationText(s) || (metadataAuthor && s.length > 3 && metadataAuthor.includes(s.toLowerCase()))) {
      frontmatter.add(l);
    }
  }
  return frontmatter;
}

function parseFootnoteMarker(line, median) {
  const text = (line.text || '').trim();
  if (!text || parseCaptionLabel(text) || /^\d{1,4}$/.test(text)) return null;
  const first = line.items?.[0];
  const restItem = line.items?.find(t => t !== first && t.str?.trim());
  const isSuperscriptFirst = Boolean(
    first && restItem
    && first.height < Math.max(line.h, restItem.height) * 0.88
    && first.transform[5] > restItem.transform[5] + Math.max(line.h, restItem.height) * 0.06
    && /^(?:\d{1,2}|[*†‡§¶∗])$/.test(first.str.trim())
  );
  if (isSuperscriptFirst) {
    const marker = first.str.trim();
    const body = text.slice(marker.length).trim();
    if (body.length >= 6) return { marker, text: body, strong: true };
  }
  const glued = text.match(/^(\d{1,2}|[*†‡§¶∗])(?=[A-Z\u4e00-\u9fff])/);
  if (glued) {
    const body = text.slice(glued[1].length).trim();
    if (body.length >= 8) return { marker: glued[1], text: body, strong: true };
  }
  if (line.h <= median * 0.93) {
    const spaced = text.match(/^(\d{1,2}|[*†‡§¶∗])[.)]?\s+([A-Z\u4e00-\u9fff].{6,})$/);
    if (spaced && !/^(?:Table|Fig|Figure|Algorithm|Section|Theorem|Lemma|Proposition)\b/i.test(spaced[2])) {
      return { marker: spaced[1], text: spaced[2].trim(), strong: false };
    }
    if (/^(?:Manuscript received|Digital Object Identifier|Correspondence|Corresponding author|Email:|E-mail:|Preprint\.|Accepted |Published |Supported by|This work was supported|Equal contribution|Work done |注[：:])/i.test(text)) {
      return { marker: '注', text, strong: true };
    }
  }
  return null;
}

export function detectFootnotes(lines, rules, vp, visuals = [], inReferences = false, excludedLines = null, isFirstPage = false) {
  const footnoteLines = new Set();
  const footnotes = [];
  if (!lines.length || inReferences) return { footnoteLines, footnotes };

  const coveredByVisual = new Set(visuals.flatMap(v => v.members || []));
  const nonVisual = lines.filter(l => !coveredByVisual.has(l) && !excludedLines?.has(l) && !l.rotated);
  const bodyCandidates = nonVisual.filter(l => l.text.trim().length >= 20);
  const heights = (bodyCandidates.length >= 4 ? bodyCandidates : nonVisual).map(l => l.h).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)] || 10;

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

  const { twoCol, mid } = detectColumns(nonVisual, vp);
  const leftLines = nonVisual.filter(l => (l.x + l.end) / 2 < mid);
  const rightLines = nonVisual.filter(l => (l.x + l.end) / 2 >= mid);
  const columns = twoCol ? [leftLines, rightLines] : [nonVisual];

  for (const col of columns) {
    if (!col.length) continue;
    const sorted = [...col].sort((a, b) => b.y - a.y);
    const colMinX = Math.min(...sorted.map(l => l.x));
    const colMaxX = Math.max(...sorted.map(l => l.end));
    const colRules = fnRules
      .filter(r => r[2] > colMinX - 10 && r[0] < colMaxX + 10 && (r[2] - r[0]) <= (colMaxX - colMinX) * 0.95)
      .sort((a, b) => b[1] - a[1]);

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
      if (/^\d{1,4}$/.test(raw) && l.y < vp.height * 0.08) continue;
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

  for (const fn of footnotes) {
    if (isAuthorOrAffiliationText(fn.text) || (isFirstPage && /^(?:manuscript\s+received|correspondence|equal\s+contribution|e-?mail:|corresponding\s+author)/i.test(fn.text))) {
      fn.noTranslate = true;
    }
  }

  return { footnoteLines, footnotes };
}

export function extractVisualsFromPrimitives(lines, primitives, vp) {
  const { rules = [], mathRules = [], shadedRects = [] } = primitives;
  const clusters = clusterGraphicPrimitives(primitives, vp);
  const { twoCol, mid } = detectColumns(lines, vp);
  const heights = lines.filter(l => !l.rotated && l.text.trim().length >= 16).map(l => l.h).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)] || 10;
  const colW = twoCol ? vp.width * 0.45 : vp.width * 0.82;

  const captionCandidates = lines
    .filter(l => !l.rotated && parseCaptionLabel(l.text))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const captionSet = new Set(captionCandidates);
  const usedCaptionLines = new Set();
  const usedClusters = new Set();
  const visuals = [];

  const isProseBodyLine = l => {
    if (!l || l.rotated) return false;
    const s = (l.text || '').trim();
    if (!s || captionSet.has(l) || parseCaptionLabel(s) || heading(s)) return false;
    // Subfigure labels like "(a) Training loss" are NOT prose body
    if (/^\([a-z0-9]\)\s+/i.test(s) && s.length < 64) return false;
    const w = l.end - l.x;
    const alphaWords = s.match(/\b[A-Za-z]{2,}\b/g) || [];
    const hanChars = s.match(/\p{Script=Han}/gu) || [];
    const numericTokens = s.match(/\b\d+(?:\.\d+)?%?\b/g) || [];
    const totalTokens = Math.max(1, s.split(/\s+/).length);
    if (numericTokens.length / totalTokens >= 0.35) return false;
    return (w >= colW * 0.68 && (alphaWords.length >= 6 || hanChars.length >= 16))
      || (s.length >= 56 && alphaWords.length >= 8 && /[,.;:!?]$/.test(s));
  };

  function hasRuleBetween(yHigh, yLow, x0, x1) {
    return rules.some(r => {
      const ry = (r[1] + r[3]) / 2;
      const hOverlap = Math.min(r[2], x1) - Math.max(r[0], x0);
      return ry < yHigh - 0.5 && ry > yLow + 0.5 && hOverlap > Math.min(28, (x1 - x0) * 0.25);
    });
  }

  function captionSpan(capLines) {
    const x0 = Math.min(...capLines.map(l => l.x));
    const x1 = Math.max(...capLines.map(l => l.end));
    const y0 = Math.min(...capLines.map(l => l.y - l.h * 0.25));
    const y1 = Math.max(...capLines.map(l => l.y + l.h * 1.05));
    const wide = !twoCol || (x1 - x0) > vp.width * 0.48 || (x0 < mid - 18 && x1 > mid + 18);
    // Keep column bounds tight around mid so adjacent-column prose lines never bleed into figure/table matching
    const spanX0 = wide ? 0 : ((x0 + x1) / 2 < mid ? 0 : mid - 4);
    const spanX1 = wide ? vp.width : ((x0 + x1) / 2 < mid ? mid + 4 : vp.width);
    return { x0, y0, x1, y1, wide, spanX0, spanX1 };
  }

  function collectCaptionLines(cap, parsed) {
    const group = [cap];
    usedCaptionLines.add(cap);
    const capWide = !twoCol || (cap.end - cap.x) > vp.width * 0.48 || (cap.x < mid - 18 && cap.end > mid + 18);
    const sameColumn = l => {
      if (capWide) return true;
      return ((cap.x + cap.end) / 2 < mid) === ((l.x + l.end) / 2 < mid);
    };
    const candidates = lines
      .filter(l => l !== cap && !l.rotated && !usedCaptionLines.has(l) && l.y < cap.y && sameColumn(l))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    let prev = cap;
    let typicalGap = null;
    for (const l of candidates) {
      const gap = prev.y - l.y;
      const maxGap = parsed.standalone && group.length === 1
        ? Math.max(prev.h, l.h) * 2.35
        : Math.max(prev.h, l.h) * 1.72;
      if (gap <= 0 || gap > maxGap) break;
      if (typicalGap !== null && gap > typicalGap * 1.48 && /[.!?。！？]$/.test(prev.text.trim())) break;
      if (parseCaptionLabel(l.text) || heading(l.text)) break;
      // Stop immediately if a horizontal rule separates the caption from the table below it
      if (hasRuleBetween(prev.y, l.y + l.h * 0.6, Math.min(prev.x, l.x), Math.max(prev.end, l.end))) break;
      if (l.h > cap.h * 1.15 && !parsed.standalone) break;
      if (!parsed.standalone && Math.abs(l.x - cap.x) > vp.width * 0.16 && l.x < cap.x - 20) break;
      group.push(l);
      usedCaptionLines.add(l);
      if (group.length === 2 && !parsed.standalone) typicalGap = gap;
      prev = l;
      if (group.length >= 12) break;
    }
    const text = group.map(l => l.text.trim()).reduce((acc, part) => joinPdfLine(acc, part), '');
    return { group, text, box: captionSpan(group) };
  }

  function proseBlockBetween(yLow, yHigh, spanX0, spanX1, maxConsecutiveProse = 2) {
    if (yHigh <= yLow + 4) return false;
    const midLines = lines
      .filter(l => {
        if (l.rotated || usedCaptionLines.has(l)) return false;
        if (l.y <= yLow + 2 || l.y >= yHigh - 2) return false;
        const cx = (l.x + l.end) / 2;
        return cx >= spanX0 && cx <= spanX1;
      })
      .sort((a, b) => b.y - a.y);
    let consecutive = 0;
    let inSubCaption = null;
    for (const l of midLines) {
      if (captionSet.has(l) || heading(l.text)) return true;
      const trimmed = (l.text || '').trim();
      if (/^\([a-z0-9]\)\s+/i.test(trimmed)) {
        inSubCaption = l;
        consecutive = 0;
        continue;
      }
      if (inSubCaption && (inSubCaption.y - l.y) <= Math.max(inSubCaption.h, l.h) * 1.65 && Math.abs(l.x - inSubCaption.x) <= 14) {
        inSubCaption = l;
        continue;
      }
      inSubCaption = null;
      if (isProseBodyLine(l)) {
        consecutive++;
        if (consecutive >= maxConsecutiveProse) return true;
      } else {
        consecutive = 0;
      }
    }
    return false;
  }

  function findRuleTable(capBox, direction) {
    // direction: -1 = below caption, +1 = above caption
    const anchorY = direction < 0 ? capBox.y0 : capBox.y1;
    const near = rules
      .filter(r => {
        const ry = (r[1] + r[3]) / 2;
        const rw = r[2] - r[0];
        if (rw < 42) return false;
        if (r[2] <= capBox.spanX0 + 4 || r[0] >= capBox.spanX1 - 4) return false;
        const dist = direction < 0 ? anchorY - ry : ry - anchorY;
        return dist >= -4 && dist < vp.height * 0.68;
      })
      .sort((a, b) => direction < 0 ? b[3] - a[3] : a[1] - b[1]);
    if (!near.length) return null;

    const firstRule = near[0];
    const firstDist = direction < 0 ? anchorY - firstRule[3] : firstRule[1] - anchorY;
    if (firstDist > 72) return null;
    if (firstDist > 34 && proseBlockBetween(Math.min(anchorY, firstRule[1]), Math.max(anchorY, firstRule[3]), capBox.spanX0, capBox.spanX1, 1)) {
      return null;
    }

    let tX0 = firstRule[0], tX1 = firstRule[2];
    const selected = [firstRule];
    let lastEdgeY = direction < 0 ? firstRule[1] : firstRule[3];

    for (const r of near.slice(1)) {
      const rEdgeY = direction < 0 ? r[3] : r[1];
      const gap = direction < 0 ? lastEdgeY - rEdgeY : rEdgeY - lastEdgeY;
      if (gap < -4) continue;
      if (gap > vp.height * 0.60) break;

      const sameWidth = Math.abs(r[0] - tX0) <= 24 && Math.abs(r[2] - tX1) <= 24;
      const isInteriorRule = r[0] >= tX0 - 14 && r[2] <= tX1 + 14 && (r[2] - r[0]) >= 18;
      if (!sameWidth && !isInteriorRule) continue;

      const bandLow = Math.min(lastEdgeY, rEdgeY);
      const bandHigh = Math.max(lastEdgeY, rEdgeY);
      if (proseBlockBetween(bandLow, bandHigh, Math.max(capBox.spanX0, tX0 - 16), Math.min(capBox.spanX1, tX1 + 16), 1)) {
        break;
      }
      selected.push(r);
      if (sameWidth) {
        tX0 = Math.min(tX0, r[0]);
        tX1 = Math.max(tX1, r[2]);
      }
      lastEdgeY = direction < 0 ? Math.min(lastEdgeY, r[1]) : Math.max(lastEdgeY, r[3]);
    }

    if (selected.length >= 2) {
      let box = union(selected);
      // Include header or footer rows sitting snugly just outside outer rules (e.g. tables without top/bottom outer rules)
      const innerSpanX0 = box[0] - 18, innerSpanX1 = box[2] + 18;
      for (const l of lines) {
        if (l.rotated || usedCaptionLines.has(l) || captionSet.has(l)) continue;
        if (l.end < innerSpanX0 || l.x > innerSpanX1) continue;
        if (l.y >= box[1] - 4 && l.y <= box[3] + 4) {
          box = union([box, [l.x, l.y - l.h * 0.25, l.end, l.y + l.h * 1.05]]);
        }
      }
      return { box, score: 100 - Math.min(40, firstDist), dist: firstDist, raster: false };
    }

    // Single-rule table (header separator only, no top/bottom rule): collect tabular rows around that single rule
    const r = firstRule;
    const nearTabular = lines.filter(l => {
      if (l.rotated || usedCaptionLines.has(l) || captionSet.has(l) || isProseBodyLine(l)) return false;
      if (l.end < r[0] - 14 || l.x > r[2] + 14) return false;
      const d = Math.abs(l.y - r[1]);
      return d <= 26;
    });
    if (nearTabular.length >= 2) {
      const tab = findTabularLines(capBox, direction, [r[0] - 14, r[2] + 14]);
      if (tab) {
        return { box: union([r, tab.box]), score: 75 - Math.min(35, firstDist), dist: firstDist, raster: false };
      }
    }
    return null;
  }

  function findTabularLines(capBox, direction, xLimit = null) {
    const anchorY = direction < 0 ? capBox.y0 : capBox.y1;
    const minX = xLimit ? xLimit[0] : capBox.spanX0;
    const maxX = xLimit ? xLimit[1] : capBox.spanX1;
    const candidates = lines
      .filter(l => {
        if (l.rotated || usedCaptionLines.has(l) || captionSet.has(l)) return false;
        if (l.end < minX || l.x > maxX) return false;
        const dist = direction < 0 ? anchorY - l.y : l.y - anchorY;
        return dist > 0 && dist < vp.height * 0.55;
      })
      .sort((a, b) => direction < 0 ? b.y - a.y : a.y - b.y);
    if (!candidates.length) return null;

    // Group lines by baseline into rows so multi-column cells on one row are evaluated together
    const bands = [];
    for (const l of candidates) {
      const hit = bands.find(b => Math.abs(b.y - l.y) <= Math.max(b.h, l.h) * 0.55);
      if (hit) {
        hit.lines.push(l);
        hit.x0 = Math.min(hit.x0, l.x);
        hit.x1 = Math.max(hit.x1, l.end);
      } else {
        bands.push({ y: l.y, h: l.h, x0: l.x, x1: l.end, lines: [l] });
      }
    }

    const picked = [];
    let lastY = anchorY;
    let tabularSignals = 0;
    for (const band of bands) {
      const gap = Math.abs(band.y - lastY);
      if (gap > (picked.length ? 34 : 44)) break;
      if (band.lines.some(l => captionSet.has(l) || heading(l.text))) break;
      if (band.lines.length === 1 && isProseBodyLine(band.lines[0])) break;

      const joined = band.lines.map(l => l.text.trim()).join(' ');
      const hasMultiCell = band.lines.length >= 2;
      const hasNums = (joined.match(/(?:\d+(?:\.\d+)?%?|±|—|-)/g) || []).length >= 2;
      const inShade = shadedRects.some(sr => sr[1] <= band.y + band.h && sr[3] >= band.y - 2 && sr[0] <= band.x1 && sr[2] >= band.x0);
      if (hasMultiCell || hasNums || inShade) tabularSignals++;
      picked.push(...band.lines);
      lastY = band.y;
      if (picked.length >= 90) break;
    }

    if (picked.length < 2 || tabularSignals < 1) return null;
    const boxes = picked.map(l => [l.x, l.y - l.h * 0.25, l.end, l.y + l.h * 1.05]);
    const dist = Math.abs(bands[0].y - anchorY);
    return { box: union(boxes), score: 52 + Math.min(20, tabularSignals * 3) - Math.min(25, dist * 0.5), dist, raster: false };
  }

  function findGraphicFigure(capBox, direction) {
    // direction: +1 = above caption (standard), -1 = below caption (top-captioned figure)
    const anchorY = direction > 0 ? capBox.y1 : capBox.y0;
    const avail = clusters
      .filter(c => {
        if (usedClusters.has(c)) return false;
        const hOverlap = Math.min(c.box[2], capBox.spanX1) - Math.max(c.box[0], capBox.spanX0);
        if (hOverlap < 14) return false;
        const dist = direction > 0 ? c.box[1] - anchorY : anchorY - c.box[3];
        return dist >= -16 && dist < vp.height * 0.65;
      })
      .sort((a, b) => {
        const da = direction > 0 ? Math.max(0, a.box[1] - anchorY) : Math.max(0, anchorY - a.box[3]);
        const db = direction > 0 ? Math.max(0, b.box[1] - anchorY) : Math.max(0, anchorY - b.box[3]);
        return da - db;
      });
    if (!avail.length) return null;

    const seed = avail[0];
    const seedDist = direction > 0 ? Math.max(0, seed.box[1] - anchorY) : Math.max(0, anchorY - seed.box[3]);
    // Check ONLY the vertical gap strictly between the caption and the nearest edge of the graphic (not across the graphic itself!)
    const gapLow = direction > 0 ? anchorY : seed.box[3];
    const gapHigh = direction > 0 ? seed.box[1] : anchorY;
    if (seedDist > 120 && proseBlockBetween(gapLow, gapHigh, capBox.spanX0, capBox.spanX1, 1)) {
      return null;
    }
    if (proseBlockBetween(gapLow, gapHigh, capBox.spanX0, capBox.spanX1, 2)) {
      return null;
    }

    const chosen = [seed];
    let box = seed.box.slice();
    let changed = true;
    // Group multi-panel subfigures (side-by-side or stacked) with no prose/caption between them
    while (changed) {
      changed = false;
      for (const cand of avail) {
        if (chosen.includes(cand)) continue;
        const vGap = Math.max(cand.box[1] - box[3], box[1] - cand.box[3], 0);
        const hGap = Math.max(cand.box[0] - box[2], box[0] - cand.box[2], 0);
        const sideBySide = vGap <= 28 && hGap <= 85;
        const stackedPanel = vGap <= 68 && hGap <= 60;
        if (!sideBySide && !stackedPanel) continue;
        const bandLow = Math.min(box[3], cand.box[3]);
        const bandHigh = Math.max(box[1], cand.box[1]);
        if (bandHigh > bandLow + 6 && proseBlockBetween(bandLow, bandHigh, capBox.spanX0, capBox.spanX1, 2)) continue;
        chosen.push(cand);
        box = union([box, cand.box]);
        changed = true;
      }
    }

    // Absorb surrounding axis labels, ticks, legends, and (a)/(b) sub-captions without swallowing body prose
    const core = box.slice();
    const labelYLow = direction > 0 ? Math.min(core[1] - 22, anchorY + 1) : core[1] - 24;
    const labelYHigh = direction > 0 ? core[3] + 22 : Math.max(core[3] + 22, anchorY - 1);
    const labelX0 = Math.max(capBox.spanX0, core[0] - 38);
    const labelX1 = Math.min(capBox.spanX1, core[2] + 38);
    for (const l of lines) {
      if (usedCaptionLines.has(l) || captionSet.has(l) || heading(l.text)) continue;
      if (!l.rotated && isProseBodyLine(l)) continue;
      const lx0 = l.x, lx1 = l.end, ly0 = l.y - l.h * 0.25, ly1 = l.y + l.h * 1.05;
      const lcx = (lx0 + lx1) / 2, lcy = (ly0 + ly1) / 2;
      if (lcx >= labelX0 && lcx <= labelX1 && lcy >= labelYLow && lcy <= labelYHigh) {
        // Don't swallow lines that sit on the far side of the caption
        if (direction > 0 && ly0 < anchorY - 1) continue;
        if (direction < 0 && ly1 > anchorY + 1) continue;
        box = union([box, [lx0, ly0, lx1, ly1]]);
      }
    }

    return { box, chosen, score: 110 - Math.min(45, seedDist * 0.4), dist: seedDist, raster: chosen.some(c => c.raster) };
  }

  function addVisual(box, title, kind, capInfo, raster = false) {
    const pad = 4;
    const padded = [
      Math.max(0, box[0] - pad),
      Math.max(0, box[1] - pad),
      Math.min(vp.width, box[2] + pad),
      Math.min(vp.height, box[3] + pad)
    ];
    // Prevent crop box from swallowing the caption lines themselves (caption is rendered cleanly underneath)
    if (capInfo?.box) {
      const cb = capInfo.box;
      if (padded[1] < cb.y1 && padded[3] > cb.y1 + 8 && cb.y1 <= padded[1] + 24) {
        padded[1] = Math.min(padded[3] - 4, cb.y1 + 1);
      } else if (padded[3] > cb.y0 && padded[1] < cb.y0 - 8 && cb.y0 >= padded[3] - 24) {
        padded[3] = Math.max(padded[1] + 4, cb.y0 - 1);
      }
    }
    const transform = vp.transform || [1, 0, 0, -1, 0, vp.height];
    const screen = bounds(transform, padded);
    const rect = [
      Math.max(0, screen[0] / vp.width),
      Math.max(0, screen[1] / vp.height),
      Math.min(1, (screen[2] - screen[0]) / vp.width),
      Math.min(1, (screen[3] - screen[1]) / vp.height)
    ];
    if (rect[2] <= 0.01 || rect[3] <= 0.01) return;

    const members = [...(capInfo?.group || [])];
    const memberSet = new Set(members);
    for (const l of lines) {
      if (memberSet.has(l)) continue;
      const lBox = [l.x, l.y - l.h * 0.25, l.end, l.y + l.h * 1.05];
      const cx = (l.x + l.end) / 2, cy = l.y + l.h * 0.3;
      const lArea = Math.max(1, (lBox[2] - lBox[0]) * (lBox[3] - lBox[1]));
      const overlap = boxOverlapArea(padded, lBox) / lArea;
      if (intersects(padded, cx, cy, 2) || overlap >= 0.42) {
        members.push(l);
        memberSet.add(l);
      }
    }

    visuals.push({
      rect,
      box: padded,
      y: capInfo?.box ? Math.max(padded[3], capInfo.box.y1) : padded[3],
      kind,
      title,
      caption: capInfo?.text || '',
      captionZh: '',
      labels: [],
      members,
      raster
    });
  }

  for (const cap of captionCandidates) {
    if (usedCaptionLines.has(cap)) continue;
    const parsed = parseCaptionLabel(cap.text);
    if (!parsed) continue;
    const capInfo = collectCaptionLines(cap, parsed);
    const capBox = capInfo.box;
    let best = null;

    if (parsed.kind === 'table' || parsed.kind === 'algorithm') {
      const candidates = [
        findRuleTable(capBox, -1),
        findRuleTable(capBox, +1),
        findGraphicFigure(capBox, -1),
        findGraphicFigure(capBox, +1),
        findTabularLines(capBox, -1),
        findTabularLines(capBox, +1)
      ].filter(Boolean);
      candidates.sort((a, b) => b.score - a.score);
      best = candidates[0] || null;
    } else {
      const aboveFig = findGraphicFigure(capBox, +1);
      const belowFig = !aboveFig ? findGraphicFigure(capBox, -1) : null;
      best = aboveFig || belowFig || findRuleTable(capBox, +1) || findTabularLines(capBox, +1) || findTabularLines(capBox, -1);
    }

    if (best) {
      if (best.chosen) best.chosen.forEach(c => usedClusters.add(c));
      // Also mark any cluster substantially inside best.box as used so we don't emit duplicate uncaptioned visuals
      for (const c of clusters) {
        const area = Math.max(1, (c.box[2] - c.box[0]) * (c.box[3] - c.box[1]));
        if (boxOverlapArea(best.box, c.box) / area >= 0.5) usedClusters.add(c);
      }
      addVisual(best.box, parsed.label, parsed.kind, capInfo, Boolean(best.raster));
    }
  }

  // Remaining substantial uncaptioned visuals (avoid tiny decorations/logos/headers)
  for (const c of clusters) {
    if (usedClusters.has(c)) continue;
    const w = c.box[2] - c.box[0], h = c.box[3] - c.box[1];
    if (w < 68 || h < 52) continue;
    if (visuals.some(v => boxOverlapArea(v.box, c.box) / Math.max(1, w * h) >= 0.35)) continue;
    addVisual(c.box, '图像', 'figure', null, c.raster);
  }

  visuals.sort((a, b) => b.y - a.y);
  visuals.rules = rules;
  visuals.mathRules = mathRules;
  return visuals;
}

export async function pageLayout(page,lines,lib,vpArg=null) {
  const vp = vpArg || page.getViewport({scale:1});
  const primitives = await graphics(page, lib, vp);
  return extractVisualsFromPrimitives(lines, primitives, vp);
}

export function isBodyTitle(title,bookmarked,hasOutline){
  if(nonBody.test(title) || /^[\d\s:.]+$/.test(title))return false;
  if(bookmarked)return true;
  if(hasOutline)return false;
  if(/^(?:literature review|related work[s]?|background|methodology|experiments?(?: and results)?|evaluation|limitations?|future work|supplementary material|文献综述|相关工作|研究背景|研究方法|讨论|研究局限)$/i.test(title))return true;
  return !!heading(title) && !/^\d+\s+(?:short|long|tokens?|samples?|patients?)\b/i.test(title);
}
