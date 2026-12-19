// Formula extraction, 2D spatial LaTeX reconstruction, translation separation, and KaTeX rendering.
import {joinPdfLine, parseCaptionLabel} from './paper-layout.js';

const broken = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uFFFD\uE000-\uF8FF]|(?:Ã.|â€|ï¿½)/u;
const mathGlyph = /[\u{1D400}-\u{1D7FF}ℎ∑∏√∫∬∮∂∇≤≥≠≈≡∼≃≅∈∉⊂⊆⊃⊇∪∩∅∀∃→←↔⇒⇔↦×÷±∓∞∝⊕⊗⊙⊥∥∘ℓℏℝℕℤℚℂ𝔼ℙ⟨⟩‖]/u;
const MATH_FONT_RE = /(?:cmmi|cmsy|cmex|msbm|msam|eufm|eurm|mtmi|mtsy|mtex|txmi|txsy|pxmi|pxsy|rtxmi|rtxr|stix|math|symbol|cambria.*math|latin.*modern.*math|asana.*math|xits.*math|libertinus.*math|minion.*math|euclid)/i;
const LIGATURES = {'\uFB00': 'ff', '\uFB01': 'fi', '\uFB02': 'fl', '\uFB03': 'ffi', '\uFB04': 'ffl', '\uFB05': 'ft', '\uFB06': 'st'};

const SYMBOL_TO_LATEX = {
  '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ', '∬': '\\iint ', '∮': '\\oint ',
  '√': '\\sqrt ', '∂': '\\partial ', '∇': '\\nabla ', '∞': '\\infty ',
  '≤': ' \\le ', '≥': ' \\ge ', '≠': ' \\neq ', '≈': ' \\approx ', '≡': ' \\equiv ',
  '∼': ' \\sim ', '≃': ' \\simeq ', '≅': ' \\cong ', '∝': ' \\propto ',
  '±': ' \\pm ', '∓': ' \\mp ', '×': ' \\times ', '÷': ' \\div ', '·': ' \\cdot ', '⋅': ' \\cdot ', '∗': ' \\ast ',
  '⌊': '\\lfloor ', '⌋': '\\rfloor ', '⌈': '\\lceil ', '⌉': '\\rceil ',
  '∈': ' \\in ', '∉': ' \\notin ', '⊂': ' \\subset ', '⊆': ' \\subseteq ', '⊃': ' \\supset ', '⊇': ' \\supseteq ',
  '∪': ' \\cup ', '∩': ' \\cap ', '∅': '\\emptyset ', '∀': '\\forall ', '∃': '\\exists ',
  '→': ' \\to ', '←': ' \\leftarrow ', '↔': ' \\leftrightarrow ', '⇒': ' \\Rightarrow ', '⇔': ' \\Leftrightarrow ', '↦': ' \\mapsto ',
  '⊕': ' \\oplus ', '⊗': ' \\otimes ', '⊙': ' \\odot ', '⊥': ' \\perp ', '∥': ' \\parallel ', '‖': '\\|', '∘': ' \\circ ',
  '⟨': '\\langle ', '⟩': '\\rangle ',
  'ℓ': '\\ell ', 'ℎ': 'h', 'ℏ': '\\hbar ', '−': '-',
  'ℝ': '\\mathbb{R}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}', 'ℚ': '\\mathbb{Q}', 'ℂ': '\\mathbb{C}', '𝔼': '\\mathbb{E}', 'ℙ': '\\mathbb{P}',
  'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'δ': '\\delta ', 'ε': '\\varepsilon ', 'ϵ': '\\epsilon ',
  'ζ': '\\zeta ', 'η': '\\eta ', 'θ': '\\theta ', 'ϑ': '\\vartheta ', 'ι': '\\iota ', 'κ': '\\kappa ',
  'λ': '\\lambda ', 'μ': '\\mu ', 'ν': '\\nu ', 'ξ': '\\xi ', 'π': '\\pi ', 'ρ': '\\rho ', 'σ': '\\sigma ',
  'τ': '\\tau ', 'υ': '\\upsilon ', 'φ': '\\phi ', 'ϕ': '\\varphi ', 'χ': '\\chi ', 'ψ': '\\psi ', 'ω': '\\omega ',
  'Γ': '\\Gamma ', 'Δ': '\\Delta ', 'Θ': '\\Theta ', 'Λ': '\\Lambda ', 'Ξ': '\\Xi ', 'Π': '\\Pi ',
  'Σ': '\\Sigma ', 'Υ': '\\Upsilon ', 'Φ': '\\Phi ', 'Ψ': '\\Psi ', 'Ω': '\\Omega ',
  '⁰': '^0', '¹': '^1', '²': '^2', '³': '^3', '⁴': '^4', '⁵': '^5', '⁶': '^6', '⁷': '^7', '⁸': '^8', '⁹': '^9',
  '⁺': '^+', '⁻': '^-', '⁼': '^=', '⁽': '^(', '⁾': '^)',
  '₀': '_0', '₁': '_1', '₂': '_2', '₃': '_3', '₄': '_4', '₅': '_5', '₆': '_6', '₇': '_7', '₈': '_8', '₉': '_9',
  '₊': '_+', '₋': '_-', '₌': '_=', '₍': '_(', '₎': '_)'
};

