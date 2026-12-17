// Formula extraction, translation separation, and KaTeX LaTeX rendering.
import {joinPdfLine} from './paper-layout.js';

const broken = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uFFFD\uE000-\uF8FF]|(?:Ã.|â€|ï¿½)/u;
const mathGlyph = /[\u{1D400}-\u{1D7FF}ℎ∑∏√∫∂∇≤≥≠≈≡∈∉⊂⊆∪∩∀∃→←↔⇒⇔×±∞∝⊕⊗ℝℕℤℚℂ𝔼ℙ]/u;
const LIGATURES = {'\uFB00': 'ff', '\uFB01': 'fi', '\uFB02': 'fl', '\uFB03': 'ffi', '\uFB04': 'ffl', '\uFB05': 'ft', '\uFB06': 'st'};

const SYMBOL_TO_LATEX = {
  '∑': '\\sum ', '∏': '\\prod ', '∫': '\\int ', '∬': '\\iint ', '∮': '\\oint ',
  '√': '\\sqrt ', '∂': '\\partial ', '∇': '\\nabla ', '∞': '\\infty ',
  '≤': ' \\le ', '≥': ' \\ge ', '≠': ' \\neq ', '≈': ' \\approx ', '≡': ' \\equiv ',
  '∼': ' \\sim ', '≃': ' \\simeq ', '≅': ' \\cong ', '∝': ' \\propto ',
  '±': ' \\pm ', '∓': ' \\mp ', '×': ' \\times ', '÷': ' \\div ', '·': ' \\cdot ', '⋅': ' \\cdot ',
  '∈': ' \\in ', '∉': ' \\notin ', '⊂': ' \\subset ', '⊆': ' \\subseteq ', '⊃': ' \\supset ', '⊇': ' \\supseteq ',
  '∪': ' \\cup ', '∩': ' \\cap ', '∅': '\\emptyset ', '∀': '\\forall ', '∃': '\\exists ',
  '→': ' \\to ', '←': ' \\leftarrow ', '↔': ' \\leftrightarrow ', '⇒': ' \\Rightarrow ', '⇔': ' \\Leftrightarrow ', '↦': ' \\mapsto ',
  '⊕': ' \\oplus ', '⊗': ' \\otimes ', '⊙': ' \\odot ', '⊥': ' \\perp ', '∥': ' \\parallel ', '∘': ' \\circ ',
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

const SUP_SUB_RE = /^([0-9A-Za-zα-ωΑ-Ω+\-=(),.*′'⊤T†]+)$/;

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
    // Bold math letters -> \mathbf{...}
    if ((cp >= 0x1D400 && cp <= 0x1D433) || (cp >= 0x1D468 && cp <= 0x1D49B) || (cp >= 0x1D5D4 && cp <= 0x1D607)) {
      return `\\mathbf{${nfkc}}`;
    }
    // Blackboard bold -> \mathbb{...}
    if (cp >= 0x1D538 && cp <= 0x1D56B) {
      return `\\mathbb{${nfkc}}`;
    }
    // Script / Calligraphic -> \mathcal{...}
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
  // Collapse adjacent superscripts/subscripts like ^1^2 -> ^{12}, _1_2 -> _{12}
  out = out
    .replace(/(\^[0-9A-Za-z+\-=()])+/g, m => `^{${m.replace(/\^/g, '')}}`)
    .replace(/(_[0-9A-Za-z+\-=()])+/g, m => `_{${m.replace(/_/g, '')}}`)
    .replace(/\\sqrt\s+([A-Za-z0-9]+(?:_\{[^}]+\}|\^\{[^}]+\})?)/g, '\\sqrt{$1}')
    .replace(/\b(softmax|argmax|argmin|arg\s*max|arg\s*min|log|exp|sin|cos|tan|min|max|lim|sup|inf|det|tr|diag|sign|ReLU|GELU)\b/g,
      (_, fn) => ['log', 'exp', 'sin', 'cos', 'tan', 'min', 'max', 'lim', 'sup', 'inf', 'det'].includes(fn)
        ? `\\${fn} `
        : `\\operatorname{${fn.replace(/\s+/g, '\\,')}} `)
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out;
}

