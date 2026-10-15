const DISMISSED_KEY = 'clearmind:pwa-install-dismissed-until';
const REMIND_AFTER = 7 * 24 * 60 * 60 * 1000;
const standalone = window.matchMedia('(display-mode: standalone)');
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const iosSafari = ios && /Safari/.test(navigator.userAgent)
  && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);
const subscribers = new Set();

function readDismissedUntil() {
  try {
    return Number(window.localStorage.getItem(DISMISSED_KEY)) || 0;
  } catch {
    return 0;
  }
}

let state = {
  prompt: null,
  installed: standalone.matches || navigator.standalone === true,
  dismissed: readDismissedUntil() > Date.now(),
  ios: ios && window.isSecureContext,
  iosSafari,
};

function update(changes) {
  state = { ...state, ...changes };
  subscribers.forEach((notify) => notify());
}

// Capture the browser event before React mounts, and retain it across navigation.
function beforeInstall(event) {
  event.preventDefault();
  if (!state.installed) update({ prompt: event });
}

function installed() {
  update({ installed: true, prompt: null });
}

function displayModeChanged() {
  if (standalone.matches) installed();
}

function storageChanged(event) {
  if (event.key === DISMISSED_KEY || event.key === null) {
    update({ dismissed: readDismissedUntil() > Date.now() });
  }
}

window.addEventListener('beforeinstallprompt', beforeInstall);
window.addEventListener('appinstalled', installed);
window.addEventListener('storage', storageChanged);
standalone.addEventListener('change', displayModeChanged);

export function subscribeInstall(notify) {
  subscribers.add(notify);
  return () => subscribers.delete(notify);
}

export function getInstallState() {
  return state;
}

export function dismissInstall() {
  const dismissedUntil = Date.now() + REMIND_AFTER;
  try {
    window.localStorage.setItem(DISMISSED_KEY, String(dismissedUntil));
  } catch {
    // Private browsing can block storage; dismissal still works for this visit.
  }
  update({ dismissed: true });
}

export async function requestInstall() {
  const event = state.prompt;
  if (!event) return;
  try {
    // Keep this call directly in the click handler's user activation.
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'dismissed') dismissInstall();
  } finally {
    // Each browser event can be used only once.
    if (state.prompt === event) update({ prompt: null });
  }
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('beforeinstallprompt', beforeInstall);
    window.removeEventListener('appinstalled', installed);
    window.removeEventListener('storage', storageChanged);
    standalone.removeEventListener('change', displayModeChanged);
    subscribers.clear();
  });
}
