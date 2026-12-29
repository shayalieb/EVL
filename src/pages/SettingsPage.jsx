import { useState } from 'react';
import useConfirm from '../components/ui/useConfirm';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../components/ui/Toast';
import ColorPicker from '../components/ui/ColorPicker';
import Badge from '../components/ui/Badge';
import UsersTab from './settings/UsersTab';
import BillingTab from './settings/BillingTab';
import PlanTab from './settings/PlanTab';
import TemplatesTab from './settings/TemplatesTab';
import BookingLinkTab from './settings/BookingLinkTab';
import EmailDomainTab from './settings/EmailDomainTab';
import ReminderRulesTab from './settings/ReminderRulesTab';
import MessagingTab from './settings/MessagingTab';
import IntegrationsTab from './settings/IntegrationsTab';
import { resizeImageToDataUrl } from '../lib/resizeImage';
import { formatPhoneNumber } from '../lib/format';
import ConnectedAppsCard from './settings/ConnectedAppsCard';
import { BUCKETS, statusBucket } from '../lib/inquiryStatusBucket';
import { DOCUMENT_LAYOUTS, TEXT_SCALE_STEPS, DEFAULT_LAYOUT_ID, DEFAULT_TEXT_SCALE } from '../lib/documentLayouts';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const labelClass = 'block text-xs font-semibold text-slate-500 mb-1';

const TAB_IDS = ['user', 'business', 'fields', 'templates', 'users', 'plan', 'billing', 'bookingLink', 'emailDomain', 'messaging', 'integrations', 'reminderRules'];

// Three headings: who you are, how you work with clients, and an "Advanced" folder for the rarely used. `adminOnly` ones are
// for owners and admins. Every section keeps its id, so existing links to a section still land on it; the folder holding the
// current section is always open.
const SECTIONS = [
  { group: 'Account', tabs: [
    { id: 'user', label: 'User Info' },
    { id: 'business', label: 'Business Info' },
    { id: 'users', label: 'Users', adminOnly: true },
    { id: 'plan', label: 'Your Plan', adminOnly: true },
  ] },
  { group: 'Clients & payments', tabs: [
    { id: 'templates', label: 'Proposals & Contracts' },
    { id: 'bookingLink', label: 'Booking Link', adminOnly: true },
    { id: 'billing', label: 'Client Payments', adminOnly: true },
    { id: 'emailDomain', label: 'Email & Sending', adminOnly: true },
  ] },
  { group: 'Advanced', collapsible: true, tabs: [
    { id: 'fields', label: 'Custom Fields' },
    { id: 'reminderRules', label: 'Reminder Rules', adminOnly: true },
    { id: 'messaging', label: 'Messaging', adminOnly: true },
    { id: 'integrations', label: 'Integrations', adminOnly: true },
  ] },
];

