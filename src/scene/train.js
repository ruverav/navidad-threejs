import * as THREE from 'three';
import { TAU, makeGlowTexture, makePuffTexture } from './utils.js';

export const TRACK_RADIUS = 5.85;
const RAIL_TOP = 0.185;
const GAUGE_HALF = 0.36;
const TRAIN_SPEED = 1.25;
const START_ANGLE = 0.95;

const VEHICLE_OFFSETS = {
  loco: 0,
  tender: 1.94,
  coach1: 3.28,
  coach2: 4.76,
};

export function getTrackRadius() {
  return TRACK_RADIUS;
}

/* -------------------------------------------------------------------------- */
/*                                 Materiales                                 */
/* -------------------------------------------------------------------------- */

function createMaterials() {
  return {
    green: new THREE.MeshPhysicalMaterial({
      color: 0x0b4a3a,
      metalness: 0.55,
      roughness: 0.27,
      clearcoat: 0.85,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.15,
    }),
    greenDark: new THREE.MeshStandardMaterial({
      color: 0x0c2c24,
      metalness: 0.45,
      roughness: 0.35,
      envMapIntensity: 0.9,
    }),
    crimson: new THREE.MeshPhysicalMaterial({
      color: 0xa21d2d,
      metalness: 0.4,
      roughness: 0.3,
      clearcoat: 0.9,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.1,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xf0bd63,
      metalness: 0.94,
      roughness: 0.22,
      envMapIntensity: 1.4,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0xb7c2d2,
      metalness: 0.92,
      roughness: 0.24,
      envMapIntensity: 1.3,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: 0x11151c,
      metalness: 0.72,
      roughness: 0.36,
      envMapIntensity: 0.9,
    }),
    iron: new THREE.MeshStandardMaterial({
      color: 0x20252f,
      metalness: 0.82,
      roughness: 0.4,
      envMapIntensity: 0.9,
    }),
    wheelRed: new THREE.MeshStandardMaterial({
      color: 0x8e1a29,
      metalness: 0.45,
      roughness: 0.38,
      envMapIntensity: 0.8,
    }),
    roof: new THREE.MeshStandardMaterial({
      color: 0x10231c,
      metalness: 0.4,
      roughness: 0.42,
      envMapIntensity: 0.7,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: 0xffd08a,
      emissive: 0xffa53a,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0,
    }),
    coal: new THREE.MeshStandardMaterial({
      color: 0x14161d,
      roughness: 0.72,
      metalness: 0.2,
      flatShading: true,
    }),
    floor: new THREE.MeshStandardMaterial({
      color: 0x35121a,
      roughness: 0.8,
      metalness: 0.05,
    }),
    wood: new THREE.MeshStandardMaterial({
      color: 0x4a2a1b,
      roughness: 0.88,
      metalness: 0.02,
    }),
    ballast: new THREE.MeshStandardMaterial({
      color: 0x262c3a,
      roughness: 0.96,
      metalness: 0.02,
    }),
    rail: new THREE.MeshStandardMaterial({
      color: 0xa9b4c4,
      metalness: 0.96,
      roughness: 0.22,
      envMapIntensity: 1.35,
    }),
    snow: new THREE.MeshStandardMaterial({
      color: 0xdce9fb,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.45,
    }),
  };
}

/* -------------------------------------------------------------------------- */
/*                             Utilidades de malla                            */
/* -------------------------------------------------------------------------- */

function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function createWheel(radius, mats) {
  const wheel = new THREE.Group();
  const ringRadius = radius * 0.8;
  const tube = radius * 0.2;

  const tire = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, tube, 8, 26), mats.iron);
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  const spokeGeometry = box(radius * 0.16, ringRadius * 1.86, radius * 0.18);
  for (let k = 0; k < 3; k++) {
    const spoke = new THREE.Mesh(spokeGeometry, mats.wheelRed);
    spoke.rotation.x = (k * Math.PI) / 3;
    spoke.castShadow = true;
    wheel.add(spoke);
  }

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.27, radius * 0.27, radius * 0.4, 14),
    mats.gold,
  );
  hub.rotation.z = Math.PI / 2;
  hub.castShadow = true;
  wheel.add(hub);

  return wheel;
}

