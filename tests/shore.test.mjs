import { test } from 'node:test';
import assert from 'node:assert/strict';
import { game, enter, touchDevice, use, dialogue, hit } from './game.mjs';

// Traverse the real seeded path with the stick or W. The test rig only orbits the camera.
async function walk(page, x, z, touch) {
  await page.evaluate(
    ([x, z]) => {
      const { rig, player } = __kk;
      rig.yaw = Math.atan2(player.position.x - x, player.position.z - z);
    },
    [x, z]
  );
  if (touch) {
    await touch('touchStart', { id: 1, x: 105, y: 248 });
    await touch('touchMove', { id: 1, x: 105, y: 173 });
  } else await page.keyboard.down('w');
  try {
    await page.waitForFunction(
      ([x, z]) => Math.hypot(__kk.player.position.x - x, __kk.player.position.z - z) < 0.75,
      [x, z]
    );
  } finally {
    if (touch) await touch('touchEnd');
    else await page.keyboard.up('w');
  }
}

async function stance(page) {
  return page.evaluate(() => {
    const { player, heightAt } = __kk;
    const feet = ['boot-L', 'boot-R'].map((name) => player.group.getObjectByName(name));
    return feet.filter(Boolean).map((foot) => {
      const p = foot.getWorldPosition(player.position.clone());
      return p.y - 0.135 - heightAt(p.x, p.z);
    });
  });
}

test('boots plant on a slope, tuck separately in flight and settle without stretching the body', async (t) => {
  const page = await game(t, { mobile: false, width: 1440, height: 900 });
  await enter(page, false);
  await walk(page, -4, 40);
  await page.waitForTimeout(440);
  const feet = await stance(page);
  assert.equal(feet.length, 2, 'two independently planted boots');
  for (const gap of feet) assert.ok(Math.abs(gap) < 0.05, JSON.stringify(feet));
  await page.keyboard.press('Space');
  await page.waitForFunction(() => __kk.player.airborne && Math.abs(__kk.player.vy) < 1.3);
  const arc = await page.evaluate(() => {
    const { player: p, heightAt } = __kk;
    const boot = (i) => p.group.getObjectByName('boot-' + i).getWorldPosition(p.position.clone()).y - p.position.y;
    return {
      rise: p.position.y - heightAt(p.position.x, p.position.z),
      left: boot('L'),
      right: boot('R'),
      scale: p.group.scale.y,
    };
  });
  assert.ok(arc.rise > 0.68 && arc.rise < 1.02 && Math.abs(arc.left - arc.right) > 0.08, JSON.stringify(arc));
  assert.equal(arc.scale, 1);
  await page.waitForFunction(() => !__kk.player.airborne);
  await page.waitForTimeout(350);
  for (const gap of await stance(page)) assert.ok(Math.abs(gap) < 0.05);
});

test('walk from spawn to Seamint and pick with the hand, keeping the root and inventory stable', async (t) => {
  const page = await game(t, { mobile: false, width: 1440, height: 900 });
  await enter(page, false);
  await walk(page, -7.8, 40.6);
  await page.waitForTimeout(420);
  await page.locator('.gather-btn').filter({ hasText: 'Gather Seamint' }).waitFor();
  const wrist = await page.evaluate(() => {
    const { player: p } = __kk;
    const joint = p.group.getObjectByName('hand-R');
    if (!joint) return null;
    const samples = (window.handHeights = []);
    function sample() {
      samples.push(joint.getWorldPosition(p.position.clone()).y - p.position.y);
      if (samples.length < 220) requestAnimationFrame(sample);
    }
    sample();
    return samples[0];
  });
  assert.ok(wrist > 0.65, 'a working hand above waist height');
  await page.keyboard.press('e');
  await page.waitForFunction(() => __kk.store.count('seamint') === 1 && !__kk.player.busy);
  assert.ok(await page.evaluate(() => Math.min(...handHeights) < 0.65 && __kk.player.group.scale.y === 1));
  await page.reload();
  await enter(page, false);
  assert.equal(await page.evaluate(() => __kk.store.count('seamint')), 1);
});

test('Biscuit spreads to fly and folds both wings to perch and chat', async (t) => {
  const page = await game(t, {
    save: { muted: true, starSeen: true, structures: [{ type: 'bird_bath', x: -2, z: 35, teaLoaded: true }] },
  });
  await enter(page);
  const span = () =>
    page.evaluate(() => {
      const { gull } = __kk;
      const tips = ['L', 'R'].map((s) => gull.group.getObjectByName('wingtip-' + s));
      if (!tips.every(Boolean)) return 0;
      return tips[0]
        .getWorldPosition(gull.group.position.clone())
        .distanceTo(tips[1].getWorldPosition(gull.group.position.clone()));
    });
  await page.waitForFunction(() => __kk.gull.state === 'flying' && __kk.gull.flightT > 0.32);
  assert.ok((await span()) > 1.4, 'wings reach beyond body in flight');
  await page.waitForFunction(() => __kk.gull.state === 'perched');
  await page.waitForTimeout(600);
  assert.ok((await span()) < 0.95);
  await walk(page, -2, 35, await touchDevice(page));
  await hit(page.locator('.gather-btn').filter({ hasText: 'Talk to the seagull' }));
});

test('low lighting touch route picks, launches and boards from the shallows with boots on the seat', async (t) => {
  const page = await game(t, {
    low: true,
    save: { muted: true, starSeen: true, guideStep: 16, boat: { stage: 1 }, inventory: { wood: 6, algae: 8 } },
  });
  await enter(page);
  const touch = await touchDevice(page);
  await walk(page, -7.8, 40.6, touch);
  await use(page, 'Gather Seamint');
  await page.waitForFunction(() => !__kk.player.busy);
  await walk(page, -11.5, 47.5, touch);
  await use(page, 'Rig mast & sail');
  await dialogue(page);
  const boat = await page.evaluate(() => __kk.store.get().boat);
  assert.equal(boat.stage, 2);
  await walk(page, boat.x, boat.z, touch);
  await use(page, 'Board the boat');
  // The boarding tap precedes the next simulation tick. Measure the first rendered deck pose.
  await page.locator('.gather-btn').filter({ hasText: 'Dive overboard' }).waitFor();
  assert.ok(await page.evaluate(() => __kk.boat.sailing));
  const deck = await page.evaluate(() => {
    const { player, boat, store } = __kk;
    const boots = ['L', 'R'].map((s) => player.group.getObjectByName('boot-' + s)).filter(Boolean);
    return {
      feet: boots.map((b) => boat.vessel.worldToLocal(b.getWorldPosition(player.position.clone())).toArray()),
      gathering: store.count('seamint'),
      wood: store.count('wood'),
      basket: player.group.getObjectByName('creel')?.visible,
    };
  });
  assert.equal(deck.feet.length, 2);
  assert.equal(deck.basket, false);
  for (const [x, y, z] of deck.feet)
    assert.ok(Math.abs(x + 1.55) < 0.35 && Math.abs(y - 0.815) < 0.04 && Math.abs(z) < 0.48, JSON.stringify(deck));
  assert.equal(deck.gathering, 1);
  assert.equal(deck.wood, 0);
  await use(page, 'Dive overboard');
  await page.waitForFunction(() => !__kk.boat.sailing);
  await page.reload();
  await enter(page);
  assert.equal(await page.evaluate(() => __kk.store.get().boat.stage), 2);
});
