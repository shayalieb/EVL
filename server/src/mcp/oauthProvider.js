import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { InvalidClientMetadataError, InvalidGrantError, InvalidTokenError, InvalidRequestError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { prisma } from '../lib/prisma.js';

// Lets AI apps (Claude, ChatGPT, ...) sign a GigWorks user in and act on their behalf.
// The sign-in itself happens on the GigWorks consent screen; this file owns the clients,
// codes and tokens. Tokens are random, shown once, and stored only as SHA-256 hashes.

export const MCP_SCOPE = 'gigworks';
const AUTH_REQUEST_TTL_MS = 15 * 60 * 1000;
const CODE_TTL_MS = 5 * 60 * 1000;
export const ACCESS_TTL_MS = 60 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const newToken = (prefix) => `${prefix}_${randomBytes(32).toString('base64url')}`;

export function frontendBase() {
  return (process.env.FRONTEND_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
}

// A redirect target must be https, or plain http only on this machine (for local tools).
export function isAllowedRedirectUri(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.username || url.password || url.hash) return false;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

class ClientsStore {
  async getClient(clientId) {
    if (typeof clientId !== 'string' || clientId.length > 100) return undefined;
    const row = await prisma.oAuthClient.findUnique({ where: { id: clientId } });
    return row ? { ...row.metadata, client_id: row.id } : undefined;
  }

  async registerClient(client) {
    // Public clients only: they prove themselves with PKCE, so there is no secret to store.
    if (client.token_endpoint_auth_method !== 'none') throw new InvalidClientMetadataError('Only public clients (token_endpoint_auth_method "none") are supported.');
    const redirects = client.redirect_uris || [];
    if (!redirects.length || redirects.length > 10 || !redirects.every((uri) => isAllowedRedirectUri(String(uri)))) {
      throw new InvalidClientMetadataError('redirect_uris must be https URLs (or http on localhost).');
    }
    const name = String(client.client_name || '').trim().slice(0, 100) || 'AI app';
    const clientId = client.client_id || randomUUID();
    const metadata = {
      client_name: name,
      redirect_uris: redirects.map(String),
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: MCP_SCOPE,
    };
    await prisma.oAuthClient.create({ data: { id: clientId, metadata } });
    return { ...metadata, client_id: clientId, client_id_issued_at: client.client_id_issued_at || Math.floor(Date.now() / 1000) };
  }
}

async function issueTokens({ clientId, userId, accountId, scopes, resource, familyId }) {
  const access = newToken('gwa');
  const refresh = newToken('gwr');
  const base = { clientId, userId, accountId, scopes, resource: resource || null, familyId };
  await prisma.oAuthToken.createMany({
    data: [
      { ...base, tokenHash: sha256(access), kind: 'access', expiresAt: new Date(Date.now() + ACCESS_TTL_MS) },
      { ...base, tokenHash: sha256(refresh), kind: 'refresh', expiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
    ],
  });
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_MS / 1000, refresh_token: refresh, scope: scopes.join(' ') };
}

// Called by the consent screen once the signed-in person approves: returns the URL to send
// the browser back to the AI app with a one-time code.
export async function approveAuthRequest({ requestId, userId, accountId }) {
  const request = await prisma.oAuthAuthRequest.findUnique({ where: { id: requestId } });
  if (!request || request.expiresAt < new Date()) throw new InvalidRequestError('This connection request expired. Start again from the app.');
  const code = newToken('gwc');
  await prisma.$transaction([
    prisma.oAuthToken.create({
      data: {
        tokenHash: sha256(code), kind: 'code', clientId: request.clientId, userId, accountId, scopes: request.scopes,
        codeChallenge: request.codeChallenge, redirectUri: request.redirectUri, resource: request.resource,
        familyId: randomUUID(), expiresAt: new Date(Date.now() + CODE_TTL_MS),
      },
    }),
    prisma.oAuthAuthRequest.delete({ where: { id: request.id } }),
  ]);
  const target = new URL(request.redirectUri);
  target.searchParams.set('code', code);
  if (request.state) target.searchParams.set('state', request.state);
  return target.toString();
}

export async function denyAuthRequest(requestId) {
  const request = await prisma.oAuthAuthRequest.findUnique({ where: { id: requestId } });
  if (!request) return null;
  await prisma.oAuthAuthRequest.delete({ where: { id: request.id } });
  const target = new URL(request.redirectUri);
  target.searchParams.set('error', 'access_denied');
  if (request.state) target.searchParams.set('state', request.state);
  return target.toString();
}

export const oauthProvider = {
  clientsStore: new ClientsStore(),

  async authorize(client, params, res) {
    const request = await prisma.oAuthAuthRequest.create({
      data: {
        clientId: client.client_id,
        redirectUri: params.redirectUri,
        codeChallenge: params.codeChallenge,
        state: params.state || null,
        scopes: [MCP_SCOPE],
        resource: params.resource ? params.resource.toString() : null,
        expiresAt: new Date(Date.now() + AUTH_REQUEST_TTL_MS),
      },
    });
    // The person signs in and approves on the GigWorks site, not here.
    res.redirect(`${frontendBase()}/connect/authorize?request=${encodeURIComponent(request.id)}`);
  },

  async challengeForAuthorizationCode(client, authorizationCode) {
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256(authorizationCode) } });
    if (!row || row.kind !== 'code' || row.clientId !== client.client_id || !row.codeChallenge) throw new InvalidGrantError('Invalid authorization code.');
    return row.codeChallenge;
  },

  async exchangeAuthorizationCode(client, authorizationCode, _codeVerifier, redirectUri) {
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256(authorizationCode) } });
    if (!row || row.kind !== 'code' || row.clientId !== client.client_id) throw new InvalidGrantError('Invalid authorization code.');
    // A code works once. Presenting it again means it leaked: cancel everything it produced.
    if (row.usedAt) {
      await prisma.oAuthToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new InvalidGrantError('This authorization code was already used.');
    }
    if (row.expiresAt < new Date()) throw new InvalidGrantError('This authorization code expired.');
    if (redirectUri && redirectUri !== row.redirectUri) throw new InvalidGrantError('redirect_uri does not match the authorization request.');
    const claimed = await prisma.oAuthToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw new InvalidGrantError('This authorization code was already used.');
    return issueTokens({ clientId: row.clientId, userId: row.userId, accountId: row.accountId, scopes: row.scopes, resource: row.resource, familyId: row.familyId });
  },

  async exchangeRefreshToken(client, refreshToken) {
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!row || row.kind !== 'refresh' || row.clientId !== client.client_id || row.revokedAt) throw new InvalidGrantError('Invalid refresh token.');
    if (row.usedAt) {
      // Refresh tokens rotate. An old one coming back means two parties hold it: cancel the family.
      await prisma.oAuthToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new InvalidGrantError('This refresh token was already used.');
    }
    if (row.expiresAt < new Date()) throw new InvalidGrantError('This refresh token expired. Connect the app again.');
    const claimed = await prisma.oAuthToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw new InvalidGrantError('This refresh token was already used.');
    // The old access token(s) from this grant stop working as the new pair is issued.
    await prisma.oAuthToken.updateMany({ where: { familyId: row.familyId, kind: 'access', revokedAt: null }, data: { revokedAt: new Date() } });
    return issueTokens({ clientId: row.clientId, userId: row.userId, accountId: row.accountId, scopes: row.scopes, resource: row.resource, familyId: row.familyId });
  },

  async verifyAccessToken(token) {
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256(String(token || '')) } });
    if (!row || row.kind !== 'access' || row.revokedAt || row.expiresAt < new Date()) throw new InvalidTokenError('Invalid or expired token.');
    prisma.oAuthToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
    return { token, clientId: row.clientId, scopes: row.scopes, expiresAt: Math.floor(row.expiresAt.getTime() / 1000), resource: row.resource ? new URL(row.resource) : undefined, extra: { userId: row.userId, accountId: row.accountId, familyId: row.familyId } };
  },

  async revokeToken(client, request) {
    const row = await prisma.oAuthToken.findUnique({ where: { tokenHash: sha256(String(request.token || '')) } });
    if (!row || row.clientId !== client.client_id) return;
    await prisma.oAuthToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  },
};

// Housekeeping, run opportunistically: expired requests, codes and tokens.
export async function purgeExpiredOAuth() {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await prisma.$transaction([
    prisma.oAuthAuthRequest.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    prisma.oAuthToken.deleteMany({ where: { expiresAt: { lt: cutoff } } }),
  ]);
}
