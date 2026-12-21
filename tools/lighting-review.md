# Lighting review

Use the ordinary game URL for the full sky, water and reef. Add `?lighting=low` for the lower-cost version. It caps pixel ratio at 1.25, uses a 1024² sun shadow map, coarsens the wave grid, and omits the cloud banks, extra glints, seabed caustics and underwater shafts. Lighting follows the same clock in both modes. No settings are saved.

## Reproduce the checks

Install the locked dependencies with `npm ci` and the test browser with `npx playwright install chromium`. Run `npm test` to build the game and run the playtests. For a review draft, set `KK_TEST_URL` to its full URL. The tests use disposable browser contexts and local saves. Set `KK_SHOTS` to an output directory to capture the gameplay checks.

For comparison, build this worktree and the mobile checkpoint (`d9c58aab`) separately. Run `npm run preview -- --port 4181` in the checkpoint and use port 4182 here. Run these commands from the lighting worktree, one at a time.

```sh
node tools/lighting-review.mjs http://127.0.0.1:4181/ ../shots/before both
node tools/lighting-review.mjs http://127.0.0.1:4182/ ../shots/after both
node tools/lighting-review.mjs http://127.0.0.1:4181/ ../shots/base-perf both --profile
node tools/lighting-review.mjs http://127.0.0.1:4182/ ../shots/new-perf both --profile
node tools/lighting-review.mjs 'http://127.0.0.1:4182/?lighting=low' ../shots/low phone
```

The harness enters through the title, uses the kettle to share tea, boards and leaves the boat, then dives. It uses a returning save, the playtest handle for travel and the world clock for matched conditions. Zoom stays at nine units. Animation continues during each capture, so waves, clouds, the flying leaves and idle poses can differ. The phone preset is Chromium touch emulation at 844 × 390 CSS pixels and DPR 3. Desktop is 1440 × 900 at DPR 1.

Each profile records 150 consecutive frame intervals after warmup per scene. Morning and both sailing scenes hold W. Camp, night and the submerged reef hold a fixed position. The JSON includes mean and p95 frame time, intervals over 25 ms, wall time inside animation callbacks per frame, and WebGL draw calls in one separate frame. Callback time includes driver stalls. These are browser measurements on the host, not GPU timings, phone thermals or a claim of equivalent handset performance.
