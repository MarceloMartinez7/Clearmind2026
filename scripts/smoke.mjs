import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { emotionFor } from '../src/features/workspace/recordModel.js';
import { emotionMessages } from '../src/features/workspace/emotionMessages.js';
const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'America/Managua' });
const page = await context.newPage();
const errors = []; page.on('pageerror', error => errors.push(error.message));
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:5173';
page.setDefaultTimeout(12000);
await mkdir('tmp/brand', { recursive: true });
const unique = `Registro completo ${Date.now()}`;
const content = { context: unique, associated_thought: 'Pensé que podía pedir ayuda.', behavior: 'Hablé con alguien de confianza.', coping_strategy: 'Escribir lo que siento.', current_feeling: 'Ahora me siento acompañado.' };
const click = (name) => page.getByRole('button', { name, exact: true }).click();
const completion = () => page.getByRole('dialog', { name: 'Un mensaje para vos', exact: true });
async function finishMessage(kids, selected) {
  const message = completion(); await message.waitFor();
  assert.equal(await message.locator('.emotion-support').count(), selected.length);
  for (const [index, id] of selected.entries()) {
    const support = message.locator('.emotion-support').nth(index), emotion = emotionFor(id);
    await support.getByText(kids ? emotion.kids : emotion.label, { exact: true }).waitFor();
    await support.getByText(emotionMessages[id][kids ? 'kids' : 'adult'], { exact: true }).waitFor();
    assert.ok((await support.textContent()).includes(emotion.emoji));
  }
  await message.getByRole('button', { name: 'Volver a mi espacio', exact: true }).click();
  await message.waitFor({ state: 'hidden' });
}
async function saveEmotion(kids, intensity) {
  await click(kids ? 'Contar cómo me siento' : 'Registrar una emoción');
  const dialog = page.getByRole('dialog', { name: kids ? 'Mi registro emocional diario' : 'Registro emocional diario', exact: true });
  assert.equal(await dialog.getByRole('button', { name: 'Continuar', exact: true }).isDisabled(), true);
  await dialog.locator('#record-datetime').fill('2026-01-10T14:30');
  await dialog.locator('#record-context').fill(content.context + (kids ? ' Kids' : ''));
  await dialog.getByRole('button', { name: kids ? 'Feliz' : 'Alegría', exact: true }).click();
  await dialog.getByRole('button', { name: kids ? 'Tranquilo' : 'Calma', exact: true }).click();
  assert.equal(await dialog.getByRole('button', { name: kids ? 'Con miedo' : 'Miedo', exact: true }).isDisabled(), true);
  await dialog.locator('#emotion-intensity').fill(String(intensity));
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.locator('#record-associated_thought').fill(content.associated_thought);
  await dialog.locator('#record-behavior').fill(content.behavior);
  await dialog.getByRole('button', { name: 'Atrás', exact: true }).click();
  assert.equal(await dialog.locator('#record-context').inputValue(), content.context + (kids ? ' Kids' : ''));
  assert.equal(await dialog.locator('#emotion-intensity').inputValue(), String(intensity));
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  assert.equal(await dialog.locator('#record-associated_thought').inputValue(), content.associated_thought);
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.locator('#record-coping_strategy').fill(content.coping_strategy);
  await dialog.locator('#record-current_feeling').fill(content.current_feeling);
  await dialog.getByRole('button', { name: kids ? 'Guardar en mi libro' : 'Guardar mi registro', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await finishMessage(kids, ['alegría', 'calma']);
  const stored = await page.evaluate((text) => JSON.parse(localStorage.getItem('clearmind:demo:v2')).entries.find((entry) => entry.context === text), content.context + (kids ? ' Kids' : ''));
  assert.equal(stored.intensity, intensity); assert.deepEqual(stored.emotions, ['alegría','calma']);
  assert.equal(stored.recorded_at, '2026-01-10T20:30:00.000Z');
  for (const key of Object.keys(content).filter((key) => key !== 'context')) assert.equal(stored[key], content[key]);
  assert.equal('shared' in stored, false);
}
async function cancelledAndFailedSave() {
  const dialog = page.getByRole('dialog', { name: 'Registro emocional diario', exact: true });
  const count = await page.evaluate(() => JSON.parse(localStorage.getItem('clearmind:demo:v2')).entries.length);
  await click('Registrar una emoción');
  await dialog.locator('#record-context').fill('Un registro ficticio que decido cancelar.');
  await dialog.getByRole('button', { name: 'Otra emoción', exact: true }).click();
  await dialog.getByRole('button', { name: 'Descartar borrador', exact: true }).click();
  await dialog.getByRole('button', { name: 'Sí, descartar', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await completion().count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('clearmind:demo:v2')).entries.length), count);
  const retryContext = `Registro ficticio tras reintento ${Date.now()}`;
  await click('Registrar una emoción');
  await dialog.locator('#record-context').fill(retryContext);
  await dialog.getByRole('button', { name: 'Otra emoción', exact: true }).click();
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.locator('#record-associated_thought').fill(content.associated_thought);
  await dialog.locator('#record-behavior').fill(content.behavior);
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.locator('#record-coping_strategy').fill(content.coping_strategy);
  await dialog.locator('#record-current_feeling').fill(content.current_feeling);
  await page.evaluate(() => {
    window.fixtureOriginalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'clearmind:demo:v2') throw new Error('Almacenamiento ficticio no disponible');
      return window.fixtureOriginalSetItem.call(this, key, value);
    };
  });
  try {
    await dialog.getByRole('button', { name: 'Guardar mi registro', exact: true }).click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await completion().count(), 0);
    assert.equal(await dialog.locator('#record-coping_strategy').inputValue(), content.coping_strategy);
    assert.equal(await dialog.locator('#record-current_feeling').inputValue(), content.current_feeling);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('clearmind:demo:v2')).entries.length), count);
  } finally {
    await page.evaluate(() => { Storage.prototype.setItem = window.fixtureOriginalSetItem; delete window.fixtureOriginalSetItem; });
  }
  await dialog.getByRole('button', { name: 'Atrás', exact: true }).click();
  assert.equal(await dialog.locator('#record-associated_thought').inputValue(), content.associated_thought);
  assert.equal(await dialog.locator('#record-behavior').inputValue(), content.behavior);
  await dialog.getByRole('button', { name: 'Atrás', exact: true }).click();
  assert.equal(await dialog.locator('#record-context').inputValue(), retryContext);
  assert.equal(await dialog.getByRole('button', { name: 'Otra emoción', exact: true }).getAttribute('aria-pressed'), 'true');
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar mi registro', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await finishMessage(false, ['otra']);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('clearmind:demo:v2')).entries.length), count + 1);
  console.log('PASS frase de apoyo: cancelación y fallo sin mensaje, campos conservados y reintento con Otra emoción');
}
try {
  await page.goto(base); await page.getByRole('heading', { name: 'Tu bienestar empieza por escucharte.' }).waitFor();
  await page.goto(base + '/clearmind'); await page.waitForURL('**/login');
  await page.goto(base + '/demo/adultos'); await saveEmotion(false, 0); await cancelledAndFailedSave(); await page.reload();
  await click('Mis registros emocionales');
  const card = page.locator('.journal-card').filter({ hasText: unique });
  await card.locator('summary').click();
  for (const value of Object.values(content)) await card.getByText(value, { exact: true }).first().waitFor();
  await card.getByText('Intensidad 0/10', { exact: true }).waitFor();
  await page.getByLabel('Filtrar mis registros por emoción').selectOption('calma');
  assert.equal(await card.count(),1);
  console.log('PASS adulto: todos los campos, mensajes para las dos emociones, intensidad 0, fecha elegida, persistencia y filtro por segunda emoción');
  await page.goto(base + '/demo/psicologa'); await click('Registros emocionales');
  const professionalCard = page.locator('.journal-card').filter({ hasText: unique });
  await professionalCard.locator('summary').click();
  for (const value of Object.values(content)) await professionalCard.getByText(value, { exact: true }).first().waitFor();
  await page.getByLabel('Filtrar emoción', { exact: true }).selectOption('calma'); assert.equal(await professionalCard.count(),1);
  console.log('PASS psicóloga: registro completo y filtro por segunda emoción');
  await click('Mis pacientes'); await page.getByRole('textbox', { name: 'Buscar paciente', exact: true }).fill('mateo'); assert.equal(await page.locator('tbody tr').count(),1);
  await click('Adultos'); assert.equal(await page.locator('tbody tr').count(),0);
  await click('Todos'); await page.getByRole('textbox', { name: 'Buscar paciente', exact: true }).fill('paula');
  await page.getByRole('button', { name: 'Paula Méndez Ver proceso personal' }).click();
  await page.locator('#professional-note').fill('Observación ficticia de seguimiento'); await click('Guardar nota');
  await page.getByText('Observación ficticia de seguimiento', { exact: true }).waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await click('Agendar sesión'); const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate()+1);
  await page.locator('#session-date').fill(`${tomorrow.getFullYear()}-${String(tomorrow.getMonth()+1).padStart(2,'0')}-${String(tomorrow.getDate()).padStart(2,'0')}`);
  await page.locator('#session-time').fill('16:00'); await click('Confirmar sesión'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await click('Mi agenda'); await click('Día siguiente'); await page.locator('.appointment-time').filter({ hasText: '16:00' }).waitFor();
  console.log('PASS módulos adicionales: pacientes, notas y agenda de demo');
  await page.goto(base + '/demo/kids'); await saveEmotion(true,10); await click('Mis registros emocionales');
  const kidsCard = page.locator('.journal-card').filter({ hasText: unique + ' Kids' }); await kidsCard.locator('summary').click(); await kidsCard.getByText('Intensidad 10/10', { exact: true }).waitFor();
  await page.screenshot({ path:'tmp/brand/registro-kids.png',fullPage:true });
  console.log('PASS Kids: mismo registro completo, mensajes adaptados para dos emociones e intensidad 10');
  for (const route of ['/','/demo/psicologa','/demo/adultos','/demo/kids']) {
    await page.setViewportSize({ width:390,height:844 }); await page.goto(base+route); await page.locator('h1').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, route+' desborda');
    if (route!=='/') { await click('Abrir menú'); await page.locator('.sidebar').getByRole('button',{name:'Cerrar menú',exact:true}).click(); await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right<=0); }
    await page.screenshot({path:'tmp/brand/registro-mobile-'+(route.split('/').pop() || 'landing')+'.png',fullPage:true});
  }
  await click('Contar cómo me siento');
  await page.getByRole('dialog').locator('#record-context').fill('Situación ficticia de prueba en móvil.');
  await page.getByRole('dialog').getByRole('button',{name:'Feliz',exact:true}).click();
  assert.equal(await page.evaluate(() => document.querySelector('dialog').scrollWidth > document.querySelector('dialog').clientWidth),false);
  await page.screenshot({path:'tmp/brand/registro-form-mobile.png',fullPage:true});
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS móvil: páginas, menú y formulario sin desbordamientos ni errores');
} finally { await browser.close(); }
