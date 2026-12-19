#!/usr/bin/env node
/**
 * Validate 4th-level research detail cards against the 40-major discipline atlas,
 * optionally checking every unique external media URL via live HTTP requests.
 *
 * Usage:
 *   node scripts/verify-cards.mjs [majorId ...] [options]
 *
 * Options:
 *   --allow-empty-urls     Allow media[].url === '' (for early content checks)
 *   --check-links          Perform live HTTP GET/HEAD checks on unique non-empty URLs
 *   --concurrency <N>      Max total concurrent HTTP requests (default: 12)
 *   --per-host <N>         Max concurrent HTTP requests per host (default: 3)
 *   --timeout <ms>         Per-request HTTP timeout in ms (default: 12000)
 *   --cache <path>         JSON file to cache/reuse successful link check results
 *   --use-failed-cache     Also reuse cached failed link check results
 *   --report <path>        Write full JSON report to <path>
 *   --dir <path>           Source card directory (default: data/research-cards)
 *   --compiled             Validate public/research-cards.js instead of per-major JSON
 *   --max-print <N>        Max errors printed to stdout (default: 80)
 *   --help                 Show this help message
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const META_PATH = resolve(ROOT, 'public/data/atlas-meta.json');
const ATLAS_DIR = resolve(ROOT, 'public/data/atlas');

const CARD_KEYS = new Set([
  'nodeId',
  'title',
  'englishTitle',
  'breadcrumb',
  'analogy',
  'workflow',
  'researchStyle',
  'media',
  'threshold'
]);
const WORKFLOW_KEYS = new Set(['input', 'action', 'output']);
const STYLE_KEYS = new Set(['label', 'percentage']);
const MEDIA_KEYS = new Set(['type', 'title', 'url', 'tag', 'source', 'meta']);
const THRESHOLD_KEYS = new Set(['prerequisites', 'hardwareLevel', 'hardwareNote', 'topVenues']);
const MEDIA_TYPES = new Set(['paper', 'demo', 'repo', 'video', 'guide', 'gif']);

const SOFT_404_RE = /\b404\b|page not found|\bnot found\b|video unavailable|does not exist|error 404|file not found|article not found|找不到页面|页面不存在|页面未找到|404\s*错误|内容不存在|视频去哪了|稿件不存在|已被删除|内容已删除|已下架|视频不见了|文章不存在|链接已失效/i;
const SOFT_404_PATH_RE = /\/404(?:\.html?)?$/i;
const OPENALEX_WORK_RE = /^https?:\/\/openalex\.org\/(W\d+)\/?$/i;
const BILIBILI_VIDEO_RE = /^https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]+)/i;
const OPENALEX_BATCH_SIZE = 50;
const BILIBILI_DELAY_MS = 550;
const HEAD_READ_BYTES = 131072; // 128 KB so large <head> pages (e.g. PLOS) capture <title>

const DEFAULT_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 QiyanVerifier/1.1';
const WIKI_UA = 'QiyanResearchVerifier/1.1 (https://github.com/qiyan; academic-atlas-link-check) node-fetch';

function parseArgs(argv) {
  const opts = {
    majors: [],
    allowEmptyUrls: false,
    checkLinks: false,
    concurrency: 12,
    perHost: 3,
    timeout: 12000,
    cache: '',
    useFailedCache: false,
    report: '',
    dir: 'data/research-cards',
    compiled: false,
    maxPrint: 80,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--allow-empty-urls') opts.allowEmptyUrls = true;
    else if (arg === '--check-links') opts.checkLinks = true;
    else if (arg === '--use-failed-cache') opts.useFailedCache = true;
    else if (arg === '--compiled') opts.compiled = true;
    else if (arg === '--concurrency') opts.concurrency = Math.max(1, Number(argv[++i]) || 12);
    else if (arg === '--per-host') opts.perHost = Math.max(1, Number(argv[++i]) || 3);
    else if (arg === '--timeout') opts.timeout = Math.max(1000, Number(argv[++i]) || 12000);
    else if (arg === '--cache') opts.cache = argv[++i] || '';
    else if (arg === '--report') opts.report = argv[++i] || '';
    else if (arg === '--dir') opts.dir = argv[++i] || 'data/research-cards';
    else if (arg === '--max-print') opts.maxPrint = Math.max(1, Number(argv[++i]) || 80);
    else if (arg.startsWith('-')) {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    } else {
      opts.majors.push(arg.trim());
    }
  }
  return opts;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function checkAllowedKeys(obj, allowed, prefix, errors) {
  for (const k of Object.keys(obj)) {
    if (!allowed.has(k)) errors.push(`${prefix}: unknown key "${k}"`);
  }
}

function normalizeText(s) {
  return String(s ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function parseHttpUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed !== raw) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname) return null;
    return u;
  } catch {
    return null;
  }
}

function findDuplicateTopLevelKeys(rawJson) {
  // Lightweight top-level JSON key duplicate detector (tracks brace depth & strings).
  const seen = new Set();
  const dupes = [];
  let depth = 0;
  let inStr = false;
  let escape = false;
  let expectingKey = false;
  let strStart = -1;

  for (let i = 0; i < rawJson.length; i++) {
    const ch = rawJson[i];
    if (inStr) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inStr = false;
        if (depth === 1 && expectingKey) {
          try {
            const key = JSON.parse(rawJson.slice(strStart, i + 1));
            if (seen.has(key)) dupes.push(key);
            else seen.add(key);
          } catch { /* main JSON.parse will report syntax error */ }
          expectingKey = false;
        }
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      strStart = i;
    } else if (ch === '{' || ch === '[') {
      depth++;
      if (depth === 1 && ch === '{') expectingKey = true;
    } else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) break;
    } else if (ch === ',' && depth === 1) {
      expectingKey = true;
    }
  }
  return dupes;
}

