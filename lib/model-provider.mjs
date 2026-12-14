import { lookup } from 'node:dns';
import { request } from 'node:https';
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

export function connectionConfig(input = { provider: 'mock' }) {
  if (!input || !providers.includes(input.provider)) throw failure('请选择有效的 API 服务。', 400);
  if (input.provider === 'mock') return { provider: 'mock' };
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (!/^[\x21-\x7e]{1,1024}$/.test(apiKey)) throw failure('请填写有效的 API Key。', 400);
  const model = typeof input.model === 'string' ? input.model.trim() : '';
  if (!model || model.length > 160 || /\s/.test(model)) throw failure('请填写服务商提供的模型 ID。', 400);
  const base = input.provider === 'deepseek' ? deepseek.baseURL : input.baseURL;
  let url;
  try { if (typeof base === 'string' && base.length <= 500) url = new URL(base); } catch { /* Invalid URL. */ }
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) {
    throw failure('请输入公网 HTTPS API 地址（默认端口），且不要附带账号、参数或片段。', 400);
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname.includes('.') || /\.(localhost|local|internal|home\.arpa)$/.test(hostname) || (isIP(hostname) && !publicIPv4(hostname))) throw rejectedAddress();
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname = path.endsWith('/chat/completions') ? path : `${path}/chat/completions`;
  return { provider: input.provider, endpoint: url, model, apiKey, thinking: input.thinking === true };
}

function queryDoH(endpoint, hostname, requestFn = request) {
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

export async function resolveProxyAddress(hostname, callback, { endpoints = dohEndpoints, requestFn = request } = {}) {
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

function providerError(status) {
  if (status === 401 || status === 403) return failure('服务商拒绝访问，请检查 API Key、权限和模型授权。', status);
  if (status === 402) return failure('服务商提示余额或账单异常，请检查账户额度。', status);
  if (status === 404) return failure('服务商未找到接口或模型，请检查 Base URL 和模型 ID。', status);
  if (status === 429) return failure('服务商限流或额度已用尽，请稍后重试或检查额度。', status);
  if (status === 400 || status === 422) return failure('服务商不接受本次参数，请检查模型 ID 或接口兼容性。', 422);
  return failure('服务商暂时没有返回可用结果，请检查接口地址或稍后重试。');
}

export function completionPayload(connection, messages, { test = false } = {}) {
  const host = connection.endpoint.hostname.toLowerCase();
  const tokenField = host === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
  let maxTokens = test ? 512 : 7000;
  if (!test) {
    const model = String(connection.model || '').toLowerCase();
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

export function chatCompletion(connection, messages, { test = false } = {}) {
  const payload = JSON.stringify(completionPayload(connection, messages, { test }));
  return new Promise((resolve, reject) => {
    const outbound = request(connection.endpoint, {
      method: 'POST', lookup: publicLookup, family: 4, agent: false,
      signal: AbortSignal.timeout(test ? 15000 : 55000),
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), Authorization: `Bearer ${connection.apiKey}` }
    }, response => {
      response.on('error', () => reject(failure('连接服务商时中断，请重试。')));
      if (response.statusCode !== 200) { reject(providerError(response.statusCode)); response.destroy(); return; }
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > 256000) { reject(failure('服务商返回内容过长。')); response.destroy(); return; }
        chunks.push(chunk);
      });
      response.on('end', () => {
        try {
          const choice = JSON.parse(Buffer.concat(chunks).toString('utf8')).choices?.[0];
          const content = choice?.message?.content;
          if (typeof content !== 'string' || !content.trim() || choice.finish_reason === 'length') return reject(failure('模型返回为空或内容被截断，请重试或更换模型。'));
          if (connection.apiKey.length >= 12 && content.includes(connection.apiKey)) return reject(failure('服务商返回内容中包含连接凭据，已拒绝显示。'));
          resolve(content.trim());
        } catch { reject(failure('服务商未返回兼容的 Chat Completions 响应。')); }
      });
    });
    outbound.on('error', error => reject(error.status ? error : error.name === 'AbortError' ? failure('连接模型超时，请重试。', 504) : failure('无法连接服务商，请检查网络和 HTTPS 地址。')));
    outbound.end(payload);
  });
}
