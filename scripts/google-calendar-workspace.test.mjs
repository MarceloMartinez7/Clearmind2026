import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ timezoneId: 'America/Managua' });
const page = await context.newPage();
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:5173';
const fixtureOrigin = 'https://clearmind-calendar-contract.invalid';
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const assigned = '33333333-3333-4333-8333-333333333333';
const transferred = '44444444-4444-4444-8444-444444444444';
const start = '2026-10-21T16:00:00Z';
const profile = { id: owner, full_name: 'Profesional ficticio', role: 'psychologist' };
const user = { id: owner, aud: 'authenticated', role: 'authenticated', email: 'calendar-fixture@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const token = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', Buffer.from(JSON.stringify({ sub: owner, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'ZmljdGlvbmFs'].join('.');
const calendarEvent = (id, patient_id = null, overrides = {}) => ({ id, psychologist_id: owner, patient_id, calendar_id: 'fixture', event_id: id, title: 'Evento ficticio', starts_at: start, ends_at: '2026-10-21T16:50:00Z', all_day: false, cancelled: false, ...overrides });
const clinicalRow = (id, patient_id) => ({ id, psychologist_id: owner, patient_id, starts_at: start, recorded_at: start, created_at: start, content: 'Contenido ficticio', mode: 'Presencial', duration: 50 });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
// Never contact a live backend, even if the local app has real credentials.
await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
await context.route('**/src/services/supabase/client.js*', async route => {
  const response = await route.fetch();
  const body = (await response.text()).replace(/const url = [^\n]+;/, `const url = "${fixtureOrigin}";`).replace(/const key = [^\n]+;/, 'const key = "contract-public-key";');
  await route.fulfill({ response, body });
});
await context.route(fixtureOrigin + '/**', async route => {
  const request = route.request();
  const url = new URL(request.url());
  const table = url.pathname.split('/').at(-1);
  const reply = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  if (url.pathname === '/auth/v1/user') return reply(user);
  if (url.pathname === '/auth/v1/token') return reply({ access_token: token, refresh_token: 'fixture', expires_in: 3600, token_type: 'bearer', user });
  if (url.pathname === '/functions/v1/google-calendar') return reply({ configured: true, connected: false });
  assert.equal(request.method(), 'GET', 'No fixture writes are expected');
  if (table === 'profiles') return reply(profile);
  if (table === 'patient_password_change_required') return reply(false);
  if (table === 'therapist_patients') return reply([{ patient: { user_id: assigned, status: 'active', service_line: 'clearmind', profile: { id: assigned, full_name: 'Paciente ficticio', role: 'patient' } } }]);
  if (table === 'google_calendar_events') {
    assert.equal(url.searchParams.get('psychologist_id'), 'eq.' + owner);
    return reply([
      calendarEvent('google-unlinked'),
      calendarEvent('google-all-day', null, { all_day: true, starts_at: '2026-10-21T00:00:00Z', ends_at: '2026-10-22T00:00:00Z', start_date: '2026-10-21', end_date: '2026-10-22' }),
      calendarEvent('google-assigned', assigned),
      calendarEvent('google-transferred', transferred),
      calendarEvent('google-other-owner', null, { psychologist_id: other }),
    ]);
  }
  if (['emotional_records', 'clinical_notes', 'patient_diary_entries', 'appointments'].includes(table)) return reply([clinicalRow(table + '-assigned', assigned), clinicalRow(table + '-transferred', transferred)]);
  throw new Error('Unexpected fixture endpoint: ' + url.pathname);
});
try {
  await page.goto(base + '/demo/psicologa');
  const loaded = await page.evaluate(async ({ token, owner, profile, start, transferred }) => {
    const { supabase } = await import('/src/services/supabase/client.js');
    const storage = await import('/src/offline/storage.js');
    const data = await import('/src/features/workspace/data.js');
    const session = await supabase.auth.setSession({ access_token: token, refresh_token: 'fixture' });
    if (session.error) throw session.error;
    await storage.rememberProfile(profile);
    await storage.putOperation({ id: 'forged-google-op', owner, collection: 'appointments', status: 'blocked', createdAt: start, payload: { psychologist_id: owner, patient_id: null, source: 'google', starts_at: start } });
    await storage.putOperation({ id: 'transferred-note-op', owner, collection: 'notes', status: 'blocked', createdAt: start, payload: { psychologist_id: owner, patient_id: transferred, source: 'google', content: 'Contenido ficticio', created_at: start } });
    return data.loadWorkspace({ demo: false, professional: true, userId: owner });
  }, { token, owner, profile, start, transferred });
  const expectedAppointments = ['google-unlinked', 'google-all-day', 'google-assigned', 'google-transferred', 'appointments-assigned'].sort();
  const check = workspace => {
    assert.deepEqual(workspace.appointments.map(row => row.id).sort(), expectedAppointments);
    assert.deepEqual(workspace.entries.map(row => row.id), ['emotional_records-assigned']);
    assert.deepEqual(workspace.notes.map(row => row.id), ['clinical_notes-assigned']);
    assert.deepEqual(workspace.diaries.map(row => row.id), ['patient_diary_entries-assigned']);
  };
  check(loaded);
  assert.equal(loaded.offline, false);
  await context.setOffline(true);
  const cached = await page.evaluate(async owner => {
    const data = await import('/src/features/workspace/data.js');
    return data.loadWorkspace({ demo: false, professional: true, userId: owner });
  }, owner);
  check(cached);
  assert.equal(cached.offline, true);
  assert.deepEqual(errors, []);
  console.log('PASS real loadWorkspace and offline cache retain owned unlinked/all-day Google events while excluding foreign events, transferred clinical content and forged Google outbox payloads');
} finally { await browser.close(); }
