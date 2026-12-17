import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { BlockList, isIP } from 'node:net';

export const deepseek = { baseURL: 'https://api.deepseek.com', model: 'deepseek-flash' };
export const providers = ['mock', 'deepseek', 'compatible'];
const blocked = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3]
]) blocked.addSubnet(address, bits);
const proxyRange = new BlockList();
proxyRange.addSubnet('198.18.0.0', 15);

const failure = (message, status = 502) => Object.assign(new Error(message), { status });
const publicIPv4 = address => isIP(address) === 4 && !blocked.check(address);
const rejectedAddress = () => failure('接口地址必须解析到公网 IPv4；不支持本机、内网或保留地址。', 400);
const dnsTimeout = () => failure('公网 DNS 解析超时或不可达，请检查代理或网络设置后重试。', 504);
const dohEndpoints = [
  { hostname: '223.5.5.5', servername: 'dns.alidns.com' },
  { hostname: '8.8.8.8', servername: 'dns.google' }
];

export function extractJsonObject(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!cleaned) return null;
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;
  } catch { /* Fall through to fenced / balanced extraction. */ }
  const fenced = cleaned.match(/```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```/i);
  if (fenced) {
    try {
      const parsed = JSON.parse(fenced[1].trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* Fall through to balanced scan. */ }
  }
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          const candidate = JSON.parse(cleaned.slice(start, i + 1));
          if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) return candidate;
        } catch { /* Keep scanning for next object. */ }
        start = -1;
      }
    }
  }
  return null;
}

export function connectionConfig(input = { provider: 'mock' }, { allowLocal = false } = {}) {
  if (!input || !providers.includes(input.provider)) throw failure('请选择有效的 API 服务。', 400);
  if (input.provider === 'mock') return { provider: 'mock' };
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (!/^[\x21-\x7e]{1,1024}$/.test(apiKey)) throw failure('请填写有效的 API Key。', 400);
  const model = typeof input.model === 'string' ? input.model.trim() : '';
  if (!model || model.length > 160 || /\s/.test(model)) throw failure('请填写服务商提供的模型 ID。', 400);
  const base = input.provider === 'deepseek' ? deepseek.baseURL : input.baseURL;
  let url;
  try { if (typeof base === 'string' && base.length <= 500) url = new URL(base); } catch { /* Invalid URL. */ }
  if (allowLocal) {
    if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw failure('请输入有效的 HTTP/HTTPS API 地址，且不要附带账号、参数或片段。', 400);
    }
  } else {
    if (!url || url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) {
      throw failure('请输入公网 HTTPS API 地址（默认端口），且不要附带账号、参数或片段。', 400);
    }
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
    if (!hostname.includes('.') || /\.(localhost|local|internal|home\.arpa)$/.test(hostname) || (isIP(hostname) && !publicIPv4(hostname))) throw rejectedAddress();
  }
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname = path.endsWith('/chat/completions') ? path : `${path}/chat/completions`;
  return { provider: input.provider, endpoint: url, model, apiKey, thinking: input.thinking === true, allowLocal };
}

function queryDoH(endpoint, hostname, requestFn = https.request) {
  return new Promise(resolve => {
    let settled = false;
    const finish = result => { if (!settled) { settled = true; resolve(result); } };
    const path = `/resolve?${new URLSearchParams({ name: hostname, type: 'A' })}`;
    const dnsRequest = requestFn({
      hostname: endpoint.hostname,
      servername: endpoint.servername,
      path,
      method: 'GET',
      agent: false,
      headers: { Host: endpoint.servername, Accept: 'application/dns-json' },
      signal: AbortSignal.timeout(4000)
    }, response => {
      if (response.statusCode !== 200) { response.destroy(); finish({ ok: false, reason: 'timeout' }); return; }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        body += chunk;
        if (body.length > 12000) { response.destroy(); finish({ ok: false, reason: 'timeout' }); }
      });
      response.once('error', () => finish({ ok: false, reason: 'timeout' }));
      response.once('end', () => {
        let answers;
        try {
          const parsed = JSON.parse(body);
          if (parsed.Status === 0) answers = parsed.Answer?.filter(answer => answer.type === 1).map(answer => ({ address: answer.data, family: 4 }));
        } catch { /* Unusable public lookup result. */ }
        if (!answers?.length) return finish({ ok: false, reason: 'timeout' });
        if (!answers.every(entry => publicIPv4(entry.address))) return finish({ ok: false, reason: 'rejected' });
        finish({ ok: true, addresses: answers });
      });
    });
    dnsRequest.once('error', () => finish({ ok: false, reason: 'timeout' }));
    dnsRequest.end();
  });
}

export async function resolveProxyAddress(hostname, callback, { endpoints = dohEndpoints, requestFn = https.request } = {}) {
  let sawRejected = false;
  for (const endpoint of endpoints) {
    const result = await queryDoH(endpoint, hostname, requestFn);
    if (result.ok) return callback(null, result.addresses);
    if (result.reason === 'rejected') { sawRejected = true; break; }
  }
  callback(sawRejected ? rejectedAddress() : dnsTimeout());
}

