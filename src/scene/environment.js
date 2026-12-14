import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  TAU,
  mulberry32,
  range,
  pick,
  clamp01,
  smoothstep,
  canvasTexture,
  makeGlowTexture,
  makeMoonTexture,
} from './utils.js';

/* -------------------------------------------------------------------------- */
/*                              Relieve del terreno                           */
/* -------------------------------------------------------------------------- */

/** Altura del manto de nieve. El claro central (radio < 7,2) es completamente llano. */
export function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const clearing = smoothstep(7.2, 12.8, r);
  const noise =
    0.55 * Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17 - 0.4) +
    0.28 * Math.sin(x * 0.43 + z * 0.31 + 2.1) +
    0.4 * Math.cos(x * 0.11 - z * 0.19 + 0.5);
  const rise = smoothstep(36, 104, r) * 5.6;
  return clearing * (0.3 + noise * 0.7) + rise;
}

/* -------------------------------------------------------------------------- */
/*                                   Cielo                                    */
/* -------------------------------------------------------------------------- */

/*
 * La luna vive fija en el orbe celeste: su dirección es constante y no depende
 * de la cámara. Se dibuja dentro del shader del cielo, que se pinta antes que
 * cualquier objeto opaco, de modo que montañas, bosque y abeto siempre quedan
 * por delante de ella. Es, por tanto, el elemento más lejano de la escena.
 */
const MOON_AZIMUTH = (249.5 * Math.PI) / 180; // ángulo horizontal en el plano XZ
const MOON_ELEVATION = (8.8 * Math.PI) / 180; // grados sobre el horizonte
const MOON_DIRECTION = new THREE.Vector3(
  Math.cos(MOON_AZIMUTH) * Math.cos(MOON_ELEVATION),
  Math.sin(MOON_ELEVATION),
  Math.sin(MOON_AZIMUTH) * Math.cos(MOON_ELEVATION),
).normalize();
const MOON_RIGHT = new THREE.Vector3().crossVectors(MOON_DIRECTION, new THREE.Vector3(0, 1, 0)).normalize();
const MOON_UP = new THREE.Vector3().crossVectors(MOON_RIGHT, MOON_DIRECTION).normalize();
// El disco lunar mide 0.36 del ancho del canvas (0.72 del semiancho); el resto es halo transparente.
const MOON_HALF_EXTENT = Math.tan((2.2 * Math.PI) / 180) / 0.72;

function createSky() {
  const geometry = new THREE.SphereGeometry(150, 48, 24);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(0x02040f) },
      uMid: { value: new THREE.Color(0x06122e) },
      uHorizon: { value: new THREE.Color(0x0c1e3e) },
      uGlow: { value: new THREE.Color(0x2e4f8f) },
      uWarmGlow: { value: new THREE.Color(0x3c2a3f) },
      uMoonMap: { value: makeMoonTexture() },
      uMoonDir: { value: MOON_DIRECTION.clone() },
      uMoonRight: { value: MOON_RIGHT.clone() },
      uMoonUp: { value: MOON_UP.clone() },
      uMoonHalfExtent: { value: MOON_HALF_EXTENT },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        // La esfera del cielo sigue a la cámara sin rotar: position es una dirección pura.
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      uniform vec3 uWarmGlow;
      uniform sampler2D uMoonMap;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonRight;
      uniform vec3 uMoonUp;
      uniform float uMoonHalfExtent;
      varying vec3 vDir;

      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        float horizonBlend = 1.0 - smoothstep(-0.03, 0.3, h);
        vec3 col = mix(uMid, uHorizon, horizonBlend);
        col = mix(col, uZenith, smoothstep(0.1, 0.78, h));

        // Halo frío del horizonte en la dirección de la luna
        vec3 flatDir = normalize(vec3(dir.x, 0.0, dir.z));
        vec3 moonFlat = normalize(vec3(uMoonDir.x, 0.0, uMoonDir.z));
        float moonGlow = pow(max(dot(flatDir, moonFlat), 0.0), 7.0) * exp(-max(h, 0.0) * 4.5);
        col += uGlow * moonGlow * 0.55;

        // Bruma cálida y tenue en el horizonte opuesto
        float warmGlow = pow(max(dot(flatDir, -moonFlat), 0.0), 4.0) * exp(-max(h, 0.0) * 9.0);
        col += uWarmGlow * warmGlow * 0.45;

        // Luna: se proyecta su textura sobre la bóveda en coordenadas angulares.
        vec2 moonOffset = vec2(dot(dir, uMoonRight), dot(dir, uMoonUp));
        float moonDist = length(moonOffset);
        float halo = 0.095 * exp(-(moonDist * moonDist) / (2.0 * 0.085 * 0.085))
                   + 0.035 * exp(-(moonDist * moonDist) / (2.0 * 0.21 * 0.21));
        col += vec3(0.46, 0.62, 0.98) * halo;

        if (dot(dir, uMoonDir) > 0.0) {
          vec2 moonUv = 0.5 + moonOffset / (2.0 * uMoonHalfExtent);
          if (moonUv.x > 0.0 && moonUv.x < 1.0 && moonUv.y > 0.0 && moonUv.y < 1.0) {
            vec4 moon = texture2D(uMoonMap, moonUv);
            col = mix(col, moon.rgb, moon.a);
            // Un punto extra de luz dentro del disco para que el bloom lo acaricie
            float disc = 1.0 - smoothstep(0.31, 0.36, moonDist / uMoonHalfExtent);
            col += vec3(0.05, 0.045, 0.035) * disc;
          }
        }

        // Dithering para evitar bandas de color
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        col += (n - 0.5) * 0.0018;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

