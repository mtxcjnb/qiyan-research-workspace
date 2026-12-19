// PDF coordinates are normalized to the cropped source rectangle. Numeric ticks
// stay in the original pixels. Only mapped language labels receive an overlay.
const CAPTION_RE = /^(?:Fig(?:ure)?\.?\s*\d|Table\s+\d|[图表]\s*\d)/i;
const SHORT_KEEP = /^(?:AI|ML|DL|RL|QA|ID|IO|3D|2D|UI|UX|OS|IP|PC|TV|DC|AC|Hz|ms|mm|cm|nm|dB|pH|UV|IR|EEG|EMG|BCI|CNN|RNN|GNN|LLM|NLP|MLP|GAN|VAE|PCA|SVD|FFT|GPU|CPU|API|SQL|RGB|HSV|IoU|AUC|ROC|MAE|MSE|SNR|SGD|ReLU)$/i;

export function cleanOcrText(raw, confidence = 100) {
  const cleaned = String(raw || '')
    .replace(/[|¦_=~^<>«»‹›—–•·▪▫□■▪]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^A-Za-z0-9(]+|[^A-Za-z0-9.)%]+$/g, '')
    .trim();
  if (!cleaned || !/[A-Za-z]{2}/.test(cleaned)) return '';
  const letters = (cleaned.match(/[A-Za-z]/g) || []).length;
  const junk = (cleaned.match(/[^A-Za-z0-9\s.,:;()\-/%+]/g) || []).length;
  if (junk / cleaned.length > 0.25 || letters < 2) return '';
  if (cleaned.length <= 2 && confidence < 78 && !SHORT_KEEP.test(cleaned)) return '';
  if (cleaned.length === 3 && confidence < 52 && !SHORT_KEEP.test(cleaned)) return '';
  return cleaned;
}

export function boxOverlapRatio(a, b) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  if (x1 <= x0 || y1 <= y0) return 0;
  const inter = (x1 - x0) * (y1 - y0);
  const minArea = Math.max(1e-6, Math.min(a.w * a.h, b.w * b.h));
  return inter / minArea;
}

export function dedupeLabels(existing, incoming) {
  const out = existing.map(l => ({ ...l }));
  for (const cand of incoming) {
    const idx = out.findIndex(ex =>
      boxOverlapRatio(ex, cand) >= 0.42
      || (Math.abs(ex.x - cand.x) < 0.03 && Math.abs(ex.y - cand.y) < 0.025)
    );
    if (idx < 0) {
      out.push({ ...cand });
    } else if (!out[idx].fromPdf && (cand.confidence || 0) > (out[idx].confidence || 0) + 12 && cand.text.length >= out[idx].text.length) {
      out[idx] = { ...cand };
    }
  }
  return out;
}

export function mergeStackedLabels(labels) {
  const sorted = labels.map(l => ({ ...l })).sort((a, b) => a.y - b.y || a.x - b.x);
  const used = new Array(sorted.length).fill(false);
  const merged = [];
  for (let i = 0; i < sorted.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const cur = { ...sorted[i] };
    const isCaption = CAPTION_RE.test(cur.text) || cur.w > 0.48 || cur.text.length > 34;
    if (!isCaption) {
      let lineCount = 1;
      let extended = true;
      while (extended && lineCount < 3) {
        extended = false;
        const curBottom = cur.y + cur.h;
        const curCx = cur.x + cur.w / 2;
        const lineH = cur.h / lineCount;
        let bestIdx = -1;
        let bestGap = Infinity;
        for (let j = i + 1; j < sorted.length; j++) {
          if (used[j]) continue;
          const o = sorted[j];
          if (CAPTION_RE.test(o.text) || o.w > 0.48 || o.text.length > 30) continue;
          const gap = o.y - curBottom;
          if (gap < -lineH * 0.25 || gap > Math.max(lineH, o.h) * 0.95) continue;
          const hRatio = Math.max(lineH, o.h) / Math.max(1e-4, Math.min(lineH, o.h));
          if (hRatio > 1.65) continue;
          const hOverlap = Math.min(cur.x + cur.w, o.x + o.w) - Math.max(cur.x, o.x);
          const minW = Math.max(1e-4, Math.min(cur.w, o.w));
          const oCx = o.x + o.w / 2;
          const aligned = hOverlap / minW >= 0.35 || Math.abs(curCx - oCx) <= Math.max(cur.w, o.w) * 0.42;
          if (!aligned) continue;
          if (gap < bestGap) { bestGap = gap; bestIdx = j; }
        }
        if (bestIdx >= 0) {
          const o = sorted[bestIdx];
          used[bestIdx] = true;
          const nx0 = Math.min(cur.x, o.x), ny0 = Math.min(cur.y, o.y);
          const nx1 = Math.max(cur.x + cur.w, o.x + o.w), ny1 = Math.max(cur.y + cur.h, o.y + o.h);
          cur.x = nx0; cur.y = ny0; cur.w = nx1 - nx0; cur.h = ny1 - ny0;
          cur.text = cur.text + ' ' + o.text;
          cur.multiline = true;
          if (cur.confidence != null && o.confidence != null) cur.confidence = Math.min(cur.confidence, o.confidence);
          lineCount++;
          extended = true;
        }
      }
    }
    merged.push(cur);
  }
  return merged;
}

