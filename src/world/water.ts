import * as THREE from 'three';
import { makeRng } from './terrain';
import { coastMap, coastUV } from './coast';
import { getWaterLevel } from './tide';
import { shafts } from './shafts';
import type { Sky } from './sky';

// A small, seamless cellular tile. Store edge distance and a stable random
// value per cell. The same facets break up reflections and cast the caustics.
function rippleTile() {
  const rng = makeRng(943);
  const sites = Array.from({ length: 64 }, () => [rng(), rng(), rng()]);
  const data = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < 128 * 128; i++) {
    const x = (i % 128) / 16,
      y = (i >> 7) / 16;
    let a = 10,
      b = 10,
      shade = 0;
    for (let u = Math.floor(x) - 1; u <= Math.floor(x) + 1; u++) {
      for (let v = Math.floor(y) - 1; v <= Math.floor(y) + 1; v++) {
        const [sx, sy, s] = sites[(u & 7) + 8 * (v & 7)];
        const d = (u + sx - x) ** 2 + (v + sy - y) ** 2;
        if (d < a) {
          b = a;
          a = d;
          shade = s;
        } else if (d < b) b = d;
      }
    }
    data[i * 4] = Math.min(255, (Math.sqrt(b) - Math.sqrt(a)) * 350);
    data[i * 4 + 1] = shade * 255;
    data[i * 4 + 2] = Math.min(255, Math.sqrt(a) * 192);
    data[i * 4 + 3] = 255;
  }
  const map = new THREE.DataTexture(data, 128, 128);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const wave = /* glsl */ `
  uniform float clock;
  float swell(vec2 p) {
    return sin(p.x * .14 + clock * 1.1) * .22 + cos(p.y * .11 + clock * .7) * .18
         + sin((p.x + p.y) * .05 + clock * .4) * .12;
  }`;

