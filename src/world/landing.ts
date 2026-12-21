import * as THREE from 'three';
import { Surface, type Point } from '../art/mesh';
import { heightAt, makeRng } from './terrain';
import { lane, track } from './coast';

// A tidal slipway, laid flush with the beach. Its centreline follows the
// existing launch heading, so the swim threshold and boarding range stand.
export function landing(parent: THREE.Group, wreck: THREE.Vector3) {
  const rng = makeRng(66901),
    boards = new Surface(),
    posts = new Surface();
  const d = Math.hypot(wreck.x, wreck.z);
  const sx = wreck.x / d,
    sz = wreck.z / d;
  const point = (u: number, v: number, h: number): Point => {
    const x = wreck.x + u * sz + v * sx,
      z = wreck.z - u * sx + v * sz;
    return [x, heightAt(x, z) + h, z];
  };
  const wood = [0xa86b42, 0xcb9057, 0xb37b50, 0x986947, 0xc8905c];
  for (let i = 0; i < 21; i++) {
    const v = -0.58 + 0.4 * i,
      height = 0.036 + rng() * 0.019;
    const width = 1.32 + rng() * 0.14;
    const colour = wood[Math.floor(rng() * wood.length)];
    const fade = 1 - 0.47 * THREE.MathUtils.smoothstep(v, 2.2, 6.4);
    // Crosscut boards follow ground on both axes. Leave thin dark seams.
    for (let j = 0; j < 8; j++) {
      const u = width * (j / 4 - 1),
        r = u + 0.25 * width;
      const strip = (v0: number, v1: number, a: number, b: number, shade: number) => {
        const k = boards.vertex(...point(u, v0, a), colour, shade * fade);
        boards.vertex(...point(u, v1, b), colour, fade);
        boards.vertex(...point(r, v0, a), colour, shade * fade);
        boards.vertex(...point(r, v1, b), colour, fade);
        boards.quad(k, k + 1, k + 2, k + 3);
      };
      strip(v, v + 0.042, -0.04, height, 0.24);
      strip(v + 0.042, v + 0.35, height, height, 0.95 + 0.08 * rng());
      strip(v + 0.35, v + 0.38, height, -0.048, 0.58);
    }
    for (const side of [-1, 1]) {
      const p = point(side * 1.12, v + 0.183, height + 0.01);
      posts.oval(0x4d4041, ...p, 0.031, 0.011, 0.031, 5);
      const t = 0.096 + rng() * 0.19;
      posts.cord(
        0x785035,
        0.008,
        [
          point(side * 0.178, v + t, height + 0.007),
          point(side * 0.59, v + t + 0.023, height + 0.009),
          point(side * 0.86, v + t, height + 0.005),
        ],
        3
      );
    }
  }
  const planks = boards.attach(parent, 'launch boards', false);
  planks.receiveShadow = true;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const distance = 0.53 + 2.36 * i;
      const [x, y, z] = point(side * 1.31, distance, 0);
      const top = y + 0.93 - 0.02 * i + 0.09 * rng();
      posts.loft(
        0x855034,
        [
          [y - 0.34, 0.162, 0.161, z, x, 0x3b3533],
          [y + 0.16, 0.168, 0.166, z, x, 0x644535],
          [top - 0.26, 0.141, 0.144, z, x],
          [top - 0.07, 0.155, 0.149, z, x, 0xb67145],
          [top, 0.13, 0.132, z, x, 0xdb9c68],
        ],
        9
      );
      for (let k = 0; k < 3; k++) {
        const ring: Point[] = [];
        for (let j = 0; j <= 10; j++)
          ring.push([
            x + 0.153 * Math.sin((j * Math.PI) / 5),
            top - 0.158 - 0.041 * k,
            z + 0.154 * Math.cos((j * Math.PI) / 5),
          ]);
        posts.cord(k === 1 ? 0xb68a51 : 0xedc686, 0.025, ring);
      }
      if (i > 0) {
        const rope: Point[] = [];
        for (let j = 0; j <= 8; j++) {
          const f = j / 8;
          rope.push(point(side * 1.31, distance - 2.36 * f, 0.72 - 0.19 * Math.sin(Math.PI * f)));
        }
        posts.cord(0xe5bc80, 0.029, rope);
      }
    }
  }
  // Loops of line and the two cork floats provide a sightline to the launch.
  for (let i = 0; i < 4; i++) {
    const loop: Point[] = [];
    for (let j = 0; j <= 16; j++) {
      const a = (j * Math.PI) / 8,
        r = 0.328 - 0.032 * i;
      loop.push(point(1.762 + r * Math.sin(a), 0.375 + r * Math.cos(a), 0.054 + 0.044 * i));
    }
    posts.cord(0xe5b575, 0.036, loop);
  }
  for (const s of [-1, 1]) {
    const [x, y, z] = point(s * 1.46, 4.72, 0.32);
    posts.loft(
      0xc03b27,
      [
        [-0.24, 0.05],
        [-0.13, 0.154],
        [-0.05, 0.164],
        [0.005, 0.16],
        [0.108, 0.14],
        [0.224, 0.044],
      ].map(([h, r], j) => [y + h, r, r, z, x, j === 2 || j === 3 ? 0xffddad : 0xc03b27]),
      9
    );
  }
  posts.attach(parent, 'rope and float line');
}

