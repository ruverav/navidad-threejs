import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  TAU,
  mulberry32,
  range,
  pick,
  lerp,
  clamp01,
  smoothstep,
  makeGlowTexture,
  makeFlareTexture,
  createStarShape,
} from './utils.js';

const TREE = {
  tierCount: 13,
  startY: 1.48,
  endY: 9.9,
  baseRadius: 3.72,
  innerRadius: 0.08,
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* -------------------------------------------------------------------------- */
/*                                Geometría base                              */
/* -------------------------------------------------------------------------- */

function createTierData() {
  const tiers = [];
  for (let i = 0; i < TREE.tierCount; i++) {
    const t = i / (TREE.tierCount - 1);
    const attachY = lerp(TREE.startY, TREE.endY, t);
    const outerR = 0.32 + (TREE.baseRadius - 0.32) * Math.pow(1 - t, 0.93);
    const droop = lerp(1.1, 0.22, Math.pow(t, 0.85));
    const width = lerp(0.76, 0.24, t);
    const count = Math.round(lerp(24, 10, Math.pow(t, 0.82)));
    const offset = i * 1.137 + i * i * 0.173;
    tiers.push({ index: i, t, attachY, outerR, droop, width, count, offset });
  }
  return tiers;
}

function tierSpineAt(tier, s) {
  const u = clamp01(s);
  return {
    r: TREE.innerRadius + (tier.outerR - TREE.innerRadius) * u,
    y:
      tier.attachY -
      tier.droop * Math.pow(u, 1.65) +
      0.055 * Math.sin(Math.PI * u),
  };
}

/**
 * Radio de la silueta exterior del abeto a una altura dada.
 * Se interpola la curva suave que pasa por las puntas de cada piso de ramas,
 * de modo que luces, guirnaldas y adornos quedan siempre pegados al follaje.
 */
function createEnvelopeRadius() {
  const tipY = (t) =>
    TREE.startY + (TREE.endY - TREE.startY) * t - lerp(1.1, 0.22, Math.pow(t, 0.85));
  const radiusAt = (t) => 0.32 + (TREE.baseRadius - 0.32) * Math.pow(1 - t, 0.93);
  const minY = tipY(0);
  const maxY = tipY(1);

  return function envelopeRadius(y) {
    if (y <= minY) return radiusAt(0);
    if (y >= maxY) {
      const tip = radiusAt(1);
      return Math.max(0.06, 0.08 + (tip - 0.08) * (1 - (y - maxY) / 0.85));
    }
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (tipY(mid) < y) lo = mid;
      else hi = mid;
    }
    return radiusAt((lo + hi) / 2);
  };
}

/* -------------------------------------------------------------------------- */
/*                              Ramas de abeto                                */
/* -------------------------------------------------------------------------- */