function safeCodePoint(num, fallback) {
  return Number.isInteger(num) && num >= 0 && num <= 0x10ffff ? String.fromCodePoint(num) : fallback;
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => safeCodePoint(parseInt(hex, 16), m))
    .replace(/&#(\d+);/g, (m, dec) => safeCodePoint(parseInt(dec, 10), m))
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function extractTitle(html) {
  const m = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!m) return '';
  return decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim();
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function pickUserAgent(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host.endsWith('wikipedia.org') || host.endsWith('wikimedia.org') || host.endsWith('wikidata.org')) {
      return WIKI_UA;
    }
  } catch { /* ignore */ }
  return DEFAULT_UA;
}

async function readHeadChunk(body, maxBytes = HEAD_READ_BYTES) {
  if (!body || typeof body.getReader !== 'function') return '';
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let text = '';
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength) {
        const remaining = maxBytes - total;
        const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        text += decoder.decode(slice, { stream: true });
        total += slice.byteLength;
        if (/<\/title>/i.test(text)) break;
      }
    }
    text += decoder.decode();
  } finally {
    try { await reader.cancel(); } catch { /* ignore */ }
  }
  return text;
}

async function fetchOnce(urlStr, method, timeoutMs) {
  const headers = {
    'User-Agent': pickUserAgent(urlStr),
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9,zh-CN;q=0.8,zh;q=0.7'
  };
  const res = await fetch(urlStr, {
    method,
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });

  const status = res.status;
  const finalUrl = res.url || urlStr;
  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const retryAfterRaw = res.headers.get('retry-after') || '';
  const retryAfterSec = /^\d+$/.test(retryAfterRaw.trim()) ? Number(retryAfterRaw.trim()) : 0;

  let pageTitle = '';
  const isTextLike = !contentType || contentType.includes('html') || contentType.includes('xml');
  if (method === 'GET' && isTextLike && status >= 200 && status < 400) {
    const snippet = await readHeadChunk(res.body, HEAD_READ_BYTES);
    pageTitle = extractTitle(snippet);
  } else if (res.body) {
    try { await res.body.cancel(); } catch { /* ignore */ }
  }

  return { status, okHttp: res.ok, finalUrl, contentType, pageTitle, retryAfterSec };
}

function extractOpenAlexWorkId(urlStr) {
  const m = String(urlStr || '').match(OPENALEX_WORK_RE);
  return m ? m[1].toUpperCase() : '';
}

function extractBilibiliInfo(urlStr) {
  const m = String(urlStr || '').match(BILIBILI_VIDEO_RE);
  if (!m) return null;
  let page = 1;
  try {
    const pParam = Number(new URL(urlStr).searchParams.get('p') || '1');
    if (Number.isInteger(pParam) && pParam >= 1) page = pParam;
  } catch { /* ignore */ }
  return { bvid: m[1], page };
}