function mountWheel(vehicle, radius, x, z, side, mats, phase = 0) {
  const wheel = createWheel(radius, mats);
  const y = RAIL_TOP + radius;
  wheel.position.set(x, y, z);
  vehicle.group.add(wheel);
  vehicle.wheels.push({ object: wheel, radius, phase });

  // Eje y caja de grasa
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.86, 8), mats.dark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, y, z);
  vehicle.group.add(axle);

  const axleBox = new THREE.Mesh(box(0.09, 0.11, 0.14), mats.gold);
  axleBox.position.set(side * 0.31, y + 0.02, z);
  axleBox.castShadow = true;
  vehicle.group.add(axleBox);
}

/* -------------------------------------------------------------------------- */
/*                                Locomotora                                  */
/* -------------------------------------------------------------------------- */

function buildLocomotive(mats, glowTexture) {
  const group = new THREE.Group();
  const vehicle = { group, wheels: [], rods: [], driveRadius: 0.29, driveCrank: 0.1, driveZ: [0.12, 0.74] };

  // Bastidor y pisadera
  addMesh(group, box(0.56, 0.14, 2.5), mats.dark, 0, 0.62, 0.05);
  addMesh(group, box(0.74, 0.055, 2.72), mats.crimson, 0, 0.725, 0.08);
  addMesh(group, box(0.78, 0.032, 0.03), mats.gold, 0, 0.76, 1.445);
  addMesh(group, box(0.78, 0.032, 0.03), mats.gold, 0, 0.76, -1.285);

  // Topes
  addMesh(group, box(0.78, 0.21, 0.1), mats.crimson, 0, 0.62, 1.43);
  addMesh(group, box(0.78, 0.21, 0.1), mats.crimson, 0, 0.62, -1.25);
  for (const x of [-0.24, 0.24]) {
    addMesh(group, new THREE.CylinderGeometry(0.055, 0.055, 0.17, 12), mats.dark, x, 0.62, 1.54, Math.PI / 2);
    addMesh(group, new THREE.CylinderGeometry(0.082, 0.082, 0.035, 14), mats.steel, x, 0.62, 1.63, Math.PI / 2);
  }

  // Quitapiedras en cuña
  const catcherAngle = Math.atan2(0.52, 0.42);
  addMesh(group, box(0.68, 0.055, 0.69), mats.crimson, 0, 0.47, 1.65, catcherAngle);
  for (const x of [-0.21, 0, 0.21]) {
    addMesh(group, box(0.045, 0.065, 0.67), mats.gold, x, 0.485, 1.65, catcherAngle);
  }

  // Caldera
  addMesh(group, new THREE.CylinderGeometry(0.355, 0.37, 1.42, 30), mats.green, 0, 1.1, 0.52, Math.PI / 2);
  for (const z of [-0.06, 0.4, 0.88]) {
    addMesh(group, new THREE.CylinderGeometry(0.379, 0.379, 0.058, 30, 1, true), mats.gold, 0, 1.1, z, Math.PI / 2);
  }
  // Caja de humos y frontis
  addMesh(group, new THREE.CylinderGeometry(0.386, 0.386, 0.14, 32), mats.dark, 0, 1.1, 1.24, Math.PI / 2);
  addMesh(group, new THREE.CylinderGeometry(0.325, 0.325, 0.04, 32), mats.green, 0, 1.1, 1.315, Math.PI / 2);
  addMesh(group, new THREE.TorusGeometry(0.352, 0.024, 8, 36), mats.gold, 0, 1.1, 1.335);
  addMesh(group, new THREE.SphereGeometry(0.036, 10, 8), mats.gold, 0, 1.1, 1.36);

  // Pasamanos
  for (const x of [-0.386, 0.386]) {
    addMesh(group, new THREE.CylinderGeometry(0.018, 0.018, 1.28, 8), mats.gold, x, 1.28, 0.52, Math.PI / 2);
  }

  // Chimenea
  addMesh(group, new THREE.CylinderGeometry(0.17, 0.18, 0.085, 20), mats.dark, 0, 1.48, 0.82);
  addMesh(group, new THREE.CylinderGeometry(0.12, 0.086, 0.5, 20), mats.greenDark, 0, 1.77, 0.82);
  addMesh(group, new THREE.CylinderGeometry(0.158, 0.125, 0.13, 20), mats.gold, 0, 2.04, 0.82);
  addMesh(group, new THREE.CylinderGeometry(0.138, 0.138, 0.11, 20), mats.dark, 0, 2.085, 0.82);
  addMesh(group, new THREE.TorusGeometry(0.105, 0.021, 8, 20), mats.gold, 0, 1.63, 0.82, Math.PI / 2);

  // Cúpulas y silbato
  const dome = addMesh(group, new THREE.SphereGeometry(0.16, 20, 12), mats.gold, 0, 1.485, 0.43);
  dome.scale.set(1, 1.12, 1);
  addMesh(group, new THREE.CylinderGeometry(0.185, 0.185, 0.045, 20), mats.gold, 0, 1.445, 0.43);
  addMesh(group, new THREE.CylinderGeometry(0.045, 0.058, 0.24, 12), mats.gold, 0, 1.58, 0.16);
  addMesh(group, new THREE.CylinderGeometry(0.068, 0.068, 0.045, 12), mats.gold, 0, 1.71, 0.16);

  // Faro delantero
  addMesh(group, new THREE.CylinderGeometry(0.1, 0.1, 0.24, 20), mats.dark, 0, 1.59, 1.03, Math.PI / 2);
  const lens = addMesh(group, new THREE.CylinderGeometry(0.078, 0.078, 0.03, 20), mats.glass, 0, 1.59, 1.16, Math.PI / 2);
  lens.castShadow = false;
  addMesh(group, new THREE.TorusGeometry(0.086, 0.022, 8, 24), mats.gold, 0, 1.59, 1.17);

  // Cabina
  addMesh(group, box(0.52, 0.56, 0.2), mats.greenDark, 0, 1.12, -0.26);
  addMesh(group, box(0.8, 0.86, 0.84), mats.crimson, 0, 1.18, -0.76);
  addMesh(group, box(0.93, 0.08, 0.99), mats.roof, 0, 1.655, -0.76);
  addMesh(group, box(0.95, 0.028, 0.3), mats.gold, 0, 1.705, -1.17);
  for (const side of [-1, 1]) {
    addMesh(group, box(0.02, 0.37, 0.48), mats.dark, side * 0.397, 1.335, -0.76);
    addMesh(group, box(0.028, 0.3, 0.4), mats.glass, side * 0.407, 1.335, -0.76);
    addMesh(group, new THREE.CylinderGeometry(0.016, 0.016, 0.56, 8), mats.gold, side * 0.415, 1.2, -1.175);
  }
  addMesh(group, box(0.46, 0.37, 0.02), mats.dark, 0, 1.335, -1.185);
  addMesh(group, box(0.4, 0.3, 0.028), mats.glass, 0, 1.335, -1.192);
  addMesh(group, box(0.8, 0.045, 0.86), mats.gold, 0, 0.775, -0.76, 0, 0, 0);

  // Enganche trasero
  addMesh(group, box(0.06, 0.055, 0.24), mats.dark, 0, 0.58, -1.35);

  // Ruedas
  for (const side of [-1, 1]) {
    for (const z of vehicle.driveZ) {
      mountWheel(vehicle, 0.29, side * 0.445, z, side, mats);
    }
    mountWheel(vehicle, 0.175, side * 0.39, 1.22, side, mats);
    mountWheel(vehicle, 0.19, side * 0.39, -0.3, side, mats);
  }

  // Bielas de acoplamiento
  for (const side of [-1, 1]) {
    const rod = addMesh(group, box(0.035, 0.07, 0.92), mats.steel, side * 0.505, 0.48, 0.43);
    vehicle.rods.push({ object: rod, side });
  }

  // Faro: luz y halo
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffc46b,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }),
  );
  glow.scale.setScalar(0.62);
  glow.position.set(0, 1.59, 1.24);
  group.add(glow);
  vehicle.headGlow = glow;

  const headlight = new THREE.SpotLight(0xffd18a, 34, 14, 0.4, 0.75, 1.9);
  headlight.position.set(0, 1.59, 1.3);
  const target = new THREE.Object3D();
  target.position.set(0, 0.25, 10);
  group.add(target);
  headlight.target = target;
  group.add(headlight);
  vehicle.headlight = headlight;

  return vehicle;
}

