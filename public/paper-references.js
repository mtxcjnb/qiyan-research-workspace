import { paragraphs } from './paper-content.js';

const REF_HEADING_RE = /^(?:(?:\d+(?:\.\d+)*|[IVX]+)[.、)]?\s*)?(?:references|bibliography|works\s+cited|literature\s+cited|参考文献)\s*$/i;
const POST_REF_RE = /^(?:(?:appendix|supplementary|acknowledg(?:e)?ments?|biography|biographies|author\s+bio|about\s+the\s+authors|附录|致谢)\b|[A-Z]\.\s+\S)/i;
const RELATED_HEADING_RE = /(?:related\s+work|literature\s+review|prior\s+work|previous\s+work|background|相关工作|文献综述|研究背景)/i;

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function extractDoi(raw) {
  const m = raw.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)(10\.\d{4,9}\/[^\s,;>\]"']+)/i)
    || raw.match(/\b(10\.\d{4,9}\/[^\s,;>\]"']+)/i);
  if (!m) return null;
  let doi = m[1].replace(/[.,]+$/, '');
  while (doi.endsWith(')') && (doi.match(/\(/g) || []).length < (doi.match(/\)/g) || []).length) {
    doi = doi.slice(0, -1);
  }
  return doi.replace(/[.,]+$/, '');
}

function extractArxiv(raw) {
  const m = raw.match(/(?:arxiv\.org\/(?:abs|pdf)\/|arXiv[:\s]+)(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[a-z-]+)?\/\d{7})/i);
  if (!m) return null;
  return m[1].replace(/v\d+$/i, '');
}

function extractUrl(raw) {
  const m = raw.match(/https?:\/\/[^\s,;)>\]"']+/i);
  return m ? m[0].replace(/[.)]+$/, '') : null;
}

function extractYear(raw) {
  const matches = [...raw.matchAll(/\b(19[5-9]\d|20[0-3]\d)[a-z]?\b/g)];
  if (!matches.length) return null;
  // Prefer year in parentheses like (2017) or near end/after authors
  const paren = raw.match(/\((19[5-9]\d|20[0-3]\d)[a-z]?\)/);
  if (paren) return Number(paren[1]);
  return Number(matches[0][1]);
}

function extractTitleAndAuthors(raw) {
  const body = raw.replace(/^\s*(?:\[\d{1,3}\]|\(\d{1,3}\)|\d{1,3}[.)])\s+/, '').trim();
  // Style 1: Quoted title (IEEE / ACM): Authors, "Title," Venue...
  const quoted = body.match(/[“"]([^”"]{10,240}?)[,.]?[”"]/);
  if (quoted) {
    const idx = body.indexOf(quoted[0]);
    const authors = cleanText(body.slice(0, idx).replace(/[,.:]+$/, ''));
    const title = cleanText(quoted[1].replace(/[,.]+$/, ''));
    return { title, authors };
  }
  // Style 2: Author (Year). Title. Venue...
  const parenYear = body.match(/^(.{3,160}?)\s*\((?:19|20)\d{2}[a-z]?\)[.,:]?\s+([^.?!]{10,240}?)(?:[.?!]\s|$)/);
  if (parenYear) {
    return { authors: cleanText(parenYear[1]), title: cleanText(parenYear[2]) };
  }
  // Style 3: Authors. Title. Venue, Year.
  const parts = body.split(/\.\s+/).map(s => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    // Skip short initials split like "A. B. Smith" by finding the first segment >= 18 chars that isn't mostly initials
    let titleIdx = 1;
    while (titleIdx < parts.length - 1 && (parts[titleIdx].length < 14 || /^(?:[A-Z]\.\s*)+[A-Z][a-z]+/.test(parts[titleIdx]))) {
      titleIdx++;
    }
    const authors = cleanText(parts.slice(0, titleIdx).join('. '));
    const title = cleanText(parts[titleIdx].replace(/\s*\((?:19|20)\d{2}\).*$/, ''));
    if (title.length >= 10 && title.length <= 240) return { title, authors };
  }
  return { title: cleanText(body.slice(0, 140)), authors: '' };
}