const SUP_SUB_RE = /^([0-9A-Za-zα-ωΑ-Ω+\-=(),.*′'⊤T†∞∈∉⊂⊆∪∩]+)$/;
const MATH_ALLOWED_WORD_RE = /^(?:softmax|argmax|argmin|where|with|such|that|for|and|all|else|otherwise|subject|minimize|maximize|loss|norm|diag|sign|relu|gelu|silu|tanh|exp|log|sin|cos|tan|sec|csc|cot|lim|sup|inf|min|max|std|var|cov|true|false|prob|grad|rank|trace|span|null|proj|clip|mean|mode|layer|head|attn|attention|query|key|val|value|concat|pool|conv|mlp|ffn|layernorm|batchnorm|dropout|sigmoid|entropy|kl|ce|mse|mae|rmse|iou|auc|sim|cos|dist|init|step|iter|epoch|batch|input|output|feat|mask|pos|neg|real|fake|pred|target|prior|post|const|subject|s\.t\.)$/i;
const HYPHENATED_PROSE_ONLY_RE = /^(?:[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+|[A-Za-z]+\/[A-Za-z]+)[.,;:]?$/;
const PROSE_STARTER_RE = /^(?:where|here|note\s+that|in\s+which|with\s+(?:the|a|an|our)|for\s+(?:each|every|all|any)\s+[a-z]{3,}|this\s+|that\s+|the\s+[a-z]{3,}|we\s+|our\s+|thus|therefore|hence|however|moreover|specifically|finally|next|then|and\s+[a-z]{2,}|or\s+[a-z]{2,}|but\s+[a-z]{2,}|on\s+[A-Za-z0-9]|in\s+[a-z]{2,}|of\s+[a-z]{2,}|by\s+[a-z]{2,}|to\s+[a-z]{2,}|from\s+[a-z]{2,}|used\s+|using\s+|resulting\s+|demonstrating\s+|improving\s+|reducing\s+|showing\s+|allowing\s+)/i;
const NARRATIVE_PROSE_WORD_RE = /\b(?:the|and|for|that|with|this|from|are|was|were|have|has|had|not|but|our|can|will|may|into|onto|upon|over|under|also|than|then|when|where|which|while|each|both|such|more|most|less|only|very|just|well|even|still|much|many|some|any|its|their|they|them|these|those|been|being|used|using|based|shows?|shown|results?|resulting|improves?|improvement|reduces?|reducing|speedup|throughput|latency|memory|model|models|paper|method|methods|approach|system|systems|pipeline|parallelism|batching|strategies|demonstrating|similarly|however|therefore|thus|hence|since|because|although|between|through|across|within|without|about|after|before|during|above|below|decode|prefill|prefills|bubbles|uniform|compute|efficient|significantly)\b/gi;

export function isMathFontName(fontName) {
  return MATH_FONT_RE.test(String(fontName || ''));
}

export function sanitizePdfText(str) {
  return String(str ?? '')
    .replace(/[\uFB00-\uFB06]/g, ch => LIGATURES[ch] || ch)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '')
    .replace(/\u00AD/g, '');
}

export function brokenText(s) {
  return broken.test(s);
}

// Convert Mathematical Alphanumeric Symbols (U+1D400..U+1D7FF) to plain ASCII / Greek / LaTeX.
function normalizeMathUnicodeChar(ch) {
  const cp = ch.codePointAt(0);
  if (cp == null) return ch;
  if (SYMBOL_TO_LATEX[ch]) return SYMBOL_TO_LATEX[ch];
  if (cp >= 0x1D400 && cp <= 0x1D7FF) {
    const nfkc = ch.normalize('NFKC');
    if (SYMBOL_TO_LATEX[nfkc]) return SYMBOL_TO_LATEX[nfkc];
    if ((cp >= 0x1D400 && cp <= 0x1D433) || (cp >= 0x1D468 && cp <= 0x1D49B) || (cp >= 0x1D5D4 && cp <= 0x1D607)) {
      return `\\mathbf{${nfkc}}`;
    }
    if (cp >= 0x1D538 && cp <= 0x1D56B) {
      return `\\mathbb{${nfkc}}`;
    }
    if ((cp >= 0x1D49C && cp <= 0x1D4CF) || (cp >= 0x1D4D0 && cp <= 0x1D503)) {
      return `\\mathcal{${nfkc}}`;
    }
    return nfkc;
  }
  return ch;
}

export function unicodeMathToLatex(raw) {
  let out = '';
  for (const ch of String(raw ?? '')) {
    out += normalizeMathUnicodeChar(ch);
  }
  out = out
    .replace(/(\^[0-9A-Za-z+\-=()])+/g, m => `^{${m.replace(/\^/g, '')}}`)
    .replace(/(_[0-9A-Za-z+\-=()])+/g, m => `_{${m.replace(/_/g, '')}}`)
    .replace(/\\sqrt\s+([A-Za-z0-9]+(?:_\{[^}]+\}|\^\{[^}]+\})?)/g, '\\sqrt{$1}')
    .replace(/\b(softmax|argmax|argmin|arg\s*max|arg\s*min|log|exp|sin|cos|tan|min|max|lim|sup|inf|det|tr|diag|sign|ReLU|GELU|SiLU|tanh|sigmoid|concat|LayerNorm|MLP|FFN|Attention)\b/g,
      (_, fn) => ['log', 'exp', 'sin', 'cos', 'tan', 'tanh', 'min', 'max', 'lim', 'sup', 'inf', 'det'].includes(fn)
        ? `\\${fn} `
        : `\\operatorname{${fn.replace(/\s+/g, '\\,')}} `)
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out;
}

