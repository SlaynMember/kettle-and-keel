import * as THREE from 'three';

// Small modelling vocabulary for the figures and the coast. Bake all the
// different fabrics, stripes, edges and trim of a rigid piece into one draw.
export type Point = [number, number, number];
type Ring = [y: number, halfWidth: number, halfDepth: number, z?: number, x?: number, colour?: number];
const paint = new THREE.Color();

export function joint(parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0) {
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(x, y, z);
  parent.add(pivot);
  return pivot;
}

export class Surface {
  private positions: number[] = [];
  private colours: number[] = [];
  private faces: number[] = [];

  vertex(x: number, y: number, z: number, colour: number, light = 1) {
    paint.setHex(colour);
    this.positions.push(x, y, z);
    this.colours.push(paint.r * light, paint.g * light, paint.b * light);
    return this.positions.length / 3 - 1;
  }

  quad(a: number, b: number, c: number, d: number) {
    this.faces.push(a, b, c, b, d, c);
  }

  private join(start: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n);
      this.quad(a - n, b - n, a, b);
    }
  }

  // Horizontal sections, from sole to crown. A section may move off axis,
  // change colour or be sculpted around its circumference.
  loft(colour: number, rings: Ring[], n = 10, shape?: (p: Point, angle: number, ring: number) => Point) {
    rings.forEach(([y, w, d, z = 0, x = 0, tint = colour], r) => {
      const start = this.positions.length / 3;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        const p: Point = [x + Math.sin(a) * w, y, z + Math.cos(a) * d];
        this.vertex(...(shape ? shape(p, a, r) : p), tint);
      }
      if (r) this.join(start, n);
      if (r === 0 || r === rings.length - 1) {
        for (let i = 1; i < n - 1; i++) {
          if (r) this.faces.push(start, start + i, start + i + 1);
          else this.faces.push(start, start + i + 1, start + i);
        }
      }
    });
  }

  oval(colour: number, x: number, y: number, z: number, w: number, h: number, d: number, n = 8, lean = 0) {
    const rings: Ring[] = [];
    const m = Math.max(4, Math.floor(n * 0.58));
    for (let i = 0; i <= m; i++) {
      const a = Math.PI * (i / m - 0.5) * 0.98;
      rings.push([y + h * Math.sin(a), w * Math.cos(a), d * Math.cos(a), z, x + lean * Math.sin(a)]);
    }
    this.loft(colour, rings, n);
  }

  // Transport a cross-section along a line, including closed braids.
  cord(colour: number, radius: number, path: Point[], n = 5) {
    const t = new THREE.Vector3(),
      u = new THREE.Vector3(),
      v = new THREE.Vector3();
    const points = path.map((p) => new THREE.Vector3(...p));
    const closed = points[0].equals(points[points.length - 1]);
    points.forEach((p, i) => {
      t.subVectors(points[i + 1] ?? (closed ? points[1] : p), points[i - 1] ?? (closed ? points.at(-2)! : p)).normalize();
      if (!i) Math.abs(t.y) < 0.93 ? u.set(0, 1, 0) : u.set(1, 0, 0);
      v.crossVectors(t, u).normalize();
      u.crossVectors(v, t);
      const start = this.positions.length / 3;
      for (let j = 0; j < n; j++) {
        const a = (j * Math.PI * 2) / n,
          c = radius * Math.cos(a),
          s = radius * Math.sin(a);
        this.vertex(p.x + u.x * c + v.x * s, p.y + u.y * c + v.y * s, p.z + u.z * c + v.z * s, colour);
      }
      if (i) this.join(start, n);
    });
  }

  geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    geo.setIndex(this.faces);
    geo.computeVertexNormals();
    return geo;
  }

  attach(parent: THREE.Object3D, name: string, shadow = true) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(this.geometry(), material);
    mesh.name = name;
    mesh.castShadow = shadow;
    parent.add(mesh);
    return mesh;
  }
}
