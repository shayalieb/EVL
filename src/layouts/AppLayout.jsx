import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, apiFetch } from '../context/AuthContext';
import { useAgencyGroup } from '../context/AgencyGroupContext';
import Logo from '../components/ui/Logo';
import { BellIcon, SparkleIcon } from '../components/ui/icons';
import { fetchReminders, completeReminder, relatedRecordPath } from '../lib/reminders';
import { freshMessages, alertTitle, pageTitleWithCount } from '../lib/newMessageAlerts';
import AssistantModal from '../components/AssistantModal';
import PageHelpDrawer from '../components/PageHelpDrawer';
import { helpArticleForPath } from '../lib/pageHelp';
import { ASSISTANT_GUIDES } from '../lib/assistantGuides';
import { getAssistantTrainingProgress, saveAssistantTrainingProgress } from '../lib/assistant';

const TRAINING_ORDER = ['setup-business', 'migrate-data', 'first-booking', 'staff-event', 'invoice-payment', 'pay-contractors', 'day-of'];

// A short list that is always showing, then three folders that open on demand. Nothing was removed: the folder holding the page
// you are on opens by itself, and each person's open/closed choices are remembered.
const NAV = [
  { to: '/home', label: 'Home', icon: '🏠' },
  { to: '/bookings', label: 'Bookings', icon: '🤝', permission: 'viewBookings' },
  { to: '/events', label: 'Events', icon: '📅', permission: 'viewEvents' },
  { to: '/inbox', label: 'Inbox', icon: '✉️', permission: 'manageBookings' },
  { to: '/reminders', label: 'Reminders', icon: '🔔' },
  {
    id: 'money', label: 'Money', icon: '💵',
    items: [
      { to: '/financials', label: 'Financials', icon: '💵', permission: 'viewFinancials' },
      { to: '/settlements', label: 'Settlements', icon: '🧾', permission: 'closeOutGigs' },
    ],
  },
  {
    id: 'people', label: 'People & places', icon: '👥',
    items: [
      { to: '/clients', label: 'Clients', icon: '👤', permission: 'viewClients' },
      { to: '/contractors', label: 'Contractors', icon: '🧰', permission: 'viewContractors' },
      { to: '/venues', label: 'Venues', icon: '📍', permission: 'viewVenues' },
    ],
  },
  {
    id: 'library', label: 'Library & tools', icon: '📚',
    items: [
      { to: '/offerings', label: 'Offerings', icon: '🎁', permission: 'viewOfferings' },
      { to: '/set-lists', label: 'Set Lists', icon: '🎵', vertical: 'band_orchestra', permission: 'viewEvents' },
      { to: '/stage-plot-library', label: 'Stage Plot Library', icon: '🎛️', vertical: 'band_orchestra', permission: 'viewEvents' },
      { to: '/run-of-show-library', label: 'Run of Show', icon: '🗓️', vertical: 'band_orchestra', permission: 'viewEvents' },
      { to: '/email-templates', label: 'Email Templates', icon: '✉️' },
      { to: '/import', label: 'Import Data', icon: '📥', permissions: ['manageBookings', 'manageClients'] },
    ],
  },
];
const NAV_FOOTER = [
  { to: '/help', label: 'Help', icon: '💬' },
  { to: '/settings', label: 'Settings', icon: '⚙️' },
];
const NAV_OPEN_KEY = 'gigworksNavOpen';
const readOpenFolders = () => { try { return JSON.parse(localStorage.getItem(NAV_OPEN_KEY) || '[]'); } catch { return []; } };

