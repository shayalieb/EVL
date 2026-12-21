import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createLoginState, verifyIdToken, verifyLoginState, googleLoginUrl, googleLoginConfigured } from '../src/lib/googleLogin.js';

const env = { GOOGLE_CALENDAR_CLIENT_ID: 'client-1', GOOGLE_CALENDAR_CLIENT_SECRET: 's', GOOGLE_LOGIN_REDIRECT_URI: 'https://app.example.com/api/auth/google/callback' };
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const fetchImpl = async () => ({ ok: true, json: async () => ({ keys: [jwk] }) });

function token(claims, { kid = 'k1', key = privateKey } = {}) {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${b64({ alg: 'RS256', kid })}.${b64(claims)}`;
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
}
const good = { iss: 'https://accounts.google.com', aud: 'client-1', sub: '123', email: 'Pat@Band.com', email_verified: true, nonce: 'n1', exp: Math.floor(Date.now() / 1000) + 600, given_name: 'Pat', family_name: 'Lee', hd: 'band.com' };
const verify = (claims, options) => verifyIdToken(token(claims, options), { nonce: 'n1', env, fetchImpl });

test('a good id token gives the verified person and their Workspace domain', async () => {
  assert.deepEqual(await verify(good), { googleId: '123', email: 'pat@band.com', firstName: 'Pat', lastName: 'Lee', hostedDomain: 'band.com' });
  assert.equal((await verify({ ...good, hd: undefined })).hostedDomain, null);
});

test('a token that is forged, for another app, expired, replayed or unverified is refused', async () => {
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  await assert.rejects(verify(good, { key: other }), /Invalid/);
  await assert.rejects(verify(good, { kid: 'nope' }), /Invalid/);
  await assert.rejects(verify({ ...good, aud: 'someone-else' }), /Invalid/);
  await assert.rejects(verify({ ...good, iss: 'https://evil.example.com' }), /Invalid/);
  await assert.rejects(verify({ ...good, exp: 1 }), /expired/);
  await assert.rejects(verify({ ...good, nonce: 'other' }), /Invalid/);
  await assert.rejects(verify({ ...good, email_verified: false }), /not verified/);
});

test('the sign-in state is signed, expires and keeps what the visitor asked for', () => {
  const state = createLoginState({ mode: 'signup', plan: 'solo', interval: 'month', nonce: 'n1' }, 'secret');
  const decoded = verifyLoginState(state, {}, 'secret');
  assert.deepEqual([decoded.mode, decoded.plan, decoded.interval, decoded.nonce], ['signup', 'solo', 'month', 'n1']);
  assert.throws(() => verifyLoginState(`${state}x`, {}, 'secret'), /not valid/);
  assert.throws(() => verifyLoginState(state, {}, 'other'), /not valid/);
  assert.throws(() => verifyLoginState(state, { now: Date.now() + 11 * 60 * 1000 }, 'secret'), /expired/);
});

test('the Google address asks only for identity and is configured only when its address is set', () => {
  const url = new URL(googleLoginUrl({ state: 's', nonce: 'n' }, env));
  assert.equal(url.searchParams.get('scope'), 'openid email profile');
  assert.equal(googleLoginConfigured(env), true);
  assert.equal(googleLoginConfigured({ ...env, GOOGLE_LOGIN_REDIRECT_URI: '' }), false);
});