/* -------------------------------------------------------------------------- */
/*                              Ténder y vagones                              */
/* -------------------------------------------------------------------------- */

function buildTender(mats) {
  const group = new THREE.Group();
  const vehicle = { group, wheels: [] };

  addMesh(group, box(0.48, 0.11, 1.08), mats.dark, 0, 0.56, 0);
  addMesh(group, box(0.68, 0.05, 1.16), mats.crimson, 0, 0.65, 0);
  addMesh(group, box(0.64, 0.48, 0.94), mats.crimson, 0, 0.93, 0);
  addMesh(group, box(0.66, 0.04, 0.96), mats.gold, 0, 1.185, 0);
  for (const x of [-0.328, 0.328]) {
    addMesh(group, box(0.025, 0.055, 0.98), mats.gold, x, 1.16, 0);
    addMesh(group, box(0.026, 0.03, 0.86), mats.gold, x, 0.86, 0);
  }
  addMesh(group, box(0.58, 0.03, 0.86), mats.floor, 0, 1.195, 0);

  // Carbón
  const coalGeometry = new THREE.DodecahedronGeometry(1, 0);
  const coalSpots = [
    [-0.13, 1.29, -0.25, 0.12],
    [0.08, 1.31, -0.3, 0.1],
    [0.19, 1.27, -0.12, 0.09],
    [-0.04, 1.34, -0.06, 0.13],
    [-0.21, 1.27, 0.03, 0.1],
    [0.12, 1.3, 0.12, 0.11],
    [-0.1, 1.3, 0.25, 0.12],
    [0.2, 1.26, 0.3, 0.085],
    [-0.22, 1.26, 0.33, 0.08],
    [0.01, 1.33, 0.33, 0.1],
  ];
  coalSpots.forEach(([x, y, z, s], i) => {
    const coal = addMesh(group, coalGeometry, mats.coal, x, y, z, i * 0.7, i * 1.3, i * 0.4);
    coal.scale.set(s, s * 0.82, s * 0.95);
  });

  for (const side of [-1, 1]) {
    for (const z of [-0.32, 0.32]) {
      mountWheel(vehicle, 0.185, side * 0.39, z, side, mats);
    }
  }
  addMesh(group, box(0.06, 0.055, 0.26), mats.dark, 0, 0.57, 0.64);
  addMesh(group, box(0.06, 0.055, 0.22), mats.dark, 0, 0.57, -0.62);

  return vehicle;
}

