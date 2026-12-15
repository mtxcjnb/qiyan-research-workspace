import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { clean, normalizeDoi } from './recommend.mjs';

const OPENALEX_API = 'https://api.openalex.org/works';
const ARXIV_API = 'https://export.arxiv.org/api/query';
const CROSSREF_API = 'https://api.crossref.org/works';

const OPENALEX_SELECT = [
  'id',
  'doi',
  'title',
  'publication_year',
  'cited_by_count',
  'type',
  'authorships',
  'primary_location',
  'best_oa_location',
  'open_access',
  'abstract_inverted_index',
  'referenced_works',
  'topics'
].join(',');

const CROSSREF_FIELDS = 'DOI,title,author,published,type,URL,reference,container-title,score,is-referenced-by-count,abstract';
const USER_AGENT = 'QiyanResearchWorkspace/0.4 (educational literature explorer; mailto:qiyan-local@example.org)';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function reconstructAbstract(invertedIndex, maxLength = 1600) {
  if (!invertedIndex || typeof invertedIndex !== 'object' || Array.isArray(invertedIndex)) return '';
  const positioned = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 2000) positioned.push([pos, word]);
    }
  }
  if (!positioned.length) return '';
  positioned.sort((a, b) => a[0] - b[0]);
  const text = clean(positioned.map(([, word]) => word).join(' ').replace(/\s+([,.;:!?])/g, '$1'));
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trim()}…` : text;
}

export function normalizeOpenAlexId(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const match = raw.match(/(?:openalex\.org\/)?(W\d+)/i);
  return match ? `openalex:${match[1].toUpperCase()}` : '';
}

export function normalizeArxivId(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const match = raw.match(/(?:arxiv\.org\/(?:abs|pdf)\/|arxiv:)?([a-z-]+(?:\.[a-z-]+)?\/\d{7}|\d{4}\.\d{4,5})(?:v\d+)?/i);
  return match ? `arxiv:${match[1].toLowerCase()}` : '';
}

export function normalizeTitleKey(title) {
  return clean(title).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
}

export function parseOpenAlexWork(work, rank = 1) {
  if (!work || typeof work !== 'object') return null;
  const title = clean(work.title || work.display_name);
  if (!title) return null;
  const doi = normalizeDoi(work.doi);
  const openalexId = normalizeOpenAlexId(work.id);
  const id = doi || openalexId;
  if (!id) return null;

  const authors = (work.authorships || [])
    .slice(0, 6)
    .map(a => clean(a?.author?.display_name || a?.raw_author_name))
    .filter(Boolean);

  const primary = work.primary_location || {};
  const bestOa = work.best_oa_location || {};
  const venue = clean(primary?.source?.display_name || primary?.raw_source_name || bestOa?.source?.display_name) || '未提供出版来源';
  const pdfUrl = bestOa?.pdf_url || primary?.pdf_url || (work.open_access?.oa_url?.endsWith('.pdf') ? work.open_access.oa_url : '') || '';
  const landingUrl = doi
    ? `https://doi.org/${encodeURI(doi)}`
    : primary?.landing_page_url || bestOa?.landing_page_url || work.open_access?.oa_url || work.id || '';

  const references = [...new Set((work.referenced_works || []).map(normalizeOpenAlexId).filter(Boolean))];
  const topics = (work.topics || [])
    .slice(0, 3)
    .map(t => clean(t?.display_name))
    .filter(Boolean);

  return {
    id,
    doi: doi || null,
    openalexId: openalexId || null,
    arxivId: null,
    title,
    abstract: reconstructAbstract(work.abstract_inverted_index),
    year: Number(work.publication_year) || null,
    citedByCount: Number.isFinite(Number(work.cited_by_count)) ? Number(work.cited_by_count) : null,
    oaType: clean(work.type || '').toLowerCase(),
    authors,
    venue,
    url: landingUrl,
    pdfUrl: pdfUrl || null,
    isOpenAccess: Boolean(work.open_access?.is_oa || pdfUrl),
    topics,
    relevanceRank: rank,
    relevanceScore: Number.isFinite(Number(work.relevance_score)) ? Number(work.relevance_score) : null,
    references,
    referenceCount: references.length,
    sourcesList: ['OpenAlex']
  };
}