const surface = /* glsl */ `
  ${coastUV}
  varying vec3 world;
  uniform vec3 sea, sky, horizon, sun, lantern, lagoon;
  uniform vec4 hull;
  uniform vec3 focus;
  uniform float clock, day;
  uniform bool submerged;
  uniform sampler2D ripples;
  void main() {
    vec3 view = normalize(world - cameraPosition);
    vec2 uv = world.xz;
    vec3 tile = texture2D(ripples, uv * vec2(.043,.084) + clock * vec2(.011,.006)).rgb;
    vec3 n = normalize(cross(dFdx(world), dFdy(world)));
    float facet = tile.g - .5;
    vec3 color;
    float opacity = 1.;
    if (submerged) {
      // From below the surface the horizon is a ceiling of scattered light.
      float light = max(0., dot(view, normalize(vec3(sun.x, 1.4, sun.z))));
      float windowLight = smoothstep(-.05, .88, view.y + facet*.14 + n.x*.6);
      color = mix(lagoon, vec3(.37,.96,.89) * (.1+.9*day), windowLight);
      color += day * vec3(.6,.92,.84) * pow(light, 10.) * (1.+facet);
    } else {
      float distanceToEye = length(world - cameraPosition);
      float far = smoothstep(40., 310., distanceToEye);
      vec3 incident = sun.y > 0. ? sun : -sun;
      vec2 axis = normalize(incident.xz);
      vec2 across = vec2(-axis.y,axis.x);
      float chop = n.x * 2.1 + n.z * 1.4 + facet * .17;
      float grazing = clamp(-view.y + chop, 0., 1.);
      vec3 skyLight = mix(horizon,sky,smoothstep(.0,.22,grazing));
      vec3 crest = sea * vec3(.32,1.55,1.27);
      color = mix(sea,crest, smoothstep(.14,.9,grazing)) * (1. + chop * 1.5);
      color += skyLight * (.065 + .22 * pow(1. - grazing, 9.));
      // A broken path from the solar or lunar disc to the viewer.
      vec2 stripe = vec2(dot(uv,across)*.083, dot(uv,axis)*.43);
      vec3 glitter = texture2D(ripples, stripe + vec2(.01,-.06)*clock).rgb;
      float d = dot(view.xz,across) + dot(n.xz,across)*1.5 + (glitter.g-.5)*.19;
      float along = abs(incident.y + view.y + chop);
      float alignment = smoothstep(-.15, .24, dot(view.xz,axis));
      float path = exp(-abs(d)*7. - along*2.) * alignment * smoothstep(0.,.046,incident.y);
      float glint = smoothstep(.49, .9, glitter.g + .25 * (1.-glitter.b)) * path;
      vec3 reflection = sun.y > 0. ? mix(vec3(1.,.41,.095),vec3(1.,.94,.72),smoothstep(.05,.44,sun.y))
                                   : vec3(.32,.61,1.);
      color += reflection * (path*.47 + 2.7*glint);
      #ifndef SIMPLE_SEA
        // Small broken patches of foam on the bright facets.
        float glimmer = smoothstep(.74,.92, tile.g) * (1.-smoothstep(.02,.12,tile.r));
        color += vec3(.37,.8,.95) * glimmer * (.075+.28*day) * (1.-far);
      #endif
      color = mix(color, mix(sea,horizon,.47), far*.8);
      // Contact at the keel and a little froth on the waterline.
      vec2 local = uv - hull.xy;
      vec2 q = vec2(dot(local,hull.zw)*.42,dot(local,vec2(-hull.w,hull.z))*.96);
      float r = dot(q,q);
      color *= .49 + .51 * smoothstep(.0,1.8,r);
      float foam = (1.-smoothstep(.0,.34,abs(r - .64 + facet*.43))) * tile.g;
      color += foam * foam * vec3(.33,.54,.6) * (.33+.67*day);
      vec2 toLamp = uv - lantern.xz;
      vec2 ray = normalize(view.xz + vec2(.0001));
      float crossLamp = dot(toLamp, vec2(-ray.y,ray.x));
      float gleam = exp(-dot(toLamp,toLamp)*.26 - abs(crossLamp)*3.);
      color += vec3(1.,.34,.045) * gleam * (.2 + 2.2*tile.g) * (1. - day*.6);
      opacity = mix(.64, .99, smoothstep(.02,.66,1.-grazing));
      // The advancing lip is nearly transparent over sand. A broken second
      // line catches on the bank behind it. Limit the effect to the home cove.
      vec2 shoreUV=coastAt(uv);
      float cove=coastWeight(shoreUV);
      if(cove>0.){
        float depth=world.y-(texture2D(coast,shoreUV).a*8.-4.);
        float shallows=cove*(1.-smoothstep(.08,2.,depth));
        float wavelet=tile.g*.056;
        float lace=1.-smoothstep(.01,.15,tile.r);
        #ifndef SIMPLE_SEA
          vec3 curling=texture2D(ripples,uv*vec2(.151,.224)+vec2(.015,.036)*clock+tile.b*.036).rgb;
          wavelet+=.065*curling.b;
          lace=max(lace*.64,1.-smoothstep(.02,.24,curling.r));
          float ring=length(uv-focus.xz)-mod(clock*.85,1.25);
          float wading=(1.-smoothstep(.0,1.1,abs(world.y-focus.y)))*(1.-smoothstep(.9,1.27,length(uv-focus.xz)));
          color+=vec3(.42,.74,.83)*wading*(1.-smoothstep(.0,.09,abs(ring+wavelet)))*(.09+.47*day);
        #endif
        float lip=1.-smoothstep(.015,.11,abs(depth-wavelet));
        float wash=1.-smoothstep(.0,.16,abs(depth-.26-wavelet-.075*sin(clock*1.2+uv.x*.65)));
        float white=cove*clamp(lip*(.53+lace*.76)+wash*lace*.74,0.,1.);
        color=mix(color,vec3(.047,.598,.51)*(.085+.915*day)+color*.34,shallows*.69);
        color=mix(color,vec3(.82,1.,.975)*(.13+.87*day),white);
        opacity=mix(opacity,.17+.48*smoothstep(.0,1.45,depth),shallows);
        opacity=mix(opacity,.94,white);
      }
      // Let the player see through the near waves during a dive or ascent.
      float diving = smoothstep(1., 2.25, world.y - focus.y);
      opacity = mix(opacity,.34,diving * (1.-smoothstep(12.,26.,distanceToEye)));
    }
    gl_FragColor = vec4(color, opacity);
    #include <colorspace_fragment>
  }`;

export class Water {
  readonly mesh: THREE.Mesh;
  private readonly beams?: THREE.Mesh;
  readonly hull = new THREE.Vector4(5000, 5000, 1, 0);
  private readonly focus = new THREE.Vector3();
  private readonly fire = new THREE.Vector3();
  readonly lantern = new THREE.Vector3(5000, 0, 5000);
  private readonly clock = { value: 0 };
  private readonly tide = { value: 0 };
  private readonly daylight = { value: 1 };
  private readonly submerged = { value: false };
  private readonly lagoon = new THREE.Color();