export default function AppLayout() {
  const { currentUser, logout, sizeWarning, saveError, dismissSaveError, can } = useAuth();
  const { groups: agencyGroups, isAgency, loading: groupsLoading, selectedGroupId, selectedGroup, setSelectedGroupId, pathFor } = useAgencyGroup();
  const [sizeWarningDismissed, setSizeWarningDismissed] = useState(false);
  const [designPartnerNoticeDismissed, setDesignPartnerNoticeDismissed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [inboxUnread, setInboxUnread] = useState(0);
  const [inboxLatest, setInboxLatest] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [desktopAlerts, setDesktopAlerts] = useState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  const seenMessages = useRef(new Set());
  const firstInboxCheck = useRef(true);
  const location = useLocation();
  const locationRef = useRef(location);
  locationRef.current = location;
  const [reminders, setReminders] = useState([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [pageHelpOpen, setPageHelpOpen] = useState(false);
  const [assistantInitialView, setAssistantInitialView] = useState('chat');
  const [assistantInitialGuideId, setAssistantInitialGuideId] = useState(null);
  const [trainingProgress, setTrainingProgress] = useState([]);
  const [trainingLoaded, setTrainingLoaded] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!can('manageBookings')) return;
    let active = true;
    const load = () => {
      if (document.hidden && !firstInboxCheck.current && desktopAlerts !== 'granted') return;
      apiFetch('/inbox/summary?latest=true').then((data) => {
        if (!active) return;
        setInboxUnread(data.unreadCount);
        setInboxLatest(data.latest || []);
        const fresh = freshMessages(data.latest || [], seenMessages.current, { first: firstInboxCheck.current });
        firstInboxCheck.current = false;
        // Not worth an alert when you're already looking at that page.
        const here = locationRef.current.pathname;
        const news = fresh.filter((item) => item.link.split('?')[0] !== here);
        if (!news.length) return;
        setAlerts((prev) => [...news.map((item) => ({ ...item, key: item.messageId })), ...prev].slice(0, 3));
        if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          news.slice(0, 3).forEach((item) => {
            try { const n = new Notification(alertTitle(item), { body: item.subject || item.preview, tag: item.threadId }); n.onclick = () => { window.focus(); navigate(item.link); n.close(); }; } catch { /* some browsers only allow this from a service worker */ }
          });
        }
      }).catch(() => {});
    };
    load();
    const timer = setInterval(load, 30000);
    window.addEventListener('inbox-changed', load);
    window.addEventListener('focus', load);
    return () => { active = false; clearInterval(timer); window.removeEventListener('inbox-changed', load); window.removeEventListener('focus', load); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, desktopAlerts]);

  useEffect(() => {
    const base = document.title;
    document.title = pageTitleWithCount(base, inboxUnread);
    return () => { document.title = pageTitleWithCount(document.title, 0); };
  }, [inboxUnread]);

  useEffect(() => {
    let cancelled = false;
    // Skips the fetch while this tab is in the background — a user with
    // several tabs open was polling from every one of them every 60s
    // regardless of which they were actually looking at. visibilitychange
    // below re-fires load() the moment a backgrounded tab comes back, so
    // this only delays a stale bell, never leaves it stale indefinitely.
    const load = () => {
      if (document.hidden) return;
      fetchReminders()
        .then((list) => { if (!cancelled) setReminders(list); })
        .catch(() => {});
    };
    load();
    const interval = setInterval(load, 60 * 1000);
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;
    setTrainingLoaded(false);
    getAssistantTrainingProgress()
      .then((progress) => { if (!cancelled) setTrainingProgress(progress); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setTrainingLoaded(true); });
    return () => { cancelled = true; };
  }, [currentUser?.id]);

  useEffect(() => {
    function closeMenus(event) {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      setBellOpen(false);
      setMobileNavOpen(false);
      setAssistantOpen(false);
    }
    document.addEventListener('keydown', closeMenus);
    return () => document.removeEventListener('keydown', closeMenus);
  }, []);

  const pendingReminders = reminders
    .filter((r) => !r.completedAt)
    .sort((a, b) => new Date(a.remindAt) - new Date(b.remindAt));
  const dueReminders = pendingReminders.filter((r) => new Date(r.remindAt) <= new Date());

  async function handleMarkDone(id) {
    setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, completedAt: new Date().toISOString() } : r)));
    try {
      await completeReminder(id, true);
    } catch {
      // best effort — next poll will reconcile if this failed
    }
  }
  // Nav items with a `vertical` tag (e.g. Set Lists, band/orchestra only)
  // stay hidden for accounts that don't have it active — this is UX only,
  // same caveat as VerticalGate in App.jsx: the real authorization is
  // server-side, hiding a link here just avoids showing a dead end.
  const allowed = (item) => (!item.vertical || currentUser?.activeVerticals?.includes(item.vertical)) && (!item.permission || currentUser?.permissions?.[item.permission]) && (!item.permissions || item.permissions.every((permission) => currentUser?.permissions?.[permission]));
  const navEntries = NAV
    .map((entry) => (entry.items ? { ...entry, items: entry.items.filter(allowed) } : entry))
    .filter((entry) => (entry.items ? entry.items.length > 0 : allowed(entry)));
  if (currentUser?.planTier === 'agency') navEntries.splice(navEntries.findIndex((entry) => entry.to === '/reminders') + 1, 0, { to: '/agency/groups', label: 'Managed Groups', icon: '🏢' });
  const navFooter = [...NAV_FOOTER, ...(currentUser?.isPlatformAdmin ? [{ to: '/admin', label: 'Admin', icon: '🛡️' }] : [])];
  const [openFolders, setOpenFolders] = useState(readOpenFolders);
  const folderHoldingPage = navEntries.find((entry) => entry.items?.some((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)))?.id;
  const folderIsOpen = (id) => id === folderHoldingPage || openFolders.includes(id);
  function toggleFolder(id) {
    const next = folderIsOpen(id) ? openFolders.filter((value) => value !== id) : [...openFolders, id];
    setOpenFolders(next);
    try { localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(next)); } catch { /* remembering is optional */ }
  }

  async function handleLogout() {
    await logout();
    navigate('/auth');
  }

  const initials = `${currentUser?.firstName?.[0] || ''}${currentUser?.lastName?.[0] || ''}`.toUpperCase();
  // Client-side mirror of designPartnerExpiryScheduler.js's 30-day email —
  // this banner is just a visibility nudge for whoever's already logged in
  // during that window, not the actual notification mechanism. Stops
  // showing once freeAccessExpiresAt has actually passed, since at that
  // point ProtectedArea (App.jsx) redirects to PendingApprovalPage instead
  // of ever reaching AppLayout at all.
  const freeAccessExpiresAt = currentUser?.freeAccessExpiresAt ? new Date(currentUser.freeAccessExpiresAt) : null;
  const daysUntilFreeAccessExpires = freeAccessExpiresAt ? Math.ceil((freeAccessExpiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)) : null;
  const showDesignPartnerNotice = daysUntilFreeAccessExpires !== null && daysUntilFreeAccessExpires > 0 && daysUntilFreeAccessExpires <= 30;
  const availableTrainingGuides = TRAINING_ORDER
    .map((id) => ASSISTANT_GUIDES.find((guide) => guide.id === id))
    .filter((guide) => guide && (!guide.permission || can(guide.permission)));
  const recommendedGuide = trainingLoaded && availableTrainingGuides.find((guide) => {
    const progress = trainingProgress.find((item) => item.guideId === guide.id);
    return !progress?.completedAt && (!progress?.dismissedUntil || new Date(progress.dismissedUntil) <= new Date());
  });

  function openAssistant(view = 'chat', guideId = null) {
    setAssistantInitialView(view);
    setAssistantInitialGuideId(guideId);
    setAssistantOpen(true);
  }

  // The home-screen shortcut "Ask the assistant" opens /home?assistant=1.
  const [launchParams, setLaunchParams] = useSearchParams();
  useEffect(() => {
    if (launchParams.get('assistant') !== '1') return;
    openAssistant();
    const next = new URLSearchParams(launchParams);
    next.delete('assistant');
    setLaunchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchParams]);

  function handleTrainingChanged(saved) {
    setTrainingProgress((previous) => [...previous.filter((item) => item.guideId !== saved.guideId), saved]);
  }

  const pageHelpArticle = helpArticleForPath(location.pathname);
  useEffect(() => { setPageHelpOpen(false); }, [location.pathname]);

  async function dismissTrainingRecommendation() {
    if (!recommendedGuide) return;
    try {
      const saved = await saveAssistantTrainingProgress(recommendedGuide.id, { dismissDays: 7 });
      handleTrainingChanged(saved);
    } catch {
      setTrainingProgress((previous) => {
        const existing = previous.find((item) => item.guideId === recommendedGuide.id);
        return [...previous.filter((item) => item.guideId !== recommendedGuide.id), { ...existing, guideId: recommendedGuide.id, dismissedUntil: new Date(Date.now() + 7 * 86400000).toISOString(), completedSteps: existing?.completedSteps || [] }];
      });
    }
  }

  return (
    <div className="min-h-screen sm:h-[100dvh] bg-slate-50 flex flex-col">
      {alerts.length > 0 && (
        <div aria-live="polite" data-testid="new-message-alerts" className="fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
          {alerts.map((a) => (
            <div key={a.key} data-testid="new-message-alert" className="rounded-xl border border-indigo-200 bg-white p-3 shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 text-sm font-semibold text-slate-800">{alertTitle(a)}</div>
                <button type="button" aria-label="Dismiss" onClick={() => setAlerts((prev) => prev.filter((x) => x.key !== a.key))} className="text-slate-400 hover:text-slate-600">×</button>
              </div>
              <div className="mt-0.5 truncate text-xs text-slate-500">{a.label}</div>
              {(a.subject || a.preview) && <div className="mt-1 line-clamp-2 text-xs text-slate-600">{a.subject || a.preview}</div>}
              <Link to={a.link} onClick={() => setAlerts((prev) => prev.filter((x) => x.key !== a.key))} className="mt-2 inline-block text-xs font-semibold text-indigo-600 hover:text-indigo-700">Open →</Link>
            </div>
          ))}
        </div>
      )}
      <a href="#main-content" onClick={() => requestAnimationFrame(() => document.getElementById('main-content')?.focus())} className="fixed left-3 top-3 z-[100] -translate-y-20 focus:translate-y-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-lg">
        Skip to main content
      </a>
      <header className="h-20 border-b border-slate-200 bg-white flex items-center justify-between px-4 sm:px-6 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="sm:hidden min-w-11 min-h-11 text-slate-500 p-2 rounded-lg"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Toggle navigation"
            aria-expanded={mobileNavOpen}
            aria-controls="primary-navigation"
          >
            ☰
          </button>
          <Link to={pathFor('/home')} className="flex items-center gap-3">
            <Logo className="h-9 sm:h-14 w-auto" />
            {currentUser?.businessInfo?.logo && (
              <>
                <span className="h-8 w-px bg-slate-200" aria-hidden="true" />
                <img
                  src={currentUser.businessInfo.logo}
                  alt={currentUser.businessInfo.name ? `${currentUser.businessInfo.name} logo` : 'Company logo'}
                  className="h-10 w-auto max-w-[7rem] object-contain"
                />
              </>
            )}
          </Link>
        </div>

        <div className="hidden md:block text-lg font-bold text-slate-500">
          Event and Gig Management
        </div>

        <div className="flex items-center gap-2">
        {currentUser && pageHelpArticle && (
          <button
            type="button"
            onClick={() => setPageHelpOpen(true)}
            data-testid="page-help-button"
            title="Help with this page"
            aria-label="Help with this page"
            className="min-w-11 min-h-11 flex items-center justify-center rounded-full border border-slate-200 bg-white text-sm font-bold text-slate-500 hover:border-indigo-300 hover:text-indigo-600"
          >
            ?
          </button>
        )}
        {currentUser && (
          <button
            type="button"
            onClick={() => openAssistant()}
            data-testid="assistant-open-button"
            className="min-h-11 flex items-center gap-1.5 pl-2.5 pr-3 rounded-full border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300"
            aria-label="GigWorks Assistant"
          >
            <SparkleIcon className="w-4 h-4 shrink-0" />
            <span className="text-sm font-semibold lg:hidden">AI</span>
            <span className="hidden lg:inline text-sm font-semibold whitespace-nowrap">GigWorks Assistant</span>
          </button>
        )}
        <div className="relative">
          <button
            type="button"
            onClick={() => setBellOpen((v) => !v)}
            data-testid="reminders-bell-button"
            className="relative min-w-11 min-h-11 p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Reminders"
            aria-expanded={bellOpen}
            aria-haspopup="dialog"
          >
            <BellIcon className="w-5 h-5" />
            {dueReminders.length > 0 && (
              <span
                data-testid="reminders-bell-badge"
                className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white"
              >
                {dueReminders.length}
              </span>
            )}
          </button>
          {bellOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setBellOpen(false)} />
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-lg shadow-lg border border-slate-100 z-20 overflow-hidden" role="dialog" aria-label="Reminder notifications">
                <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-700">Reminders</div>
                {inboxLatest.length > 0 && (
                  <div data-testid="bell-new-messages" className="border-b border-slate-100 bg-indigo-50/40">
                    <div className="px-4 pt-2 text-[11px] font-bold uppercase tracking-wide text-indigo-700">New messages · {inboxUnread}</div>
                    {inboxLatest.map((m) => (
                      <Link key={m.messageId} to={m.link} onClick={() => setBellOpen(false)} data-testid="bell-new-message" className="block px-4 py-2 hover:bg-indigo-50">
                        <div className="truncate text-xs font-semibold text-slate-600">{m.label}</div>
                        <div className="truncate text-sm text-slate-800">{m.from}{m.subject ? ` — ${m.subject}` : ''}</div>
                        <div className="truncate text-xs text-slate-500">{m.preview}</div>
                      </Link>
                    ))}
                    {desktopAlerts === 'default' && <button type="button" data-testid="enable-desktop-alerts" onClick={() => Notification.requestPermission().then(setDesktopAlerts)} className="px-4 pb-2 text-xs font-semibold text-indigo-600 hover:text-indigo-700">Also alert me on this computer when a message arrives</button>}
                  </div>
                )}
                {pendingReminders.length === 0 ? (
                  <div className="px-4 py-6 text-sm text-slate-400 text-center">No reminders</div>
                ) : (
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
                    {pendingReminders.slice(0, 8).map((r) => {
                      const overdue = new Date(r.remindAt) <= new Date();
                      const path = (r.relatedType === 'inbox' && inboxLatest.find((m) => m.threadId === r.relatedId)?.link) || relatedRecordPath(r);
                      const body = (
                        <div className="min-w-0 flex-1">
                          {r.relatedName && (
                            <div className="text-xs font-semibold text-slate-500 truncate">{r.relatedName}</div>
                          )}
                          <div className="text-sm text-slate-700 truncate">{r.note}</div>
                          <div className={`text-xs mt-0.5 ${overdue ? 'text-red-600 font-medium' : 'text-slate-400'}`}>
                            {new Date(r.remindAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                          </div>
                        </div>
                      );
                      return (
                        <div key={r.id} className="px-4 py-2.5 flex items-start gap-2">
                          {path ? (
                            <Link to={path} onClick={() => setBellOpen(false)} className="min-w-0 flex-1 hover:opacity-80" data-testid={`reminders-bell-related-link-${r.id}`}>
                              {body}
                            </Link>
                          ) : body}
                          <button
                            type="button"
                            onClick={() => handleMarkDone(r.id)}
                            data-testid={`reminders-bell-markdone-${r.id}`}
                            className="shrink-0 min-h-11 px-2 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                          >
                            Done
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <NavLink
                  to="/reminders"
                  onClick={() => setBellOpen(false)}
                  className="block px-4 py-2.5 text-sm text-center text-indigo-600 font-semibold hover:bg-slate-50 border-t border-slate-100"
                >
                  View all reminders
                </NavLink>
              </div>
            </>
          )}
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="min-h-11 flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100"
            aria-label="Account menu"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <span className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-semibold flex items-center justify-center text-sm">
              {initials || '?'}
            </span>
            <span className="hidden sm:block text-sm font-medium text-slate-700">
              {currentUser?.firstName} {currentUser?.lastName}
            </span>
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 mt-2 w-44 bg-white rounded-lg shadow-lg border border-slate-100 z-20 overflow-hidden" role="menu">
                <NavLink
                  to="/settings"
                  onClick={() => setMenuOpen(false)}
                  className="block px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                  role="menuitem"
                >
                  Settings
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="block w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
                  role="menuitem"
                >
                  Logout
                </button>
              </div>
            </>
          )}
        </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        <nav
          id="primary-navigation"
          aria-label="Primary navigation"
          className={`${mobileNavOpen ? 'block' : 'hidden'} sm:block w-full sm:w-56 shrink-0 border-r border-slate-200 bg-white sm:min-h-0 sm:overflow-y-auto`}
        >
          <div className="p-3 space-y-4">
            {isAgency && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                <label htmlFor="agency-workspace-group" className="block text-[11px] font-semibold uppercase tracking-wide text-indigo-500">
                  Working group
                </label>
                <select
                  id="agency-workspace-group"
                  value={selectedGroupId}
                  onChange={(event) => setSelectedGroupId(event.target.value)}
                  disabled={groupsLoading}
                  className="mt-1.5 w-full min-h-11 rounded-lg border border-indigo-200 bg-white px-2.5 text-sm font-semibold text-slate-700 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
                >
                  <option value="">All groups</option>
                  {agencyGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
                <p className="mt-1.5 text-[11px] leading-4 text-slate-500">
                  {selectedGroup ? `Showing work for ${selectedGroup.name}.` : 'Showing agency-wide work.'}
                </p>
              </div>
            )}
            {(() => {
              const link = (item, nested) => (
                <NavLink
                  key={item.to}
                  to={pathFor(item.to)}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    `nav-item flex items-center gap-2 ${nested ? 'pl-8 pr-3 py-2' : 'px-3 py-2.5'} rounded-lg text-sm font-medium ${
                      isActive ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-600 hover:bg-slate-50'
                    }`
                  }
                >
                  <span aria-hidden="true">{item.icon}</span>
                  {item.label}
                  {item.to === '/inbox' && inboxUnread > 0 && <span className="ml-auto rounded-full bg-indigo-600 text-white px-2 text-xs">{inboxUnread}</span>}
                </NavLink>
              );
              return (
                <>
                  <div className="space-y-1">
                    {navEntries.map((entry) => {
                      if (!entry.items) return link(entry, false);
                      const open = folderIsOpen(entry.id);
                      return (
                        <div key={entry.id}>
                          <button
                            type="button"
                            onClick={() => toggleFolder(entry.id)}
                            aria-expanded={open}
                            aria-controls={`nav-folder-${entry.id}`}
                            data-testid={`nav-folder-${entry.id}`}
                            className="nav-item flex w-full items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50"
                          >
                            <span aria-hidden="true">{entry.icon}</span>
                            {entry.label}
                            <span aria-hidden="true" className={`ml-auto text-xs text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>▸</span>
                          </button>
                          {open && <div id={`nav-folder-${entry.id}`} className="space-y-1">{entry.items.map((item) => link(item, true))}</div>}
                        </div>
                      );
                    })}
                  </div>
                  <div className="space-y-1 border-t border-slate-100 pt-3">{navFooter.map((item) => link(item, false))}</div>
                </>
              );
            })()}
          </div>
        </nav>

        <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 p-4 sm:p-6 overflow-y-auto">
          {saveError && (
            <div role="alert" data-testid="account-save-error-banner" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <span>That change was not saved. {saveError}</span>
              <button type="button" onClick={dismissSaveError} className="shrink-0 text-red-600 hover:text-red-800 font-semibold" aria-label="Dismiss">✕</button>
            </div>
          )}
          {sizeWarning && !sizeWarningDismissed && (
            <div data-testid="account-size-warning-banner" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <span>{sizeWarning.message}</span>
              <button
                type="button"
                onClick={() => setSizeWarningDismissed(true)}
                data-testid="account-size-warning-dismiss-button"
                className="shrink-0 text-amber-600 hover:text-amber-800 font-semibold"
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          )}
          {showDesignPartnerNotice && !designPartnerNoticeDismissed && (
            <div data-testid="design-partner-expiry-banner" className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
              <span>
                Your free design partner access ends in {daysUntilFreeAccessExpires} day{daysUntilFreeAccessExpires === 1 ? '' : 's'} ({freeAccessExpiresAt.toLocaleDateString()}).{' '}
                <Link to={pathFor('/settings')} className="font-semibold underline hover:no-underline">Choose a plan</Link> to keep going without interruption.
              </span>
              <button
                type="button"
                onClick={() => setDesignPartnerNoticeDismissed(true)}
                data-testid="design-partner-expiry-dismiss-button"
                className="shrink-0 text-indigo-600 hover:text-indigo-800 font-semibold"
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          )}
          {recommendedGuide && location.pathname === '/home' && (
            <div data-testid="assistant-training-banner" className={`mb-4 ${location.pathname === '/home' ? 'flex' : 'hidden sm:flex'} flex-col gap-3 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-violet-50 px-4 py-3 text-sm text-slate-700 sm:flex-row sm:items-center sm:justify-between`}>
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white"><SparkleIcon className="h-4 w-4" /></span>
                <div>
                  <div className="font-bold text-slate-900">Your next GigWorks lesson: {recommendedGuide.title}</div>
                  <div className="mt-0.5 text-xs leading-5 text-slate-600">A {recommendedGuide.duration} guided walkthrough. Your progress is saved, so you can leave and resume anytime.</div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
                <button type="button" onClick={dismissTrainingRecommendation} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-white/70">Remind me next week</button>
                <button type="button" onClick={() => openAssistant('learn', recommendedGuide.id)} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700">Start lesson →</button>
              </div>
            </div>
          )}
          <Outlet />
        </main>
      </div>
      {pageHelpOpen && <PageHelpDrawer article={pageHelpArticle} onClose={() => setPageHelpOpen(false)} />}
      <AssistantModal open={assistantOpen} onClose={() => setAssistantOpen(false)} initialView={assistantInitialView} initialGuideId={assistantInitialGuideId} onTrainingChanged={handleTrainingChanged} />
    </div>
  );
}