export function isValidLatex(latex) {
  const expr = String(latex ?? '').trim();
  if (!expr) return false;
  let depth = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '\\') { i++; continue; }
    if (expr[i] === '{') depth++;
    else if (expr[i] === '}') { depth--; if (depth < 0) return false; }
  }
  if (depth !== 0) return false;
  const katex = globalThis.katex;
  if (katex && typeof katex.renderToString === 'function') {
    try {
      katex.renderToString(expr, { displayMode: true, throwOnError: true, strict: 'ignore', trust: false });
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

// Distinguish true standalone display equations from regular prose, inline multipliers (4.25×), hyphenated tokens, citations, and headings.
export function isDisplayEquationLine(line, medianH = 10, context = null) {
  const s = String(line?.text ?? line ?? '').trim();
  if (!s || s.length > 280) return false;
  // Exclude captions, references, URLs, emails, DOIs, ISO dates, headings, standalone numbers/bullets
  if (parseCaptionLabel(s)) return false;
  if (/^(?:\[\d+\]\s+[A-Z]|\d+(?:\.\d+)*[.、]?\s+[A-Z][a-z]{2,}|https?:\/\/|www\.|doi:\s*10\.|10\.\d{4,}\/|arXiv:)/i.test(s)) return false;
  if (/[\w.-]+@[\w.-]+\.[A-Za-z]{2,}/.test(s)) return false;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(s)) return false;
  if (/^(?:\d+(?:\.\d+)*|\([a-z0-9]{1,3}\)|[•●▪\-]\s+.*)$/i.test(s)) return false;
  // Exclude bare hyphenated words/model names like "GPT-4", "ResNet-50", "k-NN", "self-attention", "F1-score", "and/or"
  if (HYPHENATED_PROSE_ONLY_RE.test(s)) return false;

  // Strip inline numeric multipliers ("4.25×", "1.91 ×") and inline ± tolerances ("92.1 ± 0.4") so prose metrics don't look like math operators
  const strippedInlineMetrics = s
    .replace(/\b\d+(?:\.\d+)?\s*×/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*±\s*\d+(?:\.\d+)?%?/g, ' ');

  const proseWords = (s.match(/\b[A-Za-z]{4,}\b/g) || []).filter(w => !MATH_ALLOWED_WORD_RE.test(w));
  const narrativeWords = (s.match(NARRATIVE_PROSE_WORD_RE) || []);
  const lowercaseProseWords = (s.match(/\b[a-z]{2,}\b/g) || []).filter(w => !/^(?:sin|cos|tan|sec|csc|cot|log|ln|exp|min|max|lim|sup|inf|det|arg|mod|diag|sign|tr|softmax|argmax|argmin|relu|gelu|tanh|if|else|where|for|all|and|or|in|st|kv|qk|dk|dx|dt|dy)$/.test(w));
  const hanCount = (s.match(/\p{Script=Han}/gu) || []).length;
  const hasMidSentenceProse = /\.\s+[A-Z][a-z]{1,}\s+[a-z]{2,}/.test(s);

  // Running prose sentences / fragments should NEVER be ripped out as display equations
  if (proseWords.length >= 4 || narrativeWords.length >= 3 || lowercaseProseWords.length >= 4 || hanCount >= 10 || hasMidSentenceProse) return false;
  if ((proseWords.length >= 2 || narrativeWords.length >= 2 || lowercaseProseWords.length >= 2) && /[.!?。！？,]$/.test(s) && !/\(\d+(?:\.\d+)?[a-z]?\)\s*$/.test(s)) return false;
  if (PROSE_STARTER_RE.test(s) && (proseWords.length >= 1 || narrativeWords.length >= 2 || lowercaseProseWords.length >= 2)) return false;
  // Starting with a lowercase multi-letter English word + preposition (e.g. "improvement of 1.27× at ...") is prose
  if (/^[a-z]{4,}\s+(?:of|to|in|on|at|by|for|with|from|as|is|are|was|were|that|which)\b/.test(s)) return false;

  const hasEqNumber = /(?:^|\s)\(\d+(?:\.\d+)?[a-z]?\)\s*$/.test(s) && !/^\(\d+(?:\.\d+)?[a-z]?\)$/.test(s);
  const hasStrongMathOp = /[=≈≡≤≥≠∑∏∫∬∮√∂∇∈∉⊂⊆⊃⊇∪∩∀∃⇒⇔∝⊕⊗⟨⟩‖]/.test(strippedInlineMetrics) || mathGlyph.test(strippedInlineMetrics);
  const hasWeakMathOp = /[×±∓→←↔↦]/.test(strippedInlineMetrics);
  const hasBrokenGlyph = /[\uFFFD\uE000-\uF8FF]/.test(s);
  const mathFontRatio = Number(line?.mathFontRatio || 0);
  const hasGenuineAsciiMath = /(?:[=+*^_]|(?:\s[-−/]\s)|(?:\b[a-zA-Z]\([a-zA-Z0-9,\s_+-]+\)))/.test(strippedInlineMetrics);

  // Flush-left wide prose line in a column with English prose words and no equation number is inline text, not a display equation
  if (context && line?.x != null && line?.end != null && !hasEqNumber && (narrativeWords.length >= 2 || lowercaseProseWords.length >= 2)) {
    const colW = Math.max(1, context.colRight - context.colLeft);
    const flushLeft = (line.x - context.colLeft) <= Math.max(10, medianH);
    const wide = (line.end - line.x) >= colW * 0.62;
    if (flushLeft && wide) return false;
  }

  if (hasStrongMathOp && proseWords.length <= 3 && narrativeWords.length <= 2 && lowercaseProseWords.length <= 3) return true;
  if (hasWeakMathOp && proseWords.length <= 1 && narrativeWords.length === 0 && !/[,.;:!?]$/.test(s)) return true;
  if (hasEqNumber && (hasStrongMathOp || hasGenuineAsciiMath || mathFontRatio >= 0.25) && proseWords.length <= 3) return true;
  if (hasBrokenGlyph && proseWords.length <= 2 && narrativeWords.length <= 1 && s.length < 150) return true;
  if (mathFontRatio >= 0.45 && proseWords.length <= 2 && narrativeWords.length <= 1 && s.length >= 2 && /[A-Za-zα-ωΑ-Ω0-9]/.test(s)) return true;

  // Short symbolic expressions like "f(x) + g(x)", "W_Q K^T / d_k" (must NOT be plain hyphenated words or prose)
  if (proseWords.length === 0 && narrativeWords.length === 0 && hanCount === 0 && hasGenuineAsciiMath && /[A-Za-zα-ωΑ-Ω]/.test(strippedInlineMetrics) && s.length >= 3) {
    if (/^[A-Z][a-z]+\s*\(\d{4}\)$/.test(s)) return false;
    return true;
  }

  // Indented/centered symbolic line inside column bounds
  if (context && line?.x != null && line?.end != null && proseWords.length <= 1 && narrativeWords.length === 0 && hanCount === 0) {
    const colW = Math.max(1, context.colRight - context.colLeft);
    const indented = (line.x - context.colLeft) > Math.max(18, medianH * 1.6);
    const shortLine = (line.end - line.x) < colW * 0.78;
    if (indented && shortLine && (hasGenuineAsciiMath || mathFontRatio >= 0.25) && /[A-Za-zα-ωΑ-Ω]/.test(strippedInlineMetrics)) {
      return true;
    }
  }
  return false;
}

function region(rows, vp) {
  const items = rows.flatMap(r => r.items || []);
  const transform = vp?.transform || (vp ? [1, 0, 0, -1, 0, vp.height] : null);
  if (!vp) return null;
  const toScreen = (x, y) => vp.convertToViewportPoint
    ? vp.convertToViewportPoint(x, y)
    : [transform[0] * x + transform[2] * y + transform[4], transform[1] * x + transform[3] * y + transform[5]];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (items.length) {
    for (const t of items) {
      const x = t.transform[4], y = t.transform[5], h = Math.max(1, t.height || 10), w = Math.max(1, t.width || h * 0.5);
      x0 = Math.min(x0, x - 3);
      y0 = Math.min(y0, y - h * 0.4);
      x1 = Math.max(x1, x + w + 3);
      y1 = Math.max(y1, y + h * 1.2);
    }
  } else if (rows.length) {
    for (const r of rows) {
      const h = Math.max(1, r.h || 10);
      x0 = Math.min(x0, (r.x ?? 0) - 3);
      y0 = Math.min(y0, (r.y ?? 0) - h * 0.4);
      x1 = Math.max(x1, (r.end ?? (r.x ?? 0) + 10) + 3);
      y1 = Math.max(y1, (r.y ?? 0) + h * 1.2);
    }
  } else {
    return null;
  }
  const p1 = toScreen(x0, y0), p2 = toScreen(x1, y1);
  const sx0 = Math.min(p1[0], p2[0]), sy0 = Math.min(p1[1], p2[1]);
  const sx1 = Math.max(p1[0], p2[0]), sy1 = Math.max(p1[1], p2[1]);
  return [
    Math.max(0, sx0 / vp.width),
    Math.max(0, sy0 / vp.height),
    Math.min(1, (sx1 - sx0) / vp.width),
    Math.min(1, (sy1 - sy0) / vp.height)
  ];
}

// Short stacked pieces belonging to a display equation (e.g. summation limits "i=1", "N", equation number "(1)", denominator)
export function isEquationFragment(line) {
  const s = String(line?.text ?? line ?? '').trim();
  if (!s || s.length > 56) return false;
  if (parseCaptionLabel(s) || PROSE_STARTER_RE.test(s)) return false;
  if (/^\(\d+(?:\.\d+)?[a-z]?\)$/.test(s)) return true;
  if (HYPHENATED_PROSE_ONLY_RE.test(s) && !/^[a-zA-Z0-9]+-[a-zA-Z0-9]+$/.test(s)) return false;
  if (line?.mathFontRatio >= 0.4 && s.length <= 42) return true;
  if (/^[A-Za-zα-ωΑ-Ω0-9+\-−*/=<>≤≥≠∈∉⊂⊆∪∩∞,.()[\]{}|‖\s^_′']+$/.test(s)) {
    const longWords = (s.match(/\b[A-Za-z]{5,}\b/g) || []).filter(w => !MATH_ALLOWED_WORD_RE.test(w) && !/^(?:limit|sigma|alpha|gamma|theta|delta|omega|kappa|lambda|epsilon|varphi|mathbb|mathbf|mathcal)$/i.test(w));
    return longWords.length === 0;
  }
  return mathGlyph.test(s) || /[\uFFFD\uE000-\uF8FF]/.test(s);
}

// Flatten PDF rows into positioned tokens for 2D spatial formula reconstruction.
function flattenEquationTokens(rows) {
  const tokens = [];
  for (const row of rows) {
    const items = row.items || [];
    if (items.length) {
      for (const t of items) {
        const str = sanitizePdfText(t.str || '');
        if (!str.trim()) continue;
        const x0 = t.transform[4];
        const y = t.transform[5];
        const h = Math.max(1, t.height || row.h || 10);
        const w = Math.max(1, t.width || str.length * h * 0.45);
        tokens.push({
          x0,
          x1: x0 + w,
          y,
          h,
          str,
          trimmed: str.trim(),
          isMathFont: Boolean(t.isMathFont || isMathFontName(t.fontName)),
          isVirtual: false,
          latex: null
        });
      }
    } else if ((row.text || '').trim()) {
      const str = sanitizePdfText(row.text || '');
      const h = Math.max(1, row.h || 10);
      const x0 = row.x ?? 0;
      const x1 = row.end ?? (x0 + str.length * h * 0.48);
      tokens.push({
        x0,
        x1,
        y: row.y ?? 0,
        h,
        str,
        trimmed: str.trim(),
        isMathFont: Number(row.mathFontRatio || 0) >= 0.4,
        isVirtual: false,
        latex: null
      });
    }
  }
  return tokens;
}

function formatTokenSequence(seq, defaultH = 10) {
  if (!seq.length) return '';
  const ordered = [...seq].sort((a, b) => a.x0 - b.x0);
  // Compute dominant baseline & height from non-tiny tokens
  const heights = ordered.map(t => t.h).sort((a, b) => a - b);
  const baseH = Math.max(defaultH * 0.8, heights[Math.floor(heights.length * 0.6)] || defaultH);
  const mainTokens = ordered.filter(t => t.isVirtual || t.h >= baseH * 0.82);
  const ys = (mainTokens.length ? mainTokens : ordered).map(t => t.y).sort((a, b) => a - b);
  const baseY = ys[Math.floor(ys.length / 2)] ?? ordered[0].y;

  let out = '';
  let prevEnd = null;
  for (const t of ordered) {
    if (t.isVirtual) {
      if (out && prevEnd != null && t.x0 - prevEnd > baseH * 0.14 && !out.endsWith(' ')) out += ' ';
      out += t.latex;
      prevEnd = t.x1;
      continue;
    }
    const shift = t.y - baseY;
    const isSmall = t.h < baseH * 0.86;
    const isSup = isSmall && shift > baseH * 0.14 && SUP_SUB_RE.test(t.trimmed);
    const isSub = isSmall && shift < -baseH * 0.10 && SUP_SUB_RE.test(t.trimmed);
    const gap = prevEnd == null ? 0 : t.x0 - prevEnd;
    if (isSup && out) {
      out += `^{${unicodeMathToLatex(t.trimmed)}}`;
    } else if (isSub && out) {
      out += `_{${unicodeMathToLatex(t.trimmed)}}`;
    } else {
      const piece = unicodeMathToLatex(t.str);
      const needsCmdSpace = /\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(piece);
      if (out && (gap > baseH * 0.16 || needsCmdSpace) && !out.endsWith(' ')) out += ' ';
      out += piece;
    }
    prevEnd = t.x1;
  }
  return out
    .replace(/\^\{([^}]+)\}\^\{([^}]+)\}/g, '^{$1$2}')
    .replace(/_\{([^}]+)\}_\{([^}]+)\}/g, '_{$1$2}')
    .replace(/\\sqrt\{([A-Za-z0-9\\]+)\}_\{([^}]+)\}/g, '\\sqrt{$1_{$2}}')
    .replace(/\\sqrt\s+([A-Za-z0-9\\]+(?:_\{[^}]+\}|\^\{[^}]+\})?)/g, '\\sqrt{$1}')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Convert PDF rows of a standalone display equation into a clean KaTeX-ready LaTeX string,
