import { apiFetch } from '../context/AuthContext';

const post = (path, body) => apiFetch(`/ai${path}`, { method: 'POST', body: JSON.stringify(body) });

export const readInquiry = (text) => post('/inquiry', { text });
export const draftReply = (body) => post('/reply', body);
export const buildSetLists = (body) => post('/set-list', body);
export const buildRunOfShow = async (body) => (await post('/run-of-show', body)).items;
export const checkSettlement = async (eventId) => (await post('/settlement-check', { eventId })).findings;
export const getBriefing = async () => (await apiFetch('/ai/briefing')).items;
export const summarizeBriefing = async () => (await post('/briefing/summary', {})).summary;
export const getStaffing = (eventId) => apiFetch(`/ai/staffing/${encodeURIComponent(eventId)}`);