function publicLookup(hostname, options, callback) {
  const resolved = (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || !addresses.every(entry => publicIPv4(entry.address))) return callback(rejectedAddress());
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, 4);
  };
  lookup(hostname, { family: 4, all: true }, (error, addresses) => {
    if (!error && addresses.length && addresses.every(entry => proxyRange.check(entry.address))) return resolveProxyAddress(hostname, resolved);
    resolved(error, addresses);
  });
}

function sanitizeUpstreamDetail(rawBody, apiKey = '') {
  if (!rawBody) return '';
  let detail = '';
  try {
    const parsed = JSON.parse(rawBody);
    detail = parsed?.error?.message || parsed?.message || parsed?.error?.code || '';
    if (typeof detail !== 'string') detail = JSON.stringify(detail);
  } catch {
    detail = rawBody.replace(/<[^>]+>/g, ' ');
  }
  detail = detail.replace(/\s+/g, ' ').trim();
  if (apiKey && apiKey.length >= 8) detail = detail.split(apiKey).join('[REDACTED]');
  return detail.slice(0, 180);
}

function providerError(status, detail = '') {
  const suffix = detail ? `（${detail}）` : '';
  if (status === 401 || status === 403) return failure(`服务商拒绝访问，请检查 API Key、权限或模型授权${suffix}。`, status);
  if (status === 402) return failure(`服务商提示余额或账单异常，请检查账户额度${suffix}。`, status);
  if (status === 404) return failure(`服务商未找到接口或模型，请检查 Base URL 和模型 ID${suffix}。`, status);
  if (status === 429) return failure(`服务商限流或额度已用尽，请稍后重试或检查额度${suffix}。`, status);
  if (status === 400 || status === 422) return failure(`服务商不接受本次参数，请检查模型 ID 或接口兼容性${suffix}。`, 422);
  return failure(`服务商暂时没有返回可用结果，请检查接口地址或稍后重试${suffix}。`);
}

function resolveEnvProxy(endpoint) {
  const raw = endpoint.protocol === 'https:'
    ? (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.ALL_PROXY || process.env.all_proxy || '')
    : (process.env.HTTP_PROXY || process.env.http_proxy || process.env.ALL_PROXY || process.env.all_proxy || '');
  if (!raw) return null;
  const noProxy = (process.env.NO_PROXY || process.env.no_proxy || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const host = endpoint.hostname.toLowerCase();
  if (noProxy.some(rule => rule === '*' || host === rule || (rule.startsWith('.') && host.endsWith(rule)) || host.endsWith(`.${rule}`))) {
    return null;
  }
  try {
    const proxyUrl = new URL(raw);
    if (!['http:', 'https:'].includes(proxyUrl.protocol)) return null;
    return proxyUrl;
  } catch {
    return null;
  }
}

export function completionPayload(connection, messages, { test = false, tokenFieldOverride = null, maxTokensOverride = null } = {}) {
  const host = connection.endpoint.hostname.toLowerCase();
  const model = String(connection.model || '').toLowerCase();
  const useCompletionTokens = tokenFieldOverride
    ? tokenFieldOverride === 'max_completion_tokens'
    : (host === 'api.openai.com' || /^(?:o[134]|gpt-5)/i.test(model));
  const tokenField = useCompletionTokens ? 'max_completion_tokens' : 'max_tokens';
  let maxTokens = maxTokensOverride ?? (test ? 1024 : 7000);
  if (!test && maxTokensOverride == null) {
    if (host.endsWith('bigmodel.cn')) maxTokens = 4095;
    else if (host.endsWith('moonshot.cn') && model.includes('-8k')) maxTokens = 3072;
  }
  const isDeepSeek = connection.provider === 'deepseek' || host === 'api.deepseek.com';
  return {
    model: connection.model,
    messages,
    stream: false,
    [tokenField]: maxTokens,
    ...(isDeepSeek ? { thinking: { type: connection.thinking && !test ? 'enabled' : 'disabled' }, response_format: { type: 'json_object' } } : {})
  };
}

function sendViaProxy(proxyUrl, endpoint, payload, headers, timeoutMs) {
  return new Promise((resolve, reject) => {
    const proxyPort = Number(proxyUrl.port) || (proxyUrl.protocol === 'https:' ? 443 : 80);
    const targetPort = Number(endpoint.port) || (endpoint.protocol === 'https:' ? 443 : 80);
    const proxyAuth = proxyUrl.username || proxyUrl.password
      ? `Basic ${Buffer.from(`${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`).toString('base64')}`
      : '';
    const transport = proxyUrl.protocol === 'https:' ? https : http;
    const signal = AbortSignal.timeout(timeoutMs);

    if (endpoint.protocol === 'http:') {
      const req = transport.request({
        hostname: proxyUrl.hostname,
        port: proxyPort,
        path: endpoint.href,
        method: 'POST',
        agent: false,
        signal,
        headers: { ...headers, Host: endpoint.host, ...(proxyAuth ? { 'Proxy-Authorization': proxyAuth } : {}) }
      }, res => collectResponse(res, resolve, reject));
      req.on('error', err => reject(err));
      req.end(payload);
      return;
    }

    const connectReq = transport.request({
      hostname: proxyUrl.hostname,
      port: proxyPort,
      method: 'CONNECT',
      path: `${endpoint.hostname}:${targetPort}`,
      agent: false,
      signal,
      headers: { Host: `${endpoint.hostname}:${targetPort}`, ...(proxyAuth ? { 'Proxy-Authorization': proxyAuth } : {}) }
    });
    connectReq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        reject(failure('代理服务器拒绝建立连接，请检查代理配置。', 502));
        return;
      }
      const tlsSocket = tls.connect({ socket, servername: endpoint.hostname });
      const req = https.request({
        hostname: endpoint.hostname,
        port: targetPort,
        path: endpoint.pathname + endpoint.search,
        method: 'POST',
        createConnection: () => tlsSocket,
        agent: false,
        signal,
        headers: { ...headers, Host: endpoint.host }
      }, response => collectResponse(response, resolve, reject));
      req.on('error', err => reject(err));
      req.end(payload);
    });
    connectReq.on('error', err => reject(err));
    connectReq.end();
  });
}

