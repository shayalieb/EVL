// The letterhead for a record: the managed group's stationery and logo when it belongs to a group (agency plans),
// otherwise the account's own. Single-group accounts have no group on their records, so they are unchanged.
export function brandingFromGroups(groups, groupId, accountBusinessInfo) {
  const group = groupId ? groups.find((item) => item.id === groupId) : null;
  if (!group) return accountBusinessInfo || {};
  const stationery = group.stationery || {};
  return { ...(accountBusinessInfo || {}), ...stationery, name: stationery.businessName || group.name, logo: group.logo || accountBusinessInfo?.logo || '' };
}
