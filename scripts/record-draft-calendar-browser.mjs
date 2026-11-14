import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'America/Managua' });
const page = await context.newPage();
page.setDefaultTimeout(12000);
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:5173';
const errors = [], external = [];
page.on('pageerror', error => errors.push(error.message));
await context.route('**/*', route => {
  if (new URL(route.request().url()).origin === new URL(base).origin) return route.continue();
  external.push(route.request().url());
  return route.abort('blockedbyclient');
});
await page.clock.install({ time: new Date('2026-01-15T18:00:00Z') });
await mkdir('tmp/brand', { recursive: true });

const draftKey = kids => `clearmind:record-draft:demo:${kids ? 'demo-mateo' : 'demo-paula'}`;
const form = kids => page.getByRole('dialog', { name: kids ? 'Mi registro emocional diario' : 'Registro emocional diario', exact: true });
const completion = () => page.getByRole('dialog', { name: 'Un mensaje para vos', exact: true });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const content = {
  adult: { context: 'Borrador adulto ficticio', thought: 'Pude pensar en lo que pasó.', behavior: 'Lo conversé con alguien.', coping: 'Escribirlo con calma.', current: 'Ahora pude ponerlo en palabras.' },
  kids: { context: 'Borrador Kids ficticio', thought: 'Quería contar mi día.', behavior: 'Hablé con alguien que me cuida.', coping: 'Escribir y pedir compañía.', current: 'Ahora puedo seguir jugando.' },
};

async function visit(kids) {
  await page.goto(base + '/demo/' + (kids ? 'kids' : 'adultos'));
  await button(page, kids ? 'Contar cómo me siento' : 'Registrar una emoción').waitFor();
}
async function open(kids, resume = false) {
  await button(page, resume ? 'Continuar mi registro' : kids ? 'Contar cómo me siento' : 'Registrar una emoción').click();
  await form(kids).waitFor();
  return form(kids);
}
async function next(kids) { await button(form(kids), 'Continuar').click(); }
async function keep(kids) {
  await button(form(kids), 'Guardar y continuar después').click();
  await form(kids).waitFor({ state: 'hidden' });
  assert.equal(await completion().count(), 0, 'El borrador no es un registro terminado');
  await button(page, 'Continuar mi registro').waitFor();
}
async function rawDraft(kids) { return page.evaluate(key => localStorage.getItem(key), draftKey(kids)); }
async function waitDraftText(kids, text) {
  await page.waitForFunction(({ key, text }) => localStorage.getItem(key)?.includes(text), { key: draftKey(kids), text });
}
async function firstStep(kids) {
  const dialog = form(kids), values = content[kids ? 'kids' : 'adult'];
  await dialog.locator('#record-datetime').fill(kids ? '2026-01-09T09:15' : '2026-01-10T14:30');
  await dialog.locator('#record-context').fill(values.context);
  await button(dialog, kids ? 'Feliz' : 'Alegría').click();
  if (!kids) await button(dialog, 'Calma').click();
  await dialog.locator('#emotion-intensity').fill(kids ? '10' : '0');
  await next(kids);
  await dialog.locator('#record-associated_thought').fill(values.thought);
}
async function finish(kids, count) {
  await button(form(kids), kids ? 'Guardar en mi libro' : 'Guardar mi registro').click();
  await form(kids).waitFor({ state: 'hidden' });
  await completion().waitFor();
  assert.equal(await completion().locator('.emotion-support').count(), count);
  await button(completion(), 'Volver a mi espacio').click();
  assert.equal(await rawDraft(kids), null, 'El registro completo elimina su borrador');
  assert.equal(await button(page, 'Continuar mi registro').count(), 0);
}
async function nav(name) {
  if (await button(page, 'Abrir menú').isVisible()) await button(page, 'Abrir menú').click();
  await button(page, name).click();
}