async function resolveBilibiliSingle(url, bvid, page, timeoutMs) {
  const checkedAt = new Date().toISOString();
  const apiUrl = `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`;
  let payload = null;
  let lastStatus = 0;
  let lastErr = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(apiUrl, {
        method: 'GET',
        headers: {
          'User-Agent': DEFAULT_UA,
          Referer: 'https://www.bilibili.com/',
          Accept: 'application/json, text/plain, */*'
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      lastStatus = res.status;
      if (res.ok) {
        payload = await res.json();
        break;
      }
      if (attempt < 2 && (res.status === 412 || res.status === 429 || (res.status >= 500 && res.status <= 599))) {
        await sleep(1800 * (attempt + 1));
        continue;
      }
      break;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) {
        await sleep(1200 * (attempt + 1));
        continue;
      }
    }
  }

  if (!payload || typeof payload !== 'object') {
    const reason = lastErr
      ? `Bilibili API error (${lastErr.code || lastErr.name || 'NETWORK'}): ${lastErr.message}`
      : `Bilibili API HTTP ${lastStatus}`;
    return {
      url,
      ok: false,
      status: lastStatus,
      finalUrl: url,
      contentType: 'application/json',
      pageTitle: '',
      verifiedVia: 'bilibili-api',
      reason,
      checkedAt
    };
  }

  if (payload.code !== 0 || !payload.data) {
    return {
      url,
      ok: false,
      status: payload.code === -404 ? 404 : lastStatus,
      finalUrl: url,
      contentType: 'application/json',
      pageTitle: '',
      verifiedVia: 'bilibili-api',
      reason: `Bilibili API code ${payload.code}: ${payload.message || 'video unavailable'}`,
      checkedAt
    };
  }

  const videos = Number(payload.data.videos || 1);
  if (page > videos) {
    return {
      url,
      ok: false,
      status: 404,
      finalUrl: url,
      contentType: 'application/json',
      pageTitle: String(payload.data.title || '').trim(),
      verifiedVia: 'bilibili-api',
      reason: `Bilibili part p=${page} exceeds total parts (${videos})`,
      checkedAt
    };
  }

  return {
    url,
    ok: true,
    status: 200,
    finalUrl: url,
    contentType: 'application/json',
    pageTitle: String(payload.data.title || '').replace(/\s+/g, ' ').trim(),
    bvid,
    owner: payload.data.owner?.name || '',
    duration: payload.data.duration ?? null,
    verifiedVia: 'bilibili-api',
    reason: '',
    checkedAt
  };
}

async function resolveOpenAlexBatch(entries, timeoutMs) {
  // entries: [{ url, workId }] (up to OPENALEX_BATCH_SIZE)
  const checkedAt = new Date().toISOString();
  const ids = [...new Set(entries.map(e => e.workId))];
  const apiUrl = `https://api.openalex.org/works?filter=openalex:${ids.join('|')}&select=id,title,publication_year,type&per-page=50`;

  let payload = null;
  let lastStatus = 0;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(apiUrl, {
        method: 'GET',
        headers: {
          'User-Agent': WIKI_UA,
          Accept: 'application/json'
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      lastStatus = res.status;
      if (res.ok) {
        payload = await res.json();
        break;
      }
      if (attempt === 0 && (res.status === 429 || (res.status >= 500 && res.status <= 599))) {
        await sleep(1500);
        continue;
      }
      break;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await sleep(1200);
        continue;
      }
    }
  }

  const out = [];
  if (!payload || !Array.isArray(payload.results)) {
    const reason = lastErr
      ? `OpenAlex API error (${lastErr.code || lastErr.name || 'NETWORK'}): ${lastErr.message}`
      : `OpenAlex API HTTP ${lastStatus}`;
    for (const { url, workId } of entries) {
      out.push({
        url,
        ok: false,
        status: lastStatus,
        finalUrl: `https://openalex.org/${workId}`,
        contentType: 'application/json',
        pageTitle: '',
        verifiedVia: 'openalex-api',
        reason,
        checkedAt
      });
    }
    return out;
  }

  const byId = new Map();
  for (const work of payload.results) {
    const wid = extractOpenAlexWorkId(work?.id);
    if (wid) byId.set(wid, work);
  }

  for (const { url, workId } of entries) {
    const work = byId.get(workId);
    if (!work) {
      out.push({
        url,
        ok: false,
        status: 404,
        finalUrl: `https://openalex.org/${workId}`,
        contentType: 'application/json',
        pageTitle: '',
        verifiedVia: 'openalex-api',
        reason: 'OpenAlex work ID not found via API',
        checkedAt
      });
    } else {
      out.push({
        url,
        ok: true,
        status: 200,
        finalUrl: `https://openalex.org/${workId}`,
        contentType: 'application/json',
        pageTitle: String(work.title || '').replace(/\s+/g, ' ').trim(),
        publicationYear: work.publication_year ?? null,
        workType: work.type || '',
        verifiedVia: 'openalex-api',
        reason: '',
        checkedAt
      });
    }
  }
  return out;
}

