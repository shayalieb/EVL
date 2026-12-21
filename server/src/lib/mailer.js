import { getResendClient } from './resend.js';
import { getVerifiedEmailDomain } from './emailDomains.js';
import { withTimeout } from './withTimeout.js';
import { hasActiveGmail, sendThroughGmail } from './gmailMailer.js';
import { gmailReadEnabled } from './gmail.js';

// Resend's SDK doesn't expose a way to pass a per-call timeout/AbortSignal
// through its typed send() methods — see withTimeout.js for what this can
// and can't actually guarantee.
const SEND_TIMEOUT_MS = 15000;

export function buildFromHeader(fromName) {
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  return `${(fromName || 'GigWorks').trim()} <${fromEmail}>`;
}

function platformDomain() {
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  return fromEmail.split('@')[1];
}

// Best-effort per-account local-part on the shared platform domain, so two
// businesses without their own EmailDomain (see server/src/lib/emailDomains.js)
// don't all send from the exact same address. Cosmetic only — nothing is
// keyed on this being unique, so two businesses landing on the same slug is
// harmless, not an error. Returns null (triggering the plain buildFromHeader
// fallback) if the name doesn't yield anything usable.
function slugifyLocalPart(name) {
  const slug = (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/, '');
  return slug || null;
}

// Account-aware version of buildFromHeader, for the genuinely
// business-branded sends (contracts, invoices, inquiries, reminders,
// contractor threads). Three tiers: an account's own verified EmailDomain if
// it has one; otherwise a slug of its display name under the shared platform
// domain (e.g. "acme-events@gigworks.io" instead of the same address for
// everyone); otherwise buildFromHeader's plain global default. Platform-level
// sends (auth, support notifications to the platform admin, admin-to-business
// support replies) intentionally keep calling buildFromHeader directly
// instead — those are GigWorks-the-platform talking, not the business's own
// brand, so they always get the plain default regardless of account.
export async function resolveFromHeader({ accountId, fromName, localPart }) {
  const domain = accountId ? await getVerifiedEmailDomain(accountId) : null;
  if (domain) {
    const fromEmail = `${domain.senderLocalPart || localPart || 'hello'}@${domain.domain}`;
    return `${(fromName || 'GigWorks').trim()} <${fromEmail}>`;
  }
  // Only when RESEND_FROM_EMAIL is actually configured — the resend.dev
  // sandbox fallback doesn't accept arbitrary local-parts, so leave that
  // path exactly as buildFromHeader already handles it.
  const slug = accountId && process.env.RESEND_FROM_EMAIL ? slugifyLocalPart(fromName) : null;
  if (slug) return `${fromName.trim()} <${slug}@${platformDomain()}>`;
  return buildFromHeader(fromName);
}

