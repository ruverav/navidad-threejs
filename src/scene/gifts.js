import * as THREE from 'three';
import { makeWrappingTexture, mulberry32, range, TAU } from './utils.js';

const PAPERS = [
  { base: '#9c1b2f', accent: '#f7d18a', pattern: 'stars', seed: 1 },
  { base: '#0c4a3a', accent: '#f1c773', accentSoft: '#c99a4a', pattern: 'stripes', seed: 2 },
  { base: '#182f66', accent: '#f5ead2', accentSoft: '#efc671', pattern: 'snow', seed: 3 },
  { base: '#f0e4cf', accent: '#c6953f', accentSoft: '#b3283a', pattern: 'stars', seed: 4 },
  { base: '#50203f', accent: '#e8b768', accentSoft: '#f4dfb8', pattern: 'plaid', seed: 5 },
  { base: '#e9dcc8', accent: '#b3283a', accentSoft: '#c99a4a', pattern: 'dots', seed: 6 },
  { base: '#0f6878', accent: '#f4d594', accentSoft: '#fff2d8', pattern: 'stars', seed: 7 },
  { base: '#b32236', accent: '#f6e7cd', accentSoft: '#f4d28f', pattern: 'dots', seed: 8 },
  { base: '#1d3a2a', accent: '#e5c27a', accentSoft: '#f3dcae', pattern: 'plaid', seed: 9 },
  { base: '#7c1d36', accent: '#f2c983', accentSoft: '#f9e5bb', pattern: 'stripes', seed: 10 },
];

const RIBBONS = {
  gold: { color: 0xf2bd63, metalness: 0.72, roughness: 0.28 },
  ivory: { color: 0xf7ecd8, metalness: 0.34, roughness: 0.34 },
  crimson: { color: 0xb81f35, metalness: 0.36, roughness: 0.32 },
  emerald: { color: 0x0f6a4a, metalness: 0.36, roughness: 0.3 },
  roseGold: { color: 0xe6a47c, metalness: 0.75, roughness: 0.26 },
};

/*
 * Distribución de los regalos alrededor del abeto (ángulo en grados, radio, tamaño).
 * Los radios y tamaños están calculados para dejar libre la vía del tren (radio 5,85).
 */
const GIFT_LAYOUT = [
  { a: 2, r: 4.05, w: 1.05, h: 0.82, d: 0.95, paper: 0, ribbon: 'gold', ry: 0.35 },
  { a: 16, r: 3.6, w: 0.72, h: 0.62, d: 0.7, paper: 3, ribbon: 'crimson', ry: -0.25, snow: true },
  { a: 28, r: 4.42, w: 0.62, h: 0.55, d: 0.62, paper: 6, ribbon: 'gold', ry: 0.5 },
  { a: 40, r: 3.82, w: 0.95, h: 0.7, d: 0.82, paper: 1, ribbon: 'gold', ry: -0.32 },
  { a: 52, r: 4.35, w: 0.78, h: 0.92, d: 0.74, paper: 2, ribbon: 'ivory', ry: 0.18 },
  { a: 64, r: 3.72, w: 0.7, h: 0.58, d: 0.76, paper: 4, ribbon: 'gold', ry: 0.42, snow: true },
  { a: 76, r: 4.45, w: 0.58, h: 0.5, d: 0.6, paper: 8, ribbon: 'gold', ry: -0.4 },
  { a: 88, r: 3.85, w: 0.72, h: 0.62, d: 0.68, paper: 7, ribbon: 'ivory', ry: 0.22 },
  { a: 100, r: 4.4, w: 0.82, h: 0.76, d: 0.82, paper: 9, ribbon: 'gold', ry: -0.2 },
  { a: -14, r: 4.28, w: 0.86, h: 0.78, d: 0.84, paper: 5, ribbon: 'gold', ry: 0.28 },
  { a: -30, r: 3.75, w: 0.66, h: 0.56, d: 0.7, paper: 0, ribbon: 'gold', ry: -0.38, snow: true },
  { a: -48, r: 4.35, w: 0.84, h: 0.7, d: 0.82, paper: 1, ribbon: 'gold', ry: 0.1, cylinder: true },
  { a: -68, r: 3.68, w: 0.72, h: 0.62, d: 0.74, paper: 6, ribbon: 'roseGold', ry: 0.3 },
  { a: -92, r: 4.38, w: 0.9, h: 0.78, d: 0.86, paper: 0, ribbon: 'gold', ry: -0.15 },
  { a: 125, r: 3.9, w: 0.95, h: 0.8, d: 0.86, paper: 5, ribbon: 'crimson', ry: 0.36, snow: true },
  { a: 152, r: 4.35, w: 0.72, h: 0.8, d: 0.7, paper: 2, ribbon: 'gold', ry: -0.3 },
  { a: 182, r: 3.75, w: 0.9, h: 0.72, d: 0.8, paper: 7, ribbon: 'ivory', ry: 0.2 },
  { a: 210, r: 4.4, w: 0.68, h: 0.6, d: 0.7, paper: 3, ribbon: 'crimson', ry: 0.45, cylinder: true },
  { a: 238, r: 3.8, w: 0.8, h: 0.7, d: 0.76, paper: 4, ribbon: 'gold', ry: -0.22 },
  { a: 266, r: 4.35, w: 0.76, h: 0.64, d: 0.78, paper: 6, ribbon: 'gold', ry: 0.3 },
  { a: 292, r: 3.72, w: 0.7, h: 0.6, d: 0.72, paper: 8, ribbon: 'roseGold', ry: -0.3, snow: true },
  { a: 318, r: 4.4, w: 0.84, h: 0.72, d: 0.8, paper: 3, ribbon: 'crimson', ry: 0.2 },
  { a: 342, r: 3.78, w: 0.64, h: 0.56, d: 0.66, paper: 9, ribbon: 'gold', ry: -0.35 },
];