export function shingle(parent: THREE.Group, low: boolean) {
  const m = new Surface(),
    rng = makeRng(7541);
  const stone = [0x827772, 0x947e6f, 0x6c6660, 0xbaa48a, 0xcab99b];
  // Cleaved slate brows and rounded scree. Keep a broad, bare strip for wading.
  for (const [cx, cz, size] of [
    [-16.7, 46.7, 1.3],
    [-17.7, 49.8, 1.05],
    [-16.9, 54, 0.86],
    [-7.1, 50.4, 0.82],
    [-4.3, 51.9, 0.94],
    [1.7, 53.4, 0.67],
    [10.4, 49.2, 0.94],
    [-14.2, 40.3, 0.72],
  ]) {
    for (let j = 0; j < 11; j++) {
      const angle = rng() * Math.PI * 2;
      const r = size * (j === 0 ? 1 : 0.14 + rng() * 0.44);
      const x = cx + Math.cos(angle) * (size - r) * 2.4,
        z = cz + Math.sin(angle) * (size - r) * 1.43;
      const y = heightAt(x, z) - 0.06;
      const c = stone[j % 3];
      m.loft(
        c,
        [
          [y - 0.41 * r, r * 0.91, r * 0.64, z, x, 0x393c45],
          [y + 0.138 * r, r, r * 0.689, z, x, 0x57555a],
          [y + 0.446 * r, r * 0.812, r * 0.57, z, x - 0.1 * r],
          [y + 0.617 * r, r * 0.516, r * 0.415, z, x - 0.24 * r, 0xb8a38c],
        ],
        7,
        ([a, b, d], t) => [a, b + 0.083 * r * Math.cos(3 * t) + 0.076 * (a - x), d + 0.082 * r * Math.sin(2 * t)]
      );
    }
  }
  for (let i = 0; i < (low ? 175 : 340); i++) {
    const z = 29 + rng() * 19;
    const x = i % 3 === 0 ? rng() * 18 - 11 : lane(z) + (rng() > 0.5 ? 1 : -1) * (0.47 + rng() * 0.94);
    if (track(x, z) > 1.59) continue;
    const r = 0.034 + rng() ** 3 * 0.148;
    m.oval(stone[i % 5], x, heightAt(x, z) + 0.012, z, r, 0.43 * r, r * (0.44 + rng() * 0.57), 5);
  }
  const rocks = m.attach(parent, 'sea slate and path gravel');
  rocks.receiveShadow = true;
}