// performing 2D spatial reconstruction for inline/stacked fractions and big-operator limits.
export function rowsToDisplayLatex(rows, mathRules = []) {
  let tokens = flattenEquationTokens(rows);
  if (!tokens.length) return '';

  const hs = tokens.map(t => t.h).sort((a, b) => a - b);
  const baseH = hs[Math.floor(hs.length * 0.6)] || 10;
  const eqX0 = Math.min(...tokens.map(t => t.x0));
  const eqX1 = Math.max(...tokens.map(t => t.x1));
  const eqY0 = Math.min(...tokens.map(t => t.y - t.h * 0.3));
  const eqY1 = Math.max(...tokens.map(t => t.y + t.h * 1.1));

  // 1) Extract standalone right-margin equation number e.g. "(1)", "(2a)", "(3.1)"
  let eqTag = '';
  const tagIdx = tokens.findIndex(t => /^\(\d+(?:\.\d+)?[a-z]?\)$/.test(t.trimmed) && (tokens.length === 1 || t.x0 >= eqX1 - Math.max(48, (eqX1 - eqX0) * 0.28)));
  if (tagIdx >= 0 && tokens.length > 1) {
    eqTag = tokens[tagIdx].trimmed.slice(1, -1);
    tokens.splice(tagIdx, 1);
  }

  // 2) 2D Spatial Fraction Reconstruction around horizontal PDF fraction bars (smallest/innermost rules first)
  const relevantRules = (mathRules || [])
    .filter(r => {
      const ry = (r[1] + r[3]) / 2;
      const rw = r[2] - r[0];
      return rw >= 5 && r[2] >= eqX0 - 4 && r[0] <= eqX1 + 4 && ry >= eqY0 - 4 && ry <= eqY1 + 4;
    })
    .sort((a, b) => (a[2] - a[0]) - (b[2] - b[0]));

  for (const r of relevantRules) {
    const rx0 = r[0], rx1 = r[2], ry = (r[1] + r[3]) / 2;
    const hCovers = t => {
      const cx = (t.x0 + t.x1) / 2;
      const overlap = Math.min(t.x1, rx1 + 4) - Math.max(t.x0, rx0 - 4);
      const tw = Math.max(1, t.x1 - t.x0);
      return (cx >= rx0 - 4 && cx <= rx1 + 4) || overlap / tw >= 0.55;
    };
    const numTokens = tokens.filter(t => hCovers(t) && t.y >= ry - 1 && (t.y - ry) <= baseH * 2.6);
    const denTokens = tokens.filter(t => hCovers(t) && (t.y + t.h * 0.35) < ry && (ry - t.y) <= baseH * 2.8);
    if (!numTokens.length || !denTokens.length) continue;

    // Exclude any token that is much wider than the fraction rule itself (avoid swallowing whole surrounding line)
    const ruleW = Math.max(10, rx1 - rx0);
    const validNum = numTokens.filter(t => (t.x1 - t.x0) <= ruleW + baseH * 2.2);
    const validDen = denTokens.filter(t => (t.x1 - t.x0) <= ruleW + baseH * 2.2);
    if (!validNum.length || !validDen.length) continue;

    const numLatex = formatTokenSequence(validNum, baseH);
    const denLatex = formatTokenSequence(validDen, baseH);
    if (!numLatex || !denLatex) continue;

    const consumed = new Set([...validNum, ...validDen]);
    tokens = tokens.filter(t => !consumed.has(t));
    tokens.push({
      x0: Math.min(rx0, ...validNum.map(t => t.x0), ...validDen.map(t => t.x0)),
      x1: Math.max(rx1, ...validNum.map(t => t.x1), ...validDen.map(t => t.x1)),
      y: ry - baseH * 0.35,
      h: baseH,
      str: '',
      trimmed: '',
      isVirtual: true,
      latex: `\\frac{${numLatex}}{${denLatex}}`
    });
  }

  // 3) 2D Big-Operator Limit Reconstruction (\sum, \prod, \int, \lim, \max, \min, argmax, argmin)
  const BIG_OP_RE = /^(?:∑|∏|∫|∬|∮|lim|max|min|sup|inf|argmax|argmin|arg\s*max|arg\s*min)$/;
  const bigOps = tokens.filter(t => !t.isVirtual && BIG_OP_RE.test(t.trimmed));
  for (const op of bigOps) {
    if (!tokens.includes(op)) continue;
    const opCx = (op.x0 + op.x1) / 2;
    const opHalfW = Math.max(14, (op.x1 - op.x0) * 0.95);
    const isLimitToken = t => t !== op && !t.isVirtual && !BIG_OP_RE.test(t.trimmed)
      && (t.x1 - t.x0) <= opHalfW * 3.4
      && Math.abs(((t.x0 + t.x1) / 2) - opCx) <= opHalfW + 10;
    const upper = tokens.filter(t => isLimitToken(t) && t.y > op.y + op.h * 0.55 && (t.y - (op.y + op.h * 0.55)) <= baseH * 1.9);
    const lower = tokens.filter(t => isLimitToken(t) && (t.y + t.h * 0.65) < op.y - baseH * 0.12 && (op.y - t.y) <= baseH * 2.2);
    if (!upper.length && !lower.length) continue;

    const opLatex = unicodeMathToLatex(op.trimmed).trim();
    const lowerLatex = lower.length ? formatTokenSequence(lower, baseH * 0.8) : '';
    const upperLatex = upper.length ? formatTokenSequence(upper, baseH * 0.8) : '';
    const consumed = new Set([op, ...upper, ...lower]);
    tokens = tokens.filter(t => !consumed.has(t));
    tokens.push({
      x0: Math.min(op.x0, ...upper.map(t => t.x0), ...lower.map(t => t.x0)),
      x1: Math.max(op.x1, ...upper.map(t => t.x1), ...lower.map(t => t.x1)),
      y: op.y,
      h: Math.max(baseH, op.h),
      str: '',
      trimmed: '',
      isVirtual: true,
      latex: `${opLatex}${lowerLatex ? `_{${lowerLatex}}` : ''}${upperLatex ? `^{${upperLatex}}` : ''} `
    });
  }

  // 4) Group remaining tokens into horizontal baseline bands (keeping subscripts/superscripts attached to their main band)
  const mainSeeds = tokens.filter(t => t.isVirtual || t.h >= baseH * 0.82).sort((a, b) => b.y - a.y);
  const bands = [];
  for (const t of mainSeeds) {
    const hit = bands.find(b => Math.abs(b.y - t.y) <= Math.max(b.h, t.h) * 0.62);
    if (hit) {
      hit.tokens.push(t);
    } else {
      bands.push({ y: t.y, h: Math.max(baseH, t.h), tokens: [t] });
    }
  }
  const smallTokens = tokens.filter(t => !t.isVirtual && t.h < baseH * 0.82);
  for (const t of smallTokens) {
    if (!bands.length) {
      bands.push({ y: t.y, h: baseH, tokens: [t] });
      continue;
    }
    let bestBand = bands[0], bestDist = Math.abs(bands[0].y - t.y);
    for (const b of bands.slice(1)) {
      const d = Math.abs(b.y - t.y);
      if (d < bestDist) { bestDist = d; bestBand = b; }
    }
    if (bestDist <= baseH * 1.15) bestBand.tokens.push(t);
    else bands.push({ y: t.y, h: baseH, tokens: [t] });
  }
  bands.sort((a, b) => b.y - a.y);

  const lines = [];
  for (const band of bands) {
    let lineLatex = formatTokenSequence(band.tokens, baseH);
    if (!lineLatex) continue;
    const onlyTag = lineLatex.match(/^\((\d+(?:\.\d+)?[a-z]?)\)$/);
    if (onlyTag) { eqTag ||= onlyTag[1]; continue; }
    const trailingTag = lineLatex.match(/^([\s\S]+?)\s+\((\d+(?:\.\d+)?[a-z]?)\)$/);
    if (trailingTag) {
      eqTag ||= trailingTag[2];
      lineLatex = trailingTag[1].trim();
    }
    lines.push(lineLatex);
  }

  let combined = '';
  if (lines.length > 1) {
    const aligned = lines.map((l, idx) => {
      if (idx > 0 && /^(?:=|\\le\b|\\ge\b|\\approx\b|\\equiv\b|\\to\b|\+|-)/.test(l)) return `& ${l}`;
      if (idx === 0 && l.includes('=')) return l.replace(/=/, '&=');
      return l;
    });
    combined = `\\begin{aligned} ${aligned.join(' \\\\ ')} \\end{aligned}`;
  } else {
    combined = lines[0] || '';
  }
  if (eqTag && combined) combined += ` \\tag{${eqTag}}`;
  return combined.trim();
}