function addBlade(geoms, o) {
  const {
    base,
    dirAngle,
    length,
    width,
    droop,
    segments,
    ridge,
    arch,
    edgeDroop,
    palette,
    brightness,
    frost,
    rng,
  } = o;

  const dx = Math.cos(dirAngle);
  const dz = Math.sin(dirAngle);
  const lx = -dz; // vector lateral (perpendicular en el plano XZ)
  const lz = dx;

  const baseColor = new THREE.Color(palette.base);
  const tipColor = new THREE.Color(palette.tip);
  const ridgeColor = new THREE.Color(palette.ridge);
  const frostColor = new THREE.Color(0xc9dfef);

  const vertexCount = (segments + 1) * 3;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices = [];

  for (let k = 0; k <= segments; k++) {
    const u = k / segments;
    const profile = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.72))), 0.85);
    const cx = base.x + dx * length * u;
    const cz = base.z + dz * length * u;
    const cy = base.y - droop * Math.pow(u, 1.65) + arch * Math.sin(Math.PI * u);
    const halfWidth = width * profile;
    const edgeY = cy - edgeDroop * profile;
    const ridgeY = cy + ridge * profile;

    const edgeColor = baseColor
      .clone()
      .lerp(tipColor, Math.pow(u, 1.15))
      .multiplyScalar(brightness * (0.86 + rng() * 0.2));
    edgeColor.lerp(frostColor, frost * 0.42 * Math.pow(u, 2.1));

    const centerColor = baseColor
      .clone()
      .lerp(tipColor, Math.pow(u, 1.0))
      .lerp(ridgeColor, 0.48 + 0.2 * profile)
      .multiplyScalar(brightness * (0.95 + 0.08 * profile));
    centerColor.lerp(frostColor, frost * Math.pow(u, 1.35) * (0.55 + 0.35 * profile));

    const idx = k * 3;
    // Izquierda
    positions[idx * 3 + 0] = cx - lx * halfWidth;
    positions[idx * 3 + 1] = edgeY;
    positions[idx * 3 + 2] = cz - lz * halfWidth;
    colors[idx * 3 + 0] = edgeColor.r;
    colors[idx * 3 + 1] = edgeColor.g;
    colors[idx * 3 + 2] = edgeColor.b;
    // Nervio central elevado
    positions[(idx + 1) * 3 + 0] = cx;
    positions[(idx + 1) * 3 + 1] = ridgeY;
    positions[(idx + 1) * 3 + 2] = cz;
    colors[(idx + 1) * 3 + 0] = centerColor.r;
    colors[(idx + 1) * 3 + 1] = centerColor.g;
    colors[(idx + 1) * 3 + 2] = centerColor.b;
    // Derecha
    positions[(idx + 2) * 3 + 0] = cx + lx * halfWidth;
    positions[(idx + 2) * 3 + 1] = edgeY;
    positions[(idx + 2) * 3 + 2] = cz + lz * halfWidth;
    colors[(idx + 2) * 3 + 0] = edgeColor.r;
    colors[(idx + 2) * 3 + 1] = edgeColor.g;
    colors[(idx + 2) * 3 + 2] = edgeColor.b;

    if (k < segments) {
      const l0 = k * 3;
      const c0 = l0 + 1;
      const r0 = l0 + 2;
      const l1 = (k + 1) * 3;
      const c1 = l1 + 1;
      const r1 = l1 + 2;
      indices.push(l0, c1, l1, l0, c0, c1, c0, r1, c1, c0, r0, r1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geoms.push(geometry);
}

function createBoughGeometry(tiers, rng) {
  const palettes = [
    { base: 0x0d4030, tip: 0x2b805d, ridge: 0x66af85 },
    { base: 0x104a36, tip: 0x38946c, ridge: 0x7cc295 },
    { base: 0x0b3a2b, tip: 0x277556, ridge: 0x5ea780 },
    { base: 0x12503b, tip: 0x3f9e75, ridge: 0x89cfa2 },
  ];

  const geoms = [];

  for (const tier of tiers) {
    const t = tier.t;
    for (let j = 0; j < tier.count; j++) {
      const angle = tier.offset + (j / tier.count) * TAU + range(rng, -0.12, 0.12);
      const radius = tier.outerR * range(rng, 0.9, 1.06);
      const droop = tier.droop * range(rng, 0.88, 1.14);
      const width = tier.width * range(rng, 0.92, 1.14);
      const palette = pick(rng, palettes);
      const brightness = range(rng, 0.86, 1.1) * lerp(0.97, 1.12, t);
      const frost = clamp01(range(rng, 0.06, 0.2) + t * 0.08 + (rng() > 0.88 ? 0.14 : 0));
      const length = radius - TREE.innerRadius;

      const mainBase = V(
        Math.cos(angle) * TREE.innerRadius,
        tier.attachY,
        Math.sin(angle) * TREE.innerRadius,
      );
      const mainSegments = 6;

      addBlade(geoms, {
        base: mainBase,
        dirAngle: angle,
        length,
        width,
        droop,
        segments: mainSegments,
        ridge: lerp(0.13, 0.055, t),
        arch: 0.055,
        edgeDroop: lerp(0.06, 0.025, t),
        palette,
        brightness,
        frost,
        rng,
      });

      // Ramillas laterales que dan volumen y una silueta plumosa al abeto.
      const sprigDefs = [
        { s: 0.16, side: 1, spread: 0.9 + range(rng, -0.12, 0.12), len: 0.66 },
        { s: 0.29, side: -1, spread: 0.82 + range(rng, -0.12, 0.12), len: 0.65 },
        { s: 0.43, side: 1, spread: 0.74 + range(rng, -0.12, 0.12), len: 0.64 },
        { s: 0.59, side: -1, spread: 0.66 + range(rng, -0.1, 0.1), len: 0.6 },
        { s: 0.75, side: 1, spread: 0.56 + range(rng, -0.1, 0.1), len: 0.54 },
      ];

      for (let k = 0; k < sprigDefs.length; k++) {
        if (k === 0 && t > 0.3) continue;
        if (k === 1 && t > 0.62) continue;
        const def = sprigDefs[k];
        // Usamos la longitud real de la rama principal (no la del perfil medio).
        const mainR = TREE.innerRadius + (radius - TREE.innerRadius) * def.s;
        const mainY =
          tier.attachY - droop * Math.pow(def.s, 1.65) + 0.055 * Math.sin(Math.PI * def.s);
        const px = Math.cos(angle) * mainR;
        const pz = Math.sin(angle) * mainR;
        const remaining = length * (1 - def.s);
        const sideLength = remaining * clamp01(def.len + range(rng, -0.06, 0.08));
        const dirAngle = angle + def.side * def.spread;
        const sideDroop = remaining * range(rng, 0.36, 0.5) + droop * 0.25;
        const sideWidth = width * range(rng, 0.66, 0.82) * (1 - def.s * 0.24);
        const sidePalette = rng() > 0.7 ? pick(rng, palettes) : palette;

        addBlade(geoms, {
          base: V(px, mainY + 0.035, pz),
          dirAngle,
          length: sideLength,
          width: sideWidth,
          droop: sideDroop,
          segments: 4,
          ridge: lerp(0.085, 0.04, t),
          arch: 0.04,
          edgeDroop: lerp(0.045, 0.02, t),
          palette: sidePalette,
          brightness: brightness * range(rng, 0.92, 1.08),
          frost: clamp01(frost + range(rng, -0.04, 0.08)),
          rng,
        });
      }
    }
  }

  const merged = mergeGeometries(geoms, false);
  geoms.forEach((g) => g.dispose());
  return merged;
}

/* -------------------------------------------------------------------------- */
/*                                 Adornos                                    */
/* -------------------------------------------------------------------------- */

function buildOrnaments(envelopeRadius, rng) {
  const group = new THREE.Group();

  const metals = [
    0xf7c35f, // oro
    0xc41f36, // rubí
    0xc41f36,
    0xf7c35f,
    0xd47d42, // cobre
    0x11727b, // verde azulado
    0x25489b, // zafiro
    0x8c2358, // ciruela
  ];
  const pearls = [0xfbf2e2, 0xfff5e6, 0xe7c48c, 0xbcd9ea, 0xe7b6ae, 0xbfe2d0];

  const ornaments = [];

  // Guirnalda principal de bolas, repartida en bandas alrededor de todo el abeto.
  const bands = 9;
  for (let b = 0; b < bands; b++) {
    const perBand = b < 3 ? 9 : 8;
    const baseY = lerp(1.25, 9.35, b / (bands - 1));
    for (let k = 0; k < perBand; k++) {
      const y = clamp01((baseY + range(rng, -0.28, 0.28)) / 10.2) * 10.2;
      if (y < 0.95) continue;
      const angle = b * 2.12 + (k / perBand) * TAU + range(rng, -0.22, 0.22);
      const env = envelopeRadius(y);
      const radius = env * range(rng, 0.85, 0.94) + 0.035;
      const taper = THREE.MathUtils.clamp(0.56 + env * 0.16, 0.6, 1);
      const scale = range(rng, 0.21, 0.33) * lerp(1.18, 0.9, y / 9.8) * taper;
      const isPearl = rng() < 0.3;
      ornaments.push({
        x: Math.cos(angle) * radius,
        y,
        z: Math.sin(angle) * radius,
        scale,
        color: isPearl ? pick(rng, pearls) : pick(rng, metals),
        pearl: isPearl,
      });
    }
  }

  // Bolas de mayor tamaño, bien visibles, en las puntas de algunas ramas.
  for (let i = 0; i < 11; i++) {
    const y = range(rng, 1.45, 6.6);
    const angle = i * 2.4 + range(rng, -0.3, 0.3);
    const env = envelopeRadius(y);
    const radius = env * range(rng, 0.88, 0.95);
    ornaments.push({
      x: Math.cos(angle) * radius,
      y,
      z: Math.sin(angle) * radius,
      scale: range(rng, 0.35, 0.42) * lerp(1.1, 0.92, y / 9) * THREE.MathUtils.clamp(0.62 + env * 0.16, 0.66, 1),
      color: pick(rng, [0xf7c35f, 0xc41f36, 0xf7c35f, 0x11727b, 0xd47d42]),
      pearl: false,
    });
  }

  const makeInstanced = (list, material) => {
    const sphere = new THREE.SphereGeometry(1, 24, 18);
    const mesh = new THREE.InstancedMesh(sphere, material, list.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    list.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z);
      dummy.scale.setScalar(o.scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHex(o.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const metalMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.92,
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25,
  });
  const pearlMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.22,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.1,
  });

  const metalList = ornaments.filter((o) => !o.pearl);
  const pearlList = ornaments.filter((o) => o.pearl);
  group.add(makeInstanced(metalList, metalMaterial));
  group.add(makeInstanced(pearlList, pearlMaterial));

  // Cascos dorados de las bolas
  const capGeometry = new THREE.CylinderGeometry(0.23, 0.27, 0.3, 10);
  capGeometry.translate(0, 1.02, 0);
  const capMaterial = new THREE.MeshStandardMaterial({
    color: 0xf6c66f,
    metalness: 0.95,
    roughness: 0.22,
    envMapIntensity: 1.2,
  });
  const caps = new THREE.InstancedMesh(capGeometry, capMaterial, ornaments.length);
  const dummy = new THREE.Object3D();
  ornaments.forEach((o, i) => {
    dummy.position.set(o.x, o.y, o.z);
    dummy.scale.setScalar(o.scale);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.updateMatrix();
    caps.setMatrixAt(i, dummy.matrix);
  });
  caps.instanceMatrix.needsUpdate = true;
  group.add(caps);

  // Hilos dorados que cuelgan algunas bolas de las ramas
  const threadMaterial = new THREE.LineBasicMaterial({
    color: 0xf1c778,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const threadPoints = [];
  ornaments.slice(0, 26).forEach((o) => {
    threadPoints.push(o.x, o.y + o.scale, o.z, o.x * 0.97, o.y + o.scale + 0.34, o.z * 0.97);
  });
  const threadGeometry = new THREE.BufferGeometry();
  threadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(threadPoints, 3));
  group.add(new THREE.LineSegments(threadGeometry, threadMaterial));

  return group;
}

function buildBeadGarlands(envelopeRadius, rng) {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const strands = [
    {
      phase: 0.35,
      turns: 3.1,
      yStart: 1.12,
      yEnd: 9.42,
      count: 250,
      direction: 1,
      colors: [0xffd07a, 0xffd07a, 0xd62c42, 0xffd07a, 0xfff3df, 0xc9253c, 0xffd07a, 0x1d9a6a],
    },
    {
      phase: 2.45,
      turns: 2.65,
      yStart: 1.28,
      yEnd: 9.28,
      count: 210,
      direction: -1,
      colors: [0xfff3df, 0xffd07a, 0xe08a52, 0xfff3df, 0xffd07a, 0xd62c42],
    },
  ];

  const total = strands.reduce((acc, s) => acc + s.count, 0);
  const geometry = new THREE.SphereGeometry(1, 12, 10);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.86,
    roughness: 0.2,
    envMapIntensity: 1.3,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, total);
  let index = 0;

  for (const strand of strands) {
    for (let k = 0; k < strand.count; k++) {
      const s = k / (strand.count - 1);
      const y = lerp(strand.yStart, strand.yEnd, s) + 0.035 * Math.sin(s * 68 + strand.phase);
      const angle = strand.phase + s * strand.turns * TAU * strand.direction;
      const r = envelopeRadius(y) * 0.92 + 0.03 + 0.02 * Math.sin(s * 88 + strand.phase);
      const beadRadius = range(rng, 0.072, 0.095);
      dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      dummy.scale.set(beadRadius, beadRadius * 1.16, beadRadius);
      dummy.rotation.set(rng() * 0.4, rng() * TAU, rng() * 0.4);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      const hex = strand.colors[(k + Math.floor(rng() * 2)) % strand.colors.length];
      mesh.setColorAt(index, color.setHex(hex));
      index++;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  group.add(mesh);

  return group;
}

/* -------------------------------------------------------------------------- */
/*                              Luces del abeto                               */
/* -------------------------------------------------------------------------- */

function createFairyLights(envelopeRadius, rng) {
  const bulbs = [];
  const palette = [
    { hex: 0xffc46b, weight: 0.55 },
    { hex: 0xffe2ae, weight: 0.2 },
    { hex: 0xff7a5c, weight: 0.13 },
    { hex: 0x9ecbff, weight: 0.12 },
  ];

  const pickColor = () => {
    const roll = rng();
    let acc = 0;
    for (const c of palette) {
      acc += c.weight;
      if (roll <= acc) return c.hex;
    }
    return palette[0].hex;
  };

  // Seis serpentinas de luces enrolladas alrededor del abeto
  const strands = 6;
  for (let sIdx = 0; sIdx < strands; sIdx++) {
    const count = 38;
    const turns = range(rng, 2.15, 2.75);
    const phase = sIdx * 1.06 + range(rng, -0.2, 0.2);
    const yStart = 1.0 + sIdx * 0.2;
    const yEnd = 9.62 - (strands - 1 - sIdx) * 0.07;

    for (let k = 0; k < count; k++) {
      const s = k / (count - 1);
      const rawY = lerp(yStart, yEnd, s) + 0.1 * Math.sin(s * 34 + phase) + range(rng, -0.07, 0.07);
      const y = Math.min(9.95, Math.max(0.95, rawY));
      const angle = phase + s * turns * TAU;
      const r = envelopeRadius(y) * 0.91 + 0.05 + range(rng, -0.035, 0.04);
      bulbs.push({
        x: Math.cos(angle) * r,
        y,
        z: Math.sin(angle) * r,
        color: pickColor(),
        size: range(rng, 0.36, 0.56),
        phase: rng() * TAU,
        speed: range(rng, 0.9, 2.1),
        sparkle: rng() > 0.9 ? 1 : 0,
      });
    }
  }

  // Destellos interiores para dar profundidad entre las ramas
  for (let i = 0; i < 34; i++) {
    const y = range(rng, 1.25, 9.35);
    const angle = rng() * TAU;
    const r = envelopeRadius(y) * range(rng, 0.45, 0.8);
    bulbs.push({
      x: Math.cos(angle) * r,
      y,
      z: Math.sin(angle) * r,
      color: pickColor(),
      size: range(rng, 0.3, 0.44),
      phase: rng() * TAU,
      speed: range(rng, 0.7, 1.7),
      sparkle: rng() > 0.72 ? 1 : 0,
    });
  }

  const count = bulbs.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const sparkles = new Float32Array(count);
  const c = new THREE.Color();

  bulbs.forEach((b, i) => {
    positions[i * 3 + 0] = b.x;
    positions[i * 3 + 1] = b.y;
    positions[i * 3 + 2] = b.z;
    // Las luces se tratan como emisivas: color en espacio lineal y reforzado.
    c.setHex(b.color);
    colors[i * 3 + 0] = c.r * 1.25;
    colors[i * 3 + 1] = c.g * 1.25;
    colors[i * 3 + 2] = c.b * 1.25;
    phases[i] = b.phase;
    speeds[i] = b.speed;
    sizes[i] = b.size;
    sparkles[i] = b.sparkle;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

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
      attribute vec3 aColor;
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aSize;
      attribute float aSparkle;
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float wave = sin(uTime * aSpeed + aPhase);
        float twinkle = 0.72 + 0.28 * wave;
        if (aSparkle > 0.5) {
          float flash = pow(max(0.0, sin(uTime * aSpeed * 0.55 + aPhase)), 5.0);
          twinkle = 0.32 + 1.0 * flash;
        }
        vTwinkle = twinkle;
        vColor = aColor;

        float pixels = aSize * (0.9 + 0.1 * wave) * uScale * uPixelRatio / max(0.2, -mvPosition.z);
        gl_PointSize = clamp(pixels, 2.0, 120.0 * uPixelRatio);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float d = length(uv);
        if (d > 1.0) discard;
        float core = 1.0 - smoothstep(0.0, 0.3, d);
        float halo = pow(max(0.0, 1.0 - d), 2.7);
        float alpha = core * 1.0 + halo * 0.46;
        vec3 color = vColor * (1.0 + core * 1.05) * vTwinkle * alpha * 1.55;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return { points, material };
}

/* -------------------------------------------------------------------------- */
/*                              Estrella superior                             */
/* -------------------------------------------------------------------------- */

function createStarTopper(glowTexture, flareTexture) {
  const pivot = new THREE.Group();
  pivot.position.set(0, 10.62, 0);

  const shape = createStarShape(0.64, 0.29, 5);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.042,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geometry.center();

  const starMaterial = new THREE.MeshStandardMaterial({
    color: 0xffdd98,
    emissive: 0xffa838,
    emissiveIntensity: 1.95,
    metalness: 0.7,
    roughness: 0.2,
    envMapIntensity: 1.3,
  });
  const star = new THREE.Mesh(geometry, starMaterial);
  pivot.add(star);

  // Pequeña estrella interior para dar grosor luminoso
  const innerStar = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0.16 }),
  );
  innerStar.scale.setScalar(0.72);
  innerStar.position.z = 0.02;
  pivot.add(innerStar);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffbd6a,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }),
  );
  halo.scale.setScalar(1.85);
  halo.position.z = -0.28;
  pivot.add(halo);

  const flare = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flareTexture,
      color: 0xffcf7a,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }),
  );
  flare.scale.setScalar(2.5);
  flare.position.z = -0.24;
  pivot.add(flare);

  // Un poco por delante y por debajo de la estrella para bañar las ramas altas sin quemarla
  const light = new THREE.PointLight(0xffc978, 5.0, 12, 2);
  light.position.set(0.2, 10.05, 1.75);
  light.castShadow = false;

  return { pivot, star, halo, flare, light };
}

