import { useCallback, useEffect, useRef, useState } from 'react';
import FirstVisitHint from '../components/FirstVisitHint';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAgencyGroup } from '../context/AgencyGroupContext';
import AcceptPaymentModal from '../components/AcceptPaymentModal';
import FinancialExpenseForm from '../components/FinancialExpenseForm';
import { useToast } from '../components/ui/Toast';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import BookkeeperExportModal from '../components/BookkeeperExportModal';
import { authorizeFinancialExport, createFinancialExpense, financialReceiptUrl, getFinancialReports, getFinancialSummary, listContractorPaymentRequests, listFinancialTransactions, reverseFinancialTransaction, reviewContractorPaymentRequest, updateContractorPayment, uploadFinancialReceipt } from '../lib/financials';
import { exportFinancialReportCsv, exportFinancialReportPdf } from '../lib/financialReportExports';
import { useAgencyBrandingResolver } from '../lib/useAgencyBranding';

const inputClass = 'w-full min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100';
const categories = [
  ['contractor_payment', 'Contractor payment'], ['production', 'Production'], ['backline', 'Backline'], ['travel', 'Travel'],
  ['processing_fee', 'Processing fee'], ['agency_commission', 'Agency commission'], ['tax', 'Tax'], ['reimbursement', 'Reimbursement'], ['other_expense', 'Other expense'],
];
const categoryLabel = Object.fromEntries([...categories, ['client_payment', 'Client payment'], ['payment_adjustment', 'Payment adjustment'], ['reversal', 'Reversal']]);
const money = (value) => Number(value || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const today = () => new Date().toISOString().slice(0, 10);
const startOfYear = () => `${new Date().getFullYear()}-01-01`;
const emptyExpenseForm = () => ({ amount: '', category: 'contractor_payment', description: '', occurredAt: today(), paymentMethod: '', payee: '', reference: '', memo: '', groupId: '', bookingId: '', eventId: '', contractorId: '' });
const reportTabs = [['receivables', 'Who owes you'], ['payables', 'Who you owe']];
const pageSections = [['overview', 'Overview'], ['requests', 'Payment requests'], ['payments', 'Payments'], ['reports', 'Reports']];

function friendlyDate(value) {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function ReportTable({ headers, children, empty }) {
  return <div className="hidden overflow-x-auto sm:block"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400"><tr>{headers.map((header) => <th key={header.label} className={`px-4 py-3 ${header.right ? 'text-right' : ''}`}>{header.label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{children || <tr><td colSpan={headers.length} className="px-5 py-10 text-center text-slate-400">{empty}</td></tr>}</tbody></table></div>;
}

function ReceivablesReport({ report }) {
  const buckets = [['Current', report.totals.current], ['1–30 days', report.totals.days1to30], ['31–60 days', report.totals.days31to60], ['61–90 days', report.totals.days61to90], ['90+ days', report.totals.days90plus]];
  return <><div className="grid grid-cols-2 md:grid-cols-5 gap-3 p-5">{buckets.map(([label, amount]) => <Metric key={label} label={label} value={amount} color={label === 'Current' ? 'text-slate-700' : 'text-amber-700'} />)}</div><div className="divide-y divide-slate-100 border-t border-slate-100 sm:hidden">{report.rows.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-400">No outstanding client balances.</p> : report.rows.map((row) => <article key={row.invoiceId} className="space-y-3 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><Link to={`/bookings/${row.bookingId}?tab=invoices`} className="font-semibold text-indigo-600">{row.clientName}</Link><p className="truncate text-xs text-slate-400">{row.bookingName}</p></div><p className="shrink-0 font-bold text-slate-700">{money(row.balance)}</p></div><dl className="grid grid-cols-2 gap-2 text-xs"><div><dt className="font-semibold uppercase tracking-wide text-slate-400">Invoice</dt><dd className="mt-0.5 text-slate-600">#{row.invoiceNumber ?? '—'}</dd></div><div><dt className="font-semibold uppercase tracking-wide text-slate-400">Due date</dt><dd className="mt-0.5 text-slate-600">{row.dueDate ? new Date(row.dueDate).toLocaleDateString() : 'Not set'}</dd></div></dl><p className={`text-xs font-semibold ${row.overdueDays > 0 ? 'text-rose-600' : 'text-slate-500'}`}>{row.overdueDays > 0 ? `${row.overdueDays} days overdue` : 'Current'}</p></article>)}</div><ReportTable headers={[{ label: 'Client / booking' }, { label: 'Invoice' }, { label: 'Due date' }, { label: 'Age' }, { label: 'Balance', right: true }]} empty="No outstanding client balances.">{report.rows.length > 0 && report.rows.map((row) => <tr key={row.invoiceId}><td className="px-4 py-3"><Link to={`/bookings/${row.bookingId}?tab=invoices`} className="font-semibold text-indigo-600 hover:text-indigo-700">{row.clientName}</Link><p className="text-xs text-slate-400">{row.bookingName}</p></td><td className="px-4 py-3 text-slate-500">#{row.invoiceNumber ?? '—'}</td><td className="px-4 py-3 text-slate-500">{row.dueDate ? new Date(row.dueDate).toLocaleDateString() : 'No due date'}</td><td className={`px-4 py-3 ${row.overdueDays > 0 ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{row.overdueDays > 0 ? `${row.overdueDays} days overdue` : 'Current'}</td><td className="px-4 py-3 text-right font-bold text-slate-700">{money(row.balance)}</td></tr>)}</ReportTable></>;
}

function PaymentStatus({ row }) {
  const styles = { overdue: 'bg-rose-100 text-rose-700', due: 'bg-amber-100 text-amber-800', missing: 'bg-slate-100 text-slate-600', upcoming: 'bg-blue-100 text-blue-700' };
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${styles[row.status] || styles.missing}`}>{row.label || 'No due date set'}</span>;
}

function PaymentActions({ row, canRecord, savingDueDate, onDueDate, onPay }) {
  if (!canRecord) return null;
  return <div className="flex w-48 shrink-0 flex-col items-end gap-2"><label className="block w-full text-[11px] font-semibold uppercase tracking-wide text-slate-400">Due date<input type="date" min="1900-01-01" max="2099-12-31" value={row.paymentDueDate || row.effectiveDueDate || ''} disabled={savingDueDate === row.assignmentId} onChange={(event) => onDueDate(row, event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-700 disabled:opacity-60" />{row.dueDateIsDefault && <span className="mt-1 block text-right text-[11px] font-normal normal-case leading-snug text-slate-400">Defaults to event date</span>}</label><button type="button" onClick={() => onPay(row)} className="min-h-10 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700">Mark paid</button></div>;
}

function PayablesReport({ report, canRecord, savingDueDate, onDueDate, onPay }) {
  return <><div className="grid sm:grid-cols-2 gap-3 p-5"><Metric label="Total contractors still to pay" value={report.total} color="text-violet-700" /><Metric label="Overdue contractor payments" value={report.overdueTotal} color="text-rose-700" /></div><div className="divide-y divide-slate-100 border-t border-slate-100 sm:hidden">{report.rows.length === 0 ? <p className="px-5 py-10 text-center text-sm text-slate-400">No unpaid contractor assignments in this period.</p> : report.rows.map((row, index) => <article key={`${row.eventId}-${row.contractorId}-${index}`} className="space-y-3 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold text-slate-700">{row.contractorName}</p><Link to={`/events/${row.eventId}?tab=financials`} className="block truncate text-sm font-medium text-indigo-600">{row.eventName}</Link><p className="text-xs text-slate-400">Event {row.eventDate || 'not scheduled'}</p></div><p className="shrink-0 font-bold text-slate-700">{money(row.expectedAmount)}</p></div><PaymentStatus row={row} /><div className="flex justify-end"><PaymentActions row={row} canRecord={canRecord} savingDueDate={savingDueDate} onDueDate={onDueDate} onPay={onPay} /></div></article>)}</div><ReportTable headers={[{ label: 'Contractor' }, { label: 'Event' }, { label: 'Payment status' }, { label: 'Expected pay', right: true }, { label: 'Action', right: true }]} empty="No unpaid contractor assignments in this period.">{report.rows.length > 0 && report.rows.map((row, index) => <tr key={`${row.eventId}-${row.contractorId}-${index}`}><td className="px-4 py-3 font-semibold text-slate-700">{row.contractorName}</td><td className="px-4 py-3"><Link to={`/events/${row.eventId}?tab=financials`} className="font-medium text-indigo-600 hover:text-indigo-700">{row.eventName}</Link><p className="mt-0.5 text-xs text-slate-400">Event {row.eventDate || 'not scheduled'}</p></td><td className="px-4 py-3"><PaymentStatus row={row} /></td><td className="px-4 py-3 text-right font-bold text-slate-700">{money(row.expectedAmount)}</td><td className="px-4 py-3 text-right"><PaymentActions row={row} canRecord={canRecord} savingDueDate={savingDueDate} onDueDate={onDueDate} onPay={onPay} /></td></tr>)}</ReportTable></>;
}

function ContractorPaymentsPanel({ rows, missingRates, canRecord, savingDueDate, onDueDate, onPay }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-800">Contractors still to pay</h2><p className="mt-1 text-xs text-slate-500">Urgent payments appear first. Add a due date or record a completed payment here.</p>{missingRates.length > 0 && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-sm font-bold text-amber-900">{missingRates.length} contractor {missingRates.length === 1 ? 'rate is' : 'rates are'} missing</p><div className="mt-2 flex flex-col items-start gap-1.5">{missingRates.slice(0, 3).map((item) => <Link key={`${item.eventId}-${item.assignmentId}`} to={`/events/${item.eventId}?tab=financials`} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">Add {item.contractorName}&apos;s rate for {item.eventName || 'untitled event'} →</Link>)}</div></div>}<div className="mt-4 divide-y divide-slate-100">{rows.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No contractor payments found.</p> : rows.map((item) => <div key={`${item.eventId}-${item.assignmentId}`} className="py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold text-slate-800">{item.contractorName}</p><dl className="mt-2 space-y-1 text-xs"><div className="flex flex-wrap gap-1"><dt className="font-semibold text-slate-500">Event:</dt><dd><Link to={`/events/${item.eventId}?tab=financials`} className="font-semibold text-indigo-600 hover:text-indigo-700">{item.eventName || 'Untitled event'}</Link>{item.eventDate && <span className="ml-1.5 text-slate-400">· {friendlyDate(item.eventDate)}</span>}</dd></div>{item.bookingId && <div className="flex flex-wrap gap-1"><dt className="font-semibold text-slate-500">Booking:</dt><dd><Link to={`/bookings/${item.bookingId}`} className="font-semibold text-indigo-600 hover:text-indigo-700">{item.bookingName || 'Open booking'}</Link></dd></div>}</dl>{item.paymentRequest && <div className="mt-2 rounded-lg border border-violet-200 bg-violet-50 p-2 text-xs text-violet-900"><p className="font-bold">Payment requested · {money(item.paymentRequest.amount)}</p>{item.paymentRequest.invoiceNumber && <p className="mt-1">Invoice/reference: {item.paymentRequest.invoiceNumber}</p>}{item.paymentRequest.note && <p className="mt-1 whitespace-pre-wrap">{item.paymentRequest.note}</p>}</div>}<div className="mt-2"><PaymentStatus row={item} /></div></div><div className="text-right"><p className="text-sm font-bold text-slate-700">{money(item.amount)}</p><PaymentActions row={item} canRecord={canRecord} savingDueDate={savingDueDate} onDueDate={onDueDate} onPay={onPay} /></div></div></div>)}</div></div>;
}

const isCorrection = (tx) => tx.category === 'reversal' || tx.category === 'payment_adjustment';

function Metric({ label, value, color }) {
  return <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className={`mt-1 text-lg font-bold ${color}`}>{money(value)}</p></div>;
}

function TransactionDetailsModal({ transaction, canAttachReceipt, receiptUploading, onReceiptUpload, onClose }) {
  if (!transaction) return null;
  const detailRows = [
    ['Direction', isCorrection(transaction) ? 'Correction of an earlier entry' : transaction.amount >= 0 ? 'Money received' : 'Money paid out'],
    ['Amount', money(Math.abs(transaction.amount))],
    ['Date', new Date(transaction.occurredAt).toLocaleDateString()],
    ['Category', categoryLabel[transaction.category] || transaction.category.replaceAll('_', ' ')],
    ['Payment method', transaction.paymentMethod ? transaction.paymentMethod.toUpperCase() : null],
    ['Paid to / vendor', transaction.metadata?.payee],
    ['Reference', transaction.reference],
    ['Managed group', transaction.group?.name],
    ['Entered by', transaction.createdBy ? `${transaction.createdBy.firstName} ${transaction.createdBy.lastName}` : 'System'],
    ['Internal note', transaction.memo],
  ].filter(([, value]) => value);
  const receipt = transaction.metadata?.receipt;
  return <Modal open onClose={onClose} title="Payment details" widthClass="max-w-2xl"><div className="space-y-4"><div><p className="text-sm font-semibold text-slate-800">{transaction.description}</p>{transaction.reversed && <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">Undone</span>}</div><dl className="divide-y divide-slate-100 rounded-lg border border-slate-200">{detailRows.map(([label, value]) => <div key={label} className="grid grid-cols-[8rem_1fr] gap-3 px-4 py-3 text-sm"><dt className="font-semibold text-slate-500">{label}</dt><dd className="text-slate-800">{value}</dd></div>)}</dl>{receipt ? <section className="rounded-lg border border-slate-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-bold text-slate-800">Receipt</h4><p className="text-xs text-slate-500">{receipt.filename}</p></div><a href={financialReceiptUrl(transaction.id, true)} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">Download</a></div>{receipt.contentType?.startsWith('image/') ? <img src={financialReceiptUrl(transaction.id)} alt={`Receipt ${receipt.filename}`} className="mt-3 max-h-80 w-full rounded-lg bg-slate-50 object-contain" /> : receipt.contentType === 'application/pdf' ? <iframe src={financialReceiptUrl(transaction.id)} title={`Receipt ${receipt.filename}`} className="mt-3 h-80 w-full rounded-lg border border-slate-100" /> : null}</section> : transaction.amount < 0 && <section className="rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-sm font-semibold text-amber-900">Receipt missing</p><p className="mt-1 text-xs text-amber-700">Optional—attach a PDF or image when documentation becomes available.</p>{canAttachReceipt && <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-white px-3 py-2 text-xs font-semibold text-indigo-700 shadow-sm"><input type="file" disabled={receiptUploading} accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif" onChange={(event) => event.target.files?.[0] && onReceiptUpload(transaction, event.target.files[0])} className="sr-only" />{receiptUploading ? 'Uploading receipt…' : 'Attach receipt'}</label>}</section>}<div className="flex flex-wrap gap-2">{transaction.relatedBooking && <Link onClick={onClose} to={`/bookings/${transaction.relatedBooking.id}`} className="rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700">Open booking</Link>}{transaction.relatedEvent && <Link onClick={onClose} to={`/events/${transaction.relatedEvent.id}?tab=financials`} className="rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700">Open event</Link>}{transaction.relatedContractor && <Link onClick={onClose} to={`/contractors?open=${encodeURIComponent(transaction.relatedContractor.id)}`} className="rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700">Open contractor</Link>}{transaction.relatedInvoice && <Link onClick={onClose} to={`/bookings/${transaction.relatedInvoice.bookingId}?tab=invoices`} className="rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700">Open invoice #{transaction.relatedInvoice.number ?? '—'}</Link>}</div></div></Modal>;
}

function displayedReports(reports, tab, search, sort) {
  if (!reports) return null;
  const copy = { ...reports, [tab]: { ...reports[tab] } };
  const source = reports[tab].rows || [];
  const rows = source.filter((row) => Object.values(row).join(' ').toLowerCase().includes(search.toLowerCase()));
  const selectors = {
    amount: (row) => row.balance ?? row.expectedAmount ?? 0,
    name: (row) => row.clientName || row.contractorName || '',
    date: (row) => row.dueDate || row.eventDate || '',
    urgency: (row) => row.overdueDays || 0,
  };
  const selector = selectors[sort] || selectors.amount;
  rows.sort((a, b) => typeof selector(a) === 'string' ? selector(a).localeCompare(selector(b)) : selector(b) - selector(a));
  copy[tab].rows = rows;
  return copy;
}

const requestStatusStyles = { submitted: 'bg-amber-100 text-amber-800', approved: 'bg-emerald-100 text-emerald-700', disputed: 'bg-rose-100 text-rose-700', paid: 'bg-indigo-100 text-indigo-700' };

function PaymentRequestQueue({ data, loading, status, setStatus, search, setSearch, page, setPage, canRecord, onReview, onPay }) {
  const counts = data?.counts || {};
  const statuses = [['submitted', 'Needs review'], ['approved', 'Approved'], ['disputed', 'Returned'], ['paid', 'Paid'], ['all', 'All']];
  return <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 p-5"><h2 className="font-bold text-slate-800">Contractor payment requests</h2><p className="mt-1 text-sm text-slate-500">Review every request before money is recorded as paid.</p><div className="mt-4 flex flex-wrap gap-2">{statuses.map(([id, label]) => <button key={id} type="button" onClick={() => { setStatus(id); setPage(1); }} className={`min-h-10 rounded-lg px-3 text-xs font-semibold ${status === id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{label}{id !== 'all' ? ` (${counts[id] || 0})` : ''}</button>)}</div><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search contractor, event, invoice, or note…" aria-label="Search payment requests" className={`${inputClass} mt-3`} /></div>{loading ? <p className="p-10 text-center text-sm text-slate-400">Loading payment requests…</p> : data?.requests?.length ? <div className="divide-y divide-slate-100">{data.requests.map((request) => <article key={request.id} className="p-5"><div className="flex flex-col justify-between gap-4 md:flex-row"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-800">{request.contractorName}</h3><span className={`rounded-full px-2 py-1 text-xs font-semibold ${requestStatusStyles[request.status]}`}>{request.status === 'submitted' ? 'Needs review' : request.status === 'disputed' ? 'Returned for update' : request.status[0].toUpperCase() + request.status.slice(1)}</span></div><Link to={`/events/${request.event.id}?tab=financials`} className="mt-1 block text-sm font-semibold text-indigo-600">{request.event.name || 'Untitled event'} · {friendlyDate(request.event.eventDate) || 'Date TBD'}</Link><p className="mt-2 text-xs text-slate-500">Submitted {new Date(request.submittedAt).toLocaleString()}</p>{request.invoiceNumber && <p className="mt-2 text-sm text-slate-700"><strong>Invoice/reference:</strong> {request.invoiceNumber}</p>}{request.note && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{request.note}</p>}{request.reviewNote && <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700"><strong>Returned because:</strong> {request.reviewNote}</p>}</div><div className="shrink-0 md:text-right"><p className="text-xl font-bold text-slate-800">{money(request.amount)}</p>{canRecord && request.status === 'submitted' && <div className="mt-3 flex flex-wrap gap-2 md:justify-end"><button type="button" onClick={() => onReview(request, 'approve')} className="min-h-10 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white">Approve</button><button type="button" onClick={() => onReview(request, 'return')} className="min-h-10 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700">Return for update</button></div>}{canRecord && request.status === 'approved' && <button type="button" onClick={() => onPay({ ...request, eventId: request.eventId, contractorName: request.contractorName, amount: request.amount })} className="mt-3 min-h-10 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white">Record payment</button>}</div></div></article>)}</div> : <p className="p-10 text-center text-sm text-slate-400">No payment requests match this view.</p>}<Pagination page={page} pageCount={data?.pageCount || 1} onChange={setPage} totalItems={data?.total || 0} pageSize={data?.pageSize || 25} testId="payment-requests-pagination" /></section>;
}

export default function FinancialsPage() {
  const { currentUser, can } = useAuth();
  const brandingFor = useAgencyBrandingResolver(currentUser?.businessInfo, currentUser?.planTier === 'agency');
  const { showToast } = useToast();
  const { groups, selectedGroup } = useAgencyGroup();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedGroupId = searchParams.get('groupId') || '';
  const requestedSection = searchParams.get('section') || 'overview';
  const activeSection = pageSections.some(([id]) => id === requestedSection) ? requestedSection : 'overview';
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerPageCount, setLedgerPageCount] = useState(1);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerSearchInput, setLedgerSearchInput] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerDirection, setLedgerDirection] = useState('');
  const [ledgerCategory, setLedgerCategory] = useState('');
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [bookkeeperExportOpen, setBookkeeperExportOpen] = useState(false);
  const [reports, setReports] = useState(null);
  const [groupId, setGroupId] = useState(requestedGroupId);
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());
  const [reportTab, setReportTab] = useState('receivables');
  const [reportSearch, setReportSearch] = useState('');
  const [reportSort, setReportSort] = useState('amount');
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showExpense, setShowExpense] = useState(false);
  const [saving, setSaving] = useState(false);
  const [payingContractor, setPayingContractor] = useState(null);
  const [savingDueDate, setSavingDueDate] = useState('');
  const [paymentRequests, setPaymentRequests] = useState(null);
  const [requestStatus, setRequestStatus] = useState('submitted');
  const [requestSearchInput, setRequestSearchInput] = useState('');
  const [requestSearch, setRequestSearch] = useState('');
  const [requestPage, setRequestPage] = useState(1);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const expenseRequestId = useRef('');
  const [undoTarget, setUndoTarget] = useState(null);
  const [undoReason, setUndoReason] = useState('');
  const [undoError, setUndoError] = useState('');
  const [undoing, setUndoing] = useState(false);
  const [expenseGig, setExpenseGig] = useState('');

  useEffect(() => { setGroupId(requestedGroupId); }, [requestedGroupId]);
  useEffect(() => { const timer = setTimeout(() => { setLedgerPage(1); setLedgerSearch(ledgerSearchInput.trim()); }, 300); return () => clearTimeout(timer); }, [ledgerSearchInput]);
  useEffect(() => { const timer = setTimeout(() => { setRequestPage(1); setRequestSearch(requestSearchInput.trim()); }, 300); return () => clearTimeout(timer); }, [requestSearchInput]);
  useEffect(() => { setLedgerPage(1); }, [groupId, ledgerDirection, ledgerCategory]);

  function selectSection(nextSection) {
    const next = new URLSearchParams(searchParams);
    if (nextSection === 'overview') next.delete('section');
    else next.set('section', nextSection);
    setSearchParams(next, { replace: true });
  }
  const [form, setForm] = useState(emptyExpenseForm);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const scope = groupId ? { groupId } : {};
      const range = from && to && from > to ? {} : { ...(from ? { from } : {}), ...(to ? { to } : {}) };
      const [nextSummary, nextReports] = await Promise.all([getFinancialSummary({ ...scope, ...range }), getFinancialReports(scope)]);
      setSummary(nextSummary); setReports(nextReports);
    } catch (err) { setError(err.message || 'Financial information could not be loaded.'); }
    finally { setLoading(false); }
  }, [groupId, from, to]);

  useEffect(() => { load(); }, [load]);

  const loadLedger = useCallback(async () => {
    setLedgerLoading(true);
    try {
      const ledger = await listFinancialTransactions({ page: ledgerPage, pageSize: 25, ...(groupId ? { groupId } : {}), ...(ledgerSearch ? { search: ledgerSearch } : {}), ...(ledgerDirection ? { direction: ledgerDirection } : {}), ...(ledgerCategory ? { category: ledgerCategory } : {}) });
      setTransactions(ledger.transactions); setLedgerTotal(ledger.total); setLedgerPageCount(ledger.pageCount);
    } catch (err) { setError(err.message || 'Payment history could not be loaded.'); }
    finally { setLedgerLoading(false); }
  }, [groupId, ledgerCategory, ledgerDirection, ledgerPage, ledgerSearch]);

  useEffect(() => { loadLedger(); }, [loadLedger]);

  const loadPaymentRequests = useCallback(async () => {
    setRequestsLoading(true);
    try { setPaymentRequests(await listContractorPaymentRequests({ status: requestStatus, search: requestSearch.trim(), page: requestPage, pageSize: 25, ...(groupId ? { groupId } : {}) })); }
    catch (err) { setError(err.message || 'Payment requests could not be loaded.'); }
    finally { setRequestsLoading(false); }
  }, [groupId, requestPage, requestSearch, requestStatus]);

  useEffect(() => { if (activeSection === 'requests') loadPaymentRequests(); }, [activeSection, loadPaymentRequests]);

  const badRange = !!from && !!to && from > to;
  const visibleReports = displayedReports(reports, reportTab, reportSearch, reportSort);

  async function exportPdf() {
    if (!visibleReports) return;
    setExporting(true);
    try { await authorizeFinancialExport(reportTab, 'pdf', { groupId }); await exportFinancialReportPdf({ tab: reportTab, reports: visibleReports, businessInfo: brandingFor(groupId), groupName: groups.find((group) => group.id === groupId)?.name, from: '', to: today() }); }
    catch { setError('The PDF could not be generated.'); }
    finally { setExporting(false); }
  }

  async function exportCsv() {
    if (!visibleReports) return;
    setExporting(true); setError('');
    try { await authorizeFinancialExport(reportTab, 'csv', { groupId }); exportFinancialReportCsv({ tab: reportTab, reports: visibleReports }); }
    catch (err) { setError(err.message || 'The CSV could not be generated.'); }
    finally { setExporting(false); }
  }

  async function saveExpense(event) {
    event.preventDefault(); setSaving(true); setError('');
    let paymentRecorded = false;
    try {
      if (receiptFile && (receiptFile.size > 10 * 1024 * 1024 || !/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(receiptFile.name))) throw new Error('Choose a PDF or image receipt up to 10MB.');
      if (!expenseRequestId.current) expenseRequestId.current = crypto.randomUUID();
      const gig = form.category === 'contractor_payment' && reports?.payables.rows.find((row) => `${row.eventId}:${row.assignmentId}` === expenseGig);
      if (gig && !(Number(form.amount) > 0)) throw new Error('Enter an amount greater than $0.');
      if (gig && !form.paymentMethod) throw new Error('Choose how you paid, under Optional details.');
      // Paying a listed gig goes through the same path as "Mark paid", so it comes off what you owe.
      const transaction = gig
        ? { id: (await updateContractorPayment(gig.eventId, gig.assignmentId, { markPaid: true, amount: Number(form.amount), paymentDate: form.occurredAt, paymentMethod: form.paymentMethod, paymentReference: form.reference, paymentMemo: form.memo || form.description })).transactionId }
        : await createFinancialExpense({ ...form, groupId: form.groupId || groupId || null, clientRequestId: expenseRequestId.current });
      paymentRecorded = true;
      if (receiptFile) await uploadFinancialReceipt(transaction.id, receiptFile);
      expenseRequestId.current = '';
      setForm(emptyExpenseForm());
      setExpenseGig('');
      setReceiptFile(null);
      setShowExpense(false);
      showToast('Payment added');
      await Promise.all([load(), loadLedger()]);
    } catch (err) { setError(paymentRecorded ? `Payment was recorded, but its receipt was not attached. ${err.message || 'Try attaching it from Payment Details.'}` : err.message || 'Expense could not be recorded.'); }
    finally { setSaving(false); }
  }

  function closeExpenseForm() {
    expenseRequestId.current = '';
    setForm(emptyExpenseForm());
    setExpenseGig('');
    setReceiptFile(null);
    setShowExpense(false);
  }

  async function attachReceipt(transaction, file) {
    setReceiptUploading(true); setError('');
    try {
      if (file.size > 10 * 1024 * 1024 || !/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error('Choose a PDF or image receipt up to 10MB.');
      const receipt = await uploadFinancialReceipt(transaction.id, file);
      const updated = { ...transaction, metadata: { ...(transaction.metadata || {}), receipt } };
      setSelectedTransaction(updated);
      setTransactions((items) => items.map((item) => item.id === transaction.id ? updated : item));
      showToast('Receipt attached');
    } catch (err) { setError(err.message || 'Receipt could not be attached.'); }
    finally { setReceiptUploading(false); }
  }

  function startUndo(tx) {
    setUndoReason(''); setUndoError(''); setUndoTarget(tx);
  }

  async function reverse(event) {
    event.preventDefault();
    if (!undoReason.trim()) return;
    setUndoing(true); setUndoError('');
    try {
      await reverseFinancialTransaction(undoTarget.id, undoReason.trim());
      setUndoTarget(null);
      showToast('Payment undone');
      await Promise.all([load(), loadLedger()]);
    } catch (err) { setUndoError(err.message || 'The payment could not be undone.'); }
    finally { setUndoing(false); }
  }

  async function saveContractorDueDate(row, paymentDueDate) {
    setSavingDueDate(row.assignmentId); setError('');
    try { await updateContractorPayment(row.eventId, row.assignmentId, { paymentDueDate }); await Promise.all([load(), loadLedger()]); }
    catch (err) { setError(err.message || 'The contractor payment date could not be saved.'); }
    finally { setSavingDueDate(''); }
  }

  async function markContractorPaid(payload) {
    if (!payingContractor) return;
    await updateContractorPayment(payingContractor.eventId, payingContractor.assignmentId, { markPaid: true, amount: payload.amount, paymentDate: payload.paymentDate, paymentMethod: payload.method, paymentReference: payload.checkNumber, paymentMemo: payload.memo });
    setPayingContractor(null);
    await Promise.all([load(), loadLedger(), loadPaymentRequests()]);
  }

  async function reviewPaymentRequest(request, action) {
    const reviewNote = action === 'return' ? window.prompt('What does the contractor need to update?') : '';
    if (action === 'return' && !reviewNote?.trim()) return;
    setError('');
    try { await reviewContractorPaymentRequest(request.id, action, reviewNote?.trim()); showToast(action === 'approve' ? 'Payment request approved' : 'Payment request returned'); await Promise.all([load(), loadPaymentRequests()]); }
    catch (err) { setError(err.message || 'Payment request could not be reviewed.'); }
  }

  return (
    <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold text-slate-900">Financials</h1><p className="mt-1 text-sm text-slate-500">See what came in, what went out, what is still owed, and which bookings are profitable.</p></div>
        <div className="flex flex-wrap items-center gap-2">{selectedGroup && <div className="rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-700">Viewing {selectedGroup.name}</div>}{can('exportFinancialReports') && <button type="button" onClick={() => setBookkeeperExportOpen(true)} className="min-h-11 rounded-lg border border-indigo-200 bg-white px-4 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">Export for bookkeeper</button>}</div>
      </div>

      <nav className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" aria-label="Financial sections">
        {pageSections.map(([id, label]) => <button key={id} type="button" onClick={() => selectSection(id)} aria-current={activeSection === id ? 'page' : undefined} className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors ${activeSection === id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}>{label}</button>)}
      </nav>

      <FirstVisitHint id="financials" className="!mb-0">"Received" and "spent" count only payments you have recorded. "Expected" is a planning estimate from your bookings and events, not money in the bank.</FirstVisitHint>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {activeSection === 'payments' && <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-slate-800">Payments</h2><p className="mt-1 text-sm text-slate-500">Review recorded money in and money out, or add an expense.</p></div>{can('recordFinancialTransactions') && <button type="button" onClick={() => showExpense ? closeExpenseForm() : setShowExpense(true)} className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">{showExpense ? 'Cancel' : '+ Add money paid out'}</button>}</div>}
      {activeSection === 'payments' && showExpense && <FinancialExpenseForm unpaidGigs={reports?.payables.rows || []} gig={expenseGig} setGig={setExpenseGig} form={form} setForm={setForm} receiptFile={receiptFile} setReceiptFile={setReceiptFile} groups={groups} selectedGroup={selectedGroup} saving={saving} onSubmit={saveExpense} onCancel={closeExpenseForm} />}
      {activeSection === 'requests' && <PaymentRequestQueue data={paymentRequests} loading={requestsLoading} status={requestStatus} setStatus={setRequestStatus} search={requestSearchInput} setSearch={setRequestSearchInput} page={requestPage} setPage={setRequestPage} canRecord={can('recordFinancialTransactions')} onReview={reviewPaymentRequest} onPay={setPayingContractor} />}

      {loading && !summary ? <div className="py-20 text-center text-sm text-slate-400">Loading financials…</div> : activeSection === 'overview' && summary && <>
        <section aria-labelledby="cash-already-moved-heading">
          <div className="mb-3">
            <h2 id="cash-already-moved-heading" className="font-bold text-slate-800">Money already received and spent</h2>
            <p className="mt-0.5 text-xs text-slate-500">Recorded payments{!badRange && (from || to) ? ` from ${friendlyDate(from) || 'the beginning'} through ${friendlyDate(to) || 'today'}` : badRange ? '' : ' for all time'}.</p>
          </div>
          <div className="mb-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} mt-1`} /></label>
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} mt-1`} /></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setFrom(startOfYear()); setTo(today()); }} className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">This year</button>
            <button type="button" onClick={() => { const date = new Date(); date.setMonth(date.getMonth() - 12); setFrom(date.toISOString().slice(0, 10)); setTo(today()); }} className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Last 12 months</button>
            <button type="button" onClick={() => { setFrom(''); setTo(''); }} className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">All time</button>
          </div>
          {loading && <span className="pb-3 text-xs text-slate-400">Refreshing…</span>}
        </div>
        {badRange && <p role="alert" data-testid="financials-date-range-warning" className="mt-2 text-sm font-semibold text-rose-700">The From date is after the To date. Change one of them.</p>}
        </div>
          {!badRange && <div className="grid sm:grid-cols-3 gap-3">{[['Money received', summary.inflow, 'text-emerald-700', 'Client payments already recorded.'], ['Money spent', summary.outflow, 'text-rose-700', 'Expenses and payments already recorded.'], ['Difference', summary.netCash, summary.netCash >= 0 ? 'text-indigo-700' : 'text-rose-700', 'Money received minus money spent.']].map(([label, value, color, help]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className={`mt-2 text-xl font-bold ${color}`}>{money(value)}</p><p className="mt-1 text-xs text-slate-500">{help}</p></div>)}</div>}
        </section>

        <section aria-labelledby="money-expected-heading" className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-5">
          <div className="mb-3">
            <h2 id="money-expected-heading" className="font-bold text-slate-800">Money expected in the next 30 days</h2>
            <p className="mt-0.5 text-xs text-slate-500">Planning estimates only. These amounts have not necessarily been paid yet.</p>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">{[['Expected from clients', summary.next30.expectedIn, 'text-emerald-700'], ['Expected contractor payments', summary.next30.expectedOut, 'text-rose-700'], ['Expected difference', summary.next30.net, summary.next30.net >= 0 ? 'text-indigo-700' : 'text-rose-700']].map(([label, value, color]) => <div key={label} className="rounded-lg border border-indigo-100 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className={`mt-2 text-xl font-bold ${color}`}>{money(value)}</p></div>)}</div>
        </section>

        <section aria-labelledby="outstanding-heading">
          <div className="mb-3"><h2 id="outstanding-heading" className="font-bold text-slate-800">Still outstanding</h2><p className="mt-0.5 text-xs text-slate-500">Open amounts that still need to be collected or paid, as of today. The dates above do not change these.</p></div>
          <div className="grid sm:grid-cols-2 gap-3">{[['Customers still owe', summary.accountsReceivable, 'text-amber-700', 'Unpaid balances on sent invoices.'], ['Contractors still to pay', summary.accountsPayable, 'text-violet-700', 'Unpaid contractor assignments with a saved rate.']].map(([label, value, color, help]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className={`mt-2 text-xl font-bold ${color}`}>{money(value)}</p><p className="mt-1 text-xs text-slate-500">{help}</p></div>)}</div>
        </section>

        <section className="grid lg:grid-cols-2 gap-5"><ContractorPaymentsPanel rows={summary.payables} missingRates={summary.missingRates || []} canRecord={can('recordFinancialTransactions')} savingDueDate={savingDueDate} onDueDate={saveContractorDueDate} onPay={setPayingContractor} /><div className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-800">Estimated profit by booking</h2><p className="text-xs text-slate-500 mt-1">Profit is shown only after contractor costs are complete.</p><div className="mt-4 divide-y divide-slate-100">{summary.profitability.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">Issue an invoice to begin profitability tracking.</p> : summary.profitability.map((item) => <Link key={item.bookingId} to={item.costsComplete ? `/bookings/${item.bookingId}?tab=invoices` : item.eventId ? `/events/${item.eventId}?tab=financials` : `/bookings/${item.bookingId}`} className="grid grid-cols-[1fr_auto] gap-3 py-3 hover:bg-slate-50"><div className="min-w-0"><p className="text-sm font-semibold text-slate-700 truncate">{item.name}</p><p className="text-xs text-slate-400">{money(item.billed)} billed · {money(item.estimatedCosts)} costs entered</p></div>{item.costsComplete ? <div className="text-right"><p className={`text-sm font-bold ${item.estimatedProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{money(item.estimatedProfit)}</p><p className="text-xs text-slate-400">Estimated · {item.margin.toFixed(1)}%</p></div> : <div className="text-right"><p className="text-sm font-bold text-amber-700">Costs incomplete</p><p className="text-xs font-semibold text-indigo-600">Complete costs →</p></div>}</Link>)}</div></div></section>
      </>}

      {activeSection === 'overview' && reports?.dataQuality?.issues.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-5"><div className="flex items-start justify-between gap-4"><div><h2 className="font-bold text-amber-900">Financial data needs attention</h2><p className="mt-1 text-sm text-amber-700">{reports.dataQuality.issueCount} records may affect report accuracy.</p></div><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Review before exporting</span></div><div className="mt-4 grid md:grid-cols-2 gap-3">{reports.dataQuality.issues.map((issue) => <div key={issue.id} className="rounded-lg border border-amber-200 bg-white p-4"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-800">{issue.title}</h3><span className="text-xs font-bold text-amber-700">{issue.count}</span></div><p className="mt-1 text-xs text-slate-500">{issue.detail}</p>{issue.links.length > 0 && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">{issue.links.map((link) => <Link key={`${issue.id}-${link.path}`} to={link.path} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">Fix {link.label} →</Link>)}</div>}</div>)}</div></section>}

      {activeSection === 'reports' && visibleReports && <p className="text-sm text-slate-500">What is owed as of today, including upcoming gigs.</p>}
      {activeSection === 'reports' && visibleReports && <section className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="border-b border-slate-200 px-3 pt-3">
          <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Financial reports">
            {reportTabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={reportTab === id} onClick={() => setReportTab(id)} className={`min-h-11 whitespace-nowrap rounded-t-lg px-4 text-sm font-semibold ${reportTab === id ? 'border border-b-white border-slate-200 bg-white text-indigo-700 -mb-px' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'}`}>{label}</button>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3"><input type="search" value={reportSearch} onChange={(e) => setReportSearch(e.target.value)} placeholder="Search this report…" aria-label="Search this report" className={`${inputClass} max-w-xs`} /><select value={reportSort} onChange={(e) => setReportSort(e.target.value)} className={`${inputClass} max-w-48`} aria-label="Sort report"><option value="amount">Highest amount</option><option value="urgency">Most overdue</option><option value="date">Date</option><option value="name">Name</option></select>{can('exportFinancialReports') && <div className="ml-auto flex flex-wrap gap-2"><button type="button" disabled={exporting} onClick={exportCsv} className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">Export CSV</button><button type="button" disabled={exporting} onClick={exportPdf} className="min-h-11 rounded-lg bg-slate-800 px-3 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-60">{exporting ? 'Creating…' : 'Export PDF'}</button></div>}</div>
        {reportTab === 'receivables' && <ReceivablesReport report={visibleReports.receivables} />}
        {reportTab === 'payables' && <PayablesReport report={visibleReports.payables} canRecord={can('recordFinancialTransactions')} savingDueDate={savingDueDate} onDueDate={saveContractorDueDate} onPay={setPayingContractor} />}
      </section>}

      {activeSection === 'payments' && <section className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold text-slate-800">Payment history</h2><p className="mt-1 text-xs text-slate-500">Every recorded payment, newest first. Open a payment for its full details or undo an incorrect entry.</p></div><div className="flex flex-wrap gap-2 border-b border-slate-100 p-3"><input type="search" value={ledgerSearchInput} onChange={(event) => setLedgerSearchInput(event.target.value)} placeholder="Search payments or related records…" aria-label="Search payment history" className={`${inputClass} min-w-64 flex-1`} /><select value={ledgerDirection} onChange={(event) => setLedgerDirection(event.target.value)} aria-label="Filter payment direction" className={`${inputClass} max-w-48`}><option value="">Money in and out</option><option value="in">Money received</option><option value="out">Money paid out</option></select><select value={ledgerCategory} onChange={(event) => setLedgerCategory(event.target.value)} aria-label="Filter payment category" className={`${inputClass} max-w-52`}><option value="">All categories</option>{[...categories, ['client_payment', 'Client payment'], ['payment_adjustment', 'Payment adjustment'], ['reversal', 'Reversal']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>{ledgerLoading && <span className="self-center px-2 text-xs text-slate-400">Refreshing…</span>}</div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Payment and related record</th><th className="px-5 py-3">Type</th><th className="px-5 py-3 text-right">Amount</th><th className="px-5 py-3"></th></tr></thead><tbody className="divide-y divide-slate-100">{transactions.length === 0 ? <tr><td colSpan="5" className="px-5 py-10 text-center text-slate-400">{ledgerSearch || ledgerDirection || ledgerCategory ? 'No payments match these filters.' : 'No posted transactions yet.'}</td></tr> : transactions.map((tx) => <tr key={tx.id} className={tx.reversed ? 'bg-slate-50 opacity-60' : ''}><td className="whitespace-nowrap px-5 py-3 text-slate-500">{new Date(tx.occurredAt).toLocaleDateString()}</td><td className="px-5 py-3"><p className="font-medium text-slate-700">{tx.description}</p><div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">{tx.relatedBooking && <Link to={`/bookings/${tx.relatedBooking.id}`} className="font-semibold text-indigo-600 hover:text-indigo-700">Booking: {tx.relatedBooking.eventName || 'Untitled'}</Link>}{tx.relatedEvent && <Link to={`/events/${tx.relatedEvent.id}?tab=financials`} className="font-semibold text-indigo-600 hover:text-indigo-700">Event: {tx.relatedEvent.name || 'Untitled'}</Link>}{tx.relatedContractor && <span className="text-slate-500">Contractor: {tx.relatedContractor.name}</span>}{tx.relatedInvoice && <Link to={`/bookings/${tx.relatedInvoice.bookingId}?tab=invoices`} className="font-semibold text-indigo-600 hover:text-indigo-700">Invoice #{tx.relatedInvoice.number ?? '—'}</Link>}</div>{tx.amount < 0 && !tx.reversed && !tx.reversalOfId && !tx.metadata?.receipt && <span className="mt-2 inline-flex rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">Receipt missing</span>}</td><td className="px-5 py-3"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${isCorrection(tx) ? 'bg-slate-100 text-slate-600' : tx.amount >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{isCorrection(tx) ? 'Correction' : tx.amount >= 0 ? 'Money received' : 'Money paid out'}</span><p className="mt-1 text-xs text-slate-400">{categoryLabel[tx.category] || tx.category.replaceAll('_', ' ')}</p></td><td className={`px-5 py-3 text-right font-bold ${tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{tx.amount >= 0 ? '+' : '−'}{money(Math.abs(tx.amount))}</td><td className="px-5 py-3 text-right"><div className="flex justify-end gap-1"><button type="button" onClick={() => setSelectedTransaction(tx)} className="min-h-11 px-2 text-xs font-semibold text-indigo-600 hover:text-indigo-700">Details</button>{can('recordFinancialTransactions') && !tx.reversed && !tx.reversalOfId && <button type="button" onClick={() => startUndo(tx)} className="min-h-11 px-2 text-xs font-semibold text-slate-500 hover:text-rose-600">Undo</button>}</div></td></tr>)}</tbody></table></div><Pagination page={ledgerPage} pageCount={ledgerPageCount} onChange={setLedgerPage} totalItems={ledgerTotal} pageSize={25} testId="financial-transactions-pagination" /></section>}
      {undoTarget && <Modal open onClose={() => setUndoTarget(null)} title="Undo this payment?" widthClass="max-w-md">
        <form onSubmit={reverse} className="space-y-4" data-testid="financials-undo-form">
          <p className="text-sm font-semibold text-slate-800">{undoTarget.description} · {money(Math.abs(undoTarget.amount))}</p>
          <p className="text-sm text-slate-600">{undoTarget.relatedInvoice ? `It comes off invoice #${undoTarget.relatedInvoice.number}, which the client will owe again. No money is refunded by this.` : undoTarget.sourceType === 'event_contractor_payment' ? 'The contractor goes back on your list to pay.' : 'It no longer counts in your totals.'} The original entry stays in the history.</p>
          <label className="block text-sm font-semibold text-slate-700">Why are you undoing it?<textarea required autoFocus rows={3} value={undoReason} onChange={(event) => setUndoReason(event.target.value)} placeholder="Example: the check bounced" className={`${inputClass} mt-1`} /></label>
          {undoError && <p role="alert" className="text-sm text-rose-700">{undoError}</p>}
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setUndoTarget(null)} className="min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-600 hover:bg-slate-100">Keep it</button><button type="submit" disabled={undoing || !undoReason.trim()} className="min-h-11 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white disabled:opacity-60">{undoing ? 'Undoing…' : 'Undo payment'}</button></div>
        </form>
      </Modal>}
      <TransactionDetailsModal transaction={selectedTransaction} canAttachReceipt={can('recordFinancialTransactions')} receiptUploading={receiptUploading} onReceiptUpload={attachReceipt} onClose={() => setSelectedTransaction(null)} />
      <BookkeeperExportModal open={bookkeeperExportOpen} onClose={() => setBookkeeperExportOpen(false)} groups={groups} defaultGroupId={groupId} businessName={currentUser?.businessInfo?.name} onComplete={(message) => showToast(message)} />
      <AcceptPaymentModal open={!!payingContractor} title={payingContractor ? `Pay ${payingContractor.contractorName}` : 'Mark contractor paid'} confirmLabel="Mark paid" amountDue={payingContractor?.amount ?? payingContractor?.expectedAmount} amountLabel="Expected payment" paymentDetails={payingContractor} initialValues={payingContractor ? { method: payingContractor.preferredPaymentMethod || '', checkNumber: payingContractor.preferredPaymentMethod === 'venmo' ? payingContractor.venmoHandle || '' : payingContractor.preferredPaymentMethod === 'zelle' ? payingContractor.zelleContact || '' : '' } : undefined} onClose={() => setPayingContractor(null)} onAccept={markContractorPaid} />
    </main>
  );
}
