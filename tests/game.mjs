// Run npm test after npx playwright install chromium. All saves are local to
// disposable browser contexts. KK_SHOTS may point at a directory for screenshots.
import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

// An optional draft URL exercises exactly the same entry and local saves.
const draft = process.env.KK_TEST_URL;
let browser, server;
before(async () => {
  if (!draft) server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

export async function game(t, { width = 844, height = 390, mobile = true, save, low = false } = {}) {
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 3 : 1,
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && /WebGL|Shader Error/i.test(m.text())) errors.push(m.text());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  if (save) await page.addInitScript(data => {
    if (!localStorage.getItem('kk-save-v0')) localStorage.setItem('kk-save-v0', JSON.stringify(data));
  }, save);
  const url = new URL(draft || server.resolvedUrls.local[0]);
  if (low) url.searchParams.set('lighting', 'low');
  await page.goto(url.href, { timeout: draft ? 45000 : 7000 });
  return page;
}

export async function shot(page, name) {
  if (!process.env.KK_SHOTS) return;
  await page.evaluate(() => Promise.allSettled(document.getAnimations()
    .filter(a => a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished)));
  await page.screenshot({ path: process.env.KK_SHOTS + '/' + name + '.png', scale: 'css' });
}

export async function enter(page, mobile = true) {
  const start = page.locator('.begin-btn');
  await start.waitFor();
  await hit(start);
  if (mobile) await start.tap();
  else await start.click();
  await page.waitForSelector('.intro', { state: 'detached' });
}

export async function hit(button) {
  await button.waitFor();
  const result = await button.evaluate(b => {
    const r = b.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    return { x, y, target: document.elementFromPoint(x, y)?.closest('button') === b,
      label: b.outerHTML.slice(0, 150), width: r.width, height: r.height };
  });
  assert.ok(result.target && result.width >= 44 && result.height >= 44, JSON.stringify(result));
  return { x: result.x, y: result.y };
}

export async function canvasHits(page) {
  const hits = await page.evaluate(() => [[.15, .7], [.82, .56], [.5, .5]].map(([x, y]) =>
    document.elementFromPoint(x * innerWidth, y * innerHeight)?.id));
  assert.deepEqual(hits, ['game', 'game', 'game']);
}

export async function kettle(page) {
  await page.evaluate(() => {
    const { player, structures } = window.__kk;
    player.position.copy(structures.avoid[0]);
    player.position.x -= 2.1;
    player.position.z -= 1.3;
  });
  const use = page.locator('.gather-btn').filter({ hasText: 'Use Kettle' });
  await use.waitFor();
  await use.evaluate(b => Promise.all(b.getAnimations().map(a => a.finished)));
  await hit(use);
  return use;
}

export async function touchDevice(page) {
  const cdp = await page.context().newCDPSession(page);
  return (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
}

// Use the documented playtest teleport only for travel. Prompts, crafting,
// placement, dialogue and consumption are driven through the real UI.
export async function approach(page, label) {
  await page.waitForFunction(() => !__kk.player.busy);
  await page.evaluate(label => {
    const { interactions, player, heightAt } = __kk;
    const items = [...interactions.items];
    const node = items.find(i => i.label() === label && !items.some(other =>
      other.priority > i.priority && other.position.distanceTo(i.position) <= other.range && other.label()));
    if (!node) throw Error('No world interaction for ' + label);
    const { x, z } = node.position;
    player.position.set(x, heightAt(x, z), z);
    if (label === 'Talk to the seagull' || label === 'Pour Seamint Tea') {
      player.position.x += 1.2;
      player.position.z -= 1.4;
    }
  }, label);
}

export async function use(page, label) {
  const prompt = page.locator('.gather-btn').filter({ hasText: label });
  await prompt.waitFor();
  await prompt.evaluate(b => Promise.all(b.getAnimations().map(a => a.finished)));
  await hit(prompt);
  await prompt.tap();
}

export async function tapItem(button) {
  await button.waitFor({ state: 'attached' });
  await button.evaluate(b => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await hit(button);
  await button.tap();
}

export async function dialogue(page, capture) {
  const bar = page.locator('.dialogue-speech');
  await page.waitForSelector('.dialogue:not(.hidden)');
  const lines = [];
  while (await page.evaluate(() => __kk.dialogue.isOpen)) {
    if (lines.length > 20) throw Error('Dialogue did not close');
    await page.waitForSelector('.dialogue-hint:not(.hidden)');
    lines.push(await page.locator('.dialogue-text').textContent());
    if (capture && lines.length === 1) await shot(page, capture);
    await bar.tap();
  }
  return lines;
}