// Distinguish true standalone display equations from regular prose that happens to contain inline math (like "lr = 0.001").
export function isDisplayEquationLine(line, medianH = 10) {
  const s = String(line?.text ?? line ?? '').trim();
  if (!s || s.length > 260) return false;
  // Exclude figure/table captions, references, and section headings
  if (/^(?:Fig(?:ure)?\.?\s*\d|Table\s+\d|Algorithm\s+\d|\[\d+\]\s+[A-Z]|\d+(?:\.\d+)*\s+[A-Z][a-z]{2,})/i.test(s)) return false;

  const proseWords = (s.match(/\b[A-Za-z]{4,}\b/g) || []).filter(w =>
    !/^(?:softmax|argmax|argmin|where|with|such|that|for|and|all|else|otherwise|subject|minimize|maximize|loss|norm|diag|sign|relu|gelu|tanh|exp|log|sin|cos|tan|lim|sup|inf|min|max|std|var|cov|true|false)$/i.test(w)
  );
  const hanCount = (s.match(/\p{Script=Han}/gu) || []).length;

  // Running prose sentences should NOT be ripped out as display equations
  if (proseWords.length >= 5 || hanCount >= 10) return false;
  if (proseWords.length >= 3 && /[.!?。！？]$/.test(s) && !/\(\d+[a-z]?\)\s*$/.test(s)) return false;

  const hasEqNumber = /\(\d+(?:\.\d+)?[a-z]?\)\s*$/.test(s);
  const hasMathOp = /[=≈≡≤≥≠∑∏∫√∂∇∈∉⊂⊆∪∩∀∃→←↔⇒⇔×±∞∝⊕⊗]/.test(s) || mathGlyph.test(s);
  const hasBrokenGlyph = /[\uFFFD\uE000-\uF8FF]/.test(s);

  if (hasMathOp && proseWords.length <= 3) return true;
  if (hasEqNumber && (hasMathOp || /[+\-/*^_{}()[\]]/.test(s) || s.length < 90)) return true;
  if (hasBrokenGlyph && proseWords.length <= 2 && s.length < 140) return true;
  // Short centered-looking symbolic expressions like "f(x) + g(x)" or "W_Q K^T / d_k"
  if (proseWords.length === 0 && hanCount === 0 && /[+\-*/^_=]/.test(s) && /[A-Za-zα-ωΑ-Ω]/.test(s) && s.length >= 3) {
    return true;
  }
  return false;
}

function region(rows, vp) {
  const items = rows.flatMap(r => r.items || []);
  if (!items.length || !vp) return null;
  const points = items.flatMap(t => {
    const x = t.transform[4], y = t.transform[5], h = t.height || 10;
    return [vp.convertToViewportPoint(x - 2, y - h * 0.35), vp.convertToViewportPoint(x + t.width + 2, y + h * 1.15)];
  });
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return [Math.min(...xs) / vp.width, Math.min(...ys) / vp.height, (Math.max(...xs) - Math.min(...xs)) / vp.width, (Math.max(...ys) - Math.min(...ys)) / vp.height];
}

// Short stacked pieces belonging to a display equation (e.g. summation limits "i=1", "N", equation number "(1)", denominator)
export function isEquationFragment(line) {
  const s = String(line?.text ?? line ?? '').trim();
  if (!s || s.length > 48) return false;
  if (/^\(\d+(?:\.\d+)?[a-z]?\)$/.test(s)) return true;
  if (/^[A-Za-zα-ωΑ-Ω0-9+\-*/=<>≤≥≠∈∞,.()[\]\s^_]+$/.test(s)) {
    const longWords = (s.match(/\b[A-Za-z]{5,}\b/g) || []).filter(w => !/^(?:softmax|argmax|argmin|where|limit|sigma|alpha|gamma|theta|delta|omega)$/i.test(w));
    return longWords.length === 0;
  }
  return mathGlyph.test(s) || /[\uFFFD\uE000-\uF8FF]/.test(s);
}

// Convert PDF rows of a standalone display equation into a clean KaTeX-ready LaTeX string,
// detecting horizontal PDF fraction bars between vertically stacked rows.
export function rowsToDisplayLatex(rows, mathRules = []) {
  const rowToLatex = row => {
    let text = '';
    const items = row.items || [];
    if (items.length) {
      let prevEnd = null;
      for (const t of items) {
        const s = String(t.str || '');
        if (!s.trim()) continue;
        const x = t.transform[4], y = t.transform[5], h = t.height || row.h || 10;
        const shift = y - row.y;
        const isSmall = h < row.h * 0.85;
        const isSup = isSmall && shift > row.h * 0.12 && SUP_SUB_RE.test(s.trim());
        const isSub = isSmall && shift < -row.h * 0.10 && SUP_SUB_RE.test(s.trim());
        const gap = prevEnd == null ? 0 : x - prevEnd;
        const trimmed = s.trim();
        if (isSup) {
          text += `^{${unicodeMathToLatex(trimmed)}}`;
        } else if (isSub) {
          text += `_{${unicodeMathToLatex(trimmed)}}`;
        } else {
          if (text && gap > (row.h || 10) * 0.16) text += ' ';
          text += unicodeMathToLatex(s);
        }
        prevEnd = x + (t.width || 0);
      }
    } else {
      text = unicodeMathToLatex(row.text || '');
    }
    return text.trim();
  };

  // Group rows that sit on nearly the same baseline (sorted left-to-right), then order baselines top-to-bottom.
  const bands = [];
  for (const row of rows) {
    const hit = bands.find(b => Math.abs(b.y - row.y) <= Math.max(b.h, row.h || 10) * 0.55);
    if (hit) {
      hit.rows.push(row);
      hit.x0 = Math.min(hit.x0, row.x ?? 0);
      hit.x1 = Math.max(hit.x1, row.end ?? 0);
    } else {
      bands.push({ y: row.y ?? 0, h: row.h || 10, x0: row.x ?? 0, x1: row.end ?? 0, rows: [row] });
    }
  }
  bands.sort((a, b) => b.y - a.y);

  const lines = [];
  let eqTag = '';
  for (const band of bands) {
    band.rows.sort((a, b) => (a.x ?? 0) - (b.x ?? 0));
    const joined = band.rows.map(rowToLatex).filter(Boolean).join(' ').trim();
    if (!joined) continue;
    const onlyTag = joined.match(/^\((\d+(?:\.\d+)?[a-z]?)\)$/);
    if (onlyTag) { eqTag = onlyTag[1]; continue; }
    const trailingTag = joined.match(/^([\s\S]+?)\s+\((\d+(?:\.\d+)?[a-z]?)\)$/);
    const clean = trailingTag ? (eqTag = trailingTag[2], trailingTag[1].trim()) : joined;
    lines.push({ text: clean, y: band.y, h: band.h, x0: band.x0, x1: band.x1 });
  }

  // Collapse vertically adjacent numerator/denominator bands separated by a PDF horizontal fraction rule
  const collapsed = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    const next = lines[i + 1];
    if (next && mathRules.length) {
      const ruleBetween = mathRules.find(r => {
        const ry = (r[1] + r[3]) / 2;
        const hOverlap = Math.min(cur.x1, r[2]) - Math.max(cur.x0, r[0]);
        const nextOverlap = Math.min(next.x1, r[2]) - Math.max(next.x0, r[0]);
        return ry < cur.y + cur.h * 0.4 && ry > next.y - next.h * 0.2 && hOverlap > 4 && nextOverlap > 4;
      });
      if (ruleBetween) {
        collapsed.push(`\\frac{${cur.text}}{${next.text}}`);
        i++;
        continue;
      }
    }
    collapsed.push(cur.text);
  }

  let combined = collapsed.length > 1 ? `\\begin{aligned} ${collapsed.join(' \\\\ ')} \\end{aligned}` : (collapsed[0] || '');
  if (eqTag && combined) combined += ` \\tag{${eqTag}}`;
  return combined.trim();
}

