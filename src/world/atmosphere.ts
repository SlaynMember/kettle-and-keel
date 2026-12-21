import * as THREE from 'three';
import { makeRng } from './terrain';

// One palette for the dome, the sky reflected on the sea and distant haze.
// Colour values are authored in sRGB. All shader mixing happens in linear light.
function palette(
  time: number,
  top: number,
  mid: number,
  horizon: number,
  water: number,
  sun: number,
  fill: number,
  bounce: number,
  cloud: number,
  lining: number,
  intensity: number
) {
  return { time, top, mid, horizon, water, sun, fill, bounce, cloud, lining, intensity };
}
const NIGHT = palette(0, 0x070d28, 0x162d58, 0x476697, 0x092844, 0xffbb83, 0x6684dd, 0x705d95, 0x192c55, 0x5e7da3, 0.72);
// prettier-ignore
const KEYS = [
  NIGHT,
  { ...NIGHT, time: .165 },
  palette(.224, 0x1b255c, 0x765f95, 0xff9976, 0x1b4275, 0xff9061, 0xafa9ef, 0xaa6784, 0x715685, 0xffb193, .92),
  palette(.266, 0x372c82, 0xda6175, 0xffc475, 0x185473, 0xffad58, 0xf3d5ed, 0xcd8990, 0xbb6472, 0xffda8a, 1.22),
  palette(.344, 0x2474b5, 0x82cbdd, 0xffe3ad, 0x1488a3, 0xffd494, 0xd5f0ff, 0xffc594, 0x8caccc, 0xfff1ca, 1.28),
  palette(.49, 0x1754a4, 0x53bada, 0xd4f4f6, 0x047f9d, 0xfff0d9, 0xc2e7ff, 0xffcf9c, 0x78b6db, 0xfff9eb, 1.18),
  palette(.64, 0x2752a1, 0x74b5e2, 0xf9deaf, 0x157c9d, 0xffdcab, 0xc5e5ff, 0xffbd95, 0x8fa5ce, 0xffeed2, 1.24),
  palette(.731, 0x332568, 0xbb547d, 0xffac62, 0x24547e, 0xff9b50, 0xe7bcdb, 0xe77860, 0x953b68, 0xffb968, 1.12),
  palette(.765, 0x172458, 0x655699, 0xfc9384, 0x233f70, 0xff8351, 0xada2ee, 0xab7497, 0x634079, 0xff9892, .96),
  palette(.788, 0x080f38, 0x244595, 0x8e8adb, 0x123667, 0xff8b5d, 0x7894f8, 0x936598, 0x273e81, 0xc48fc0, .84),
  { ...NIGHT, time: .856 },
  { ...NIGHT, time: 1 },
];
const colors = ['top', 'mid', 'horizon', 'water', 'sun', 'fill', 'bounce', 'cloud', 'lining'] as const;

export class Atmosphere {
  top = new THREE.Color();
  mid = new THREE.Color();
  horizon = new THREE.Color();
  water = new THREE.Color();
  sun = new THREE.Color();
  fill = new THREE.Color();
  bounce = new THREE.Color();
  cloud = new THREE.Color();
  lining = new THREE.Color();
  direction = new THREE.Vector3();
  intensity = 1;
  private tmp = new THREE.Color();

  sample(time: number) {
    let i = 1;
    while (i < KEYS.length - 1 && time > KEYS[i].time) i++;
    const a = KEYS[i - 1],
      b = KEYS[i];
    const t = THREE.MathUtils.smoothstep(time, a.time, b.time);
    for (const k of colors) this[k].setHex(a[k]).lerp(this.tmp.setHex(b[k]), t);
    this.intensity = THREE.MathUtils.lerp(a.intensity, b.intensity, t);
    const angle = (time - 0.25) * Math.PI * 2;
    this.direction.set(Math.cos(angle), Math.sin(angle), 0.35).normalize();
  }
}

const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = mat3(modelMatrix) * position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

