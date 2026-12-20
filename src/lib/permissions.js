// How team permissions are laid out on screen. The stored keys are the server's (server/src/lib/membership.js).

export const AREAS = [
  { label: 'Clients', view: 'viewClients', manage: 'manageClients' },
  { label: 'Venues', view: 'viewVenues', manage: 'manageVenues' },
  { label: 'Contractors', view: 'viewContractors', manage: 'manageContractors' },
  { label: 'Offerings', view: 'viewOfferings', manage: 'manageOfferings' },
  { label: 'Bookings', hint: 'Includes proposals, contracts and invoices', view: 'viewBookings', manage: 'manageBookings' },
  { label: 'Events', view: 'viewEvents', manage: 'manageEvents' },
];

export const SWITCH_GROUPS = [
  {
    label: 'Money',
    items: [
      { key: 'viewFinancials', label: 'View financials' },
      { key: 'recordFinancialTransactions', label: 'Record payments and expenses' },
      { key: 'exportFinancialReports', label: 'Export financial reports' },
      { key: 'closeOutGigs', label: 'Settlements and closing out gigs' },
    ],
  },
  {
    label: 'Setup',
    items: [
      { key: 'manageSettings', label: 'Business info and custom fields' },
      { key: 'manageEmailTemplates', label: 'Email, proposal and contract templates' },
    ],
  },
];

export const PERMISSION_KEYS = [...AREAS.flatMap((area) => [area.manage, area.view]), ...SWITCH_GROUPS.flatMap((group) => group.items.map((item) => item.key))];

// Managing an area, or an area that depends on it, always includes seeing it. Mirrors IMPLIED_VIEWS on the server.
const VIEW_IMPLIED_BY = {
  viewClients: ['manageClients', 'manageBookings', 'manageEvents'],
  viewContractors: ['manageContractors', 'manageEvents'],
  viewBookings: ['manageBookings'],
  viewEvents: ['manageEvents', 'closeOutGigs'],
  viewVenues: ['manageVenues', 'manageBookings', 'manageEvents'],
  viewOfferings: ['manageOfferings', 'manageBookings', 'manageEvents'],
};

// The permission that forces this view on, if any, so the screen can say which one.
export function viewImpliedBy(viewKey, permissions) {
  return VIEW_IMPLIED_BY[viewKey]?.find((key) => permissions[key]) || null;
}

export function permissionLabel(key) {
  const area = AREAS.find((item) => item.manage === key || item.view === key);
  if (area) return `${area.manage === key ? 'Manage' : 'View'} ${area.label.toLowerCase()}`;
  return SWITCH_GROUPS.flatMap((group) => group.items).find((item) => item.key === key)?.label || key;
}

export const has = (permissions, key) => !!permissions[key] || !!viewImpliedBy(key, permissions);

export function areaLevel(area, permissions) {
  if (permissions[area.manage]) return 'manage';
  return has(permissions, area.view) ? 'view' : 'none';
}

export function withAreaLevel(area, level, permissions) {
  return { ...permissions, [area.manage]: level === 'manage', [area.view]: level !== 'none' };
}

const only = (...keys) => Object.fromEntries(PERMISSION_KEYS.map((key) => [key, keys.includes(key)]));
const VIEW_ONLY = AREAS.map((area) => area.view);

export const PRESETS = [
  { id: 'viewOnly', label: 'View only', description: 'Sees everything except money, changes nothing', permissions: only(...VIEW_ONLY) },
  { id: 'booker', label: 'Booker', description: 'Clients, venues and bookings', permissions: only('manageClients', 'manageVenues', 'manageBookings', 'viewOfferings') },
  { id: 'coordinator', label: 'Coordinator', description: 'Events, venues and contractors', permissions: only('manageEvents', 'manageVenues', 'manageContractors', 'viewClients') },
  { id: 'bookkeeper', label: 'Bookkeeper', description: 'Money and settlements', permissions: only('viewBookings', 'viewFinancials', 'recordFinancialTransactions', 'exportFinancialReports', 'closeOutGigs') },
];

// The preset that gives exactly the same access, if any.
export function matchingPreset(permissions) {
  return PRESETS.find((preset) => PERMISSION_KEYS.every((key) => has(preset.permissions, key) === has(permissions, key))) || null;
}

export function summarizePermissions(permissions) {
  const preset = matchingPreset(permissions);
  if (preset) return { title: preset.label, lines: [preset.description] };
  const manages = AREAS.filter((area) => areaLevel(area, permissions) === 'manage').map((area) => area.label);
  const sees = AREAS.filter((area) => areaLevel(area, permissions) === 'view').map((area) => area.label);
  const extras = SWITCH_GROUPS.flatMap((group) => group.items).filter((item) => permissions[item.key]).map((item) => item.label);
  const lines = [manages.length && `Manages: ${manages.join(', ')}`, sees.length && `Views: ${sees.join(', ')}`, extras.length && `Also: ${extras.join(', ')}`].filter(Boolean);
  return { title: 'Custom', lines: lines.length ? lines : ['No access'] };
}
