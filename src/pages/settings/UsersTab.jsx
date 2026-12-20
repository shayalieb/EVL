import { useEffect, useState } from 'react';
import { apiFetch, useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import Modal from '../../components/ui/Modal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import SearchInput from '../../components/ui/SearchInput';
import FilterSelect from '../../components/ui/FilterSelect';
import { matchesSearch } from '../../lib/search';
import LinkExpirationPicker from '../../components/LinkExpirationPicker';
import PermissionsEditor from './PermissionsEditor';
import { PERMISSION_KEYS, PRESETS, has, permissionLabel, summarizePermissions } from '../../lib/permissions';
import { emptyLinkExpiration, serializeLinkExpiration } from '../../lib/linkExpiration';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const labelClass = 'block text-xs font-semibold text-slate-500 mb-1';

const viewOnly = () => ({ ...PRESETS.find((preset) => preset.id === 'viewOnly').permissions });

export default function UsersTab() {
  const { role: myRole, currentUser } = useAuth();
  const { showToast } = useToast();
  const isOwner = myRole === 'owner';

  const [members, setMembers] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [editing, setEditing] = useState(null);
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

  async function handlePermissionsSave(member, permissions) {
    const data = await apiFetch(`/team/members/${member.id}`, { method: 'PATCH', body: JSON.stringify({ permissions }) });
    setMembers((prev) => prev.map((m) => (m.id === member.id ? data.member : m)));
    setEditing(null);
    showToast(`Permissions saved for ${member.firstName}`);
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
    if (permissionFilter && m.role === 'member' && !has(m.permissions, permissionFilter)) return false;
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
          options={PERMISSION_KEYS.map((key) => ({ value: key, label: permissionLabel(key) }))}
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

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="block w-full text-sm sm:table">
          <thead className="hidden sm:table-header-group">
            <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Permissions</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="block sm:table-row-group">
            {filteredMembers.length === 0 && (
              <tr>
                <td colSpan={5} className="block sm:table-cell px-4 py-10 text-center text-slate-400">
                  {members.length === 0 ? 'No team members yet.' : 'No members match your search or filters.'}
                </td>
              </tr>
            )}
            {filteredMembers.map((m) => (
              <tr key={m.id} data-testid="settings-users-row" className="relative block border-b border-slate-100 py-2 last:border-0 sm:table-row sm:border-slate-50 sm:py-0">
                <td className="block px-4 py-1 pr-14 font-medium text-slate-800 sm:table-cell sm:py-3 sm:pr-4">
                  {m.firstName} {m.lastName}
                  {m.invitation && m.invitation.status !== 'used' && (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${m.invitation.status === 'active' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                      {m.invitation.status === 'active' ? 'Invite pending' : 'Invite expired'}
                    </span>
                  )}
                </td>
                <td className="block break-all px-4 py-1 text-slate-500 sm:table-cell sm:break-normal sm:py-3">{m.email}</td>
                <td className="block px-4 py-1 sm:table-cell sm:py-3">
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
                <td className="block px-4 py-1 sm:table-cell sm:py-3">
                  {m.role === 'member' ? (
                    <MemberAccess permissions={m.permissions} onEdit={() => setEditing(m)} />
                  ) : (
                    <span className="text-xs text-slate-400">All (role-based)</span>
                  )}
                </td>
                <td className="absolute right-2 top-2 sm:static sm:table-cell sm:px-4 sm:py-3 sm:text-right">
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

      {editing && <EditPermissionsModal member={editing} onClose={() => setEditing(null)} onSave={handlePermissionsSave} />}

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

function MemberAccess({ permissions, onEdit }) {
  const { title, lines } = summarizePermissions(permissions);
  return (
    <div className="min-w-[12rem]">
      <p className="text-sm font-semibold text-slate-700" data-testid="settings-users-row-access">{title}</p>
      {lines.map((line) => <p key={line} className="text-xs text-slate-400">{line}</p>)}
      <button type="button" onClick={onEdit} data-testid="settings-users-row-edit-permissions" className="mt-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700">Edit permissions</button>
    </div>
  );
}

function EditPermissionsModal({ member, onClose, onSave }) {
  const [permissions, setPermissions] = useState(member.permissions);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave(member, permissions);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Permissions for ${member.firstName} ${member.lastName}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <div role="alert" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>}
        <PermissionsEditor value={permissions} onChange={setPermissions} />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
          <button type="submit" disabled={saving} data-testid="settings-users-permissions-save-button" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60">{saving ? 'Saving…' : 'Save permissions'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AddMemberModal({ open, onClose, onAdded }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '' });
  const [expiration, setExpiration] = useState(() => emptyLinkExpiration('7_days'));
  const [permissions, setPermissions] = useState(viewOnly);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ firstName: '', lastName: '', email: '' });
      setExpiration(emptyLinkExpiration('7_days'));
      setPermissions(viewOnly());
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

        <PermissionsEditor value={permissions} onChange={setPermissions} />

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
