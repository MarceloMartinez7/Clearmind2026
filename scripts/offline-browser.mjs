import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { emotionMessages } from '../src/features/workspace/emotionMessages.js';
const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, timezoneId: 'America/Managua' });
const page = await context.newPage(); page.setDefaultTimeout(15000);
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:4173';
const ids = { adult: '33333333-3333-4333-8333-333333333333', child: '44444444-4444-4444-8444-444444444444', professional: '11111111-1111-4111-8111-111111111111' };
let account = 'adult', rejectWrites = false, loseResponse = false, holdWrites = false;
let adultTransferred = false;
let writes = 0, duplicates = 0;
const rows = { emotional_records: [], patient_diary_entries: [], appointments: [], clinical_notes: [] };
const errors = []; page.on('pageerror', error => errors.push(error.message));
const user = id => ({ id, aud: 'authenticated', role: 'authenticated', email: 'offline-fixture@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
function session() {
  const id = ids[account];
  const token = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', Buffer.from(JSON.stringify({ sub: id, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'ZmljdGlvbmFs'].join('.');
  return { access_token: token, refresh_token: `fixture-${account}`, expires_in: 3600, token_type: 'bearer', user: user(id) };
}
await context.route('**/auth/v1/**', async route => {
  const path = new URL(route.request().url()).pathname;
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(path.endsWith('/logout') ? {} : path.endsWith('/token') ? session() : user(ids[account])) });
});
await context.route('**/functions/v1/**', async route => {
  assert.equal(new URL(route.request().url()).pathname.split('/').at(-1), 'google-calendar', 'Unexpected function endpoint');
  assert.equal(route.request().postDataJSON().action, 'status');
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ configured: false, connected: false }) });
});
await context.route('**/rest/v1/**', async route => {
  const request = route.request(), url = new URL(request.url()), table = url.pathname.split('/').at(-1);
  const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  const actor = JSON.parse(Buffer.from(request.headers().authorization.split('.')[1], 'base64url').toString()).sub;
  if (table === 'profiles') return reply({ id: actor, full_name: actor === ids.adult ? 'Paciente Adulto' : actor === ids.child ? 'Paciente Kids' : 'Psicóloga Ficticia', role: actor === ids.professional ? 'psychologist' : actor === ids.child ? 'child_patient' : 'patient' });
  if (table === 'patient_password_change_required') return reply(false);
  if (table === 'consent_events') return reply([{ id: 'fixture-consent', event_type: 'accepted', created_at: new Date().toISOString() }]);
  if (table === 'patients') return reply({ status: 'active' });
  if (table === 'list_patient_accounts') return reply([]);
  if (table === 'list_google_appointments' || table === 'google_calendar_events') return reply([]);
  if (table === 'list_care_team') return reply([{id:ids.professional,full_name:'Psicóloga Ficticia'}]);
  if (table === 'therapist_patients') return reply(Object.entries(ids).filter(([name]) => name !== 'professional' && !(adultTransferred && name === 'adult')).map(([name, id]) => ({ patient: { user_id: id, status: 'active', service_line: name === 'child' ? 'clearmind_kids' : 'clearmind', profile: { id, full_name: name === 'child' ? 'Paciente Kids' : 'Paciente Adulto', role: name === 'child' ? 'child_patient' : 'patient' } } })));
  assert.ok(rows[table], 'Unexpected endpoint: ' + table);
  if (request.method() === 'POST') {
    writes++;
    if (holdWrites) return route.abort('internetdisconnected');
    if (rejectWrites) return reply({ code: '42501', message: 'RLS denied' }, 403);
    const payload = request.postDataJSON();
    if (adultTransferred && actor === ids.professional && payload.patient_id === ids.adult) return reply({ code: '42501', message: 'RLS assignment denied' }, 403);
    if (rows[table].some(row => row.client_entry_id === payload.client_entry_id)) { duplicates++; return reply({ code: '23505', message: 'duplicate' }, 409); }
    const row = { ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() };
    rows[table].push(row);
    if (loseResponse) { loseResponse = false; return route.abort('connectionreset'); }
    return reply(row);
  }
  let visible = rows[table].filter(row => actor === ids.professional ? !(adultTransferred && row.patient_id === ids.adult) : row.patient_id === actor);
  const clientId = url.searchParams.get('client_entry_id');
  if (clientId) return reply(visible.find(row => row.client_entry_id === clientId.slice(3)) || null);
  return reply(visible);
});
const click = name => page.getByRole('button', { name, exact: true }).click();
async function nav(name) {
  if (await page.getByRole('button', { name: 'Abrir menú', exact: true }).isVisible()) await click('Abrir menú');
  await click(name);
}
async function login(who) {
  account = who;
  await page.goto(base + '/login');
  await page.locator('#email').fill(`${who}@example.invalid`); await page.locator('#password').fill('Ficticia personal 2026');
  await click('Iniciar sesión'); await page.waitForURL('**/' + (who === 'child' ? 'clearmind-kids' : who === 'professional' ? 'psicologa' : 'clearmind'));
  await page.getByRole('button', { name: who === 'professional' ? 'Agendar sesión' : who === 'child' ? 'Contar cómo me siento' : 'Registrar una emoción', exact: true }).waitFor();
  if (who === 'professional') await page.locator('tbody tr').first().waitFor();
}
async function diary(content) {
  await nav('Mi diario terapéutico'); await page.locator('#diary-title').fill('Página sin conexión'); await page.locator('#diary-content').fill(content);
  await click('Guardar en mi diario terapéutico'); await page.locator('#diary-content').waitFor();
  await page.waitForFunction(() => document.querySelector('#diary-content').value === '');
}
async function record(kids) {
  await nav('Mi espacio'); await click(kids ? 'Contar cómo me siento' : 'Registrar una emoción');
  const dialog = page.getByRole('dialog', { name: kids ? 'Mi registro emocional diario' : 'Registro emocional diario', exact: true });
  await dialog.locator('#record-context').fill('Un momento sin conexión'); await dialog.getByRole('button', { name: kids ? 'Tranquilo' : 'Calma', exact: true }).click();
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.locator('#record-associated_thought').fill('Pude escribir sin internet'); await dialog.locator('#record-behavior').fill('Me detuve para escribir');
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.locator('#record-coping_strategy').fill('Expresarme con palabras'); await dialog.locator('#record-current_feeling').fill('Me siento en calma');
  await dialog.getByRole('button', { name: kids ? 'Guardar en mi libro' : 'Guardar mi registro', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
  const message = page.getByRole('dialog', { name: 'Un mensaje para vos', exact: true }); await message.waitFor();
  assert.equal(await message.locator('.emotion-support').count(), 1);
  await message.getByText(kids ? 'Tranquilo' : 'Calma', { exact: true }).waitFor();
  await message.getByText(emotionMessages.calma[kids ? 'kids' : 'adult'], { exact: true }).waitFor();
  await message.getByRole('button', { name: 'Volver a mi espacio', exact: true }).click(); await message.waitFor({ state: 'hidden' });
  await page.getByText('Tu registro quedó guardado en este dispositivo. Se enviará al recuperar la conexión y abrir la app con esta cuenta.', { exact: true }).waitFor();
}
const adultRecordForm = () => page.getByRole('dialog', { name: 'Registro emocional diario', exact: true });
async function keepAdultDraft(text) {
  const previousWrites = writes;
  await nav('Mi espacio'); await click('Registrar una emoción');
  const dialog = adultRecordForm();
  await dialog.locator('#record-context').fill(text);
  await dialog.getByRole('button', { name: 'Calma', exact: true }).click();
  await dialog.locator('#emotion-intensity').fill('0');
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.locator('#record-associated_thought').fill('Pensamiento ficticio de borrador sin conexión');
  await dialog.getByRole('button', { name: 'Guardar y continuar después', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Continuar mi registro', exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog', { name: 'Un mensaje para vos', exact: true }).count(), 0);
  assert.equal(writes, previousWrites, 'Un borrador no genera envíos al servidor');
}
async function restoreAndDiscardAdultDraft(text) {
  await click('Continuar mi registro');
  const dialog = adultRecordForm();
  assert.equal(await dialog.locator('#record-associated_thought').inputValue(), 'Pensamiento ficticio de borrador sin conexión');
  assert.equal(await dialog.locator('#record-behavior').inputValue(), '');
  await dialog.getByRole('button', { name: 'Atrás', exact: true }).click();
  assert.equal(await dialog.locator('#record-context').inputValue(), text);
  assert.equal(await dialog.locator('#emotion-intensity').inputValue(), '0');
  assert.equal(await dialog.getByRole('button', { name: 'Calma', exact: true }).getAttribute('aria-pressed'), 'true');
  await dialog.getByRole('button', { name: 'Descartar borrador', exact: true }).click();
  await dialog.getByRole('button', { name: 'Sí, descartar', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}
async function waitUploaded(count) { await page.waitForFunction(() => !document.querySelector('.offline-status.has-pending')); assert.equal(Object.values(rows).flat().length, count); }
async function logout() { await click('Cerrar sesión'); await page.waitForURL('**/login'); await page.locator('#email').waitFor(); }
try {
  await mkdir('tmp/offline', { recursive: true });
  await login('adult');
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.ready; if (!registration.active) throw new Error('SW not active'); });
  await page.reload(); await page.getByRole('heading', { name: 'Hola, Paciente Adulto. Este espacio es tuyo.' }).waitFor();
  await context.setOffline(true);
  await keepAdultDraft('Borrador ficticio persistido en IndexedDB sin conexión');
  await page.reload();
  await restoreAndDiscardAdultDraft('Borrador ficticio persistido en IndexedDB sin conexión');
  assert.equal(writes, 0);
  await nav('Mi diario terapéutico'); await page.locator('#diary-content').fill('Texto conservado si se llena el dispositivo');
  await page.evaluate(() => {
    window.fixtureOriginalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) { if (this.name === 'outbox') throw new DOMException('Fixture quota', 'QuotaExceededError'); return window.fixtureOriginalPut.apply(this, args); };
  });
  await click('Guardar en mi diario terapéutico'); await page.getByRole('alert').filter({ hasText: 'No pudimos guardar en este dispositivo' }).waitFor();
  assert.equal(await page.locator('#diary-content').inputValue(), 'Texto conservado si se llena el dispositivo');
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.fixtureOriginalPut; });
  await diary('Palabras adultas sin internet\nSegunda línea'); await record(false);
  assert.equal(writes, 0);
  await nav('Mi calendario emocional');
  const localToday = await page.evaluate(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; });
  await page.locator(`button[data-calendar-day="${localToday}"]`).click();
  const offlineRecord = page.locator('.emotion-calendar-details .journal-card').filter({ hasText: 'Un momento sin conexión' });
  await offlineRecord.getByText('Guardado aquí · pendiente de enviar', { exact: true }).waitFor();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => /^sb-.*-auth-token$/.test(key));
    const session = JSON.parse(localStorage.getItem(key)); session.expires_at = Math.floor(Date.now() / 1000) - 60;
    localStorage.setItem(key, JSON.stringify(session));
  });
  await page.reload(); await nav('Mi diario terapéutico'); await page.getByText('Palabras adultas sin internet', { exact: false }).waitFor();
  await page.getByText('Guardado aquí · pendiente de enviar', { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: 'tmp/offline/diario-sin-conexion.png', fullPage: true });
  await page.setViewportSize({ width: 1400, height: 1000 });
  const secondTab = await context.newPage();
  await secondTab.goto(base + '/clearmind'); await secondTab.getByRole('heading', { name: 'Hola, Paciente Adulto. Este espacio es tuyo.' }).waitFor();
  await context.setOffline(false); await waitUploaded(2);
  assert.equal(writes, 2); assert.equal(duplicates, 0); await secondTab.close();
  const writtenAt = rows.patient_diary_entries[0].written_at;
  assert.ok(new Date(writtenAt) <= new Date(rows.patient_diary_entries[0].created_at));
  assert.equal(rows.emotional_records[0].intensity, 5);
  await context.setOffline(true); await diary('Respuesta perdida, sin duplicados');
  loseResponse = true; holdWrites = false; await context.setOffline(false);
  await page.waitForTimeout(1200); await click('Reintentar envíos'); await waitUploaded(3);
  assert.equal(duplicates, 0); assert.equal(rows.patient_diary_entries.filter(row => row.content === 'Respuesta perdida, sin duplicados').length, 1);
  await context.setOffline(true); await diary('Pendiente que requiere revisión');
  rejectWrites = true; await context.setOffline(false);
  await page.getByText('1 envío necesita revisión', { exact: true }).waitFor();
  await page.reload(); await nav('Mi diario terapéutico'); await page.getByText('Pendiente que requiere revisión', { exact: true }).waitFor();
  rejectWrites = false; await click('Reintentar envíos'); await waitUploaded(4);
  await context.setOffline(true); await diary('Pendiente exclusivo del adulto');
  await keepAdultDraft('Borrador ficticio exclusivo del adulto tras cerrar sesión');
  await logout(); await page.waitForURL('**/login');
  await page.reload(); assert.equal(await page.locator('.diary-entry').count(), 0);
  await context.setOffline(false); await login('child'); await nav('Mi diario terapéutico');
  assert.equal(await page.getByRole('button', { name: 'Continuar mi registro', exact: true }).count(), 0, 'La cuenta Kids no recibe el borrador adulto');
  assert.equal(await page.getByText('Pendiente exclusivo del adulto', { exact: true }).count(), 0);
  assert.equal(rows.patient_diary_entries.length, 3);
  await context.setOffline(true); await diary('Palabras Kids sin internet'); await record(true);
  await page.reload(); await nav('Mi diario terapéutico'); await page.getByText('Palabras Kids sin internet', { exact: true }).waitFor();
  await context.setOffline(false); await waitUploaded(6);
  await logout(); await login('adult'); await waitUploaded(7);
  await restoreAndDiscardAdultDraft('Borrador ficticio exclusivo del adulto tras cerrar sesión');
  assert.ok(rows.patient_diary_entries.find(row => row.content === 'Pendiente exclusivo del adulto' && row.patient_id === ids.adult));
  await logout(); await login('professional');
  await context.setOffline(true); await nav('Diarios terapéuticos');
  await page.getByText('Palabras Kids sin internet', { exact: true }).waitFor();
  await nav('Mis pacientes'); await page.getByRole('button', { name: /Paciente Adulto Ver proceso personal/ }).click();
  await page.locator('#professional-note').fill('Nota profesional sin conexión'); await click('Guardar nota');
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await click('Agendar sesión'); const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA');
  await page.locator('#session-date').fill(tomorrow); await page.locator('#session-time').fill('15:00'); await click('Confirmar sesión');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.reload(); await nav('Mis pacientes'); await page.getByRole('button', { name: /Paciente Adulto Ver proceso personal/ }).click();
  await page.getByText('Nota profesional sin conexión', { exact: true }).waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await context.setOffline(false); await waitUploaded(9);
  assert.equal(rows.clinical_notes.length, 1); assert.equal(rows.appointments.length, 1);
  await context.setOffline(true);await nav('Mis pacientes');await page.getByRole('button',{name:/Paciente Adulto Ver proceso personal/}).click();
  await page.locator('#professional-note').fill('Nota pendiente de paciente transferido');await click('Guardar nota');
  await page.getByRole('dialog').getByRole('button',{name:'Cerrar',exact:true}).click();
  adultTransferred=true;await context.setOffline(false);
  await page.getByText('1 envío necesita revisión',{exact:true}).waitFor();
  await page.waitForFunction(()=>!document.body.innerText.includes('Paciente Adulto'));
  await page.reload();await nav('Mis pacientes');
  assert.equal(await page.getByText('Nota pendiente de paciente transferido',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:/Paciente Adulto Ver proceso personal/}).count(),0);
  await context.setOffline(true);await page.reload();await nav('Mis pacientes');
  assert.equal(await page.getByRole('button',{name:/Paciente Adulto Ver proceso personal/}).count(),0);
  assert.deepEqual(errors, []);
  console.log('PASS transferred patient: pending note is rejected and retained for review, refreshed cache and offline reload exclude the former patient and clinical content');
  console.log('PASS real-account drafts and calendar: IndexedDB draft reloads offline, no server writes, survives logout only for its account, and pending emotional records appear in the offline calendar');
  console.log('PASS production offline PWA: adult/Kids and professional reload offline, IndexedDB persistence, diary/records/notes/agenda, original dates, reconnect, lost-response deduplication, blocked permissions/retry, logout and account isolation, mobile and no runtime errors');
} catch (error) {
  await page.screenshot({ path: 'tmp/offline/failure.png', fullPage: true }).catch(() => {});
  console.error('Offline fixture failed at URL', page.url(), 'page:', (await page.locator('body').innerText().catch(() => '')).slice(0, 1800));
  throw error;
} finally { await browser.close(); }