function createMiniMaterials() {
  const paper = {
    cream: new THREE.MeshPhysicalMaterial({ color: 0xefe2cc, roughness: 0.5, clearcoat: 0.35 }),
    crimson: new THREE.MeshPhysicalMaterial({ color: 0x9c1b2f, roughness: 0.48, clearcoat: 0.4 }),
    emerald: new THREE.MeshPhysicalMaterial({ color: 0x0e5642, roughness: 0.48, clearcoat: 0.4 }),
    midnight: new THREE.MeshPhysicalMaterial({ color: 0x1c3470, roughness: 0.48, clearcoat: 0.4 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xefbe67, metalness: 0.82, roughness: 0.25 }),
    ivory: new THREE.MeshStandardMaterial({ color: 0xf4e8d4, metalness: 0.3, roughness: 0.32 }),
  };
  return paper;
}

function createMiniGift(w, h, d, paperMat, ribbonMat) {
  const g = new THREE.Group();
  const body = addMesh(g, box(w, h, d), paperMat, 0, h / 2, 0);
  body.castShadow = true;
  const rw = Math.min(w, d) * 0.2;
  addMesh(g, box(w + 0.014, h + 0.012, rw), ribbonMat, 0, h / 2, 0);
  addMesh(g, box(rw, h + 0.016, d + 0.014), ribbonMat, 0, h / 2, 0);
  // Lazo sencillo
  const loop = new THREE.TorusGeometry(w * 0.18, w * 0.06, 6, 14);
  const left = addMesh(g, loop, ribbonMat, -w * 0.17, h + 0.05, 0, -Math.PI / 2 + 0.3, 0, -0.45);
  left.scale.set(1, 0.7, 1);
  const right = addMesh(g, loop, ribbonMat, w * 0.17, h + 0.05, 0, -Math.PI / 2 + 0.3, 0, 0.45);
  right.scale.set(1, 0.7, 1);
  addMesh(g, new THREE.SphereGeometry(w * 0.085, 8, 6), ribbonMat, 0, h + 0.045, 0);
  return g;
}