function collectResponse(response, resolve, reject) {
  response.on('error', () => reject(failure('连接服务商时中断，请重试。')));
  const chunks = [];
  let size = 0;
  const maxBytes = response.statusCode === 200 ? 256000 : 16000;
  response.on('data', chunk => {
    size += chunk.length;
    if (size > maxBytes) {
      if (response.statusCode === 200) {
        reject(failure('服务商返回内容过长。'));
        response.destroy();
      }
      return;
    }
    chunks.push(chunk);
  });
  response.on('end', () => {
    resolve({ statusCode: response.statusCode, body: Buffer.concat(chunks).toString('utf8') });
  });
}

function rawPost(connection, payload, timeoutMs) {
  const headers = {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
    Authorization: `Bearer ${connection.apiKey}`
  };
  const proxyUrl = connection.allowLocal ? resolveEnvProxy(connection.endpoint) : null;
  if (proxyUrl) {
    return sendViaProxy(proxyUrl, connection.endpoint, payload, headers, timeoutMs);
  }
  const transport = connection.endpoint.protocol === 'http:' ? http : https;
  return new Promise((resolve, reject) => {
    const reqOptions = {
      method: 'POST',
      agent: false,
      signal: AbortSignal.timeout(timeoutMs),
      headers
    };
    if (!connection.allowLocal) {
      reqOptions.lookup = publicLookup;
      reqOptions.family = 4;
    }
    const outbound = transport.request(connection.endpoint, reqOptions, response => collectResponse(response, resolve, reject));
    outbound.on('error', error => reject(error.status ? error : error.name === 'AbortError' ? failure('连接模型超时，请重试。', 504) : failure('无法连接服务商，请检查网络、代理或接口地址。')));
    outbound.end(payload);
  });
}

function extractChoiceText(choice) {
  const content = choice?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map(part => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

export async function chatCompletion(connection, messages, { test = false } = {}) {
  const timeoutMs = test ? 20000 : 55000;
  const attempt = async overrides => {
    const payload = JSON.stringify(completionPayload(connection, messages, { test, ...overrides }));
    try {
      return await rawPost(connection, payload, timeoutMs);
    } catch (error) {
      if (error.status) throw error;
      throw error.name === 'AbortError'
        ? failure('连接模型超时，请重试。', 504)
        : failure('无法连接服务商，请检查网络、代理或接口地址。');
    }
  };

  let res = await attempt({});
  if (res.statusCode === 400 || res.statusCode === 422) {
    const detail = sanitizeUpstreamDetail(res.body, connection.apiKey);
    if (/max_completion_tokens/i.test(detail)) {
      res = await attempt({ tokenFieldOverride: 'max_completion_tokens' });
    } else if (/max_tokens/i.test(detail) && !test) {
      res = await attempt({ maxTokensOverride: 4096 });
    }
  }

  if (res.statusCode !== 200) {
    const detail = sanitizeUpstreamDetail(res.body, connection.apiKey);
    throw providerError(res.statusCode, detail);
  }

  let parsed;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    throw failure('服务商未返回兼容的 Chat Completions 响应。');
  }
  const choice = parsed?.choices?.[0];
  const content = extractChoiceText(choice);
  if (typeof content !== 'string' || !content.trim() || choice?.finish_reason === 'length') {
    throw failure('模型返回为空或内容被截断，请重试或更换模型。');
  }
  if (connection.apiKey.length >= 12 && content.includes(connection.apiKey)) {
    throw failure('服务商返回内容中包含连接凭据，已拒绝显示。');
  }
  return content.trim();
}
