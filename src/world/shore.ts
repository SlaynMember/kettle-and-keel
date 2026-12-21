import * as THREE from 'three';
import { Surface } from '../art/mesh';
import { heightAt, makeRng } from './terrain';
import { landing, shingle } from './landing';
import { lane, track } from './coast';
import type { PlacedStructure } from '../core/store';

class LeafMaterial extends THREE.MeshLambertMaterial {
  constructor(
    readonly wind: { value: number },
    focus: THREE.Vector3,
    hedge: boolean
  ) {
    super({ vertexColors: true, side: THREE.DoubleSide });
    this.customProgramCacheKey = () => (hedge ? 'tea' : 'sedge');
    this.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // Diffuse light through thin leaves keeps the shaded faces green.
        outgoingLight+=diffuseColor.rgb*vec3(.113,.157,.102);
        #include <opaque_fragment>
      `
      );
      shader.uniforms.breeze = wind;
      shader.uniforms.walker = { value: focus };
      shader.vertexShader =
        `uniform float breeze; uniform vec3 walker; attribute float bend;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          float gust=sin(position.x*.77+position.z*.53+breeze*1.78);
          vec2 away=position.xz-walker.xz;
          float brush=(1.-smoothstep(.14,.84,length(away)))*(1.-smoothstep(1.,1.7,abs(walker.y-position.y)));
          transformed.x+=bend*(.64*gust+.32*sin(3.6*breeze+position.z*2.3)+.38)*${hedge ? '.036' : '.133'};
          transformed.xz+=away*brush*bend*.49;
          transformed.y-=bend*brush*${hedge ? '.62' : '.32'};
        `
        );
    };
  }
}

class Plants extends Surface {
  private weights: number[] = [];
  base = 0;
  override vertex(x: number, y: number, z: number, tint: number, light = 1) {
    this.weights.push(Math.max(0, y - this.base));
    return super.vertex(x, y, z, tint, light);
  }
  override geometry() {
    const geo = super.geometry();
    geo.setAttribute('bend', new THREE.Float32BufferAttribute(this.weights, 1));
    return geo;
  }

  // A folded blade with a darker root, a lifted midrib and a tapered tip.
  blade(x: number, y: number, z: number, a: number, reach: number, h: number, w: number, c: number) {
    const u = Math.cos(a),
      v = Math.sin(a);
    const i = this.vertex(x, y, z, c, 0.47);
    this.vertex(x + reach * 0.37 * u - v * w, y + h * 0.62, z + reach * 0.37 * v + u * w, c, 0.85);
    this.vertex(x + reach * 0.37 * u + v * w, y + h * 0.67, z + reach * 0.37 * v - u * w, c, 0.96);
    this.vertex(x + reach * u, y + h, z + reach * v, c, 1.32);
    this.quad(i, i + 1, i + 2, i + 3);
  }
}

function tea(m: Plants, x: number, y: number, z: number, rng: () => number, low: boolean) {
  const green = [0x6aa037, 0x7cab38, 0x549343, 0x80ad41][Math.floor(rng() * 4)];
  const h = 0.79 + rng() * 0.154;
  const w = 0.72 + rng() * 0.083;
  m.base = y;
  // Plucked into long curved ridges with a dense dark skirt and lime flush.
  m.loft(
    green,
    [
      [y - 0.24, 0.62, 0.52, z, x, 0x243f2d],
      [y + 0.279, 0.772, w * 0.94, z, x, 0x295e33],
      [y + h * 0.704, 0.754, w, z, x, 0x428331],
      [y + h * 0.932, 0.642, w * 0.765, z, x, green],
      [y + h, 0.393, w * 0.33, z, x, 0x98bb4d],
    ],
    9,
    ([px, py, pz], a, k) => [px, py + 0.068 * Math.sin(3 * a + x + k), pz]
  );
  for (let j = 0; j < (low ? 14 : 27); j++) {
    const a = rng() * Math.PI * 2,
      r = Math.sqrt(rng()) * 0.814;
    const px = x + r * Math.cos(a),
      pz = z + r * Math.sin(a);
    const py = y + h - r * r * r * 0.65 - 0.057;
    const c = [0xb3cd59, 0x649a39, 0x508735, 0x97c64c][j % 4];
    m.blade(px, py, pz, a, 0.14 + rng() * 0.128, 0.12 + rng() * 0.122, 0.092, c);
    m.blade(px, py, pz, a + 1.97, 0.167, 0.127, 0.078, green);
    if (j % 2 === 0) {
      const sign = j % 4 === 0 ? 1 : -1;
      m.blade(
        x + (rng() - 0.5) * 1.08,
        y + 0.22 + 0.39 * rng(),
        z + sign * 0.672,
        sign * 1.57 + 0.74 * Math.sin(j),
        0.175,
        0.161,
        0.104,
        0x508331
      );
    }
  }
}

function flower(m: Plants, x: number, y: number, z: number, r: number, tint: number) {
  // Ridged trumpet of a beach bindweed, veined cream on the inside.
  const h = y + r * 2.26;
  m.blade(x, y - 0.157, z, 0.1, r * 0.11, h - y + 0.157, 0.026, 0x4c863b);
  m.loft(
    tint,
    [
      [h - r, 0.19 * r, 0.19 * r, z, x, 0x648f45],
      [h - 0.43 * r, 0.55 * r, 0.55 * r, z, x],
      [h, 0.99 * r, 0.99 * r, z, x, 0xffe7d2],
      [h - 0.044 * r, 0.78 * r, 0.78 * r, z, x, tint],
      [h - 0.62 * r, 0.1 * r, 0.1 * r, z, x, 0xfff6b7],
    ],
    10,
    ([px, py, pz], a, i) => [px, py + (px - x) * 0.47 + (i === 2 ? 0.211 * r * Math.sin(5 * a + 0.9) : 0), pz]
  );
  m.oval(0xffbc35, x, h - 0.174 * r, z, r * 0.244, r * 0.243, r * 0.24, 5);
}

function cluster(m: Plants, x: number, y: number, z: number, rng: () => number, low: boolean, bloom: boolean) {
  m.base = y;
  const sedge = y < 1.07;
  const colours = sedge ? [0x85a451, 0xbbbe68, 0x809747, 0xd6c678] : [0x417d42, 0x6ba046, 0x8eb746, 0xb3bf56];
  const size = 0.72 + 0.85 * rng();
  for (let i = 0; i < (low ? 7 : 13); i++) {
    const a = rng() * Math.PI * 2;
    const dx = Math.sin(a) * 0.21,
      dz = Math.cos(a) * 0.21;
    m.blade(
      x + dx,
      y - 0.057,
      z + dz,
      a,
      size * (0.12 + rng() * 0.19),
      size * (0.135 + rng() * 0.34),
      0.036 + rng() * 0.036,
      colours[i % 4]
    );
  }
  if (bloom) {
    const tint = [0xff8f98, 0xfff4db, 0xf77492, 0xffcc57][Math.floor(rng() * 4)];
    for (let i = 0; i < 3; i++) {
      const a = 2.09 * i + x;
      const px = x + 0.228 * Math.sin(a),
        pz = z + 0.228 * Math.cos(a);
      const r = 0.098 + rng() * 0.085;
      const h = heightAt(px, pz);
      m.blade(px, h, pz, a, 0.243, 0.185, 0.125, 0x3f874e);
      flower(m, px, h + 0.127, pz, r, tint);
    }
  }
}

export class Shore {
  readonly group = new THREE.Group();
  private readonly wind = { value: 0 };
  private readonly trees;
  private readonly meadow;
  private readonly focus = new THREE.Vector3();
  private count = -1;

  constructor(
    wreck: THREE.Vector3 | null,
    private herbs: THREE.Group,
    private low: boolean
  ) {
    this.group.name = 'home cove';
    if (wreck) landing(this.group, wreck);
    shingle(this.group, low);
    this.trees = new THREE.Mesh(new THREE.BufferGeometry(), new LeafMaterial(this.wind, this.focus, true));
    this.meadow = new THREE.Mesh(new THREE.BufferGeometry(), new LeafMaterial(this.wind, this.focus, false));
    this.trees.name = 'tea rows';
    this.meadow.name = 'coastal flowers';
    this.trees.receiveShadow = this.meadow.receiveShadow = true;
    this.trees.castShadow = !low;
    this.group.add(this.trees, this.meadow);
  }

  // Buildings can only be added. Replant just on load and on a new placement,
  // never on a timer checkpoint, a brew, a harvest or the boat's autosave.
  clearPlots(plots: PlacedStructure[]) {
    if (this.count === plots.length) return;
    this.count = plots.length;
    const clear = (x: number, z: number, margin: number) =>
      plots.every((p) => Math.hypot(x - p.x, z - p.z) > (p.type === 'lean_to' ? 2.68 : 1.18) + margin);
    const mint = this.herbs.children.map((o) => o.position).filter((p) => p.x > -23 && p.x < 14 && p.z > 23 && p.z < 53);
    const wild = (x: number, z: number, r: number) => mint.every((p) => Math.hypot(x - p.x, z - p.z) > r);
    const rows = new Plants(),
      flowers = new Plants();
    const rng = makeRng(474325);
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 32; i++) {
        const x = -16.25 + i * 0.827;
        const z = 27 + j * 2.297 + 0.104 * x + 0.57 * Math.sin(0.31 * x + j * 0.22);
        const y = heightAt(x, z);
        if (y < 1.54 || track(x, z) < 1.94 || !clear(x, z, 0.9) || !wild(x, z, 1.55)) continue;
        if (j > 5 && (x < -13 || x > 6)) continue;
        tea(rows, x, y, z, makeRng(8331 + i + j * 32), this.low);
      }
    // Tufts collect on the verge and in patches above the salt line. Keep
    // the blue Seamint spikes, the hearth and the working ramp clear.
    for (let i = 0; i < (this.low ? 1130 : 2100); i++) {
      const z = 29 + rng() * 22;
      const x = i % 4 === 1 ? lane(z) + (rng() < 0.5 ? -1 : 1) * (1.1 + rng() * 1.15) : rng() * 30 - 19;
      const y = heightAt(x, z);
      const gap = track(x, z);
      if (
        y < 0.49 ||
        gap < 0.87 ||
        !wild(x, z, 0.83) ||
        !clear(x, z, 0.36) ||
        Math.hypot(x - 6.5, z - 47.5) < 1.58 ||
        Math.hypot(x + 11.5, z - 47.5) < 2.15
      )
        continue;
      if (gap > 1.75 && Math.sin(2.3 * x + z) + Math.cos(z * 2.62 - x) < 0.34) continue;
      const bloom = (i % 6 === 0 || (gap < 1.53 && i % 4 === 0)) && y > 0.74;
      cluster(flowers, x, y, z, makeRng(741 + i), this.low, bloom);
    }
    this.trees.geometry.dispose();
    this.meadow.geometry.dispose();
    this.trees.geometry = rows.geometry();
    this.meadow.geometry = flowers.geometry();
  }

  update(dt: number, player: THREE.Vector3) {
    this.wind.value += dt;
    this.focus.copy(player);
    this.group.visible = Math.abs(player.x + 4) < 76 && Math.abs(player.z - 40) < 76;
  }
}