function createMiniTree(height, treeMats) {
  const g = new THREE.Group();
  const scale = height / 0.62;
  const trunk = addMesh(g, new THREE.CylinderGeometry(0.028, 0.036, 0.14, 8), treeMats.trunk, 0, 0.07, 0);
  trunk.castShadow = true;

  const layers = [
    { r: 0.17, h: 0.25, y: 0.2 },
    { r: 0.135, h: 0.23, y: 0.32 },
    { r: 0.1, h: 0.21, y: 0.44 },
  ];
  layers.forEach((layer, i) => {
    const cone = addMesh(
      g,
      new THREE.ConeGeometry(layer.r, layer.h, 9),
      i % 2 === 0 ? treeMats.green : treeMats.greenLight,
      0,
      layer.y,
      0,
    );
    cone.castShadow = true;
  });

  // Nieve en los bordes de las ramas
  const snowRing = addMesh(
    g,
    new THREE.ConeGeometry(0.15, 0.075, 9, 1, true),
    treeMats.snow,
    0,
    0.305,
    0,
  );
  snowRing.castShadow = false;
  const snowRing2 = addMesh(
    g,
    new THREE.ConeGeometry(0.115, 0.06, 9, 1, true),
    treeMats.snow,
    0,
    0.418,
    0,
  );
  snowRing2.castShadow = false;

  addMesh(g, new THREE.OctahedronGeometry(0.046, 0), treeMats.star, 0, 0.575, 0.005);
  const ornamentSpots = [
    [0.118, 0.22, 0.06, 'red'],
    [-0.09, 0.25, 0.09, 'gold'],
    [0.07, 0.33, -0.07, 'gold'],
    [-0.07, 0.36, 0.05, 'red'],
    [0.052, 0.46, 0.045, 'gold'],
  ];
  for (const [x, y, z, kind] of ornamentSpots) {
    addMesh(g, new THREE.SphereGeometry(0.024, 8, 6), treeMats[kind], x, y, z);
  }

  g.scale.setScalar(scale);
  return g;
}

function addRailingLights(group, glowTexture, positions) {
  positions.forEach(([x, y, z]) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xffbf6a,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(0.42);
    group.add(sprite);
  });
}

