/**
 * Tells the supervisor when they are looking at saved data instead of live data (ADR-0007).
 * The HTTP client reports where each answer came from; the browser reports online/offline changes.
 * Dependencies: the banner element, window (for online/offline events), a time formatter.
 */
export function offlineText(savedAt, formatTime) {
  if (!savedAt) return '';
  if (savedAt === 'none') return "You're offline. Changes can't be saved until the connection comes back.";
  return `You're offline. Showing information saved on this device at ${formatTime(savedAt)}. Changes can't be saved until the connection comes back.`;
}

export function createConnectivity({ banner, window, formatTime }) {
  let lastSavedAt = null;

  function render() {
    const offline = window.navigator.onLine === false;
    const text = offlineText(lastSavedAt ?? (offline ? 'none' : null), formatTime);
    banner.textContent = text;
    banner.hidden = !text;
  }

  window.addEventListener('online', () => { lastSavedAt = null; render(); });
  window.addEventListener('offline', render);

  return {
    /** Called by the HTTP client: null = live answer, 'none' = no answer, ISO time = saved copy. */
    report(savedAt) {
      // One live answer means we are back online; a saved answer keeps the oldest time shown.
      if (savedAt === null) lastSavedAt = null;
      else if (savedAt === 'none') lastSavedAt ??= 'none';
      else if (!lastSavedAt || lastSavedAt === 'none' || savedAt < lastSavedAt) lastSavedAt = savedAt;
      render();
    },
    render,
  };
}
