import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:4173';
const key = 'clearmind:pwa-install-dismissed-until';
const errors = [];
await mkdir('tmp/pwa', { recursive: true });

async function open(options = {}, setup) {
  const context = await browser.newContext(options);
  // Use controlled browser events to check every outcome without installing
  // anything on the machine. Real manifest/SW readiness is checked separately.
  await context.addInitScript(() => {
    window.addEventListener('beforeinstallprompt', (event) => {
      if (event.isTrusted) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    });
  });
  if (setup) await context.addInitScript(setup);
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install();
  await page.goto(`${base}/demo/adultos`);
  await page.getByRole('button', { name: 'Registrar una emoción', exact: true }).waitFor();
  await page.clock.fastForward(6500);
  return { page, context };
}

async function offer(page, outcome = 'accepted') {
  return page.evaluate((result) => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    window.installCalls = 0;
    event.prompt = async () => {
      window.installCalls += 1;
      if (result === 'error') throw new Error('Installation unavailable');
    };
    event.userChoice = Promise.resolve({ outcome: result });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }, outcome);
}

try {
  const { page, context } = await open({ viewport: { width: 1440, height: 1000 } });
  const banner = page.getByRole('complementary', { name: 'Llevá ClearMind con vos' });
  assert.equal(await banner.count(), 0, 'No install button without browser support');
  assert.equal(await offer(page), true);
  await banner.waitFor();
  await page.screenshot({ path: 'tmp/pwa/desktop.png' });
  await page.getByRole('button', { name: 'Instalar ClearMind', exact: true }).click();
  await banner.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.installCalls), 1);

  await offer(page, 'dismissed');
  await page.getByRole('button', { name: 'Instalar ClearMind', exact: true }).click();
  await banner.waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate((storageKey) => Number(localStorage.getItem(storageKey)) > Date.now(), key));
  await page.reload();
  await page.getByRole('button', { name: 'Registrar una emoción', exact: true }).waitFor();
  await offer(page);
  await page.clock.fastForward(6500);
  assert.equal(await banner.count(), 0, 'Dismissal survives reload');

  const other = await context.newPage();
  await other.goto(`${base}/demo/adultos`);
  await other.evaluate((storageKey) => localStorage.removeItem(storageKey), key);
  await offer(page);
  await banner.waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await banner.waitFor({ state: 'hidden' });
  await offer(page);
  assert.equal(await banner.count(), 0, 'Installed app stays hidden');

  const manifest = await (await page.request.get(`${base}/manifest.webmanifest`)).json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.scope, '/');
  for (const size of ['192x192', '512x512']) assert.ok(manifest.icons.some((icon) => icon.sizes === size));
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    const dimensions = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, icon.src);
    assert.equal(dimensions, icon.sizes);
  }
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    if (!registration.active) throw new Error('Service worker is not active');
  });
  const cdp = await context.newCDPSession(page);
  const installability = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installability.installabilityErrors.filter((error) => error.errorId !== 'in-incognito'), []);
  await context.close();

  // Playwright's isolated contexts are private browsing. Check the real
  // installability result again with a dedicated, regular browser profile.
  const regular = await chromium.launchPersistentContext('tmp/pwa/installability-profile', { channel: 'msedge', headless: true });
  try {
    const regularPage = regular.pages()[0];
    await regularPage.goto(`${base}/demo/adultos`);
    await regularPage.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    const regularCdp = await regular.newCDPSession(regularPage);
    const actual = await regularCdp.send('Page.getInstallabilityErrors');
    assert.deepEqual(actual.installabilityErrors, [], 'Chromium installability criteria outside private browsing');
  } finally {
    await regular.close();
  }

  const mobile = await open({ viewport: { width: 390, height: 844 } });
  await offer(mobile.page);
  await mobile.page.getByRole('button', { name: 'Instalar ClearMind', exact: true }).waitFor();
  await mobile.page.screenshot({ path: 'tmp/pwa/mobile.png' });
  const bounds = await mobile.page.locator('.install-prompt').boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
  await mobile.page.getByRole('button', { name: 'Ahora no', exact: true }).click();
  await mobile.page.locator('.install-prompt').waitFor({ state: 'hidden' });
  await mobile.context.close();

  const failed = await open();
  await offer(failed.page, 'error');
  await failed.page.getByRole('button', { name: 'Instalar ClearMind', exact: true }).click();
  await failed.page.getByRole('status').filter({ hasText: 'No se pudo abrir la instalación' }).waitFor();
  assert.equal(await failed.page.getByRole('button', { name: 'Instalar ClearMind', exact: true }).count(), 0);
  await failed.context.close();

  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
  const iphone = await open({ userAgent: safari, viewport: { width: 390, height: 844 } });
  await iphone.page.getByRole('button', { name: 'Cómo instalar', exact: true }).click();
  await iphone.page.getByText('Agregar a pantalla de inicio', { exact: true }).waitFor();
  await iphone.page.screenshot({ path: 'tmp/pwa/ios-instructions.png' });
  await iphone.context.close();

  const standalone = await open({ userAgent: safari }, () => {
    Object.defineProperty(navigator, 'standalone', { value: true });
  });
  await offer(standalone.page);
  assert.equal(await standalone.page.locator('.install-prompt').count(), 0);
  await standalone.context.close();

  const blockedStorage = await open({}, () => {
    Storage.prototype.setItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
    Storage.prototype.getItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
  });
  await offer(blockedStorage.page);
  await blockedStorage.page.getByRole('button', { name: 'Ahora no', exact: true }).click();
  await blockedStorage.page.locator('.install-prompt').waitFor({ state: 'hidden' });
  await blockedStorage.context.close();

  assert.deepEqual(errors, []);
  console.log('PWA: manifest, icons, active SW, Chromium installability, install/dismiss/error, cooldown, mobile, iOS guidance, standalone and blocked storage passed.');
} finally {
  await browser.close();
}
