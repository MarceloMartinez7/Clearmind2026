import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:5173';
const origin = new URL(base).origin;
const context = await browser.newContext({ timezoneId: 'America/Managua' });
const page = await context.newPage();
const errors = [];
const blockedExternalRequests = [];
page.on('pageerror', error => errors.push(error.message));
await context.route('**/*', route => {
  if (new URL(route.request().url()).origin === origin) return route.continue();
  blockedExternalRequests.push(new URL(route.request().url()).origin);
  return route.abort('blockedbyclient');
});
await page.route(origin + '/draft-storage-fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Prueba local de borradores</title>' }));

const ownerA = 'record-draft-fixture-a';
const ownerB = 'record-draft-fixture-b';
const fixture = {
  version: 1, updatedAt: '2026-11-13T18:00:00Z',
  draft: { step: 2, recordedAt: '2026-11-13T12:00', selected: ['calma', 'alegría'], intensity: 0, values: { context: 'Situación ficticia de la cuenta A.', associated_thought: 'Pensamiento ficticio.', behavior: '', coping_strategy: '', current_feeling: '' } },
};

try {
  await page.goto(origin + '/draft-storage-fixture');
  await page.evaluate(async () => { window.fixtureStorage = await import('/src/offline/storage.js'); });
  const initial = await page.evaluate(async ({ ownerA, fixture }) => {
    const storage = window.fixtureStorage;
    await storage.rememberProfile({ id: ownerA, full_name: 'Paciente ficticio A', role: 'patient' });
    const before = await storage.readRecordDraft(ownerA);
    await storage.writeRecordDraft(ownerA, fixture);
    return { before: before ?? null, after: await storage.readRecordDraft(ownerA) };
  }, { ownerA, fixture });
  assert.equal(initial.before, null);
  assert.deepEqual(initial.after, fixture);

  const signedOut = await page.evaluate(async ownerA => {
    const storage = window.fixtureStorage;
    await storage.forgetSession(ownerA);
    let denied = false;
    try { await storage.readRecordDraft(ownerA); } catch { denied = true; }
    return { active: await storage.readState('active') ?? null, preserved: await storage.readState(`record-draft:${ownerA}`), denied };
  }, ownerA);
  assert.equal(signedOut.active, null);
  assert.deepEqual(signedOut.preserved, fixture);
  assert.equal(signedOut.denied, true);

  const switched = await page.evaluate(async ({ ownerA, ownerB }) => {
    const storage = window.fixtureStorage;
    await storage.rememberProfile({ id: ownerB, full_name: 'Paciente ficticio B', role: 'patient' });
    const denied = [];
    for (const operation of [() => storage.readRecordDraft(ownerA), () => storage.writeRecordDraft(ownerA, { overwritten: true }), () => storage.removeRecordDraft(ownerA)]) {
      try { await operation(); denied.push(false); } catch { denied.push(true); }
    }
    return { denied, ownDraft: await storage.readRecordDraft(ownerB) ?? null, original: await storage.readState(`record-draft:${ownerA}`) };
  }, { ownerA, ownerB });
  assert.deepEqual(switched.denied, [true, true, true]);
  assert.equal(switched.ownDraft, null);
  assert.deepEqual(switched.original, fixture);

  const restored = await page.evaluate(async ownerA => {
    await window.fixtureStorage.rememberProfile({ id: ownerA, full_name: 'Paciente ficticio A', role: 'patient' });
    return window.fixtureStorage.readRecordDraft(ownerA);
  }, ownerA);
  assert.deepEqual(restored, fixture);
  await page.reload();
  const afterReload = await page.evaluate(async ownerA => {
    window.fixtureStorage = await import('/src/offline/storage.js');
    return window.fixtureStorage.readRecordDraft(ownerA);
  }, ownerA);
  assert.deepEqual(afterReload, fixture);

  const quota = await page.evaluate(async ({ ownerA, fixture }) => {
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (this.name === 'state' && value?.key === `record-draft:${ownerA}`) throw new DOMException('Cuota ficticia de borradores', 'QuotaExceededError');
      return originalPut.call(this, value, ...args);
    };
    let rejected = false;
    try { await window.fixtureStorage.writeRecordDraft(ownerA, { ...fixture, draft: { ...fixture.draft, values: { ...fixture.draft.values, context: 'Cambio que no debe reemplazar el borrador anterior.' } } }); }
    catch { rejected = true; }
    finally { IDBObjectStore.prototype.put = originalPut; }
    return { rejected, preserved: await window.fixtureStorage.readRecordDraft(ownerA) };
  }, { ownerA, fixture });
  assert.equal(quota.rejected, true);
  assert.deepEqual(quota.preserved, fixture);

  const removed = await page.evaluate(async ownerA => {
    await window.fixtureStorage.removeRecordDraft(ownerA);
    return await window.fixtureStorage.readRecordDraft(ownerA) ?? null;
  }, ownerA);
  assert.equal(removed, null);
  assert.deepEqual(errors, [], 'No debe haber excepciones globales durante un error de almacenamiento controlado.');
  assert.deepEqual(blockedExternalRequests, [], 'Esta prueba sólo debe solicitar archivos locales.');
  console.log('PASS borradores IndexedDB: escritura y recarga, conservación al cerrar sesión, aislamiento de cuentas, reingreso, cuota con valor anterior intacto, eliminación y ningún acceso remoto');
} finally {
  await browser.close();
}
