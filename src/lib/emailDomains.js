import { apiFetch } from '../context/AuthContext';

// Returns { domain, rootDomain } — domain is null until one's been configured.
export async function getEmailDomain() {
  return apiFetch('/email-domains');
}

export async function createEmailDomain(subdomain) {
  const data = await apiFetch('/email-domains', { method: 'POST', body: JSON.stringify({ subdomain }) });
  return data.domain;
}

export async function createCustomEmailDomain(domain, { confirmExistingMail } = {}) {
  const data = await apiFetch('/email-domains/custom-domain', { method: 'POST', body: JSON.stringify({ domain, confirmExistingMail }) });
  return data.domain;
}

export async function verifyEmailDomain() {
  const data = await apiFetch('/email-domains/verify', { method: 'POST' });
  return data.domain;
}

export async function replaceEmailDomain(domain, { confirmExistingMail } = {}) {
  const data = await apiFetch('/email-domains/replacement', { method: 'POST', body: JSON.stringify({ domain, confirmExistingMail }) });
  return data.domain;
}

export async function cancelEmailDomainReplacement() {
  const data = await apiFetch('/email-domains/replacement', { method: 'DELETE' });
  return data.domain;
}

export async function removeEmailDomain() {
  await apiFetch('/email-domains', { method: 'DELETE' });
}

export async function updateEmailSenderAddress(localPart) {
  const data = await apiFetch('/email-domains/sender-address', { method: 'PATCH', body: JSON.stringify({ localPart }) });
  return data.domain;
}

export async function sendEmailDomainTest(to) {
  return apiFetch('/email-domains/test-email', { method: 'POST', body: JSON.stringify({ to }) });
}

export async function enableEmailDomainReceiving() {
  const data = await apiFetch('/email-domains/enable-receiving', { method: 'POST' });
  return data.domain;
}

// Looks up what is published right now and says which record needs fixing.
export async function checkEmailDomainDns() {
  const data = await apiFetch('/email-domains/check-dns', { method: 'POST' });
  return data.check;
}