function firstAuthorSurname(authors, raw) {
  const src = authors || raw.replace(/^\s*(?:\[\d{1,3}\]|\d{1,3}[.)])\s+/, '');
  // Handle "Schalk, G." or "G. Schalk" or "Kipf, T. N."
  const comma = src.match(/^([A-Z][A-Za-z'\-]{1,28})\s*,/);
  if (comma) return comma[1].toLowerCase();
  const initials = src.match(/^(?:[A-Z]\.\s*){1,3}([A-Z][A-Za-z'\-]{1,28})\b/);
  if (initials) return initials[1].toLowerCase();
  const firstTwo = src.match(/^([A-Z][a-z'\-]+)\s+([A-Z][A-Za-z'\-]{1,28})\b/);
  if (firstTwo) return firstTwo[2].toLowerCase();
  const fallback = src.match(/^([A-Z][A-Za-z'\-]{2,28})\b/);
  return fallback ? fallback[1].toLowerCase() : '';
}

function splitReferenceEntries(refText) {
  const text = String(refText || '').replace(/\r/g, '').trim();
  if (!text) return [];
  // 1) Bracketed numbered references: [1] ... [2] ...
  const bracketMatches = [...text.matchAll(/(?:^|\n|\s)\[(\d{1,3})\]\s+/g)];
  if (bracketMatches.length >= 2) {
    const entries = [];
    for (let i = 0; i < bracketMatches.length; i++) {
      const m = bracketMatches[i];
      const num = Number(m[1]);
      if (num < 1 || num > 400) continue;
      // Guard against inline year/sub-bracket false positives by checking monotonicity or start-of-line
      if (entries.length && num < entries.at(-1).index && num !== 1) continue;
      const start = m.index + m[0].length;
      const end = i + 1 < bracketMatches.length ? bracketMatches[i + 1].index : text.length;
      const chunk = cleanText(text.slice(start, end));
      if (chunk.length >= 16) entries.push({ index: num, raw: `[${num}] ${chunk}` });
    }
    if (entries.length >= 2) return entries;
  }
  // 2) Dot-numbered references at line/paragraph starts: 1. ... 2. ...
  const paras = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
  const dotEntries = [];
  let current = null;
  for (const p of paras) {
    const m = p.match(/^(\d{1,3})[.)]\s+(.+)$/);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 400 && (!current || Number(m[1]) === current.index + 1 || Number(m[1]) > current.index)) {
      current = { index: Number(m[1]), raw: p };
      dotEntries.push(current);
    } else if (current) {
      current.raw = cleanText(current.raw + ' ' + p);
    }
  }
  if (dotEntries.length >= 2) return dotEntries;
  // 3) Author-year paragraphs (ICLR/NeurIPS/ACL style)
  const blocks = text.split(/\n\s*\n/).map(cleanText).filter(b => b.length >= 25 && /\b(?:19[5-9]\d|20[0-3]\d)\b/.test(b));
  return blocks.map(raw => ({ index: null, raw }));
}

function buildRefEntry(rawItem, order) {
  const raw = cleanText(rawItem.raw);
  const doi = extractDoi(raw);
  const arxivId = extractArxiv(raw);
  const directUrl = extractUrl(raw);
  const url = doi
    ? `https://doi.org/${encodeURI(doi)}`
    : arxivId
      ? `https://arxiv.org/abs/${encodeURI(arxivId)}`
      : directUrl;
  const year = extractYear(raw);
  const { title, authors } = extractTitleAndAuthors(raw);
  const surname = firstAuthorSurname(authors, raw);
  const key = rawItem.index != null
    ? `num:${rawItem.index}`
    : surname && year
      ? `ay:${surname}:${year}`
      : `ref:${order}`;
  const label = rawItem.index != null
    ? `[${rawItem.index}]`
    : surname && year
      ? `${surname[0].toUpperCase() + surname.slice(1)} et al., ${year}`
      : `Ref ${order + 1}`;
  return {
    key,
    index: rawItem.index,
    label,
    raw,
    title,
    authors,
    surname,
    year,
    doi,
    arxivId,
    url,
    inRelatedWork: false,
    mentions: []
  };
}

function expandNumericList(inner) {
  const nums = [];
  for (const part of inner.split(/[,;]/)) {
    const trimmed = part.trim();
    const range = trimmed.match(/^(\d{1,3})\s*[-–—]\s*(\d{1,3})$/);
    if (range) {
      const a = Number(range[1]), b = Number(range[2]);
      if (a >= 1 && b >= a && b - a <= 12) {
        for (let k = a; k <= b; k++) nums.push(k);
      }
    } else if (/^\d{1,3}$/.test(trimmed)) {
      nums.push(Number(trimmed));
    }
  }
  return nums;
}

export function extractPaperReferences(doc) {
  const sections = doc?.sections || [];
  if (!sections.length) return { references: [], byKey: new Map(), byNumber: new Map(), byAuthorYear: new Map() };

  // Collect reference sections
  const refSectionIds = new Set();
  const refChunks = [];
  let inRef = false;
  for (const sec of sections) {
    const title = (sec.title || '').trim();
    if (REF_HEADING_RE.test(title)) {
      inRef = true;
    } else if (inRef && sec.isHeading && POST_REF_RE.test(title)) {
      inRef = false;
    }
    if (inRef) {
      refSectionIds.add(sec.id);
      if (sec.text?.trim()) refChunks.push(sec.text);
    }
  }

  const parsedRaw = splitReferenceEntries(refChunks.join('\n\n'));
  const references = [];
  const byKey = new Map();
  const byNumber = new Map();
  const byAuthorYear = new Map();

  for (let i = 0; i < parsedRaw.length; i++) {
    const entry = buildRefEntry(parsedRaw[i], i);
    if (byKey.has(entry.key)) {
      entry.key = `${entry.key}:${i}`;
    }
    references.push(entry);
    byKey.set(entry.key, entry);
    if (entry.index != null && !byNumber.has(entry.index)) byNumber.set(entry.index, entry);
    if (entry.surname && entry.year) {
      const ayKey = `${entry.surname}:${entry.year}`;
      if (!byAuthorYear.has(ayKey)) byAuthorYear.set(ayKey, entry);
    }
  }

  // Scan body sections for inline citations & Related Work mentions
  let inRelatedWork = false;
  for (const sec of sections) {
    if (refSectionIds.has(sec.id)) continue;
    const title = (sec.title || '').trim();
    if (sec.isHeading || sec.level === 1 || sec.level === 2) {
      if (RELATED_HEADING_RE.test(title)) inRelatedWork = true;
      else if (title && !/^第\s*\d+\s*页$/.test(title)) inRelatedWork = false;
    }
    const paras = paragraphs(sec);
    for (let pIdx = 0; pIdx < paras.length; pIdx++) {
      const p = paras[pIdx];
      // Bracketed numeric citations: [24], [7, 27, 28], [33]-[36], [33–36]
      for (const m of p.matchAll(/\[(\d{1,3}(?:\s*[-–—,]\s*\d{1,3})*)\]/g)) {
        for (const num of expandNumericList(m[1])) {
          const ref = byNumber.get(num);
          if (!ref) continue;
          if (inRelatedWork) ref.inRelatedWork = true;
          if (!ref.mentions.some(x => x.sid === sec.id && x.index === pIdx)) {
            ref.mentions.push({ sid: sec.id, index: pIdx, page: sec.page, sectionTitle: title, isRelatedWork: inRelatedWork });
          }
        }
      }
      // Author-year citations: (Vaswani et al., 2017) or Vaswani et al. (2017) or (Kipf & Welling, 2017)
      for (const m of p.matchAll(/\b([A-Z][A-Za-z'\-]{1,24})(?:\s+(?:et\s+al\.?|(?:&|and)\s+[A-Z][A-Za-z'\-]{1,24}))?\s*,?\s*\(?((?:19[5-9]\d|20[0-3]\d))[a-z]?\)?/g)) {
        const surname = m[1].toLowerCase();
        const year = Number(m[2]);
        if (['table', 'figure', 'fig', 'section', 'chapter', 'equation', 'algorithm', 'theorem', 'lemma', 'in', 'on', 'by', 'from', 'since', 'until', 'during', 'between', 'after', 'before', 'circa'].includes(surname)) continue;
        const ayKey = `${surname}:${year}`;
        let ref = byAuthorYear.get(ayKey);
        if (!ref && inRelatedWork) {
          // Capture Related Work mentioned paper even when full References section wasn't parsed
          const label = m[0].replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
          ref = {
            key: `rw:${ayKey}`,
            index: null,
            label,
            raw: `Related Work 提及：${label}`,
            title: label,
            authors: m[1],
            surname,
            year,
            doi: null,
            arxivId: null,
            url: null,
            inRelatedWork: true,
            virtual: true,
            mentions: []
          };
          references.push(ref);
          byKey.set(ref.key, ref);
          byAuthorYear.set(ayKey, ref);
        }
        if (ref) {
          if (inRelatedWork) ref.inRelatedWork = true;
          if (!ref.mentions.some(x => x.sid === sec.id && x.index === pIdx)) {
            ref.mentions.push({ sid: sec.id, index: pIdx, page: sec.page, sectionTitle: title, isRelatedWork: inRelatedWork });
          }
        }
      }
    }
  }

  return { references, byKey, byNumber, byAuthorYear };
}

// Wrap inline citations in plain text segments without altering visible character length/offsets.
export function linkifyInlineCitations(rawText, refIndex, esc) {
  if (!refIndex || !refIndex.references.length || !rawText) return esc(rawText);
  const pattern = /\[(\d{1,3}(?:\s*[-–—,]\s*\d{1,3})*)\]|\b([A-Z][A-Za-z'\-]{1,24})(?:\s+(?:et\s+al\.?|(?:&|and)\s+[A-Z][A-Za-z'\-]{1,24}))?\s*,?\s*\(?((?:19[5-9]\d|20[0-3]\d))[a-z]?\)?/g;
  let last = 0;
  let out = '';
  for (const m of rawText.matchAll(pattern)) {
    const start = m.index;
    const full = m[0];
    let matchedKey = '';
    let tooltip = '';
    if (m[1]) {
      const nums = expandNumericList(m[1]);
      const hits = nums.map(n => refIndex.byNumber.get(n)).filter(Boolean);
      if (hits.length) {
        matchedKey = hits.map(h => h.key).join(',');
        tooltip = hits.map(h => `${h.label} ${h.title}`).join('；').slice(0, 180);
      }
    } else if (m[2] && m[3]) {
      const hit = refIndex.byAuthorYear.get(`${m[2].toLowerCase()}:${Number(m[3])}`);
      if (hit) {
        matchedKey = hit.key;
        tooltip = `${hit.label} · ${hit.title}`.slice(0, 180);
      }
    }
    if (!matchedKey) continue;
    out += esc(rawText.slice(last, start));
    out += '<span role="button" tabindex="0" class="ps-cite-ref" data-ps="cite-jump" data-cite-keys="' + esc(matchedKey) + '" title="' + esc('点击跳转参考文献：' + tooltip) + '">' + esc(full) + '</span>';
    last = start + full.length;
  }
  if (last === 0) return esc(rawText);
  return out + esc(rawText.slice(last));
}

export function scholarFallbackLinks(ref) {
  const query = encodeURIComponent(ref?.title && ref.title.length >= 12 ? ref.title : `${ref?.authors || ''} ${ref?.year || ''} ${ref?.title || ref?.raw || ''}`.trim().slice(0, 140));
  return {
    scholar: `https://scholar.google.com/scholar?q=${query}`,
    semanticScholar: `https://www.semanticscholar.org/search?q=${query}`,
    openalex: `https://openalex.org/works?search=${query}`,
    arxiv: `https://arxiv.org/search/?query=${query}&searchtype=all`
  };
}
