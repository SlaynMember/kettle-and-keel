import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, enter } from './game.mjs';

test('timer checkpoints survive reload, idle saves stop and unrelated changes leave the open panel intact', async t => {
  const page = await game(t, { save: {
    muted: true, inventory: { wood: 2 }, discovered: ['wood'],
    buffs: { glow: 6.5 },
    structures: [
      { type: 'drying_rack', x: -6, z: 2, drying: { seamint: 2 }, secondsLeft: 6 },
      { type: 'garden_bed', x: -10, z: 6, crop: 'seamint', secondsLeft: 7 },
    ],
  } });
  await enter(page);
  await page.locator('.satchel-btn').tap();
  await page.waitForSelector('.satchel:not(.hidden)');
  await page.evaluate(() => {
    window.cells = ['.inv-cell', '.recipe-row', '.hud-inventory .chip', '.buff-chip']
      .map(selector => document.querySelector(selector));
    window.saves = [];
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'kk-save-v0') saves.push(JSON.parse(value));
      return write.call(this, key, value);
    };
  });
  const checkpoint = await page.waitForFunction(() => saves.find(s =>
    s.buffs.glow > 0 && s.buffs.glow < 2 && s.structures[0].secondsLeft > 0 && s.structures[0].secondsLeft < 2),
    null, { timeout: 30000 });
  assert.ok((await checkpoint.jsonValue()).structures[1].secondsLeft > 0);
  assert.equal(await page.evaluate(() => cells.every(c => c?.isConnected)), true);
  await page.waitForFunction(() => saves.some(s =>
    s.buffs.glow === 0 && s.structures.every(p => p.secondsLeft === 0)), null, { timeout: 30000 });
  assert.equal(await page.locator('.buff-chip').count(), 0);
  assert.equal(await page.evaluate(() => cells.slice(0, 3).every(c => c.isConnected)), true);
  const time = await page.evaluate(() => { saves.length = 0; return __kk.sky.time; });
  await page.waitForFunction(start => (__kk.sky.time - start) * 360 > 5.2, time, { timeout: 30000 });
  assert.deepEqual(await page.evaluate(() => saves), []);
  await page.reload();
  await enter(page);
  assert.deepEqual(await page.evaluate(() => __kk.store.get().structures.map(s => s.secondsLeft)), [0, 0]);
  assert.equal(await page.evaluate(() => __kk.buffs.glow), 0);
});