// Detect all display equation blocks on a page (after visuals/footnotes/chrome/frontmatter have been excluded)
// using both fraction-bar anchors and multi-line upward/downward equation grouping.
export function detectDisplayEquations(orderedLines, mathRules = [], vp = { width: 612, height: 792 }, median = 10, skipLines = null) {
  const groups = [];
  const lineToGroup = new Map();
  if (!orderedLines.length) return { groups, lineToGroup };

  const mid = vp.width * 0.5;
  const colContextFor = l => {
    const cx = (l.x + l.end) / 2;
    const twoColLike = orderedLines.some(o => o.end < mid - 4) && orderedLines.some(o => o.x > mid + 4);
    if (!twoColLike) {
      return { colLeft: Math.min(...orderedLines.map(o => o.x)), colRight: Math.max(...orderedLines.map(o => o.end)) };
    }
    const inLeft = cx < mid;
    const peers = orderedLines.filter(o => ((o.x + o.end) / 2 < mid) === inLeft);
    return {
      colLeft: peers.length ? Math.min(...peers.map(o => o.x)) : (inLeft ? 0 : mid),
      colRight: peers.length ? Math.max(...peers.map(o => o.end)) : (inLeft ? mid : vp.width)
    };
  };

  const isEligible = l => Boolean(l && !skipLines?.has(l) && !l.rotated);
  const isShortMathLike = l => {
    if (!isEligible(l)) return false;
    const s = (l.text || '').trim();
    if (!s || s.length > 96 || parseCaptionLabel(s) || PROSE_STARTER_RE.test(s)) return false;
    const proseWords = (s.match(/\b[A-Za-z]{4,}\b/g) || []).filter(w => !MATH_ALLOWED_WORD_RE.test(w));
    return proseWords.length <= 2;
  };

  const claimed = new Set();
  const seedGroups = [];

  // Pass 1: Fraction-bar anchored equation blocks (catches numerators like "1" or "QK^T" that sit above a bar!)
  for (const r of mathRules || []) {
    const rx0 = r[0], rx1 = r[2], ry = (r[1] + r[3]) / 2;
    if (rx1 - rx0 < 6) continue;
    const hOverlaps = l => Math.min(l.end, rx1 + 6) - Math.max(l.x, rx0 - 6) > 0;
    const numLines = orderedLines.filter(l => !claimed.has(l) && isShortMathLike(l) && hOverlaps(l) && l.y >= ry - 1 && (l.y - ry) <= median * 2.5);
    const denLines = orderedLines.filter(l => !claimed.has(l) && isShortMathLike(l) && hOverlaps(l) && (l.y + l.h * 0.4) < ry && (ry - l.y) <= median * 2.7);
    if (!numLines.length || !denLines.length) continue;

    const col = colContextFor(numLines[0]);
    const sameBand = orderedLines.filter(l => {
      if (claimed.has(l) || !isEligible(l)) return false;
      if (l.end < col.colLeft - 12 || l.x > col.colRight + 12) return false;
      const d = Math.abs((l.y + l.h * 0.3) - ry);
      return d <= median * 1.35 && (isShortMathLike(l) || isDisplayEquationLine(l, median, col) || isEquationFragment(l));
    });
    const rows = [...new Set([...numLines, ...denLines, ...sameBand])];
    rows.forEach(l => claimed.add(l));
    seedGroups.push(rows);
  }

  // Pass 2: Line-level display equation seeds + bidirectional expansion (upward upper limits, downward lower limits/continuations)
  for (let i = 0; i < orderedLines.length; i++) {
    const l = orderedLines[i];
    if (claimed.has(l) || !isEligible(l)) continue;
    const col = colContextFor(l);
    if (!isDisplayEquationLine(l, median, col)) continue;

    const rows = [l];
    claimed.add(l);

    // Expand UPWARDS for stacked upper limits / numerators right above big ops or equation line
    let topIdx = i;
    while (topIdx > 0) {
      const prev = orderedLines[topIdx - 1];
      if (claimed.has(prev) || !isEligible(prev)) break;
      const curTop = rows.reduce((a, b) => (a.y > b.y ? a : b));
      const vGap = prev.y - curTop.y;
      const sameCol = prev.end >= col.colLeft - 12 && prev.x <= col.colRight + 12;
      const sameBaseline = Math.abs(vGap) < Math.max(median, curTop.h) * 0.78;
      const stackedAbove = vGap > 0 && vGap < Math.max(median, curTop.h) * 2.05;
      if (sameCol && (sameBaseline || (stackedAbove && isEquationFragment(prev) && /[∑∏∫lim]|max|min|sup|inf/.test(curTop.text)))) {
        rows.unshift(prev);
        claimed.add(prev);
        topIdx--;
      } else {
        break;
      }
    }

    // Expand DOWNWARDS for stacked denominators, summation limits, aligned rows, and right-margin tags
    while (i + 1 < orderedLines.length) {
      const next = orderedLines[i + 1];
      if (claimed.has(next) || !isEligible(next)) break;
      const curBot = rows.reduce((a, b) => (a.y < b.y ? a : b));
      const sameCol = next.end >= col.colLeft - 12 && next.x <= col.colRight + 12;
      const vGap = curBot.y - next.y;
      const sameBaseline = Math.abs(vGap) < Math.max(median, curBot.h) * 0.82;
      const stackedBelow = vGap > 0 && vGap < Math.max(median, curBot.h) * 2.25;
      if (sameCol && ((sameBaseline && (isDisplayEquationLine(next, median, col) || isEquationFragment(next))) || (stackedBelow && (isDisplayEquationLine(next, median, col) || isEquationFragment(next))))) {
        rows.push(next);
        claimed.add(next);
        i++;
      } else {
        break;
      }
    }

    seedGroups.push(rows);
  }

  // Pass 3: Merge adjacent/overlapping seed groups (e.g. two fractions on the same equation line!)
  const merged = [];
  for (const rows of seedGroups) {
    const ys = rows.map(r => r.y);
    const yMin = Math.min(...ys), yMax = Math.max(...ys);
    const xMin = Math.min(...rows.map(r => r.x)), xMax = Math.max(...rows.map(r => r.end));
    const hit = merged.find(g => {
      const sameCol = Math.min(g.xMax, xMax) - Math.max(g.xMin, xMin) > -80;
      const vClose = !(yMax < g.yMin - median * 1.85 || yMin > g.yMax + median * 1.85);
      return sameCol && vClose;
    });
    if (hit) {
      for (const r of rows) if (!hit.rows.includes(r)) hit.rows.push(r);
      hit.yMin = Math.min(hit.yMin, yMin);
      hit.yMax = Math.max(hit.yMax, yMax);
      hit.xMin = Math.min(hit.xMin, xMin);
      hit.xMax = Math.max(hit.xMax, xMax);
    } else {
      merged.push({ rows: [...rows], yMin, yMax, xMin, xMax });
    }
  }

  for (const g of merged) {
    // Attach any unclaimed upper/lower limits around big operators (∑, ∏, ∫, lim, max, min) inside the group
    const bigOpRows = g.rows.filter(r => /[∑∏∫∬∮]|(?:\b(?:lim|max|min|sup|inf|argmax|argmin)\b)/.test(r.text || ''));
    for (const opRow of bigOpRows) {
      for (const l of orderedLines) {
        if (claimed.has(l) || !isEligible(l) || !isEquationFragment(l)) continue;
        const hNear = Math.min(l.end, opRow.end + 20) - Math.max(l.x, opRow.x - 20) > 0;
        const vAbove = l.y > opRow.y && (l.y - opRow.y) <= Math.max(median, opRow.h) * 2.3;
        const vBelow = l.y < opRow.y && (opRow.y - l.y) <= Math.max(median, opRow.h) * 2.3;
        if (hNear && (vAbove || vBelow)) {
          g.rows.push(l);
          claimed.add(l);
          g.yMin = Math.min(g.yMin, l.y);
          g.yMax = Math.max(g.yMax, l.y);
        }
      }
    }
    // Also attach any unclaimed right-margin equation number "(1)" on the exact same vertical band
    for (const l of orderedLines) {
      if (claimed.has(l) || !isEligible(l)) continue;
      if (!/^\(\d+(?:\.\d+)?[a-z]?\)$/.test(l.text.trim())) continue;
      if (l.y >= g.yMin - median * 1.1 && l.y <= g.yMax + median * 1.1) {
        g.rows.push(l);
        claimed.add(l);
      }
    }
    const raw = g.rows
      .slice()
      .sort((a, b) => (Math.abs(b.y - a.y) <= median * 0.5 ? a.x - b.x : b.y - a.y))
      .map(r => r.text.trim())
      .filter(Boolean)
      .join('\n');
    const latex = rowsToDisplayLatex(g.rows, mathRules);
    const box = region(g.rows, vp);
    const hasBroken = brokenText(raw);
    const eqObj = {
      rows: g.rows,
      box,
      raw,
      latex,
      hasBroken,
      needsRefine: hasBroken || g.rows.length > 1 || /[\\/]/.test(raw) || !isValidLatex(latex),
      refined: false
    };
    groups.push(eqObj);
    for (const r of g.rows) lineToGroup.set(r, eqObj);
  }

  return { groups, lineToGroup };
}

