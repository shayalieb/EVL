// Tracks whether the app can reach its server, so one notice can tell people when it cannot instead of every
// screen showing the browser's raw "Failed to fetch". The browser's own online/offline events cover a lost
// connection; a request that fails to reach the server covers the rest (Wi-Fi without internet, server down).
let reachable = true;
let browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
const listeners = new Set();

function emit() { for (const listener of listeners) listener(); }

export function getNetworkState() {
  if (!browserOnline) return 'offline';
  return reachable ? 'online' : 'unreachable';
}
export function subscribeToNetwork(listener) { listeners.add(listener); return () => listeners.delete(listener); }

export function reportNetworkFailure() { if (reachable) { reachable = false; emit(); } }
export function reportNetworkSuccess() { if (!reachable) { reachable = true; emit(); } }

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => { browserOnline = false; emit(); });
  window.addEventListener('online', () => { browserOnline = true; reachable = true; emit(); });
}

// What to tell the person when a request could not be sent at all.
export function networkErrorMessage() {
  return browserOnline
    ? "GigWorks couldn't be reached. Check your connection and try again. What you typed is still here."
    : "You're offline. Check your connection and try again. What you typed is still here.";
}

export function isNetworkError(error) {
  return error?.name !== 'AbortError' && (error instanceof TypeError || error?.offline === true);
}