export default function SettingsPage() {
  const { role } = useAuth();
  const isAdminOrOwner = role === 'owner' || role === 'admin';
  const sections = SECTIONS
    .map((section) => ({ ...section, tabs: section.tabs.filter((t) => isAdminOrOwner || !t.adminOnly) }))
    .filter((section) => section.tabs.length);
  // Lets a redirect back into the app (e.g. the Stripe Customer Portal's
  // return_url) land on a specific tab — read once on mount, not kept in
  // sync afterward, same as every other tab-click just using local state.
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const [tab, setTab] = useState(TAB_IDS.includes(requestedTab) ? requestedTab : 'user');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  return (
    <div>
      <h2 className="text-2xl font-bold text-slate-800 mb-4">Settings</h2>
      <div className="lg:flex lg:items-start lg:gap-8">
        {/* A list beside the page on a wide screen, one picker above it otherwise: either way the current section is always visible. */}
        <select value={tab} onChange={(e) => setTab(e.target.value)} aria-label="Settings section" data-testid="settings-section-select" className="mb-6 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 lg:hidden">
          {sections.map((section) => (
            <optgroup key={section.group} label={section.group}>
              {section.tabs.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </optgroup>
          ))}
        </select>
        <nav aria-label="Settings sections" className="hidden w-48 shrink-0 space-y-4 lg:block">
          {sections.map((section) => {
            const holdsCurrent = section.tabs.some((t) => t.id === tab);
            const open = !section.collapsible || holdsCurrent || advancedOpen;
            const tabButton = (t) => (
              <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined} data-testid={`settings-tab-${t.id}`} className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold ${tab === t.id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                {t.label}
              </button>
            );
            return (
              <div key={section.group}>
                {section.collapsible ? (
                  <button type="button" onClick={() => setAdvancedOpen((value) => !value)} aria-expanded={open} data-testid="settings-advanced-toggle" className="mb-1 flex w-full items-center justify-between px-3 text-xs font-semibold uppercase tracking-wide text-slate-400 hover:text-slate-600">
                    {section.group}
                    <span aria-hidden="true" className={`transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
                  </button>
                ) : (
                  <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-slate-400">{section.group}</p>
                )}
                {open && section.tabs.map(tabButton)}
              </div>
            );
          })}
        </nav>
        <div className="min-w-0 flex-1">

          {tab === 'user' && <UserInfoTab />}
          {tab === 'business' && <BusinessInfoTab />}
          {tab === 'fields' && <CustomFieldsTab />}
          {tab === 'templates' && <TemplatesTab />}
          {tab === 'users' && isAdminOrOwner && <UsersTab />}
          {tab === 'plan' && isAdminOrOwner && <PlanTab />}
          {tab === 'billing' && isAdminOrOwner && <BillingTab />}
          {tab === 'bookingLink' && isAdminOrOwner && <BookingLinkTab />}
          {tab === 'emailDomain' && isAdminOrOwner && <EmailDomainTab />}
          {tab === 'messaging' && isAdminOrOwner && <MessagingTab />}
          {tab === 'integrations' && isAdminOrOwner && <IntegrationsTab />}
          {tab === 'reminderRules' && isAdminOrOwner && <ReminderRulesTab />}
        </div>
      </div>
    </div>
  );
}

function UserInfoTab() {
  const { currentUser, updateProfile, changePassword } = useAuth();
  const { showToast } = useToast();
  const [firstName, setFirstName] = useState(currentUser.firstName);
  const [lastName, setLastName] = useState(currentUser.lastName);
  const [phone, setPhone] = useState(currentUser.phone);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSavingProfile(true);
    const result = await updateProfile({ firstName, lastName, phone });
    setSavingProfile(false);
    if (!result.ok) {
      showToast(result.error, 'error');
      return;
    }
    setFirstName(result.user.firstName);
    setLastName(result.user.lastName);
    showToast('Profile updated');
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwError('');
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    const result = await changePassword({ currentPassword, newPassword });
    if (!result.ok) {
      setPwError(result.error);
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    showToast('Password updated');
  }

  return (
    <div className="max-w-lg space-y-8">
      <form onSubmit={handleSaveProfile} className="space-y-3">
        <h3 className="text-sm font-bold text-slate-700">Profile</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>First Name</label>
            <input value={firstName} onChange={(e) => setFirstName(e.target.value)} data-testid="settings-user-firstname-input" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Last Name</label>
            <input value={lastName} onChange={(e) => setLastName(e.target.value)} data-testid="settings-user-lastname-input" className={inputClass} />
          </div>
        </div>
        <div>
          <label className={labelClass}>Email</label>
          <input type="email" value={currentUser.email} disabled data-testid="settings-user-email-input" className={`${inputClass} bg-slate-50 text-slate-400 cursor-not-allowed`} />
          <p className="mt-1 text-xs text-slate-400">Email can't be changed yet.</p>
        </div>
        <div>
          <label className={labelClass}>Phone</label>
          <input type="tel" value={phone} onChange={(e) => setPhone(formatPhoneNumber(e.target.value))} data-testid="settings-user-phone-input" className={inputClass} />
        </div>
        <button type="submit" disabled={savingProfile} data-testid="settings-user-save-profile-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60">
          Save Profile
        </button>
      </form>

      <form onSubmit={handleChangePassword} className="space-y-3 pt-6 border-t border-slate-100">
        <h3 className="text-sm font-bold text-slate-700">Change Password</h3>
        {pwError && <div data-testid="settings-user-password-error-banner" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{pwError}</div>}
        <input type="password" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} data-testid="settings-user-current-password-input" className={inputClass} />
        <input type="password" minLength={8} placeholder="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} data-testid="settings-user-new-password-input" className={inputClass} />
        <input type="password" placeholder="Confirm new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} data-testid="settings-user-confirm-password-input" className={inputClass} />
        <button type="submit" data-testid="settings-user-update-password-button" className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Update Password
        </button>
      </form>
      <ConnectedAppsCard />
    </div>
  );
}

function BusinessInfoTab() {
  const { currentUser, updateCurrentUser, can } = useAuth();
  const canEdit = can('manageSettings');
  const { showToast } = useToast();
  const [form, setForm] = useState({ accentColor: '#6366f1', documentLayout: DEFAULT_LAYOUT_ID, documentTextScale: DEFAULT_TEXT_SCALE, ...currentUser.businessInfo });
  const [resizingLogo, setResizingLogo] = useState(false);

  function handleSubmit(e) {
    e.preventDefault();
    updateCurrentUser({ businessInfo: form });
    showToast('Business info saved');
  }

  async function handleLogoChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setResizingLogo(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 200);
      setForm((f) => ({ ...f, logo: dataUrl }));
    } catch (err) {
      showToast(err.message || 'Failed to load that image', 'error');
    } finally {
      setResizingLogo(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-3">
      <div>
        <label className={labelClass}>Company Logo</label>
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
            {form.logo ? (
              <img src={form.logo} alt="Company logo" className="max-w-full max-h-full object-contain" />
            ) : (
              <span className="text-xs text-slate-300 text-center px-1">Your Logo Here</span>
            )}
          </div>
          {canEdit && (
            <div className="flex flex-col gap-1.5">
              <label className="w-fit px-3 py-1.5 rounded-lg border border-indigo-300 text-indigo-600 text-xs font-semibold hover:bg-indigo-50 cursor-pointer">
                {resizingLogo ? 'Processing…' : form.logo ? 'Replace logo' : 'Upload logo'}
                <input type="file" accept="image/*" onChange={handleLogoChange} disabled={resizingLogo} data-testid="settings-business-logo-input" className="hidden" />
              </label>
              {form.logo && (
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, logo: '' }))}
                  data-testid="settings-business-remove-logo-button"
                  className="text-xs text-slate-400 hover:text-red-600 text-left"
                >
                  Remove logo
                </button>
              )}
            </div>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-400">Displays next to the GigWorks logo in the header.</p>
      </div>
      <div>
        <label className={labelClass}>Business Name</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} data-testid="settings-business-name-input" className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Business Address</label>
        <input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} data-testid="settings-business-address-input" className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Business Phone</label>
        <input type="tel" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: formatPhoneNumber(e.target.value) }))} data-testid="settings-business-phone-input" className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Business Email</label>
        <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} data-testid="settings-business-email-input" className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Payment Instructions</label>
        <textarea rows={3} value={form.paymentInstructions || ''} onChange={(e) => setForm((f) => ({ ...f, paymentInstructions: e.target.value }))} data-testid="settings-business-payment-instructions-input" className={inputClass} placeholder="e.g. Pay by check to Acme Events, or Venmo @acme-events" />
        <p className="mt-1 text-xs text-slate-400">Printed on invoices that are not paid online, so clients know how to pay you.</p>
      </div>
      <div>
        <label className={labelClass}>Brand Accent Color</label>
        <ColorPicker value={form.accentColor} onChange={(c) => setForm((f) => ({ ...f, accentColor: c }))} />
        <p className="mt-1 text-xs text-slate-400">Used for separators, headings, and table accents on proposals, contracts, prep sheets, and invoices — pick from the palette or click the wheel for any custom color.</p>
      </div>
      <div>
        <label className={labelClass}>Document Layout</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {DOCUMENT_LAYOUTS.map((layout) => (
            <button
              key={layout.id}
              type="button"
              onClick={() => setForm((f) => ({ ...f, documentLayout: layout.id }))}
              disabled={!canEdit}
              data-testid="settings-business-document-layout-button"
              className={`text-left px-3 py-2 rounded-lg border text-xs disabled:cursor-not-allowed ${
                (form.documentLayout || DEFAULT_LAYOUT_ID) === layout.id
                  ? 'border-indigo-500 ring-2 ring-indigo-100 bg-indigo-50'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="font-semibold text-slate-700">{layout.name}</div>
              <div className="text-slate-400 mt-0.5">{layout.description}</div>
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-400">Applies to proposals, contracts, and invoices — both PDFs and on-screen previews.</p>
      </div>
      <div>
        <label className={labelClass}>Document Text Size</label>
        <div className="flex gap-2">
          {TEXT_SCALE_STEPS.map((step) => (
            <button
              key={step.label}
              type="button"
              onClick={() => setForm((f) => ({ ...f, documentTextScale: step.value }))}
              disabled={!canEdit}
              data-testid="settings-business-text-scale-button"
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:cursor-not-allowed ${
                (form.documentTextScale ?? DEFAULT_TEXT_SCALE) === step.value
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-600'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {step.label}
            </button>
          ))}
        </div>
      </div>
      <button type="submit" disabled={!canEdit} data-testid="settings-business-save-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed">
        Save Business Info
      </button>
    </form>
  );
}

function CustomFieldsTab() {
  const { can } = useAuth();
  const canEdit = can('manageSettings');
  const {
    eventStatuses, addEventStatus, updateEventStatus, removeEventStatus,
  } = useData();
  return (
    <div className="space-y-10 max-w-2xl">
      <SimpleListField title="Contractor Categories" hint="The kinds of contractor you book, such as DJ, Photographer or Sound Tech." canEdit={canEdit} />
      <EventTypeListField canEdit={canEdit} />
      <ColorStatusListField
        title="Event Statuses"
        canEdit={canEdit}
        items={eventStatuses}
        onAdd={addEventStatus}
        onUpdate={updateEventStatus}
        onRemove={removeEventStatus}
        placeholder="New event status"
      />
      <InquiryStatusListField canEdit={canEdit} />
      <div>
        <h3 className="text-sm font-bold text-slate-700 mb-1">Booking workflow</h3>
        <p className="text-xs text-slate-400">
          "Where it is" advances automatically as proposals, contracts, events, and payments are completed. "Deal status" is Active, On Hold, Lost, or Cancelled.
        </p>
      </div>
    </div>
  );
}

function SimpleListField({ title, hint, canEdit }) {
  const { contractorTypes, addContractorType, removeContractorType } = useData();
  const [askConfirm, confirmDialog] = useConfirm();
  const [value, setValue] = useState('');

  function handleAdd(e) {
    e.preventDefault();
    if (!value.trim()) return;
    addContractorType(value);
    setValue('');
  }

  return (
    <div>
      {confirmDialog}
      <h3 className="text-sm font-bold text-slate-700 mb-1">{title}</h3>
      <p className="text-xs text-slate-400 mb-2">{hint}</p>
      <div className="flex flex-wrap gap-2 mb-3">
        {contractorTypes.map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
            {t}
            {canEdit && (
              <button type="button" onClick={() => askConfirm({ title: `Remove "${t}"?`, description: 'Existing contractors keep this category on their record, but it will no longer be offered as a choice.', onConfirm: () => removeContractorType(t) })} data-testid="settings-category-remove-button" className="text-slate-400 hover:text-red-600 px-1" aria-label={`Remove ${t}`}>✕</button>
            )}
          </span>
        ))}
      </div>
      {canEdit && (
        <form onSubmit={handleAdd} className="flex gap-2 max-w-sm">
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="New category" data-testid="settings-category-input" className={inputClass} />
          <button type="submit" data-testid="settings-category-add-button" className="shrink-0 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">Add</button>
        </form>
      )}
    </div>
  );
}

function EventTypeListField({ canEdit }) {
  const { eventTypes, addEventType, removeEventType } = useData();
  const [askConfirm, confirmDialog] = useConfirm();
  const [value, setValue] = useState('');

  function handleAdd(e) {
    e.preventDefault();
    if (!value.trim()) return;
    addEventType(value);
    setValue('');
  }

  return (
    <div>
      {confirmDialog}
      <h3 className="text-sm font-bold text-slate-700 mb-2">Event Types</h3>
      <div className="flex flex-wrap gap-2 mb-3">
        {eventTypes.map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium">
            {t}
            {canEdit && (
              <button type="button" onClick={() => askConfirm({ title: `Remove "${t}"?`, description: 'Existing events and bookings keep this type, but it will no longer be offered as a choice.', onConfirm: () => removeEventType(t) })} data-testid="settings-event-type-remove-button" className="text-slate-400 hover:text-red-600 px-1" aria-label={`Remove ${t}`}>✕</button>
            )}
          </span>
        ))}
      </div>
      {canEdit && (
        <form onSubmit={handleAdd} className="flex gap-2 max-w-sm">
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="New event type" data-testid="settings-event-type-input" className={inputClass} />
          <button type="submit" data-testid="settings-event-type-add-button" className="shrink-0 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">Add</button>
        </form>
      )}
    </div>
  );
}

function ColorStatusListField({ title, canEdit, items, onAdd, onUpdate, onRemove, placeholder }) {
  const [askConfirm, confirmDialog] = useConfirm();
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#6366f1');

  function handleAdd(e) {
    e.preventDefault();
    if (!label.trim()) return;
    onAdd({ label: label.trim(), color });
    setLabel('');
  }

  return (
    <div>
      {confirmDialog}
      <h3 className="text-sm font-bold text-slate-700 mb-2">{title}</h3>
      <div className="space-y-2 mb-3">
        {items.map((s) => (
          <div key={s.id} className="flex items-center gap-3 border border-slate-200 rounded-lg px-3 py-2">
            <Badge color={s.color}>{s.label}</Badge>
            <div className="flex-1">
              <ColorPicker value={s.color} onChange={(c) => onUpdate(s.id, { color: c })} />
            </div>
            {canEdit && (
              <button type="button" onClick={() => askConfirm({ title: `Remove "${s.label}"?`, description: 'Records already using this status keep it, but it will no longer be offered as a choice.', onConfirm: () => onRemove(s.id) })} data-testid="settings-event-status-remove-button" className="text-slate-400 hover:text-red-600 px-1" aria-label={`Remove ${s.label}`}>✕</button>
            )}
          </div>
        ))}
      </div>
      {canEdit && (
        <form onSubmit={handleAdd} className="flex flex-col gap-2 max-w-sm">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={placeholder} data-testid="settings-event-status-input" className={inputClass} />
          <ColorPicker value={color} onChange={setColor} />
          <button type="submit" data-testid="settings-event-status-add-button" className="shrink-0 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 self-start">Add Status</button>
        </form>
      )}
    </div>
  );
}

// Compact 3-way picker shared by the existing-status rows and the add-new
// form below — this is what determines which of the 3 sections (Confirmed/
// Tentative/Not Avail) a status's contractors show up under on an Event.
function BucketPicker({ value, onChange, testIdPrefix }) {
  return (
    <div className="flex gap-1">
      {BUCKETS.map((b) => (
        <button
          key={b.value}
          type="button"
          onClick={() => onChange(b.value)}
          data-testid={testIdPrefix ? `${testIdPrefix}-${b.value}-button` : undefined}
          className={`px-2 py-1 rounded-md text-xs font-semibold border ${
            value === b.value ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'
          }`}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}

function InquiryStatusListField({ canEdit }) {
  const { inquiryStatuses, addInquiryStatus, updateInquiryStatus, removeInquiryStatus } = useData();
  const [askConfirm, confirmDialog] = useConfirm();
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#6366f1');
  const [bucket, setBucket] = useState('tentative');

  function handleAdd(e) {
    e.preventDefault();
    if (!label.trim()) return;
    addInquiryStatus({ label: label.trim(), color, bucket, isConfirmed: bucket === 'confirmed' });
    setLabel('');
    setBucket('tentative');
  }

  function handleBucketChange(status, nextBucket) {
    updateInquiryStatus(status.id, { bucket: nextBucket, isConfirmed: nextBucket === 'confirmed' });
  }

  return (
    <div>
      {confirmDialog}
      <h3 className="text-sm font-bold text-slate-700 mb-1">Contractor "Inquiry Status"</h3>
      <p className="text-xs text-slate-400 mb-2">
        Tracks the response after a contractor is contacted about a gig. Each status belongs to one of 3 groups — Confirmed, Tentative, or Not Avail — which is how contractors are sectioned on an event; an event's own vendor status turns Confirmed once every contractor on it reaches a Confirmed status.
      </p>
      <div className="space-y-2 mb-3">
        {inquiryStatuses.map((s) => (
          <div key={s.id} className="flex items-center gap-3 border border-slate-200 rounded-lg px-3 py-2 flex-wrap">
            <Badge color={s.color}>{s.label}</Badge>
            <div className="flex-1 min-w-[120px]">
              <ColorPicker value={s.color} onChange={(c) => updateInquiryStatus(s.id, { color: c })} />
            </div>
            <BucketPicker value={statusBucket(s)} onChange={(nextBucket) => handleBucketChange(s, nextBucket)} testIdPrefix="settings-inquiry-status-row-bucket" />
            {canEdit && (
              <button type="button" onClick={() => askConfirm({ title: `Remove "${s.label}"?`, description: 'Inquiries already using this status keep it, but it will no longer be offered as a choice.', onConfirm: () => removeInquiryStatus(s.id) })} data-testid="settings-inquiry-status-remove-button" className="text-slate-400 hover:text-red-600 px-1" aria-label={`Remove ${s.label}`}>✕</button>
            )}
          </div>
        ))}
      </div>
      {canEdit && (
        <form onSubmit={handleAdd} className="flex flex-col gap-2 max-w-sm">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="New inquiry status" data-testid="settings-inquiry-status-input" className={inputClass} />
          <ColorPicker value={color} onChange={setColor} />
          <BucketPicker value={bucket} onChange={setBucket} testIdPrefix="settings-inquiry-status-add-bucket" />
          <button type="submit" data-testid="settings-inquiry-status-add-button" className="shrink-0 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 self-start">Add Status</button>
        </form>
      )}
    </div>
  );
}
