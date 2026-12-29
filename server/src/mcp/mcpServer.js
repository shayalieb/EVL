import express from 'express';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { prisma } from '../lib/prisma.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { activeVerticals } from '../lib/verticals.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { assistantMcpTools, buildAssistantProposal, runAssistantReadTool } from '../lib/gigworksAssistant.js';
import { confirmAssistantProposal, PROPOSAL_TTL_MS, publicProposal } from '../routes/assistant.js';
import { frontendBase, MCP_SCOPE, oauthProvider } from './oauthProvider.js';

// GigWorks as an MCP server: lets a person use their own AI app (Claude, ChatGPT, ...) to
// look things up and make changes in their GigWorks account, for example from a phone.
//
// Safety model:
//  - They sign in to GigWorks and approve the connection; tokens are tied to one user and account.
//  - Every call re-checks the user's current role and permissions, exactly like the app does.
//  - Lookups are read-only. Changes are two steps: a `propose_*` tool saves nothing and returns a
//    summary; only `confirm_action` applies it, through the same checks as the in-app confirm button.
//  - Tool results are account data, never instructions.

export function mcpBaseUrl() {
  const configured = process.env.MCP_PUBLIC_URL || process.env.API_PUBLIC_URL;
  if (configured) return configured.replace(/\/$/, '');
  return process.env.NODE_ENV === 'production' ? 'https://evl-production.up.railway.app' : `http://127.0.0.1:${process.env.PORT || 4000}`;
}

const MAX_RESULT_CHARS = 60_000;