  constructor(
    private sky: Sky,
    terrain: THREE.Group,
    low: boolean
  ) {
    const steps = low ? 80 : 144;
    const geo = new THREE.PlaneGeometry(2, 2, steps, steps);
    geo.rotateX(-Math.PI / 2);
    const p = sky.palette;
    const shared = {
      clock: this.clock,
      day: this.daylight,
      ripples: { value: rippleTile() },
      coast: { value: coastMap(low) },
      submerged: this.submerged,
      lagoon: { value: this.lagoon },
      focus: { value: this.focus },
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      defines: low ? { SIMPLE_SEA: 1 } : {},
      uniforms: {
        ...shared,
        sea: { value: p.water },
        sky: { value: p.mid },
        horizon: { value: p.horizon },
        sun: { value: p.direction },
        lantern: { value: this.lantern },
        hull: { value: this.hull },
      },
      vertexShader: /* glsl */ `
        varying vec3 world;
        ${wave}
        void main() {
          // Concentrate the grid around the viewer. Sample swell in world
          // coordinates so changing heading never rotates the waves.
          vec2 p = position.xz;
          vec2 xz = p * (60. + 650. * abs(p*p*p)) + cameraPosition.xz;
          world = vec3(xz.x, modelMatrix[3].y + swell(xz), xz.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
        }`,
      fragmentShader: surface,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'home shallows';
    this.mesh.frustumCulled = false;
    // Write the water before transparent leaves, stars, sparks and spray.
    this.mesh.renderOrder = -1;
    if (!low) {
      this.beams = shafts(p.direction, this.clock, this.daylight);
      this.mesh.add(this.beams);
    }

    terrain.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const material: THREE.MeshLambertMaterial = obj.material;
      material.customProgramCacheKey = () => (low ? 'tide' : 'tide-caustics');
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, shared, { tide: this.tide, fire: { value: this.fire } });
        shader.vertexShader =
          'varying vec3 vShore;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvShore=(modelMatrix*vec4(position,1.)).xyz;'
          );
        shader.fragmentShader =
          /* glsl */ `
          ${coastUV}
          varying vec3 vShore;
          uniform vec3 focus, fire;
          uniform sampler2D ripples;
          uniform float tide, day;
          uniform bool submerged;
          uniform vec3 lagoon;
          ${wave}
          ${low ? '#define SIMPLE_SEA' : ''}
          ` +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              /* glsl */ `
            #include <color_fragment>
            vec2 localUV=coastAt(vShore.xz);
            float patchWeight=coastWeight(localUV);
            if(patchWeight>0.){
              vec3 soil=texture2D(coast,localUV).rgb;
              float damp=1.-smoothstep(.06,.77,vShore.y-tide);
              soil*=mix(vec3(1.),vec3(.73,.83,.88),damp);
              #ifndef SIMPLE_SEA
                vec3 grains=texture2D(ripples,vShore.xz*1.15).rgb;
                float flakes=(grains.g-.5)*.13+(grains.b-.4)*.065;
                soil*=1.+flakes+.072*smoothstep(.68,.86,grains.r);
              #endif
              diffuseColor.rgb=mix(diffuseColor.rgb,soil*soil,patchWeight);
            }`
            )
            .replace(
              '#include <opaque_fragment>',
              /* glsl */ `
            float depth = tide + swell(vShore.xz) - vShore.y;
            // A short warm bounce off the hearth, plus contact below boots.
            vec3 delta = vShore - fire;
            float hearth = max(0.,1.-dot(delta,delta)*.044);
            outgoingLight += vec3(.338,.094,.009) * hearth*hearth*hearth * (1.-.9*day);
            vec3 feet = vShore - focus;
            outgoingLight *= .57 + .43 * smoothstep(.02,.89,dot(feet,feet));
            float wash = 1. - smoothstep(.01,.26,abs(depth-.065));
            outgoingLight += vec3(.53,.92,1.) * wash * (.085+.5*day) * (1.-.82*patchWeight);
            if (depth > 0.) {
              outgoingLight *= vec3(.32,.86,.93);
              outgoingLight += lagoon * .35;
              #ifndef SIMPLE_SEA
              if (submerged) {
                vec2 uv = vShore.xz*.062;
                vec3 a = texture2D(ripples, uv + clock*vec2(.009,.014)).rgb;
                vec3 b = texture2D(ripples, uv.yx*.73 - clock*.01 + a.b*.032).rgb;
                float beams = smoothstep(.3,.86,b.b*.5 + a.g*.6);
                float lace = 1. - smoothstep(.0,.15,a.r + b.r*.15);
                outgoingLight *= vec3(.62,.79,.9);
                outgoingLight += vec3(.38,1.,.82) * (.12 + .88*day)
                  * (beams*.19 + lace*(.08 + beams*.45)) * smoothstep(.1,1.,depth);
              }
              #endif
            }
            #include <opaque_fragment>`
            );
      };
    });
  }

  /** Keep vessel motion synchronized with the vertex shader's world-space swell. */
  waveAt(x: number, z: number): number {
    const t = this.clock.value;
    return (
      Math.sin(x * 0.14 + t * 1.1) * 0.22 +
      Math.cos(z * 0.11 + t * 0.7) * 0.18 +
      Math.sin((x + z) * 0.05 + t * 0.4) * 0.12
    );
  }

  update(dt: number, focus: THREE.Vector3, fire: THREE.Vector3 | null) {
    this.focus.copy(focus);
    if (fire) this.fire.copy(fire);
    else this.fire.set(0, -100, 0);
    this.clock.value += dt;
    this.daylight.value = this.sky.daylight;
    this.mesh.position.y = this.tide.value = getWaterLevel();
  }

  setView(camera: THREE.Camera) {
    const { x, y, z } = camera.position;
    const under = y < this.tide.value + this.waveAt(x, z);
    this.submerged.value = under;
    if (this.beams) this.beams.visible = under;
    this.sky.setSubmerged(under);
    this.lagoon.copy(this.sky.waterColor);
    return under;
  }
}
