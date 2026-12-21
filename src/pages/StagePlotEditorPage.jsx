import { useCallback, useEffect, useRef, useState } from 'react';
import { useSidePanelGuard } from '../components/ui/sidePanelGuard';
import useConfirm from '../components/ui/useConfirm';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  getOrCreateStagePlot, addStagePlotPage, deleteStagePlotPage, saveStagePlotPage,
  updateStagePlotChannel, addStagePlotChannel, setStagePlotAdvancing, saveStagePlotRiderNotes, deleteStagePlotChannel, reorderStagePlotChannels,
  addStagePlotBacklineItem, updateStagePlotBacklineItem, deleteStagePlotBacklineItem,
  applyStagePlotLibraryItem, reviewStagePlotProduction, applyStagePlotAiReview, proposeStagePlotAiItems, confirmStagePlotAiItems,
} from '../lib/stagePlots';
import { generateStagePlotPdf } from '../lib/stagePlotPdf';
import { generateTechPackPdf } from '../lib/stagePlotTechPack';
import { getThreadSummaries } from '../lib/email/threads';
import StagePlotPageEditor from '../components/StagePlotPageEditor';
import StagePlotChannelList from '../components/StagePlotChannelList';
import StagePlotBacklineList from '../components/StagePlotBacklineList';
import StagePlotAiPromptBar from '../components/StagePlotAiPromptBar';
import StagePlotAiReview from '../components/StagePlotAiReview';
import StagePlotProposalCard from '../components/StagePlotProposalCard';
import StagePlotSuggestionBanner from '../components/StagePlotSuggestionBanner';
import StagePlotReadiness from '../components/StagePlotReadiness';
import StagePlotAdvancing from '../components/StagePlotAdvancing';
import StagePlotRiderNotes from '../components/StagePlotRiderNotes';
import { HeaderMenu, HeaderMenuItem } from '../components/HeaderMenu';
import StagePlotChangeoverModal from '../components/StagePlotChangeoverModal';
import StagePlot3DModal from '../components/StagePlot3DModal';
import { buildStagePlotSvg } from '../lib/stagePlotSvg';
import { STAGE_PLOT_ICONS } from '../lib/canvasEngine/stagePlotIcons';
import StagePlotMonitorMixes from '../components/StagePlotMonitorMixes';
import StagePlotShareModal from '../components/StagePlotShareModal';
import StagePlotEmailModal from '../components/StagePlotEmailModal';
import EmailThreadModal from '../components/EmailThreadModal';
import Modal from '../components/ui/Modal';
import SearchInput from '../components/ui/SearchInput';
import { useToast } from '../components/ui/Toast';
import { matchesSearch } from '../lib/search';
import { getEvent } from '../lib/events';
import { useContractorHydration } from '../lib/useContractorHydration';
import { isValidEmailAddress } from '../lib/format';
import { getStagePlotShare } from '../lib/stagePlotShare';
import { useAgencyBranding } from '../lib/useAgencyBranding';

const inputClass = 'w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';

