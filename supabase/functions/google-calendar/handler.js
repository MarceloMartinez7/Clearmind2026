import { CalendarError, googlePages, googleToken, hash, normalizeEvents, randomSecret, tokenCipher } from './google.js';

const messages = {
  forbidden: 'Solo la psicóloga puede gestionar su calendario.',
  configuration: 'Google Calendar todavía necesita configuración en el servidor.',
  invalid_state: 'La autorización venció o ya se utilizó. Volvé a conectar Google Calendar.',
  reconnect: 'Google retiró el acceso. Volvé a conectar tu calendario.',
  not_connected: 'Conectá primero tu cuenta de Google.',
  connection_changed: 'La conexión cambió. Actualizá la agenda e intentá nuevamente.',
  event_unavailable: 'Esta cita cambió o fue cancelada. Actualizá la agenda.',
  google_unavailable: 'No pudimos consultar Google. Se conserva la última agenda; reintentá en unos minutos.',
  too_many_events: 'El calendario tiene demasiados eventos para esta consulta. Elegí un calendario de consultas.',
};
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function createCalendarHandler(admin, config, fetcher = fetch) {
  async function rpc(action, actor, data = {}) {
    const result = await admin.rpc('google_calendar_admin', { p_action: action, p_actor: actor, p_data: data });
    if (result.error) throw new CalendarError(messages[result.error.message] ? result.error.message : 'database', result.error.message === 'forbidden' ? 403 : 409);
    return result.data;
  }
  const get = actor => rpc('get', actor);
  const safeStatus = connection => ({ connected: Boolean(connection), calendar_id: connection?.calendar_id || null,
    calendar_name: connection?.calendar_name || null, last_synced_at: connection?.last_synced_at || null,
    reconnect: connection?.sync_error === 'reconnect', sync_error: connection?.sync_error ? messages[connection.sync_error] || messages.google_unavailable : null });
  async function access(connection, cipher) {
    return (await googleToken(config, { grant_type: 'refresh_token', refresh_token: await cipher.open(connection.refresh_token) }, fetcher)).access_token;
  }
  async function sync(actor, cipher) {
    const connection = await rpc('begin_sync', actor);
    if (!connection) return { skipped: true };
    const guard = { generation: connection.generation, revision: connection.revision, lease: connection.lease };
    try {
      const accessToken = await access(connection, cipher);
      const now = Date.now();
      const items = await googlePages(`calendars/${encodeURIComponent(connection.calendar_id)}/events`, accessToken, {
        singleEvents: 'true', showDeleted: 'false', maxResults: '2500',
        timeMin: new Date(now - 30 * 86400000).toISOString(), timeMax: new Date(now + 180 * 86400000).toISOString(),
        fields: 'items(id,summary,status,start,end),nextPageToken',
      }, fetcher);
      const committed = await rpc('snapshot', actor, { ...guard, events: normalizeEvents(items) });
      return { synced: committed === true };
    } catch (error) {
      await rpc('sync_failed', actor, { ...guard, error: error.code === 'reconnect' ? 'reconnect' : 'google_unavailable' });
      throw error;
    }
  }
  return async request => {
    let origin;
    try {
      const app = new URL(config.appUrl);
      if (app.protocol !== 'https:' && !(app.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(app.hostname))) throw new Error();
      origin = app.origin;
    } catch { return Response.json({ error: messages.configuration }, { status: 503 }); }
    const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', Vary: 'Origin' };
    const reply = (data, status = 200) => Response.json(data, { status, headers });
    if (request.headers.has('origin') && request.headers.get('origin') !== origin) return reply({ error: 'Origen no permitido.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
    let actor;
    let connection;
    try {
      let body;
      try { body = await request.json(); } catch { return reply({ error: 'Solicitud no válida.' }, 400); }
      if (!body || typeof body.action !== 'string') return reply({ error: 'Solicitud no válida.' }, 400);
      const jobToken = request.headers.get('x-clearmind-calendar-job');
      if (jobToken) {
        if (body.action !== 'scheduled_sync' || !(await rpc('verify_job', null, { token: jobToken }))) return reply({ error: 'Acceso no permitido.' }, 401);
        const cipher = await tokenCipher(config.encryptionKey);
        const due = await rpc('due', null);
        let synced = 0;
        // Isolate failures per account; no token or patient data in scheduler responses.
        for (const id of due) { try { await sync(id, cipher); synced++; } catch { /* The connection records its own error. */ } }
        return reply({ processed: synced });
      }
      const bearer = request.headers.get('authorization') || '';
      if (!bearer.startsWith('Bearer ')) return reply({ error: 'Iniciá sesión nuevamente.' }, 401);
      const identity = await admin.auth.getUser(bearer.slice(7));
      if (identity.error || !identity.data?.user) return reply({ error: 'Tu sesión venció. Iniciá sesión nuevamente.' }, 401);
      actor = identity.data.user.id;
      // DB verifies role and password gate even for an unconnected account.
      connection = await get(actor);
      if (body.action === 'status') return reply({ ...safeStatus(connection), configured: Boolean(config.clientId && config.clientSecret && config.encryptionKey), redirect_uri: `${origin}/google-calendar-callback.html` });
      if (body.action === 'disconnect') {
        // Google's revoke endpoint also invalidates other/new grants under the
        // project. Forget only this connection; users can revoke it in Google.
        await rpc('disconnect', actor, { generation: connection?.generation || null });
        return reply(safeStatus(null));
      }
      if (!config.clientId || !config.clientSecret || !config.encryptionKey) throw new CalendarError('configuration', 503);
      const cipher = await tokenCipher(config.encryptionKey);
      if (body.action === 'authorize') {
        const state = randomSecret();
        const verifier = randomSecret();
        await rpc('oauth_start', actor, { state_hash: await hash(state), verifier: await cipher.seal(verifier), endpoint: `${config.supabaseUrl}/functions/v1/google-calendar` });
        const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: `${origin}/google-calendar-callback.html`,
          response_type: 'code', access_type: 'offline', prompt: 'consent select_account', state, code_challenge: await hash(verifier), code_challenge_method: 'S256',
          scope: 'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events.readonly' }).toString();
        return reply({ url: url.toString() });
      }
      if (body.action === 'exchange') {
        if (typeof body.code !== 'string' || body.code.length > 4096 || typeof body.state !== 'string' || body.state.length > 256) return reply({ error: 'Autorización no válida.' }, 400);
        const stateHash = await hash(body.state);
        const pending = await rpc('oauth_consume', actor, { state_hash: stateHash });
        const token = await googleToken(config, { code: body.code, grant_type: 'authorization_code', redirect_uri: `${origin}/google-calendar-callback.html`, code_verifier: await cipher.open(pending.verifier) }, fetcher);
        if (!token.refresh_token) throw new CalendarError('reconnect', 409);
        const scopes = new Set((token.scope || '').split(' '));
        if (!scopes.has('https://www.googleapis.com/auth/calendar.events.readonly') || !scopes.has('https://www.googleapis.com/auth/calendar.calendarlist.readonly')) throw new CalendarError('reconnect', 409);
        await rpc('oauth_finish', actor, { state_hash: stateHash, refresh_token: await cipher.seal(token.refresh_token) });
        return reply(safeStatus(await get(actor)));
      }
      if (!connection) throw new CalendarError('not_connected', 409);
      if (body.action === 'calendars' || body.action === 'select') {
        let calendars;
        try {
          const accessToken = await access(connection, cipher);
          calendars = (await googlePages('users/me/calendarList', accessToken, { maxResults: '250', minAccessRole: 'reader', fields: 'items(id,summary,primary,timeZone),nextPageToken' }, fetcher))
            .map(row => ({ id: row.id, name: row.summary || 'Calendario', primary: Boolean(row.primary), time_zone: row.timeZone }));
        } catch (error) {
          if (error.code === 'reconnect') {
            await rpc('sync_failed', actor, { generation: connection.generation, revision: connection.revision, error: 'reconnect' }).catch(() => {});
          }
          throw error;
        }
        if (body.action === 'calendars') return reply({ calendars });
        const selected = calendars.find(row => row.id === body.calendar_id);
        if (!selected) return reply({ error: 'Elegí un calendario disponible en tu cuenta.' }, 400);
        await rpc('select', actor, { generation: connection.generation, calendar_id: selected.id, calendar_name: selected.name });
        await sync(actor, cipher);
        return reply(safeStatus(await get(actor)));
      }
      if (body.action === 'sync') { const result = await sync(actor, cipher); return reply({ ...safeStatus(await get(actor)), ...result }); }
      if (body.action === 'link') {
        if (!uuid(body.id) || (body.patient_id !== null && !uuid(body.patient_id)) || !['Presencial', 'Videollamada'].includes(body.mode)) return reply({ error: 'Elegí un paciente y una modalidad válidos.' }, 400);
        await rpc('link', actor, { id: body.id, patient_id: body.patient_id, mode: body.mode });
        return reply({ ok: true });
      }
      return reply({ error: 'Acción no válida.' }, 400);
    } catch (error) {
      return reply({ error: messages[error.code] || 'No pudimos completar la operación. Reintentá en unos minutos.', code: error.code || 'internal' }, error.status || 500);
    }
  };
}
