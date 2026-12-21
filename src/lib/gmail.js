import { apiFetch } from '../context/AuthContext';

export const getGmailStatus = () => apiFetch('/gmail/status');
export async function startGmailConnect() { return (await apiFetch('/gmail/connect-url', { method: 'POST' })).url; }
export const syncGmail = () => apiFetch('/gmail/sync', { method: 'POST' });
export async function disconnectGmail() { return (await apiFetch('/gmail/connection', { method: 'DELETE' })).gmail; }
