import { useEffect, useState } from 'react';
import { apiFetch, useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import Modal from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import SearchInput from '../../components/ui/SearchInput';
import FilterSelect from '../../components/ui/FilterSelect';
import { matchesSearch } from '../../lib/search';
import LinkExpirationPicker from '../../components/LinkExpirationPicker';
import { emptyLinkExpiration, serializeLinkExpiration } from '../../lib/linkExpiration';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const labelClass = 'block text-xs font-semibold text-slate-500 mb-1';

const PERMISSION_FIELDS = [
  { key: 'manageContractors', label: 'Manage Contractors' },
  { key: 'manageClients', label: 'Manage Clients' },
  { key: 'manageVenues', label: 'Manage Venues' },
  { key: 'manageBookings', label: 'Manage Bookings' },
  { key: 'manageEvents', label: 'Manage Events' },
  { key: 'manageEmailTemplates', label: 'Manage Email, Proposal & Contract Templates' },
  { key: 'manageOfferings', label: 'Manage Offerings' },
  { key: 'manageSettings', label: 'Manage Business Info & Custom Fields' },
  { key: 'viewFinancials', label: 'View Financials' },
  { key: 'recordFinancialTransactions', label: 'Record Financial Transactions' },
  { key: 'exportFinancialReports', label: 'Export Financial Reports' },
  { key: 'closeOutGigs', label: 'Settlements & Close Out Gigs' },
  { key: 'viewClients', label: 'View Clients' },
  { key: 'viewContractors', label: 'View Contractors' },
  { key: 'viewBookings', label: 'View Bookings, Proposals, Contracts & Invoices' },
  { key: 'viewEvents', label: 'View Events' },
  { key: 'viewVenues', label: 'View Venues' },
  { key: 'viewOfferings', label: 'View Offerings' },
];

// Managing an area, or an area that depends on it, always includes seeing it. Mirrors IMPLIED_VIEWS on the server.
const VIEW_IMPLIED_BY = {
  viewClients: ['manageClients', 'manageBookings', 'manageEvents'],
  viewContractors: ['manageContractors', 'manageEvents'],
  viewBookings: ['manageBookings'],
  viewEvents: ['manageEvents', 'closeOutGigs'],
  viewVenues: ['manageVenues', 'manageBookings', 'manageEvents'],
  viewOfferings: ['manageOfferings', 'manageBookings', 'manageEvents'],
};
const impliedView = (key, permissions) => !!VIEW_IMPLIED_BY[key]?.some((manageKey) => permissions[manageKey]);

// New members start able to see everything (as members always could); an owner narrows it by unticking.
function emptyPermissions() {
  return Object.fromEntries(PERMISSION_FIELDS.map((p) => [p.key, p.key.startsWith('view') && p.key !== 'viewFinancials']));
}

export default function UsersTab() {
  const { role: myRole, currentUser } = useAuth();
  const { showToast } = useToast();
  const isOwner = myRole === 'owner';

  const [members, setMembers] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [permissionFilter, setPermissionFilter] = useState('');

  useEffect(() => {
    apiFetch('/team/members')
      .then((data) => setMembers(data.members))
      .catch((err) => setLoadError(err.message));
  }, []);

  async function handleRoleChange(member, newRole) {
    try {
      const data = await apiFetch(`/team/members/${member.id}`, { method: 'PATCH', body: JSON.stringify({ role: newRole }) });
      setMembers((prev) => prev.map((m) => (m.id === member.id ? data.member : m)));
      showToast(newRole === 'admin' ? 'Promoted to Admin' : 'Demoted to Member');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handlePermissionToggle(member, key, value) {
    try {
      const data = await apiFetch(`/team/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions: { ...member.permissions, [key]: value } }),
      });
      setMembers((prev) => prev.map((m) => (m.id === member.id ? data.member : m)));
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function handleRemove() {
    try {
      await apiFetch(`/team/members/${removeTarget.id}`, { method: 'DELETE' });
      setMembers((prev) => prev.filter((m) => m.id !== removeTarget.id));
      showToast('Member removed');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRemoveTarget(null);
    }
  }

  if (loadError) return <div data-testid="settings-users-error-banner" className="text-sm text-red-600">{loadError}</div>;
  if (!members) return <div className="text-sm text-slate-400">Loading…</div>;

  const hasFilters = !!(search || roleFilter || permissionFilter);
  const filteredMembers = members.filter((m) => {
    if (roleFilter && m.role !== roleFilter) return false;
    if (permissionFilter && !m.permissions[permissionFilter]) return false;
    return matchesSearch(search, [m.firstName, m.lastName, m.email]);
  });

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-700">Team Members</h3>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          data-testid="settings-users-invite-button"
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
        >
          + Invite Member
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name or email…" className="w-72" testId="settings-users-search-input" />
        <FilterSelect
          value={roleFilter}
          onChange={setRoleFilter}
          allLabel="All Roles"
          options={[
            { value: 'owner', label: 'Owner' },
            { value: 'admin', label: 'Admin' },
            { value: 'member', label: 'Member' },
          ]}
          testId="settings-users-role-filter"
        />
        <FilterSelect
          value={permissionFilter}
          onChange={setPermissionFilter}
          allLabel="All Permissions"
          options={PERMISSION_FIELDS.map((p) => ({ value: p.key, label: p.label }))}
          testId="settings-users-permission-filter"
        />
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setRoleFilter(''); setPermissionFilter(''); }}
            data-testid="settings-users-clear-filters-button"
            className="text-sm font-semibold text-slate-500 hover:text-slate-700"
          >
            Clear
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Permissions</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredMembers.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                  {members.length === 0 ? 'No team members yet.' : 'No members match your search or filters.'}
                </td>
              </tr>
            )}
            {filteredMembers.map((m) => (
              <tr key={m.id} data-testid="settings-users-row" className="border-b border-slate-50 last:border-0">
                <td className="px-4 py-3 font-medium text-slate-800">
                  {m.firstName} {m.lastName}
                  {m.invitation && m.invitation.status !== 'used' && (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${m.invitation.status === 'active' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                      {m.invitation.status === 'active' ? 'Invite pending' : 'Invite expired'}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-500">{m.email}</td>
                <td className="px-4 py-3">
                  {m.role === 'owner' && <span className="text-xs font-semibold text-indigo-600">Owner</span>}
                  {m.role !== 'owner' && isOwner && (
                    <select
                      value={m.role}
                      onChange={(e) => handleRoleChange(m, e.target.value)}
                      data-testid="settings-users-row-role-select"
                      className="text-xs border border-slate-300 rounded-md px-2 py-1"
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  )}
                  {m.role !== 'owner' && !isOwner && <span className="text-xs text-slate-500 capitalize">{m.role}</span>}
                </td>
                <td className="px-4 py-3">
                  {m.role === 'member' ? (
                    <div className="flex flex-wrap gap-2">
                      {PERMISSION_FIELDS.map((p) => (
                        <label key={p.key} className="flex items-center gap-1 text-xs text-slate-500">
                          <input
                            type="checkbox"
                            checked={!!m.permissions[p.key] || impliedView(p.key, m.permissions)}
                            disabled={impliedView(p.key, m.permissions)}
                            title={impliedView(p.key, m.permissions) ? 'Included because this member can manage something that needs it' : undefined}
                            onChange={(e) => handlePermissionToggle(m, p.key, e.target.checked)}
                            data-testid="settings-users-row-permission-checkbox"
                          />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">All (role-based)</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  {m.role !== 'owner' && m.userId !== currentUser.id && (m.role !== 'admin' || isOwner) && (
                    <button
                      type="button"
                      onClick={() => setRemoveTarget(m)}
                      data-testid="settings-users-row-remove-button"
                      className="p-2 min-w-9 min-h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                      aria-label={`Remove ${m.firstName}`}
                    >
                      🗑
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AddMemberModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={(member) => {
          setMembers((prev) => [...prev, member]);
          setAddOpen(false);
        }}
      />

      <ConfirmDialog
        open={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleRemove}
        title="Remove member?"
        description={`This will remove ${removeTarget?.firstName} ${removeTarget?.lastName}'s access to this account. Their login will remain but they won't see any account data.`}
        confirmLabel="Remove"
      />
    </div>
  );
}

function AddMemberModal({ open, onClose, onAdded }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '' });
  const [expiration, setExpiration] = useState(() => emptyLinkExpiration('7_days'));
  const [permissions, setPermissions] = useState(emptyPermissions());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ firstName: '', lastName: '', email: '' });
      setExpiration(emptyLinkExpiration('7_days'));
      setPermissions(emptyPermissions());
      setError('');
    }
  }, [open]);

  function update(field, val) {
    setForm((f) => ({ ...f, [field]: val }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const data = await apiFetch('/team/members', {
        method: 'POST',
        body: JSON.stringify({ ...form, email: form.email.trim().toLowerCase(), permissions, expiration: serializeLinkExpiration(expiration) }),
      });
      onAdded(data.member);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Invite Team Member">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <div data-testid="settings-users-add-error-banner" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>First Name</label>
            <input required value={form.firstName} onChange={(e) => update('firstName', e.target.value)} data-testid="settings-users-add-firstname-input" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Last Name</label>
            <input required value={form.lastName} onChange={(e) => update('lastName', e.target.value)} data-testid="settings-users-add-lastname-input" className={inputClass} />
          </div>
        </div>

        <div>
          <label className={labelClass}>Email</label>
          <input required type="email" value={form.email} onChange={(e) => update('email', e.target.value)} data-testid="settings-users-add-email-input" className={inputClass} />
        </div>

        <LinkExpirationPicker value={expiration} onChange={setExpiration} label="Invitation expiration" testId="settings-users-invite-expiration" />

        <div>
          <label className={labelClass}>Permissions</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PERMISSION_FIELDS.map((p) => (
              <label key={p.key} className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={permissions[p.key] || impliedView(p.key, permissions)}
                  disabled={impliedView(p.key, permissions)}
                  onChange={(e) => setPermissions((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                  data-testid="settings-users-add-permission-checkbox"
                />
                {p.label}
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} data-testid="settings-users-add-cancel-button" className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
          <button type="submit" disabled={saving} data-testid="settings-users-add-submit-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60">
            {saving ? 'Sending…' : 'Send Invitation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