function createBow(material, scale = 1) {
  const bow = new THREE.Group();

  const loopGeometry = new THREE.TorusGeometry(0.145, 0.045, 8, 24);
  const left = new THREE.Mesh(loopGeometry, material);
  left.position.set(-0.135, 0.085, 0);
  left.rotation.set(-Math.PI / 2 + 0.36, 0, -0.48);
  left.scale.set(1.0, 0.74, 1.0);
  left.castShadow = true;

  const right = new THREE.Mesh(loopGeometry, material);
  right.position.set(0.135, 0.085, 0);
  right.rotation.set(-Math.PI / 2 + 0.36, 0, 0.48);
  right.scale.set(1.0, 0.74, 1.0);
  right.castShadow = true;

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.078, 14, 10), material);
  knot.position.set(0, 0.075, 0);
  knot.scale.set(0.86, 0.72, 0.95);
  knot.castShadow = true;

  const tailGeometry = new THREE.BoxGeometry(0.078, 0.022, 0.3);
  const tailLeft = new THREE.Mesh(tailGeometry, material);
  tailLeft.position.set(-0.085, 0.03, 0.13);
  tailLeft.rotation.set(0.06, 0.36, 0.08);
  tailLeft.castShadow = true;

  const tailRight = new THREE.Mesh(tailGeometry, material);
  tailRight.position.set(0.085, 0.03, 0.13);
  tailRight.rotation.set(0.06, -0.36, -0.08);
  tailRight.castShadow = true;

  bow.add(left, right, knot, tailLeft, tailRight);
  bow.scale.setScalar(scale);
  return bow;
}