function createStars() {
  const rng = mulberry32(9001);
  const count = 1900;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);

  const palette = [0xdce8ff, 0xffffff, 0xbfd4ff, 0xfff1d6, 0xffe0b0, 0xa9c7ff];
  const bandNormal = new THREE.Vector3(0.32, 0.84, 0.44).normalize();
  const v = new THREE.Vector3();
  const c = new THREE.Color();

  let i = 0;
  let guard = 0;
  while (i < count && guard < count * 30) {
    guard++;
    // Una parte de las estrellas forma una banda tenue tipo Vía Láctea
    const inBand = i > count * 0.68;
    v.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 0.01) continue;
    v.normalize();
    if (v.y < 0.015) continue;
    if (inBand && Math.abs(v.dot(bandNormal)) > 0.2) continue;

    const radius = inBand ? range(rng, 112, 138) : range(rng, 100, 132);
    positions[i * 3 + 0] = v.x * radius;
    positions[i * 3 + 1] = v.y * radius;
    positions[i * 3 + 2] = v.z * radius;

    const horizonFade = smoothstep(0.015, 0.22, v.y);
    const magnitude = Math.pow(rng(), 2.4);
    const big = rng() > 0.985;
    let size = (0.65 + magnitude * 2.35) * horizonFade;
    if (big) size *= 1.9;
    if (inBand) size *= 0.82;
    sizes[i] = Math.max(0.45, size);

    c.setHex(pick(rng, palette));
    const brightness = (0.55 + magnitude * 0.85) * horizonFade * (big ? 1.35 : 1);
    colors[i * 3 + 0] = c.r * brightness;
    colors[i * 3 + 1] = c.g * brightness;
    colors[i * 3 + 2] = c.b * brightness;
    phases[i] = rng() * TAU;
    speeds[i] = range(rng, 0.6, 2.3);
    i++;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float wave = sin(uTime * aSpeed + aPhase);
        vTwinkle = 0.72 + 0.28 * wave;
        vColor = aColor;
        gl_PointSize = aSize * uPixelRatio * (0.85 + 0.3 * wave);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float d = length(uv);
        if (d > 1.0) discard;
        float halo = pow(max(0.0, 1.0 - d), 2.2);
        float core = 1.0 - smoothstep(0.0, 0.42, d);
        vec3 col = vColor * vTwinkle * (halo * 0.75 + core * 0.9) * 1.65;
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
  points.renderOrder = -6;
  points.frustumCulled = false;
  return { points, material };
}

/* -------------------------------------------------------------------------- */
/*                                Montañas lejanas                            */
/* -------------------------------------------------------------------------- */

