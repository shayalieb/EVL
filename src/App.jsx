import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { AgencyGroupProvider } from './context/AgencyGroupContext';
import { PortalAuthProvider, usePortalAuth } from './context/PortalAuthContext';
import NetworkBanner from './components/ui/NetworkBanner';
import { ToastProvider } from './components/ui/Toast';
import { SavingIndicatorProvider } from './components/ui/SavingIndicator';
import SeoMetadata from './components/SeoMetadata';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const PortalLoginPage = lazy(() => import('./pages/portal/PortalLoginPage'));
const PortalVerifyPage = lazy(() => import('./pages/portal/PortalVerifyPage'));
const PortalHomePage = lazy(() => import('./pages/portal/PortalHomePage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const ContractSignPage = lazy(() => import('./pages/ContractSignPage'));
const ProposalRespondPage = lazy(() => import('./pages/ProposalRespondPage'));
const InvoicePayPage = lazy(() => import('./pages/InvoicePayPage'));
const InquiryFormPage = lazy(() => import('./pages/InquiryFormPage'));
const PrepRequestPage = lazy(() => import('./pages/PrepRequestPage'));
const ContractorCalendarPage = lazy(() => import('./pages/ContractorCalendarPage'));
const AppLayout = lazy(() => import('./layouts/AppLayout'));
const HomePage = lazy(() => import('./pages/HomePage'));
const NoAccountAccessPage = lazy(() => import('./pages/NoAccountAccessPage'));
const PendingApprovalPage = lazy(() => import('./pages/PendingApprovalPage'));
const SignAgreementsPage = lazy(() => import('./pages/SignAgreementsPage'));
const ContractorsPage = lazy(() => import('./pages/ContractorsPage'));
const ClientsPage = lazy(() => import('./pages/ClientsPage'));
const ClientDetailPage = lazy(() => import('./pages/ClientDetailPage'));
const ClientCompanyPage = lazy(() => import('./pages/ClientCompanyPage'));
const VenuesPage = lazy(() => import('./pages/VenuesPage'));
const OfferingsPage = lazy(() => import('./pages/OfferingsPage'));
const BookingsPage = lazy(() => import('./pages/BookingsPage'));
const BookingFormPage = lazy(() => import('./pages/BookingFormPage'));
const BookingViewPage = lazy(() => import('./pages/BookingViewPage'));
const EventsPage = lazy(() => import('./pages/EventsPage'));
const EventFormPage = lazy(() => import('./pages/EventFormPage'));
const EmailTemplatesPage = lazy(() => import('./pages/EmailTemplatesPage'));
const InboxPage = lazy(() => import('./pages/InboxPage'));
const RemindersPage = lazy(() => import('./pages/RemindersPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const HelpPage = lazy(() => import('./pages/HelpPage'));
const AdminLayout = lazy(() => import('./layouts/AdminLayout'));
const AdminAccountsPage = lazy(() => import('./pages/admin/AdminAccountsPage'));
const AdminAccountProfilePage = lazy(() => import('./pages/admin/AdminAccountProfilePage'));
const AdminSupportPage = lazy(() => import('./pages/admin/AdminSupportPage'));
const AdminAdminsPage = lazy(() => import('./pages/admin/AdminAdminsPage'));
const AdminWaitlistPage = lazy(() => import('./pages/admin/AdminWaitlistPage'));
const AdminAssistantUsagePage = lazy(() => import('./pages/admin/AdminAssistantUsagePage'));
const AdminWebsitePage = lazy(() => import('./pages/admin/AdminWebsitePage'));
const DesignPartnerAgreementPrintPage = lazy(() => import('./pages/admin/DesignPartnerAgreementPrintPage'));
const CanvasEngineDemoPage = lazy(() => import('./pages/dev/CanvasEngineDemoPage'));
const StagePlotEditorPage = lazy(() => import('./pages/StagePlotEditorPage'));
const SetListsEditorPage = lazy(() => import('./pages/SetListsEditorPage'));
const EventViewPage = lazy(() => import('./pages/EventViewPage'));
const SettlementsPage = lazy(() => import('./pages/SettlementsPage'));
const SettlementPage = lazy(() => import('./pages/SettlementPage'));
const SetListLibraryPage = lazy(() => import('./pages/SetListLibraryPage'));
const StagePlotLibraryPage = lazy(() => import('./pages/StagePlotLibraryPage'));
const StagePlotLibraryEditorPage = lazy(() => import('./pages/StagePlotLibraryEditorPage'));
const RunOfShowEditorPage = lazy(() => import('./pages/RunOfShowEditorPage'));
const RunOfShowLibraryPage = lazy(() => import('./pages/RunOfShowLibraryPage'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const CustomerStoriesPage = lazy(() => import('./pages/CustomerStoriesPage'));
const TermsOfServicePage = lazy(() => import('./pages/TermsOfServicePage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const CookiePolicyPage = lazy(() => import('./pages/CookiePolicyPage'));
const AgencyGroupsPage = lazy(() => import('./pages/AgencyGroupsPage'));
const FinancialsPage = lazy(() => import('./pages/FinancialsPage'));
const ReviewSubmissionPage = lazy(() => import('./pages/ReviewSubmissionPage'));
const PublicStagePlotPage = lazy(() => import('./pages/PublicStagePlotPage'));
const PublicRunOfShowPage = lazy(() => import('./pages/PublicRunOfShowPage'));
const ImportDataPage = lazy(() => import('./pages/ImportDataPage'));
const ConnectAuthorizePage = lazy(() => import('./pages/ConnectAuthorizePage'));
const SeoLandingPage = lazy(() => import('./pages/SeoLandingPage'));

// The marketing site lives at the exact root path, which otherwise sits
// inside this same route tree (see AppRoutes' `path="/"` below) — checking
// location here, rather than adding a sibling route, means every other
// path under `/` (`/contractors`, `/settings`, etc.) keeps its existing
// "redirect to /auth when logged out" behavior unchanged.
function ProtectedArea() {
  const { currentUser, authLoading } = useAuth();
  const location = useLocation();
  if (authLoading) return null;
  if (!currentUser) {
    if (location.pathname === '/') return <LandingPage />;
    return <Navigate to="/auth" replace />;
  }
  if (!currentUser.accountId) return <NoAccountAccessPage />;
  // Design partner program (server/src/lib/designPartnerAgreements.js) —
  // same reasoning as the approved/billing gate below, checked first since
  // an admin-created design-partner account is always already approved.
  if (currentUser.agreementsRequired && !currentUser.agreementsSigned) return <SignAgreementsPage />;
  // Gated here, before DataProvider ever mounts — a pending (or billing-
  // locked) account can log in fine (auth.js's /login and /me don't run
  // through attachMembership), so without this every DataContext fetch
  // would 403 individually once the app tried to load, instead of showing
  // one clear screen. Same page handles both cases (see
  // PendingApprovalPage.jsx) — never approved vs. approved-but-lapsed.
  if (!currentUser.accountApproved || currentUser.subscriptionBlocked) return <PendingApprovalPage />;
  return (
    <DataProvider>
      <AgencyGroupProvider>
        <AppLayout />
      </AgencyGroupProvider>
    </DataProvider>
  );
}

// After signing in, return to where the person was headed, but only to the connect screen: a
// `next` taken from the address must never send anyone somewhere else.
function safeNextPath(value) {
  return typeof value === 'string' && /^\/connect\/authorize\?request=[A-Za-z0-9-]+$/.test(value) ? value : null;
}

function AuthGate({ children }) {
  const { currentUser, authLoading } = useAuth();
  const location = useLocation();
  if (authLoading) return null;
  if (currentUser) return <Navigate to={safeNextPath(new URLSearchParams(location.search).get('next')) || '/home'} replace />;
  return children;
}

// Gates a single route to accounts with access to a given vertical (its own
// `vertical` default, or any vertical once allVerticalsEnabled — see
// server/src/lib/verticals.js's activeVerticals, mirrored here via
// currentUser.activeVerticals). This is UX only — the real authorization
// boundary is server-side (requireVertical in each vertical-specific
// route), so a hidden/redirected page here is not itself a security
// guarantee, just avoids a confusing 403 render.
// The editor saves as you type, so someone who may only view gets a separate read-only page.
function BookingRoute() {
  const { can } = useAuth();
  return can('manageBookings') ? <BookingFormPage /> : <BookingViewPage />;
}

function EventRoute() {
  const { can } = useAuth();
  return can('manageEvents') ? <EventFormPage /> : <EventViewPage />;
}

function VerticalGate({ vertical, children }) {
  const { currentUser, authLoading } = useAuth();
  if (authLoading) return null;
  if (!currentUser) return <Navigate to="/auth" replace />;
  if (!currentUser.activeVerticals?.includes(vertical)) return <Navigate to="/home" replace />;
  return children;
}

function PermissionGate({ permission, children }) {
  const { currentUser, authLoading, can } = useAuth();
  if (authLoading) return null;
  if (!currentUser || !can(permission)) return <Navigate to="/home" replace />;
  return children;
}

// Gates a single route to platform admins without needing a whole nested
// area like PlatformAdminArea below — for one-off internal/dev pages that
// live inside the regular app chrome rather than the admin layout.
//
// Must gate on authLoading like PlatformAdminArea does: originally this was
// only ever reached as a route nested inside ProtectedArea, which already
// resolved authLoading before rendering any children — but a route that
// uses this directly at the top level (e.g. the design-partner-agreement
// print page) hits this as the very first check, while currentUser is
// still null during the initial /auth/me fetch, and would otherwise bounce
// a real platform admin to /home before their own identity ever loads.
function DevOnlyRoute({ children }) {
  const { currentUser, authLoading } = useAuth();
  if (authLoading) return null;
  if (!currentUser?.isPlatformAdmin) return <Navigate to="/home" replace />;
  return children;
}

// The client-facing self-service portal — deliberately its own auth/session
// (PortalAuthProvider, backed by server/src/routes/portal.js's magic-link
// login and separate portal.sid cookie), never AuthProvider/DataProvider
// (those assume a business User principal throughout). Mounted as its own
// subtree so `/portal/me` is only ever fetched for portal routes, not on
// every page load elsewhere in the app.
function PortalArea() {
  return (
    <PortalAuthProvider>
      <Outlet />
    </PortalAuthProvider>
  );
}

function PortalLoginGate() {
  const { client, portalLoading } = usePortalAuth();
  if (portalLoading) return null;
  if (client) return <Navigate to="/portal" replace />;
  return <PortalLoginPage />;
}

function PortalProtectedRoute() {
  const { client, portalLoading } = usePortalAuth();
  if (portalLoading) return null;
  if (!client) return <Navigate to="/portal/login" replace />;
  return <PortalHomePage />;
}

function PlatformAdminArea() {
  const { currentUser, authLoading } = useAuth();
  if (authLoading) return null;
  if (!currentUser) return <Navigate to="/auth" replace />;
  if (!currentUser.isPlatformAdmin) return <Navigate to="/home" replace />;
  return <AdminLayout />;
}

function AppRoutes() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" aria-busy="true" />}>
      <Routes>
      <Route path="/auth" element={<AuthGate><AuthPage /></AuthGate>} />
      <Route path="/customer-stories" element={<CustomerStoriesPage />} />
      <Route path="/terms" element={<TermsOfServicePage />} />
      <Route path="/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/cookies" element={<CookiePolicyPage />} />
      <Route path="/connect/authorize" element={<ConnectAuthorizePage />} />
      <Route path="/band-management-software" element={<SeoLandingPage />} />
      <Route path="/entertainment-agency-software" element={<SeoLandingPage />} />
      <Route path="/dj-booking-software" element={<SeoLandingPage />} />
      <Route path="/musician-scheduling-software" element={<SeoLandingPage />} />
      <Route path="/contractor-management-software" element={<SeoLandingPage />} />
      <Route path="/stage-plot-software" element={<SeoLandingPage />} />
      <Route path="/proposal-contract-invoice-software" element={<SeoLandingPage />} />
      <Route path="/review/:token" element={<ReviewSubmissionPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/sign/:token" element={<ContractSignPage />} />
      <Route path="/proposal/:token" element={<ProposalRespondPage />} />
      <Route path="/invoice/:token" element={<InvoicePayPage />} />
      <Route path="/inquiry/:token" element={<InquiryFormPage />} />
      <Route path="/prep-request/:token" element={<PrepRequestPage />} />
      <Route path="/gigs/:token" element={<ContractorCalendarPage />} />
      <Route path="/stage-plot/:token" element={<PublicStagePlotPage />} />
      <Route path="/run-of-show/:token" element={<PublicRunOfShowPage />} />
      <Route path="/portal" element={<PortalArea />}>
        <Route index element={<PortalProtectedRoute />} />
        <Route path="login" element={<PortalLoginGate />} />
        <Route path="verify" element={<PortalVerifyPage />} />
      </Route>
      <Route path="/" element={<ProtectedArea />}>
        <Route index element={<Navigate to="/home" replace />} />
        <Route path="home" element={<HomePage />} />
        <Route path="agency/groups" element={<AgencyGroupsPage />} />
        <Route path="financials" element={<PermissionGate permission="viewFinancials"><FinancialsPage /></PermissionGate>} />
        <Route path="contractors" element={<PermissionGate permission="viewContractors"><ContractorsPage /></PermissionGate>} />
        <Route path="clients" element={<PermissionGate permission="viewClients"><ClientsPage /></PermissionGate>} />
        <Route path="clients/company/:companyId" element={<PermissionGate permission="viewClients"><ClientCompanyPage /></PermissionGate>} />
        <Route path="clients/:clientId" element={<PermissionGate permission="viewClients"><ClientDetailPage /></PermissionGate>} />
        <Route path="venues" element={<PermissionGate permission="viewVenues"><VenuesPage /></PermissionGate>} />
        <Route path="offerings" element={<PermissionGate permission="viewOfferings"><OfferingsPage /></PermissionGate>} />
        <Route path="set-lists" element={<VerticalGate vertical="band_orchestra"><SetListLibraryPage /></VerticalGate>} />
        <Route path="stage-plot-library" element={<VerticalGate vertical="band_orchestra"><StagePlotLibraryPage /></VerticalGate>} />
        <Route path="stage-plot-library/:libraryItemId" element={<VerticalGate vertical="band_orchestra"><StagePlotLibraryEditorPage /></VerticalGate>} />
        <Route path="run-of-show-library" element={<VerticalGate vertical="band_orchestra"><RunOfShowLibraryPage /></VerticalGate>} />
        <Route path="bookings" element={<PermissionGate permission="viewBookings"><BookingsPage /></PermissionGate>} />
        <Route path="bookings/new" element={<PermissionGate permission="viewBookings"><BookingFormPage /></PermissionGate>} />
        <Route path="bookings/:bookingId" element={<PermissionGate permission="viewBookings"><BookingRoute /></PermissionGate>} />
        <Route path="events" element={<PermissionGate permission="viewEvents"><EventsPage /></PermissionGate>} />
        <Route path="events/new" element={<PermissionGate permission="viewEvents"><EventFormPage /></PermissionGate>} />
        <Route path="events/:eventId" element={<PermissionGate permission="viewEvents"><EventRoute /></PermissionGate>} />
        <Route path="settlements" element={<PermissionGate permission="closeOutGigs"><SettlementsPage /></PermissionGate>} />
        <Route path="settlements/:eventId" element={<PermissionGate permission="closeOutGigs"><SettlementPage /></PermissionGate>} />
        <Route path="inbox" element={<PermissionGate permission="manageBookings"><InboxPage /></PermissionGate>} />
        <Route path="reminders" element={<RemindersPage />} />
        <Route path="email-templates" element={<EmailTemplatesPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="import" element={<PermissionGate permission="manageBookings"><PermissionGate permission="manageClients"><ImportDataPage /></PermissionGate></PermissionGate>} />
        <Route path="help" element={<HelpPage />} />
        <Route path="dev/canvas-demo" element={<DevOnlyRoute><CanvasEngineDemoPage /></DevOnlyRoute>} />
        <Route path="events/:eventId/stage-plot" element={<VerticalGate vertical="band_orchestra"><StagePlotEditorPage /></VerticalGate>} />
        <Route path="events/:eventId/set-lists" element={<PermissionGate permission="manageEvents"><VerticalGate vertical="band_orchestra"><SetListsEditorPage /></VerticalGate></PermissionGate>} />
        <Route path="events/:eventId/run-of-show" element={<PermissionGate permission="manageEvents"><VerticalGate vertical="band_orchestra"><RunOfShowEditorPage /></VerticalGate></PermissionGate>} />
      </Route>
      {/* Bare, no-AdminLayout page (see DesignPartnerAgreementPrintPage.jsx's
          own comment for why this can't just live nested under /admin
          below) — gated the same way as any other platform-admin-only
          route, just without the admin sidebar/tabs chrome getting in the
          way of a clean print/save-as-PDF. */}
      <Route path="/admin/accounts/:accountId/agreements/:agreementId/print" element={<DevOnlyRoute><DesignPartnerAgreementPrintPage /></DevOnlyRoute>} />
      <Route path="/admin" element={<PlatformAdminArea />}>
        <Route index element={<Navigate to="accounts" replace />} />
        <Route path="accounts" element={<AdminAccountsPage />} />
        <Route path="accounts/:accountId" element={<AdminAccountProfilePage />} />
        <Route path="waitlist" element={<AdminWaitlistPage />} />
        <Route path="ai-usage" element={<AdminAssistantUsagePage />} />
        <Route path="website" element={<AdminWebsitePage />} />
        <Route path="support" element={<AdminSupportPage />} />
        <Route path="admins" element={<AdminAdminsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

function App() {
  return (
    <BrowserRouter>
      <SeoMetadata />
      <AuthProvider>
        <ToastProvider>
          <SavingIndicatorProvider>
            <NetworkBanner />
            <AppRoutes />
          </SavingIndicatorProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
