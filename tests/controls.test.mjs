import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, enter, hit, canvasHits, kettle, shot, touchDevice, approach, use } from './game.mjs';

async function atSea(page) {
  await page.evaluate(() => __kk.player.position.set(0, 0, 110));
  await page.waitForFunction(() => __kk.player.swimming);
}

async function checkStopped(page) {
  const location = () => page.evaluate(() => [__kk.player.position.x, __kk.player.position.z, __kk.rig.yaw]);
  await page.waitForSelector('.joystick.active', { state: 'detached' });
  const atRest = await location();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  assert.deepEqual(await location(), atRest);
}

test('phone entry, two thumbs, interrupted gestures, land and water controls', async t => {
  const page = await game(t);
  const touch = await touchDevice(page);
  await page.keyboard.press('Tab');
  await page.waitForSelector('.begin-btn');
  assert.equal(await page.locator('.satchel.hidden').count(), 1);
  await shot(page, 'phone-entry');
  await enter(page);
  await canvasHits(page);
  await shot(page, 'phone-land');
  const jump = page.getByRole('button', { name: 'Jump' });
  const jumpPoint = { id: 2, ...await hit(jump) };
  await hit(page.locator('.satchel-btn'));
  await hit(page.locator('.icon-btn'));
  await page.locator('.icon-btn').tap();
  assert.equal(await page.evaluate(() => __kk.store.get().muted), true);
  assert.equal(await page.evaluate(() => {
    const jump = document.querySelector('.jump-btn').getBoundingClientRect();
    const bag = document.querySelector('.satchel-btn').getBoundingClientRect();
    return document.elementFromPoint((jump.right + bag.left) / 2, jump.top + 20)?.id;
  }), 'game');
  await jump.tap();
  await page.waitForFunction(() => __kk.player.airborne);
  const origin = await page.evaluate(() => [__kk.player.position.z, __kk.rig.yaw]);
  const stick = { id: 1, x: 110, y: 265 };
  const forward = { ...stick, y: 200 };
  const look = { id: 2, x: 635, y: 215 };
  await touch('touchStart', stick, look);
  await touch('touchMove', forward, { ...look, x: 720 });
  await page.waitForFunction(([z, yaw]) => Math.abs(__kk.player.position.z - z) > .2 && Math.abs(__kk.rig.yaw - yaw) > .15, origin);
  await touch('touchCancel');
  await checkStopped(page);
  await page.waitForFunction(() => !__kk.player.airborne);

  await touch('touchStart', stick, jumpPoint);
  await touch('touchMove', forward, jumpPoint);
  await page.waitForFunction(() => __kk.player.airborne && __kk.player.moving > .2);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await checkStopped(page);
  await touch('touchEnd');
  await page.waitForFunction(() => !__kk.player.airborne);

  await atSea(page);
  const down = { id: 2, ...await hit(page.getByRole('button', { name: 'Dive' })) };
  const up = { id: 2, ...await hit(page.getByRole('button', { name: 'Surface' })) };
  await touch('touchStart', stick, down);
  await touch('touchMove', forward, down);
  await page.waitForFunction(() => __kk.player.submerge > 1.8 && __kk.player.moving > .2);
  await shot(page, 'phone-dive');
  await touch('touchCancel');
  await checkStopped(page);
  await touch('touchStart', up);
  const [depth, time] = await page.evaluate(() => [__kk.player.submerge, __kk.sky.time]);
  await page.waitForFunction(d => __kk.player.submerge < d - .4, depth);
  const rate = await page.evaluate(([d, time]) =>
    (d - __kk.player.submerge) / ((__kk.sky.time - time) * 360), [depth, time]);
  assert.ok(rate > 2, 'holding Surface beats passive buoyancy');
  await touch('touchEnd');
  await page.waitForFunction(() => __kk.player.submerge === 0);

  // Drop capture without lifting the finger. A subsequent move must not rearm Dive.
  await page.evaluate(() => document.querySelector('.dive-btn').addEventListener('pointerdown', e => {
    window.diveId = e.pointerId;
  }, { once: true }));
  await touch('touchStart', stick, down);
  await touch('touchMove', forward, { ...down, x: down.x - 12 });
  await page.waitForFunction(() => __kk.player.submerge > .6);
  await page.evaluate(() => document.querySelector('.dive-btn').releasePointerCapture(window.diveId));
  await touch('touchMove', forward, { ...down, x: down.x - 25 });
  await page.waitForFunction(() => __kk.player.submerge === 0);
  assert.equal(await page.locator('.joystick.active').count(), 1);
  assert.ok(await page.evaluate(() => __kk.player.moving > .5));
  await touch('touchEnd');
  await touch('touchStart', stick, down);
  await touch('touchMove', forward, down);
  await page.waitForFunction(() => __kk.player.submerge > .6);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await checkStopped(page);
  await page.waitForFunction(() => __kk.player.submerge === 0);
  await touch('touchEnd');
  await touch('touchStart', stick, look);
  await touch('touchMove', forward, { ...look, x: 710 });
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await checkStopped(page);
  await touch('touchEnd');
  await page.reload();
  await enter(page);
  assert.equal(await page.evaluate(() => __kk.store.get().muted), true);
  await canvasHits(page);
  await hit(jump);
});