export function figureHtml(figure, index, sec, esc, enabled, busy, error, renderMath = null) {
  const attrs = ' data-sid="' + esc(sec.id) + '" data-index="' + index + '"';
  const format = text => (renderMath ? renderMath(text) : esc(text));
  const caption = String(figure.caption || '').trim();
  const captionZh = String(figure.captionZh || '').trim();
  const kind = figure.kind || (/^(?:table|表)/i.test(figure.title || '') ? 'table' : /^(?:alg|算法)/i.test(figure.title || '') ? 'algorithm' : 'figure');
  const tagText = kind === 'table'
    ? '原表保留 · 仅译表注'
    : kind === 'algorithm'
      ? '原算法框保留 · 仅译标题'
      : '原图保留 · 仅译图注';
  const actionLabel = kind === 'table'
    ? (busy ? '正在翻译表注…' : '翻译表注')
    : kind === 'algorithm'
      ? (busy ? '正在翻译标题…' : '翻译算法标题')
      : (busy ? '正在翻译图注…' : '翻译图注');
  const needsTranslation = Boolean(caption && /[A-Za-z]{2,}/.test(caption) && !captionZh);
  return '<figure class="ps-visual ps-visual-' + esc(kind) + '">' +
    '<div class="ps-figure-head"><b>' + esc(figure.title) + '</b><span class="ps-figure-tag">' + tagText + '</span></div>' +
    '<div class="ps-figure-image"><canvas data-visual="' + index + '" aria-label="' + esc(figure.title) + '原图"></canvas></div>' +
    (caption
      ? '<figcaption class="ps-caption-block"><p class="ps-caption-en">' + format(caption) + '</p>' +
        (captionZh ? '<p class="ps-translation ps-caption-zh" lang="zh">' + format(captionZh) + '</p>' : '') +
        '</figcaption>'
      : '') +
    (needsTranslation
      ? '<div class="ps-figure-actions"><button type="button" class="ps-btn" data-ps="figure-translate"' + attrs + (busy ? ' disabled' : '') + '>' + actionLabel + '</button>' +
        (!enabled ? ' <a href="#api">配置模型后自动翻译</a>' : '') + '</div>'
      : '') +
    (error ? '<p role="status" class="ps-figure-error">' + esc(error) + '</p>' : '') +
    '</figure>';
}

export function positionLabels(canvas, figure) {
  const aspect = figure.rect[3] / Math.max(1e-4, figure.rect[2]);
  for (const span of canvas.parentElement.querySelectorAll('[data-label]')) {
    const l = figure.labels[Number(span.dataset.label)];
    if (!l) continue;
    const isCaption = CAPTION_RE.test(l.text) || l.w > 0.48;
    const padX = isCaption ? 0.004 : 0.0045;
    const padY = 0.003;
    const left = Math.max(0, l.x - padX);
    const top = Math.max(0, l.y - padY);
    const boxW = Math.min(1 - left, l.w + padX * 2);
    const boxH = Math.min(1 - top, l.h + padY * 2);
    span.style.left = (100 * left) + '%';
    span.style.top = (100 * top) + '%';
    span.style.minWidth = (100 * boxW) + '%';
    span.style.minHeight = (100 * boxH) + '%';
    span.style.maxWidth = (100 * Math.min(1 - left, isCaption ? Math.max(boxW, 1 - left) : Math.max(boxW * 1.18, boxW + 0.03))) + '%';
    span.classList.toggle('ps-label-caption', isCaption);
    span.classList.toggle('ps-label-multiline', Boolean(l.multiline || (!isCaption && l.h * aspect > 0.045)));
    const lines = l.multiline ? 2 : 1;
    const baseSize = 100 * (l.h * aspect / lines) * (isCaption ? 0.92 : 0.86);
    const zhLen = Math.max(1, (l.zh || '').length);
    const widthLimit = (100 * Math.max(boxW, 0.045) * lines) / Math.max(1, zhLen * 0.95);
    const fontSize = Math.max(0.85, Math.min(isCaption ? 2.4 : 2.9, baseSize, widthLimit * 1.15));
    span.style.fontSize = fontSize.toFixed(2) + 'cqw';
  }
}

