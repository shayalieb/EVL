import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import * as Sentry from '@sentry/react'
import { scrubTelemetryEvent } from './lib/securityPrivacy.js'
import './index.css'
import { startAssociatingLabels } from './lib/associateLabels.js'
import App from './App.jsx'

// No-ops safely with no DSN set — nothing breaks locally or before
// VITE_SENTRY_DSN is added to Vercel's env vars, this just silently
// doesn't report anything until it's configured.
Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment: import.meta.env.MODE,
  release: import.meta.env.VITE_RELEASE_SHA,
  sendDefaultPii: false,
  beforeSend: scrubTelemetryEvent,
  beforeSendTransaction: scrubTelemetryEvent,
  integrations: [Sentry.browserTracingIntegration()],
  // Light performance sampling — this is a small internal-tools app, not
  // high-traffic, so no need to sample down further than this.
  tracesSampleRate: 0.1,
})

// A tab left open across a deploy still holds the OLD index.html's chunk
// references (jsPDF, etc. are all dynamically import()'d — see lib/*Pdf.js)
// — once a new build replaces the old hashed files on Vercel, those old
// chunk URLs 404 into vercel.json's SPA catch-all and come back as HTML,
// which the browser reports as this exact "Failed to fetch dynamically
// imported module" error. Vite fires `vite:preloadError` for precisely
// this case; reloading picks up the current index.html and its valid
// chunk hashes. Guarded with sessionStorage so a genuinely broken deploy
// (or offline tab) reloads once, not in a loop.
window.addEventListener('vite:preloadError', (event) => {
  // Left un-prevented, this same failure also surfaces a second time as an
  // uncaught promise rejection — Sentry would log both, making one stale
  // tab look like two unrelated errors. The captureMessage below is the
  // deliberate, single, low-severity record of it instead.
  event.preventDefault();
  Sentry.captureMessage('Stale chunk after deploy — reloading', {
    level: 'info',
    extra: { message: event.payload?.message },
  });

  const key = 'vite-preload-reload-attempted';
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');
  window.location.reload();
});

function ErrorFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-8 text-center">
        <h1 className="text-lg font-bold text-slate-800 mb-2">Something went wrong</h1>
        <p className="text-sm text-slate-500 mb-6">
          This has been reported. Try reloading the page — if it keeps happening, reach out via Help.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
        >
          Reload
        </button>
      </div>
    </div>
  );
}

startAssociatingLabels()

// Scrolling the page with the cursor over a focused number field silently changes its value (and most forms autosave it).
// Dropping focus on wheel makes the page scroll instead and leaves the value alone.
document.addEventListener('wheel', () => {
  const el = document.activeElement;
  if (el instanceof HTMLInputElement && el.type === 'number') el.blur();
}, { passive: true });

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={<ErrorFallback />}>
      <App />
    </Sentry.ErrorBoundary>
  </StrictMode>,
)
