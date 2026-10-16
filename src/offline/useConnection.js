import { useSyncExternalStore } from 'react';
function subscribe(notify) {
  window.addEventListener('online', notify); window.addEventListener('offline', notify);
  return () => { window.removeEventListener('online', notify); window.removeEventListener('offline', notify); };
}
export default function useConnection() { return useSyncExternalStore(subscribe, () => navigator.onLine !== false); }
