import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, enter, approach, canvasHits, hit, shot, touchDevice, use } from './game.mjs';

for (const low of [false, true]) {
  const quality = low ? 'low' : 'default';
  test(quality + ' lighting, night gathering and a dive at starting pitch', async (t) => {
    const page = await game(t, { low, save: { muted: true, starSeen: true, guideStep: 16 } });
    await enter(page);
    const touch = await touchDevice(page);
    const setup = await page.evaluate(() => {
      const { sky, rig } = __kk;
      const canvas = document.querySelector('#game');
      const morning = sky.daylight;
      sky.time = 0.94;
      return { shadow: sky.sun.shadow.mapSize.x, pixels: canvas.width, zoom: rig.dist, morning, night: sky.daylight };
    });
    assert.equal(setup.shadow, low ? 1024 : 2048);
    assert.equal(setup.pixels, low ? 1055 : 1688);
    assert.equal(setup.morning, 1);
    assert.equal(setup.night, 0);
    await approach(page, 'Gather Seamint');
    await page.evaluate(() => {
      __kk.player.position.x += 1;
    });
    await page.waitForFunction(() => __kk.sky.sun.castShadow === false);
    // Let the follow rig settle after travelling before taking review images.
    if (process.env.KK_SHOTS) await page.waitForTimeout(1700);
    await shot(page, quality + '-seamint');
    await use(page, 'Gather Seamint');
    assert.equal(await page.evaluate(() => __kk.store.count('seamint')), 1);

    // Travel to the reef. Do not adjust camera pitch or zoom.
    await page.waitForFunction(() => !__kk.player.busy);
    await page.evaluate(() => {
      __kk.sky.time = 0.43;
      __kk.player.position.set(13, 0, 76);
    });
    await page.waitForFunction(() => __kk.player.swimming && __kk.sky.sun.castShadow);
    await touch('touchStart', { id: 1, ...(await hit(page.getByRole('button', { name: 'Dive' }))) });
    await page.waitForFunction(() => __kk.player.submerge > 3.8 && __kk.camera.position.y < __kk.getWaterLevel() - 0.55);
    await canvasHits(page);
    await hit(page.locator('.gather-btn').filter({ hasText: 'Pry Pearl' }));
    if (process.env.KK_SHOTS) await page.waitForTimeout(1450);
    await shot(page, quality + '-reef');
    await touch('touchCancel');
    await touch('touchStart', { id: 1, ...(await hit(page.getByRole('button', { name: 'Surface' }))) });
    await page.waitForFunction(() => __kk.player.submerge === 0 && __kk.camera.position.y > __kk.getWaterLevel() + 1);
    await touch('touchEnd');
    assert.ok(Math.abs((await page.evaluate(() => __kk.rig.dist)) - setup.zoom) < 0.001);
    await canvasHits(page);
  });
}