async function checkSingleUrl(urlStr, timeoutMs) {
  const checkedAt = new Date().toISOString();
  let lastResult = null;
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let r = await fetchOnce(urlStr, 'GET', timeoutMs);
      if (r.status === 405) {
        r = await fetchOnce(urlStr, 'HEAD', timeoutMs);
      }
      lastResult = r;
      const shouldRetry = attempt === 0 && (r.status === 429 || (r.status >= 500 && r.status <= 599));
      if (shouldRetry) {
        const waitMs = r.retryAfterSec > 0 ? Math.min(5000, r.retryAfterSec * 1000) : 1200;
        await sleep(waitMs);
        continue;
      }
      break;
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await sleep(1000);
        continue;
      }
    }
  }

  if (!lastResult) {
    const causeCode = lastError?.cause?.code || lastError?.code || lastError?.name || 'NETWORK_ERROR';
    const msg = lastError?.message || String(lastError);
    return {
      url: urlStr,
      ok: false,
      status: 0,
      finalUrl: urlStr,
      contentType: '',
      pageTitle: '',
      reason: `network error (${causeCode}): ${msg}`,
      checkedAt
    };
  }

  const { status, okHttp, finalUrl, contentType, pageTitle } = lastResult;
  if (!okHttp || status === 203) {
    return {
      url: urlStr,
      ok: false,
      status,
      finalUrl,
      contentType,
      pageTitle,
      reason: status === 203 ? 'HTTP 203 (non-authoritative / possible interstitial)' : `HTTP ${status}`,
      checkedAt
    };
  }

  if (pageTitle && SOFT_404_RE.test(pageTitle)) {
    return {
      url: urlStr,
      ok: false,
      status,
      finalUrl,
      contentType,
      pageTitle,
      reason: `soft-404 title: "${pageTitle.slice(0, 120)}"`,
      checkedAt
    };
  }

  try {
    const finalPath = new URL(finalUrl).pathname;
    if (SOFT_404_PATH_RE.test(finalPath)) {
      return {
        url: urlStr,
        ok: false,
        status,
        finalUrl,
        contentType,
        pageTitle,
        reason: `soft-404 redirect path: ${finalPath}`,
        checkedAt
      };
    }
  } catch { /* ignore */ }

  return {
    url: urlStr,
    ok: true,
    status,
    finalUrl,
    contentType,
    pageTitle,
    reason: '',
    checkedAt
  };
}

async function runWithConcurrency(urls, { concurrency, perHost, timeout, cacheMap, useFailedCache }) {
  const results = new Map();
  const queue = [];
  const openAlexPending = [];
  const bilibiliPending = [];

  let cachedHits = 0;
  for (const url of urls) {
    const workId = extractOpenAlexWorkId(url);
    const bili = extractBilibiliInfo(url);
    const cached = cacheMap.get(url);
    const cacheUsable = cached && (cached.ok || useFailedCache) &&
      cached.status !== 203 &&
      (!workId || cached.verifiedVia === 'openalex-api') &&
      (!bili || cached.verifiedVia === 'bilibili-api');
    if (cacheUsable) {
      results.set(url, { ...cached, cached: true });
      cachedHits++;
    } else if (workId) {
      openAlexPending.push({ url, workId });
    } else if (bili) {
      bilibiliPending.push({ url, ...bili });
    } else {
      queue.push(url);
    }
  }

  const hostActive = new Map();
  let totalActive = 0;
  let completed = cachedHits;
  const total = urls.length;
  let lastLog = Date.now();

  if (openAlexPending.length > 0) {
    for (let i = 0; i < openAlexPending.length; i += OPENALEX_BATCH_SIZE) {
      const batch = openAlexPending.slice(i, i + OPENALEX_BATCH_SIZE);
      const batchRes = await resolveOpenAlexBatch(batch, timeout);
      for (const r of batchRes) {
        results.set(r.url, { ...r, cached: false });
        cacheMap.set(r.url, r);
        completed++;
      }
      if (i + OPENALEX_BATCH_SIZE < openAlexPending.length) {
        await sleep(150);
      }
    }
    process.stderr.write(`[verify-cards] resolved ${openAlexPending.length} OpenAlex URLs via official API (${Math.ceil(openAlexPending.length / OPENALEX_BATCH_SIZE)} batch calls)\n`);
  }

  if (bilibiliPending.length > 0) {
    for (let i = 0; i < bilibiliPending.length; i++) {
      const entry = bilibiliPending[i];
      const r = await resolveBilibiliSingle(entry.url, entry.bvid, entry.page, timeout);
      results.set(r.url, { ...r, cached: false });
      cacheMap.set(r.url, r);
      completed++;
      const now = Date.now();
      if (now - lastLog >= 5000 || i === bilibiliPending.length - 1) {
        lastLog = now;
        process.stderr.write(`[verify-cards] bilibili checked: ${i + 1}/${bilibiliPending.length} (total ${completed}/${total})\n`);
      }
      if (i + 1 < bilibiliPending.length) {
        await sleep(BILIBILI_DELAY_MS);
      }
    }
  }

  await new Promise(resolveAll => {
    function pump() {
      if (queue.length === 0 && totalActive === 0) {
        resolveAll();
        return;
      }
      while (totalActive < concurrency && queue.length > 0) {
        let pickedIdx = -1;
        for (let i = 0; i < queue.length; i++) {
          let host = '';
          try { host = new URL(queue[i]).hostname.toLowerCase(); } catch { host = 'unknown'; }
          if ((hostActive.get(host) || 0) < perHost) {
            pickedIdx = i;
            break;
          }
        }
        if (pickedIdx === -1) break;

        const [url] = queue.splice(pickedIdx, 1);
        let host = '';
        try { host = new URL(url).hostname.toLowerCase(); } catch { host = 'unknown'; }

        totalActive++;
        hostActive.set(host, (hostActive.get(host) || 0) + 1);

        checkSingleUrl(url, timeout).then(res => {
          results.set(url, { ...res, cached: false });
          cacheMap.set(url, res);
          completed++;
          const now = Date.now();
          if (now - lastLog >= 5000 || completed === total) {
            lastLog = now;
            process.stderr.write(`[verify-cards] links checked: ${completed}/${total} (cached: ${cachedHits})\n`);
          }
        }).finally(() => {
          totalActive--;
          hostActive.set(host, Math.max(0, (hostActive.get(host) || 1) - 1));
          pump();
        });
      }
    }
    pump();
  });

  return { results, cachedHits };
}

