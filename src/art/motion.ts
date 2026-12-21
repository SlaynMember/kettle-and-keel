import * as THREE from 'three';
import { grower } from './grower';
import { heightAt } from '../world/terrain';
import type { PlayerAction } from '../entities/player';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;

export interface Pose {
  speed: number;
  moving: number;
  swimming: boolean;
  airborne: boolean;
  vy: number;
  action: PlayerAction;
  progress: number;
  aboard?: boolean;
}

// The physics root never bobs or scales. Solve the articulated legs to a
// pair of ankle targets, including the difference in ground height on a slope.
export class GrowerMotion {
  private readonly model;
  private clock = 0;
  private stride = 0;
  private prone = 0;
  private landing = 1;
  private wasAirborne = false;
  private readonly feet = [
    { y: 0, z: 0 },
    { y: 0, z: 0 },
  ];

  constructor(private root: THREE.Group) {
    this.model = grower(root);
  }

  update(dt: number, { moving, speed, airborne, vy, swimming, action, progress, aboard }: Pose) {
    const { hips, back, creel, head, blink, brim, scarf, limbs } = this.model;
    const t = (this.clock += dt);
    if (this.wasAirborne && !airborne && !swimming) this.landing = 0;
    this.wasAirborne = airborne;
    this.landing += dt;
    const land = Math.sin(Math.min(1, this.landing / 0.25) * Math.PI);
    const reach = Math.sin(progress * Math.PI);
    const pick = action === 'gather' ? reach : 0;
    const jab = action === 'punch' ? reach : 0;
    const walk = swimming || airborne || aboard ? 0 : moving;
    this.stride = (this.stride + (dt * speed * walk) / 3) % 1;
    const swing = Math.cos((this.stride - 0.17) * TAU) * walk;
    const tuck = airborne ? smoothstep(5.2 - vy, 0, 3) * (1 - smoothstep(-vy, 1, 4.9) * 0.85) : 0;
    const swim = swimming ? 1 : 0;
    this.prone = swimming ? lerp(this.prone, moving, Math.min(1, dt * 4)) : 0;
    const pitch = swim * (0.2 + 1.19 * this.prone);
    const paddle = Math.sin(t * 8) * swim;
    creel.visible = !aboard && !swimming;
    // A single flutter follows the shoulders. Blink timing is independent of frame rate.
    blink.scale.y = 1 - 0.96 * Math.max(0, 1 - Math.abs((t % 4.16) - 2.3) / 0.082);
    scarf.rotation.x = 0.17 * Math.sin(t * 4) + 0.32 * walk + 0.27 * tuck;
    scarf.rotation.y = 0.13 * Math.cos(t * 6);
    brim.rotation.z = 0.024 * swing + 0.07 * land;
    head.rotation.set(
      -0.13 - 0.08 * walk + 0.19 * pick - 0.42 * this.prone,
      0.055 * Math.sin(t * 1.68) - swing * 0.055,
      0.04 * Math.cos(t * 1.21)
    );
    back.rotation.set(
      0.018 + 0.13 * walk + 0.63 * pick + 0.13 * jab + 0.19 * land + 0.16 * tuck + (aboard ? 0.13 : 0),
      swing * 0.18 - 0.25 * jab + 0.21 * pick + (aboard ? 0.35 : 0),
      -0.043 * swing + 0.023 * Math.sin(t * 2)
    );
    back.position.y = 0.008 * Math.sin(t * 2.6);

    const { x, y, z } = this.root.position;
    const sin = Math.sin(this.root.rotation.y),
      cos = Math.cos(this.root.rotation.y);
    let height =
      1.001 -
      walk * (0.054 + 0.063 * Math.cos((this.stride - 0.17) * TAU * 2)) -
      0.265 * pick -
      0.155 * land -
      (aboard ? 0.075 : 0);
    for (let i = 0; i < limbs.length; i++) {
      const { s } = limbs[i];
      const foot = this.feet[i];
      const phase = (this.stride + i * 0.5) % 1;
      // The planted sole travels back at ground speed, then swings clear.
      const flight = clamp((phase - 0.34) / 0.66, 0, 1);
      foot.z =
        walk * (phase < 0.34 ? 0.51 - phase * 3 : -0.51 + 1.02 * smoothstep(flight, 0, 1)) + 0.038 * s * (1 - walk);
      foot.y = 0.135 + walk * 0.365 * Math.sin(Math.PI * flight) ** 2;
      if (airborne) {
        foot.z += s * 0.34 * tuck;
        foot.y += (s < 0 ? 0.36 : 0.18) * tuck;
      } else if (!aboard && !swimming) {
        const ground = heightAt(x + s * 0.196 * cos + foot.z * sin, z + foot.z * cos - s * 0.196 * sin);
        foot.y += clamp(ground - y, -0.24, 0.24);
        height = Math.min(height, foot.y + Math.sqrt(0.914 ** 2 - foot.z ** 2));
      }
    }
    hips.position.set(
      0.035 * swing,
      swimming ? 0.78 + 0.04 * Math.sin(t * 5) : height,
      swimming ? Math.sin(pitch) * 0.61 : 0
    );
    hips.rotation.x = pitch;

    for (let i = 0; i < limbs.length; i++) {
      const { s, arm, elbow, hand, thigh, knee, foot } = limbs[i];
      const target = this.feet[i];
      const drop = height - target.y;
      const bend = Math.acos(clamp(Math.hypot(drop, target.z) / 0.92, 0, 1));
      thigh.rotation.x = swimming ? 0.18 * s * paddle - 0.31 : -Math.atan2(target.z, drop) - bend;
      knee.rotation.x = swimming ? 0.44 + 0.25 * s * paddle : 2 * bend;
      foot.rotation.x = swimming
        ? 0.57
        : -(thigh.rotation.x + knee.rotation.x) + tuck * 0.37 + walk * 0.19 * Math.sin((this.stride + i * 0.5) * TAU);
      // Reach out, pinch, then pull back towards the chest as the knees straighten.
      const pull = pick * smoothstep(progress, 0.42, 0.84);
      const working = s < 0;
      arm.rotation.x = swimming
        ? paddle * s * (0.33 + this.prone) - 0.59
        : -0.48 * s * swing -
          0.12 +
          (working ? -0.28 : 0.51) * pick -
          (working ? 1.36 : 0) * jab +
          s * 0.76 * tuck +
          (aboard ? (working ? 0.37 : -0.44) : 0);
      arm.rotation.z = s * (0.17 + 0.42 * tuck + 0.17 * land + 0.13 * walk + swim * 0.56 - 0.24 * pick);
      elbow.rotation.x = -0.18 - 0.61 * walk - 0.36 * tuck - (working ? 1.38 : 0.5) * pull - (aboard ? 0.42 : 0);
      hand.rotation.x = -0.29 * pull;
      hand.rotation.z = s * 0.44 * pick;
    }
  }
}
