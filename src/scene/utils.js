import * as THREE from 'three';

export const TAU = Math.PI * 2;

/** Generador pseudoaleatorio determinista para que la escena sea siempre la misma. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (edge0, edge1, x) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

export function range(rng, min, max) {
  return min + (max - min) * rng();
}

/** Crea una textura procedural a partir de un canvas. */
export function canvasTexture(width, height, draw, { srgb = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Halo circular suave, pensado para sprites aditivos. */
export function makeGlowTexture(stops) {
  const gradientStops = stops ?? [
    [0, 'rgba(255,255,255,1)'],
    [0.16, 'rgba(255,255,255,0.82)'],
    [0.38, 'rgba(255,255,255,0.28)'],
    [0.7, 'rgba(255,255,255,0.06)'],
    [1, 'rgba(255,255,255,0)'],
  ];
  return canvasTexture(
    128,
    128,
    (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gradientStops.forEach(([stop, color]) => gradient.addColorStop(stop, color));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },
    { srgb: false },
  );
}

/** Destello con cuatro puntas para la estrella y los brillos especiales. */
export function makeFlareTexture() {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';

      const drawStretchedGlow = (angle, length, thickness, alpha) => {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(angle);
        ctx.scale(length, thickness);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, `rgba(255,255,255,${alpha})`);
        g.addColorStop(0.25, `rgba(255,255,255,${alpha * 0.55})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, TAU);
        ctx.fill();
        ctx.restore();
      };

      drawStretchedGlow(0, w * 0.49, h * 0.028, 0.95);
      drawStretchedGlow(Math.PI / 2, h * 0.49, w * 0.028, 0.95);
      drawStretchedGlow(Math.PI / 4, w * 0.28, h * 0.016, 0.5);
      drawStretchedGlow(-Math.PI / 4, w * 0.28, h * 0.016, 0.5);

      const core = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.24);
      core.addColorStop(0, 'rgba(255,255,255,1)');
      core.addColorStop(0.25, 'rgba(255,255,255,0.75)');
      core.addColorStop(0.6, 'rgba(255,255,255,0.16)');
      core.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, w, h);
    },
    { srgb: false },
  );
}

/** Disco lunar con cráteres suaves y borde difuso. */
export function makeMoonTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const radius = w * 0.36;
    ctx.clearRect(0, 0, w, h);

    const halo = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, w * 0.5);
    halo.addColorStop(0, 'rgba(210,225,255,0.32)');
    halo.addColorStop(0.4, 'rgba(170,198,255,0.1)');
    halo.addColorStop(1, 'rgba(150,180,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.clip();

    const disc = ctx.createRadialGradient(cx - radius * 0.25, cy - radius * 0.3, radius * 0.1, cx, cy, radius * 1.05);
    disc.addColorStop(0, '#fffaf0');
    disc.addColorStop(0.55, '#f7e9c9');
    disc.addColorStop(0.86, '#e3cfa8');
    disc.addColorStop(1, '#c7b08b');
    ctx.fillStyle = disc;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    const craters = [
      [-0.3, -0.22, 0.2],
      [0.18, -0.34, 0.12],
      [0.3, 0.05, 0.24],
      [-0.05, 0.28, 0.17],
      [-0.42, 0.23, 0.11],
      [0.08, 0.02, 0.09],
      [0.48, -0.25, 0.08],
      [-0.18, 0.5, 0.08],
    ];
    for (const [ox, oy, size] of craters) {
      const x = cx + ox * radius;
      const y = cy + oy * radius;
      const r = size * radius;
      const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
      g.addColorStop(0, 'rgba(140,120,96,0.34)');
      g.addColorStop(0.65, 'rgba(170,146,112,0.2)');
      g.addColorStop(1, 'rgba(200,180,150,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }

    const shade = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.35, radius * 0.2, cx, cy, radius);
    shade.addColorStop(0, 'rgba(255,255,255,0)');
    shade.addColorStop(0.72, 'rgba(80,76,90,0)');
    shade.addColorStop(1, 'rgba(38,44,74,0.35)');
    ctx.fillStyle = shade;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
  });
}

/** Borrón de humo para el tren. */
export function makePuffTexture() {
  return canvasTexture(160, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = mulberry32(99);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const angle = rng() * TAU;
      const dist = rng() * w * 0.17;
      const x = w / 2 + Math.cos(angle) * dist;
      const y = h / 2 + Math.sin(angle) * dist;
      const r = w * (0.14 + rng() * 0.16);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.1 + rng() * 0.12;
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
  });
}

function drawStar(ctx, cx, cy, points, outer, inner, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/** Papel de regalo estampado, dibujado en canvas. */
export function makeWrappingTexture({ base, accent, pattern = 'stars', seed = 1, accentSoft = null }) {
  const soft = accentSoft ?? accent;
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(seed * 977 + 13);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    if (pattern === 'stripes') {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-Math.PI / 4);
      const step = 34;
      for (let x = -w * 1.5; x < w * 1.5; x += step) {
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(x, -h * 1.5, 11, h * 3);
        ctx.fillStyle = soft;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x + 17, -h * 1.5, 2.5, h * 3);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    } else if (pattern === 'plaid') {
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = accent;
      for (let i = 0; i < 3; i++) {
        const p = i * (w / 3) + 22;
        ctx.fillRect(p, 0, 24, h);
        ctx.fillRect(0, p, w, 24);
      }
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = soft;
      for (let i = 0; i < 6; i++) {
        const p = i * (w / 6) + 8;
        ctx.fillRect(p, 0, 3, h);
        ctx.fillRect(0, p, w, 3);
      }
      ctx.globalAlpha = 1;
    } else if (pattern === 'dots') {
      ctx.fillStyle = accent;
      const cell = 42;
      for (let row = -1; row < h / cell + 1; row++) {
        for (let col = -1; col < w / cell + 1; col++) {
          const x = col * cell + (row % 2 === 0 ? 0 : cell / 2) + 10;
          const y = row * cell + 12;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(x, y, 4.2, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 0.3;
          ctx.beginPath();
          ctx.arc(x + 21, y + 21, 1.8, 0, TAU);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    } else if (pattern === 'stars') {
      for (let i = 0; i < 24; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const s = 2.6 + rng() * 4.4;
        ctx.globalAlpha = 0.55 + rng() * 0.4;
        ctx.fillStyle = rng() > 0.3 ? accent : soft;
        drawStar(ctx, x, y, 5, s, s * 0.42, rng() * TAU);
      }
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = accent;
      for (let i = 0; i < 38; i++) {
        const x = rng() * w;
        const y = rng() * h;
        ctx.beginPath();
        ctx.arc(x, y, 0.6 + rng() * 1.2, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (pattern === 'snow') {
      for (let i = 0; i < 30; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const s = 2 + rng() * 3.6;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.45 + rng() * 0.45;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          ctx.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s);
          ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
        }
        ctx.lineWidth = 1.15;
        ctx.strokeStyle = accent;
        ctx.stroke();
      }
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = soft;
      for (let i = 0; i < 30; i++) {
        const x = rng() * w;
        const y = rng() * h;
        ctx.beginPath();
        ctx.arc(x, y, 0.7 + rng() * 1.3, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      // 'plain': motas muy sutiles de papel metalizado
      for (let i = 0; i < 180; i++) {
        ctx.fillStyle = rng() > 0.5 ? accent : '#ffffff';
        ctx.globalAlpha = 0.05 + rng() * 0.1;
        const x = rng() * w;
        const y = rng() * h;
        ctx.fillRect(x, y, 1 + rng() * 2.5, 1 + rng() * 2.5);
      }
      ctx.globalAlpha = 1;
    }
  });
}

/**
 * Entorno equirectangular nocturno para los reflejos de los materiales metálicos:
 * azul profundo, resplandor lunar y pequeños focos cálidos de las luces del árbol.
 */
export function makeNightEnvironmentTexture() {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#040714');
    sky.addColorStop(0.38, '#0b1735');
    sky.addColorStop(0.56, '#1a2c58');
    sky.addColorStop(0.66, '#101b36');
    sky.addColorStop(1, '#04070f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const glow = (x, y, rx, ry, color, alpha) => {
      ctx.save();
      ctx.translate(x * w, y * h);
      ctx.scale(rx * w, ry * h);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(${color},${alpha})`);
      g.addColorStop(0.45, `rgba(${color},${alpha * 0.35})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    };

    // Luna fría
    glow(0.2, 0.22, 0.14, 0.28, '175,205,255', 0.9);
    glow(0.2, 0.22, 0.035, 0.07, '240,246,255', 0.95);

    // Resplandor cálido del claro y las luces del abeto
    glow(0.56, 0.67, 0.34, 0.24, '255,174,86', 0.6);
    glow(0.5, 0.68, 0.1, 0.12, '255,214,140', 0.85);
    glow(0.64, 0.6, 0.08, 0.16, '255,128,92', 0.38);

    // Neblina verdosa del bosque
    glow(0.84, 0.6, 0.26, 0.18, '42,96,112', 0.48);
    glow(0.33, 0.64, 0.18, 0.1, '45,80,120', 0.35);

    // Bokeh cálido flotante
    const rng = mulberry32(777);
    for (let i = 0; i < 26; i++) {
      const x = 0.32 + rng() * 0.42;
      const y = 0.48 + rng() * 0.28;
      glow(x, y, 0.012 + rng() * 0.018, 0.03 + rng() * 0.04, rng() > 0.3 ? '255,205,130' : '255,120,100', 0.55);
    }
  });
}

/** Pequeña estrella de cinco puntas como Shape de Three.js. */
export function createStarShape(outerRadius, innerRadius, points = 5) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = Math.PI / 2 + (i * Math.PI) / points;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((m) => {
        for (const key of Object.keys(m)) {
          const value = m[key];
          if (value && value.isTexture) value.dispose();
        }
        m.dispose();
      });
    }
  });
}
