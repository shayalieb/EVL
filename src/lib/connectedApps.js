import { apiFetch } from '../context/AuthContext';

export const getConnectRequest = (id) => apiFetch(`/oauth/request/${encodeURIComponent(id)}`);
export const approveConnectRequest = (id) => apiFetch(`/oauth/request/${encodeURIComponent(id)}/approve`, { method: 'POST' });
export const denyConnectRequest = (id) => apiFetch(`/oauth/request/${encodeURIComponent(id)}/deny`, { method: 'POST' });
export const listConnectedApps = async () => (await apiFetch('/oauth/connections')).connections;
export const disconnectApp = (id) => apiFetch(`/oauth/connections/${encodeURIComponent(id)}`, { method: 'DELETE' });

// The address people paste into Claude, ChatGPT and other AI apps.
export const MCP_URL = import.meta.env.PROD ? 'https://evl-production.up.railway.app/mcp' : 'http://127.0.0.1:4000/mcp';
