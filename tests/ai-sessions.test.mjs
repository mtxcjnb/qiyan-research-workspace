import test from 'node:test';
import assert from 'node:assert/strict';
import { createAISessions } from '../lib/ai-sessions.mjs';

const connection = { provider: 'deepseek', model: 'deepseek-flash', apiKey: 'synthetic-key-for-test' };
const verify = async input => {
  if (input.apiKey !== connection.apiKey) throw Object.assign(new Error('invalid test key'), { status: 401 });
  return { provider: input.provider, model: input.model, isDemo: false };
};
const token = result => result.cookie.split(';')[0];

test('a verified connection survives separate browser requests without exposing the key', async () => {
  const sessions = createAISessions({ verify });
  const result = await sessions.activate(undefined, connection);
  assert.match(result.cookie, /HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-key/);
  assert.deepEqual(sessions.read(undefined).status, { provider: 'mock', isDemo: true });
  assert.equal(sessions.read(`another=value; ${token(result)}`).connection.apiKey, connection.apiKey);
  assert.deepEqual(sessions.read(token(result)).status, result.status);
});

test('failed replacement keeps the previous connection; verified replacement revokes the old token', async () => {
  const sessions = createAISessions({ verify });
  const first = await sessions.activate(undefined, connection);
  await assert.rejects(sessions.activate(token(first), { ...connection, apiKey: 'wrong' }), { status: 401 });
  assert.equal(sessions.read(token(first)).status.provider, connection.provider);
  const second = await sessions.activate(token(first), { ...connection, model: 'another-model' });
  assert.equal(sessions.read(token(first)).status.expired, true);
  assert.equal(sessions.read(token(second)).status.model, 'another-model');
  assert.match(sessions.disconnect(token(second)).cookie, /Max-Age=0/);
  assert.equal(sessions.read(token(second)).status.expired, true);
});

test('an expired or restarted session cannot silently use the demo provider', async () => {
  let now = 2000;
  const sessions = createAISessions({ verify, now: () => now });
  const confirmed = await sessions.activate(undefined, connection);
  assert.equal(createAISessions({ verify }).read(token(confirmed)).status.expired, true);
  now += 12 * 60 * 60 * 1000;
  assert.equal(sessions.read(token(confirmed)).status.expired, true);
  assert.equal(sessions.read(token(confirmed)).connection, undefined);
});

test('same-provider update reuses active session apiKey and sets persistent cookie Max-Age', async () => {
  const sessions = createAISessions({ verify });
  const first = await sessions.activate(undefined, connection);
  assert.match(first.cookie, /Max-Age=43200/);
  const updated = await sessions.activate(token(first), { provider: 'deepseek', model: 'deepseek-v4-pro', thinking: true });
  assert.equal(updated.status.model, 'deepseek-v4-pro');
  assert.equal(updated.status.thinking, true);
  assert.equal(sessions.read(token(updated)).connection.apiKey, connection.apiKey);
  await assert.rejects(sessions.activate(token(updated), { provider: 'compatible', baseURL: 'https://api.example.com/v1', model: 'other' }), { status: 401 });
});
