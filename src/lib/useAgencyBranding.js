import { useCallback, useEffect, useMemo, useState } from 'react';
import { listAgencyGroups } from './agencyGroups';
import { brandingFromGroups } from './agencyBranding';

function useGroups(enabled) {
  const [groups, setGroups] = useState([]);
  useEffect(() => {
    if (!enabled) return;
    listAgencyGroups().then(setGroups).catch(() => {});
  }, [enabled]);
  return groups;
}

export function useAgencyBranding(groupId, accountBusinessInfo, enabled) {
  const groups = useGroups(enabled);
  return useMemo(() => (enabled ? brandingFromGroups(groups, groupId, accountBusinessInfo) : (accountBusinessInfo || {})), [accountBusinessInfo, enabled, groupId, groups]);
}

// For screens that handle several records at once (each may belong to a different group): a function from a group id
// to that group's letterhead.
export function useAgencyBrandingResolver(accountBusinessInfo, enabled) {
  const groups = useGroups(enabled);
  return useCallback((groupId) => (enabled ? brandingFromGroups(groups, groupId, accountBusinessInfo) : (accountBusinessInfo || {})), [accountBusinessInfo, enabled, groups]);
}