function buildCoach(mats, glowTexture, { variant = 'gifts', paperMats, treeMats }) {
  const group = new THREE.Group();
  const vehicle = { group, wheels: [] };
  const bodyMat = variant === 'gifts' ? mats.green : mats.crimson;

  addMesh(group, box(0.48, 0.11, 1.2), mats.dark, 0, 0.56, 0);
  addMesh(group, box(0.68, 0.05, 1.34), mats.crimson, 0, 0.65, 0);
  addMesh(group, box(0.64, 0.34, 1.24), bodyMat, 0, 0.86, 0);
  addMesh(group, box(0.58, 0.03, 1.18), mats.floor, 0, 1.04, 0);

  // Molduras doradas
  for (const x of [-0.328, 0.328]) {
    addMesh(group, box(0.022, 0.045, 1.25), mats.gold, x, 0.985, 0);
    addMesh(group, box(0.024, 0.028, 1.2), mats.gold, x, 0.75, 0);
  }
  for (const z of [-0.627, 0.627]) {
    addMesh(group, box(0.66, 0.045, 0.022), mats.gold, 0, 0.985, z);
    addMesh(group, box(0.66, 0.028, 0.024), mats.gold, 0, 0.75, z);
  }
  for (const x of [-0.328, 0.328]) {
    for (const z of [-0.627, 0.627]) {
      addMesh(group, box(0.035, 0.36, 0.035), mats.gold, x, 0.87, z);
    }
  }

  // Barandilla
  const postGeometry = new THREE.CylinderGeometry(0.027, 0.027, 0.4, 10);
  const cornerPosts = [
    [-0.3, 1.24, -0.585],
    [0.3, 1.24, -0.585],
    [-0.3, 1.24, 0.585],
    [0.3, 1.24, 0.585],
  ];
  cornerPosts.forEach(([x, y, z]) => {
    addMesh(group, postGeometry, mats.gold, x, y, z);
    addMesh(group, new THREE.SphereGeometry(0.045, 10, 8), mats.gold, x, 1.47, z);
  });
  for (const x of [-0.3, 0.3]) {
    addMesh(group, box(0.038, 0.038, 1.2), mats.gold, x, 1.43, 0);
    addMesh(group, box(0.03, 0.03, 1.2), mats.gold, x, 1.18, 0);
  }
  for (const z of [-0.6, 0.6]) {
    addMesh(group, box(0.64, 0.038, 0.038), mats.gold, 0, 1.43, z);
    addMesh(group, box(0.64, 0.03, 0.03), mats.gold, 0, 1.18, z);
  }

  // Carga
  if (variant === 'gifts') {
    const g1 = createMiniGift(0.3, 0.25, 0.3, paperMats.cream, paperMats.crimson);
    g1.position.set(-0.11, 1.055, -0.27);
    g1.rotation.y = 0.2;
    group.add(g1);

    const g2 = createMiniGift(0.25, 0.21, 0.26, paperMats.emerald, paperMats.gold);
    g2.position.set(0.12, 1.055, 0.27);
    g2.rotation.y = -0.3;
    group.add(g2);

    const g3 = createMiniGift(0.2, 0.16, 0.21, paperMats.midnight, paperMats.gold);
    g3.position.set(-0.13, 1.055, 0.28);
    g3.rotation.y = 0.45;
    group.add(g3);

    const g4 = createMiniGift(0.21, 0.17, 0.22, paperMats.crimson, paperMats.ivory);
    g4.position.set(-0.1, 1.305, -0.27);
    g4.rotation.y = -0.2;
    group.add(g4);
  } else {
    const tree1 = createMiniTree(0.64, treeMats);
    tree1.position.set(-0.11, 1.055, -0.27);
    group.add(tree1);

    const tree2 = createMiniTree(0.54, treeMats);
    tree2.position.set(0.13, 1.055, 0.28);
    tree2.rotation.y = 0.7;
    group.add(tree2);

    const g = createMiniGift(0.2, 0.16, 0.22, paperMats.emerald, paperMats.gold);
    g.position.set(-0.14, 1.055, 0.3);
    g.rotation.y = 0.35;
    group.add(g);
  }

  for (const side of [-1, 1]) {
    for (const z of [-0.36, 0.36]) {
      mountWheel(vehicle, 0.18, side * 0.395, z, side, mats);
    }
  }

  addMesh(group, box(0.06, 0.055, 0.22), mats.dark, 0, 0.56, 0.72);
  addMesh(group, box(0.06, 0.055, 0.22), mats.dark, 0, 0.56, -0.72);

  addRailingLights(group, glowTexture, cornerPosts.map(([x, y, z]) => [x, y + 0.27, z]));

  const lamp = new THREE.PointLight(0xffb766, 1.3, 3.2, 2);
  lamp.position.set(0, 1.7, 0);
  group.add(lamp);
  vehicle.lamp = lamp;

  return vehicle;
}

/* -------------------------------------------------------------------------- */
/*                                   Vía                                     */
/* -------------------------------------------------------------------------- */

function buildTrack(mats) {
  const track = new THREE.Group();
  track.name = 'via';

  // Balasto
  const ballast = new THREE.Mesh(
    new THREE.RingGeometry(TRACK_RADIUS - 0.6, TRACK_RADIUS + 0.6, 180, 1),
    mats.ballast,
  );
  ballast.rotation.x = -Math.PI / 2;
  ballast.position.y = 0.02;
  ballast.receiveShadow = true;
  track.add(ballast);

  // Bordes de nieve pisada sobre el balasto
  for (const offset of [-0.58, 0.58]) {
    const edge = new THREE.Mesh(
      new THREE.TorusGeometry(TRACK_RADIUS + offset, 0.055, 6, 200),
      new THREE.MeshStandardMaterial({ color: 0x8d9bb8, roughness: 0.95 }),
    );
    edge.rotation.x = Math.PI / 2;
    edge.position.y = 0.03;
    edge.scale.z = 0.45;
    edge.receiveShadow = true;
    track.add(edge);
  }

  // Traviesas
  const sleeperCount = 96;
  const sleepers = new THREE.InstancedMesh(box(1.06, 0.075, 0.17), mats.wood, sleeperCount);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < sleeperCount; i++) {
    const a = (i / sleeperCount) * TAU;
    dummy.position.set(Math.cos(a) * TRACK_RADIUS, 0.078, Math.sin(a) * TRACK_RADIUS);
    dummy.rotation.set(0, -a, 0);
    dummy.scale.set(1, 1, 0.92 + (i % 3) * 0.05);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);
    const shade = 0.82 + ((i * 37) % 23) / 100;
    sleepers.setColorAt(i, color.setRGB(0.29 * shade, 0.16 * shade, 0.1 * shade));
  }
  sleepers.instanceMatrix.needsUpdate = true;
  if (sleepers.instanceColor) sleepers.instanceColor.needsUpdate = true;
  sleepers.castShadow = true;
  sleepers.receiveShadow = true;
  track.add(sleepers);

  // Raíles
  for (const offset of [-GAUGE_HALF, GAUGE_HALF]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(TRACK_RADIUS + offset, 0.03, 8, 320), mats.rail);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = RAIL_TOP - 0.03;
    rail.receiveShadow = true;
    track.add(rail);
  }

  return track;
}

