import { apiFetch } from '../context/AuthContext';

const path = (eventId) => `/settlements/${encodeURIComponent(eventId)}`;

export const listSettlements = async () => (await apiFetch('/settlements')).events;
export const getSettlement = (eventId) => apiFetch(path(eventId));
export const saveSettlement = (eventId, values) => apiFetch(path(eventId), { method: 'PUT', body: JSON.stringify(values) });
export const closeSettlement = (eventId) => apiFetch(`${path(eventId)}/close`, { method: 'POST' });
export const reopenSettlement = (eventId) => apiFetch(`${path(eventId)}/reopen`, { method: 'POST' });

export const BASE_LABELS = { full: 'Full total due', band_fee: 'Client’s band fee', musician_pay: 'Musicians’ pay' };

export const money = (value) => (Number(value) || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

// The settlement as rows, shared by the screen and the PDF.
export function summaryRows(figures) {
  return [
    ['Band fee', figures.bandFee],
    ...(figures.extras ? [['Overtime and extras', figures.extras]] : []),
    ['Total due from client', figures.totalDue, true],
    ['Received', -figures.received],
    ['Balance due from client', figures.balanceDue, true],
    [`Commission ${figures.commission.rate}% of ${BASE_LABELS[figures.commission.base].toLowerCase()} (${money(figures.commission.baseAmount)})`, -figures.commission.amount],
    ['Expenses', -figures.expenseTotal],
    ['Musicians', -figures.musicianPay],
    ['Left for the business', figures.net, true],
  ];
}