export function skydome(p: Atmosphere) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(700, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: p.top },
        mid: { value: p.mid },
        edge: { value: p.horizon },
        sun: { value: p.direction },
      },
      vertexShader: vertex,
      fragmentShader: /* glsl */ `
      uniform vec3 topColor, mid, edge, sun;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = max(0., d.y);
        vec3 sky = mix(edge, mid, 1. - exp(-y * 10.));
        sky = mix(sky, topColor, smoothstep(.055, .57, y));
        float side = dot(sun,d);
        float a = max(0., 1. - abs(side));
        float dusk = 1. - smoothstep(.04, .4, abs(sun.y));
        vec3 halo = side > 0. ? mix(vec3(1.,.93,.72), vec3(1.,.42,.09), dusk) : vec3(.31,.64,1.);
        float glow = side > 0. ? 1.3 : .45;
        glow *= smoothstep(-.24, .04, sun.y * sign(side));
        sky += halo * glow * (.42 * exp(-a * 7.) + .68 * exp(-a * 88.) + .6 * exp(-a * 640.));
        // Angular diameters remain constant at gameplay zoom.
        float size = side > 0. ? .0025 : .00135;
        float disc = 1. - smoothstep(size - .00008, size + .00008, a);
        vec3 light = side > 0. ? vec3(1.7,1.25,.68) : vec3(.85,.97,1.);
        sky = mix(sky, light, disc * smoothstep(-.012, .002, d.y));
        gl_FragColor = vec4(sky, 1.);
        #include <colorspace_fragment>
      }`,
    })
  );
}

// One non-indexed mesh of wind-stretched cloud banks. Fixed seed, no noise
// marching or screen-space blur. The low shelf and upper tufts catch different light.
export function cloudBanks(p: Atmosphere) {
  const rng = makeRng(612);
  const base = new THREE.IcosahedronGeometry(1, 1);
  const points = base.getAttribute('position');
  const positions: number[] = [];
  for (let i = 0; i < 21; i++) {
    const a = ((i + rng() * 0.58) * Math.PI * 2) / 21;
    const h = 0.047 + rng() ** 2 * 0.32;
    const width = 0.09 + rng() * 0.24;
    const radius = 385 + rng() * 96;
    for (let j = 0; j < 7; j++) {
      const u = j ? rng() * 1.8 - 0.9 : 0;
      const cx = u * width;
      const sx = j ? width * (0.18 + rng() * 0.39) : width;
      const sy = j ? (0.008 + rng() * 0.046) * (1 - Math.abs(u) * 0.7) : 0.006;
      const cy = h + sy * 0.68;
      for (let k = 0; k < points.count; k++) {
        const x = cx + points.getX(k) * sx;
        const z = 1 + points.getZ(k) * 0.098;
        positions.push(
          radius * (x * Math.cos(a) + z * Math.sin(a)),
          radius * (cy + sy * points.getY(k)),
          radius * (z * Math.cos(a) - x * Math.sin(a))
        );
      }
    }
  }
  base.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      baseColor: { value: p.cloud },
      edge: { value: p.lining },
      sun: { value: p.direction },
      mist: { value: p.horizon },
    },
    vertexShader: vertex,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 baseColor, edge, sun, mist;
      void main() {
        vec3 n = normalize(cross(dFdx(vDir), dFdy(vDir)));
        vec3 dir = normalize(vDir);
        float facing = max(dot(dir,sun), 0.);
        float rim = smoothstep(-.48, 1.18, .78*n.y + .18*dot(n,sun) + .24*facing);
        vec3 color = mix(baseColor,edge, rim * .86);
        // Diffuse the flat underside into the luminous haze at the horizon.
        color = mix(color, mist, .13 * (1.-rim));
        color = mix(mist,color, smoothstep(-.04,.2, dir.y) * .7 + .3);
        color += vec3(.52,.26,.12) * pow(facing, 32.) * smoothstep(-.24, .04, sun.y);
        gl_FragColor=vec4(color, 1.);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geo, mat);
}
