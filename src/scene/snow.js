import * as THREE from 'three';
import { TAU, mulberry32, range } from './utils.js';
import { groundHeight } from './environment.js';

/* -------------------------------------------------------------------------- */
/*                              Nieve cayendo                                 */
/* -------------------------------------------------------------------------- */

export function buildSnowfall() {
  const rng = mulberry32(1224);
  const count = 4600;
  const height = 28;

  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  const sways = new Float32Array(count);
  const warms = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = range(rng, -27, 27);
    positions[i * 3 + 1] = rng() * height;
    positions[i * 3 + 2] = range(rng, -27, 27);

    // Mezcla de copos pequeños y algunos grandes y cercanos
    const r = rng();
    sizes[i] = r > 0.94 ? range(rng, 0.12, 0.175) : range(rng, 0.05, 0.11);
    speeds[i] = range(rng, 0.72, 1.75) * (r > 0.94 ? 0.85 : 1);
    phases[i] = rng() * TAU;
    sways[i] = range(rng, 0.25, 1.05);
    warms[i] = rng() > 0.72 ? 1 : 0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSway', new THREE.BufferAttribute(sways, 1));
  geometry.setAttribute('aWarm', new THREE.BufferAttribute(warms, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uScale: { value: 1000 },
      uHeight: { value: height },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uScale;
      uniform float uHeight;
      attribute float aSize;
      attribute float aSpeed;
      attribute float aPhase;
      attribute float aSway;
      attribute float aWarm;
      varying float vAlpha;
      varying float vWarm;

      void main() {
        vec3 p = position;
        float fallY = mod(p.y - uTime * aSpeed, uHeight);
        p.y = fallY;
        // Caída en diagonal con suaves vaivenes
        p.x += sin(uTime * 0.55 + aPhase) * aSway + sin(uTime * 1.35 + aPhase * 1.9) * aSway * 0.28;
        p.x -= (uHeight - fallY) * 0.028;
        p.z += cos(uTime * 0.47 + aPhase * 1.3) * aSway * 0.62;

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float dist = max(0.3, -mvPosition.z);
        float sizePx = aSize * uScale * uPixelRatio / dist;
        gl_PointSize = clamp(sizePx, 1.0, 26.0 * uPixelRatio);

        float nearFade = smoothstep(1.3, 4.2, dist);
        float farFade = 1.0 - smoothstep(48.0, 66.0, dist);
        float groundFade = smoothstep(0.0, 0.55, fallY);
        vAlpha = nearFade * farFade * groundFade;
        vWarm = aWarm;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vWarm;

      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float d = length(uv);
        if (d > 1.0) discard;
        float soft = 1.0 - smoothstep(0.35, 1.0, d);
        float core = 1.0 - smoothstep(0.0, 0.52, d);
        vec3 cool = vec3(0.72, 0.84, 1.0);
        vec3 warm = vec3(1.0, 0.93, 0.82);
        vec3 col = mix(cool, warm, vWarm) * (0.95 + core * 0.55);
        float alpha = soft * (0.4 + core * 0.6) * vAlpha * 0.82;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;

  const setViewport = (heightPx, fovDeg, pixelRatio) => {
    material.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    material.uniforms.uPixelRatio.value = pixelRatio;
  };

  const update = (time) => {
    material.uniforms.uTime.value = time;
  };

  return { points, update, setViewport };
}

/* -------------------------------------------------------------------------- */
/*                           Destellos sobre la nieve                         */
/* -------------------------------------------------------------------------- */

export function buildSnowSparkles() {
  const rng = mulberry32(771);
  const count = 460;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const angle = rng() * TAU;
    let radius = range(rng, 6.7, 15);
    if (rng() < 0.35) radius = range(rng, 2.7, 5.0);
    // Evitar la vía y las zonas más profundas del abeto
    if (radius > 5.15 && radius < 6.6) radius += 1.65;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    positions[i * 3 + 0] = x;
    positions[i * 3 + 1] = groundHeight(x, z) + 0.035;
    positions[i * 3 + 2] = z;
    sizes[i] = range(rng, 0.045, 0.115);
    phases[i] = rng() * TAU;
    speeds[i] = range(rng, 0.45, 1.5);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uScale: { value: 1000 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uScale;
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      varying float vTwinkle;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float s = sin(uTime * aSpeed + aPhase);
        vTwinkle = 0.1 + 0.9 * pow(max(0.0, s), 7.0);
        gl_PointSize = clamp(aSize * uScale * uPixelRatio / max(0.3, -mvPosition.z), 1.0, 14.0 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float d = length(uv);
        if (d > 1.0) discard;
        float glow = pow(max(0.0, 1.0 - d), 2.4);
        float core = 1.0 - smoothstep(0.0, 0.35, d);
        vec3 col = vec3(0.78, 0.88, 1.0) * (glow * 0.7 + core * 1.3) * vTwinkle * 1.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 2;

  const setViewport = (heightPx, fovDeg, pixelRatio) => {
    material.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    material.uniforms.uPixelRatio.value = pixelRatio;
  };

  const update = (time) => {
    material.uniforms.uTime.value = time;
  };

  return { points, update, setViewport };
}