// Reconstruct inline math tokens inside normal prose rows into standard $...$ LaTeX spans.
export function reconstructInlineMath(rows) {
  return rows.map(row => {
    const items = row.items || [];
    if (!items.length) return wrapInlineMathInString(row.text || '');
    const rowH = row.baseH || row.h || 10;
    const rowY = row.baseY ?? row.y;
    let out = '';
    let prevEnd = null;
    for (let idx = 0; idx < items.length; idx++) {
      const t = items[idx];
      const raw = sanitizePdfText(t.str || '');
      if (!raw) continue;
      const x = t.transform[4], y = t.transform[5], h = t.height || rowH;
      const gap = prevEnd == null ? 0 : x - prevEnd;
      const shift = y - rowY;
      const trimmed = raw.trim();
      const isSmall = h < rowH * 0.85;
      const isSup = isSmall && shift > rowH * 0.12 && SUP_SUB_RE.test(trimmed) && trimmed.length <= 8;
      const isSub = isSmall && shift < -rowH * 0.09 && SUP_SUB_RE.test(trimmed) && trimmed.length <= 8;

      if ((isSup || isSub) && out.trim()) {
        // Skip footnote reference numbers attached to end of words/punctuation (e.g. "method.1" or "results3")
        const isFootnoteNum = isSup && /^\d{1,2}$/.test(trimmed) && /(?:[.!?。！？,;:”"’)\]]|[a-z]{3,})$/.test(out.trimEnd());
        if (isFootnoteNum) {
          out += raw;
          prevEnd = x + (t.width || 0);
          continue;
        }
        const op = isSup ? '^' : '_';
        const scriptLatex = unicodeMathToLatex(trimmed);
        if (out.endsWith('$')) {
          out = out.slice(0, -1) + `${op}{${scriptLatex}}$`;
        } else {
          const baseMatch = out.match(/([\u{1D400}-\u{1D7FF}α-ωΑ-ΩA-Za-z0-9)\]]+)$/u);
          if (baseMatch && baseMatch[1].length <= 6) {
            const base = unicodeMathToLatex(baseMatch[1]);
            out = out.slice(0, -baseMatch[1].length) + `$${base}${op}{${scriptLatex}}$`;
          } else {
            out += `$${op}{${scriptLatex}}$`;
          }
        }
        prevEnd = x + (t.width || 0);
        continue;
      }

      if (out && gap > rowH * 0.14 && !out.endsWith(' ') && !raw.startsWith(' ')) {
        out += ' ';
      }
      if (mathGlyph.test(raw) || /[α-ωΑ-Ω]/.test(raw)) {
        // Keep inline speedup/multiplier "4.25×" as plain text so surrounding prose translates cleanly
        const isMultiplierSign = trimmed === '×' && /\d$/.test(out.trimEnd());
        const hasProseChunk = (trimmed.match(/\b[A-Za-z]{4,}\b/g) || []).some(w => !MATH_ALLOWED_WORD_RE.test(w));
        if (isMultiplierSign) {
          out += '×';
        } else if (hasProseChunk || trimmed.length > 28) {
          // Only wrap isolated Greek/math symbols inside a multi-word PDF text item, never the whole prose chunk
          out += raw.replace(/([\u{1D400}-\u{1D7FF}α-ωΑ-Ω∑∏√∫∂∇≤≥≠≈≡∈∉⊂⊆∪∩∀∃→←↔⇒⇔∞∝⊕⊗ℝℕℤℚℂ𝔼ℙ]+)/gu, m => {
            const sym = unicodeMathToLatex(m);
            return sym ? `$${sym}$` : m;
          });
        } else {
          const latex = unicodeMathToLatex(trimmed);
          if (latex) {
            if (out.endsWith('$ ')) out = out.slice(0, -2) + ' ' + latex + '$';
            else if (out.endsWith('$')) out = out.slice(0, -1) + latex + '$';
            else out += `$${latex}$`;
          } else {
            out += raw;
          }
        }
      } else {
        out += raw;
      }
      prevEnd = x + (t.width || 0);
    }
    return wrapInlineMathInString(out.trim());
  }).reduce((acc, part) => joinPdfLine(acc, part), '');
}