function createMountainGeometry(seed) {
  const rng = mulberry32(seed);
  const geometry = new THREE.ConeGeometry(1, 1, 7, 5, true);
  geometry.deleteAttribute('uv');
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const rock = new THREE.Color(0x16274a);
  const rockLight = new THREE.Color(0x263e6c);
  const snow = new THREE.Color(0xa8bedf);
  const c = new THREE.Color();

  // Irregularidad por vértice para que cada pico sea distinto
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 0.5; // 0 en la base, 1 en la cima
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const jitter = 1 + (rng() - 0.5) * 0.28 * (1 - y * 0.5);
    pos.setX(i, x * jitter);
    pos.setZ(i, z * jitter);
    pos.setY(i, (y + (rng() - 0.5) * 0.05 * (1 - y)) - 0.5);

    const t = clamp01((pos.getY(i) + 0.5));
    c.copy(rock).lerp(rockLight, clamp01(t + rng() * 0.2));
    c.lerp(snow, smoothstep(0.44, 0.74, t + (rng() - 0.5) * 0.08));
    colors[i * 3 + 0] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function createMountains() {
  const group = new THREE.Group();
  const rng = mulberry32(404);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.2,
  });

  const defs = [
    { a: 12, r: 90, h: 20, w: 38, d: 18, seed: 1 },
    { a: 44, r: 96, h: 16, w: 34, d: 16, seed: 2 },
    { a: 80, r: 88, h: 21, w: 38, d: 17, seed: 3 },
    { a: 118, r: 95, h: 15, w: 32, d: 16, seed: 4 },
    { a: 152, r: 89, h: 19, w: 36, d: 18, seed: 5 },
    { a: 188, r: 96, h: 15, w: 32, d: 15, seed: 6 },
    { a: 226, r: 91, h: 17, w: 34, d: 17, seed: 7 },
    { a: 272, r: 95, h: 15, w: 32, d: 16, seed: 8 },
    { a: 306, r: 90, h: 20, w: 38, d: 18, seed: 9 },
    { a: 338, r: 96, h: 16, w: 32, d: 16, seed: 10 },
  ];

  for (const def of defs) {
    const geometry = createMountainGeometry(def.seed * 37);
    const mesh = new THREE.Mesh(geometry, material);
    const angle = (def.a * Math.PI) / 180;
    const x = Math.cos(angle) * def.r;
    const z = Math.sin(angle) * def.r;
    mesh.position.set(x, def.h / 2 - 1.2 + groundHeight(x, z) * 0.32, z);
    mesh.scale.set(def.w, def.h, def.d);
    mesh.rotation.y = rng() * TAU;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  }
  return group;
}

/* -------------------------------------------------------------------------- */
/*                              Bosque de abetos                              */
/* -------------------------------------------------------------------------- */

function createPineGeometry(layers, seed) {
  const rng = mulberry32(seed);
  const geoms = [];
  const green = new THREE.Color(0x0f3c38);
  const greenLight = new THREE.Color(0x1d5950);
  const snow = new THREE.Color(0xcbdcf2);
  const c = new THREE.Color();

  layers.forEach(([radius, height, y], layerIndex) => {
    const geo = new THREE.ConeGeometry(radius, height, 7, 3, true);
    geo.deleteAttribute('uv');
    geo.rotateY(layerIndex * 0.82 + rng() * 0.4);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const localY = pos.getY(i) + height / 2;
      const t = clamp01(localY / height);
      // Nieve en el borde inferior de cada piso de ramas
      const snowMix = (1 - smoothstep(0.04, 0.4, t + (rng() - 0.5) * 0.06)) * 0.92;
      const shade = 0.82 + rng() * 0.28;
      c.copy(green).lerp(greenLight, clamp01(t * 0.6 + rng() * 0.2)).lerp(snow, snowMix);
      c.multiplyScalar(shade);
      colors[i * 3 + 0] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.translate(0, y, 0);
    geo.computeVertexNormals();
    geoms.push(geo);
  });

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return merged;
}

