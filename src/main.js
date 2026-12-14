import '@fontsource/cormorant-garamond/latin-400.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/jost/latin-300.css';
import '@fontsource/jost/latin-400.css';
import '@fontsource/jost/latin-500.css';
import './style.css';

import { ChristmasWorld } from './scene/ChristmasWorld.js';
import { MusicBox } from './audio/musicBox.js';

const $ = (id) => document.getElementById(id);

const app = $('app');
const canvas = $('scene');
const loader = $('loader');
const loaderBar = $('loader-bar');
const loaderStatus = $('loader-status');
const loaderError = $('loader-error');

const btnPause = $('btn-pause');
const pauseLabel = $('pause-label');
const btnMusic = $('btn-music');
const btnView = $('btn-view');
const viewName = $('view-name');
const hint = $('hint');
const toast = $('toast');
const live = $('live');

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let world = null;
let music = null;
let isPaused = false;
let musicOn = false;
let musicBusy = false;
let viewSwapTimer = null;
let toastTimer = null;
let announceTimer = null;
let hintTimer = null;

/* -------------------------------------------------------------------------- */
/*                              Anuncios y avisos                             */
/* -------------------------------------------------------------------------- */

function announce(message) {
  clearTimeout(announceTimer);
  live.textContent = '';
  announceTimer = setTimeout(() => {
    live.textContent = message;
  }, 40);
}

function showToast(message, duration = 3600) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), duration);
}

function hideHint() {
  if (!hint || hint.classList.contains('is-hidden')) return;
  hint.classList.add('is-hidden');
  clearTimeout(hintTimer);
}

/* -------------------------------------------------------------------------- */
/*                              Control de la escena                          */
/* -------------------------------------------------------------------------- */

function setPaused(value, { notify = true } = {}) {
  isPaused = Boolean(value);
  if (world) world.setPaused(isPaused);
  btnPause.setAttribute('aria-pressed', String(isPaused));
  btnPause.title = isPaused ? 'Reanudar la escena (Espacio)' : 'Pausar la escena (Espacio)';
  pauseLabel.textContent = isPaused ? 'Reanudar' : 'Pausar';
  if (notify) announce(isPaused ? 'Escena en pausa' : 'Escena en marcha');
}

function setMusicState(on) {
  musicOn = Boolean(on);
  btnMusic.setAttribute('aria-pressed', String(musicOn));
  btnMusic.title = musicOn ? 'Silenciar la música (M)' : 'Música: Noche de Paz (M)';
}

async function toggleMusic() {
  if (!music || musicBusy) return;
  if (!music.supported) {
    showToast('Este navegador no permite reproducir audio.');
    return;
  }
  musicBusy = true;
  try {
    const playing = await music.toggle();
    setMusicState(Boolean(playing));
    announce(playing ? 'Música encendida. Suena Noche de Paz.' : 'Música en silencio.');
  } catch (error) {
    console.error('Error al reproducir la música:', error);
    showToast('No se pudo iniciar la música. Inténtalo de nuevo.');
  } finally {
    musicBusy = false;
  }
}

function handleViewChange(view) {
  announce(`Vista: ${view.name}`);
  if (!viewName) return;
  if (reducedMotionQuery.matches) {
    viewName.textContent = view.name;
    return;
  }
  viewName.classList.add('is-swapping');
  clearTimeout(viewSwapTimer);
  viewSwapTimer = setTimeout(() => {
    viewName.textContent = view.name;
    viewName.classList.remove('is-swapping');
  }, 160);
}

function bindUi() {
  btnPause.addEventListener('click', () => {
    setPaused(!isPaused);
  });

  btnMusic.addEventListener('click', () => {
    toggleMusic();
  });

  btnView.addEventListener('click', () => {
    hideHint();
    world?.nextView();
  });

  // La pista se despide en cuanto el visitante toma el control
  ['pointerdown', 'wheel', 'touchstart'].forEach((eventName) => {
    canvas.addEventListener(eventName, hideHint, { passive: true });
  });

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    const onControl =
      target instanceof Element && target.closest('button, a, input, textarea, select, [contenteditable="true"]');

    if (event.code === 'Space') {
      if (onControl) return;
      event.preventDefault();
      if (!event.repeat) setPaused(!isPaused);
    } else if (event.code === 'KeyM') {
      if (!event.repeat) toggleMusic();
    } else if (event.code === 'KeyV') {
      if (!event.repeat) {
        hideHint();
        world?.nextView();
      }
    }
  });
}

/* -------------------------------------------------------------------------- */
/*                                Arranque                                    */
/* -------------------------------------------------------------------------- */

function setLoader(percent, label) {
  if (loaderBar) loaderBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  if (loaderStatus && label) loaderStatus.textContent = label;
}

function showFatalError(error) {
  console.error(error);
  if (loaderBar) loaderBar.style.width = '100%';
  if (loaderStatus) loaderStatus.textContent = 'No se pudo encender la escena';
  if (loaderError) {
    loaderError.hidden = false;
    loaderError.textContent =
      'Tu navegador no ha podido iniciar WebGL. Prueba a activar la aceleración por hardware o a abrir la página en un navegador actualizado.';
  }
}

async function boot() {
  bindUi();

  music = new MusicBox();
  if (!music.supported) {
    btnMusic.disabled = true;
    btnMusic.title = 'El audio no está disponible en este navegador';
  }

  try {
    world = new ChristmasWorld(canvas);
    world.onViewChange = handleViewChange;
    await world.init(setLoader);

    setLoader(100, '¡Feliz Navidad!');
    await wait(380);

    // Esperar brevemente a que las fuentes estén listas para el fundido de entrada
    await Promise.race([document.fonts?.ready ?? Promise.resolve(), wait(900)]);

    if (reducedMotionQuery.matches) {
      setPaused(true, { notify: false });
    }

    world.start();
    app.classList.add('is-ready');
    app.classList.remove('is-loading');
    loader.classList.add('is-hidden');
    setTimeout(() => loader.remove(), 1250);

    hintTimer = setTimeout(hideHint, 14000);
  } catch (error) {
    showFatalError(error);
  }
}

window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  world?.dispose();
  music?.dispose();
});

boot();
