import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, enter, hit, kettle, approach, use, tapItem, dialogue, shot } from './game.mjs';

test('fresh island to first cup through gathering, drying, brewing, placing the bath and meeting Gull', async t => {
  const page = await game(t);
  await enter(page);
  const satchel = page.locator('.satchel-btn');
  const close = page.locator('.satchel-close');
  const craft = name => tapItem(page.locator('.recipe-row').filter({ hasText: name }).locator('button'));
  const place = name => tapItem(page.locator('.inv-cell').filter({ hasText: name }).locator('button'));
  const count = id => page.evaluate(id => __kk.store.count(id), id);
  assert.deepEqual(await page.evaluate(() => __kk.store.get().inventory), {});

  for (const [label, item, qty] of [
    ['Gather Seamint', 'seamint', 4], ['Chop Tree', 'wood', 5],
    ['Mine Stone', 'stone', 6], ['Gather Algae', 'algae', 2],
  ]) {
    for (let i = 0; i < qty; i++) {
      await approach(page, label);
      await use(page, label);
      assert.equal(await count(item), i + 1);
    }
  }

  // Walk the placement ghost inland until the game accepts the slope.
  const facePlot = x => page.evaluate(async x => {
    const { player, heightAt, structures } = __kk;
    for (let z = 34; z > 10; z--) {
      player.position.set(x, heightAt(x, z), z);
      player.heading = 0;
      await new Promise(requestAnimationFrame);
      if (structures.placementLabel().startsWith('Place')) return;
    }
    throw Error('No clear spot');
  }, x);
  await satchel.tap();
  await craft('Drying Rack');
  await craft('Bird Bath');
  await place('Drying Rack');
  await facePlot(0);
  await use(page, 'Place Rack Here');
  await approach(page, 'Hang Herbs to Dry');
  await use(page, 'Hang Herbs to Dry');
  assert.equal(await count('seamint'), 0);
  await satchel.tap();
  await place('Bird Bath');
  const cancel = page.locator('.cancel-btn');
  await hit(cancel);
  await cancel.tap();
  assert.equal(await count('bird_bath_kit'), 1);
  await satchel.waitFor();
  await satchel.tap();
  await place('Bird Bath');
  await facePlot(-6);
  await use(page, 'Place Bird Bath Here');
  await page.waitForFunction(() => __kk.store.get().structures.some(s =>
    s.type === 'drying_rack' && s.drying && s.secondsLeft === 0), null, { timeout: 180000 });
  await approach(page, 'Collect Dried Leaves');
  await use(page, 'Collect Dried Leaves');
  assert.equal(await count('dried_seamint'), 4);
  await (await kettle(page)).tap();
  await craft('Seamint Tea');
  await craft('Seamint Tea');
  assert.equal(await count('seamint_tea'), 2);
  assert.equal(await page.locator('.share-btn').count(), 0);
  assert.equal(await page.evaluate(() => __kk.store.shareTea('seamint_tea')), 'unavailable');
  await close.tap();
  await approach(page, 'Pour Seamint Tea');
  await use(page, 'Pour Seamint Tea');
  assert.equal(await count('seamint_tea'), 1);
  await page.reload();
  await enter(page);
  assert.equal(await count('seamint_tea'), 1);
  assert.ok(await page.evaluate(() => __kk.store.get().structures.some(s => s.type === 'bird_bath' && s.teaLoaded)));
  await page.waitForFunction(() => __kk.gull.state === 'perched', null, { timeout: 30000 });
  await approach(page, 'Talk to the seagull');
  await use(page, 'Talk to the seagull');
  assert.equal(await page.evaluate(() => __kk.store.get().gullMet), false);
  await dialogue(page, 'first-meeting');
  await page.waitForFunction(() => __kk.store.get().gullMet);
  assert.equal(await page.evaluate(() => __kk.store.get().biscuit.cups), 0);
  await satchel.tap();
  assert.equal(await page.locator('.share-btn').count(), 0);
  await close.tap();

  await (await kettle(page)).tap();
  assert.equal(await page.locator('.tea-mood').textContent(), 'Annoyed');
  const offer = page.getByRole('button', { name: 'Share Seamint Tea with Biscuit' });
  await hit(offer);
  await shot(page, 'first-offer');
  await offer.tap();
  const lines = await dialogue(page, 'first-cup');
  assert.match(lines.join(' '), /saucer/);
  await page.waitForFunction(() => __kk.gull.state === 'perched');
  assert.ok(await page.evaluate(() => __kk.gull.group.position.distanceTo(__kk.structures.avoid[0]) < 1));
  assert.equal(await count('seamint_tea'), 0);
  assert.equal(await page.evaluate(() => __kk.buffs.speed), 0);
  await shot(page, 'fireside');
  await page.evaluate(() => {
    const bath = __kk.store.get().structures.find(s => s.type === 'bird_bath');
    __kk.player.position.set(bath.x, __kk.heightAt(bath.x, bath.z), bath.z - 1);
  });
  await page.waitForFunction(() => __kk.gull.state === 'perched' && __kk.gull.group.position.x < 0);
  await page.waitForSelector('.gather-btn:not(.hidden)', { state: 'visible' });
  assert.equal(await page.locator('.gather-btn').textContent(), 'Chat with Biscuit');
  await page.reload();
  await enter(page);
  assert.deepEqual(await page.evaluate(() => __kk.store.get().biscuit), { cups: 1, lastSharedDay: 1 });
  assert.equal(await count('seamint_tea'), 0);
  await (await kettle(page)).tap();
  assert.equal(await page.locator('.tea-mood').textContent(), 'Suspicious');
  assert.match(await page.locator('.tea-guest').textContent(), /tomorrow/);
  assert.equal(await page.locator('.share-btn').count(), 0);
});
