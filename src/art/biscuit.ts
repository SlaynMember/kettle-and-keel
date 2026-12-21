import * as THREE from 'three';
import { Surface, joint } from './mesh';

const ivory = 0xfff6dc,
  white = 0xfffdf0,
  grey = 0x93aabd,
  slate = 0x55657b,
  ink = 0x262339;
const gold = 0xffb123,
  ochre = 0xe77721;

// Broad secondaries at the shoulder, four long dark flight feathers at the wrist.
function wing(parent: THREE.Group, side: number) {
  const id = side < 0 ? 'L' : 'R';
  const arm = joint(parent, 'wing-' + id, side * 0.199, 0.021, 0.055);
  arm.rotation.order = 'YZX';
  const coverts = new Surface();
  for (let i = 0; i < 5; i++) {
    const x = side * (0.042 + 0.079 * i);
    coverts.oval(i % 2 ? grey : 0xc1ced3, x, -0.014, -0.09, 0.083, 0.044, 0.187 - i * 0.009, 8);
  }
  coverts.oval(grey, side * 0.192, 0.024, 0.006, 0.276, 0.078, 0.155, 12);
  coverts.oval(0xd9e4e5, side * 0.169, 0.049, 0.048, 0.207, 0.06, 0.11, 10);
  coverts.attach(arm, 'coverts');
  const wrist = joint(arm, 'wrist-' + id, side * 0.364, 0, 0);
  const primaries = new Surface();
  for (let i = 0; i < 4; i++) {
    const d = 0.174 + i * 0.038;
    primaries.oval(i < 2 ? slate : ink, side * d, -0.003 + 0.007 * i, -0.172 + 0.071 * i, d + 0.033, 0.036, 0.077, 9);
    primaries.oval(white, side * d * 1.85, 0.008 + 0.007 * i, -0.172 + 0.071 * i, 0.049, 0.027, 0.038, 7);
  }
  primaries.oval(slate, side * 0.121, 0.034, -0.028, 0.219, 0.067, 0.132, 10);
  primaries.oval(grey, side * 0.074, 0.061, -0.024, 0.178, 0.055, 0.123, 9);
  // Place the mesh origin at the leading primary, so the animated span is measurable.
  const tip = primaries.attach(wrist, 'wingtip-' + id);
  tip.position.set(side * 0.58, 0, 0.04);
  tip.geometry.translate(-tip.position.x, 0, -0.04);
  return { arm, wrist, side };
}

export function biscuit(parent: THREE.Group) {
  const legs = new Surface();
  for (const s of [-1, 1]) {
    legs.cord(ochre, 0.025, [
      [s * 0.09, 0.042, 0.034],
      [s * 0.103, 0.146, -0.015],
      [s * 0.09, 0.28, 0.015],
    ]);
    legs.oval(gold, s * 0.094, 0.036, 0.07, 0.071, 0.034, 0.098);
    for (let i = -1; i <= 1; i++) legs.oval(ochre, s * 0.093 + i * 0.047, 0.022, 0.139, 0.029, 0.023, 0.061, 6);
  }
  const feet = legs.attach(parent, 'webbed feet');
  const chest = joint(parent, 'breast', 0, 0.42, 0);
  const body = new Surface();
  body.loft(
    white,
    [
      [-0.236, 0.091, 0.126, 0.027, 0, grey],
      [-0.177, 0.185, 0.243, 0.015, 0, ivory],
      [-0.062, 0.249, 0.358, -0.028],
      [0.073, 0.259, 0.373, -0.045],
      [0.166, 0.211, 0.263, 0.04],
      [0.259, 0.166, 0.164, 0.14],
    ],
    14
  );
  for (let i = -2; i <= 2; i++) {
    const z = -0.581 + 0.031 * Math.abs(i);
    body.oval(white, 0.066 * i, 0.064, z, 0.071, 0.034, 0.23, 8);
    body.oval(ink, 0.066 * i, 0.065, z - 0.11, 0.071, 0.041, 0.053, 8);
  }
  body.attach(chest, 'black banded tail');
  const head = joint(chest, 'Biscuit', 0, 0.297, 0.169);
  const face = new Surface();
  face.loft(
    white,
    [
      [-0.219, 0.146, 0.122, 0, 0, ivory],
      [-0.14, 0.219, 0.196],
      [0.016, 0.252, 0.234],
      [0.144, 0.208, 0.19, -0.027],
      [0.22, 0.118, 0.119, -0.045],
      [0.241, 0.038, 0.055, -0.062],
    ],
    14
  );
  face.oval(white, -0.029, 0.226, -0.06, 0.056, 0.088, 0.053, 7, -0.062);
  face.oval(ivory, 0.023, 0.207, -0.089, 0.06, 0.071, 0.049, 7, 0.046);
  for (const side of [-1, 1]) {
    face.oval(0xfab84c, side * 0.139, 0.026, 0.183, 0.062, 0.066, 0.049);
    face.oval(ink, side * 0.139, 0.029, 0.198, 0.047, 0.056, 0.044);
    face.oval(white, side * 0.131, 0.047, 0.236, 0.014, 0.017, 0.012, 6);
    face.cord(ink, 0.023, [
      [side * 0.074, 0.079, 0.222],
      [side * 0.156, 0.123, 0.158],
      [side * 0.2, 0.119, 0.109],
    ]);
  }
  face.loft(
    gold,
    [
      [-0.045, 0.099, 0.151, 0.312, 0, 0xa84321],
      [-0.022, 0.11, 0.166, 0.318],
      [0.046, 0.069, 0.097, 0.278],
      [0.058, 0.044, 0.049, 0.231],
    ],
    10
  );
  face.oval(0xf26625, 0, -0.044, 0.454, 0.044, 0.053, 0.052);
  face.attach(head, 'admiral');
  const bill = new Surface();
  bill.oval(ochre, 0, -0.027, 0.119, 0.09, 0.041, 0.134, 9);
  bill.oval(0xc83c24, 0, -0.042, 0.209, 0.051, 0.034, 0.037);
  const chin = bill.attach(head, 'lower bill');
  chin.position.set(0, -0.054, 0.185);

  const wings = [wing(chest, -1), wing(chest, 1)];
  return { feet, chest, head, chin, wings };
}
