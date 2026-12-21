/**
 * Day/night cycle: gradient sky dome, orbiting sun + counter-orbiting moon,
 * hemisphere ambient, stars that fade in at night. Owns world time.
 */
import * as THREE from 'three';
import { makeRng } from './terrain';
import { Atmosphere, cloudBanks, skydome } from './atmosphere';
import { store } from '../core/store';

const DAY_LENGTH = 360; // seconds for a full cycle

// Preserve the original gameplay curve for sleep, music, shooting stars and NPCs.
function solarPower(time: number) {
  const t = Math.min(time, 1 - time);
  if (t < 0.22) return (0.05 * t) / 0.22;
  if (t < 0.28) return 0.05 + (0.5 * (t - 0.22)) / 0.06;
  return Math.min(1, 0.55 + (0.45 * (t - 0.28)) / 0.12);
}

export class Sky {
  /** 0..1 time of day; starts mid-morning */
  time = 0.34;
  readonly sun: THREE.DirectionalLight;
  private readonly moon: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly dome: THREE.Mesh;
  private readonly stars: THREE.Points;
  readonly palette = new Atmosphere();
  private readonly clouds?: THREE.Mesh;
  private readonly fog = new THREE.Fog(0xbfe3ef, 28, 250);
  readonly waterColor = new THREE.Color();
  private readonly deep = new THREE.Color(0x052442);
  private readonly lagoon = new THREE.Color(0x19849a);

  constructor(scene: THREE.Scene, low: boolean) {
    this.palette.sample(this.time);
    this.dome = skydome(this.palette);
    this.dome.frustumCulled = false;
    scene.add(this.dome);
    if (!low) {
      this.clouds = cloudBanks(this.palette);
      scene.add(this.clouds);
    }

    this.sun = new THREE.DirectionalLight(0xffeac2, 1.0);
    this.sun.castShadow = true;
    const resolution = low ? 1024 : 2048;
    this.sun.shadow.mapSize.set(resolution, resolution);
    const s = 58;
    this.sun.shadow.camera.left = -s;
    this.sun.shadow.camera.right = s;
    this.sun.shadow.camera.top = s;
    this.sun.shadow.camera.bottom = -s;
    this.sun.shadow.camera.far = 400;
    this.sun.shadow.bias = -0.00028;
    this.sun.shadow.normalBias = 0.055;
    scene.add(this.sun, this.sun.target);

    this.moon = new THREE.DirectionalLight(0x739bff, 0.0);
    scene.add(this.moon, this.moon.target);

    this.hemi = new THREE.HemisphereLight(0xbfe3ef, 0x7f9c53, 0.8);
    scene.add(this.hemi);

    // stars
    const rng = makeRng(77);
    const N = 700;
    const positions = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(rng() * 0.95); // upper hemisphere
      const r = 500;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.7,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    scene.add(this.stars);

    scene.fog = this.fog;
    scene.background = this.fog.color;
  }

  /** jump straight to morning (a lean-to's "Sleep until morning"); the natural midnight
   *  wrap increments the day counter on its own, so a late-evening jump has to do it here */
  sleepToMorning() {
    if (this.time > 0.5) store.set({ day: store.get().day + 1 });
    this.time = 0.27;
  }

  /** 0 = full night, 1 = full day */
  get daylight(): number {
    return THREE.MathUtils.smoothstep(solarPower(this.time), 0.02, 0.6);
  }

  update(dt: number, focus: THREE.Vector3) {
    const prev = this.time;
    this.time = (this.time + dt / DAY_LENGTH) % 1;
    if (this.time < prev) store.set({ day: store.get().day + 1 });

    const p = this.palette;
    p.sample(this.time);
    const power = solarPower(this.time);
    const daylight = this.daylight;
    this.sun.position.copy(focus).addScaledVector(p.direction, 160);
    this.sun.target.position.copy(focus);
    this.sun.color.copy(p.sun);
    this.sun.intensity = power * 2.65;
    this.sun.castShadow = power > 0.05;
    this.moon.position.copy(focus).addScaledVector(p.direction, -160);
    this.moon.target.position.copy(focus);
    this.moon.intensity = (1 - daylight) * 0.8;
    this.hemi.intensity = p.intensity;
    this.hemi.color.copy(p.fill);
    this.hemi.groundColor.copy(p.bounce);

    this.stars.position.copy(focus);
    (this.stars.material as THREE.PointsMaterial).opacity = (1 - daylight) * 0.86;
    this.stars.rotation.y += dt * 0.004;
    this.dome.position.copy(focus);
    if (this.clouds) {
      this.clouds.position.copy(focus);
      this.clouds.rotation.y += dt * 0.002;
    }
  }

  /** Sample the camera after the follow rig moves. Hide the sky below the waterline. */
  setSubmerged(under: boolean) {
    this.dome.visible = !under;
    this.stars.visible = !under && this.daylight < 1;
    if (this.clouds) this.clouds.visible = !under;
    this.fog.near = under ? 4 : 24;
    this.fog.far = under ? 35 : 195 + 85 * this.daylight;
    this.waterColor.copy(this.deep).lerp(this.lagoon, this.daylight);
    if (under) this.fog.color.copy(this.waterColor);
    else this.fog.color.copy(this.palette.horizon).lerp(this.palette.mid, 0.32);
  }
}
