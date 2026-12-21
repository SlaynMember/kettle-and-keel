// Against a Vite preview or a draft URL. No settings or saves leave this context.
// node tools/lighting-review.mjs http://127.0.0.1:4173/ ../shots [desktop|phone|both] [--profile] [--shore]
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const [url, output, device = 'both', mode] = process.argv.slice(2);
assert.ok(url && output, 'Supply a game URL and destination directory');
mkdirSync(output, { recursive: true });
const profile = mode === '--profile';
const browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
const presets = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 },
};
const save = {
  version: 1,
  muted: true,
  starSeen: true,
  day: 4,
  guideStep: 16,
  visitedIsland2: true,
  gullMet: true,
  structures: [{ type: 'bird_bath', x: -2, z: 35, teaLoaded: true }],
  inventory: { seamint_tea: 2 },
  discovered: ['seamint_tea'],
  boat: { stage: 2, x: -128, z: 64, heading: 0.21 },
};

async function run(view) {
  const mobile = view === 'phone';
  const page = await browser.newPage(presets[view]);
  const errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 1600));
  });
  await page.addInitScript((data) => {
    localStorage.setItem('kk-save-v0', JSON.stringify(data));
    window.frameCPU = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) =>
      raf((time) => {
        const start = performance.now();
        fn(time);
        if (window.sampling) frameCPU.push(performance.now() - start);
      });
  }, save);
  const press = async (locator) => {
    await locator.waitFor();
    await locator.evaluate((b) => Promise.allSettled(b.getAnimations().map((a) => a.finished)));
    assert.ok(
      await locator.evaluate((b) => {
        const r = b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })
    );
    if (mobile) await locator.tap();
    else await locator.click();
  };
  const action = (text) => press(page.locator('.gather-btn').filter({ hasText: text }));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await press(page.locator('.begin-btn'));
  await page.waitForSelector('.intro', { state: 'detached' });
  const rows = [];
  const pose = async (time, yaw, pitch, x, z, heading) => {
    await page.evaluate(
      ([time, yaw, pitch, x, z, heading]) => {
        const { sky, player, rig, heightAt } = __kk;
        sky.time = time;
        rig.yaw = yaw;
        rig.pitch = pitch;
        if (x !== undefined) player.position.set(x, heightAt(x, z), z);
        if (heading !== undefined) player.heading = heading;
        // Pin the clock for matched sky, tides and shadows. Keep simulation and animation live.
        const update = (window.skyUpdate ??= sky.update.bind(sky));
        sky.update = (dt, focus) => {
          sky.time = time - dt / 360;
          update(dt, focus);
        };
      },
      [time, yaw, pitch, x, z, heading]
    );
  };
  const capture = async (scene, move = false) => {
    await page.waitForTimeout(1250);
    assert.deepEqual(errors, []);
    if (move) await page.keyboard.down('w');
    const stat = await page.evaluate(
      async ({ profile, scene }) => {
        const { rig, camera, player, sky, boat } = __kk;
        const canvas = document.querySelector('#game');
        const coords = () => player.position.toArray().map((v) => +v.toFixed(3));
        const row = {
          scene,
          position: coords(),
          zoom: rig.dist,
          time: sky.time,
          yaw: rig.yaw,
          pitch: rig.pitch,
          camera: camera.position.toArray(),
          sailing: boat.sailing,
          underwater: camera.position.y < __kk.getWaterLevel(),
          buffer: [canvas.width, canvas.height],
        };
        if (profile) {
          const frame = () => new Promise((r) => requestAnimationFrame(r));
          for (let i = 0; i < 18; i++) await frame();
          const intervals = [];
          window.frameCPU.length = 0;
          window.sampling = true;
          let prev = performance.now();
          for (let i = 0; i < 150; i++) {
            await frame();
            const now = performance.now();
            intervals.push(now - prev);
            prev = now;
          }
          window.sampling = false;
          intervals.sort((a, b) => a - b);
          row.mean = +(intervals.reduce((a, b) => a + b, 0) / intervals.length).toFixed(2);
          row.p95 = +intervals[142].toFixed(2);
          row.over25 = intervals.filter((d) => d > 25).length;
          row.cpuPerFrame = +(frameCPU.reduce((a, b) => a + b, 0) / 150).toFixed(2);
          row.end = coords();
          // Count the following frame separately so the wrappers cannot affect timing.
          const gl = canvas.getContext('webgl2');
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          row.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable';
          const restore = [];
          row.draws = 0;
          for (const method of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
            const fn = gl[method];
            gl[method] = function (...args) {
              row.draws++;
              return fn.apply(gl, args);
            };
            restore.push(() => {
              gl[method] = fn;
            });
          }
          try {
            await frame();
          } finally {
            for (const undo of restore) undo();
          }
        }
        return row;
      },
      { profile, scene }
    );
    if (move) await page.keyboard.up('w');
    if (!profile) await page.screenshot({ path: output + '/' + view + '-' + scene + '.png', scale: 'css' });
    assert.ok(Math.abs(stat.zoom - 9) < 0.001);
    rows.push(stat);
    console.log(view, scene, stat.mean ?? '', stat.p95 ?? '', stat.cpuPerFrame ?? '', stat.draws ?? '');
  };

  try {
    if (process.argv.includes('--shore')) {
      await pose(0.35, Math.PI, 0.38, 0, 46, 0);
      await capture('spawn');
      await pose(0.352, 0.2, 0.128, -6.65, 39.62, 0.24);
      await capture('rows');
      await pose(0.39, 2.92, 0.26, -8.4, 43.1, -0.46);
      await capture('path', profile);
      await pose(0.41, -1.92, 0.071, -11.95, 49.67, 0.52);
      await capture('launch');
      await pose(0.707, 1.08, 0.15, -10.67, 46.7, 1.43);
      await capture('flood');
    }
    await pose(0.783, -2.86, 0.014, 4.5, 46.1, 0.94);
    await action('Use Kettle');
    await press(page.getByRole('button', { name: /Share Seamint Tea/ }));
    await page.waitForFunction(() => __kk.gull.state === 'perched');
    if (!profile) await capture('tea');
    while (await page.evaluate(() => __kk.dialogue.isOpen)) await press(page.locator('.dialogue-speech'));
    assert.equal(await page.evaluate(() => __kk.store.get().biscuit.cups), 1);
    await capture('camp');
    if (process.argv.includes('--shore') && !profile) {
      await pose(0.748, -0.66, 0.022, 4.5, 46.1, 0.67);
      await capture('admiral');
    }
    await pose(0.044, -2.98, 0.08, 4.5, 46.1, 0.94);
    await capture('night');
    await pose(0.345, -0.55, 0.21, 0, 46, 2.6);
    await capture('morning', profile);
    await pose(0.27, -1.55, -0.035, -128, 64);
    await action('Board the boat');
    await page.waitForFunction(() => __kk.boat.sailing);
    await page.waitForSelector('.toast', { state: 'detached' });
    await capture('dawn', profile);
    await pose(0.782, -1.18, -0.055);
    await capture('blue', profile);
    await action('Dive overboard');
    await pose(0.43, 0.38, 0.05, 13, 76, -2.76);
    await page.waitForFunction(() => __kk.player.swimming);
    await page.keyboard.down('c');
    await page.waitForFunction(() => __kk.player.submerge > 3.8);
    await capture('reef');
    assert.ok(rows.at(-1).underwater);
    await page.keyboard.up('c');
    assert.deepEqual(errors, []);
    writeFileSync(output + '/' + view + '.json', JSON.stringify(rows, null, 2));
  } finally {
    if (errors.length) console.error(errors);
    await page.close();
  }
}
try {
  for (const view of device === 'both' ? Object.keys(presets) : [device]) await run(view);
} finally {
  await browser.close();
}