function createForest() {
  const rng = mulberry32(8821);
  const group = new THREE.Group();

  const pineA = createPineGeometry(
    [
      [1.38, 1.95, 1.2],
      [1.1, 1.78, 2.2],
      [0.83, 1.56, 3.08],
      [0.52, 1.4, 3.92],
    ],
    11,
  );
  const pineB = createPineGeometry(
    [
      [1.08, 1.72, 1.12],
      [0.92, 1.6, 1.93],
      [0.74, 1.46, 2.72],
      [0.55, 1.34, 3.48],
      [0.35, 1.26, 4.18],
    ],
    29,
  );

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: true,
    envMapIntensity: 0.25,
    side: THREE.DoubleSide,
  });

  const counts = [70, 62];
  const files = [pineA, pineB];
  const tint = new THREE.Color();

  files.forEach((geometry, variant) => {
    const mesh = new THREE.InstancedMesh(geometry, material, counts[variant]);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < counts[variant]; i++) {
      const angle = rng() * TAU;
      // Distribución en anillo: ningún árbol invade el claro ni la órbita de la cámara
      const radius = 36 + Math.pow(rng(), 0.8) * 21;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const heightScale = range(rng, 1.4, 2.2) * (variant === 0 ? 1 : 0.94);
      const widthScale = heightScale * range(rng, 0.88, 1.14);
      dummy.position.set(x, groundHeight(x, z) - 0.12, z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.set(widthScale, heightScale, widthScale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const shade = range(rng, 0.8, 1.08);
      tint.setRGB(shade * 0.86, shade * 0.94, shade * 1.06);
      mesh.setColorAt(i, tint);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  });

  return group;
}

/* -------------------------------------------------------------------------- */
/*                              Suelo nevado                                  */
/* -------------------------------------------------------------------------- */

function createGround() {
  const group = new THREE.Group();
  const rng = mulberry32(321);

  const bumpTexture = canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      const r = mulberry32(8);
      for (let i = 0; i < 2600; i++) {
        const x = r() * w;
        const y = r() * h;
        const radius = 0.6 + r() * 3.2;
        const alpha = 0.06 + r() * 0.16;
        const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
        const shade = r() > 0.5 ? 255 : 40;
        g.addColorStop(0, `rgba(${shade},${shade},${shade},${alpha})`);
        g.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, TAU);
        ctx.fill();
      }
    },
    { srgb: false },
  );
  bumpTexture.wrapS = THREE.RepeatWrapping;
  bumpTexture.wrapT = THREE.RepeatWrapping;
  bumpTexture.repeat.set(34, 34);

  const geometry = new THREE.PlaneGeometry(240, 240, 184, 184);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const shadeA = new THREE.Color(0xc4d4f0);
  const shadeB = new THREE.Color(0xf1f6ff);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeight(x, z);
    pos.setY(i, y);
    const variation = 0.5 + 0.5 * Math.sin(x * 0.35 + 0.8) * Math.cos(z * 0.29 - 0.5);
    const r = Math.hypot(x, z);
    const clearTint = clamp01(1 - smoothstep(6, 12, r) * 0.35);
    c.copy(shadeA).lerp(shadeB, clamp01(variation * 0.65 + clearTint * 0.3 + rng() * 0.05));
    colors[i * 3 + 0] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.4,
    bumpMap: bumpTexture,
    bumpScale: 0.22,
  });
  const ground = new THREE.Mesh(geometry, material);
  ground.receiveShadow = true;
  ground.name = 'nieve';
  group.add(ground);

  // Montículos de nieve alrededor del claro
  const driftGeometry = new THREE.SphereGeometry(1, 20, 12);
  const driftMaterial = new THREE.MeshStandardMaterial({
    color: 0xdfeafb,
    roughness: 0.93,
    metalness: 0,
    envMapIntensity: 0.38,
  });
  const driftCount = 0;
  for (let i = 0; i < driftCount; i++) {
    const angle = (i / driftCount) * TAU + range(rng, -0.14, 0.14);
    const radius = i % 3 === 0 ? range(rng, 7.05, 7.9) : range(rng, 8.8, 14.5);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const sx = range(rng, 0.75, 1.7) * (i % 3 === 0 ? 0.5 : 1);
    const sy = range(rng, 0.16, 0.34) * (i % 3 === 0 ? 0.7 : 1);
    const sz = range(rng, 0.65, 1.35) * (i % 3 === 0 ? 0.5 : 1);
    const drift = new THREE.Mesh(driftGeometry, driftMaterial);
    drift.position.set(x, groundHeight(x, z) - sy * 0.15, z);
    drift.scale.set(sx, sy, sz);
    drift.rotation.y = rng() * TAU;
    drift.receiveShadow = true;
    drift.castShadow = false;
    group.add(drift);
  }

  return group;
}

/* -------------------------------------------------------------------------- */
/*                            Farolas y cartel                                */
/* -------------------------------------------------------------------------- */