// Same account-aware/fallback shape as resolveFromHeader, for the
// reply+<id>@<domain> aliases built in support.js/admin.js/emailThreads.js —
// inbound replies need to land on whichever domain the original message was
// actually sent from, so this has to agree with resolveFromHeader's choice
// for the same account. Returns null (not a placeholder) when neither an
// account domain nor RESEND_INBOUND_DOMAIN is configured, since callers
// already treat a missing alias as "skip it" (no inbound configured yet).
export async function resolveReplyDomain(accountId) {
  const domain = accountId ? await getVerifiedEmailDomain(accountId) : null;
  // Outbound verification alone does not mean replies can be received. Only
  // advertise an account domain when its inbound/MX records are also ready.
  if (domain?.receivingStatus === 'verified') return domain.domain;
  return process.env.RESEND_INBOUND_DOMAIN || null;
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// For plain-text values (names, subjects, notes) interpolated into a
// hardcoded `html:` template below — never use this on a value that's
// already meant to be HTML (e.g. a rich-text template body).
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

// Matches the frontend's DEFAULT_ACCENT_COLOR (src/lib/colorTheme.js) — kept
// as its own constant here since server code doesn't share modules with the
// client bundle.
const DEFAULT_ACCENT_COLOR = '#6366f1';

// Shared branded shell for every emailed action link (contract sign, invoice
// pay, inquiry link) — the business's own logo (same businessInfo.logo data
// URL used throughout the app's documents) instead of a generic header, a
// real button instead of a raw pasted URL, and a small "Powered by
// GigWorks" footer. Table-free but still deliberately simple/inline-styled
// throughout (no flexbox/grid) since email clients — Outlook especially —
// render a much smaller CSS subset than a browser.
//
// `maxWidth` defaults to 480 — right for this shell's original use (a short
// heading, a couple lines of body text, a button) but too narrow for the
// richer bodyHtml the threaded-email routes (server/src/routes/
// emailThreads.js) hand this same shell: a Stage Plot page image or a
// multi-column table, which just get uncomfortably squeezed (an image can
// visibly overflow/clip in email clients — Outlook especially — that don't
// reliably honor an <img>'s own max-width:100% inside a narrow container)
// at 480px. Those callers pass a wider value instead of duplicating this
// whole shell just to change one number.
//
// Converts base64 Data URLs (data:image/...) into inline CID attachments
// (cid:business-logo) so major email clients (Gmail, Outlook, Yahoo) display
// the logo crisp and clear instead of blocking inline base64 data URLs.
export function buildActionEmailHtml({ businessInfo, heading, bodyHtml, buttonText, buttonUrl, footnote, maxWidth = 480 }) {
  const accent = businessInfo?.accentColor || DEFAULT_ACCENT_COLOR;
  const name = businessInfo?.name || 'GigWorks';
  const attachments = [];
  let logoSrc = businessInfo?.logo || '';

  if (logoSrc.startsWith('data:image/')) {
    const match = logoSrc.match(/^data:(image\/[a-zA-Z0-9+-]+);base64,(.+)$/);
    if (match) {
      const mimeType = match[1];
      const ext = mimeType.split('/')[1] || 'png';
      const base64Data = match[2];
      attachments.push({
        filename: `logo.${ext}`,
        content: Buffer.from(base64Data, 'base64'),
        inlineContentId: 'business-logo',
      });
      logoSrc = 'cid:business-logo';
    }
  }

  const logoBlock = logoSrc
    ? `<img src="${logoSrc}" alt="${escapeHtml(name)}" style="max-height:48px;max-width:220px;display:block;margin:0 auto 16px;" />`
    : `<div style="font-size:20px;font-weight:700;color:#1e293b;text-align:center;margin-bottom:16px;">${escapeHtml(name)}</div>`;

  const htmlString = `
<div style="background-color:#f8fafc;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:${maxWidth}px;margin:0 auto;background-color:#ffffff;border-radius:16px;padding:32px;border:1px solid #e2e8f0;">
    ${logoBlock}
    ${heading ? `<h1 style="font-size:18px;font-weight:700;color:#1e293b;margin:0 0 12px;text-align:center;">${escapeHtml(heading)}</h1>` : ''}
    <div style="font-size:14px;line-height:1.6;color:#475569;">${bodyHtml}</div>
    ${buttonUrl ? `
    <div style="text-align:center;margin:28px 0 8px;">
      <a href="${buttonUrl}" style="display:inline-block;background-color:${accent};color:#ffffff;font-weight:600;font-size:14px;padding:12px 28px;border-radius:8px;text-decoration:none;">${escapeHtml(buttonText || 'Click here')}</a>
    </div>` : ''}
    ${footnote ? `<p style="font-size:12px;color:#94a3b8;text-align:center;margin-top:20px;">${footnote}</p>` : ''}
  </div>
  <p style="text-align:center;font-size:11px;color:#94a3b8;margin-top:20px;">Powered by GigWorks</p>
</div>`;

  // Return a String instance with attached inline attachments so existing callers
  // using html: buildActionEmailHtml(...) work transparently.
  const result = new String(htmlString);
  result.attachments = attachments;
  return result;
}

// Turns client-supplied { contentId, filename, base64 } entries (e.g. a
// stage plot page thumbnail) into Resend inline attachments — the sending
// route's HTML can then reference `cid:<contentId>` directly, same
// inlineContentId mechanism buildActionEmailHtml uses for the business
// logo above, just for images the client provides rather than one baked
// into the template.
// PDF attachments sent as base64 from the client: the original single `pdfAttachment`, or a `pdfAttachments` array
// (a rider sent as separate PDFs). Capped so one request can't fan out into an unbounded number of files.
export const MAX_PDF_ATTACHMENTS = 8;

export function buildPdfAttachments({ pdfAttachment, pdfAttachments, fallbackFilename = 'attachment.pdf' } = {}) {
  const list = [
    ...(pdfAttachment?.base64 ? [pdfAttachment] : []),
    ...(Array.isArray(pdfAttachments) ? pdfAttachments : []),
  ].filter((file) => typeof file?.base64 === 'string' && file.base64);
  if (list.length > MAX_PDF_ATTACHMENTS) {
    throw Object.assign(new Error(`Attach at most ${MAX_PDF_ATTACHMENTS} PDFs per email.`), { status: 400, notSent: true });
  }
  return list.map((file) => ({
    content: file.base64,
    filename: String(file.filename || fallbackFilename).replace(/[\r\n/\\]/g, '_'),
    contentType: 'application/pdf',
  }));
}

export function buildInlineImageAttachments(inlineImages) {
  if (!Array.isArray(inlineImages)) return [];
  return inlineImages
    .filter((img) => img?.base64 && img?.contentId)
    .map((img) => ({
      content: img.base64,
      filename: img.filename || `${img.contentId}.png`,
      contentType: img.contentType || 'image/png',
      inlineContentId: img.contentId,
    }));
}

// Throws if RESEND_API_KEY isn't configured — callers catch and respond 503,
// matching the existing lazy-init behavior in resend.js.
// Anything that ends up in a header (subject, sender, recipients) must be one line.
// Subjects and display names routinely contain text typed by someone else (a guest's
// name on a public RSVP page, a client's name on an inquiry form).
const oneLine = (value) => (typeof value === 'string' ? [...value].map((character) => (character === '\r' || character === '\n' || character === '\u2028' || character === '\u2029' ? ' ' : character)).filter((character) => character !== String.fromCharCode(0)).join('').replace(/ {2,}/g, ' ').trim() : value);

export async function sendMail({ from: rawFrom, to: rawTo, cc: rawCc, subject: rawSubject, html, replyTo, headers, attachments, tracking }) {
  const from = oneLine(rawFrom);
  const to = Array.isArray(rawTo) ? rawTo.map(oneLine) : oneLine(rawTo);
  const cc = Array.isArray(rawCc) ? rawCc.map(oneLine).filter(Boolean) : [];
  const subject = oneLine(rawSubject);
  // Throws when RESEND_API_KEY is missing, exactly as before; only a connected Gmail can still send without it.
  let resend = null;
  let resendError = null;
  try { resend = getResendClient(); } catch (error) { resendError = error; }
  if (resendError && !(await hasActiveGmail(tracking?.accountId))) throw resendError;
  const finalHtml = typeof html === 'object' && html !== null ? html.toString() : html;
  const embeddedAttachments = (typeof html === 'object' && html !== null && Array.isArray(html.attachments)) ? html.attachments : [];
  const finalAttachments = [...(attachments || []), ...embeddedAttachments];

  const inbox = tracking ? await import('./inboxMail.js') : null;
  const prepared = inbox ? await inbox.prepareInboxMail({ tracking, from, to, subject, html: finalHtml }) : null;
  let result;
  // A business with its own Gmail connected sends through it, so the mail comes from their real address and lands in their Sent
  // folder; if Gmail cannot send right now, the platform's own sender takes over so nothing is lost.
  const viaGmail = tracking?.accountId ? await sendThroughGmail({ accountId: tracking.accountId, from, to, cc, subject, html: finalHtml, replyTo: gmailReadEnabled() ? replyTo : (prepared?.replyTo || replyTo), headers: { ...headers, ...prepared?.headers }, attachments: finalAttachments }) : null;
  if (viaGmail) {
    result = { data: { id: viaGmail.providerMessageId }, via: 'gmail', fromAddress: viaGmail.fromAddress };
  } else try {
    if (resendError) throw resendError;
    result = await withTimeout(resend.emails.send({
      from,
      to,
      ...(cc.length ? { cc } : {}),
      subject,
      html: finalHtml,
      ...((prepared?.replyTo || replyTo) ? { replyTo: prepared?.replyTo || replyTo } : {}),
      ...((prepared?.headers || headers) ? { headers: { ...headers, ...prepared?.headers } } : {}),
      ...(finalAttachments.length ? { attachments: finalAttachments } : {}),
    }), SEND_TIMEOUT_MS, 'Resend email send');
  } catch (error) {
    if (prepared) await inbox.failInboxMail(prepared).catch(() => {});
    throw error;
  }

  // Resend reports API/provider rejections as a resolved { error } result.
  // Throwing here gives every caller one consistent failure contract and
  // prevents workflows from recording a rejected email as successfully sent.
  if (result?.error) {
    if (prepared) await inbox.failInboxMail(prepared).catch(() => {});
    const error = new Error(result.error.message || 'The email provider rejected this message.');
    error.code = result.error.name || result.error.statusCode || 'email_provider_error';
    error.providerError = result.error;
    throw error;
  }
  if (prepared) {
    // A provider-accepted message must not be resent because history failed.
    await inbox.finishInboxMail(prepared, result).catch((error) => console.error('Failed to finalize inbox delivery:', error));
    result.inboxThreadId = prepared.threadId;
    result.replyTrackingActive = result.via === 'gmail' && gmailReadEnabled() ? false : !!prepared.replyTo;
  }
  return result;
}