function collectWordsFromBlocks(data, width, height) {
  const labels = [];
  for (const b of data.blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        const words = (l.words || []).filter(w => w.confidence >= 38 && /[A-Za-z0-9]/.test(w.text));
        if (!words.length) continue;
        // Group horizontally close valid words into clean label phrases
        const groups = [];
        for (const w of words) {
          const prev = groups.at(-1);
          const h = Math.max(8, w.bbox.y1 - w.bbox.y0);
          if (prev && w.bbox.x0 - prev.x1 <= Math.max(prev.h, h) * 1.6) {
            prev.words.push(w);
            prev.x0 = Math.min(prev.x0, w.bbox.x0);
            prev.y0 = Math.min(prev.y0, w.bbox.y0);
            prev.x1 = Math.max(prev.x1, w.bbox.x1);
            prev.y1 = Math.max(prev.y1, w.bbox.y1);
            prev.h = Math.max(prev.h, h);
          } else {
            groups.push({ words: [w], x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, h });
          }
        }
        for (const g of groups) {
          const avgConf = g.words.reduce((s, w) => s + w.confidence, 0) / g.words.length;
          const text = cleanOcrText(g.words.map(w => w.text).join(' '), avgConf);
          if (!text || avgConf < 42) continue;
          labels.push({
            text,
            confidence: avgConf,
            x: g.x0 / width,
            y: g.y0 / height,
            w: (g.x1 - g.x0) / width,
            h: (g.y1 - g.y0) / height
          });
        }
      }
    }
  }
  return labels;
}

function detectTextRegions(canvas) {
  const maxDim = 1100;
  const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height, 1));
  const W = Math.max(1, Math.round(canvas.width * scale));
  const H = Math.max(1, Math.round(canvas.height * scale));
  const tmp = document.createElement('canvas');
  tmp.width = W; tmp.height = H;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const dark = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < dark.length; i++, p += 4) {
    const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    if (lum < 178) dark[i] = 1;
  }
  // Identify long horizontal and vertical lines (box borders, arrow shafts, rules)
  const lineMask = new Uint8Array(W * H);
  const minRunH = Math.max(24, Math.round(W * 0.028));
  const minRunV = Math.max(24, Math.round(H * 0.028));
  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    let x = 0;
    while (x < W) {
      if (dark[rowOff + x]) {
        const x0 = x;
        while (x < W && dark[rowOff + x]) x++;
        if (x - x0 >= minRunH) {
          for (let k = x0; k < x; k++) lineMask[rowOff + k] = 1;
        }
      } else x++;
    }
  }
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (dark[y * W + x]) {
        const y0 = y;
        while (y < H && dark[y * W + x]) y++;
        if (y - y0 >= minRunV) {
          for (let k = y0; k < y; k++) lineMask[k * W + x] = 1;
        }
      } else y++;
    }
  }
  // Connected components on line-removed dark pixels to isolate text glyphs
  const vis = new Uint8Array(W * H);
  const boxes = [];
  const stack = new Int32Array(W * H);
  const maxCharH = Math.max(48, Math.round(H * 0.075));
  const maxCharW = Math.max(64, Math.round(W * 0.09));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (!dark[idx] || lineMask[idx] || vis[idx]) continue;
      vis[idx] = 1;
      let sp = 0;
      stack[sp++] = idx;
      let x0 = x, x1 = x, y0 = y, y1 = y, cnt = 0;
      while (sp > 0) {
        const cur = stack[--sp];
        const cy = (cur / W) | 0, cx = cur - cy * W;
        cnt++;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
        if (cx > 0) { const n = cur - 1; if (dark[n] && !lineMask[n] && !vis[n]) { vis[n] = 1; stack[sp++] = n; } }
        if (cx + 1 < W) { const n = cur + 1; if (dark[n] && !lineMask[n] && !vis[n]) { vis[n] = 1; stack[sp++] = n; } }
        if (cy > 0) { const n = cur - W; if (dark[n] && !lineMask[n] && !vis[n]) { vis[n] = 1; stack[sp++] = n; } }
        if (cy + 1 < H) { const n = cur + W; if (dark[n] && !lineMask[n] && !vis[n]) { vis[n] = 1; stack[sp++] = n; } }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (bh >= 5 && bh <= maxCharH && bw >= 2 && bw <= maxCharW && cnt >= 6) {
        boxes.push([x0, y0, x1, y1]);
      }
    }
  }
  // Group glyph boxes horizontally into line/phrase candidate regions
  const used = new Uint8Array(boxes.length);
  const regions = [];
  for (let i = 0; i < boxes.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const cur = boxes[i].slice();
    let changed = true;
    while (changed) {
      changed = false;
      const ch = Math.max(8, cur[3] - cur[1] + 1);
      for (let j = 0; j < boxes.length; j++) {
        if (used[j]) continue;
        const o = boxes[j];
        const oh = o[3] - o[1] + 1;
        const vOverlap = Math.min(cur[3], o[3]) - Math.max(cur[1], o[1]);
        if (vOverlap >= -1 && Math.abs((cur[1] + cur[3]) / 2 - (o[1] + o[3]) / 2) <= Math.max(ch, oh) * 0.55) {
          const hGap = Math.max(o[0] - cur[2], cur[0] - o[2]);
          if (hGap <= Math.max(ch, oh) * 1.25) {
            cur[0] = Math.min(cur[0], o[0]); cur[1] = Math.min(cur[1], o[1]);
            cur[2] = Math.max(cur[2], o[2]); cur[3] = Math.max(cur[3], o[3]);
            used[j] = 1;
            changed = true;
          }
        }
      }
    }
    const rw = cur[2] - cur[0] + 1, rh = cur[3] - cur[1] + 1;
    if (rw >= 14 && rh >= 7 && rw / rh >= 1.1) {
      regions.push({
        x: cur[0] / W, y: cur[1] / H, w: rw / W, h: rh / H,
        px: cur, W, H
      });
    }
  }
  return { regions: regions.slice(0, 48), lineMask, W, H };
}