test('boarding hides the water controls until the player goes overboard', async t => {
  const page = await game(t, { save: { boat: { stage: 2, x: 0, z: 110, heading: 0 }, muted: true } });
  await enter(page);
  await approach(page, 'Board the boat');
  // Board from below the surface, while the boat is still in reach.
  const touch = await touchDevice(page);
  const dive = await hit(page.getByRole('button', { name: 'Dive' }));
  await touch('touchStart', { id: 1, ...dive });
  await page.waitForFunction(() => __kk.player.underwater && __kk.player.submerge > 1.2);
  await touch('touchEnd');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.breath-meter')).opacity === '1');
  await use(page, 'Board the boat');
  await page.waitForFunction(() => __kk.boat.sailing);
  await page.locator('.jump-btn').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.dive-btn').isVisible(), false);
  await canvasHits(page);
  await page.locator('.gather-btn').filter({ hasText: 'Dive overboard' }).waitFor();
  const meter = page.locator('.breath-meter');
  await meter.evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)));
  assert.equal(await meter.evaluate(el => getComputedStyle(el).opacity), '0');
  assert.equal(await page.locator('.underwater-tint').evaluate(el => el.style.opacity), '0');
  await use(page, 'Dive overboard');
  await hit(page.getByRole('button', { name: 'Surface' }));
  await hit(page.getByRole('button', { name: 'Dive' }));
  assert.equal(await page.evaluate(() => __kk.player.submerge), 0);
});

test('short landscape satchel scrolls by touch, keeps Close and the final recipe reachable', async t => {
  const page = await game(t, { width: 568, height: 320,
    save: { inventory: { wood: 8, stone: 6, algae: 2, seamint: 3, dried_seamint: 3, ember_chai: 1,
      seamint_tea: 1, pearl: 1, kelp: 1, bird_bath_kit: 1 }, muted: true } });
  const touch = await touchDevice(page);
  await enter(page);
  await canvasHits(page);
  assert.equal(await page.locator('.discovery-card.hidden').count(), 1, 'existing inventory backfilled on entry');
  await page.locator('.satchel-btn').tap();
  const close = page.locator('.satchel-close');
  await hit(close);
  const card = page.locator('.satchel-card');
  await shot(page, 'short-satchel');
  const yaw = await page.evaluate(() => __kk.rig.yaw);
  for (let i = 0; i < 6 && !await card.evaluate(c => c.scrollHeight - c.scrollTop - c.clientHeight < 2); i++) {
    await touch('touchStart', { id: 1, x: 270, y: 270 });
    for (let y = 245; y > 75; y -= 20) await touch('touchMove', { id: 1, x: 270, y });
    await touch('touchEnd');
  }
  await page.waitForFunction(() => {
    const c = document.querySelector('.satchel-card');
    return c.scrollTop > 0 && c.scrollHeight - c.scrollTop - c.clientHeight < 2;
  });
  assert.equal(await page.evaluate(() => __kk.rig.yaw), yaw);
  await hit(close);
  const craft = page.locator('.recipe-btn').last();
  await hit(craft);
  await shot(page, 'short-recipes');
  await craft.tap();
  assert.equal(await page.evaluate(() => __kk.store.count('lean_to_kit')), 1);
  await close.tap();
  await canvasHits(page);
});

