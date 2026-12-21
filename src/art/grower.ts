import { joint, Surface, type Point } from './mesh';
import type { Group } from 'three';

const ink = 0x231f2b,
  hair = 0x362436,
  skin = 0xf2ac79,
  peach = 0xffc58d;
const indigo = 0x294877,
  lapel = 0x53899d,
  linen = 0xffe2b0,
  scarlet = 0xe74428,
  saffron = 0xffbc4d;
const denim = 0x273455,
  boot = 0x48303a,
  sole = 0x211f32;

function loop(y: number, w: number, d: number, z = 0, n = 16): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    pts.push([w * Math.sin(a), y, z + d * Math.cos(a)]);
  }
  pts.push(pts[0]);
  return pts;
}

function portrait(parent: Group) {
  const head = joint(parent, 'head', 0, 0.76, 0.01);
  const m = new Surface();
  // Cheeks stand proud of the chin and the temple. Warm shadow beneath the bangs.
  m.loft(
    skin,
    [
      [0.004, 0.145, 0.14, 0.06, 0, 0xb86550],
      [0.059, 0.27, 0.263, 0.061],
      [0.155, 0.367, 0.32, 0.06],
      [0.267, 0.392, 0.35, 0.041, 0, peach],
      [0.42, 0.392, 0.353, 0.018],
      [0.563, 0.323, 0.28, 0, 0, 0xbb6955],
      [0.64, 0.18, 0.144],
    ],
    16
  );
  m.oval(hair, 0, 0.333, -0.123, 0.425, 0.393, 0.364, 14);
  const eyes = new Surface();
  for (const s of [-1, 1]) {
    m.oval(skin, s * 0.38, 0.22, 0.04, 0.074, 0.102, 0.075);
    m.oval(0xd9785e, s * 0.406, 0.217, 0.092, 0.04, 0.062, 0.028);
    m.oval(0xe68560, s * 0.237, 0.19, 0.327, 0.078, 0.038, 0.022);
    m.oval(hair, s * 0.347, 0.397, 0.143, 0.086, 0.19, 0.107, 9, s * 0.019);
    m.oval(ink, s * 0.292, 0.13, -0.225, 0.087, 0.148, 0.129, 8, s * 0.055);
    // Side-swept locks under the work hat.
    m.oval(hair, s * 0.258, 0.5, 0.268, 0.118, 0.126, 0.096, 9, s * 0.063);
    m.cord(ink, 0.02, [
      [s * 0.094, 0.392, 0.364],
      [s * 0.16, 0.409, 0.347],
      [s * 0.219, 0.396, 0.319],
    ]);
    eyes.oval(ink, s * 0.151, 0, 0.365, 0.046, 0.064, 0.027, 10);
    eyes.oval(0xfff2dd, s * 0.15 - 0.009, 0.022, 0.389, 0.015, 0.018, 0.008, 6);
  }
  m.oval(hair, -0.071, 0.537, 0.319, 0.124, 0.126, 0.086, 9, 0.13);
  m.oval(0x492b36, 0.087, 0.542, 0.307, 0.115, 0.109, 0.098, 10, 0.118);
  m.oval(0xe99767, 0, 0.213, 0.388, 0.041, 0.036, 0.042);
  m.cord(0x713438, 0.012, [
    [-0.085, 0.148, 0.373],
    [-0.052, 0.132, 0.377],
    [0.013, 0.126, 0.382],
    [0.065, 0.143, 0.376],
    [0.09, 0.159, 0.371],
  ]);
  // Tied back at the nape, visible from the following camera.
  m.oval(ink, 0.03, 0.15, -0.394, 0.168, 0.137, 0.134);
  m.oval(scarlet, 0.045, 0.141, -0.463, 0.124, 0.094, 0.104);
  m.oval(hair, 0.065, 0.168, -0.553, 0.166, 0.15, 0.133, 10, 0.04);
  m.attach(head, 'face');
  const blink = eyes.attach(head, 'eyes', false);
  blink.position.y = 0.286;

  // An uneven plaited edge, concentric straw ribs and an indigo sweatband.
  const hat = new Surface();
  const edge = (a: number) => 0.026 * Math.sin(3 * a + 0.4) + 0.039 * Math.cos(a);
  hat.loft(
    0xe8a44e,
    [
      [0.532, 0.433, 0.436, 0, 0, 0x8a482b],
      [0.49, 0.76, 0.699, 0, 0, 0xa56132],
      [0.535, 0.773, 0.706, 0, 0, 0xf6bb5e],
      [0.62, 0.585, 0.566, 0, 0, 0xffd074],
      [0.677, 0.447, 0.456],
      [0.72, 0.425, 0.42],
      [0.826, 0.397, 0.398, 0, 0, 0xffc566],
      [0.901, 0.275, 0.278, 0, 0, 0xfdcd77],
      [0.91, 0.074, 0.086, 0, 0, 0xffda87],
    ],
    28,
    ([x, y, z], a, i) => [x, y + edge(a) * (i < 3 ? 1 : i < 5 ? 0.5 : 0.15), z]
  );
  for (let j = 0; j < 4; j++) {
    const r = 0.762 - j * 0.079;
    const plait = loop(0.515 + j * 0.038, r, 0.703 - j * 0.066, 0, 28);
    plait.forEach((v, i) => (v[1] += edge((i * Math.PI) / 14) * (1 - 0.16 * j)));
    hat.cord(j === 0 ? 0xb36734 : 0xd78c3a, j === 0 ? 0.017 : 0.007, plait);
  }
  hat.loft(
    indigo,
    [
      [0.66, 0.475, 0.48],
      [0.7, 0.449, 0.46],
      [0.754, 0.425, 0.427, 0, 0, 0x426376],
    ],
    24
  );
  hat.cord(saffron, 0.011, loop(0.737, 0.432, 0.438, 0, 24));
  hat.oval(0x558849, 0.451, 0.735, -0.016, 0.049, 0.129, 0.064, 8, 0.073);
  hat.oval(0x9ab43c, 0.455, 0.775, 0.087, 0.04, 0.122, 0.052, 8, 0.038);
  hat.oval(0xffcf55, 0.441, 0.706, 0.069, 0.049, 0.05, 0.052);
  const brim = hat.attach(head, 'reed hat');
  brim.rotation.x = -0.09;
  return { head, blink, brim };
}