function createLanterns(glowTexture) {
  const group = new THREE.Group();
  const lanterns = [];

  const iron = new THREE.MeshStandardMaterial({ color: 0x141a25, metalness: 0.72, roughness: 0.42 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe8b55f, metalness: 0.9, roughness: 0.25, envMapIntensity: 1.2 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0xffd896,
    emissive: 0xffb249,
    emissiveIntensity: 2.3,
    roughness: 0.25,
  });
  const snow = new THREE.MeshStandardMaterial({ color: 0xdfeafb, roughness: 0.92 });

  const add = (parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const defs = [
    { a: -54, r: 8.6, facing: 0.6 },
    { a: 106, r: 8.65, facing: 2.1 },
    { a: 228, r: 8.7, facing: 4.3 },
  ];

  defs.forEach((def, index) => {
    const angle = (def.a * Math.PI) / 180;
    const x = Math.cos(angle) * def.r;
    const z = Math.sin(angle) * def.r;
    const y = groundHeight(x, z);
    const post = new THREE.Group();
    post.position.set(x, y - 0.02, z);
    post.rotation.y = def.facing;

    add(post, new THREE.CylinderGeometry(0.17, 0.26, 0.2, 10), iron, 0, 0.1, 0);
    add(post, new THREE.CylinderGeometry(0.1, 0.15, 0.09, 10), gold, 0, 0.245, 0);
    add(post, new THREE.CylinderGeometry(0.052, 0.075, 2.32, 10), iron, 0, 1.44, 0);
    add(post, new THREE.TorusGeometry(0.075, 0.026, 8, 18), gold, 0, 2.48, 0, Math.PI / 2);
    add(post, new THREE.CylinderGeometry(0.12, 0.075, 0.12, 10), iron, 0, 2.64, 0);
    add(post, new THREE.BoxGeometry(0.34, 0.045, 0.34), iron, 0, 2.71, 0);

    // Farol
    add(post, new THREE.BoxGeometry(0.26, 0.34, 0.26), glass, 0, 2.9, 0).castShadow = false;
    const frameGeo = new THREE.BoxGeometry(0.03, 0.37, 0.03);
    for (const fx of [-0.135, 0.135]) {
      for (const fz of [-0.135, 0.135]) {
        add(post, frameGeo, iron, fx, 2.9, fz);
      }
    }
    add(post, new THREE.BoxGeometry(0.34, 0.04, 0.34), iron, 0, 3.09, 0);
    add(post, new THREE.ConeGeometry(0.27, 0.22, 4), iron, 0, 3.22, 0, 0, Math.PI / 4, 0);
    add(post, new THREE.SphereGeometry(0.055, 10, 8), gold, 0, 3.35, 0);
    const cap = add(post, new THREE.SphereGeometry(1, 14, 8), snow, 0.02, 3.255, -0.02, 0, 0.3, 0.18);
    cap.scale.set(0.19, 0.06, 0.17);
    cap.castShadow = false;

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xffb75c,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.position.set(0, 2.9, 0);
    glow.scale.setScalar(1.45);
    post.add(glow);

    const light = new THREE.PointLight(0xffb45c, 6.4, 8.5, 2);
    light.position.set(0, 2.92, 0);
    post.add(light);

    group.add(post);
    lanterns.push({ post, glow, light, phase: index * 2.3 });
  });

  return { group, lanterns };
}

function createSign() {
  const group = new THREE.Group();
  const angle = (27 * Math.PI) / 180;
  const r = 7.55;
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r;
  group.position.set(x, groundHeight(x, z), z);
  group.rotation.y = 0.6;

  const woodMaterial = new THREE.MeshStandardMaterial({ color: 0x3c2015, roughness: 0.86, metalness: 0.02 });
  const boardTexture = canvasTexture(512, 192, (ctx, w, h) => {
    const rng = mulberry32(55);
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#4e2b1a');
    bg.addColorStop(0.5, '#5e3520');
    bg.addColorStop(1, '#3e2114');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Vetas de la madera
    for (let i = 0; i < 46; i++) {
      const y = rng() * h;
      ctx.strokeStyle = `rgba(${rng() > 0.5 ? '20,10,6' : '150,100,62'},${0.06 + rng() * 0.14})`;
      ctx.lineWidth = 1 + rng() * 2.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rng() - 0.5) * 16, w * 0.65, y + (rng() - 0.5) * 16, w, y + (rng() - 0.5) * 8);
      ctx.stroke();
    }
    // Junta central
    ctx.fillStyle = 'rgba(20,10,6,0.55)';
    ctx.fillRect(0, h * 0.52, w, 3);
    // Marco pintado
    ctx.strokeStyle = 'rgba(244,214,154,0.85)';
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(244,214,154,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(25, 25, w - 50, h - 50);

    // Rótulo
    ctx.fillStyle = '#f6dfb0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 66px Georgia, "Times New Roman", serif';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fillText('POLO NORTE', w / 2, h * 0.455);
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.font = '500 16px Georgia, "Times New Roman", serif';
    ctx.fillStyle = 'rgba(244,218,168,0.86)';
    ctx.fillText('·  C A M I N O   D E   L A   I L U S I Ó N  ·', w / 2, h * 0.73);
  });

  const boardMaterial = new THREE.MeshStandardMaterial({
    map: boardTexture,
    roughness: 0.8,
    metalness: 0.04,
    envMapIntensity: 0.45,
  });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.095, 2.2, 9), woodMaterial);
  pole.position.y = 1.1;
  pole.castShadow = true;
  pole.receiveShadow = true;
  group.add(pole);

  const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.82, 0.09), [
    woodMaterial,
    woodMaterial,
    woodMaterial,
    woodMaterial,
    boardMaterial,
    woodMaterial,
  ]);
  board.position.set(0, 1.98, 0.08);
  board.rotation.x = -0.04;
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  const snowMaterial = new THREE.MeshStandardMaterial({ color: 0xe1ecfb, roughness: 0.92 });
  const snowCap = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), snowMaterial);
  snowCap.position.set(-0.58, 2.41, 0.04);
  snowCap.scale.set(0.42, 0.06, 0.09);
  snowCap.rotation.z = 0.03;
  snowCap.receiveShadow = true;
  group.add(snowCap);

  const snowCap2 = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), snowMaterial);
  snowCap2.position.set(0.52, 2.38, 0.03);
  snowCap2.scale.set(0.36, 0.055, 0.09);
  snowCap2.receiveShadow = true;
  group.add(snowCap2);

  return group;
}

