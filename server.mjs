import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import { recommend, applyLLMRerank, translateQuery } from './lib/recommend.mjs';
import { createLiteratureSearcher } from './lib/search-sources.mjs';
import { createOpenReviewClient } from './lib/openreview.mjs';
import { callAI, testAI, actions } from './lib/ai.mjs';
import { localProfile } from './lib/local-profile.mjs';
import { createAISessions } from './lib/ai-sessions.mjs';
import { deepseek, providers, connectionConfig } from './lib/model-provider.mjs';
import { startRunner, createRunnerHandler } from './lib/runner-server.mjs';
import { buildAtlasIndex, searchAtlas } from './public/atlas-search.js';
import { RESEARCH_CARDS, getResearchCard, hasResearchCard } from './public/research-cards.js';

try { loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url))); }
catch (error) { if (error.code !== 'ENOENT') console.warn('本地 .env 未能读取，继续使用进程环境变量。'); }

const root = fileURLToPath(new URL('./public/', import.meta.url));
const cacheRoot = fileURLToPath(new URL('./data/cache/', import.meta.url));
const host = (process.env.HOST || (process.env.RENDER === 'true' || process.env.PUBLIC_MODE === '1' ? '0.0.0.0' : '127.0.0.1')).trim();
const isPublic = host !== '127.0.0.1' && host !== 'localhost';
const port = Number(process.env.PORT) || 4173;
const runnerPort = Number(process.env.RUNNER_PORT) || port + 1;
const allowedHosts = (process.env.ALLOWED_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const publicOrigin = (process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
const defaultPublicCfToken = '15fdfd5818c546a5b16c5ef1a721687e';
const rawCfToken = (process.env.CF_ANALYTICS_TOKEN || '').trim();
const resolvedCfToken = rawCfToken.toLowerCase() === 'off' ? '' : (rawCfToken || (isPublic ? defaultPublicCfToken : ''));
const cfAnalyticsToken = /^[a-z0-9_-]{8,64}$/i.test(resolvedCfToken) ? resolvedCfToken : '';
const cfAnalyticsSnippet = cfAnalyticsToken
  ? `<!-- Cloudflare Web Analytics --><script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify({ token: cfAnalyticsToken })}'></script><!-- End Cloudflare Web Analytics -->`
  : '';
const snapshotPath = new URL('./data/gnn-snapshot.json', import.meta.url);
const maxConcurrentAI = isPublic ? 12 : 4;
let activeAIRequests = 0;
const modelRequests = new Map();
function isValidHost(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 255 && /^[a-z0-9._:\[\]-]+$/i.test(value);
}
function isAllowedHost(headerHost) {
  if (!isPublic) return [`127.0.0.1:${port}`, `localhost:${port}`].includes(headerHost);
  if (!isValidHost(headerHost)) return false;
  if (!allowedHosts.length) return true;
  const lower = headerHost.toLowerCase();
  const hostnameOnly = lower.replace(/:\d+$/, '');
  return allowedHosts.includes(lower) || allowedHosts.includes(hostnameOnly);
}
function requestProto(request) {
  if (!isPublic) return 'http';
  const forwarded = String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return forwarded === 'https' ? 'https' : 'http';
}
function getAllowedOrigins(request) {
  if (!isPublic) return [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  const origins = new Set([`${requestProto(request)}://${request.headers.host}`]);
  if (publicOrigin) origins.add(publicOrigin);
  return [...origins];
}
function formatCookie(request, value) {
  return requestProto(request) === 'https' ? `${value}; Secure` : value;
}
async function withModelSlot(limit, task) {
  if (activeAIRequests >= limit) throw Object.assign(new Error('模型请求较多，请稍后重试。'), { status: 429 });
  activeAIRequests++;
  try { return await task(); } finally { activeAIRequests--; }
}
function modelResult(input, connection, status) {
  const run = () => callAI(input.action, input.data, connection, undefined, { allowLocal: !isPublic });
  if (status.isDemo) return run();
  if (!['paper.experiment', 'paper.translate'].includes(input.action)) return withModelSlot(input.action === 'paper.chat' ? Math.max(6, maxConcurrentAI) : maxConcurrentAI, run);
  const key = createHash('sha256').update(JSON.stringify([connection, input.action, input.data])).digest('hex');
  if (!modelRequests.has(key)) modelRequests.set(key, withModelSlot(maxConcurrentAI, run).finally(() => modelRequests.delete(key)));
  return modelRequests.get(key);
}
function resolveRequestConnection(inputConnection) {
  const cfg = connectionConfig(inputConnection, { allowLocal: !isPublic });
  if (cfg.provider === 'mock') {
    return { connection: { provider: 'mock' }, status: { provider: 'mock', isDemo: true } };
  }
  const cleanConn = {
    provider: cfg.provider,
    model: cfg.model,
    apiKey: cfg.apiKey,
    ...(cfg.provider === 'compatible' ? { baseURL: String(inputConnection.baseURL || '').trim() } : {}),
    thinking: cfg.thinking
  };
  return {
    connection: cleanConn,
    status: { provider: cfg.provider, model: cfg.model, isDemo: false, thinking: cfg.thinking }
  };
}
const aiSessions = createAISessions({ verify: cfg => testAI(cfg, undefined, { allowLocal: !isPublic }), local: isPublic ? undefined : localProfile(root, port), maxSessions: isPublic ? 0 : 64 });
const embeddedRunner = isPublic ? createRunnerHandler({ getOrigins: getAllowedOrigins, frameAncestors: "'self'" }) : null;
const literatureSearcher = createLiteratureSearcher({ cacheRoot: isPublic ? '' : cacheRoot });
const openReviewClient = createOpenReviewClient({
  curatedPath: fileURLToPath(new URL('./data/iclr-rebuttals.json', import.meta.url)),
  cacheRoot: isPublic ? '' : cacheRoot
});

function json(response, status, data, headOnly = false) {
  const payload = Buffer.from(JSON.stringify(data), 'utf8');
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(payload.length),
    'Cache-Control': 'no-store'
  });
  response.end(headOnly ? undefined : payload);
}

const compressibleExt = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg']);
const ASSET_CACHE_MAX = 160;
const assetCache = new Map();
function getCachedAssetMeta(cacheKey, raw, compress) {
  if (cacheKey && assetCache.has(cacheKey)) {
    const entry = assetCache.get(cacheKey);
    assetCache.delete(cacheKey);
    assetCache.set(cacheKey, entry);
    return entry;
  }
  const etag = `W/"${raw.length.toString(16)}-${createHash('sha1').update(raw).digest('base64url').slice(0, 12)}"`;
  const gz = compress && raw.length >= 1024 ? gzipSync(raw, { level: 6 }) : null;
  const entry = { etag, gz };
  if (cacheKey) {
    if (assetCache.size >= ASSET_CACHE_MAX) assetCache.delete(assetCache.keys().next().value);
    assetCache.set(cacheKey, entry);
  }
  return entry;
}
function etagMatches(request, etag) {
  const header = String(request.headers['if-none-match'] || '').trim();
  if (!header) return false;
  if (header === '*') return true;
  const norm = s => s.trim().replace(/^W\//, '');
  const target = norm(etag);
  return header.split(',').some(part => norm(part) === target);
}
function sendAsset(request, response, body, contentType, cacheControl, headOnly = false, compress = true, cacheKey = '') {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const acceptGzip = compress && raw.length >= 1024 && /\bgzip\b/i.test(String(request.headers['accept-encoding'] || ''));
  const meta = getCachedAssetMeta(cacheKey, raw, acceptGzip || Boolean(cacheKey && compress));
  const useGzip = acceptGzip && meta.gz;
  const baseHeaders = {
    'Cache-Control': cacheControl,
    ETag: meta.etag,
    ...(compress && raw.length >= 1024 ? { Vary: 'Accept-Encoding' } : {})
  };
  if (etagMatches(request, meta.etag)) {
    response.writeHead(304, baseHeaders);
    return response.end();
  }
  const encoded = useGzip ? meta.gz : raw;
  const headers = {
    'Content-Type': contentType,
    'Content-Length': String(encoded.length),
    ...baseHeaders,
    ...(useGzip ? { 'Content-Encoding': 'gzip' } : {})
  };
  response.writeHead(200, headers);
  response.end(headOnly ? undefined : encoded);
}

const cardIdsPayload = Buffer.from(JSON.stringify({ ids: Object.keys(RESEARCH_CARDS) }), 'utf8');

let atlasSearchIndexPromise = null;
async function getAtlasSearchIndex() {
  if (!atlasSearchIndexPromise) {
    atlasSearchIndexPromise = (async () => {
      const meta = JSON.parse(await readFile(new URL('./public/data/atlas-meta.json', import.meta.url), 'utf8'));
      const atlasDir = new URL('./public/data/atlas/', import.meta.url);
      const files = (await readdir(atlasDir)).filter(f => f.endsWith('.json'));
      const majors = await Promise.all(files.map(async f => JSON.parse(await readFile(new URL(f, atlasDir), 'utf8'))));
      return buildAtlasIndex({ categories: meta.categories, majors }, RESEARCH_CARDS);
    })().catch(err => { atlasSearchIndexPromise = null; throw err; });
  }
  return atlasSearchIndexPromise;
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
async function readJson(request) {
  let bytes = 0; const parts = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 1500000) throw Object.assign(new Error('请求内容过长，请减少正文或记录数量。'), { status: 413 });
    parts.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw Object.assign(new Error('请求必须是合法 JSON。'), { status: 400 }); }
}
const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  const frameSrc = isPublic ? "'self'" : `http://127.0.0.1:${runnerPort}`;
  const scriptSrc = cfAnalyticsToken ? "'self' https://static.cloudflareinsights.com" : "'self'";
  const connectSrc = cfAnalyticsToken ? "'self' https://cloudflareinsights.com" : "'self'";
  response.setHeader('Content-Security-Policy', `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src ${connectSrc}; worker-src 'self'; frame-src ${frameSrc}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`);
  try {
    if (!isAllowedHost(request.headers.host)) return json(response, 403, { error: isPublic ? '不允许通过该域名访问。' : '请使用本机预览地址。' });
    const url = new URL(request.url, 'http://localhost');
    if (embeddedRunner && (url.pathname === '/runner' || url.pathname.startsWith('/runner/'))) {
      if (url.pathname === '/runner') {
        response.writeHead(302, { Location: '/runner/' });
        return response.end();
      }
      return await embeddedRunner(request, response, url.pathname.slice('/runner'.length) || '/');
    }
    if (request.method === 'GET' && url.pathname === '/api/ai/session') {
      if (isPublic) return json(response, 200, { provider: 'mock', isDemo: true, stateless: true });
      return json(response, 200, aiSessions.read(request.headers.cookie).status);
    }
    let postSearchBody = null;
    if (request.method === 'POST' && ['/api/ai', '/api/ai/test', '/api/ai/disconnect', '/api/search'].includes(url.pathname)) {
      const allowedOrigins = getAllowedOrigins(request);
      if (request.headers.origin && !allowedOrigins.includes(request.headers.origin)) return json(response, 403, { error: '不允许跨站调用。' });
      if (!(request.headers['content-type'] || '').startsWith('application/json')) return json(response, 415, { error: '请使用 application/json。' });
      const input = await readJson(request);
      if (!input || typeof input !== 'object' || Array.isArray(input)) return json(response, 400, { error: '请求格式无效。' });
      if (url.pathname === '/api/search') {
        postSearchBody = input;
      } else if (url.pathname === '/api/ai/disconnect') {
        const session = aiSessions.disconnect(request.headers.cookie);
        response.setHeader('Set-Cookie', formatCookie(request, session.cookie));
        return json(response, 200, isPublic ? { provider: 'mock', isDemo: true, stateless: true } : session.status);
      } else {
        if (url.pathname === '/api/ai/test') {
          if (!input.connection) return json(response, 400, { error: '请填写要测试的连接。' });
          if (input.connection.provider === 'local') {
            if (isPublic) return json(response, 400, { error: '线上环境不支持本机连接，请在浏览器中配置自己的 API Key。' });
            const session = await withModelSlot(Math.max(6, maxConcurrentAI), () => aiSessions.useLocal(request.headers.cookie));
            response.setHeader('Set-Cookie', formatCookie(request, session.cookie));
            return json(response, 200, session.status);
          }
          if (isPublic || input.stateless === true) {
            const cleared = aiSessions.disconnect(request.headers.cookie);
            response.setHeader('Set-Cookie', formatCookie(request, cleared.cookie));
            if (input.connection.provider === 'mock') {
              return json(response, 200, { provider: 'mock', isDemo: true, stateless: true });
            }
            const status = await withModelSlot(Math.max(6, maxConcurrentAI), () => testAI(input.connection, undefined, { allowLocal: !isPublic }));
            return json(response, 200, { ...status, thinking: input.connection.thinking === true, stateless: true });
          }
          const session = await withModelSlot(Math.max(6, maxConcurrentAI), () => aiSessions.activate(request.headers.cookie, input.connection));
          response.setHeader('Set-Cookie', formatCookie(request, session.cookie));
          return json(response, 200, session.status);
        }
        if (!actions.includes(input.action) || !input.data || typeof input.data !== 'object' || Array.isArray(input.data)) return json(response, 400, { error: 'AI 任务或输入格式无效。' });
        if (Object.hasOwn(input, 'connection')) {
          if (!input.connection || typeof input.connection !== 'object' || Array.isArray(input.connection)) {
            return json(response, 400, { error: '模型连接参数无效。' });
          }
          const { connection, status } = resolveRequestConnection(input.connection);
          if (input.provider !== undefined && (input.provider !== status.provider || (!status.isDemo && input.model !== status.model))) {
            return json(response, 409, { error: '当前模型连接已变化。已更新连接状态，请核对后再试。' });
          }
          return json(response, 200, await modelResult(input, connection, status));
        }
        const { connection, status } = isPublic
          ? { connection: { provider: 'mock' }, status: { provider: 'mock', isDemo: true } }
          : aiSessions.read(request.headers.cookie);
        if (status.expired) return json(response, 409, { error: '模型连接已失效，请到 API 设置重新启用，或切回演示模式。' });
        if (input.provider !== undefined && (input.provider !== status.provider || input.model !== status.model)) {
          return json(response, 409, { error: '当前模型连接已变化。已更新连接状态，请核对后再试。' });
        }
        if (!status.isDemo && input.provider === undefined) return json(response, 409, { error: '请刷新页面以确认当前使用的模型。' });
        return json(response, 200, await modelResult(input, connection, status));
      }
    }
    const isHead = request.method === 'HEAD';
    if (request.method !== 'GET' && !isHead && !postSearchBody) return json(response, 405, { error: '不支持的请求方法。' });
    if (url.pathname === '/api/health') return json(response, 200, { ok: true, version: '1.1.1', aiProvider: 'mock', provider: 'OpenAlex + arXiv', runnerPort: isPublic ? null : runnerPort, runnerUrl: isPublic ? '/runner/' : `http://127.0.0.1:${runnerPort}`, analytics: Boolean(cfAnalyticsToken) }, isHead);
    if (isHead && url.pathname.startsWith('/api/')) return json(response, 405, { error: '不支持的请求方法。' }, true);
    if (url.pathname === '/api/ai/capabilities') return json(response, 200, { defaultProvider: 'mock', providers, deepseek, actions });
    if (url.pathname === '/api/search') {
      const param = name => {
        const fromUrl = url.searchParams.get(name);
        if (fromUrl !== null) return fromUrl;
        const fromBody = postSearchBody?.[name];
        return fromBody === undefined || fromBody === null ? '' : String(fromBody);
      };
      const q = param('q').trim();
      const mode = param('mode') || 'live';
      const question = param('question').trim().slice(0, 300);
      const sort = param('sort') || 'smart';
      const useAIParam = param('useAI') || null;
      if (!['live', 'snapshot'].includes(mode)) return json(response, 400, { error: '无效的数据模式。' });
      if (!q || q.length > 150) return json(response, 400, { error: '请输入 1—150 个字符的研究方向。' });
      const count = param('count') || '8';
      const type = param('type') || 'all';
      const from = param('from') || '';
      const to = param('to') || '';
      const countNum = Number(count);
      if (!Number.isInteger(countNum) || countNum < 5 || countNum > 20
        || !['all', 'survey', 'method', 'application'].includes(type)
        || !['smart', 'citations', 'year', 'frequency'].includes(sort)
        || (from && !/^\d{4}$/.test(from)) || (to && !/^\d{4}$/.test(to)) || (from && to && Number(from) > Number(to))) {
        return json(response, 400, { error: '筛选参数无效，请检查年份范围、篇数与类型。' });
      }

      if (mode === 'snapshot') {
        const data = JSON.parse(await readFile(snapshotPath, 'utf8'));
        const result = recommend(data.items, { count: countNum, from, to, type, sort: 'frequency' });
        return json(response, 200, {
          ...result,
          query: data.query,
          englishQuery: data.englishQuery,
          mode,
          aiSearch: { enabled: false, mode: 'snapshot' },
          provenance: {
            provider: '离线示例论文集（Crossref 快照）',
            providers: ['Crossref'],
            fetchedAt: data.fetchedAt,
            cached: true,
            selection: data.selection
          }
        });
      }

      const aiSession = postSearchBody?.connection && typeof postSearchBody.connection === 'object' && !Array.isArray(postSearchBody.connection)
        ? resolveRequestConnection(postSearchBody.connection)
        : (isPublic ? { status: { provider: 'mock', isDemo: true } } : aiSessions.read(request.headers.cookie));
      const llmAvailable = Boolean(aiSession.connection && !aiSession.status.isDemo && !aiSession.status.expired);
      const wantLLM = useAIParam !== '0' && llmAvailable;

      let plan = {
        intent: `围绕「${q}」检索代表性学术文献。`,
        primaryQuery: translateQuery(q),
        expandedQueries: [],
        arxivQuery: translateQuery(q),
        keyConcepts: []
      };
      const aiSearch = {
        requested: useAIParam !== '0',
        available: llmAvailable,
        usedPlan: false,
        usedRerank: false,
        provider: llmAvailable ? aiSession.status.provider : 'mock',
        model: llmAvailable ? aiSession.status.model : null,
        intent: plan.intent,
        queriesUsed: [],
        keyConcepts: [],
        searchSummary: '',
        followUpQueries: [],
        notice: aiSession.status.expired && useAIParam !== '0'
          ? '模型连接已失效，本次已使用多源学术综合排序；前往 API 设置重新启用后可恢复 LLM 检索优化。'
          : ''
      };

      // Stage 1: LLM Query Understanding & Expansion
      if (wantLLM && activeAIRequests < 4) {
        activeAIRequests++;
        try {
          const planned = await callAI('search.plan', { query: q, question, from, to, type }, aiSession.connection, undefined, { allowLocal: !isPublic });
          if (planned?.result?.primaryQuery) {
            plan = planned.result;
            aiSearch.usedPlan = true;
            aiSearch.intent = plan.intent;
            aiSearch.keyConcepts = plan.keyConcepts || [];
          }
        } catch (error) {
          aiSearch.notice = `LLM 检索词优化暂不可用（${error.message}），已自动回退至本地规则检索。`;
        } finally { activeAIRequests--; }
      }

      // Stage 2: Multi-source academic search (OpenAlex + arXiv + Crossref fallback) with filter pushdown
      let data;
      try {
        data = await literatureSearcher.search({
          primaryQuery: plan.primaryQuery,
          expandedQueries: plan.expandedQueries,
          arxivQuery: plan.arxivQuery,
          from,
          to,
          type,
          sort
        });
      } catch (error) {
        return json(response, error.status || 502, {
          error: error.status === 429
            ? error.message
            : '暂时无法连接公开学术数据库（OpenAlex / arXiv）。你可以稍后重试，或点击“载入示例”体验内置的离线示例论文集；系统不会自动用示例替代你的检索结果。'
        });
      }

      aiSearch.queriesUsed = data.queriesUsed || [plan.primaryQuery];

      // Stage 3: Multi-signal ranking, classification & citation-aware reading route
      let result = recommend(data.items, {
        count: countNum,
        from,
        to,
        type,
        sort,
        query: `${q} ${plan.primaryQuery}`,
        keyConcepts: plan.keyConcepts,
        richMode: true,
        includePool: true
      });

      // Stage 4: LLM Semantic Reranking & Personalized Recommendation Reasons
      if (wantLLM && result._eligiblePool?.length && activeAIRequests < 4) {
        activeAIRequests++;
        try {
          const reranked = await callAI('search.rerank', {
            query: q,
            intent: plan.intent,
            type,
            count: countNum,
            candidates: result._eligiblePool.slice(0, 24)
          }, aiSession.connection, undefined, { allowLocal: !isPublic });
          if (reranked?.result?.rankings?.length) {
            result = applyLLMRerank(result, reranked.result, { count: countNum, type });
            aiSearch.usedRerank = true;
            aiSearch.searchSummary = reranked.result.searchSummary || '';
            aiSearch.followUpQueries = reranked.result.followUpQueries || [];
          }
        } catch (error) {
          const msg = `LLM 语义重排暂未完成（${error.message}），已展示多源学术综合排序结果。`;
          aiSearch.notice = aiSearch.notice ? `${aiSearch.notice} ${msg}` : msg;
        } finally { activeAIRequests--; }
      }

      delete result._eligiblePool;
      const providerLabel = (data.providers || ['OpenAlex']).join(' + ');
      return json(response, 200, {
        ...result,
        query: q,
        englishQuery: plan.primaryQuery,
        mode,
        aiSearch,
        provenance: {
          provider: `公开学术数据库（${providerLabel}）`,
          providers: data.providers || ['OpenAlex'],
          fetchedAt: data.fetchedAt,
          cached: Boolean(data.cached),
          selection: `聚合 ${providerLabel} 的主题相关性、高被引代表作及预印本检索结果（已下推年份与类型筛选，跨源按 DOI/标题自动去重合并）${aiSearch.usedPlan || aiSearch.usedRerank ? `，并由 ${aiSearch.model} 完成检索词优化与语义重排` : ''}。`
        }
      });
    }
    if (url.pathname === '/api/paper/resolve') {
      const doi = (url.searchParams.get('doi') || '').trim().slice(0, 160);
      const arxiv = (url.searchParams.get('arxiv') || '').trim().slice(0, 64);
      const title = (url.searchParams.get('title') || '').trim().slice(0, 240);
      const author = (url.searchParams.get('author') || '').trim().slice(0, 100);
      const year = (url.searchParams.get('year') || '').trim().slice(0, 8);
      const raw = (url.searchParams.get('raw') || '').trim().slice(0, 320);
      if (!doi && !arxiv && !title && !raw) return json(response, 400, { error: '请提供 DOI、arXiv 编号或论文标题。' });
      const resolved = await literatureSearcher.resolveReference({ doi, arxiv, title, author, year, raw });
      return json(response, 200, resolved);
    }
    if (url.pathname === '/api/rebuttals') {
      const mode = url.searchParams.get('mode') || 'curated';
      if (mode === 'live') {
        const venue = (url.searchParams.get('venue') || 'ICLR.cc/2025/Conference').trim();
        const query = (url.searchParams.get('q') || '').trim().slice(0, 120);
        const limit = Number(url.searchParams.get('limit') || '6') || 6;
        try {
          return json(response, 200, await openReviewClient.fetchLive({ venue, query, limit }));
        } catch (error) {
          return json(response, error.status || 502, { error: error.message || 'OpenReview 公开接口暂不可用，可先查看内置 ICLR 真实案例库。' });
        }
      }
      return json(response, 200, await openReviewClient.getCurated());
    }
    if (url.pathname === '/api/atlas/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 150);
      const categoryId = (url.searchParams.get('category') || 'all').trim();
      const limit = Math.max(1, Math.min(20, Number(url.searchParams.get('limit') || '14') || 14));
      if (!q) return json(response, 200, { hits: [] });
      const index = await getAtlasSearchIndex();
      const hits = searchAtlas(index, q, { limit, categoryId, cardChecker: hasResearchCard }).map(h => ({
        level: h.level,
        id: h.id,
        majorId: h.majorId,
        domainId: h.domainId || '',
        subfieldId: h.subfieldId || '',
        topicId: h.topicId || '',
        categoryId: h.categoryId,
        title: h.title,
        en: h.en || '',
        breadcrumb: h.breadcrumb,
        keywords: h.keywords,
        hasCard: h.hasCard
      }));
      return json(response, 200, { hits });
    }
    if (url.pathname === '/api/atlas/card-ids') {
      return sendAsset(request, response, cardIdsPayload, mime['.json'], 'public, max-age=3600', isHead, true, 'api:atlas:card-ids');
    }
    const cardMatch = url.pathname.match(/^\/api\/atlas\/card\/([a-z0-9-]+)$/i);
    if (cardMatch) {
      const nodeId = cardMatch[1];
      const card = getResearchCard(nodeId);
      if (!card) return json(response, 404, { error: '该方向暂无详情卡。' }, isHead);
      const payload = Buffer.from(JSON.stringify(card), 'utf8');
      return sendAsset(request, response, payload, mime['.json'], 'public, max-age=3600', isHead, true);
    }
    if (url.pathname.startsWith('/api/')) return json(response, 404, { error: '接口不存在。' });
    const ocrFiles = {
      'tesseract.js': 'tesseract.js/dist/tesseract.esm.min.js',
      'worker.js': 'tesseract.js/dist/worker.min.js',
      'core.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
      'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
    };
    if (url.pathname.startsWith('/ocr/') && Object.hasOwn(ocrFiles, url.pathname.slice(5))) {
      const file = url.pathname.slice(5);
      const bytes = await readFile(new URL('./node_modules/' + ocrFiles[file], import.meta.url));
      if (file === 'worker.js') response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' data:");
      response.writeHead(200, { 'Content-Type': file.endsWith('.js') ? mime['.js'] : 'application/octet-stream', 'Cache-Control': 'public, max-age=86400' });
      return response.end(bytes);
    }
    const asset = url.pathname.match(/^\/pdf-assets\/(cmaps|standard_fonts|wasm)\/([\w.-]+\.(?:bcmap|pfb|ttf|wasm|js))$/);
    if (asset) {
      const bytes = await readFile(new URL('./node_modules/pdfjs-dist/' + asset[1] + '/' + asset[2], import.meta.url));
      response.writeHead(200, { 'Content-Type': asset[2].endsWith('.js') ? 'text/javascript' : asset[2].endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', 'Cache-Control': 'public, max-age=86400' });
      return response.end(bytes);
    }
    if (['/vendor/pdf.mjs', '/vendor/pdf.worker.mjs'].includes(url.pathname)) {
      if (url.pathname.endsWith('worker.mjs')) response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'");
      const filename = url.pathname.endsWith('worker.mjs') ? 'pdf.worker.min.mjs' : 'pdf.min.mjs';
      const body = await readFile(new URL(`./node_modules/pdfjs-dist/build/${filename}`, import.meta.url));
      response.writeHead(200, { 'Content-Type': mime['.mjs'], 'Cache-Control': 'public, max-age=86400' }); return response.end(body);
    }
    if (['/vendor/katex/katex.min.css', '/vendor/katex/katex.min.js'].includes(url.pathname)) {
      const filename = url.pathname.split('/').pop();
      const body = await readFile(new URL(`./node_modules/katex/dist/${filename}`, import.meta.url));
      return sendAsset(request, response, body, filename.endsWith('.css') ? mime['.css'] : mime['.js'], 'public, max-age=86400', isHead, true);
    }
    const katexFont = url.pathname.match(/^\/vendor\/katex\/fonts\/([\w.-]+\.(?:woff2|woff|ttf))$/);
    if (katexFont) {
      const body = await readFile(new URL(`./node_modules/katex/dist/fonts/${katexFont[1]}`, import.meta.url));
      const fontMime = katexFont[1].endsWith('.woff2') ? 'font/woff2' : katexFont[1].endsWith('.woff') ? 'font/woff' : 'font/ttf';
      response.writeHead(200, { 'Content-Type': fontMime, 'Cache-Control': 'public, max-age=86400' });
      return response.end(body);
    }
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const filePath = resolve(root, `.${pathname}`);
    if (!filePath.startsWith(root.endsWith(sep) ? root : root + sep) || !mime[extname(filePath)]) return json(response, 404, { error: '页面不存在。' });
    try {
      const ext = extname(filePath);
      const info = await stat(filePath);
      if (!info.isFile()) return json(response, 404, { error: '页面不存在。' }, isHead);
      const cacheKey = `${filePath}:${info.mtimeMs}:${info.size}${cfAnalyticsSnippet && ext === '.html' ? ':cf' : ''}`;
      const cacheControl = pathname.startsWith('/data/') ? 'public, max-age=3600' : 'no-cache';
      const cached = assetCache.get(cacheKey);
      if (cached && etagMatches(request, cached.etag)) {
        response.writeHead(304, {
          'Cache-Control': cacheControl,
          ETag: cached.etag,
          ...(compressibleExt.has(ext) && info.size >= 1024 ? { Vary: 'Accept-Encoding' } : {})
        });
        return response.end();
      }
      let body = await readFile(filePath);
      if (cfAnalyticsSnippet && ext === '.html') {
        const html = body.toString('utf8');
        body = Buffer.from(html.includes('</body>') ? html.replace('</body>', `${cfAnalyticsSnippet}</body>`) : `${html}${cfAnalyticsSnippet}`, 'utf8');
      }
      sendAsset(request, response, body, mime[ext], cacheControl, isHead, compressibleExt.has(ext), cacheKey);
    } catch { json(response, 404, { error: '页面不存在。' }, isHead); }
  } catch (error) { json(response, error.status || 500, { error: error.status ? error.message : '服务处理失败，请重试。' }); }
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `端口 ${port} 已被占用，请设置其他 PORT 后启动。` : error.message);
  process.exit(1);
});
function openBrowser(url) {
  const command = process.platform === 'win32'
    ? ['cmd.exe', ['/d', '/c', 'start', '', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  try {
    const child = spawn(command[0], command[1], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch { /* ignore auto-open errors */ }
}

let runnerServer = null;
server.listen(port, host, () => {
  if (!isPublic) {
    runnerServer = startRunner(runnerPort, port);
    const welcomeUrl = `http://127.0.0.1:${port}/welcome.html`;
    console.log(`启研已启动：http://127.0.0.1:${port}\nAI 默认使用演示模式，可在页面中配置；仅监听本机，按 Ctrl+C 停止。`);
    if (process.env.OPEN_BROWSER === '1') openBrowser(welcomeUrl);
  } else {
    console.log(`启研已启动（公网单端口模式）：http://${host}:${port}（Python 沙箱挂载于 /runner/）`);
  }
});
process.on('SIGTERM', () => {
  runnerServer?.close();
  server.close(() => process.exit(0));
});
