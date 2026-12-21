/** Movement, collision and interaction timing. Visual joints live in art/motion. */
import * as THREE from 'three';
import { GrowerMotion } from '../art/motion';
import { heightAt, insideWorld } from '../world/terrain';
import { getWaterLevel } from '../world/tide';
import type { Input } from '../core/input';

const SPEED = 7;
const SWIM_SPEED = 3.6;
const TURN_LERP = 12;
const SWIM_START = 0.8; // terrain this far under the water line = swimming
const SWIM_DRAFT = 0.85; // body sits this far below the surface — the surface cap, never exceeded
const JUMP_SPEED = 5.2;
const GRAVITY = 14;
const PADDLE_UP_RATE = 3.2; // holding Space while swimming
const BUOYANCY_RATE = 1.1; // natural rise back to the surface otherwise
const DIVE_RATE = 2.6; // holding C/Shift/dive button: swim down
const DIVE_FLOOR_GAP = 0.45; // never sink into the seafloor
const HEAD_UNDER = 1.3; // submerged this far below the surface = breath ticks
const BREATH_BASE = 12; // seconds of air; kelp tea raises it
const BREATH_KELP = 26;
const BREATH_REFILL = 6; // refill rate at the surface (seconds of air per second)
export type PlayerAction = 'none' | 'punch' | 'gather';

export class Player {
  readonly group: THREE.Group;
  readonly position: THREE.Vector3;
  /** multiplier from tea buffs */
  speedMult = 1;
  swimming = false;
  /** kelp-tea buff active: deeper lungs (main.ts sets this each frame) */
  kelpLungs = false;
  /** seconds of air left; only drains while the head is under */
  breath = BREATH_BASE;
  /** true while fully submerged (breath draining) */
  underwater = false;
  /** breath ran out — buoyancy overrides the dive until the surface */
  gasping = false;

  /** facing angle; placement ghosts and future companions read it */
  heading = 0;

  private moving = 0;
  private action: PlayerAction = 'none';
  private actionTimer = 0;

  private vy = 0;
  private airborne = false;
  private submerge = 0; // how far fall-momentum has pulled the player below SWIM_Y; paddling/buoyancy floats it back up
  private readonly motion: GrowerMotion;

  constructor(spawn: THREE.Vector3) {
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    this.position = spawn.clone();

    this.motion = new GrowerMotion(this.group);
    this.group.position.copy(this.position);
  }

  /** current lung capacity in seconds (kelp tea deepens it) */
  get breathMax(): number {
    return this.kelpLungs ? BREATH_KELP : BREATH_BASE;
  }

  /** play a short action animation (punch swings the arm, gather crouches) */
  setAction(action: PlayerAction) {
    this.action = action;
    this.actionTimer = 0;
  }

  get busy(): boolean {
    return this.action !== 'none';
  }

  update(dt: number, input: Input, cameraYaw: number) {
    const mx = input.move.x;
    const my = input.move.y;
    const intent = Math.min(1, Math.hypot(mx, my));

    const water = getWaterLevel();
    const groundHere = heightAt(this.position.x, this.position.z);
    this.swimming = groundHere < water - SWIM_START;
    const speed = (this.swimming ? SWIM_SPEED : SPEED) * this.speedMult;

    if (intent > 0.05) {
      const sin = Math.sin(cameraYaw);
      const cos = Math.cos(cameraYaw);
      const dirX = mx * cos - my * sin;
      const dirZ = -my * cos - mx * sin;

      const nx = this.position.x + dirX * speed * intent * dt;
      const nz = this.position.z + dirZ * speed * intent * dt;
      // soft world-edge clamp; the bound is a disc covering both islands
      if (insideWorld(nx, nz)) {
        this.position.x = nx;
        this.position.z = nz;
      }
      const targetHeading = Math.atan2(dirX, dirZ);
      let d = targetHeading - this.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.heading += d * Math.min(1, TURN_LERP * dt);
    }

    this.moving = THREE.MathUtils.lerp(this.moving, intent > 0.05 ? intent : 0, Math.min(1, 10 * dt));

    // vertical: walk the terrain with a jump arc, or swim at (or below) the surface
    const ground = heightAt(this.position.x, this.position.z);
    const swimY = water - SWIM_DRAFT; // the surface cap — never exceeded
    if (this.swimming) {
      if (this.airborne) {
        // hit the water mid-jump — carry a little fall momentum under the surface
        this.submerge = Math.max(this.submerge, Math.min(1.2, -this.vy * 0.1));
        this.airborne = false;
        this.vy = 0;
      }
      // dive down toward the seafloor, or float/paddle back up
      const floorCap = Math.max(0, swimY - (ground + DIVE_FLOOR_GAP));
      if (input.dive && !this.gasping) {
        this.submerge = Math.min(floorCap, this.submerge + DIVE_RATE * dt);
      } else {
        // paddling up (or gasping for air) beats natural buoyancy
        const rising = input.jump || this.gasping ? PADDLE_UP_RATE : BUOYANCY_RATE;
        this.submerge = Math.max(0, this.submerge - rising * dt);
      }
      this.submerge = Math.min(this.submerge, floorCap); // floor rose under us — never clip in
      this.position.y = swimY - this.submerge;
    } else {
      if (!this.airborne && input.jump) {
        this.airborne = true;
        this.vy = JUMP_SPEED;
      }
      if (this.airborne) {
        this.vy -= GRAVITY * dt;
        this.position.y += this.vy * dt;
        if (this.position.y <= ground) {
          this.position.y = ground;
          this.airborne = false;
          this.vy = 0;
          this.submerge = 0;
        }
      } else {
        this.position.y = Math.max(ground, swimY);
      }
    }

    // breath: drains while the head is under, refills fast at the surface.
    // Running dry never hurts — buoyancy just wins until the next gulp of air.
    this.underwater = this.swimming && this.position.y < water - HEAD_UNDER;
    const breathMax = this.breathMax;
    if (this.underwater) {
      this.breath = Math.max(0, this.breath - dt);
      if (this.breath <= 0) this.gasping = true;
    } else {
      this.breath = Math.min(breathMax, this.breath + BREATH_REFILL * dt);
      if (this.submerge < 0.2) this.gasping = false;
    }
    this.breath = Math.min(this.breath, breathMax); // kelp tea wore off mid-dive

    if (this.busy) {
      this.actionTimer += dt;
      if (this.actionTimer >= 0.45) this.action = 'none';
    }
    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.heading, 0);
    this.motion.update(dt, {
      swimming: this.swimming,
      airborne: this.airborne,
      vy: this.vy,
      moving: this.moving,
      speed,
      action: this.action,
      progress: this.busy ? this.actionTimer / 0.45 : 0,
    });
  }

  /** Boarding interrupts either the swim stroke or the last step of a jump.
   * The controller stops ticking at the helm, so clear its travel state now. */
  board() {
    this.swimming = this.underwater = this.gasping = this.airborne = false;
    this.submerge = this.vy = this.moving = 0;
  }

  rideDeck(dt: number, vessel: THREE.Group) {
    this.breath = Math.min(this.breathMax, this.breath + BREATH_REFILL * dt);
    // The seat top is .68 above the keel origin. Follow its actual pitch and roll.
    this.group.position.set(-1.55, 0.68, 0.21).applyQuaternion(vessel.quaternion).add(vessel.position);
    this.group.quaternion.copy(vessel.quaternion);
    this.group.rotateY(Math.PI / 2);
    this.motion.update(dt, {
      aboard: true,
      swimming: false,
      airborne: false,
      vy: 0,
      moving: 0,
      speed: 0,
      action: 'none',
      progress: 0,
    });
  }
}