// Merge adjacent "$a$ = $b$" fragments and wrap clear ASCII inline math patterns in prose into $...$
export function wrapInlineMathInString(text) {
  let s = String(text ?? '');
  if (!s) return s;
  for (let pass = 0; pass < 4; pass++) {
    const next = s.replace(/\$([^$\n]+?)\$\s*([=+\-*/<>≤≥≠≈∈,:;()\[\]|]+)\s*\$([^$\n]+?)\$/g, (_, a, op, b) => {
      const cleanOp = unicodeMathToLatex(op);
      return `$${a} ${cleanOp} ${b}$`;
    });
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\$([^$\n]+?)\$\$([^$\n]+?)\$/g, (_, a, b) => `$${a} ${b}$`);
  s = s.replace(/\$([^$\n]+?)\$\s*(=|≤|≥|<|>|≈|≠)\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|[A-Za-z](?:_[A-Za-z0-9]+)?)/g,
    (_, a, op, rhs) => `$${a} ${unicodeMathToLatex(op)} ${rhs}$`);
  const segments = s.split(/(\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$)/g);
  for (let i = 0; i < segments.length; i += 2) {
    let seg = segments[i];
    if (!seg) continue;
    seg = seg.replace(/\b([OΘΩ]\([A-Za-z0-9\s+\-*/^_.,log]+\))/g, '$$$1$$');
    seg = seg.replace(/(^|[\s(（,;；，])([A-Za-z](?:_[A-Za-z0-9]+|\^[A-Za-z0-9]+)?|lr)\s*(=|<|>|<=|>=)\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|[A-Za-z](?:_[A-Za-z0-9]+)?)(?=$|[\s)）,.;:，。；])/g,
      (_, lead, lhs, op, rhs) => {
        const latexOp = op === '<=' ? '\\le' : op === '>=' ? '\\ge' : op;
        return `${lead}$${lhs} ${latexOp} ${rhs}$`;
      });
    segments[i] = seg;
  }
  return segments.join('');
}