export function buildGifts() {
  const rng = mulberry32(5150);
  const group = new THREE.Group();
  group.name = 'regalos';

  const paperTextures = PAPERS.map((p) => makeWrappingTexture(p));
  const paperMaterials = paperTextures.map(
    (map) =>
      new THREE.MeshPhysicalMaterial({
        map,
        roughness: 0.5,
        metalness: 0.06,
        clearcoat: 0.35,
        clearcoatRoughness: 0.42,
        envMapIntensity: 0.55,
      }),
  );

  const ribbonMaterials = {};
  for (const [key, def] of Object.entries(RIBBONS)) {
    ribbonMaterials[key] = new THREE.MeshPhysicalMaterial({
      color: def.color,
      metalness: def.metalness,
      roughness: def.roughness,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
      envMapIntensity: 0.9,
    });
  }

  const snowMaterial = new THREE.MeshStandardMaterial({
    color: 0xe2eefb,
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.45,
  });
  const moundGeometry = new THREE.SphereGeometry(1, 18, 10);
  const snowPatchGeometry = new THREE.DodecahedronGeometry(1, 0);

  GIFT_LAYOUT.forEach((g) => {
    const gift = new THREE.Group();
    const paperMat = paperMaterials[g.paper % paperMaterials.length];
    const ribbonMat = ribbonMaterials[g.ribbon];
    const center = new THREE.Vector3(Math.cos((g.a * Math.PI) / 180) * g.r, 0, Math.sin((g.a * Math.PI) / 180) * g.r);

    // Montículo de nieve que asienta el regalo en el suelo
    const footprint = g.cylinder ? g.w * 0.56 : Math.max(g.w, g.d) * 0.62;
    const mound = new THREE.Mesh(moundGeometry, snowMaterial);
    mound.position.y = 0.005;
    mound.scale.set(footprint + 0.08, 0.075, footprint + 0.08);
    mound.receiveShadow = true;
    gift.add(mound);

    if (g.cylinder) {
      const radius = g.w / 2;
      const baseY = 0.025;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.98, g.h, 40, 1), paperMat);
      body.position.y = baseY + g.h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      gift.add(body);

      // Tapa ligeramente más ancha
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.06, radius * 1.06, 0.075, 40, 1), paperMat);
      lid.position.y = baseY + g.h - 0.015;
      lid.castShadow = true;
      lid.receiveShadow = true;
      gift.add(lid);

      // Cinta alrededor del cuerpo
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(radius + 0.014, radius + 0.014, 0.11, 40, 1, true),
        ribbonMat,
      );
      band.position.y = baseY + g.h * 0.42;
      band.castShadow = true;
      gift.add(band);

      // Cintas cruzadas sobre la tapa
      const rw = 0.12;
      const stripA = new THREE.Mesh(new THREE.BoxGeometry(radius * 2.16, 0.018, rw), ribbonMat);
      stripA.position.y = baseY + g.h + 0.028;
      stripA.castShadow = true;
      const stripB = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.018, radius * 2.16), ribbonMat);
      stripB.position.y = baseY + g.h + 0.029;
      stripB.castShadow = true;
      gift.add(stripA, stripB);

      const bow = createBow(ribbonMat, THREE.MathUtils.clamp(g.w * 0.88, 0.72, 1.15));
      bow.position.y = baseY + g.h + 0.025;
      gift.add(bow);
    } else {
      const baseY = 0.03;
      const box = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), paperMat);
      box.position.y = baseY + g.h / 2;
      box.castShadow = true;
      box.receiveShadow = true;
      gift.add(box);

      const rw = THREE.MathUtils.clamp(Math.min(g.w, g.d) * 0.17, 0.085, 0.15);
      const stripX = new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.026, g.h + 0.022, rw), ribbonMat);
      stripX.position.y = baseY + g.h / 2;
      stripX.castShadow = true;
      stripX.receiveShadow = true;
      gift.add(stripX);

      const stripZ = new THREE.Mesh(new THREE.BoxGeometry(rw, g.h + 0.026, g.d + 0.026), ribbonMat);
      stripZ.position.y = baseY + g.h / 2;
      stripZ.castShadow = true;
      stripZ.receiveShadow = true;
      gift.add(stripZ);

      const bow = createBow(ribbonMat, THREE.MathUtils.clamp(Math.max(g.w, g.d) * 0.72, 0.68, 1.12));
      bow.position.y = baseY + g.h + 0.012;
      gift.add(bow);

      if (g.snow) {
        const patch = new THREE.Mesh(snowPatchGeometry, snowMaterial);
        patch.position.set(g.w * 0.27, baseY + g.h + 0.035, -g.d * 0.27);
        patch.scale.set(g.w * 0.2, 0.038, g.d * 0.18);
        patch.rotation.y = rng() * TAU;
        patch.receiveShadow = true;
        gift.add(patch);
      }
    }

    gift.position.copy(center);
    gift.rotation.y = g.ry + range(rng, -0.04, 0.04);
    group.add(gift);
  });

  return group;
}