/* -------------------------------------------------------------------------- */
/*                              Conjunto del entorno                          */
/* -------------------------------------------------------------------------- */

export function buildEnvironment() {
  const group = new THREE.Group();
  group.name = 'entorno';

  const glowTexture = makeGlowTexture();
  const sky = createSky();
  group.add(sky);

  const stars = createStars();
  group.add(stars.points);

  const mountains = createMountains();
  group.add(mountains);

  group.add(createForest());
  group.add(createGround());

  const lanterns = createLanterns(glowTexture);
  group.add(lanterns.group);
  const sign = createSign();
  group.add(sign);

  // Luces principales de la escena
  const hemi = new THREE.HemisphereLight(0x7597de, 0x1a1c2e, 0.58);
  group.add(hemi);

  const moonLight = new THREE.DirectionalLight(0xa8c4ff, 1.85);
  moonLight.position.set(-9, 17, 11);
  moonLight.target.position.set(0, 3.2, 0);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.left = -11.5;
  moonLight.shadow.camera.right = 11.5;
  moonLight.shadow.camera.top = 14;
  moonLight.shadow.camera.bottom = -7;
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 46;
  moonLight.shadow.bias = -0.0006;
  moonLight.shadow.normalBias = 0.035;
  group.add(moonLight, moonLight.target);

  // Luz de contra que separa las siluetas del fondo
  const rimLight = new THREE.DirectionalLight(0x82b4ff, 0.5);
  rimLight.position.set(10, 9, -12);
  rimLight.target.position.set(0, 4, 0);
  group.add(rimLight, rimLight.target);

  const update = (time, camera) => {
    stars.material.uniforms.uTime.value = time;

    // Cielo y estrellas se trasladan con la cámara sin girar: son direcciones del orbe celeste,
    // no objetos cercanos. Así la luna y las estrellas no se desplazan al orbitar o hacer zoom.
    sky.position.copy(camera.position);
    stars.points.position.copy(camera.position);

    // El cartel se retira cuando la cámara se acerca a él (vista del tren)
    sign.visible = camera.position.distanceTo(sign.position) > 13;

    lanterns.lanterns.forEach((lantern) => {
      const flicker =
        0.86 + 0.09 * Math.sin(time * 5.3 + lantern.phase) + 0.05 * Math.sin(time * 11.7 + lantern.phase * 2.1);
      lantern.glow.material.opacity = 0.36 * flicker + 0.07;
      lantern.light.intensity = 6.2 * flicker;
    });
  };

  const setViewport = (pixelRatio) => {
    stars.material.uniforms.uPixelRatio.value = pixelRatio;
  };

  return { group, update, setViewport, sky, stars, lanterns, moonLight, hemi, rimLight };
}