export function applyMathLayout(rowsByParagraph, vp, mathRules = []) {
  let group = [];
  function flush() {
    if (!group.length) return;
    const first = group[0];
    const allRows = group.flatMap(g => g.rows);
    const box = region(allRows, vp);
    if (box) (first.section.facsimiles ||= {})[first.index] = box;
    const raw = allRows.map(l => l.text.trim()).filter(Boolean).join('\n');
    const latex = rowsToDisplayLatex(allRows, mathRules);
    (first.section.equations ||= {})[first.index] = {
      raw,
      latex,
      hasBroken: brokenText(raw),
      needsRefine: brokenText(raw) || allRows.length > 1 || /[\\/]/.test(raw) || !isValidLatex(latex),
      refined: false
    };
    for (const entry of group.slice(1)) (entry.section.hiddenRows ||= []).push(entry.index);
    group = [];
  }
  for (const entry of rowsByParagraph.values()) {
    const {section, index, rows} = entry;
    const raw = rows.map(l => l.text.trim()).reduce((acc, part) => joinPdfLine(acc, part), '');
    if (section.hiddenRows?.includes(index) || section.frontmatterRows?.includes(index)) { flush(); continue; }
    if (section.equations?.[index]) { flush(); continue; }
    const standalone = Boolean(section.facsimiles?.[index] || (rows.length <= 2 && isDisplayEquationLine({ text: raw })));
    const prev = group.at(-1);
    const near = prev && prev.section === section && Math.abs(prev.rows.at(-1).y - rows[0].y) < Math.max(24, rows[0].h * 2.1);
    if (!near) flush();
    if (standalone || (near && isEquationFragment({ text: raw }))) {
      group.push(entry);
      continue;
    }
    flush();
    const formatted = reconstructInlineMath(rows);
    if (formatted && formatted !== raw) (section.mathRows ||= {})[index] = formatted;
  }
  flush();
}

const MATH_TOKEN_RE = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$)/g;

export function hasLatexMath(text) {
  if (typeof text !== 'string' || !text) return false;
  MATH_TOKEN_RE.lastIndex = 0;
  return MATH_TOKEN_RE.test(text);
}

// Separate ALL formulas (LaTeX $...$ / $$...$$ + Unicode math symbols/matrices) out before translation
// so the language model translates pure prose and never corrupts formulas.
export function protectedLine(text) {
  const terms = [];
  const maskToken = raw => {
    terms.push(raw);
    return `[[M${terms.length}]]`;
  };
  let masked = String(text ?? '').replace(MATH_TOKEN_RE, match => {
    if (match.startsWith('$') && !match.startsWith('$$')) {
      const inner = match.slice(1, -1).trim();
      if (/^\d+(?:[.,]\d+)?$/.test(inner)) return match;
    }
    return maskToken(match);
  });
  const legacyMath = /\[[^\]\n]{1,68}\]|[\u{1D400}-\u{1D7FF}ℎ₀-₉⁰¹²³⁴-⁹][\u{1D400}-\u{1D7FF}ℎ₀-₉₊₋⁰¹²³⁴-⁹]*/gu;
  masked = masked.replace(legacyMath, s => {
    if (/^\[\[M\d+\]\]$/.test(s)) return s;
    if (!mathGlyph.test(s) && !/[₀-₉⁰¹²³⁴-⁹]/u.test(s)) return s;
    return maskToken(s);
  });
  return { masked, terms };
}

export function restoreTerms(output, terms) {
  const seen = new Set();
  const restored = String(output ?? '').replace(/\[\[M(\d+)\]\]/g, (tag, n) => {
    const i = Number(n) - 1;
    if (!terms[i] || seen.has(i)) throw Error('数学符号对照不完整，请重试。');
    seen.add(i);
    return terms[i];
  });
  if (seen.size !== terms.length || brokenText(restored)) throw Error('数学符号对照不完整，请重试。');
  return restored;
}

export function renderDisplayLatex(latex, esc) {
  const expr = String(latex ?? '').trim();
  if (!expr) return '';
  const katex = globalThis.katex;
  if (katex && typeof katex.renderToString === 'function') {
    try {
      return katex.renderToString(expr, { displayMode: true, throwOnError: false, strict: 'ignore', trust: false });
    } catch { /* Fall back to code display. */ }
  }
  return `<span class="ps-math-fallback ps-math-block">${esc(expr)}</span>`;
}

function renderSingleLatex(rawToken, esc) {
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

export function renderLatexHtml(text, esc, transformPlain = null) {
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
