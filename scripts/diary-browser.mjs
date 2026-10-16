import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'America/Managua' });
const page = await context.newPage();
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:5173';
const errors = []; page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(12000);
await mkdir('tmp/brand', { recursive: true });
const text = 'Hoy pude poner en palabras lo que me cuesta decir.\nMe gustaría hablar de esto en nuestra próxima sesión.';
const click = name => page.getByRole('button', { name, exact: true }).click();
async function menu(name) {
  if (await page.getByRole('button', { name: 'Abrir menú', exact: true }).isVisible()) await click('Abrir menú');
  await click(name);
}
try {
  await page.goto(base + '/demo/adultos');
  await click('Escribir en mi diario terapéutico');
  assert.equal(await page.getByRole('button', { name: 'Guardar en mi diario terapéutico', exact: true }).isDisabled(), true);
  await page.locator('#diary-title').fill('Un día para hablar'); await page.locator('#diary-content').fill(text);
  // A failed save must retain the patient's words.
  await page.evaluate(() => { Storage.prototype.setItem = function () { throw new Error('Storage unavailable'); }; });
  await click('Guardar en mi diario terapéutico'); await page.getByRole('alert').filter({ hasText: 'Tu texto sigue aquí' }).waitFor();
  assert.equal(await page.locator('#diary-content').inputValue(), text);
  await page.reload(); await menu('Mi diario terapéutico');
  await page.locator('#diary-title').fill('Un día para hablar'); await page.locator('#diary-content').fill(text);
  await click('Guardar en mi diario terapéutico'); await page.getByText('Tu página quedó guardada. Tu psicóloga podrá leerla.', { exact: true }).waitFor();
  await page.reload(); await menu('Mi diario terapéutico');
  assert.equal(await page.locator('.diary-content').innerText(), text);
  await page.screenshot({ path: 'tmp/brand/diario-adulto.png', fullPage: true });
  await page.goto(base + '/demo/kids'); await menu('Mi diario terapéutico');
  assert.equal(await page.locator('.diary-entry').count(), 0);
  await page.getByText('Tu psicóloga puede leer lo que guardás aquí para conocerte y acompañarte mejor.', { exact: true }).waitFor();
  await page.locator('#diary-content').fill('Hoy jugué con mis amigos.\nQuiero contar cómo me sentí.');
  await click('Guardar en mi diario terapéutico'); await page.locator('.diary-entry').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: 'tmp/brand/diario-kids-mobile.png', fullPage: true });
  await menu('Cambiar contraseña');
  await page.locator('#personal-password').fill('Contraseña ficticia 2026'); await page.locator('#personal-confirmation').fill('Contraseña ficticia 2026');
  await click('Guardar mi contraseña'); await page.getByText('Cambio simulado. La demo no cambia ni guarda contraseñas.', { exact: true }).waitFor();
  assert.equal((await page.evaluate(() => localStorage.getItem('clearmind:demo:v2'))).includes('Contraseña ficticia'), false);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/demo/psicologa'); await menu('Diarios terapéuticos');
  assert.equal(await page.locator('.diary-entry').count(), 2);
  await click('Kids'); assert.equal(await page.locator('.diary-entry').count(), 1);
  await click('Todos'); await page.getByLabel('Buscar diarios terapéuticos por paciente').fill('paula');
  assert.equal(await page.locator('.diary-content').innerText(), text);
  await page.screenshot({ path: 'tmp/brand/diarios-psicologa.png', fullPage: true });
  await menu('Mis pacientes'); await page.getByRole('button', { name: 'Paula Méndez Ver proceso personal' }).click();
  await page.getByRole('dialog').getByText(text, { exact: true }).waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('clearmind:demo:v2'));
    data.patients.find(patient => patient.id === 'demo-paula').status = 'paused';
    localStorage.setItem('clearmind:demo:v2', JSON.stringify(data));
  });
  await page.goto(base + '/demo/adultos'); await menu('Mi diario terapéutico');
  assert.equal(await page.locator('#diary-content').isDisabled(), true);
  assert.equal(await page.locator('.diary-entry').count(), 1);
  assert.deepEqual(errors, []);
  console.log('PASS diaries: adult/Kids free writing, failure retains text, persistence/newlines, own history, optional title, shared professional list/detail/search/program filter, pause, mobile, demo password and no runtime errors');
} finally { await browser.close(); }
