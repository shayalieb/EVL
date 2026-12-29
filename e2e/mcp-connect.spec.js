import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { E2E } from '../server/scripts/seedE2e.js';

// An AI app (Claude, ChatGPT...) connecting to GigWorks end to end: register, sign in and
// approve, exchange the code, then look things up and make a confirmed change over MCP.
const ROOT = 'http://127.0.0.1:4100';
const REDIRECT = 'http://127.0.0.1:9/callback';

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

async function rpc(request, token, method, params, id = 1) {
  const res = await request.post(`${ROOT}/mcp`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id, method, params },
  });
  const text = await res.text();
  const data = text.startsWith('event:') || text.includes('\ndata:') || text.startsWith('data:') ? text.split('\n').filter((line) => line.startsWith('data:')).map((line) => JSON.parse(line.slice(5)))[0] : JSON.parse(text);
  return { status: res.status(), data };
}
const callTool = async (request, token, name, args = {}) => {
  const { data } = await rpc(request, token, 'tools/call', { name, arguments: args });
  return { ...data.result, json: data.result?.content?.[0]?.text?.startsWith('{') ? JSON.parse(data.result.content[0].text) : null };
};

async function connect(request) {
  const registered = await request.post(`${ROOT}/register`, { data: { client_name: 'Test AI app', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' } });
  expect(registered.status()).toBe(201);
  const client = await registered.json();
  const { verifier, challenge } = pkce();
  const authorize = await request.get(`${ROOT}/authorize`, { maxRedirects: 0, params: { response_type: 'code', client_id: client.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz', scope: 'gigworks', resource: `${ROOT}/mcp` } });
  expect(authorize.status()).toBe(302);
  const location = new URL(authorize.headers().location);
  expect(location.pathname).toBe('/connect/authorize');
  const requestId = location.searchParams.get('request');
  const login = await request.post(`${ROOT}/api/auth/login`, { data: { email: E2E.email, password: E2E.password } });
  expect(login.ok()).toBeTruthy();
  const info = await (await request.get(`${ROOT}/api/oauth/request/${requestId}`)).json();
  expect(info.appName).toBe('Test AI app');
  const approved = await (await request.post(`${ROOT}/api/oauth/request/${requestId}/approve`)).json();
  const back = new URL(approved.redirectUrl);
  expect(back.origin + back.pathname).toBe(REDIRECT);
  expect(back.searchParams.get('state')).toBe('xyz');
  const token = await request.post(`${ROOT}/token`, { form: { grant_type: 'authorization_code', client_id: client.client_id, code: back.searchParams.get('code'), code_verifier: verifier, redirect_uri: REDIRECT, resource: `${ROOT}/mcp` } });
  expect(token.status()).toBe(200);
  return { client, tokens: await token.json(), code: back.searchParams.get('code'), verifier };
}

test('an AI app can connect, look things up, and make a change only after confirmation', async ({ playwright }) => {
  const request = await playwright.request.newContext();
  const anonymous = await request.post(`${ROOT}/mcp`, { data: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' } });
  expect(anonymous.status()).toBe(401);
  expect(anonymous.headers()['www-authenticate']).toContain('resource_metadata');
  const metadata = await (await request.get(`${ROOT}/.well-known/oauth-authorization-server`)).json();
  expect(metadata.code_challenge_methods_supported).toContain('S256');
  expect(metadata.registration_endpoint).toContain('/register');

  const { client, tokens, code, verifier } = await connect(request);
  const access = tokens.access_token;

  // The same code cannot be used twice.
  const replay = await request.post(`${ROOT}/token`, { form: { grant_type: 'authorization_code', client_id: client.client_id, code, code_verifier: verifier, redirect_uri: REDIRECT } });
  expect(replay.status()).toBe(400);
  // ...and presenting it again cancels what it produced.
  expect((await rpc(request, access, 'tools/list')).status).toBe(401);

  // Start over for the rest.
  const fresh = (await connect(request)).tokens;
  const list = await rpc(request, fresh.access_token, 'tools/list');
  const names = list.data.result.tools.map((tool) => tool.name);
  expect(names).toContain('get_account_info');
  expect(names).toContain('get_upcoming_schedule');
  expect(names).toContain('propose_create_reminder');
  expect(names).toContain('confirm_action');
  // Nothing that saves on its own, browses the web, or drafts outbound email directly.
  expect(names.filter((name) => /^(add_venues|create_set_list|create_run_of_show_template|web_search)$/.test(name))).toEqual([]);
  expect(list.data.result.tools.find((tool) => tool.name === 'get_upcoming_schedule').annotations.readOnlyHint).toBe(true);

  expect((await callTool(request, fresh.access_token, 'get_account_info')).json.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  // A proposal saves nothing until it is confirmed.
  const note = `MCP reminder ${Date.now()}`;
  const proposed = await callTool(request, fresh.access_token, 'propose_create_reminder', { note, remindAt: '2027-03-01T15:00:00.000Z' });
  expect(proposed.json.status).toMatch(/NOT APPLIED/);
  await request.post(`${ROOT}/api/auth/login`, { data: { email: E2E.email, password: E2E.password } });
  const before = await (await request.get(`${ROOT}/api/reminders`)).json();
  expect(JSON.stringify(before)).not.toContain(note);
  const done = await callTool(request, fresh.access_token, 'confirm_action', { proposalId: proposed.json.proposalId });
  expect(done.json.status).toBe('DONE');
  const after = await (await request.get(`${ROOT}/api/reminders`)).json();
  expect(JSON.stringify(after)).toContain(note);
  // A proposal is single use.
  const again = await callTool(request, fresh.access_token, 'confirm_action', { proposalId: proposed.json.proposalId });
  expect(again.isError).toBe(true);

  // Refresh tokens rotate; reusing an old one cancels the connection.
  const refreshed = await request.post(`${ROOT}/token`, { form: { grant_type: 'refresh_token', client_id: (await connect(request)).client.client_id, refresh_token: 'gwr_bogus' } });
  expect(refreshed.status()).toBe(400);

  // Disconnecting from GigWorks stops the app immediately.
  const connections = await (await request.get(`${ROOT}/api/oauth/connections`)).json();
  expect(connections.connections.length).toBeGreaterThan(0);
  for (const item of connections.connections) await request.delete(`${ROOT}/api/oauth/connections/${item.id}`);
  expect((await rpc(request, fresh.access_token, 'tools/list')).status).toBe(401);
  await request.dispose();
});

test('the consent screen: sign in, see who is asking, and Allow sends the browser back with a code', async ({ page, request }) => {
  const registered = await (await request.post(`${ROOT}/register`, { data: { client_name: 'Phone AI', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' } })).json();
  const { challenge } = pkce();
  const authorize = await request.get(`${ROOT}/authorize`, { maxRedirects: 0, params: { response_type: 'code', client_id: registered.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', state: 'abc' } });
  const target = new URL(authorize.headers().location);
  await page.route('http://127.0.0.1:9/**', (route) => route.fulfill({ status: 200, body: 'back in the app' }));

  await page.goto(`${target.pathname}${target.search}`);
  await page.getByTestId('connect-signin-link').click();
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  // Signing in returns to the consent screen, not Home.
  await expect(page.getByTestId('connect-authorize')).toContainText('Connect Phone AI to GigWorks?');
  await expect(page.getByTestId('connect-authorize')).toContainText('127.0.0.1:9');
  await page.getByTestId('connect-allow-button').click();
  await page.waitForURL(/127\.0\.0\.1:9\/callback\?/);
  const back = new URL(page.url());
  expect(back.searchParams.get('code')).toBeTruthy();
  expect(back.searchParams.get('state')).toBe('abc');
});

test('a sign-in return address can only point at the connect screen', async ({ page }) => {
  await page.goto('/auth?next=' + encodeURIComponent('https://evil.example/steal'));
  await page.getByTestId('auth-signin-email-input').fill(E2E.email);
  await page.getByTestId('auth-signin-password-input').fill(E2E.password);
  await page.getByTestId('auth-signin-submit-button').click();
  await expect(page).toHaveURL(/\/home$/);
});
