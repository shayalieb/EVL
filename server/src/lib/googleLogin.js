import crypto from 'node:crypto';

// "Sign in with Google": the standard authorization-code flow, run on our server. The id token Google returns is checked here
// (signature against Google's published keys, issuer, audience, expiry, our nonce) before anything is trusted.
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

export const googleLoginConfigured = (env = process.env) => !!(env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET && env.GOOGLE_LOGIN_REDIRECT_URI);

const sign = (payload, secret = process.env.SESSION_SECRET) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

// The state carries what the visitor asked for (sign in, or sign up on a chosen plan), is signed, and expires. The nonce inside
// it is also kept in the visitor's own session, so a callback only works in the browser that started it.
export function createLoginState({ mode, plan, interval, groupCount, nonce, now = Date.now() }, secret) {
  const payload = Buffer.from(JSON.stringify({ mode, plan, interval, groupCount, nonce, exp: now + 10 * 60 * 1000 })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}
export function verifyLoginState(state, { now = Date.now() } = {}, secret) {
  const [payload, signature] = String(state || '').split('.');
  const expected = payload ? sign(payload, secret) : '';
  if (!payload || !signature || signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('This Google sign-in link is not valid. Please try again.');
  const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!decoded.nonce || decoded.exp < now) throw new Error('This Google sign-in link has expired. Please try again.');
  return decoded;
}

export function googleLoginUrl({ state, nonce }, env = process.env) {
  const url = new URL(AUTH_URL);
  url.searchParams.set('client_id', env.GOOGLE_CALENDAR_CLIENT_ID);
  url.searchParams.set('redirect_uri', env.GOOGLE_LOGIN_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

export async function exchangeLoginCode(code, { env = process.env, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CALENDAR_CLIENT_ID, client_secret: env.GOOGLE_CALENDAR_CLIENT_SECRET, redirect_uri: env.GOOGLE_LOGIN_REDIRECT_URI, grant_type: 'authorization_code' }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id_token) throw new Error('Google sign-in could not be completed. Please try again.');
  return data;
}

let cachedKeys = { at: 0, keys: [] };
async function googleKeys(fetchImpl) {
  if (Date.now() - cachedKeys.at < 60 * 60 * 1000 && cachedKeys.keys.length) return cachedKeys.keys;
  const response = await fetchImpl(CERTS_URL);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(data.keys)) throw new Error('Could not verify the Google sign-in.');
  cachedKeys = { at: Date.now(), keys: data.keys };
  return data.keys;
}

// Returns the person Google vouches for. Throws on anything that does not check out.
export async function verifyIdToken(idToken, { nonce, env = process.env, fetchImpl = fetch, now = Date.now() }) {
  const [header64, payload64, signature64] = String(idToken || '').split('.');
  if (!header64 || !payload64 || !signature64) throw new Error('Invalid Google sign-in.');
  const header = JSON.parse(Buffer.from(header64, 'base64url').toString('utf8'));
  if (header.alg !== 'RS256') throw new Error('Invalid Google sign-in.');
  const jwk = (await googleKeys(fetchImpl)).find((key) => key.kid === header.kid);
  if (!jwk) throw new Error('Invalid Google sign-in.');
  const valid = crypto.verify('RSA-SHA256', Buffer.from(`${header64}.${payload64}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature64, 'base64url'));
  if (!valid) throw new Error('Invalid Google sign-in.');
  const claims = JSON.parse(Buffer.from(payload64, 'base64url').toString('utf8'));
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)) throw new Error('Invalid Google sign-in.');
  if (claims.aud !== env.GOOGLE_CALENDAR_CLIENT_ID) throw new Error('Invalid Google sign-in.');
  if (!claims.exp || claims.exp * 1000 < now) throw new Error('This Google sign-in has expired. Please try again.');
  if (claims.nonce !== nonce) throw new Error('Invalid Google sign-in.');
  if (!claims.sub || !claims.email) throw new Error('Google did not share an email address.');
  if (claims.email_verified !== true) throw new Error('Your Google email address is not verified.');
  return { googleId: String(claims.sub), email: String(claims.email).toLowerCase(), firstName: claims.given_name || '', lastName: claims.family_name || '', hostedDomain: claims.hd ? String(claims.hd).toLowerCase() : null };
}