function validateCard(card, expected, opts, errors, warnings, urlUsages) {
  const { nodeId, majorName, domainName, subfieldName, majorId } = expected;
  const prefix = `${majorId}/${nodeId}`;

  if (!isPlainObject(card)) {
    errors.push(`${prefix}: card entry must be a JSON object`);
    return;
  }

  checkAllowedKeys(card, CARD_KEYS, prefix, errors);

  if (card.nodeId !== nodeId) {
    errors.push(`${prefix}: nodeId mismatch (got ${JSON.stringify(card.nodeId)})`);
  }
  if (typeof card.title !== 'string' || !card.title.trim()) {
    errors.push(`${prefix}: title must be a non-empty string`);
  }
  if (typeof card.englishTitle !== 'string' || !card.englishTitle.trim()) {
    errors.push(`${prefix}: englishTitle must be a non-empty string`);
  }

  const expectedBc = [majorName, domainName, subfieldName];
  if (!Array.isArray(card.breadcrumb) || card.breadcrumb.length !== 3 ||
      card.breadcrumb.some((v, i) => v !== expectedBc[i])) {
    errors.push(`${prefix}: breadcrumb mismatch (expected ${JSON.stringify(expectedBc)}, got ${JSON.stringify(card.breadcrumb)})`);
  }

  if (typeof card.analogy !== 'string' || card.analogy.trim().length < 20) {
    const len = typeof card.analogy === 'string' ? card.analogy.trim().length : -1;
    errors.push(`${prefix}: analogy must be a string with >= 20 chars (got ${len})`);
  }

  if (!isPlainObject(card.workflow)) {
    errors.push(`${prefix}: workflow must be an object`);
  } else {
    checkAllowedKeys(card.workflow, WORKFLOW_KEYS, `${prefix}.workflow`, errors);
    for (const field of WORKFLOW_KEYS) {
      const val = card.workflow[field];
      if (typeof val !== 'string' || val.trim().length < 10) {
        const len = typeof val === 'string' ? val.trim().length : -1;
        errors.push(`${prefix}: workflow.${field} must be a string with >= 10 chars (got ${len})`);
      }
    }
  }

  if (!Array.isArray(card.researchStyle) || card.researchStyle.length < 2 || card.researchStyle.length > 4) {
    const len = Array.isArray(card.researchStyle) ? card.researchStyle.length : -1;
    errors.push(`${prefix}: researchStyle must be an array of 2-4 items (got ${len})`);
  } else {
    let sum = 0;
    const seenLabels = new Set();
    card.researchStyle.forEach((item, idx) => {
      const p = `${prefix}.researchStyle[${idx}]`;
      if (!isPlainObject(item)) {
        errors.push(`${p}: must be an object`);
        return;
      }
      checkAllowedKeys(item, STYLE_KEYS, p, errors);
      if (typeof item.label !== 'string' || !item.label.trim()) {
        errors.push(`${p}: label must be a non-empty string`);
      } else {
        const nl = normalizeText(item.label);
        if (seenLabels.has(nl)) errors.push(`${p}: duplicate label "${item.label}"`);
        seenLabels.add(nl);
      }
      if (!Number.isInteger(item.percentage) || item.percentage <= 0) {
        errors.push(`${p}: percentage must be a positive integer (got ${JSON.stringify(item.percentage)})`);
      } else {
        sum += item.percentage;
      }
    });
    if (sum !== 100) {
      errors.push(`${prefix}: researchStyle percentages must sum to 100 (got ${sum})`);
    }
  }

  if (!isPlainObject(card.threshold)) {
    errors.push(`${prefix}: threshold must be an object`);
  } else {
    checkAllowedKeys(card.threshold, THRESHOLD_KEYS, `${prefix}.threshold`, errors);
    const { prerequisites, hardwareLevel, hardwareNote, topVenues } = card.threshold;
    if (!Array.isArray(prerequisites) || prerequisites.length < 2 || prerequisites.length > 5) {
      errors.push(`${prefix}: threshold.prerequisites must be an array of 2-5 strings`);
    } else if (prerequisites.some(s => typeof s !== 'string' || !s.trim())) {
      errors.push(`${prefix}: threshold.prerequisites entries must be non-empty strings`);
    }
    if (!Number.isInteger(hardwareLevel) || hardwareLevel < 1 || hardwareLevel > 5) {
      errors.push(`${prefix}: threshold.hardwareLevel must be an integer 1-5 (got ${JSON.stringify(hardwareLevel)})`);
    }
    if (typeof hardwareNote !== 'string' || hardwareNote.trim().length < 6) {
      errors.push(`${prefix}: threshold.hardwareNote must be a string with >= 6 chars`);
    }
    if (!Array.isArray(topVenues) || topVenues.length < 2 || topVenues.length > 6) {
      errors.push(`${prefix}: threshold.topVenues must be an array of 2-6 strings`);
    } else if (topVenues.some(s => typeof s !== 'string' || !s.trim())) {
      errors.push(`${prefix}: threshold.topVenues entries must be non-empty strings`);
    }
  }

  if (!Array.isArray(card.media) || card.media.length < 2 || card.media.length > 6) {
    const len = Array.isArray(card.media) ? card.media.length : -1;
    errors.push(`${prefix}: media must be an array of 2-6 items (got ${len})`);
  } else {
    card.media.forEach((m, idx) => {
      const p = `${prefix}.media[${idx}]`;
      if (!isPlainObject(m)) {
        errors.push(`${p}: must be an object`);
        return;
      }
      checkAllowedKeys(m, MEDIA_KEYS, p, errors);
      if (!MEDIA_TYPES.has(m.type)) {
        errors.push(`${p}: type must be one of paper|demo|repo|video|guide|gif (got ${JSON.stringify(m.type)})`);
      }
      if (typeof m.title !== 'string' || !m.title.trim()) {
        errors.push(`${p}: title must be a non-empty string`);
      }
      if (typeof m.tag !== 'string' || !m.tag.trim()) {
        errors.push(`${p}: tag must be a non-empty string`);
      }
      if (m.source !== undefined && (typeof m.source !== 'string' || !m.source.trim())) {
        errors.push(`${p}: source, if present, must be a non-empty string`);
      }
      if (m.meta !== undefined && (typeof m.meta !== 'string' || !m.meta.trim())) {
        errors.push(`${p}: meta, if present, must be a non-empty string`);
      }
      if (typeof m.url !== 'string') {
        errors.push(`${p}: url must be a string`);
      } else if (m.url === '') {
        if (!opts.allowEmptyUrls) {
          errors.push(`${p}: url must not be empty (pass --allow-empty-urls for early content checks)`);
        }
      } else {
        const parsed = parseHttpUrl(m.url);
        if (!parsed) {
          errors.push(`${p}: invalid http(s) url ${JSON.stringify(m.url)}`);
        } else {
          if (!urlUsages.has(m.url)) urlUsages.set(m.url, []);
          urlUsages.get(m.url).push({
            nodeId,
            majorId,
            mediaIndex: idx,
            cardTitle: card.title || '',
            englishTitle: card.englishTitle || '',
            mediaTitle: m.title || '',
            type: m.type || ''
          });
        }
      }
    });
  }

  if (nodeId === 'cs-1-1-1') {
    if (card.title !== '算子开发与内核优化') {
      errors.push(`${prefix}: flagship invariant failed: title must be "算子开发与内核优化" (got ${JSON.stringify(card.title)})`);
    }
    if (card.englishTitle !== 'Kernel Optimization') {
      errors.push(`${prefix}: flagship invariant failed: englishTitle must be "Kernel Optimization" (got ${JSON.stringify(card.englishTitle)})`);
    }
    if (card.threshold?.hardwareLevel !== 3) {
      errors.push(`${prefix}: flagship invariant failed: threshold.hardwareLevel must be 3 (got ${JSON.stringify(card.threshold?.hardwareLevel)})`);
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(await readFile(fileURLToPath(import.meta.url), 'utf8').then(s => s.match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^\s*\* ?/gm, '')));
    process.exit(0);
  }

  const meta = JSON.parse(await readFile(META_PATH, 'utf8'));
  const allMajorIds = meta.majors.map(m => m.id);
  const allMajorSet = new Set(allMajorIds);

  let targetMajors = opts.majors.length ? opts.majors : allMajorIds;
  targetMajors = [...new Set(targetMajors)];
  for (const id of targetMajors) {
    if (!allMajorSet.has(id)) {
      console.error(`Unknown major ID: "${id}". Valid IDs: ${allMajorIds.join(', ')}`);
      process.exit(2);
    }
  }

  const cardsDir = resolve(ROOT, opts.dir);
  const schemaErrors = [];
  const duplicateErrors = [];
  const warnings = [];
  const analogyMap = new Map();
  const actionMap = new Map();
  const urlUsages = new Map();
  const majorSummaries = [];

  let compiledCards = null;
  if (opts.compiled) {
    const mod = await import(pathToFileURL(resolve(ROOT, 'public/research-cards.js')).href);
    compiledCards = mod.RESEARCH_CARDS;
  }

  let totalExpected = 0;
  let totalChecked = 0;
  const allExpectedIds = new Set();

  for (const majorId of targetMajors) {
    const atlas = JSON.parse(await readFile(resolve(ATLAS_DIR, `${majorId}.json`), 'utf8'));
    const expectedTopics = [];
    for (const domain of atlas.domains || []) {
      for (const subfield of domain.subfields || []) {
        for (const topic of subfield.topics || []) {
          expectedTopics.push({
            nodeId: topic.id,
            majorId,
            majorName: atlas.name,
            domainName: domain.name,
            subfieldName: subfield.name
          });
          allExpectedIds.add(topic.id);
        }
      }
    }
    totalExpected += expectedTopics.length;
    const expectedSet = new Set(expectedTopics.map(t => t.nodeId));
    const majorErrBefore = schemaErrors.length;

    let cardMap = null;
    if (opts.compiled) {
      cardMap = compiledCards;
    } else {
      const cardFile = resolve(cardsDir, `${majorId}.json`);
      let raw;
      try {
        raw = await readFile(cardFile, 'utf8');
      } catch (err) {
        schemaErrors.push(`${majorId}: missing or unreadable file ${opts.dir}/${majorId}.json (${err.code || err.message})`);
        majorSummaries.push({ majorId, expected: expectedTopics.length, present: 0, errors: 1, status: 'missing' });
        continue;
      }
      const dupes = findDuplicateTopLevelKeys(raw);
      for (const dk of dupes) {
        schemaErrors.push(`${majorId}: duplicate top-level JSON key "${dk}"`);
      }
      try {
        cardMap = JSON.parse(raw);
      } catch (err) {
        schemaErrors.push(`${majorId}: invalid JSON in ${opts.dir}/${majorId}.json (${err.message})`);
        majorSummaries.push({ majorId, expected: expectedTopics.length, present: 0, errors: 1, status: 'invalid-json' });
        continue;
      }
      if (!isPlainObject(cardMap)) {
        schemaErrors.push(`${majorId}: root JSON must be an object keyed by nodeId`);
        majorSummaries.push({ majorId, expected: expectedTopics.length, present: 0, errors: 1, status: 'invalid-root' });
        continue;
      }
      for (const k of Object.keys(cardMap)) {
        if (!expectedSet.has(k)) {
          schemaErrors.push(`${majorId}: unknown extra card key "${k}" not in atlas`);
        }
      }
    }

    let present = 0;
    for (const exp of expectedTopics) {
      if (!Object.hasOwn(cardMap, exp.nodeId)) {
        schemaErrors.push(`${majorId}/${exp.nodeId}: missing card`);
        continue;
      }
      present++;
      totalChecked++;
      const card = cardMap[exp.nodeId];
      validateCard(card, exp, opts, schemaErrors, warnings, urlUsages);

      if (typeof card?.analogy === 'string' && card.analogy.trim().length >= 20) {
        const na = normalizeText(card.analogy);
        if (!analogyMap.has(na)) analogyMap.set(na, []);
        analogyMap.get(na).push(exp.nodeId);
      }
      if (typeof card?.workflow?.action === 'string' && card.workflow.action.trim().length >= 10) {
        const nw = normalizeText(card.workflow.action);
        if (!actionMap.has(nw)) actionMap.set(nw, []);
        actionMap.get(nw).push(exp.nodeId);
      }
    }

    const majorErrCount = schemaErrors.length - majorErrBefore;
    majorSummaries.push({
      majorId,
      expected: expectedTopics.length,
      present,
      errors: majorErrCount,
      status: majorErrCount === 0 ? 'ok' : 'fail'
    });
  }

  if (opts.compiled && targetMajors.length === allMajorIds.length) {
    for (const k of Object.keys(compiledCards || {})) {
      if (!allExpectedIds.has(k)) {
        schemaErrors.push(`compiled: unknown extra card key "${k}" not in atlas`);
      }
    }
  }

  for (const [text, ids] of analogyMap.entries()) {
    if (ids.length > 1) {
      duplicateErrors.push(`duplicate analogy across ${ids.length} cards (${ids.join(', ')}): "${text.slice(0, 60)}"`);
    }
  }
  for (const [text, ids] of actionMap.entries()) {
    if (ids.length > 1) {
      duplicateErrors.push(`duplicate workflow.action across ${ids.length} cards (${ids.join(', ')}): "${text.slice(0, 60)}"`);
    }
  }

  const excessiveUrlReuse = [];
  for (const [url, usages] of urlUsages.entries()) {
    const distinctCards = [...new Set(usages.map(u => u.nodeId))];
    if (distinctCards.length > 4) {
      excessiveUrlReuse.push({ url, cardCount: distinctCards.length, nodeIds: distinctCards });
      warnings.push(`URL reused across ${distinctCards.length} cards: ${url}`);
    }
  }

  let linkReport = null;
  const linkFailures = [];

  if (opts.checkLinks) {
    const uniqueUrls = [...urlUsages.keys()].sort();
    const cacheMap = new Map();
    const cachePath = opts.cache ? resolve(ROOT, opts.cache) : '';
    if (cachePath) {
      try {
        const rawCache = JSON.parse(await readFile(cachePath, 'utf8'));
        if (isPlainObject(rawCache)) {
          for (const [u, entry] of Object.entries(rawCache)) {
            if (isPlainObject(entry)) cacheMap.set(u, entry);
          }
        }
      } catch (err) {
        if (err.code !== 'ENOENT') {
          warnings.push(`Could not read cache ${opts.cache}: ${err.message}`);
        }
      }
    }

    const { results, cachedHits } = await runWithConcurrency(uniqueUrls, {
      concurrency: opts.concurrency,
      perHost: opts.perHost,
      timeout: opts.timeout,
      cacheMap,
      useFailedCache: opts.useFailedCache
    });

    if (cachePath) {
      await mkdir(dirname(cachePath), { recursive: true });
      const cacheObj = Object.fromEntries([...cacheMap.entries()].sort((a, b) => a[0].localeCompare(b[0])));
      const tmpPath = `${cachePath}.${process.pid}.tmp`;
      await writeFile(tmpPath, JSON.stringify(cacheObj, null, 2), 'utf8');
      await rename(tmpPath, cachePath);
    }

    let passedUrls = 0;
    let failedUrls = 0;
    const urlDetails = [];
    for (const url of uniqueUrls) {
      const res = results.get(url);
      const usedBy = urlUsages.get(url) || [];
      if (res.ok) {
        passedUrls++;
      } else {
        failedUrls++;
        for (const u of usedBy) {
          linkFailures.push({
            nodeId: u.nodeId,
            majorId: u.majorId,
            mediaIndex: u.mediaIndex,
            url,
            status: res.status,
            reason: res.reason,
            finalUrl: res.finalUrl,
            pageTitle: res.pageTitle
          });
        }
      }
      urlDetails.push({
        ...res,
        usedBy
      });
    }

    linkReport = {
      uniqueUrls: uniqueUrls.length,
      passedUrls,
      failedUrls,
      cachedHits,
      failureUsages: linkFailures.length,
      failures: linkFailures,
      excessiveUrlReuse,
      urls: urlDetails
    };
  }

  const allErrors = [...schemaErrors, ...duplicateErrors];
  const passed = allErrors.length === 0 && linkFailures.length === 0;

  const summary = {
    ok: passed,
    timestamp: new Date().toISOString(),
    mode: opts.compiled ? 'compiled' : 'source',
    allowEmptyUrls: opts.allowEmptyUrls,
    majorsRequested: targetMajors.length,
    majorsOk: majorSummaries.filter(m => m.status === 'ok').length,
    topicsExpected: totalExpected,
    cardsChecked: totalChecked,
    uniqueNonEmptyUrls: urlUsages.size,
    schemaErrorCount: schemaErrors.length,
    duplicateErrorCount: duplicateErrors.length,
    warningCount: warnings.length,
    linkFailureCount: linkFailures.length,
    majors: majorSummaries,
    schemaErrors,
    duplicateErrors,
    warnings,
    excessiveUrlReuse,
    links: linkReport
  };

  if (opts.report) {
    const reportPath = resolve(ROOT, opts.report);
    await mkdir(dirname(reportPath), { recursive: true });
    await writeFile(reportPath, JSON.stringify(summary, null, 2), 'utf8');
  }

  console.log(
    `[verify-cards] ${passed ? 'PASS' : 'FAIL'} | majors: ${summary.majorsOk}/${summary.majorsRequested} | ` +
    `cards: ${totalChecked}/${totalExpected} | schemaErrors: ${schemaErrors.length} | ` +
    `duplicates: ${duplicateErrors.length} | warnings: ${warnings.length} | uniqueUrls: ${urlUsages.size}` +
    (linkReport ? ` | links: ${linkReport.passedUrls} ok, ${linkReport.failedUrls} failed (${linkReport.cachedHits} cached)` : '')
  );

  let printed = 0;
  for (const err of allErrors) {
    if (printed >= opts.maxPrint) break;
    console.log(`  ERR: ${err}`);
    printed++;
  }
  for (const lf of linkFailures) {
    if (printed >= opts.maxPrint) break;
    console.log(`  LINK_FAIL: ${lf.nodeId}[${lf.mediaIndex}] ${lf.url} -> ${lf.reason}`);
    printed++;
  }
  const totalFailures = allErrors.length + linkFailures.length;
  if (totalFailures > printed) {
    console.log(`  ... and ${totalFailures - printed} more errors${opts.report ? ` (see ${opts.report})` : ' (use --report <path>)'}`);
  }
  if (warnings.length > 0) {
    const maxWarn = Math.min(20, warnings.length);
    for (let i = 0; i < maxWarn; i++) {
      console.log(`  WARN: ${warnings[i]}`);
    }
    if (warnings.length > maxWarn) {
      console.log(`  ... and ${warnings.length - maxWarn} more warnings`);
    }
  }
  if (opts.report) {
    console.log(`[verify-cards] report written to ${opts.report}`);
  }

  process.exit(passed ? 0 : 1);
}

main().catch(err => {
  console.error('[verify-cards] fatal error:', err);
  process.exit(2);
});