/* -------------------------------------------------------------------------- */
/*                                   Humo                                    */
/* -------------------------------------------------------------------------- */

class TrainSmoke {
  constructor(count = 90) {
    this.count = count;
    this.particles = [];
    this.cursor = 0;
    this.accumulator = 0;

    this.positions = new Float32Array(count * 3);
    this.sizes = new Float32Array(count);
    this.alphas = new Float32Array(count);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: makePuffTexture() },
        uScale: { value: 1000 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uColor: { value: new THREE.Color(0xc4d0e8) },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = clamp(aSize * uScale * uPixelRatio / max(0.2, -mvPosition.z), 1.0, 320.0 * uPixelRatio);
          vAlpha = aAlpha;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * vAlpha;
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;

    for (let i = 0; i < count; i++) {
      this.particles.push({
        position: new THREE.Vector3(0, -100, 0),
        velocity: new THREE.Vector3(),
        age: 1,
        life: 1,
        sizeStart: 0.2,
        sizeEnd: 1,
        alive: false,
      });
    }
  }

  emit(position, tangent, speed) {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.count;
    p.position.copy(position);
    p.velocity.set(
      (Math.random() - 0.5) * 0.22 + tangent.x * speed * 0.32,
      0.62 + Math.random() * 0.42,
      (Math.random() - 0.5) * 0.22 + tangent.z * speed * 0.32,
    );
    p.age = 0;
    p.life = 1.5 + Math.random() * 1.15;
    p.sizeStart = 0.22 + Math.random() * 0.08;
    p.sizeEnd = 1.15 + Math.random() * 0.7;
    p.alive = true;
  }

  update(dt, emitter, tangent, speed, emit = true) {
    if (emit && dt > 0) {
      this.accumulator += dt * 19;
      while (this.accumulator >= 1) {
        this.accumulator -= 1;
        this.emit(emitter, tangent, speed);
      }
    }

    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i];
      if (p.alive) {
        p.age += dt;
        const t = p.age / p.life;
        if (t >= 1) {
          p.alive = false;
          this.alphas[i] = 0;
          this.sizes[i] = 0.001;
          this.positions[i * 3 + 1] = -100;
          continue;
        }
        // El humo se frena, se eleva y se dispersa
        const drag = 1 - Math.min(0.95, dt * 1.4);
        p.velocity.x *= drag;
        p.velocity.z *= drag;
        p.velocity.y += dt * 0.16;
        p.position.addScaledVector(p.velocity, dt);
        p.position.x += Math.sin(p.age * 3.1 + i * 1.7) * dt * 0.08;
        p.position.z += Math.cos(p.age * 2.7 + i * 2.3) * dt * 0.08;

        const smoothIn = Math.min(1, t / 0.1);
        const fadeOut = Math.pow(1 - t, 1.35);
        this.positions[i * 3 + 0] = p.position.x;
        this.positions[i * 3 + 1] = p.position.y;
        this.positions[i * 3 + 2] = p.position.z;
        this.sizes[i] = THREE.MathUtils.lerp(p.sizeStart, p.sizeEnd, Math.pow(t, 0.68));
        this.alphas[i] = smoothIn * fadeOut * 0.7;
      } else {
        this.alphas[i] = 0;
        this.sizes[i] = 0.001;
      }
    }

    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  setViewport(heightPx, fovDeg, pixelRatio) {
    this.material.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }
}

/* -------------------------------------------------------------------------- */
/*                              Conjunto del tren                             */
/* -------------------------------------------------------------------------- */

