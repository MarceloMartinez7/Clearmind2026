const encoder = new TextEncoder();
export function base64url(bytes) { return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); }
export async function hash(value) { return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))); }
export function randomSecret() { return base64url(crypto.getRandomValues(new Uint8Array(32))); }
export async function tokenCipher(secret) {
  const bytes = Uint8Array.from(atob(secret), c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error('configuration');
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return {
    async seal(value) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(value)));
      return `${base64url(iv)}.${base64url(encrypted)}`;
    },
    async open(value) {
      const decode = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
      const [iv, data] = value.split('.');
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, key, decode(data)));
    },
  };
}
export class CalendarError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
export async function googleToken(config, params, fetcher = fetch) {
  const response = await fetcher('https://oauth2.googleapis.com/token', { method: 'POST',
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...params }), signal: AbortSignal.timeout(15000) });
  const data = await response.json();
  if (!response.ok) throw new CalendarError(data.error === 'invalid_grant' ? 'reconnect' : 'google_unavailable', 502);
  if (!data.access_token) throw new CalendarError('google_unavailable', 502);
  return data;
}
export async function googlePages(path, accessToken, params = {}, fetcher = fetch) {
  const items = [];
  let pageToken;
  for (let page = 0; page < 30; page++) {
    const url = new URL(`https://www.googleapis.com/calendar/v3/${path}`);
    url.search = new URLSearchParams({ ...params, ...(pageToken ? { pageToken } : {}) }).toString();
    const response = await fetcher(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new CalendarError(response.status === 401 ? 'reconnect' : 'google_unavailable', 502);
    const data = await response.json();
    if (data.items !== undefined && !Array.isArray(data.items)) throw new CalendarError('google_unavailable', 502);
    items.push(...(data.items || []));
    if (!data.nextPageToken) return items;
    pageToken = data.nextPageToken;
  }
  // Never commit a partial snapshot or erase appointments because a fetch failed.
  throw new CalendarError('too_many_events', 502);
}
export function normalizeEvents(items) {
  return items.filter(event => event.status !== 'cancelled').map(event => {
    const allDay = Boolean(event.start?.date);
    const start = allDay ? `${event.start.date}T00:00:00Z` : event.start?.dateTime;
    const end = allDay ? `${event.end?.date}T00:00:00Z` : event.end?.dateTime;
    if (!event.id || !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || Date.parse(end) <= Date.parse(start)) throw new CalendarError('invalid_event', 502);
    return { event_id: event.id, title: (event.summary || 'Evento de Google Calendar').slice(0, 250),
      starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString(), all_day: allDay,
      start_date: allDay ? event.start.date : null, end_date: allDay ? event.end.date : null };
  });
}