function decodeXml(value) {
  return String(value ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseArxivFeed(xmlText) {
  const entries = String(xmlText ?? '').match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  const items = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const tag = name => {
      const m = entry.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
      return m ? decodeXml(m[1]) : '';
    };
    const rawId = tag('id');
    const title = tag('title');
    if (!rawId || !title) continue;

    const arxivId = normalizeArxivId(rawId);
    const doi = normalizeDoi(tag('arxiv:doi'));
    const id = doi || arxivId;
    if (!id) continue;

    const abstract = tag('summary');
    const published = tag('published');
    const yearMatch = published.match(/^(\d{4})/);
    const year = yearMatch ? Number(yearMatch[1]) : null;

    const authors = [...entry.matchAll(/<author[^>]*>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi)]
      .slice(0, 6)
      .map(m => decodeXml(m[1]))
      .filter(Boolean);

    const catMatch = entry.match(/<arxiv:primary_category[^>]*term="([^"]+)"/i);
    const category = catMatch ? catMatch[1] : '';
    const pdfMatch = entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/i)
      || entry.match(/<link[^>]*href="([^"]*\/pdf\/[^"]+)"/i);
    const cleanArxivCode = arxivId ? arxivId.replace(/^arxiv:/, '') : '';
    const pdfUrl = (pdfMatch ? pdfMatch[1].replace(/^http:\/\//i, 'https://') : '')
      || (cleanArxivCode ? `https://arxiv.org/pdf/${cleanArxivCode}.pdf` : '');
    const absUrl = cleanArxivCode ? `https://arxiv.org/abs/${cleanArxivCode}` : rawId.replace(/^http:\/\//i, 'https://');

    items.push({
      id,
      doi: doi || null,
      openalexId: null,
      arxivId: arxivId || null,
      title,
      abstract: abstract.length > 1600 ? `${abstract.slice(0, 1599).trim()}…` : abstract,
      year,
      citedByCount: null,
      oaType: 'preprint',
      authors,
      venue: category ? `arXiv (${category})` : 'arXiv Preprint',
      url: doi ? `https://doi.org/${encodeURI(doi)}` : absUrl,
      pdfUrl: pdfUrl || null,
      isOpenAccess: true,
      topics: category ? [category] : [],
      relevanceRank: i + 1,
      relevanceScore: null,
      references: [],
      referenceCount: 0,
      sourcesList: ['arXiv']
    });
  }
  return items;
}

export function parseCrossrefWork(work, rank = 1) {
  if (!work || typeof work !== 'object') return null;
  const doi = normalizeDoi(work.DOI);
  const title = clean(work.title?.[0]);
  if (!doi || !title) return null;
  const year = Number(work.published?.['date-parts']?.[0]?.[0]) || null;
  const authors = (work.author || [])
    .slice(0, 6)
    .map(a => clean([a.given, a.family].filter(Boolean).join(' ')))
    .filter(Boolean);
  const references = [...new Set((work.reference || []).map(r => normalizeDoi(r.DOI)).filter(Boolean))];
  const abstract = clean(work.abstract || '');
  return {
    id: doi,
    doi,
    openalexId: null,
    arxivId: null,
    title,
    abstract: abstract.length > 1600 ? `${abstract.slice(0, 1599).trim()}…` : abstract,
    year,
    citedByCount: Number.isFinite(Number(work['is-referenced-by-count'])) ? Number(work['is-referenced-by-count']) : null,
    oaType: clean(work.type || '').toLowerCase(),
    authors,
    venue: clean(work['container-title']?.[0]) || '未提供出版来源',
    url: `https://doi.org/${encodeURI(doi)}`,
    pdfUrl: null,
    isOpenAccess: false,
    topics: [],
    relevanceRank: rank,
    relevanceScore: Number.isFinite(Number(work.score)) ? Number(work.score) : null,
    references,
    referenceCount: work.reference?.length || references.length,
    sourcesList: ['Crossref']
  };
}

export function mergeCandidateWorks(lists) {
  const merged = [];
  const byDoi = new Map();
  const byOpenAlex = new Map();
  const byArxiv = new Map();
  const byTitle = new Map();

  for (const list of lists) {
    for (const raw of list || []) {
      if (!raw || !raw.title) continue;
      const titleKey = normalizeTitleKey(raw.title);
      const existing =
        (raw.doi && byDoi.get(raw.doi))
        || (raw.openalexId && byOpenAlex.get(raw.openalexId))
        || (raw.arxivId && byArxiv.get(raw.arxivId))
        || (titleKey.length >= 16 ? byTitle.get(titleKey) : null);

      if (existing) {
        if (!existing.doi && raw.doi) { existing.doi = raw.doi; existing.id = raw.doi; byDoi.set(raw.doi, existing); }
        if (!existing.openalexId && raw.openalexId) { existing.openalexId = raw.openalexId; byOpenAlex.set(raw.openalexId, existing); }
        if (!existing.arxivId && raw.arxivId) { existing.arxivId = raw.arxivId; byArxiv.set(raw.arxivId, existing); }
        if ((!existing.abstract || raw.abstract.length > existing.abstract.length) && raw.abstract) existing.abstract = raw.abstract;
        if (!existing.pdfUrl && raw.pdfUrl) { existing.pdfUrl = raw.pdfUrl; existing.isOpenAccess = true; }
        if ((existing.citedByCount === null || existing.citedByCount === undefined) && raw.citedByCount !== null && raw.citedByCount !== undefined) {
          existing.citedByCount = raw.citedByCount;
        }
        if (existing.venue === '未提供出版来源' && raw.venue && raw.venue !== '未提供出版来源') existing.venue = raw.venue;
        if (!existing.year && raw.year) existing.year = raw.year;
        if (!existing.authors.length && raw.authors.length) existing.authors = raw.authors;
        if (!existing.oaType && raw.oaType) existing.oaType = raw.oaType;
        if (raw.references?.length) {
          const refs = new Set([...(existing.references || []), ...raw.references]);
          existing.references = [...refs];
          existing.referenceCount = Math.max(existing.referenceCount || 0, existing.references.length);
        }
        if (raw.topics?.length) {
          existing.topics = [...new Set([...(existing.topics || []), ...raw.topics])].slice(0, 4);
        }
        existing.sourcesList = [...new Set([...(existing.sourcesList || []), ...(raw.sourcesList || [])])];
        existing.relevanceRank = Math.min(existing.relevanceRank, raw.relevanceRank);
        if (raw.relevanceScore !== null && raw.relevanceScore !== undefined) {
          existing.relevanceScore = existing.relevanceScore === null ? raw.relevanceScore : Math.max(existing.relevanceScore, raw.relevanceScore);
        }
        continue;
      }

      const item = {
        ...raw,
        references: [...new Set(raw.references || [])],
        topics: [...new Set(raw.topics || [])],
        sourcesList: [...new Set(raw.sourcesList || [])]
      };
      merged.push(item);
      if (item.doi) byDoi.set(item.doi, item);
      if (item.openalexId) byOpenAlex.set(item.openalexId, item);
      if (item.arxivId) byArxiv.set(item.arxivId, item);
      if (titleKey.length >= 16) byTitle.set(titleKey, item);
    }
  }
  return merged;
}

function buildOpenAlexFilter({ from, to, type }) {
  const filters = ['is_paratext:false'];
  const f = Number(from) || 0;
  const t = Number(to) || 0;
  if (f && t) filters.push(`publication_year:${f}-${t}`);
  else if (f) filters.push(`publication_year:>${f - 1}`);
  else if (t) filters.push(`publication_year:<${t + 1}`);

  if (type === 'survey') filters.push('type:review|article|preprint');
  else filters.push('type:article|preprint|review|book-chapter');
  return filters.join(',');
}

async function fetchOpenAlex(query, { from, to, type, perPage = 25, sort = 'relevance_score:desc', fetchFn = fetch }) {
  const params = new URLSearchParams({
    search: query,
    'per-page': String(perPage),
    select: OPENALEX_SELECT,
    filter: buildOpenAlexFilter({ from, to, type }),
    sort
  });
  const response = await fetchFn(`${OPENALEX_API}?${params}`, {
    signal: AbortSignal.timeout(12000),
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }
  });
  if (!response.ok) throw new Error(`OpenAlex 返回 ${response.status}`);
  const json = await response.json();
  return (json.results || []).map((w, idx) => parseOpenAlexWork(w, idx + 1)).filter(Boolean);
}

async function fetchArxiv(query, { maxResults = 12, sortBy = 'relevance', fetchFn = fetch }) {
  const cleaned = String(query || '').replace(/[:"()]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || /[\u4e00-\u9fff]/.test(cleaned)) return [];
  const words = cleaned.split(' ').filter(Boolean).slice(0, 8);
  const searchQuery = words.length > 1
    ? words.map(w => `all:${w}`).join(' AND ')
    : `all:${words[0]}`;
  const params = new URLSearchParams({
    search_query: searchQuery,
    start: '0',
    max_results: String(maxResults),
    sortBy,
    sortOrder: 'descending'
  });
  const response = await fetchFn(`${ARXIV_API}?${params}`, {
    signal: AbortSignal.timeout(9000),
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/atom+xml,application/xml' }
  });
  if (!response.ok) throw new Error(`arXiv 返回 ${response.status}`);
  const xml = await response.text();
  return parseArxivFeed(xml);
}

async function fetchCrossrefFallback(query, { from, to, rows = 25, fetchFn = fetch }) {
  const filters = ['type:journal-article,type:proceedings-article,type:posted-content'];
  if (Number(from)) filters.push(`from-pub-date:${Number(from)}-01-01`);
  if (Number(to)) filters.push(`until-pub-date:${Number(to)}-12-31`);
  const params = new URLSearchParams({
    query,
    rows: String(rows),
    select: CROSSREF_FIELDS,
    filter: filters.join(',')
  });
  const response = await fetchFn(`${CROSSREF_API}?${params}`, {
    signal: AbortSignal.timeout(18000),
    headers: { 'User-Agent': USER_AGENT }
  });
  if (!response.ok) throw new Error(`Crossref 返回 ${response.status}`);
  const json = await response.json();
  return (json.message?.items || []).map((w, idx) => parseCrossrefWork(w, idx + 1)).filter(Boolean);
}

export function createLiteratureSearcher({ cacheRoot, fetchFn = fetch, now = Date.now } = {}) {
  const memoryCache = new Map();
  const pending = new Map();
  let recentRequests = [];

  async function search({
    primaryQuery,
    expandedQueries = [],
    arxivQuery = '',
    from = '',
    to = '',
    type = 'all',
    sort = 'smart'
  }) {
    const cleanPrimary = String(primaryQuery || '').trim();
    const cleanExpanded = [...new Set(expandedQueries.map(q => String(q || '').trim()).filter(q => q && q.toLowerCase() !== cleanPrimary.toLowerCase()))].slice(0, 2);
    const cleanArxiv = String(arxivQuery || cleanPrimary).trim();
    const cacheInput = JSON.stringify({ v: 2, primary: cleanPrimary.toLowerCase(), expanded: cleanExpanded.map(q => q.toLowerCase()), arxiv: cleanArxiv.toLowerCase(), from, to, type, sort });
    const key = createHash('sha256').update(cacheInput).digest('hex');

    const inMemory = memoryCache.get(key);
    if (inMemory && now() - Date.parse(inMemory.fetchedAt) < CACHE_TTL_MS) {
      return { ...inMemory, cached: true };
    }
    if (cacheRoot) {
      try {
        const cached = JSON.parse(await readFile(resolve(cacheRoot, `${key}.json`), 'utf8'));
        if (now() - Date.parse(cached.fetchedAt) < CACHE_TTL_MS) {
          memoryCache.set(key, cached);
          return { ...cached, cached: true };
        }
      } catch { /* Cache miss is fine. */ }
    }
    if (pending.has(key)) return pending.get(key);

    const job = (async () => {
      recentRequests = recentRequests.filter(time => now() - time < 60000);
      if (recentRequests.length >= 20) {
        throw Object.assign(new Error('检索较频繁，请稍等片刻后重试。'), { status: 429 });
      }
      recentRequests.push(now());

      const oaPrimarySort = sort === 'citations' ? 'cited_by_count:desc' : sort === 'year' ? 'publication_date:desc' : 'relevance_score:desc';
      const tasks = [
        { name: 'OpenAlex', run: () => fetchOpenAlex(cleanPrimary, { from, to, type, perPage: 24, sort: oaPrimarySort, fetchFn }) }
      ];

      // Secondary OpenAlex lookup: either LLM-expanded query, or survey boost / high-impact classics
      if (cleanExpanded.length) {
        tasks.push({
          name: 'OpenAlex',
          run: () => fetchOpenAlex(cleanExpanded[0], { from, to, type, perPage: 14, sort: 'relevance_score:desc', fetchFn })
        });
      } else if (type === 'all' && !/survey|review|综述/i.test(cleanPrimary)) {
        tasks.push({
          name: 'OpenAlex',
          run: () => fetchOpenAlex(`${cleanPrimary} survey review`, { from, to, type: 'survey', perPage: 10, sort: 'relevance_score:desc', fetchFn })
        });
      }

      // If user asked for smart/relevance sort and didn't restrict to very recent years only, also pull high-citation landmarks
      if (sort === 'smart' && (!from || Number(from) <= new Date().getFullYear() - 1)) {
        tasks.push({
          name: 'OpenAlex',
          run: () => fetchOpenAlex(cleanPrimary, { from, to, type, perPage: 10, sort: 'cited_by_count:desc', fetchFn })
        });
      }

      // Parallel arXiv lookup for fresh preprints & direct PDFs
      const arxivSort = sort === 'year' ? 'submittedDate' : 'relevance';
      tasks.push({
        name: 'arXiv',
        run: () => fetchArxiv(cleanArxiv, { maxResults: 12, sortBy: arxivSort, fetchFn })
      });

      const settled = await Promise.allSettled(tasks.map(t => t.run()));
      const lists = [];
      const activeProviders = new Set();
      const errors = [];

      settled.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value.length) {
          lists.push(res.value);
          activeProviders.add(tasks[idx].name);
        } else if (res.status === 'rejected') {
          errors.push(`${tasks[idx].name}: ${res.reason?.message || 'failed'}`);
        }
      });

      // Fallback to Crossref only if OpenAlex & arXiv both yielded nothing
      if (!lists.length) {
        try {
          const crossrefItems = await fetchCrossrefFallback(cleanPrimary, { from, to, rows: 25, fetchFn });
          if (crossrefItems.length) {
            lists.push(crossrefItems);
            activeProviders.add('Crossref');
          }
        } catch (err) {
          errors.push(`Crossref: ${err?.message || 'failed'}`);
        }
      }

      if (!lists.length && errors.length) {
        throw Object.assign(new Error('暂时无法连接公开学术数据库（OpenAlex / arXiv），请检查网络或稍后重试。'), { status: 502 });
      }

      const items = mergeCandidateWorks(lists);
      const data = {
        items,
        providers: [...activeProviders],
        queriesUsed: [cleanPrimary, ...cleanExpanded],
        fetchedAt: new Date(now()).toISOString(),
        cached: false
      };

      memoryCache.set(key, data);
      if (memoryCache.size > 40) memoryCache.delete(memoryCache.keys().next().value);
      if (cacheRoot) {
        try {
          await mkdir(cacheRoot, { recursive: true });
          await writeFile(resolve(cacheRoot, `${key}.json`), JSON.stringify(data));
        } catch { /* Non-fatal disk cache failure. */ }
      }
      return data;
    })();

    pending.set(key, job);
    try { return await job; } finally { pending.delete(key); }
  }

  async function resolveReference({ doi = '', arxiv = '', title = '', author = '', year = '', raw = '' } = {}) {
    const cleanDoi = normalizeDoi(doi);
    const cleanArxiv = normalizeArxivId(arxiv).replace(/^arxiv:/, '');
    const cleanTitle = clean(title).slice(0, 220);
    const cleanAuthor = clean(author).slice(0, 80);
    const cleanYear = /^\d{4}$/.test(String(year || '').trim()) ? String(year).trim() : '';
    const searchQuery = cleanTitle.length >= 8 ? cleanTitle : clean(`${cleanAuthor} ${cleanYear} ${cleanTitle || raw}`).slice(0, 180);
    const encodedQ = encodeURIComponent(searchQuery || cleanDoi || cleanArxiv || '');
    const fallbackLinks = {
      scholar: `https://scholar.google.com/scholar?q=${encodedQ}`,
      semanticScholar: `https://www.semanticscholar.org/search?q=${encodedQ}`,
      openalex: `https://openalex.org/works?search=${encodedQ}`,
      arxiv: `https://arxiv.org/search/?query=${encodedQ}&searchtype=all`
    };
    if (!cleanDoi && !cleanArxiv && !searchQuery) {
      return { resolved: false, paper: null, fallbackLinks };
    }
    const cacheKey = createHash('sha256').update(JSON.stringify({ v: 'ref1', cleanDoi, cleanArxiv, searchQuery: searchQuery.toLowerCase(), cleanYear })).digest('hex');
    const cachedMem = memoryCache.get(cacheKey);
    if (cachedMem && now() - Date.parse(cachedMem.fetchedAt) < CACHE_TTL_MS) {
      return { ...cachedMem, cached: true };
    }
    if (cacheRoot) {
      try {
        const cached = JSON.parse(await readFile(resolve(cacheRoot, `ref-${cacheKey}.json`), 'utf8'));
        if (now() - Date.parse(cached.fetchedAt) < CACHE_TTL_MS) {
          memoryCache.set(cacheKey, cached);
          return { ...cached, cached: true };
        }
      } catch { /* Cache miss */ }
    }

    let paper = null;
    try {
      // 1. Direct DOI lookup (OpenAlex -> Crossref)
      if (cleanDoi) {
        try {
          const r = await fetchFn(`${OPENALEX_API}/https://doi.org/${encodeURI(cleanDoi)}?select=${OPENALEX_SELECT}`, {
            signal: AbortSignal.timeout(10000),
            headers: { 'User-Agent': USER_AGENT }
          });
          if (r.ok) paper = parseOpenAlexWork(await r.json(), 1);
        } catch { /* fallback */ }
        if (!paper) {
          try {
            const r = await fetchFn(`${CROSSREF_API}/${encodeURIComponent(cleanDoi)}`, {
              signal: AbortSignal.timeout(10000),
              headers: { 'User-Agent': USER_AGENT }
            });
            if (r.ok) {
              const j = await r.json();
              paper = parseCrossrefWork(j.message, 1);
            }
          } catch { /* fallback */ }
        }
      }

      // 2. Direct arXiv ID lookup
      if (!paper && cleanArxiv) {
        try {
          const r = await fetchFn(`${ARXIV_API}?id_list=${encodeURIComponent(cleanArxiv)}`, {
            signal: AbortSignal.timeout(10000),
            headers: { 'User-Agent': USER_AGENT }
          });
          if (r.ok) {
            const items = parseArxivFeed(await r.text());
            if (items.length) paper = items[0];
          }
        } catch { /* fallback */ }
      }

      // 3. Title/author/year lookup across OpenAlex, Crossref, arXiv
      if (!paper && searchQuery) {
        const targetKey = normalizeTitleKey(cleanTitle || searchQuery);
        const targetWords = new Set(targetKey.split(' ').filter(w => w.length >= 3));
        const scoreCandidate = item => {
          const candKey = normalizeTitleKey(item.title);
          if (!candKey) return 0;
          if (targetKey && candKey === targetKey) return 100;
          const candWords = candKey.split(' ').filter(w => w.length >= 3);
          const overlap = candWords.filter(w => targetWords.has(w)).length;
          let score = targetWords.size ? (overlap / Math.max(targetWords.size, candWords.length)) * 75 : 0;
          if (cleanYear && item.year && Math.abs(Number(cleanYear) - item.year) <= 1) score += 15;
          if (cleanAuthor && item.authors?.some(a => a.toLowerCase().includes(cleanAuthor.toLowerCase().split(/[\s,]+/)[0]))) score += 12;
          return score;
        };

        const lookups = await Promise.allSettled([
          fetchOpenAlex(searchQuery, { perPage: 5, sort: 'relevance_score:desc', fetchFn }),
          fetchCrossrefFallback(searchQuery, { rows: 5, fetchFn }),
          fetchArxiv(searchQuery, { maxResults: 5, sortBy: 'relevance', fetchFn })
        ]);
        const candidates = lookups.flatMap(r => r.status === 'fulfilled' ? r.value : []);
        const merged = mergeCandidateWorks([candidates]);
        const ranked = merged
          .map(item => ({ item, score: scoreCandidate(item) }))
          .sort((a, b) => b.score - a.score);
        if (ranked[0] && ranked[0].score >= 28) {
          paper = ranked[0].item;
        }
      }
    } catch { /* graceful degrade */ }

    const result = {
      resolved: Boolean(paper),
      paper,
      fallbackLinks,
      fetchedAt: new Date(now()).toISOString(),
      cached: false
    };
    memoryCache.set(cacheKey, result);
    if (memoryCache.size > 80) memoryCache.delete(memoryCache.keys().next().value);
    if (cacheRoot && paper) {
      try {
        await mkdir(cacheRoot, { recursive: true });
        await writeFile(resolve(cacheRoot, `ref-${cacheKey}.json`), JSON.stringify(result));
      } catch { /* non-fatal */ }
    }
    return result;
  }

  return { search, resolveReference };
}