try {
  await visit(false);
  await open(false); await firstStep(false);
  await keep(false); await page.reload();
  await open(false, true);
  assert.equal(await form(false).locator('#record-associated_thought').inputValue(), content.adult.thought);
  assert.equal(await form(false).locator('#record-behavior').inputValue(), '');
  await button(form(false), 'Cerrar').click(); await form(false).waitFor({ state: 'hidden' });

  await visit(true);
  assert.equal(await button(page, 'Continuar mi registro').count(), 0, 'Kids no recibe el borrador adulto');
  await open(true); await firstStep(true);
  await form(true).locator('#record-behavior').fill(content.kids.behavior); await next(true);
  await form(true).locator('#record-coping_strategy').fill(content.kids.coping);
  await keep(true); await page.reload(); await open(true, true);
  assert.equal(await form(true).locator('#record-coping_strategy').inputValue(), content.kids.coping);
  assert.equal(await form(true).locator('#record-current_feeling').inputValue(), '');
  await button(form(true), 'Cerrar').click(); await form(true).waitFor({ state: 'hidden' });

  await visit(false); await open(false, true);
  assert.equal(await form(false).locator('#record-associated_thought').inputValue(), content.adult.thought);
  await button(form(false), 'Atrás').click();
  assert.equal(await form(false).locator('#record-context').inputValue(), content.adult.context);
  assert.equal(await form(false).locator('#record-datetime').inputValue(), '2026-01-10T14:30');
  assert.equal(await form(false).locator('#emotion-intensity').inputValue(), '0');
  for (const emotion of ['Alegría', 'Calma']) assert.equal(await button(form(false), emotion).getAttribute('aria-pressed'), 'true');
  await next(false);
  await form(false).locator('#record-behavior').fill(content.adult.behavior); await next(false);
  await form(false).locator('#record-coping_strategy').fill(content.adult.coping);
  await form(false).locator('#record-current_feeling').fill(content.adult.current);
  await waitDraftText(false, content.adult.current);
  await page.reload(); await open(false, true);
  assert.equal(await form(false).locator('#record-coping_strategy').inputValue(), content.adult.coping);
  assert.equal(await form(false).locator('#record-current_feeling').inputValue(), content.adult.current);
  await page.screenshot({ path: 'tmp/brand/borrador-adulto-restaurado.png', fullPage: true });
  await finish(false, 2);
  const adult = await page.evaluate(text => JSON.parse(localStorage.getItem('clearmind:demo:v2')).entries.filter(entry => entry.context === text), content.adult.context);
  assert.equal(adult.length, 1); assert.equal(adult[0].intensity, 0); assert.deepEqual(adult[0].emotions, ['alegría', 'calma']);

  await visit(true); await open(true, true);
  assert.equal(await form(true).locator('#record-coping_strategy').inputValue(), content.kids.coping, 'El borrador Kids permanece aislado');
  await form(true).locator('#record-current_feeling').fill(content.kids.current);
  await finish(true, 1);
  console.log('PASS borradores: incompletos en pasos 2/3, guardado explícito y automático, recarga, campos/fecha/emojis/intensidad cero, aislamiento adulto/Kids y eliminación al finalizar');

  await visit(false); await open(false);
  await page.evaluate(key => {
    window.fixtureOriginalDraftSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Cuota ficticia de borrador', 'QuotaExceededError');
      return window.fixtureOriginalDraftSetItem.call(this, name, value);
    };
  }, draftKey(false));
  try {
    await form(false).locator('#record-context').fill('Texto ficticio conservado tras fallo de borrador.');
    await button(form(false), 'Guardar y continuar después').click();
    await form(false).getByRole('alert').filter({ hasText: /borrador|dispositivo/i }).first().waitFor();
    assert.equal(await form(false).isVisible(), true);
    assert.equal(await form(false).locator('#record-context').inputValue(), 'Texto ficticio conservado tras fallo de borrador.');
    assert.equal(await completion().count(), 0);
  } finally {
    await page.evaluate(() => { Storage.prototype.setItem = window.fixtureOriginalDraftSetItem; delete window.fixtureOriginalDraftSetItem; });
  }
  await keep(false); await open(false, true);
  assert.equal(await form(false).locator('#record-context').inputValue(), 'Texto ficticio conservado tras fallo de borrador.');
  await button(form(false), 'Descartar borrador').click();
  await button(form(false), 'Seguir escribiendo').click();
  assert.equal(await form(false).locator('#record-context').inputValue(), 'Texto ficticio conservado tras fallo de borrador.');
  await button(form(false), 'Descartar borrador').click(); await button(form(false), 'Sí, descartar').click();
  await form(false).waitFor({ state: 'hidden' });
  assert.equal(await rawDraft(false), null); assert.equal(await completion().count(), 0);
  console.log('PASS borradores: fallo local conserva formulario, reintento y descarte con confirmación');

  await page.evaluate(() => {
    const key = 'clearmind:demo:v2', data = JSON.parse(localStorage.getItem(key));
    const record = (id, patient_id, recorded_at, emotions, context, intensity = 5) => ({ id, patient_id, recorded_at, emotions, context, intensity, created_at: recorded_at, associated_thought: 'Pensamiento ficticio de calendario.', behavior: 'Respuesta ficticia.', coping_strategy: 'Estrategia ficticia.', current_feeling: 'Resultado ficticio.' });
    data.entries = data.entries.filter(entry => !['demo-paula', 'demo-mateo'].includes(entry.patient_id));
    data.entries.push(
      record('calendar-december', 'demo-paula', '2026-01-01T05:30:00Z', ['tristeza'], 'Momento ficticio del 31 de diciembre.'),
      record('calendar-january-first', 'demo-paula', '2026-01-01T06:30:00Z', ['alegría', 'calma'], 'Primer momento ficticio del 1 de enero.', 0),
      record('calendar-january-night', 'demo-paula', '2026-01-02T05:30:00Z', ['miedo'], 'Segundo momento ficticio del 1 de enero.'),
      record('calendar-january-second', 'demo-paula', '2026-01-02T06:30:00Z', ['enojo'], 'Momento ficticio del 2 de enero.'),
      record('calendar-kids', 'demo-mateo', '2026-01-01T14:00:00Z', ['alegría', 'esperanza'], 'Página ficticia de Kids del 1 de enero.'),
    );
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload(); await nav('Mi calendario emocional');
  await page.getByRole('heading', { name: 'Mi calendario emocional.', exact: true }).waitFor();
  const calendar = page.locator('.emotion-calendar');
  await calendar.locator('[data-calendar-month="2026-01"]').waitFor();
  const firstDay = calendar.locator('button[data-calendar-day="2026-01-01"]');
  for (const emotion of ['Alegría', 'Calma', 'Miedo']) assert.ok((await firstDay.getAttribute('aria-label')).includes(emotion));
  assert.equal(await firstDay.locator('.emotion-calendar-day-emojis>span').count(), 2);
  assert.ok((await firstDay.textContent()).includes('+1'));
  await firstDay.click();
  const details = page.locator('.emotion-calendar-details[data-selected-day="2026-01-01"]');
  assert.equal(await details.locator('.journal-card').count(), 2, 'Agrupa por día local, sin mezclar el 2 de enero');
  const firstRecord = details.locator('[data-record-id="calendar-january-first"]');
  await firstRecord.locator('summary').click();
  await firstRecord.getByText('Pensamiento ficticio de calendario.', { exact: true }).waitFor();
  await firstRecord.getByText('Intensidad 0/10', { exact: true }).waitFor();
  assert.equal(await details.locator('[data-record-id="calendar-january-night"]').count(), 1);
  await calendar.locator('button[data-calendar-day="2026-01-05"]').click();
  await page.getByText('Este día todavía no tiene registros.', { exact: true }).waitFor();
  await button(calendar, 'Mes anterior').click();
  await calendar.locator('[data-calendar-month="2025-12"]').waitFor();
  const lastDay = calendar.locator('button[data-calendar-day="2025-12-31"]');
  assert.ok((await lastDay.textContent()).includes('😔'));
  await lastDay.click();
  assert.equal(await page.locator('.emotion-calendar-details[data-selected-day="2025-12-31"] .journal-card').count(), 1);
  await button(calendar, 'Mes siguiente').click(); await calendar.locator('[data-calendar-month="2026-01"]').waitFor();
  await button(calendar, 'Hoy').click();
  const today = calendar.locator('button[data-calendar-day="2026-01-15"]');
  assert.equal(await today.getAttribute('aria-current'), 'date'); assert.equal(await today.getAttribute('aria-pressed'), 'true');
  await firstDay.click(); await page.screenshot({ path: 'tmp/brand/calendario-adulto.png', fullPage: true });
  console.log('PASS calendario: emojis, varios registros, detalle completo, intensidad cero, día vacío, cruce de año y agrupación America/Managua');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.equal(await calendar.evaluate(element => element.scrollWidth > element.clientWidth), false);
  await page.screenshot({ path: 'tmp/brand/calendario-adulto-mobile.png', fullPage: true });
  await visit(true); await nav('Mi calendario emocional');
  const kidsCalendar = page.locator('.emotion-calendar');
  const kidsDay = kidsCalendar.locator('button[data-calendar-day="2026-01-01"]');
  for (const emoji of ['😊', '🌱']) assert.ok((await kidsDay.textContent()).includes(emoji));
  await kidsDay.click();
  const kidsDetails = page.locator('.emotion-calendar-details[data-selected-day="2026-01-01"]');
  assert.equal(await kidsDetails.locator('.journal-card').count(), 1);
  await kidsDetails.getByRole('heading', { name: 'Feliz + Con ilusión', exact: true }).waitFor();
  await kidsCalendar.locator('button[data-calendar-day="2026-01-05"]').click();
  await page.getByText('Todavía no hay una página para este día.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await kidsDay.click(); await page.screenshot({ path: 'tmp/brand/calendario-kids-mobile.png', fullPage: true });
  await open(true); await form(true).locator('#record-context').fill('Un borrador ficticio desde el móvil.');
  await button(form(true), 'Feliz').click(); await keep(true); await page.reload(); await open(true, true);
  assert.equal(await form(true).locator('#record-context').inputValue(), 'Un borrador ficticio desde el móvil.');
  assert.equal(await form(true).evaluate(dialog => dialog.scrollWidth > dialog.clientWidth), false);
  await page.screenshot({ path: 'tmp/brand/borrador-kids-mobile.png', fullPage: true });
  assert.deepEqual(errors, []); assert.deepEqual(external, [], 'La prueba no debe acceder a servicios remotos');
  console.log('PASS móvil y Kids: calendario, registros por cuenta, etiquetas adaptadas y borrador sin desbordamientos ni errores');
} finally {
  await browser.close();
}
