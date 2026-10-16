import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const storageKey = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : '';
export function clearLocalAuthSession() {
  supabase?.auth.stopAutoRefresh();
  for (const suffix of ['', '-user', '-code-verifier']) localStorage.removeItem(`${storageKey}${suffix}`);
}

async function networkFetch(input, options = {}) {
  if (navigator.onLine === false) throw new TypeError('Network request unavailable while offline');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  try { return await fetch(input, { ...options, signal: controller.signal }); }
  finally { clearTimeout(timer); options.signal?.removeEventListener('abort', abort); }
}
export const supabase = url && key ? createClient(url, key, { auth: { storageKey }, global: { fetch: networkFetch } }) : null;