function workcoat(parent: Group) {
  const coat = new Surface();
  coat.loft(
    indigo,
    [
      [-0.118, 0.39, 0.29, 0, 0, 0x13284d],
      [-0.08, 0.392, 0.295, 0, 0, lapel],
      [0.016, 0.369, 0.265],
      [0.179, 0.322, 0.241],
      [0.38, 0.35, 0.264],
      [0.539, 0.405, 0.248, 0, 0, 0x365c8e],
      [0.631, 0.357, 0.208, 0, 0, 0x47759a],
      [0.691, 0.208, 0.158],
    ],
    14
  );
  // Wrap front, cloth tie, repaired hem and pack straps.
  coat.loft(
    0x15283c,
    [
      [0.083, 0.354, 0.268],
      [0.16, 0.344, 0.256],
    ],
    14
  );
  coat.cord(0xc07b45, 0.022, loop(0.14, 0.342, 0.26));
  coat.cord(lapel, 0.042, [
    [-0.2, 0.65, 0.121],
    [-0.124, 0.505, 0.254],
    [0.016, 0.367, 0.268],
    [0.219, 0.178, 0.185],
  ]);
  coat.cord(linen, 0.016, [
    [0.161, 0.625, 0.17],
    [0.077, 0.519, 0.258],
    [-0.039, 0.406, 0.27],
  ]);
  coat.oval(0xf4a43a, 0.194, 0.139, 0.226, 0.051, 0.046, 0.028);
  for (const s of [-1, 1]) {
    coat.cord(0x833e2d, 0.038, [
      [s * 0.295, 0.23, -0.286],
      [s * 0.293, 0.61, -0.14],
      [s * 0.277, 0.659, 0.008],
      [s * 0.284, 0.596, 0.159],
      [s * 0.27, 0.421, 0.17],
      [s * 0.3, 0.243, 0.113],
      [s * 0.325, 0.21, -0.032],
    ]);
    coat.cord(0xd69152, 0.014, [
      [s * 0.277, 0.68, 0.008],
      [s * 0.278, 0.601, 0.173],
      [s * 0.261, 0.413, 0.192],
      [s * 0.3, 0.237, 0.127],
    ]);
  }
  for (let i = 0; i < 5; i++)
    coat.cord(linen, 0.008, [
      [0.06 * i - 0.264, -0.028, 0.23 + i * 0.015],
      [0.06 * i - 0.252, 0.003, 0.226 + i * 0.015],
    ]);
  coat.oval(skin, 0, 0.714, 0, 0.183, 0.167, 0.174);
  coat.loft(
    scarlet,
    [
      [0.557, 0.26, 0.227, 0.042, 0, 0xb93022],
      [0.659, 0.342, 0.299],
      [0.742, 0.318, 0.282, 0, 0, 0xff6337],
      [0.778, 0.253, 0.239],
    ],
    14,
    ([x, y, z], a, i) => [x, y - (i === 0 ? 0.153 : 0.035) * Math.max(0, Math.cos(a - 0.19)) ** 6, z]
  );
  coat.oval(0xed4826, 0.272, 0.674, -0.215, 0.138, 0.109, 0.134);
  coat.attach(parent, 'indigo work coat');

  const tail = new Surface();
  tail.loft(
    scarlet,
    [
      [-0.353, 0.024, 0.016, -0.367, 0.218, 0xff692e],
      [-0.24, 0.126, 0.03, -0.232, 0.17],
      [-0.084, 0.092, 0.039, -0.109, 0.108],
      [0, 0.064, 0.04],
    ],
    7
  );
  tail.loft(
    0xc83021,
    [
      [-0.259, 0.023, 0.018, -0.311, 0.014],
      [-0.173, 0.088, 0.037, -0.217, 0.015],
      [0, 0.062, 0.029],
    ],
    7
  );
  const scarf = tail.attach(parent, 'kerchief');
  scarf.position.set(0.285, 0.68, -0.252);

  const basket = new Surface();
  basket.loft(
    0xb36a32,
    [
      [-0.057, 0.228, 0.17, -0.388, 0, 0x653321],
      [0.023, 0.271, 0.192, -0.405],
      [0.425, 0.34, 0.246, -0.414],
      [0.474, 0.34, 0.247, -0.414, 0, 0x58372b],
    ],
    14
  );
  for (let i = 0; i < 9; i++)
    basket.cord(
      i === 8 ? 0xffcc79 : 0xd99047,
      i === 8 ? 0.033 : 0.015,
      loop(0.004 + i * 0.058, 0.269 + i * 0.01, 0.201 + i * 0.007, -0.41, 14)
    );
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    basket.cord(0x864425, 0.014, [
      [0.277 * Math.sin(a), 0.006, -0.41 + 0.2 * Math.cos(a)],
      [0.345 * Math.sin(a), 0.46, -0.418 + 0.25 * Math.cos(a)],
    ]);
    basket.oval(
      [0x58803b, 0x82ac49, 0xa3bf54][i % 3],
      0.233 * Math.sin(a),
      0.482,
      0.156 * Math.cos(a) - 0.41,
      0.066,
      0.087 + (i % 4) * 0.016,
      0.045,
      6,
      0.074 * Math.sin(a)
    );
  }
  const creel = basket.attach(parent, 'creel');
  return { creel, scarf };
}