/* -------------------------------------------------------------------------- */
/*                              Conjunto del abeto                            */
/* -------------------------------------------------------------------------- */

export function buildTree() {
  const rng = mulberry32(2412);
  const group = new THREE.Group();
  group.name = 'abeto';

  const tiers = createTierData();
  const envelopeRadius = createEnvelopeRadius();

  const glowTexture = makeGlowTexture();
  const flareTexture = makeFlareTexture();

  // Núcleo oscuro que tapa los huecos entre ramas
  const coreHeight = 8.35;
  const core = new THREE.Mesh(
    new THREE.ConeGeometry(2.5, coreHeight, 36, 7, true),
    new THREE.MeshStandardMaterial({
      color: 0x06251b,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  core.position.y = 1.42 + coreHeight / 2;
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Ramas
  const boughGeometry = createBoughGeometry(tiers, rng);
  const boughMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.02,
    flatShading: true,
    side: THREE.DoubleSide,
    envMapIntensity: 0.5,
  });
  const boughs = new THREE.Mesh(boughGeometry, boughMaterial);
  boughs.castShadow = true;
  boughs.receiveShadow = true;
  group.add(boughs);

  // Tronco
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.38, 1.9, 14),
    new THREE.MeshStandardMaterial({ color: 0x3b2418, roughness: 0.95 }),
  );
  trunk.position.y = 0.95;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // Nieve posada sobre las ramas
  const clumpCount = 140;
  const clumpGeometry = new THREE.IcosahedronGeometry(1, 1);
  const clumpMaterial = new THREE.MeshStandardMaterial({
    color: 0xe8f2ff,
    roughness: 0.93,
    metalness: 0,
    envMapIntensity: 0.5,
  });
  const clumps = new THREE.InstancedMesh(clumpGeometry, clumpMaterial, clumpCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < clumpCount; i++) {
    const tier = pick(rng, tiers);
    const s = range(rng, 0.22, 0.9);
    const point = tierSpineAt(tier, s);
    const angle = rng() * TAU;
    const lateral = range(rng, -0.35, 0.35) * tier.width * Math.sin(Math.PI * s);
    const radial = point.r + range(rng, -0.08, 0.08);
    const x = Math.cos(angle) * radial - Math.sin(angle) * lateral;
    const z = Math.sin(angle) * radial + Math.cos(angle) * lateral;
    dummy.position.set(x, point.y + lerp(0.12, 0.06, tier.t) * Math.sin(Math.PI * s), z);
    dummy.rotation.set(range(rng, -0.15, 0.15), -angle + range(rng, -0.4, 0.4), range(rng, -0.15, 0.15));
    dummy.scale.set(
      range(rng, 0.19, 0.36) * lerp(1.1, 0.65, tier.t),
      range(rng, 0.045, 0.09) * lerp(1.1, 0.7, tier.t),
      range(rng, 0.11, 0.2) * lerp(1.1, 0.65, tier.t),
    );
    dummy.updateMatrix();
    clumps.setMatrixAt(i, dummy.matrix);
  }
  clumps.instanceMatrix.needsUpdate = true;
  clumps.castShadow = false;
  clumps.receiveShadow = true;
  group.add(clumps);

  // Falda de terciopelo bajo el abeto
  const skirtPoints = [
    new THREE.Vector2(0.36, 0.98),
    new THREE.Vector2(0.52, 0.74),
    new THREE.Vector2(0.88, 0.45),
    new THREE.Vector2(1.38, 0.24),
    new THREE.Vector2(1.92, 0.115),
    new THREE.Vector2(2.35, 0.075),
    new THREE.Vector2(2.6, 0.06),
  ];
  const skirtGeometry = new THREE.LatheGeometry(skirtPoints, 96);
  const pos = skirtGeometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const angle = Math.atan2(z, x);
    const wave = Math.sin(angle * 14);
    const factor = 1 + 0.024 * wave * smoothstep(0.4, 2.5, r);
    pos.setX(i, x * factor);
    pos.setZ(i, z * factor);
    pos.setY(i, y + 0.03 * wave * smoothstep(1.0, 2.55, r));
  }
  skirtGeometry.computeVertexNormals();
  const skirt = new THREE.Mesh(
    skirtGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x93162a,
      roughness: 0.82,
      metalness: 0.06,
      side: THREE.DoubleSide,
      envMapIntensity: 0.35,
    }),
  );
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  group.add(skirt);

  // Ribete dorado ondulado de la falda
  const rimPoints = [];
  for (let i = 0; i < 160; i++) {
    const a = (i / 160) * TAU;
    const r = 2.615 * (1 + 0.024 * Math.sin(a * 14));
    rimPoints.push(new THREE.Vector3(Math.cos(a) * r, 0.066 + 0.03 * Math.sin(a * 14), Math.sin(a) * r));
  }
  const rimCurve = new THREE.CatmullRomCurve3(rimPoints, true);
  const rim = new THREE.Mesh(
    new THREE.TubeGeometry(rimCurve, 240, 0.032, 6, true),
    new THREE.MeshStandardMaterial({
      color: 0xf3c46d,
      metalness: 0.92,
      roughness: 0.24,
      envMapIntensity: 1.25,
    }),
  );
  rim.castShadow = true;
  group.add(rim);

  // Adornos, guirnaldas y luces
  group.add(buildOrnaments(envelopeRadius, rng));
  group.add(buildBeadGarlands(envelopeRadius, rng));
  const fairy = createFairyLights(envelopeRadius, rng);
  group.add(fairy.points);

  // Estrella
  const starTopper = createStarTopper(glowTexture, flareTexture);
  group.add(starTopper.pivot, starTopper.light);

  // Luz cálida que sale de dentro del abeto hacia los regalos y la nieve
  const innerLight = new THREE.PointLight(0xffb05a, 10.5, 12, 2);
  innerLight.position.set(0.3, 3.1, 1.3);
  group.add(innerLight);

  const update = (time, camera) => {
    fairy.material.uniforms.uTime.value = time;

    // La estrella mira siempre a cámara, con un vaivén muy leve
    starTopper.pivot.lookAt(camera.position);
    starTopper.star.rotation.z = Math.sin(time * 0.45) * 0.07;
    starTopper.halo.material.opacity = 0.42 + 0.06 * Math.sin(time * 1.7);
    starTopper.flare.material.rotation = time * 0.08;
    const flareScale = 2.4 + 0.24 * Math.sin(time * 1.3) + 0.12 * Math.sin(time * 2.7);
    starTopper.flare.scale.setScalar(flareScale);
    starTopper.light.intensity = 4.8 + 0.5 * Math.sin(time * 1.7);
  };

  const setViewport = (heightPx, fovDeg, pixelRatio) => {
    const scale = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    fairy.material.uniforms.uScale.value = scale;
    fairy.material.uniforms.uPixelRatio.value = pixelRatio;
  };

  return { group, update, setViewport, envelopeRadius, lights: { glowTexture, flareTexture } };
}
