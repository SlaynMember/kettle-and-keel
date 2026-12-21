import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { heightAt, makeRng } from './terrain';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const noise = createNoise2D(makeRng(73517));

// One lane follows the fall line from the rows to the old hull. A branch
// crosses the hillside to the hearth. Use this same mask to keep plants back.
export function lane(z: number) {
  return -7.82 - (z - 40.6) * 0.512 + Math.sin((z - 40.6) * 0.58) * 0.5;
}
export function track(x: number, z: number) {
  const beach = 46 + 0.245 * x - 4.1 * smoothstep(-x, 0, 10) + 0.47 * Math.sin(0.68 * x);
  const branch = Math.max(Math.abs(beach - z), -8 - x, x - 6.6);
  return Math.min(branch, Math.max(0.9 * Math.abs(x - lane(z)), 27 - z, z - 49));
}

// A single world-space texture for a 48 m square. RGB is painted albedo,
// alpha is sea-floor elevation in [-4,4]. The same sample drives shallow
// water, beach colour and foam. Build once, never rebake with the tide.
export const coastUV = /* glsl */ `
  uniform sampler2D coast;
  vec2 coastAt(vec2 p){return (p-vec2(-28.,20.))/48.;}
  float coastWeight(vec2 uv){
    vec2 d=abs(uv-.5);
    return 1.-smoothstep(.322,.495,max(d.x,d.y));
  }
`;

export function coastMap(low: boolean) {
  const samples = 128;
  const grid = new Float32Array((samples + 1) ** 2);
  for (let j = 0; j <= samples; j++)
    for (let i = 0; i <= samples; i++)
      grid[j * (samples + 1) + i] = heightAt(-28 + (i * 48) / samples, 20 + (j * 48) / samples);

  const size = low ? 256 : 512;
  const rgba = new Uint8ClampedArray(size * size * 4);
  const rng = makeRng(809432);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size,
        v = (j + 0.5) / size;
      const x = u * 48 - 28,
        z = v * 48 + 20;
      const ix = Math.floor(u * samples),
        iz = Math.floor(v * samples);
      const first = ix + iz * (samples + 1),
        next = first + samples + 1,
        dx = u * samples - ix;
      const h = lerp(lerp(grid[first], grid[first + 1], dx), lerp(grid[next], grid[next + 1], dx), v * samples - iz);
      const a = noise(0.29 * x, 0.29 * z),
        tufts = noise(x * 1.46, z * 2.1),
        gravel = noise(x * 5, z * 5);
      const stone = noise(0.93 * x + 0.3 * tufts, z * 0.84);
      const grit = gravel * 0.08 + (rng() - 0.5) * 0.115;
      const d = track(x, z) + 0.24 * a + 0.14 * tufts + 0.08 * gravel;
      const worn = 1 - smoothstep(d, 0.57, 1.27);
      const meadow = smoothstep(h + 0.36 * a + 0.12 * tufts + grit, 1.05, 1.76);
      const rock = smoothstep(stone + grit, 0.51, 0.79) * (1 - smoothstep(Math.abs(d - 1.09), 0.08, 0.63));
      const sun = clamp(0.45 + a * 0.34 + tufts * 0.15 + grit, 0, 1);
      const soil = smoothstep(h, 0.28, 1.9);
      const wet = 1 - smoothstep(h + 0.12 * tufts, -0.8, 0.66);
      const edge = 1 - 0.13 * (1 - smoothstep(Math.abs(d - 1), 0, 0.34)) * meadow;
      const specks = gravel > 0.635 ? 0.135 : gravel < -0.67 ? -0.14 : 0;
      const l = edge * (1 + grit + specks + 0.05 * tufts + 0.05 * a);
      const ground = (grass: number, sand: number, earth: number, shale: number) =>
        l * lerp(lerp(lerp(sand, grass, meadow), lerp(sand, earth, soil), worn), shale, rock);
      const p = (j * size + i) * 4;
      rgba[p] = ground(lerp(52, 165, sun), 233 - wet * 65, 189, 139);
      rgba[p + 1] = ground(lerp(113, 183, sun), 202 - wet * 49, 131, 132);
      rgba[p + 2] = ground(lerp(76, 72, sun), 151 - wet * 29, 83, 122);
      rgba[p + 3] = (h + 4) * (255 / 8);
    }
  const map = new THREE.DataTexture(new Uint8Array(rgba.buffer), size, size);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
