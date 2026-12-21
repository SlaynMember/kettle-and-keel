import * as THREE from 'three';
import { makeRng } from './terrain';

// Shafts are translucent, tapered strips rooted at the surface. They wrap
// outside the underwater fog and use the ordinary depth buffer for occlusion.
export function shafts(sun: THREE.Vector3, clock: { value: number }, day: { value: number }) {
  const rng = makeRng(719);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, 0.5, 0, 1, 0.5, 0, -1, -0.5, 0, 1, -0.5, 0], 3)
  );
  const seeds = new Float32Array(96 * 4);
  for (let i = 0; i < seeds.length; i += 4) {
    seeds[i] = rng() * 60;
    seeds[i + 1] = rng() * 60;
    seeds[i + 2] = 0.3 + rng() ** 2 * 2.7;
    seeds[i + 3] = rng() * 6.28;
  }
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = 96;
  const material = new THREE.ShaderMaterial({
    uniforms: { sun: { value: sun }, clock, day },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform vec3 sun;
      uniform float clock;
      varying float brightness;
      varying vec2 coord;
      void main() {
        vec2 offset = mod(seed.xy-cameraPosition.xz+30.,60.)-30.;
        float d = length(offset);
        float pulse = sin(seed.w + clock*.72);
        brightness = smoothstep(2.,6.,d) * (1.-smoothstep(15.,29.,d)) * (.78+.22*pulse);
        vec2 right = vec2(viewMatrix[0][0],viewMatrix[2][0]);
        float depth = .5-position.y;
        vec2 xz = cameraPosition.xz + offset - sun.xz*depth*7.;
        xz += right*(position.x * seed.z * (.76+depth*.54) + pulse*.42);
        coord = vec2(position.x,depth);
        vec3 p = vec3(xz.x,modelMatrix[3].y-.18-depth*8.8,xz.y);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float day;
      varying float brightness;
      varying vec2 coord;
      void main() {
        float w = abs(coord.x);
        float beam = (1.-smoothstep(.12,1.,w)) * (.8+.2*cos(w*13.));
        float fade = smoothstep(0.,.13,coord.y) * (1.-smoothstep(.22,1.,coord.y));
        gl_FragColor = vec4(.37,.97,.91, brightness*beam*fade*(.035+.148*day));
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