function buildRegionCrop(canvas, region, lineMask, maskW, maskH) {
  const sx0 = Math.max(0, Math.floor(region.x * canvas.width) - 2);
  const sy0 = Math.max(0, Math.floor(region.y * canvas.height) - 2);
  const sx1 = Math.min(canvas.width, Math.ceil((region.x + region.w) * canvas.width) + 2);
  const sy1 = Math.min(canvas.height, Math.ceil((region.y + region.h) * canvas.height) + 2);
  const sw = Math.max(1, sx1 - sx0), sh = Math.max(1, sy1 - sy0);
  const zoom = Math.max(1.5, Math.min(3.5, 48 / sh));
  const pad = 18;
  const dw = Math.ceil(sw * zoom), dh = Math.ceil(sh * zoom);
  const out = document.createElement('canvas');
  out.width = dw + pad * 2;
  out.height = dh + pad * 2;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, sx0, sy0, sw, sh, pad, pad, dw, dh);
  // Whiten pixels belonging to detected box borders/arrow shafts inside the crop
  const img = ctx.getImageData(pad, pad, dw, dh);
  const d = img.data;
  for (let y = 0; y < dh; y++) {
    const my = Math.min(maskH - 1, Math.floor(((sy0 + y / zoom) / canvas.height) * maskH));
    for (let x = 0; x < dw; x++) {
      const mx = Math.min(maskW - 1, Math.floor(((sx0 + x / zoom) / canvas.width) * maskW));
      if (lineMask[my * maskW + mx]) {
        const idx = (y * dw + x) * 4;
        d[idx] = 255; d[idx + 1] = 255; d[idx + 2] = 255;
      }
    }
  }
  ctx.putImageData(img, pad, pad);
  return out;
}

export async function readImageLabels(canvas) {
  const { default: Tesseract } = await import('/ocr/tesseract.js');
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: '/ocr/worker.js',
    corePath: '/ocr/core.wasm.js',
    langPath: '/ocr',
    workerBlobURL: false
  });
  try {
    // Pass 1: Sparse text (PSM 11) catches free-floating labels and captions
    await worker.setParameters({ tessedit_pageseg_mode: '11' });
    const pass1 = await worker.recognize(canvas, {}, { blocks: true });
    let labels = collectWordsFromBlocks(pass1.data, canvas.width, canvas.height);

    // Pass 2: Uniform block (PSM 6) catches boxed headers skipped by PSM 11
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    const pass2 = await worker.recognize(canvas, {}, { blocks: true });
    labels = dedupeLabels(labels, collectWordsFromBlocks(pass2.data, canvas.width, canvas.height));

    // Pass 3: Line-erased connected-component regions recover labels trapped inside boxes & next to arrows
    const { regions, lineMask, W, H } = detectTextRegions(canvas);
    const uncovered = regions.filter(r => !labels.some(ex => boxOverlapRatio(ex, r) >= 0.45));
    if (uncovered.length) {
      await worker.setParameters({ tessedit_pageseg_mode: '7' });
      const recovered = [];
      for (const region of uncovered) {
        const crop = buildRegionCrop(canvas, region, lineMask, W, H);
        const { data } = await worker.recognize(crop);
        const text = cleanOcrText(data.text, data.confidence);
        if (!text || data.confidence < 44) continue;
        recovered.push({
          text,
          confidence: data.confidence,
          x: region.x,
          y: region.y,
          w: region.w,
          h: region.h
        });
      }
      labels = dedupeLabels(labels, recovered);
    }

    return mergeStackedLabels(labels);
  } finally {
    await worker.terminate();
  }
}
