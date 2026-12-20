// The figures on a gig's settlement. Pure, so it can be tested without a database. All money is worked in cents.
import { contractorAssignmentCost } from './financialReports.js';
import { statusBucket } from './inquiryStatusBucket.js';

export const COMMISSION_BASES = ['full', 'band_fee', 'musician_pay'];

const cents = (value) => Math.round((Number(value) || 0) * 100);
const dollars = (value) => value / 100;
const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);

function lineCents(item) {
  if (item?.type === 'perUnit') return cents((Number(item.unitCount) || 0) * (Number(item.ratePerUnit) || 0));
  return cents(item?.amount);
}

export const contractValueCents = (contract) => sum([...(contract?.snapshot?.lineItems || []), ...(contract?.snapshot?.offerings || [])], lineCents);

export function normalizeCommission(input, fallback = {}) {
  const rate = Number(input?.commissionRate ?? fallback.rate ?? 0);
  const base = input?.commissionBase ?? fallback.base ?? 'full';
  return { rate: Number.isFinite(rate) ? Math.min(100, Math.max(0, rate)) : 0, base: COMMISSION_BASES.includes(base) ? base : 'full' };
}

export function buildSettlement({ event, booking = null, invoices = [], contract = null, contractors = [], statuses = [], commission, bandFeeCents = null }) {
  const contractorById = new Map(contractors.map((contractor) => [contractor.id, contractor]));
  const statusById = new Map(statuses.map((status) => [status.id, status]));
  const warnings = [];
  const blockers = [];

  const musicians = [];
  let tentative = 0;
  for (const assignment of event.contractorBookings || []) {
    const bucket = statusBucket(statusById.get(assignment.inquiryStatusId));
    if (bucket === 'unavailable') continue;
    if (bucket === 'tentative') { tentative += 1; continue; }
    const contractor = contractorById.get(assignment.contractorId);
    const name = contractor ? `${contractor.firstName || ''} ${contractor.lastName || ''}`.trim() : 'Unknown musician';
    const total = contractor ? contractorAssignmentCost(assignment, contractor) : null;
    if (total === null) { blockers.push(`${name} has no pricing tier, so their fee is unknown.`); continue; }
    const tiers = contractor.pricingTiers || [];
    const tier = tiers.find((item) => item.id === assignment.pricingTierId) || tiers[0];
    const fee = cents(tier.price);
    const paid = assignment.paymentStatus === 'paid' ? cents(assignment.paidAmount) : 0;
    musicians.push({ name, tier: tier.name || '', fee, overtime: cents(total) - fee, total: cents(total), paid, isPaid: assignment.paymentStatus === 'paid' });
  }
  if (tentative) blockers.push(`${tentative} musician${tentative === 1 ? ' is' : 's are'} still tentative. Confirm or remove them first.`);

  const sent = invoices.filter((invoice) => invoice.status !== 'void' && invoice.status !== 'draft');
  const invoiced = sum(sent, (invoice) => sum(invoice.snapshot?.lineItems || [], lineCents));
  const collected = sum(invoices.filter((invoice) => invoice.status !== 'void'), (invoice) => cents(invoice.paidAmount));
  const contracted = contractValueCents(contract);
  const bandFee = bandFeeCents ?? (contracted || invoiced);
  // What the client owes is the larger of the signed contract and what has been billed (overtime and extras).
  const totalDue = Math.max(contracted, invoiced) || bandFee;
  const deposit = cents(booking?.depositAmount);
  const depositOutsideInvoices = booking?.depositPaid ? Math.max(0, deposit - collected) : 0;
  const received = collected + depositOutsideInvoices;
  const balanceDue = Math.max(0, totalDue - received);

  const expenses = (event.otherExpenses || []).map((expense) => ({ description: expense.description || expense.name || expense.category || 'Expense', amount: cents(expense.amount), isPaid: !!expense.paid }));
  const musicianPay = sum(musicians, (row) => row.total);
  const expenseTotal = sum(expenses, (row) => row.amount);
  const baseAmount = { full: totalDue, band_fee: bandFee, musician_pay: musicianPay }[commission.base];
  const commissionAmount = Math.round((baseAmount * commission.rate) / 100);

  if (!booking) warnings.push('This event did not come from a booking, so no invoices or contract are linked. Enter the band fee.');
  if (contracted > invoiced) warnings.push(`$${dollars(contracted - invoiced).toFixed(2)} of the signed contract has not been invoiced.`);
  if (balanceDue > 0) warnings.push(`The client still owes $${dollars(balanceDue).toFixed(2)}.`);
  const unpaid = musicians.filter((row) => !row.isPaid).length;
  if (unpaid) warnings.push(`${unpaid} musician${unpaid === 1 ? ' has' : 's have'} not been marked paid.`);
  if (expenses.some((row) => !row.isPaid)) warnings.push('Some expenses are not marked paid.');

  const money = (row, keys) => ({ ...row, ...Object.fromEntries(keys.map((key) => [key, dollars(row[key])])) });
  return {
    eventName: event.name || '',
    eventDate: event.eventDate || '',
    bandFee: dollars(bandFee),
    extras: dollars(totalDue - bandFee),
    totalDue: dollars(totalDue),
    received: dollars(received),
    balanceDue: dollars(balanceDue),
    musicians: musicians.map((row) => money(row, ['fee', 'overtime', 'total', 'paid'])),
    musicianPay: dollars(musicianPay),
    expenses: expenses.map((row) => money(row, ['amount'])),
    expenseTotal: dollars(expenseTotal),
    commission: { rate: commission.rate, base: commission.base, baseAmount: dollars(baseAmount), amount: dollars(commissionAmount) },
    net: dollars(totalDue - commissionAmount - expenseTotal - musicianPay),
    warnings,
    blockers,
  };
}
