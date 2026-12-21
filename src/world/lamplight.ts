import * as THREE from 'three';

// Soft, depth-tested local glow. All lights share a tiny radial alpha mask.
function softMask() {
  const texels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const r = Math.hypot((i % 64) - 31.5, (i >> 6) - 31.5) / 32;
    texels.set([255, 255, 255, 255 * Math.max(0, 1 - r) ** 3], i * 4);
  }
  const mask = new THREE.DataTexture(texels, 64, 64);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  return mask;
}
const mask = softMask();
function glow(size: number) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      color: 0xff8826,
      map: mask,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
  );
  sprite.scale.setScalar(size);
  return sprite;
}

/** Preserve a cool edge and some reflected light on small shapes in silhouette. */
export function skyRim(group: THREE.Group) {
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh && o.material instanceof THREE.MeshLambertMaterial)) return;
    o.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        float rim = 1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        outgoingLight += diffuseColor.rgb * (.083 + .3 * rim*rim) + vec3(.12,.22,.36) * rim*rim*rim;
        #include <opaque_fragment>`
      );
    };
  });
}

export function mastLantern() {
  const lamp = new THREE.Group();
  const brass = new THREE.MeshLambertMaterial({ color: 0xb96325, flatShading: true });
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.46, 0.09), brass);
  post.position.set(0.29, -0.35, 0);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.065, 0.085), brass);
  hook.position.set(0.07, 0.35, 0);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.245, 0.15, 6), brass);
  top.position.y = 0.25;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.16, 0.09, 6), brass);
  base.position.y = -0.21;
  const pane = new THREE.Mesh(
    new THREE.CylinderGeometry(0.158, 0.18, 0.37, 6),
    new THREE.MeshBasicMaterial({ color: 0xffef9a })
  );
  // Narrow brass guards make the burning pane read at normal play distance.
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.38, 0.024), brass);
  guard.position.set(0.085, 0, 0.154);
  const other = guard.clone();
  other.position.x = -0.085;
  lamp.add(guard, other);
  const light = new THREE.PointLight(0xffa34b, 7.5, 5.6, 1.7);
  light.position.set(-0.18, 0.02, -0.1);
  lamp.add(post, hook, top, base, pane, light, glow(2.8));
  lamp.position.set(1.28, 1.48, 0.38);
  return lamp;
}

export function hearth() {
  const g = new THREE.Group();
  const light = new THREE.PointLight(0xff8a32, 0, 8.8, 1.65);
  light.position.y = 1.24;
  const fire = new THREE.Group();
  const orange = new THREE.MeshBasicMaterial({ color: 0xff7421 });
  const lemon = new THREE.MeshBasicMaterial({ color: 0xffec82 });
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.5;
    const core = i === 4;
    const tongue = new THREE.Mesh(
      new THREE.ConeGeometry(core ? 0.31 : 0.157, core ? 0.89 : 0.69, 5),
      core ? lemon : orange
    );
    tongue.position.set(core ? 0 : Math.sin(a) * 0.25, core ? 0.6 : 0.49, core ? 0 : Math.cos(a) * 0.25);
    tongue.rotation.set(0.18 * Math.cos(a), a, core ? -0.16 : -0.36 * Math.sin(a));
    fire.add(tongue);
  }
  const aura = glow(3.9);
  aura.position.y = 0.62;
  fire.add(aura);

  // One small draw for the rising embers, one for the steam off the spout.
  const wisps = (count: number, steam: boolean) => {
    const geometry = new THREE.BufferGeometry();
    const vertices = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute('position', vertices);
    const material = new THREE.PointsMaterial({
      color: steam ? 0xfff4d1 : 0xffb135,
      map: steam ? mask : null,
      size: steam ? 0.55 : 0.046,
      opacity: steam ? 0.35 : 0.89,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.position.set(steam ? 1.37 : 0, 0.48, steam ? 0.4 : 0);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.5);
    g.add(points);
    return (t: number) => {
      for (let i = 0; i < count; i++) {
        const f = (i / count + t * (steam ? 0.68 : 0.51)) % 1;
        const phase = (steam ? 9 * f : i * 7) + t * 2.4;
        const drift = steam ? 0.09 * f : 0.27;
        vertices.setXYZ(i, f * f * 0.38 + Math.sin(phase) * drift, (steam ? 1.12 : 1.65) * f, Math.cos(phase) * drift);
      }
      vertices.needsUpdate = true;
    };
  };
  const sparks = wisps(14, false);
  const steam = wisps(12, true);
  g.add(light, fire);
  let time = 0;
  return {
    group: g,
    update(dt: number, daylight: number) {
      time += dt;
      const f = 1 + 0.064 * Math.sin(time * 11) + 0.038 * Math.sin(time * 19);
      fire.scale.set(f, f + 0.16 * Math.sin(time * 7), f);
      fire.rotation.y = time * 0.65;
      light.intensity = (12 - daylight * 6) * f;
      aura.material.opacity = 1 - daylight * 0.34;
      sparks(time);
      steam(time);
    },
  };
}
