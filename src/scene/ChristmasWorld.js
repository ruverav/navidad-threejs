import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { TAU, clamp01, smoothstep, makeNightEnvironmentTexture } from './utils.js';
import { buildEnvironment } from './environment.js';
import { buildTree } from './tree.js';
import { buildGifts } from './gifts.js';
import { buildTrain } from './train.js';
import { buildSnowfall, buildSnowSparkles } from './snow.js';

const DEG = Math.PI / 180;

const FOG_COLOR = 0x0c1e3e;

/**
 * Vistas de cámara. `halfWidth` y `halfHeight` definen el encuadre mínimo
 * que debe caber en pantalla; el radio se adapta a cualquier proporción.
 */
const VIEWS = [
  {
    id: 'claro',
    name: 'El claro',
    azimuth: 33 * DEG,
    polar: 85.5 * DEG,
    target: new THREE.Vector3(-0.15, 4.45, 0.05),
    baseRadius: 27.2,
    halfWidth: 8.2,
    halfHeight: 6.5,
    lateralShift: 2.0,
    mobileShift: 1.9,
  },
  {
    id: 'abeto',
    name: 'El abeto',
    azimuth: 17 * DEG,
    polar: 85.2 * DEG,
    target: new THREE.Vector3(0.05, 6.4, 0.0),
    baseRadius: 17.6,
    halfWidth: 3.9,
    halfHeight: 4.9,
    lateralShift: 1.3,
    mobileShift: 2.1,
  },
  {
    id: 'tren',
    name: 'El tren',
    azimuth: 42 * DEG,
    polar: 78.5 * DEG,
    target: new THREE.Vector3(2.15, 1.85, 2.25),
    baseRadius: 12.2,
    halfWidth: 4.9,
    halfHeight: 3.5,
    lateralShift: 1.45,
    mobileShift: 0.8,
  },
];

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.034 },
    uVignette: { value: 0.66 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec3 col = texture2D(tDiffuse, uv).rgb;

      // Viñeta suave, con forma ligeramente ovalada
      vec2 p = (uv - 0.5) * vec2(1.0, 0.92);
      float d = length(p);
      float vig = smoothstep(0.88, 0.3, d);
      col *= mix(uVignette, 1.0, vig);

      // Contraste tonal: sombras frías, luces cálidas
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 warm = col * vec3(1.035, 1.0, 0.955);
      vec3 cool = col * vec3(0.93, 0.975, 1.07);
      col = mix(cool, col, smoothstep(0.0, 0.34, lum));
      col = mix(col, warm, smoothstep(0.5, 1.0, lum));

      // Grano fotográfico muy fino
      float n = hash(gl_FragCoord.xy + vec2(fract(uTime * 7.13) * 131.0, fract(uTime * 3.71) * 71.0));
      col += (n - 0.5) * uGrain * (0.45 + 0.55 * (1.0 - lum));

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class ChristmasWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.paused = false;
    this.time = 0;
    this.currentViewIndex = 0;
    this.transition = null;
    this.controls = null;
    this.composer = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.aspect = this.width / this.height;
    this.fov = 36;
    this.dpr = 1;
    this._autoRotateAllowed = false;
    this._userInteracted = false;
    this._idleTimer = null;
    this._raf = 0;
    this._lastFrame = 0;
    this._running = false;
    this._onResize = this._handleResize.bind(this);
    this._onVisibility = this._handleVisibility.bind(this);
    this.onViewChange = null;
  }

  /* ---------------------------------------------------------------------- */
  /*                           Inicialización                                */
  /* ---------------------------------------------------------------------- */

  async init(onProgress) {
    const report = async (pct, label) => {
      if (onProgress) onProgress(pct, label);
      await new Promise((resolve) => {
        requestAnimationFrame(() => setTimeout(resolve, 0));
      });
    };

    await report(8, 'Abriendo la noche…');
    this._initCore();

    await report(22, 'Despertando las estrellas…');
    this.env = buildEnvironment();
    this.scene.add(this.env.group);

    await report(42, 'Plantando el abeto…');
    this.tree = buildTree();
    this.scene.add(this.tree.group);

    await report(62, 'Colocando los regalos…');
    this.gifts = buildGifts();
    this.scene.add(this.gifts);

    await report(76, 'Enganchando el tren…');
    this.train = buildTrain();
    this.scene.add(this.train.group);

    await report(87, 'Haciendo nevar…');
    this.snow = buildSnowfall();
    this.sparkles = buildSnowSparkles();
    this.scene.add(this.snow.points, this.sparkles.points);

    await report(95, 'Encendiendo las luces…');
    this._initPostprocessing();
    this._computeFraming();
    this._applyInitialPose();
    this._bindEvents();
    this._updateViewportDependent();

    // Precompilar materiales para evitar tirones en el primer fotograma
    try {
      if (this.renderer.compileAsync && this.renderer.extensions.has('KHR_parallel_shader_compile')) {
        await this.renderer.compileAsync(this.scene, this.camera);
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
    } catch (error) {
      console.warn('No se pudo precompilar la escena:', error);
    }

    this._simulate(0);
    this.composer.render();
    await report(100, '¡Feliz Navidad!');
  }

  /** Arranca la animación cuando el cargador ya está listo para despedirse. */
  start() {
    if (this._running) return;
    this._lastFrame = performance.now();
    this._running = true;
    this._raf = requestAnimationFrame((t) => this._loop(t));
    this._scheduleAutoRotate(6800);
  }

  _initCore() {
    const canvas = this.canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 720 ? 1.9 : 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(FOG_COLOR, 0.012);

    // Entorno nocturno para los reflejos metálicos
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envSource = makeNightEnvironmentTexture();
    envSource.mapping = THREE.EquirectangularReflectionMapping;
    const envTarget = pmrem.fromEquirectangular(envSource);
    this.scene.environment = envTarget.texture;
    this.scene.environmentIntensity = 0.72;
    envSource.dispose();
    pmrem.dispose();

    this.fov = this._computeFov(this.aspect);
    this.camera = new THREE.PerspectiveCamera(this.fov, this.aspect, 0.1, 280);
    this.camera.position.set(10, 7.5, 16);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.65;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 31.5;
    this.controls.minPolarAngle = 0.55;
    this.controls.maxPolarAngle = 1.525;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.24;
    this.controls.target.copy(VIEWS[0].target);

    this.controls.addEventListener('start', () => {
      this._autoRotateAllowed = false;
      this._userInteracted = true;
      this.controls.autoRotate = false;
      if (this._idleTimer) {
        clearTimeout(this._idleTimer);
        this._idleTimer = null;
      }
      if (this.transition) this._finishTransition();
    });
    this.controls.addEventListener('end', () => {
      this._scheduleAutoRotate(8500);
    });
  }

  _initPostprocessing() {
    const renderer = this.renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
      type: THREE.HalfFloatType,
      samples: 4,
      depthBuffer: true,
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(this.width, this.height);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.33, 0.55, 0.9);
    this.composer.addPass(this.bloomPass);

    this.composer.addPass(new OutputPass());

    this.gradePass = new ShaderPass(GradeShader);
    this.gradePass.uniforms.uVignette.value = 0.66;
    this.gradePass.uniforms.uGrain.value = 0.034;
    this.composer.addPass(this.gradePass);
  }

  /* ---------------------------------------------------------------------- */
  /*                              Encuadre                                  */
  /* ---------------------------------------------------------------------- */

  _computeFov(aspect) {
    if (aspect >= 1.35) return 36;
    return 36 + Math.min(26, (1.35 - aspect) * 29);
  }

  _poseForView(view, aspect = this.aspect, fov = this.fov) {
    const tanV = Math.tan((fov * DEG) / 2);
    const tanH = tanV * aspect;
    const portrait = 1 - smoothstep(0.55, 1.05, aspect);
    const wide = smoothstep(0.95, 1.45, aspect);

    // En pantallas verticales se ensancha ligeramente el encuadre para que quepa toda la vía
    const widthNeed = view.halfWidth + 0.25 * portrait;
    const radius = Math.max(view.baseRadius, view.halfHeight / tanV, widthNeed / tanH);

    const target = view.target.clone();
    target.y += view.mobileShift * portrait;

    // En pantallas anchas el claro se desplaza a la derecha para dejar aire al título
    const right = new THREE.Vector3(Math.cos(view.azimuth), 0, -Math.sin(view.azimuth));
    target.addScaledVector(right, -view.lateralShift * wide);

    const spherical = new THREE.Spherical(radius, view.polar, view.azimuth);
    const offset = new THREE.Vector3().setFromSpherical(spherical);
    return { target, radius, spherical, position: target.clone().add(offset) };
  }

  _computeFraming() {
    this.fov = this._computeFov(this.aspect);
    this.camera.fov = this.fov;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  _applyInitialPose() {
    const view = VIEWS[this.currentViewIndex];
    const pose = this._poseForView(view);
    this._userInteracted = false;
    this.camera.position.copy(pose.position);
    this.controls.target.copy(pose.target);
    this.camera.lookAt(pose.target);
    this.controls.update();
  }

  /** Inicia una transición suave hacia una vista predefinida. */
  goToView(index, { duration = 1.9, silent = false } = {}) {
    const view = VIEWS[((index % VIEWS.length) + VIEWS.length) % VIEWS.length];
    this.currentViewIndex = VIEWS.indexOf(view);
    this._userInteracted = false;
    if (!silent && this.onViewChange) this.onViewChange(view);

    if (duration <= 0 || !this.controls) {
      this._applyInitialPose();
      return;
    }

    const fromTarget = this.controls.target.clone();
    const fromSpherical = new THREE.Spherical().setFromVector3(
      this.camera.position.clone().sub(fromTarget),
    );
    const pose = this._poseForView(view);

    let thetaDelta = pose.spherical.theta - fromSpherical.theta;
    thetaDelta = ((((thetaDelta + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

    this.transition = {
      elapsed: 0,
      duration,
      fromTarget,
      toTarget: pose.target,
      fromRadius: fromSpherical.radius,
      toRadius: pose.radius,
      fromPhi: fromSpherical.phi,
      toPhi: pose.spherical.phi,
      fromTheta: fromSpherical.theta,
      thetaDelta,
    };

    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this._autoRotateAllowed = false;
    if (this._idleTimer) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
  }

  nextView() {
    this.goToView(this.currentViewIndex + 1);
  }

  _finishTransition() {
    if (!this.transition) return;
    this.transition = null;
    if (this.controls) {
      this.controls.enabled = true;
      this.controls.update();
    }
    this._scheduleAutoRotate(7500);
  }

  _updateTransition(dt) {
    const tr = this.transition;
    if (!tr) return;
    tr.elapsed += dt;
    const raw = clamp01(tr.elapsed / tr.duration);
    // Suavizado de quintic ease-in-out
    const e = raw < 0.5 ? 16 * raw ** 5 : 1 - Math.pow(-2 * raw + 2, 5) / 2;

    const target = tr.fromTarget.clone().lerp(tr.toTarget, e);
    const spherical = new THREE.Spherical(
      THREE.MathUtils.lerp(tr.fromRadius, tr.toRadius, e),
      THREE.MathUtils.lerp(tr.fromPhi, tr.toPhi, e),
      tr.fromTheta + tr.thetaDelta * e,
    );
    const offset = new THREE.Vector3().setFromSpherical(spherical);
    this.camera.position.copy(target).add(offset);
    this.camera.lookAt(target);
    this.controls.target.copy(target);

    if (raw >= 1) this._finishTransition();
  }

  _scheduleAutoRotate(delay) {
    if (this._idleTimer) clearTimeout(this._idleTimer);
    this._idleTimer = setTimeout(() => {
      this._idleTimer = null;
      this._autoRotateAllowed = true;
      if (this.controls && !this.paused && !this.transition) {
        this.controls.autoRotate = true;
      }
    }, delay);
  }

  /* ---------------------------------------------------------------------- */
  /*                              Bucle y eventos                           */
  /* ---------------------------------------------------------------------- */

  _bindEvents() {
    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  _handleVisibility() {
    if (document.hidden) {
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = 0;
    } else if (this._running && !this._raf) {
      this._lastFrame = performance.now();
      this._raf = requestAnimationFrame((t) => this._loop(t));
    }
  }

  _handleResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width === this.width && height === this.height) return;

    const previousAspect = this.aspect;
    this.width = width;
    this.height = height;
    this.aspect = width / height;

    this.dpr = Math.min(window.devicePixelRatio || 1, width < 720 ? 1.9 : 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.dpr);
      this.composer.setSize(width, height);
    }
    this._computeFraming();
    this._updateViewportDependent();

    if (Math.abs(this.aspect - previousAspect) > 0.055) {
      // Si el visitante no ha movido la cámara a mano, reencuadrar la vista actual
      if (this.transition || !this._userInteracted || this._autoRotateAllowed) {
        this.goToView(this.currentViewIndex, { duration: 0.7, silent: true });
      }
    }
  }

  _updateViewportDependent() {
    const heightPx = this.height;
    this.env.setViewport(this.dpr);
    this.tree.setViewport(heightPx, this.fov, this.dpr);
    this.train.setViewport(heightPx, this.fov, this.dpr);
    this.snow.setViewport(heightPx, this.fov, this.dpr);
    this.sparkles.setViewport(heightPx, this.fov, this.dpr);
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.controls) {
      this.controls.autoRotate = !this.paused && this._autoRotateAllowed && !this.transition;
    }
  }

  _simulate(dt) {
    const time = this.time;
    const step = this.paused ? 0 : dt;
    this.env.update(time, this.camera);
    this.tree.update(time, this.camera);
    this.train.update(time, step);
    this.snow.update(time);
    this.sparkles.update(time);
    this.gradePass.uniforms.uTime.value = time;
  }

  _loop(now) {
    if (!this._running) return;
    this._raf = requestAnimationFrame((t) => this._loop(t));

    const rawDt = Math.min((now - this._lastFrame) / 1000, 0.05);
    this._lastFrame = now;
    const dt = Math.max(rawDt, 0.0001);

    if (!this.paused) this.time += dt;

    if (this.transition) {
      this._updateTransition(dt);
    } else if (this.controls.enabled) {
      this.controls.update();
    }

    this._simulate(dt);
    this.composer.render();
  }

  dispose() {
    this._running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._idleTimer) clearTimeout(this._idleTimer);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.controls?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