function limb(hips: Group, back: Group, s: number) {
  const id = s < 0 ? 'R' : 'L';
  const thigh = joint(hips, 'thigh-' + id, s * 0.196, 0, 0);
  const knee = joint(thigh, 'knee-' + id, 0, -0.46, 0);
  const foot = joint(knee, 'boot-' + id, 0, -0.46, 0);
  const leg = new Surface();
  leg.loft(
    denim,
    [
      [-0.536, 0.088, 0.094, 0.02],
      [-0.45, 0.153, 0.151],
      [-0.406, 0.171, 0.17, 0.014, 0, 0x364565],
      [-0.256, 0.188, 0.196, -0.012],
      [-0.102, 0.198, 0.22],
      [0.079, 0.182, 0.207],
    ],
    10
  );
  leg.attach(thigh, 'trousers');
  const shin = new Surface();
  shin.loft(
    denim,
    [
      [-0.411, 0.104, 0.118],
      [-0.269, 0.119, 0.132],
      [-0.202, 0.138, 0.149, 0, 0, 0x3e5671],
      [-0.139, 0.165, 0.163],
      [-0.064, 0.161, 0.155],
      [0.036, 0.148, 0.149],
    ],
    10
  );
  shin.loft(
    lapel,
    [
      [-0.25, 0.128, 0.139],
      [-0.226, 0.151, 0.148],
      [-0.18, 0.152, 0.157],
    ],
    10
  );
  shin.attach(knee, 'rolled cuffs');
  const shoe = new Surface();
  shoe.loft(
    boot,
    [
      [-0.135, 0.129, 0.201, 0.066, 0, sole],
      [-0.105, 0.148, 0.225, 0.077, 0, sole],
      [-0.069, 0.15, 0.225, 0.077, 0, 0xab643a],
      [-0.012, 0.143, 0.212, 0.069],
      [0.045, 0.137, 0.163, 0.023],
      [0.173, 0.131, 0.133],
      [0.192, 0.135, 0.137, 0, 0, 0x89513a],
    ],
    10
  );
  shoe.cord(0xbe7a4b, 0.015, loop(0.115, 0.136, 0.139, 0, 10));
  shoe.attach(foot, 'sea boots');

  const arm = joint(back, 'shoulder-' + id, s * 0.395, 0.531, 0);
  const elbow = joint(arm, 'elbow-' + id, 0, -0.362, 0);
  const hand = joint(elbow, 'hand-' + id, 0, -0.312, 0);
  const sleeve = new Surface();
  sleeve.loft(
    indigo,
    [
      [-0.393, 0.143, 0.146, 0, 0, 0x254165],
      [-0.277, 0.167, 0.157],
      [-0.222, 0.15, 0.17],
      [-0.171, 0.156, 0.166],
      [0.011, 0.15, 0.149, 0, 0, 0x456793],
      [0.097, 0.1, 0.116],
      [0.123, 0.043, 0.041],
    ],
    10
  );
  sleeve.loft(
    lapel,
    [
      [-0.399, 0.149, 0.151],
      [-0.36, 0.159, 0.156, 0, 0, 0x8cb7bc],
      [-0.293, 0.163, 0.162],
    ],
    10
  );
  sleeve.cord(linen, 0.01, loop(-0.313, 0.163, 0.16, 0, 10));
  sleeve.attach(arm, 'work sleeve');
  const wrist = new Surface();
  wrist.loft(
    skin,
    [
      [-0.306, 0.077, 0.076],
      [-0.19, 0.089, 0.095],
      [-0.072, 0.117, 0.116],
      [0.032, 0.106, 0.106],
    ],
    10
  );
  wrist.loft(
    0x233559,
    [
      [-0.308, 0.088, 0.091],
      [-0.23, 0.097, 0.099],
    ],
    10
  );
  wrist.cord(saffron, 0.01, loop(-0.26, 0.097, 0.098, 0, 10));
  wrist.attach(elbow, 'wrist wrap');
  const fingers = new Surface();
  fingers.oval(peach, 0, -0.044, 0.018, 0.089, 0.131, 0.102);
  fingers.oval(skin, -s * 0.052, -0.029, 0.092, 0.053, 0.067, 0.058);
  fingers.attach(hand, 'palm');
  return { s, arm, elbow, hand, thigh, knee, foot };
}

export function grower(parent: Group) {
  const hips = joint(parent, 'hips', 0, 1, 0);
  const back = joint(hips, 'spine');
  return { hips, back, ...workcoat(back), ...portrait(back), limbs: [limb(hips, back, -1), limb(hips, back, 1)] };
}