test('desktop mouse, WASD, Space, C, Shift, E and panel keys', async t => {
  const page = await game(t, { width: 1280, height: 720, mobile: false });
  await enter(page, false);
  await canvasHits(page);
  await shot(page, 'desktop');
  assert.equal(await page.locator('.jump-btn').isVisible(), false);
  const start = await page.evaluate(() => __kk.player.position.z);
  await page.keyboard.down('w');
  await page.keyboard.down('Space');
  await page.waitForFunction(z => __kk.player.airborne && Math.abs(__kk.player.position.z - z) > .1, start);
  await page.keyboard.up('Space');
  await page.keyboard.up('w');
  await page.waitForFunction(() => !__kk.player.airborne);
  for (const key of ['a', 's', 'd']) {
    const position = await page.evaluate(() => __kk.player.position.toArray());
    await page.keyboard.down(key);
    await page.waitForFunction(([x, , z]) =>
      Math.hypot(__kk.player.position.x - x, __kk.player.position.z - z) > .2, position);
    await page.keyboard.up(key);
  }
  const yaw = await page.evaluate(() => __kk.rig.yaw);
  await page.mouse.move(360, 260);
  await page.mouse.down();
  await page.mouse.move(425, 260);
  await page.mouse.up();
  await page.waitForFunction(v => __kk.rig.yaw !== v, yaw);
  await kettle(page);
  await page.keyboard.press('e');
  await page.waitForSelector('.satchel:not(.hidden)');
  assert.equal(await page.locator('.satchel-title').textContent(), 'The Kettle');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('.satchel-title').textContent(), 'Satchel');
  await page.keyboard.press('i');
  await canvasHits(page);
  await page.mouse.click(540, 350);
  await page.waitForSelector('.satchel:not(.hidden)');
  await page.keyboard.press('Escape');
  await atSea(page);
  for (const key of ['c', 'Shift']) {
    await page.keyboard.down(key);
    await page.waitForFunction(() => __kk.player.submerge > .75);
    await page.keyboard.up(key);
    await page.keyboard.down('Space');
    await page.waitForFunction(() => __kk.player.submerge === 0);
    await page.keyboard.up('Space');
  }
});

test('a full HUD leaves room for breath, three buffs and controls after rotation', async t => {
  const page = await game(t, { width: 568, height: 320, save: {
    inventory: { wood: 16, stone: 15, algae: 4, seamint: 4, emberbloom: 2, kelp: 3 },
    muted: true, guideStep: 15, buffs: { speed: 120, glow: 145, breath: 165 },
  } });
  await enter(page);
  await atSea(page);
  for (const [width, height] of [[568, 320], [667, 375], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => { __kk.player.submerge = 2; });
    await page.waitForSelector('.breath-meter:not(.hidden)');
    await hit(page.locator('.jump-btn'));
    await hit(page.locator('.dive-btn'));
    const collisions = await page.evaluate(() => {
      const selectors = ['.hud-inventory', '.hud-topright', '.guide-card', '.hud-buffs', '.breath-meter', '.hud-controls'];
      const areas = selectors.map(s => document.querySelector(s).getBoundingClientRect());
      const pairs = [];
      for (const [i, a] of areas.entries()) {
        for (const [j, b] of areas.entries()) {
          if (i < j && a.right > b.left && a.left < b.right && a.top < b.bottom && a.bottom > b.top) {
            pairs.push([selectors[i], selectors[j]]);
          }
        }
      }
      return pairs;
    });
    assert.deepEqual(collisions, [], width + '×' + height);
  }
});
