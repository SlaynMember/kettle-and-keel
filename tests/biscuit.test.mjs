import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, enter, hit, kettle, approach, use, dialogue, tapItem, shot } from './game.mjs';

const previousSave = {
  version: 1, day: 7, muted: true, starSeen: true, gullMet: true, guideStep: 16,
  inventory: { seamint_tea: 3, ember_chai: 3, kelp_tea: 2, wood: 12 },
  discovered: ['seamint_tea', 'ember_chai', 'kelp_tea', 'wood'],
  structures: [{ type: 'bird_bath', x: 0, z: 30, teaLoaded: true }],
  boat: { stage: 2, x: -35, z: 65, heading: .7 }, cargoCollected: [0, 3], visitedIsland2: true,
};
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('kk-save-v0')));
const offer = (page, name) => page.getByRole('button', { name: 'Share ' + name + ' with Biscuit' });

test('returning sailor, daily lockout, all teas, midnight rollover and 1/3/5 milestones', async t => {
  const page = await game(t, { save: previousSave, width: 568, height: 320 });
  await enter(page);
  const close = page.locator('.satchel-close');
  assert.deepEqual(await page.evaluate(() => __kk.store.get().biscuit), { cups: 0, lastSharedDay: null });
  assert.equal(await page.evaluate(() => __kk.store.shareTea('wood')), 'unavailable');
  await (await kettle(page)).tap();
  const mood = page.locator('.tea-mood');
  assert.equal(await mood.textContent(), 'Annoyed');
  for (const button of await page.locator('.share-btn').all()) await hit(button);
  await shot(page, 'tea-choices');

  const choices = [
    ['Seamint Tea', 'seamint_tea', 'Suspicious', /saucer/],
    ['Ember Chai', 'ember_chai', 'Suspicious'],
    ['Kelp Tea', 'kelp_tea', 'Invested', /twig/],
    ['Kelp Tea', 'kelp_tea', 'Invested'],
    ['Ember Chai', 'ember_chai', 'Secretly Fond', /warm stone/],
    ['Seamint Tea', 'seamint_tea', 'Secretly Fond'],
  ];
  for (const [i, [name, id, tier, milestone]] of choices.entries()) {
    if (i) {
      // The sky's real midnight wrap increments day while the kettle stays open.
      await page.evaluate(() => { __kk.sky.time = .99999; });
      await page.waitForFunction(day => __kk.store.get().day === day, previousSave.day + i);
      await page.evaluate(() => { __kk.sky.time = .4; });
    }
    const before = await saved(page);
    const button = offer(page, name);
    await hit(button);
    await page.evaluate(() => {
      window.changes = [];
      window.unsubscribe = __kk.store.subscribe(s => changes.push(structuredClone(s)));
      changes.length = 0;
    });
    await button.tap();
    const after = await saved(page);
    const updates = await page.evaluate(() => { unsubscribe(); return changes; });
    assert.deepEqual(updates, [after], 'only the complete inventory + credit change is published');
    const inventory = { ...before.inventory };
    if (--inventory[id] === 0) delete inventory[id];
    assert.deepEqual(after.inventory, inventory);
    assert.deepEqual(after.biscuit, { cups: i + 1, lastSharedDay: before.day });
    assert.deepEqual(after.boat, previousSave.boat);
    assert.deepEqual(after.cargoCollected, previousSave.cargoCollected);
    assert.equal(after.guideStep, previousSave.guideStep);
    assert.deepEqual(after.buffs, { speed: 0, glow: 0, breath: 0 });
    assert.equal(await page.evaluate(() => __kk.store.shareTea('seamint_tea')), 'unavailable');
    assert.deepEqual(await saved(page), after);
    assert.match(await page.locator('.dialogue-name').textContent(), new RegExp(tier));
    const lines = await dialogue(page, milestone && 'cup-' + (i + 1));
    assert.match(lines[0], new RegExp(name.split(' ')[0]));
    assert.equal(lines.length, milestone ? 2 : 1);
    if (milestone) assert.match(lines[1], milestone);
    await (await kettle(page)).tap();
    assert.equal(await mood.textContent(), tier);
    assert.equal(await page.locator('.share-btn').count(), 0);
    assert.match(await page.locator('.tea-guest').textContent(), /tomorrow/);
    if (i === 4) await shot(page, 'secretly-fond');
  }
  await close.tap();
  await page.reload();
  await enter(page);
  assert.deepEqual(await page.evaluate(() => __kk.store.get().biscuit), { cups: 6, lastSharedDay: 12 });
  await (await kettle(page)).tap();
  assert.equal(await mood.textContent(), 'Secretly Fond');
  assert.equal(await page.locator('.share-btn').count(), 0);
});

test('out of range and failed saves keep the cup, drinking stays independent', async t => {
  const page = await game(t, { save: { ...previousSave, biscuit: { cups: -2, lastSharedDay: 999 } } });
  await enter(page);
  await (await kettle(page)).tap();
  const button = offer(page, 'Ember Chai');
  const before = await saved(page);
  await page.evaluate(() => __kk.player.position.set(0, 0, 0));
  await button.tap();
  assert.deepEqual(await saved(page), before);

  await page.evaluate(() => {
    __kk.player.position.copy(__kk.structures.avoid[0]);
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'kk-save-v0') {
        Storage.prototype.setItem = write;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      return write.call(this, key, value);
    };
  });
  await button.tap();
  assert.match(await page.locator('.tea-guest').textContent(), /still have your tea/);
  assert.deepEqual(await saved(page), before);
  assert.equal(await page.evaluate(() => __kk.store.count('ember_chai')), 3);
  assert.equal(await page.evaluate(() => __kk.store.get().biscuit.cups), 0);
  await tapItem(page.locator('.inv-cell').filter({ hasText: 'Ember Chai' }).locator('button'));
  assert.equal(await page.evaluate(() => __kk.store.count('ember_chai')), 2);
  assert.ok(await page.evaluate(() => __kk.buffs.glow > 0));
  assert.equal((await saved(page)).biscuit.cups, 0);
  assert.equal((await saved(page)).buffs.glow, 150);
  await page.reload();
  await enter(page);
  assert.ok(await page.evaluate(() => __kk.buffs.glow > 140));
  await (await kettle(page)).tap();
  await button.tap();
  await dialogue(page);
  const after = await saved(page);
  assert.equal(after.inventory.ember_chai, 1);
  assert.equal(after.biscuit.cups, 1);
});

test('far shore requires a lit fire, offers no phantom tea and shares the same daily limit', async t => {
  const page = await game(t, { save: { ...previousSave, inventory: { wood: 2, kelp_tea: 1 } } });
  await enter(page);
  await approach(page, 'Light the fire (2 wood)');
  await use(page, 'Light the fire');
  assert.equal((await saved(page)).camp2Lit, true);
  await use(page, 'Use Kettle');
  assert.equal(await page.locator('.share-btn').count(), 1);
  await offer(page, 'Kelp Tea').tap();
  await dialogue(page);
  assert.deepEqual((await saved(page)).inventory, {});
  await (await kettle(page)).tap();
  assert.match(await page.locator('.tea-guest').textContent(), /tomorrow/);
  await page.evaluate(() => { __kk.sky.time = .99999; });
  await page.waitForFunction(() => __kk.store.get().day === 8);
  assert.equal(await page.locator('.share-btn').count(), 0);
  assert.match(await page.locator('.tea-guest').textContent(), /Brew a cup/);
  assert.equal(await page.evaluate(() => __kk.store.shareTea('kelp_tea')), 'unavailable');
});
