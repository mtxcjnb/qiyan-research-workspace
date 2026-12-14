import { randomBytes } from 'node:crypto';
import { testAI } from './ai.mjs';

const cookieName = 'qiyan_ai_session';
const lifetimeMs = 12 * 60 * 60 * 1000;
const lifetimeSec = Math.floor(lifetimeMs / 1000);
const demo = { provider: 'mock', isDemo: true };
const expired = { ...demo, expired: true };
const cookie = (id, maxAge = '') => `${cookieName}=${id}; Path=/api; HttpOnly; SameSite=Strict${maxAge}`;
const sessionId = header => String(header || '').match(/(?:^|;\s*)qiyan_ai_session=([a-f0-9]{64})(?=;|$)/)?.[1];

export function createAISessions({ verify = testAI, now = Date.now, local, maxSessions = 64 } = {}) {
  const sessions = new Map();
  function remove(id) {
    clearTimeout(sessions.get(id)?.timer);
    sessions.delete(id);
  }

  const localStatus = local && { provider: local.provider, model: local.model, isDemo: false, local: true };
  function read(header) {
    const id = sessionId(header);
    const entry = sessions.get(id);
    if (!entry || entry.expires <= now()) {
      remove(id);
      if (!id && local && !/(?:^|;\s*)qiyan_ai_session=demo(?:;|$)/.test(header || '')) return { connection: local, status: localStatus };
      return { status: local ? { ...(id ? expired : demo), localAvailable: true } : id ? expired : demo };
    }
    return entry;
  }

  async function activate(header, input) {
    const previous = sessionId(header);
    const existing = sessions.get(previous);
    const activeExisting = existing && existing.expires > now() ? existing : null;
    const rawKey = typeof input?.apiKey === 'string' ? input.apiKey.trim() : '';
    const sameProvider = activeExisting && activeExisting.connection?.provider === input?.provider
      && (input?.provider !== 'compatible' || (activeExisting.connection?.baseURL || '') === (typeof input?.baseURL === 'string' ? input.baseURL.trim() : ''));
    const resolvedInput = !rawKey && sameProvider && activeExisting.connection?.apiKey
      ? { ...input, apiKey: activeExisting.connection.apiKey }
      : input;
    const status = await verify(resolvedInput);
    if (status.isDemo) return disconnect(header);
    const expires = now() + lifetimeMs;
    for (const [id, entry] of sessions) if (entry.expires <= now()) remove(id);
    if (!sessions.has(previous) && sessions.size >= maxSessions) {
      throw Object.assign(new Error('本机模型会话过多，请断开一个连接后再试。'), { status: 429 });
    }
    remove(previous);
    const id = randomBytes(32).toString('hex');
    const connection = {
      ...Object.fromEntries(['provider', 'model', 'baseURL', 'apiKey'].map(field => [field, typeof resolvedInput[field] === 'string' ? resolvedInput[field].trim() : undefined])),
      thinking: resolvedInput.thinking === true
    };
    const nextStatus = { ...status, thinking: connection.thinking };
    const timer = setTimeout(() => remove(id), lifetimeMs).unref();
    sessions.set(id, { connection, status: nextStatus, expires, timer });
    return { status: nextStatus, cookie: cookie(id, `; Max-Age=${lifetimeSec}`) };
  }

  function disconnect(header) {
    remove(sessionId(header));
    return local ? { status: { ...demo, localAvailable: true }, cookie: cookie('demo', '; Max-Age=31536000') } : { status: demo, cookie: cookie('', '; Max-Age=0') };
  }

  async function useLocal(header) {
    if (!local) throw Object.assign(new Error('本机尚未配置连接。'), { status: 400 });
    await verify(local);
    remove(sessionId(header));
    return { status: localStatus, cookie: cookie('', '; Max-Age=0') };
  }

  return { read, activate, disconnect, useLocal };
}
