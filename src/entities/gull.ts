/**
 * Biscuit, the first companion. Flies in from seaward when tea hits the bird
 * bath, lands on the rim, and idles there — a proximity-prompt like anything
 * else in interact.ts. All animation off this system's own clock (flightT for
 * the arrival swoop, clock for perched idle), same pattern as player.ts.
 */
import * as THREE from 'three';
import { biscuit } from '../art/biscuit';
import { interactions } from '../core/interact';
import { store } from '../core/store';
import { makeRng } from '../world/terrain';

const FLY_SECONDS = 4.5;
const SEAWARD_DIST = 35;
const START_HEIGHT = 15;

export type GullState = 'away' | 'flying' | 'perched';

export class Gull {
  readonly group: THREE.Group;
  state: GullState = 'away';
  onChat: () => void = () => {};

  private clock = 0;
  private flightT = 0;
  private flightSeconds = FLY_SECONDS;
  private bathPerch: THREE.Vector3 | null = null;
  private firePerch: THREE.Vector3 | null = null;
  private curve: THREE.QuadraticBezierCurve3 | null = null;
  private restHeading = 0;
  private interactRemove: (() => void) | null = null;

  private readonly bird;
  private folded = 1;

  // fixed-phase variety (no Math.random — deterministic per the world-gen rule)
  private flutterPhase: number;
  private turnPhase: number;

  constructor() {
    const rng = makeRng(90210);
    this.flutterPhase = rng() * 4.5;
    this.turnPhase = rng() * Math.PI * 2;

    this.group = new THREE.Group();
    this.group.visible = false;

    this.bird = biscuit(this.group);
    this.pose(0, 0, 0);
  }

  private pose(dt: number, flight: number, curiosity: number) {
    const { wings, chest, head, feet, chin } = this.bird;
    const t = this.clock;
    this.folded = THREE.MathUtils.damp(this.folded, 1 - flight, 14, dt);
    const f = this.folded;
    const flap = Math.sin(16 * t) * (1 - f);
    const flutter = Math.max(0, 1 - ((t + this.flutterPhase) % 4.5) * 2);
    chest.position.y = 0.411 + 0.013 * Math.sin(2.8 * t) + 0.026 * flap - 0.06 * f * (1 - f) * 4;
    chest.rotation.x = -0.14 * (1 - f) + 0.046 * Math.sin(t * 2);
    feet.scale.y = 0.28 + 0.72 * f;
    feet.position.y = 0.203 * (1 - f);
    feet.rotation.x = -0.58 * (1 - f);
    const glance = Math.sin(t * 1.9 + this.turnPhase);
    head.rotation.set(
      0.15 * (1 - f) - 0.16 * curiosity + 0.061 * Math.cos(t * 3),
      0.27 * glance * f,
      f * (0.11 + 0.23 * curiosity) * Math.tanh(3 * glance)
    );
    chin.rotation.x = 0.31 * f * Math.max(0, Math.sin(t * 7)) ** 6 * curiosity;
    for (const { arm, wrist, side } of wings) {
      arm.rotation.set(
        f * 1.16,
        side * 1.53 * f,
        side * (0.64 * flap - 0.087 * f + (side > 0 ? 0.29 * f * Math.sin(3.14 * flutter) : 0))
      );
      wrist.rotation.y = side * (0.09 + 0.081 * f);
      wrist.rotation.z = side * ((1 - f) * 0.35 * Math.sin(t * 16 - 0.96) + f * 0.14);
      wrist.scale.x = 1 - 0.36 * f;
    }
  }

  /** The bath stays home. A shared cup brings Biscuit to a stone by the fire. */
  flyTo(perch: THREE.Vector3, destination: 'bath' | 'fire' = 'bath') {
    const visitFire = destination === 'fire';
    if (visitFire && this.firePerch === perch) return;
    if (!visitFire) this.bathPerch = perch;
    this.firePerch = visitFire ? perch : null;
    this.interactRemove?.();
    this.interactRemove = null;
    const dir = new THREE.Vector3(perch.x, 0, perch.z);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();
    const nearby = this.group.visible && this.group.position.distanceTo(perch) < SEAWARD_DIST;
    const start = nearby
      ? this.group.position.clone()
      : perch.clone().addScaledVector(dir, visitFire ? 10 : SEAWARD_DIST);
    if (!nearby) start.y += visitFire ? 6 : START_HEIGHT;
    this.flightSeconds = nearby || visitFire ? Math.min(2.5, 0.8 + start.distanceTo(perch) / 12) : FLY_SECONDS;
    const control = new THREE.Vector3(
      THREE.MathUtils.lerp(start.x, perch.x, 0.5),
      Math.max(start.y, perch.y + 4),
      THREE.MathUtils.lerp(start.z, perch.z, 0.5)
    );
    this.curve = new THREE.QuadraticBezierCurve3(start, control, perch.clone());
    this.flightT = 0;
    this.state = 'flying';
    this.group.visible = true;
    this.group.position.copy(start);
  }

  private landAt(perch: THREE.Vector3) {
    this.state = 'perched';
    this.group.position.copy(perch);
    this.group.rotation.z = 0;
    this.restHeading = this.group.rotation.y;
    if (!this.interactRemove) {
      this.interactRemove = interactions.add({
        label: () => (store.get().gullMet ? 'Chat with Biscuit' : 'Talk to the seagull'),
        position: this.group.position,
        range: 3,
        priority: 2,
        action: () => this.onChat(),
      });
    }
  }

  update(dt: number, playerPos: THREE.Vector3) {
    if (this.state === 'away') return;
    this.clock += dt;

    if (this.firePerch && this.bathPerch && playerPos.distanceTo(this.firePerch) > 5) {
      this.flyTo(this.bathPerch);
    }
    if (this.state === 'flying' && this.curve) {
      this.flightT = Math.min(1, this.flightT + dt / this.flightSeconds);
      const pos = this.curve.getPoint(this.flightT);
      this.group.position.copy(pos);
      const tangent = this.curve.getTangent(Math.min(0.999, this.flightT));
      this.group.rotation.y = Math.atan2(tangent.x, tangent.z);
      this.group.rotation.z = THREE.MathUtils.lerp(0.32, 0, this.flightT); // bank, level out for landing
      this.pose(dt, 1 - THREE.MathUtils.smoothstep(this.flightT, 0.92, 1), 0);
      if (this.flightT >= 1) {
        this.landAt(this.curve.getPoint(1));
      }
      return;
    }

    if (this.state === 'perched') {
      // face the player when close, otherwise a slow idle turn
      const dx = playerPos.x - this.group.position.x;
      const dz = playerPos.z - this.group.position.z;
      const dist = Math.hypot(dx, dz);
      const targetHeading =
        dist < 4 ? Math.atan2(dx, dz) : this.restHeading + Math.sin(this.clock * 0.15 + this.turnPhase) * 0.5;
      let d = targetHeading - this.group.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.group.rotation.y += d * Math.min(1, 3 * dt);

      this.pose(dt, 0, 1 - THREE.MathUtils.smoothstep(dist, 2, 4));
    }
  }
}
