'use strict';

(() => {
  const root = document.getElementById('panel-wake');
  if (!root) return;

  const face = root.querySelector('.wake-face');
  const durationEl = root.querySelector('#wake-duration');
  const statusEl = root.querySelector('#wake-status');
  const toggleBtn = root.querySelector('#wake-toggle');
  const backgroundChk = root.querySelector('#wake-background');
  const schedulerChk = root.querySelector('#wake-scheduler');
  const stopAtInput = root.querySelector('#wake-stop-at');
  const hintEl = root.querySelector('#wake-hint');
  const video = root.querySelector('#wake-pip-video');
  const mp3Audio = root.querySelector('#wake-keep-audio');

  /** MP3 silencioso em loop (mesma técnica do movemycursor.com). */
  const SILENT_MP3 =
    'data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//oeAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAAEAAABIADAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMD//////////////////////////////////////////////////////////////////wAAADFMYXZjNTguMTM0AAAAAAAAAAAAAAAANjAAAASwAAAAAAABIABJAnQ=';

  let running = false;
  let startedAt = 0;
  let tickId = null;
  let keepAliveId = null;
  let canvasDrawId = null;
  let wakeLock = null;
  let audioCtx = null;
  let audioNodes = null;
  let engineCanvas = null;

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatElapsed(ms) {
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  function setHint(text) {
    if (hintEl) hintEl.textContent = text || '';
  }

  function describeSecureContext() {
    if (window.isSecureContext) return '';
    return (
      'Este arquivo foi aberto como file:// (duplo-clique no HTML). Wake Lock e PiP ' +
      'não funcionam assim. Na pasta my-todo rode: python3 -m http.server 8080 ' +
      'e abra http://localhost:8080/index.html#wake — ou use o GitHub Pages (HTTPS).'
    );
  }

  function buildActiveHint() {
    if (!window.isSecureContext) return describeSecureContext();

    const parts = [];
    if (wakeLock) parts.push('Wake Lock: ativo');
    else if ('wakeLock' in navigator) parts.push('Wake Lock: falhou');
    else parts.push('Wake Lock: não suportado');

    if (audioNodes) parts.push('WebAudio: ativo');
    if (mp3Audio) parts.push(mp3Audio.paused ? 'áudio MP3: pausado' : 'áudio MP3: tocando');
    if (video) parts.push(video.paused ? 'vídeo: pausado' : 'vídeo: tocando');

    const pipOpen = document.pictureInPictureElement === video;
    if (backgroundChk.checked) parts.push(pipOpen ? 'PiP: aberto' : 'PiP: só engine (ok)');

    if (document.visibilityState === 'hidden') {
      parts.push('aba em segundo plano — engine segue se vídeo/MP3 não pausarem');
    }
    return parts.join(' · ');
  }

  function render() {
    const elapsed = running ? Date.now() - startedAt : 0;
    durationEl.textContent = formatElapsed(elapsed);
    face.classList.toggle('wake-active', running);
    toggleBtn.textContent = running ? 'Parar' : 'Iniciar';
    statusEl.textContent = running ? 'Sessão ativa' : 'Pronto';
    stopAtInput.disabled = !schedulerChk.checked;
  }

  function parseStopAtToday() {
    const raw = stopAtInput.value;
    if (!raw) return null;
    const [hh, mm] = raw.split(':').map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
    const d = new Date();
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  }

  function shouldAutoStop() {
    if (!schedulerChk.checked) return false;
    const target = parseStopAtToday();
    if (target === null) return false;
    return Date.now() >= target;
  }

  async function acquireWakeLock() {
    if (!running || !('wakeLock' in navigator)) return;
    if (document.visibilityState === 'hidden') return;
    try {
      if (wakeLock && !wakeLock.released) return;
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    } catch {
      wakeLock = null;
    }
  }

  async function releaseWakeLock() {
    try {
      await wakeLock?.release();
    } catch {
      // ignore
    }
    wakeLock = null;
  }

  function startSilentAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') void audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    gain.gain.value = 1e-4;
    osc.frequency.value = 440;
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    audioNodes = { osc, gain };
  }

  function stopSilentAudio() {
    try {
      audioNodes?.osc.stop();
    } catch {
      // ignore
    }
    audioNodes = null;
  }

  function startMp3Loop() {
    if (!mp3Audio) return;
    if (!mp3Audio.getAttribute('src')) mp3Audio.src = SILENT_MP3;
    mp3Audio.loop = true;
    void mp3Audio.play().catch(() => {});
  }

  function stopMp3Loop() {
    if (!mp3Audio) return;
    mp3Audio.pause();
    mp3Audio.removeAttribute('src');
    mp3Audio.load();
  }

  function startCanvasVideoEngine() {
    engineCanvas = document.createElement('canvas');
    engineCanvas.width = 1;
    engineCanvas.height = 1;
    const ctx = engineCanvas.getContext('2d');
    let dark = false;

    const draw = () => {
      if (!ctx) return;
      ctx.fillStyle = dark ? '#000000' : '#010101';
      ctx.fillRect(0, 0, 1, 1);
      dark = !dark;
    };

    draw();
    const stream = engineCanvas.captureStream(1);
    video.srcObject = stream;
    canvasDrawId = setInterval(draw, 1000);
    void video.play().catch(() => {});
  }

  function stopCanvasVideoEngine() {
    if (canvasDrawId !== null) {
      clearInterval(canvasDrawId);
      canvasDrawId = null;
    }
    engineCanvas = null;
    video.pause();
    video.removeAttribute('src');
    video.srcObject = null;
  }

  async function enterVideoPictureInPicture() {
    if (!backgroundChk.checked) return;
    if (!('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) return;
    try {
      await video.play();
      if (video !== document.pictureInPictureElement) {
        await video.requestPictureInPicture();
      }
    } catch {
      // PiP opcional; engine de vídeo/áudio é o que importa para sono
    }
  }

  async function exitVideoPictureInPicture() {
    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
      }
    } catch {
      // ignore
    }
  }

  async function nudgeEngine() {
    if (!running) return;
    try {
      if (video.paused) await video.play();
    } catch {
      // ignore
    }
    try {
      if (mp3Audio?.paused) await mp3Audio.play();
    } catch {
      // ignore
    }
    if (audioCtx?.state === 'suspended') await audioCtx.resume();
    await acquireWakeLock();
    if (running) setHint(buildActiveHint());
  }

  function startKeepAliveWatch() {
    keepAliveId = setInterval(() => void nudgeEngine(), 4000);
  }

  function stopKeepAliveWatch() {
    if (keepAliveId !== null) {
      clearInterval(keepAliveId);
      keepAliveId = null;
    }
  }

  async function startKeepAliveEngine() {
    startMp3Loop();
    startSilentAudio();
    startCanvasVideoEngine();
    await nudgeEngine();
    startKeepAliveWatch();
  }

  async function stopKeepAliveEngine() {
    stopKeepAliveWatch();
    await exitVideoPictureInPicture();
    stopCanvasVideoEngine();
    stopMp3Loop();
    stopSilentAudio();
  }

  async function startSession() {
    running = true;
    startedAt = Date.now();
    render();

    await startKeepAliveEngine();
    await acquireWakeLock();
    await enterVideoPictureInPicture();

    setHint(buildActiveHint());

    tickId = setInterval(() => {
      if (shouldAutoStop()) {
        void stopSession();
        setHint('Sessão encerrada no horário programado.');
        return;
      }
      render();
    }, 1000);
  }

  async function stopSession() {
    running = false;
    if (tickId !== null) {
      clearInterval(tickId);
      tickId = null;
    }
    await stopKeepAliveEngine();
    await releaseWakeLock();
    render();
  }

  toggleBtn.addEventListener('click', async () => {
    if (running) {
      await stopSession();
      setHint('');
    } else {
      await startSession();
    }
  });

  schedulerChk.addEventListener('change', () => {
    stopAtInput.disabled = !schedulerChk.checked;
  });

  document.addEventListener('visibilitychange', () => {
    if (!running) return;
  void nudgeEngine();
  });

  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    if (running) void stopSession();
  });

  const envHint = describeSecureContext();
  if (envHint) setHint(envHint);

  render();
})();