function formatTimeAgo(iso) {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

// onClose is only passed when this is rendered inside EventFormPage's
// "Stage Plot" popup (see EventFormPage.jsx) rather than at its own route —
// useParams() still resolves eventId correctly either way, since this
// component sits inside the /events/:eventId route tree in both cases.
export default function StagePlotEditorPage({ onClose } = {}) {
  const [askConfirm, confirmDialog] = useConfirm();
  const { eventId } = useParams();
  const isModal = !!onClose;
  // Escape is for cancelling a tool or a window in here, never for closing the whole editor.
  useSidePanelGuard((reason) => reason !== 'escape');
  const { currentUser } = useAuth();
  const { contractors, stagePlotLibrary, refreshStagePlotLibrary, saveStagePlotToLibrary, searchVenues, addVenue, updateVenue } = useData();
  const { showToast } = useToast();
  const [event, setEvent] = useState(null);
  const businessInfo = useAgencyBranding(event?.groupId, currentUser?.businessInfo, currentUser?.planTier === 'agency');
  const [savedVenue, setSavedVenue] = useState(null);
  const [changeoverOpen, setChangeoverOpen] = useState(false);
  const SECTIONS = ['plot', 'production', 'backline', 'advancing', 'sent'];
  // The open tab lives in the address (?tab=backline) so a reload, a shared link or the back button keeps your place.
  const [section, setSectionState] = useState(() => {
    if (isModal || typeof window === 'undefined') return 'plot';
    const requested = new URLSearchParams(window.location.search).get('tab');
    return SECTIONS.includes(requested) ? requested : 'plot';
  });
  function setSection(next) {
    setSectionState(next);
    if (isModal) return;
    const url = new URL(window.location.href);
    if (next === 'plot') url.searchParams.delete('tab'); else url.searchParams.set('tab', next);
    window.history.replaceState(window.history.state, '', url);
  }
  const [view3d, setView3d] = useState(null);
  const venueName = (event?.venue?.name || '').trim();
  // The address book entry for this event's venue (matched by name), which may remember a stage.
  useEffect(() => {
    let cancelled = false;
    setSavedVenue(null);
    if (!venueName) return undefined;
    searchVenues(venueName).then((items) => {
      if (!cancelled) setSavedVenue(items.find((v) => v.name.trim().toLowerCase() === venueName.toLowerCase()) || null);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [venueName, searchVenues]);

  const handleSaveVenueStage = useCallback(async (stage) => {
    // Look again at save time so a venue that was added since this page loaded is updated, not duplicated.
    const existing = savedVenue || (await searchVenues(venueName)).find((v) => v.name.trim().toLowerCase() === venueName.toLowerCase());
    const record = existing
      ? await updateVenue(existing.id, { stage })
      : await addVenue({ ...(event?.venue || {}), name: venueName, stage });
    setSavedVenue(record);
  }, [savedVenue, searchVenues, updateVenue, addVenue, event, venueName]);
  const [plot, setPlot] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [activePageId, setActivePageId] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState(null);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [emailStagePlot, setEmailStagePlot] = useState(null);
  const [threadSummaries, setThreadSummaries] = useState({});
  const [activeThreadContractorId, setActiveThreadContractorId] = useState(null);
  const [saveLibraryModalOpen, setSaveLibraryModalOpen] = useState(false);
  const [saveLibraryName, setSaveLibraryName] = useState('');
  const [savingToLibrary, setSavingToLibrary] = useState(false);
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [applyingLibraryId, setApplyingLibraryId] = useState(null);
  const [libraryImportMode, setLibraryImportMode] = useState('append');
  const [libraryImportInclude, setLibraryImportInclude] = useState({ pages: true, channels: true, backlineItems: true });
  const [aiProposal, setAiProposal] = useState(null);
  const [aiProposing, setAiProposing] = useState(false);
  const [aiConfirming, setAiConfirming] = useState(false);
  const [dismissedSuggestionTypes, setDismissedSuggestionTypes] = useState(() => new Set());
  const pageEditorRef = useRef(null);

  useContractorHydration([
    ...(event?.contractorBookings || []).map((booking) => booking.contractorId),
    ...Object.keys(threadSummaries),
  ]);

  // Same "own by contractor, event-scoped" thread system used everywhere
  // else contractor email lives (see EventFormPage.jsx) — a Stage Plot
  // email and a prep-sheet email to the same contractor about the same
  // event land in one shared conversation, not separate silos.
  const refreshThreadSummaries = useCallback(async () => {
    try {
      setThreadSummaries(await getThreadSummaries(eventId));
    } catch {
      // best-effort — the ledger just shows nothing if this fails
    }
  }, [eventId]);

  useEffect(() => {
    let cancelled = false;
    getEvent(eventId).then((record) => { if (!cancelled) setEvent(record); }).catch(() => {});
    getOrCreateStagePlot(eventId)
      .then((p) => {
        setPlot(p);
        setActivePageId(p.pages[0]?.id || null);
      })
      .catch((err) => setLoadError(err.message));
    refreshThreadSummaries();
    return () => { cancelled = true; };
  }, [eventId, refreshThreadSummaries, loadAttempt]);

  // A selected icon only means something on the page it was selected on —
  // clear it whenever the active page changes instead of leaving a stale
  // elementId pointing at an icon on a different page.
  useEffect(() => {
    setSelectedElementId(null);
  }, [activePageId]);

  useEffect(() => {
    if (!libraryPickerOpen) return undefined;
    const timer = setTimeout(() => refreshStagePlotLibrary(librarySearch).catch(() => {}), 250);
    return () => clearTimeout(timer);
  }, [libraryPickerOpen, librarySearch, refreshStagePlotLibrary]);

  function handlePageSaved(pageId, patch) {
    setPlot((prev) => (prev ? { ...prev, pages: prev.pages.map((pg) => (pg.id === pageId ? { ...pg, ...patch } : pg)) } : prev));
  }

  // The 3D view draws the saved page, so save pending canvas changes first and it always matches the plot on screen.
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const imageName = (extension) => `${(event?.name || 'Stage-Plot').replace(/[^a-z0-9]+/gi, '-')}-${(activePage?.name || 'Page').replace(/[^a-z0-9]+/gi, '-')}.${extension}`;

  async function handleExportImage(kind) {
    const latest = await flushActivePage();
    const page = latest?.pages?.find((item) => item.id === activePageId);
    if (!page) return;
    if (kind === 'png') {
      const dataUrl = pageEditorRef.current?.exportPng?.();
      if (!dataUrl) { showToast('The plot is not ready to export yet.', 'error'); return; }
      downloadBlob(await (await fetch(dataUrl)).blob(), imageName('png'));
    } else {
      const svg = buildStagePlotSvg(page.scene, { icons: STAGE_PLOT_ICONS, elementNumbers, title: `${event?.name || 'Stage Plot'} — ${page.name}` });
      downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), imageName('svg'));
    }
  }

  async function handleOpen3d() {
    const latest = await flushActivePage();
    const page = latest?.pages?.find((item) => item.id === activePageId);
    if (page) setView3d({ scene: page.scene, name: page.name });
  }

  async function flushActivePage() {
    if (!activePageId || !pageEditorRef.current?.hasUnsavedChanges?.()) return plot;
    const saved = await pageEditorRef.current.flush();
    if (!saved) {
      showToast('The latest canvas changes could not be saved. Try again before continuing.', 'error');
      return null;
    }
    const nextPlot = { ...plot, pages: plot.pages.map((page) => (page.id === activePageId ? { ...page, ...saved } : page)) };
    setPlot(nextPlot);
    return nextPlot;
  }

  // Placing an icon on the canvas no longer auto-creates a linked Production
  // List row for it — an icon only ends up on the list once someone
  // deliberately adds it there (the canvas double-click popup's "+ Add to
  // Production List", or this list's own "+ Add Item for Selected Icon"),
  // so the list stays exactly what the account actually wants tracked
  // rather than every prop placed on the plot. Deleting an icon that IS
  // linked still cleans up its row, though, so a deliberately-added row
  // never gets left dangling after its icon is gone.
  async function handleElementDeleted(elementId) {
    const channel = plot.channels.find((c) => c.elementId === elementId);
    if (!channel) return;
    await deleteStagePlotChannel(eventId, channel.id);
    setPlot((prev) => ({ ...prev, channels: prev.channels.filter((c) => c.id !== channel.id) }));
  }

  // Backs the canvas double-click popup (CanvasStage.jsx) — "Name" and
  // "Description" map onto the same source/monitorNotes fields the
  // Production List already edits, so both are just two views onto the same channel
  // row. Creating a channel this way (an icon with no linked channel yet)
  // auto-assigns its channelNumber server-side, same as the list's own
  // "+ Add Channel for Selected Icon" button — using the popup is what
  // makes an icon show up in the Production List, not a separate step.
  async function handleUpdateElementContent(elementId, { name, description }) {
    const channel = plot.channels.find((c) => c.elementId === elementId);
    if (channel) {
      const updated = await updateStagePlotChannel(eventId, channel.id, { source: name, monitorNotes: description });
      setPlot((prev) => ({ ...prev, channels: prev.channels.map((c) => (c.id === updated.id ? updated : c)) }));
    } else {
      const created = await addStagePlotChannel(eventId, { source: name, monitorNotes: description, elementId });
      setPlot((prev) => ({ ...prev, channels: [...prev.channels, created] }));
    }
  }

  async function handleAddPage() {
    if (!await flushActivePage()) return;
    const page = await addStagePlotPage(eventId);
    setPlot((prev) => ({ ...prev, pages: [...prev.pages, page] }));
    setActivePageId(page.id);
  }

  // Two people edited the same page: this version goes on a page of its own, and the other one stays where it is.
  async function handleKeepAsNewPage(oldPageId, { scene, thumbnailBase64 }) {
    const page = await addStagePlotPage(eventId);
    await saveStagePlotPage(eventId, page.id, { scene, thumbnailBase64, expectedUpdatedAt: page.updatedAt });
    const fresh = await getOrCreateStagePlot(eventId);
    try { sessionStorage.removeItem(`gigworks:stage-plot-recovery:${oldPageId}`); } catch { /* storage is best-effort */ }
    setPlot(fresh);
    setActivePageId(page.id);
    showToast('Your version is saved on its own page. The other version is unchanged.');
  }

  async function handleDeletePage(pageId) {
    if (!plot || plot.pages.length <= 1) return;
    // The server's orphaned-channel cleanup (stagePlots.js) reads this
    // page's *saved* scene — flush any pending debounced autosave first, or
    // an icon placed just before hitting "Delete Page" could still be
    // unsaved server-side and get missed, leaving its channel orphaned.
    if (pageId === activePageId) {
      if (!await flushActivePage()) return;
    }
    // The server also deletes any production-list channels linked to icons
    // that only existed on this page (see stagePlots.js's DELETE
    // /pages/:pageId) — deletedChannelIds lets local state drop them too,
    // instead of the Production List showing rows for a page that no longer exists.
    const { deletedChannelIds } = await deleteStagePlotPage(eventId, pageId);
    const removed = new Set(deletedChannelIds || []);
    setPlot((prev) => ({
      ...prev,
      pages: prev.pages.filter((p) => p.id !== pageId),
      channels: prev.channels.filter((c) => !removed.has(c.id)),
    }));
    setActivePageId((prev) => (prev === pageId ? plot.pages.find((p) => p.id !== pageId)?.id || null : prev));
  }

  async function handleExportPdf(mode = 'combined') {
    setExporting(true);
    try {
      const latestPlot = await flushActivePage();
      if (!latestPlot) return;
      const shareState = await getStagePlotShare(eventId).catch(() => null);
      const revisionLabel = shareState?.share?.publishedRevisionNumber ? `Revision ${shareState.share.publishedRevisionNumber}${shareState.hasUnpublishedChanges ? ' — Draft changes not published' : ''}` : 'Draft — not published';
      const options = { eventId, eventName: event?.name, event, stagePlot: { ...latestPlot, revisionLabel }, businessInfo, mode };
      if (mode === 'techpack') await generateTechPackPdf(options);
      else await generateStagePlotPdf(options);
    } catch (err) {
      showToast(err.message || 'Could not export the stage plot', 'error');
    } finally {
      setExporting(false);
    }
  }

  function openSaveToLibrary() {
    setSaveLibraryName(`${event?.name || 'Untitled'} Stage Plot`);
    setSaveLibraryModalOpen(true);
  }

  async function handleSaveToLibrary(e) {
    e.preventDefault();
    const name = saveLibraryName.trim();
    if (!name) return;
    setSavingToLibrary(true);
    try {
      if (!await flushActivePage()) return;
      await saveStagePlotToLibrary(eventId, name);
      showToast(`Saved "${name}" to your stage plot library`);
      setSaveLibraryModalOpen(false);
    } catch (err) {
      showToast(err.message || 'Failed to save to library', 'error');
    } finally {
      setSavingToLibrary(false);
    }
  }

  // Server does the actual clone-and-remap (stagePlots.js's apply-library
  // route) — this just swaps local state to the merged result and jumps to
  // the first newly-added page tab so the addition is immediately visible.
  async function handleAddFromLibrary(item) {
    setApplyingLibraryId(item.id);
    try {
      if (!await flushActivePage()) return;
      const existingPageIds = new Set(plot.pages.map((p) => p.id));
      const merged = await applyStagePlotLibraryItem(eventId, item.id, { mode: libraryImportMode, include: libraryImportInclude });
      setPlot(merged);
      const firstNewPage = merged.pages.slice().sort((a, b) => a.order - b.order).find((p) => !existingPageIds.has(p.id));
      if (firstNewPage) setActivePageId(firstNewPage.id);
      showToast(libraryImportMode === 'replace' ? `Replaced selected sections with "${item.name}"` : `Added "${item.name}"`);
      setLibraryPickerOpen(false);
    } catch (err) {
      showToast(err.message || 'Failed to add from library', 'error');
    } finally {
      setApplyingLibraryId(null);
    }
  }


  async function handleOpenEmail() {
    const latestPlot = await flushActivePage();
    if (!latestPlot) return;
    const shareState = await getStagePlotShare(eventId).catch(() => null);
    const revisionLabel = shareState?.share?.publishedRevisionNumber ? `Revision ${shareState.share.publishedRevisionNumber}${shareState.hasUnpublishedChanges ? ' — Draft changes not published' : ''}` : 'Draft — not published';
    setEmailStagePlot({ ...latestPlot, revisionLabel });
    setEmailModalOpen(true);
  }

  async function handleOpenShare() {
    if (!await flushActivePage()) return;
    setShareModalOpen(true);
  }

  function handleRevisionRestored(restoredPlot) {
    setPlot(restoredPlot);
    setActivePageId(restoredPlot.pages[0]?.id || null);
    setSelectedElementId(null);
  }

  async function handleSelectPage(pageId) {
    if (pageId === activePageId) return;
    if (!await flushActivePage()) return;
    setActivePageId(pageId);
  }

  async function handleDone() {
    if (!await flushActivePage()) return;
    onClose?.();
  }

  // Proposes rows for the production/backline lists from a natural-language
  // request — see server/src/lib/stagePlotItemParser.js. Nothing is added
  // to the plot until handleAiConfirm runs.
  async function handleAiPropose(prompt) {
    setAiProposing(true);
    try {
      setAiProposal(await proposeStagePlotAiItems(eventId, prompt));
      return true;
    } catch (err) {
      showToast(err.message || "Couldn't understand that request", 'error');
      return false;
    } finally {
      setAiProposing(false);
    }
  }

  // Accepting a suggestion just re-submits its own synthesized prompt
  // through the exact same propose flow above — it still shows the normal
  // proposal card for confirmation, no shortcut around review.
  function handleAcceptSuggestion(suggestion) {
    handleAiPropose(suggestion.prompt);
  }

  function handleDismissSuggestion(type) {
    setDismissedSuggestionTypes((prev) => new Set(prev).add(type));
  }

  // Rows from a starter layout, created one at a time (the server numbers them as highest + 1).
  async function handleCreateChannels(rows) {
    const created = [];
    try {
      for (const row of rows) {
        // eslint-disable-next-line no-await-in-loop
        created.push(await addStagePlotChannel(eventId, row));
      }
    } finally {
      if (created.length) setPlot((prev) => ({ ...prev, channels: [...prev.channels, ...created] }));
    }
    return created.length;
  }

  async function handleAdvancingChange(item, { confirmed, note, dueDate }) {
    try {
      const advancing = await setStagePlotAdvancing(eventId, item, { confirmed, note, dueDate });
      setPlot((prev) => ({ ...prev, advancing }));
    } catch (err) {
      showToast(err.message || 'Could not update the advancing checklist', 'error');
    }
  }

  async function handleAiReview(answers) {
    try {
      return await reviewStagePlotProduction(eventId, answers);
    } catch (err) {
      showToast(err.message || 'The AI review is unavailable right now', 'error');
      return null;
    }
  }

  async function handleAiReviewApply(suggestions) {
    try {
      const { applied, channels } = await applyStagePlotAiReview(eventId, suggestions);
      setPlot((prev) => ({ ...prev, channels }));
      showToast(`Updated the production list (${applied} change${applied === 1 ? '' : 's'})`);
      return true;
    } catch (err) {
      showToast(err.message || 'Could not apply those changes', 'error');
      return false;
    }
  }

  async function handleAiConfirm(items) {
    setAiConfirming(true);
    try {
      const { channels, backlineItems } = await confirmStagePlotAiItems(eventId, items);
      setPlot((prev) => ({
        ...prev,
        channels: [...prev.channels, ...(channels || [])],
        backlineItems: [...prev.backlineItems, ...(backlineItems || [])],
      }));
      showToast(`Added ${(channels?.length || 0) + (backlineItems?.length || 0)} item${(channels?.length || 0) + (backlineItems?.length || 0) === 1 ? '' : 's'}`);
      setAiProposal(null);
    } catch (err) {
      showToast(err.message || 'Failed to add items', 'error');
    } finally {
      setAiConfirming(false);
    }
  }

  if (loadError) {
    return (
      <div data-testid="stageplot-load-error" className="p-6 text-sm text-red-600">
        <p>{loadError}</p>
        <button type="button" onClick={() => { setLoadError(''); setLoadAttempt((n) => n + 1); }} className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Try again</button>
      </div>
    );
  }
  if (!plot) return <div className="p-6 text-sm text-slate-500">Loading…</div>;

  const sortedPages = plot.pages.slice().sort((a, b) => a.order - b.order);
  const activePage = sortedPages.find((p) => p.id === activePageId);
  const elementNumbers = Object.fromEntries(
    plot.channels.filter((c) => c.elementId).map((c) => [c.elementId, c.channelNumber])
  );
  const elementContent = Object.fromEntries(
    plot.channels.filter((c) => c.elementId).map((c) => [c.elementId, { name: c.source, description: c.monitorNotes }])
  );
  const selectedElement = selectedElementId ? activePage?.scene?.elements?.find((e) => e.id === selectedElementId) : null;
  // Bound closures over eventId — StagePlotChannelList/BacklineList take
  // this generic `api` shape so they're not hardwired to event-scoped
  // persistence (StagePlotLibraryEditorPage.jsx passes library-scoped
  // closures to the exact same components instead).
  const channelApi = {
    addChannel: (patch) => addStagePlotChannel(eventId, patch),
    updateChannel: (channelId, patch) => updateStagePlotChannel(eventId, channelId, patch),
    deleteChannel: (channelId) => deleteStagePlotChannel(eventId, channelId),
    reorderChannels: (orderedIds) => reorderStagePlotChannels(eventId, orderedIds),
  };
  const backlineApi = {
    addItem: (patch) => addStagePlotBacklineItem(eventId, patch),
    updateItem: (itemId, patch) => updateStagePlotBacklineItem(eventId, itemId, patch),
    deleteItem: (itemId) => deleteStagePlotBacklineItem(eventId, itemId),
  };
  const rosterContractors = (event?.contractorBookings || [])
    .map((b) => contractors.find((c) => c.id === b.contractorId))
    .filter((c) => isValidEmailAddress(c?.email));
  const fromName = businessInfo?.name || `${currentUser.firstName} ${currentUser.lastName}`;
  // Every thread for this event, not just current roster members — removing
  // someone from the roster shouldn't erase their email history here, since
  // getThreadSummaries (server/src/routes/stagePlots.js) already returns
  // threads keyed by contractorId regardless of roster status.
  const contractorsWithThreads = Object.keys(threadSummaries)
    .filter((id) => threadSummaries[id]?.hasThread)
    .map((id) => contractors.find((c) => c.id === id))
    .filter(Boolean);
  const activeThreadContractor = activeThreadContractorId ? contractors.find((c) => c.id === activeThreadContractorId) : null;

  const advancingDone = ['plot', 'inputs', 'backline', 'schedule'].filter((key) => plot.advancing?.[key]).length;
  const unreadReplies = Object.values(threadSummaries).reduce((total, summary) => total + (summary?.unreadCount || 0), 0);
  // The tab bar is the page's table of contents: what is here, and how much of it is filled in.
  const sectionTabs = [
    { id: 'plot', label: 'Stage Plot', badge: sortedPages.length > 1 ? sortedPages.length : null },
    { id: 'production', label: 'Production List', badge: plot.channels.length || null },
    { id: 'backline', label: 'Backline', badge: plot.backlineItems.length || null },
    { id: 'advancing', label: 'Advancing & Notes', badge: `${advancingDone}/4` },
    { id: 'sent', label: 'Sent Emails', badge: unreadReplies || (contractorsWithThreads.length || null), alert: unreadReplies > 0 },
  ];

  return (
    <div className={isModal ? 'w-full' : 'p-6 w-full'}>
      {confirmDialog}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        {isModal ? (
          <div />
        ) : (
          <div>
            <Link to={`/events/${eventId}`} className="text-xs font-semibold text-slate-400 hover:text-slate-600">&larr; Back to event</Link>
            <div className="mt-1 text-xs font-bold uppercase tracking-wide text-indigo-600">Gig stage plot</div>
            <h1 className="text-lg font-bold text-slate-800">Stage Plot{event?.name ? ` — ${event.name}` : ''}</h1>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleOpenShare} className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold">Share</button>
          <HeaderMenu label="Library" testId="stageplot-library-menu">
            <HeaderMenuItem onClick={() => setLibraryPickerOpen(true)} testId="stageplot-add-from-library-button">Add from library</HeaderMenuItem>
            <HeaderMenuItem onClick={openSaveToLibrary} testId="stageplot-save-to-library-button">Save to library</HeaderMenuItem>
          </HeaderMenu>
          <HeaderMenu label={exporting ? 'Exporting…' : 'Download'} testId="stageplot-download-menu" disabled={exporting}>
            <HeaderMenuItem onClick={() => handleExportPdf('techpack')} testId="stageplot-export-techpack-button">Tech pack (to-scale plot, lists, truss)</HeaderMenuItem>
            <HeaderMenuItem onClick={() => handleExportPdf('combined')} testId="stageplot-export-pdf-button">Rider as one PDF</HeaderMenuItem>
            <HeaderMenuItem onClick={() => handleExportPdf('separate')} testId="stageplot-export-separate-pdfs-button">Rider as separate PDFs</HeaderMenuItem>
            <HeaderMenuItem onClick={() => handleExportImage('png')} testId="stageplot-export-png-button">This page as PNG</HeaderMenuItem>
            <HeaderMenuItem onClick={() => handleExportImage('svg')} testId="stageplot-export-svg-button">This page as SVG</HeaderMenuItem>
          </HeaderMenu>
          <button
            type="button"
            onClick={handleOpenEmail}
            data-testid="stageplot-email-button"
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
          >
            Send Rider
          </button>
          {isModal && (
            <button
              type="button"
              onClick={handleDone}
              data-testid="stageplot-modal-done-button"
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
            >
              Done
            </button>
          )}
        </div>
      </div>

      <StagePlot3DModal open={!!view3d} onClose={() => setView3d(null)} scene={view3d?.scene} pageName={view3d?.name} />
      <StagePlotChangeoverModal open={changeoverOpen} onClose={() => setChangeoverOpen(false)} pages={sortedPages} />
      <StagePlotShareModal open={shareModalOpen} onClose={() => setShareModalOpen(false)} eventId={eventId} onRestored={handleRevisionRestored} />

      <div role="tablist" aria-label="Stage plot sections" className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" data-testid="stageplot-sections">
        {sectionTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`stageplot-tab-${item.id}`}
            aria-selected={section === item.id}
            aria-controls={`stageplot-panel-${item.id}`}
            onClick={() => setSection(item.id)}
            data-testid={`stageplot-tab-${item.id}`}
            className={`flex shrink-0 items-center gap-2 border-b-2 -mb-px px-4 py-2.5 text-sm font-semibold ${section === item.id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {item.label}
            {item.badge != null && item.badge !== '' && (
              <span data-testid={`stageplot-tab-${item.id}-badge`} className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${item.alert ? 'bg-red-500 text-white' : 'bg-slate-100 text-slate-600'}`}>{item.badge}</span>
            )}
          </button>
        ))}
      </div>

      {/* Every section stays mounted (just hidden) so the canvas keeps its undo history and zoom when you switch tabs. */}
      <section role="tabpanel" id="stageplot-panel-plot" aria-labelledby="stageplot-tab-plot" hidden={section !== 'plot'} className="w-full min-w-0">
        <div className="flex items-center gap-1 mb-3 border-b border-slate-200 overflow-x-auto">
        {sortedPages.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => handleSelectPage(p.id)}
            data-testid="stageplot-page-tab"
            className={`px-3 py-2 text-sm font-semibold border-b-2 -mb-px ${
              p.id === activePageId ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {p.name}
          </button>
        ))}
        <button type="button" onClick={handleAddPage} data-testid="stageplot-add-page-button" className="px-3 py-2 text-sm text-indigo-600 font-semibold">
          + Page
        </button>
        <div className="ml-auto flex items-center gap-1.5 pb-1">
          <button type="button" onClick={handleOpen3d} data-testid="stageplot-3d-button" title="See the stage in 3D" className="px-3 py-1 rounded-lg border border-indigo-300 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">3D view</button>
          {sortedPages.length > 1 && (
            <button type="button" onClick={() => setChangeoverOpen(true)} data-testid="stageplot-changeover-button" title="What changes between two pages: strike, set and move" className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600">Changeover</button>
          )}
          {sortedPages.length > 1 && activePage && (
            <button
              type="button"
              onClick={() => askConfirm({ title: `Delete "${activePage.name}"?`, description: 'This page and everything placed on it will be deleted, along with any production-list items that only exist on this page. This can\'t be undone.', confirmLabel: 'Delete page', onConfirm: () => handleDeletePage(activePage.id) })}
              data-testid="stageplot-delete-page-button"
              className="px-2 py-1 text-xs font-semibold text-red-500"
            >
              Delete Page
            </button>
          )}
        </div>
      </div>
        {activePage && (
          <StagePlotPageEditor
            ref={pageEditorRef}
            key={activePage.id}
            venue={venueName ? { name: venueName, stage: savedVenue?.stage || null, canSave: true, onSave: handleSaveVenueStage } : null}
            onSavePage={(pageId, patch) => saveStagePlotPage(eventId, pageId, patch)}
            onKeepAsNewPage={handleKeepAsNewPage}
            onCreateChannels={handleCreateChannels}
            page={activePage}
            onSaved={(patch) => handlePageSaved(activePage.id, patch)}
            selectedElementId={selectedElementId}
            onSelectElement={setSelectedElementId}
            onElementDeleted={handleElementDeleted}
            elementNumbers={elementNumbers}
            elementContent={elementContent}
            onUpdateElementContent={handleUpdateElementContent}
          />
        )}
      </section>

      <section role="tabpanel" id="stageplot-panel-production" aria-labelledby="stageplot-tab-production" hidden={section !== 'production'} className="w-full">
        <div className="space-y-3">
          <StagePlotReadiness plot={plot} onSelectElement={(id) => { setSelectedElementId(id); }} />
          {plot.channels.length === 0 && plot.backlineItems.length === 0 &&
              (plot.suggestions || []).filter((s) => !dismissedSuggestionTypes.has(s.type)).map((suggestion) => (
                <StagePlotSuggestionBanner
                  key={suggestion.type}
                  suggestion={suggestion}
                  onAccept={() => handleAcceptSuggestion(suggestion)}
                  onDismiss={() => handleDismissSuggestion(suggestion.type)}
                  loading={aiProposing}
                />
              ))}
            <StagePlotAiPromptBar onSubmit={handleAiPropose} loading={aiProposing} />
            <StagePlotAiReview onReview={handleAiReview} onApply={handleAiReviewApply} />
            {aiProposal && (
              <StagePlotProposalCard
                pendingAction={aiProposal}
                onConfirm={handleAiConfirm}
                onDismiss={() => setAiProposal(null)}
                confirming={aiConfirming}
              />
            )}
          <div id="stageplot-production-list" className="scroll-mt-4">
            <StagePlotChannelList
              api={channelApi}
              channels={plot.channels}
              onChannelsChange={(channels) => setPlot((prev) => ({ ...prev, channels }))}
              selectedElementId={selectedElementId}
              selectedElement={selectedElement}
              onSelectElement={setSelectedElementId}
            />
          </div>
          <StagePlotMonitorMixes channels={plot.channels} />
        </div>
      </section>

      <section role="tabpanel" id="stageplot-panel-backline" aria-labelledby="stageplot-tab-backline" hidden={section !== 'backline'} className="w-full">
        <StagePlotBacklineList
          api={backlineApi}
          items={plot.backlineItems}
          onItemsChange={(backlineItems) => setPlot((prev) => ({ ...prev, backlineItems }))}
        />
      </section>

      <section role="tabpanel" id="stageplot-panel-advancing" aria-labelledby="stageplot-tab-advancing" hidden={section !== 'advancing'} className="w-full">
        <div className="space-y-3">
          <StagePlotAdvancing advancing={plot.advancing || {}} onChange={handleAdvancingChange} />
          <StagePlotRiderNotes notes={plot.riderNotes || {}} onSave={async (notes) => { try { const riderNotes = await saveStagePlotRiderNotes(eventId, notes); setPlot((prev) => ({ ...prev, riderNotes })); } catch (err) { showToast(err.message || 'Could not save the rider notes', 'error'); } }} />
        </div>
      </section>

      <section role="tabpanel" id="stageplot-panel-sent" aria-labelledby="stageplot-tab-sent" hidden={section !== 'sent'} className="w-full">
          <div className="w-full">
          <div className="text-xs font-semibold text-slate-500 mb-2">Sent Emails</div>
          {contractorsWithThreads.length === 0 ? (
            <p className="text-sm text-slate-400">No emails sent from here yet.</p>
          ) : (
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {contractorsWithThreads.map((c) => {
                const summary = threadSummaries[c.id];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveThreadContractorId(c.id)}
                    data-testid="stageplot-email-ledger-row"
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span className="text-sm font-medium text-slate-700">{c.firstName} {c.lastName}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-400">{formatTimeAgo(summary.lastMessageAt)}</span>
                      {summary.unreadCount > 0 && (
                        <span
                          data-testid="stageplot-email-ledger-unread-badge"
                          className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold"
                        >
                          {summary.unreadCount}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <StagePlotEmailModal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        eventId={eventId}
        eventName={event?.name}
        eventDate={event?.eventDate}
        event={event}
        stagePlot={emailStagePlot || plot}
        rosterContractors={rosterContractors}
        businessInfo={businessInfo}
        fromName={fromName}
        onSent={refreshThreadSummaries}
      />
      <EmailThreadModal
        open={!!activeThreadContractorId}
        onClose={() => setActiveThreadContractorId(null)}
        eventId={eventId}
        contractorId={activeThreadContractorId}
        contractorEmail={activeThreadContractor?.email}
        contractorLabel={activeThreadContractor ? `${activeThreadContractor.firstName} ${activeThreadContractor.lastName}` : ''}
        fromName={fromName}
        onChanged={refreshThreadSummaries}
      />

      <Modal open={saveLibraryModalOpen} onClose={() => setSaveLibraryModalOpen(false)} title="Save to Stage Plot Library" widthClass="max-w-sm">
        <form onSubmit={handleSaveToLibrary}>
          <p className="text-sm text-slate-500 mb-3">Saves a copy of this event's current stage plot — pages, channel list, and backline — to your library for reuse on other events.</p>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Name</label>
          <input
            autoFocus
            value={saveLibraryName}
            onChange={(e) => setSaveLibraryName(e.target.value)}
            data-testid="stageplot-save-to-library-name-input"
            className={inputClass}
          />
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" onClick={() => setSaveLibraryModalOpen(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
            <button
              type="submit"
              disabled={savingToLibrary}
              data-testid="stageplot-save-to-library-confirm-button"
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingToLibrary ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={libraryPickerOpen} onClose={() => setLibraryPickerOpen(false)} title="Add from Stage Plot Library" widthClass="max-w-xl">
        <p className="text-sm text-slate-500 mb-3">
          Choose whether to add the template alongside the current gig or replace selected sections. Either way, this creates an independent copy: later edits here will not alter the library original, and later template edits will not change this gig.
        </p>
        <fieldset className="mb-3 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-xs font-bold uppercase tracking-wide text-slate-500">How to apply it</legend>
          <label className="mr-5 inline-flex items-center gap-2 text-sm text-slate-700">
            <input type="radio" name="stage-plot-import-mode" checked={libraryImportMode === 'append'} onChange={() => setLibraryImportMode('append')} />
            Add alongside current work
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input type="radio" name="stage-plot-import-mode" checked={libraryImportMode === 'replace'} onChange={() => setLibraryImportMode('replace')} />
            Replace selected sections
          </label>
          {libraryImportMode === 'replace' && <p className="mt-2 text-xs font-semibold text-red-600">The selected sections already on this gig will be permanently replaced.</p>}
          <div className="mt-3 flex flex-wrap gap-4 border-t border-slate-100 pt-3">
            {[['pages', 'Canvas pages'], ['channels', 'Production list'], ['backlineItems', 'Backline list']].map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={libraryImportInclude[key]} onChange={(e) => setLibraryImportInclude((current) => ({ ...current, [key]: e.target.checked }))} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <SearchInput value={librarySearch} onChange={setLibrarySearch} placeholder="Search saved stage plots…" className="w-full mb-3" testId="stageplot-library-picker-search-input" />
        <div className="max-h-80 overflow-y-auto space-y-1.5">
          {stagePlotLibrary.length === 0 && <div className="text-sm text-slate-400 text-center py-6">No saved stage plots yet — use "Save to Library" on any event's Stage Plot to start one.</div>}
          {stagePlotLibrary.length > 0 && stagePlotLibrary.filter((item) => matchesSearch(librarySearch, [item.name])).length === 0 && (
            <div className="text-sm text-slate-400 text-center py-6">No saved stage plots match your search.</div>
          )}
          {stagePlotLibrary.filter((item) => matchesSearch(librarySearch, [item.name])).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleAddFromLibrary(item)}
              disabled={applyingLibraryId === item.id || !Object.values(libraryImportInclude).some(Boolean)}
              data-testid="stageplot-library-picker-item"
              className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 flex items-center justify-between disabled:opacity-50"
            >
              <span className="font-medium text-slate-700">{item.name}</span>
              <span className="text-xs text-slate-400 shrink-0 ml-2">
                {applyingLibraryId === item.id ? 'Applying…' : `${item.pageCount} page${item.pageCount === 1 ? '' : 's'} · ${item.channelCount} channel${item.channelCount === 1 ? '' : 's'} · ${item.backlineCount || 0} backline`}
              </span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