// Reconstruct inline math tokens inside normal prose rows into standard $...$ LaTeX spans.
export function reconstructInlineMath(rows) {
  return rows.map(row => {
    const items = row.items || [];
    if (!items.length) return wrapInlineMathInString(row.text || '');
    let out = '';
    let prevEnd = null;
    for (let idx = 0; idx < items.length; idx++) {
      const t = items[idx];
      const raw = String(t.str || '');
      if (!raw) continue;
      const x = t.transform[4], y = t.transform[5], h = t.height || row.h || 10;
      const gap = prevEnd == null ? 0 : x - prevEnd;
      const shift = y - row.y;
      const trimmed = raw.trim();
      const isSmall = h < row.h * 0.85;
      const isSup = isSmall && shift > row.h * 0.12 && SUP_SUB_RE.test(trimmed) && trimmed.length <= 8;
      const isSub = isSmall && shift < -row.h * 0.09 && SUP_SUB_RE.test(trimmed) && trimmed.length <= 8;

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
        // Attach to preceding math token or symbol if already wrapped in $...$, else wrap base + script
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

      if (out && gap > (row.h || 10) * 0.14 && !out.endsWith(' ') && !raw.startsWith(' ')) {
        out += ' ';
      }
      if (mathGlyph.test(raw) || /[α-ωΑ-Ω]/.test(raw)) {
        const latex = unicodeMathToLatex(trimmed);
        if (latex) {
          if (out.endsWith('$ ')) out = out.slice(0, -2) + ' ' + latex + '$';
          else if (out.endsWith('$')) out = out.slice(0, -1) + latex + '$';
          else out += `$${latex}$`;
        } else {
          out += raw;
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
  // Merge adjacent inline math spans separated only by math operators/spaces: "$a$ = $b$" -> "$a = b$"
  for (let pass = 0; pass < 4; pass++) {
    const next = s.replace(/\$([^$\n]+?)\$\s*([=+\-*/<>≤≥≠≈∈,:;()\[\]|]+)\s*\$([^$\n]+?)\$/g, (_, a, op, b) => {
      const cleanOp = unicodeMathToLatex(op);
      return `$${a} ${cleanOp} ${b}$`;
    });
    if (next === s) break;
    s = next;
  }
  // Merge directly touching "$a$$b$" -> "$a b$"
  s = s.replace(/\$([^$\n]+?)\$\$([^$\n]+?)\$/g, (_, a, b) => `$${a} ${b}$`);
  // Merge trailing simple assignment after inline math, e.g. "$\alpha$ = 0.5" -> "$\alpha = 0.5$"
  s = s.replace(/\$([^$\n]+?)\$\s*(=|≤|≥|<|>|≈|≠)\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|[A-Za-z](?:_[A-Za-z0-9]+)?)/g,
    (_, a, op, rhs) => `$${a} ${unicodeMathToLatex(op)} ${rhs}$`);
  // Wrap clear ASCII inline equations in plain segments (outside existing $...$ spans)
  const segments = s.split(/(\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$)/g);
  for (let i = 0; i < segments.length; i += 2) {
    let seg = segments[i];
    if (!seg) continue;
    // Complexity notation O(n log n), O(N^2), Θ(n), Ω(d)
    seg = seg.replace(/\b([OΘΩ]\([A-Za-z0-9\s+\-*/^_.,log]+\))/g, '$$$1$$');
    // Inline variable assignments / inequalities like "p < 0.05", "k = 10", "lr = 1e-4", "d_k = 64"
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
      needsRefine: brokenText(raw) || allRows.length > 1 || /[\\/]/.test(raw),
      refined: false
    };
    for (const entry of group.slice(1)) (entry.section.hiddenRows ||= []).push(entry.index);
    group = [];
  }
  for (const entry of rowsByParagraph.values()) {
    const {section, index, rows} = entry;
    const raw = rows.map(l => l.text.trim()).reduce((acc, part) => joinPdfLine(acc, part), '');
    if (section.hiddenRows?.includes(index)) { flush(); continue; }
    const standalone = Boolean(section.equations?.[index] || section.facsimiles?.[index] || (rows.length <= 2 && isDisplayEquationLine({ text: raw })));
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
  // Pass 1: Extract standard LaTeX delimiters ($$...$$, \[...\], \(...\), $...$)
  let masked = String(text ?? '').replace(MATH_TOKEN_RE, match => {
    if (match.startsWith('$') && !match.startsWith('$$')) {
      const inner = match.slice(1, -1).trim();
      if (/^\d+(?:[.,]\d+)?$/.test(inner)) return match; // Keep currency like $100
    }
    return maskToken(match);
  });
  // Pass 2: Extract any remaining raw Unicode math expressions or shape brackets like [h, 4h]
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