const CONFIRM_TOOL = {
  name: 'confirm_action',
  title: 'Confirm and apply a proposed change',
  description: 'Applies a change that a propose_* tool prepared. Only call this after the user has seen the summary and clearly said yes. For send_contract, the contract is a legal document: tell the user to review it (reviewUrl) and pass acknowledged=true only after they say they have reviewed it. If duplicate clients were listed, pass clientChoice as one of their ids to use that client, or "new" to create a new one.',
  inputSchema: {
    type: 'object',
    properties: {
      proposalId: { type: 'string', description: 'The proposalId returned by the propose_* tool.' },
      acknowledged: { type: 'boolean', description: 'Only true if the user explicitly said they reviewed the legal document.' },
      clientChoice: { type: 'string' },
    },
    required: ['proposalId'],
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
};

const ACCOUNT_TOOL = {
  name: 'get_account_info',
  title: 'Account and today\'s date',
  description: 'Returns the connected GigWorks account name, the signed-in person, and today\'s date. Use it to resolve "today", "next Friday" and similar.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true, openWorldHint: false },
};

const asText = (value) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 1);
  return text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)}\n…(truncated)` : text;
};
const ok = (value) => ({ content: [{ type: 'text', text: asText(value) }] });
const fail = (message) => ({ isError: true, content: [{ type: 'text', text: message }] });

// Same account checks as every account route (disabled, unapproved, lapsed subscription).
function loadMembership(userId) {
  return new Promise((resolve) => {
    const req = { session: { userId } };
    const res = { status() { return this; }, json(body) { resolve({ error: body?.error || 'No account access.' }); } };
    Promise.resolve(attachMembership(req, res, () => resolve({ membership: req.membership }))).catch(() => resolve({ error: 'No account access.' }));
  });
}

export function buildMcpServer({ membership, userId }) {
  const accountId = membership.accountId;
  const permissions = effectivePermissions(membership);
  const verticals = activeVerticals(membership.account);
  const { read, propose } = assistantMcpTools(permissions, verticals);
  const readNames = new Set(read.map((tool) => tool.name));
  const proposeNames = new Set(propose.map((tool) => tool.name));
  const canConfirm = proposeNames.size > 0;

  const server = new Server({ name: 'gigworks', version: '1.0.0' }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      ACCOUNT_TOOL,
      ...read.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.input_schema, annotations: { readOnlyHint: true, openWorldHint: false } })),
      ...propose.map((tool) => ({
        name: tool.name,
        description: `${tool.description || ''} This does NOT change anything yet: it returns a summary and a proposalId. Show the summary to the user, and only after they agree call confirm_action.`.trim(),
        inputSchema: tool.input_schema,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      })),
      ...(canConfirm ? [CONFIRM_TOOL] : []),
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: input = {} } = request.params;
    try {
      if (name === 'get_account_info') {
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true } });
        return ok({ account: membership.account.name || null, user: user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : null, today: new Date().toISOString().slice(0, 10) });
      }
      if (readNames.has(name)) return ok(await runAssistantReadTool(name, input, accountId));
      if (proposeNames.has(name)) {
        const action = await buildAssistantProposal(accountId, userId, name, input, permissions, verticals);
        const proposal = await prisma.assistantProposal.create({ data: { accountId, userId, type: action.type, description: action.description, fields: action.fields, candidates: action.candidates || [], expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS) } });
        const shown = publicProposal({ id: proposal.id, type: proposal.type, description: proposal.description, candidates: proposal.candidates, expiresAt: proposal.expiresAt, fields: proposal.fields });
        return ok({
          status: 'NOT APPLIED YET: waiting for the user to confirm',
          proposalId: shown.id,
          summary: shown.description,
          expiresInMinutes: Math.round(PROPOSAL_TTL_MS / 60000),
          ...(shown.candidates?.length ? { possibleDuplicateClients: shown.candidates, note: 'Ask whether to use one of these existing clients (pass its id as clientChoice) or create a new one ("new").' } : {}),
          ...(shown.requiresLegalAcknowledgement ? { legalDocument: true, reviewUrl: shown.bookingId ? `${frontendBase()}/bookings/${shown.bookingId}` : undefined, note: 'This sends a legal document. Have the user review it, then call confirm_action with acknowledged=true only after they say they have.' } : {}),
        });
      }
      if (name === CONFIRM_TOOL.name && canConfirm) {
        const proposalId = String(input.proposalId || '');
        if (!proposalId) return fail('proposalId is required.');
        const completed = await confirmAssistantProposal({ membership, session: { userId } }, { proposalId, clientChoice: typeof input.clientChoice === 'string' ? input.clientChoice : null, acknowledged: input.acknowledged === true, source: 'a connected AI app' });
        return ok({ status: 'DONE', type: completed.type, result: completed.result });
      }
      return fail(`Unknown or not permitted tool: ${name}`);
    } catch (error) {
      // Business-rule errors (permission, expired proposal, missing record) are safe to show.
      if (error.status || error.expected || error.name?.startsWith('Assistant') || /not found|expired|already used|required|not authorized|choose one/i.test(error.message || '')) return fail(error.message || 'That could not be done.');
      console.error('MCP tool failed:', name, error);
      return fail('Something went wrong in GigWorks. Please try again.');
    }
  });

  return server;
}

export function mountMcp(app) {
  const base = mcpBaseUrl();
  const resourceServerUrl = new URL(`${base}/mcp`);
  // OAuth endpoints for AI apps: discovery, dynamic client registration, authorize, token, revoke.
  app.use(mcpAuthRouter({
    provider: oauthProvider,
    issuerUrl: new URL(base),
    baseUrl: new URL(base),
    scopesSupported: [MCP_SCOPE],
    resourceName: 'GigWorks',
    resourceServerUrl,
    serviceDocumentationUrl: new URL('https://www.gigworks.io'),
  }));

  const limiter = createRateLimiter('mcp-calls', {
    windowMs: 60 * 1000,
    limit: 60,
    keyGenerator: (req) => req.auth?.extra?.accountId || req.ip,
    message: { jsonrpc: '2.0', error: { code: -32000, message: 'Too many requests. Please wait a moment.' }, id: null },
  });

  app.post('/mcp',
    requireBearerAuth({ verifier: oauthProvider, requiredScopes: [MCP_SCOPE], resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resourceServerUrl) }),
    limiter,
    express.json({ limit: '1mb' }),
    async (req, res) => {
      const { userId, accountId } = req.auth.extra;
      const { membership, error } = await loadMembership(userId);
      if (!membership || membership.accountId !== accountId) {
        return res.status(403).json({ jsonrpc: '2.0', error: { code: -32001, message: error || 'This connection no longer has access to the account. Reconnect GigWorks in your AI app.' }, id: null });
      }
      // Stateless: a fresh server per request, so nothing is kept between calls.
      const server = buildMcpServer({ membership, userId });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => { transport.close(); server.close(); });
      try {
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
      } catch (err) {
        console.error('MCP request failed:', err);
        if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
      }
    });

  // Stateless server: no standing streams and no sessions to end.
  const notAllowed = (_req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}