export function buildTrain() {
  const mats = createMaterials();
  const glowTexture = makeGlowTexture();
  const paperMats = createMiniMaterials();
  const treeMats = {
    trunk: new THREE.MeshStandardMaterial({ color: 0x3d2418, roughness: 0.9 }),
    green: new THREE.MeshStandardMaterial({ color: 0x11583e, roughness: 0.78, flatShading: true }),
    greenLight: new THREE.MeshStandardMaterial({ color: 0x1b6b4c, roughness: 0.78, flatShading: true }),
    snow: new THREE.MeshStandardMaterial({ color: 0xe2eefb, roughness: 0.92, side: THREE.DoubleSide }),
    star: new THREE.MeshStandardMaterial({
      color: 0xffdda0,
      emissive: 0xffb347,
      emissiveIntensity: 2.3,
      metalness: 0.5,
      roughness: 0.3,
    }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf1bf66, metalness: 0.8, roughness: 0.24, emissive: 0x6b420c, emissiveIntensity: 0.55 }),
    red: new THREE.MeshStandardMaterial({ color: 0xc22036, metalness: 0.55, roughness: 0.25, emissive: 0x5e0812, emissiveIntensity: 0.6 }),
  };

  const group = new THREE.Group();
  group.name = 'tren';
  group.add(buildTrack(mats));

  const loco = buildLocomotive(mats, glowTexture);
  const tender = buildTender(mats);
  const coach1 = buildCoach(mats, glowTexture, { variant: 'gifts', paperMats, treeMats });
  const coach2 = buildCoach(mats, glowTexture, { variant: 'trees', paperMats, treeMats });

  const vehicles = [
    { ...loco, offset: VEHICLE_OFFSETS.loco },
    { ...tender, offset: VEHICLE_OFFSETS.tender },
    { ...coach1, offset: VEHICLE_OFFSETS.coach1 },
    { ...coach2, offset: VEHICLE_OFFSETS.coach2 },
  ];
  vehicles.forEach((v) => group.add(v.group));

  const smoke = new TrainSmoke(90);
  group.add(smoke.points);

  const emitterLocal = new THREE.Vector3(0, 2.18, 0.82);
  const emitterWorld = new THREE.Vector3();
  const tangent = new THREE.Vector3();

  let travel = 0;

  const update = (time, dt) => {
    travel += TRAIN_SPEED * dt;
    const thetaLead = START_ANGLE + travel / TRACK_RADIUS;

    vehicles.forEach((v) => {
      const theta = thetaLead - v.offset / TRACK_RADIUS;
      v.group.position.set(Math.cos(theta) * TRACK_RADIUS, 0, Math.sin(theta) * TRACK_RADIUS);
      v.group.rotation.y = -theta;
      v.theta = theta;
      if (v === vehicles[0]) loco.theta = theta;
      v.wheels.forEach((w) => {
        w.object.rotation.x = travel / w.radius + w.phase;
      });
    });

    // Bielas
    const phi = travel / loco.driveRadius;
    const cy = RAIL_TOP + loco.driveRadius;
    const crank = loco.driveCrank;
    const midZ = (loco.driveZ[0] + loco.driveZ[1]) / 2;
    loco.rods.forEach((rod) => {
      rod.object.position.y = cy + Math.cos(phi) * crank;
      rod.object.position.z = midZ + Math.sin(phi) * crank;
    });

    // Faro parpadeante muy sutil
    loco.headGlow.material.opacity = 0.5 + 0.06 * Math.sin(time * 6.2) + 0.025 * Math.sin(time * 13.1);
    [coach1, coach2].forEach((c, i) => {
      c.lamp.intensity = 1.28 + 0.16 * Math.sin(time * 2.1 + i * 1.7);
    });

    // Humo desde la chimenea
    loco.group.updateMatrixWorld(true);
    emitterWorld.copy(emitterLocal);
    loco.group.localToWorld(emitterWorld);
    tangent.set(-Math.sin(loco.theta), 0, Math.cos(loco.theta));
    smoke.update(dt, emitterWorld, tangent, TRAIN_SPEED, dt > 0);
  };

  const setViewport = (heightPx, fovDeg, pixelRatio) => {
    smoke.setViewport(heightPx, fovDeg, pixelRatio);
  };

  /** Posición mundial de la locomotora, útil para la vista "El tren". */
  const getLocoPosition = (target = new THREE.Vector3()) => {
    const theta = loco.theta ?? START_ANGLE;
    return target.set(Math.cos(theta) * TRACK_RADIUS, 1.0, Math.sin(theta) * TRACK_RADIUS);
  };

  return { group, update, setViewport, getLocoPosition };
}
