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

  let running = false;
  let startedAt = 0;
  let tickId = null;
  let pipDrawId = null;
  let wakeLock = null;
  let audioCtx = null;
  let audioNodes = null;
  let pipCanvas = null;
  let docPipWindow = null;

  /** Janela PiP HTML (Chrome/Edge); fallback vídeo usa canvas minúsculo. */
  const DOC_PIP = { width: 112, height: 32 };
  const VIDEO_PIP = { width: 96, height: 54 };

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
      'e abra http://localhost:8080/index.html#wake — ou use o GitHub Pages (HTTPS). ' +
      'Publicar não é obrigatório para testar; localhost já resolve.'
    );
  }

  function buildActiveHint() {
    if (!window.isSecureContext) return describeSecureContext();

    const parts = [];
    if (wakeLock) parts.push('Wake Lock: ativo');
    else if ('wakeLock' in navigator) parts.push('Wake Lock: falhou');
    else parts.push('Wake Lock: não suportado');

    if (audioNodes) parts.push('áudio: ativo');
    const pipOpen = (docPipWindow && !docPipWindow.closed)
      || document.pictureInPictureElement === video;
    if (backgroundChk.checked) parts.push(pipOpen ? 'PiP: aberto' : 'PiP: não abriu');

    if (document.visibilityState === 'hidden') {
      parts.push('aba em segundo plano — a tela pode apagar até você voltar');
    } else {
      parts.push('deixe o navegador aberto; “apagar” do Mac pode ser sono do sistema, não só da tela');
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
    updateDocPipContent();
  }

  function updateDocPipContent() {
    if (!docPipWindow || docPipWindow.closed) return;
    const el = docPipWindow.document.getElementById('wake-pip-time');
    if (el) el.textContent = formatElapsed(Date.now() - startedAt);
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
    if (!('wakeLock' in navigator)) return;
    try {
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
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    gain.gain.value = 0.0001;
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

  function setupPipStream() {
    pipCanvas = document.createElement('canvas');
    pipCanvas.width = VIDEO_PIP.width;
    pipCanvas.height = VIDEO_PIP.height;
    const ctx = pipCanvas.getContext('2d');
    let frame = 0;

    const draw = () => {
      if (!ctx) return;
      ctx.fillStyle = frame % 2 ? '#141414' : '#161616';
      ctx.fillRect(0, 0, pipCanvas.width, pipCanvas.height);
      ctx.fillStyle = '#b0b0b0';
      ctx.font = '9px system-ui, sans-serif';
      ctx.fillText(formatElapsed(Date.now() - startedAt), 4, 12);
      frame += 1;
    };

    draw();
    const stream = pipCanvas.captureStream(1);
    video.srcObject = stream;
    video.width = VIDEO_PIP.width;
    video.height = VIDEO_PIP.height;
    pipDrawId = setInterval(draw, 1000);
  }

  function teardownPipStream() {
    if (pipDrawId !== null) {
      clearInterval(pipDrawId);
      pipDrawId = null;
    }
    pipCanvas = null;
    video.pause();
    video.removeAttribute('src');
    video.srcObject = null;
  }

  async function openDocumentPip() {
    if (!window.documentPictureInPicture) return false;
    try {
      const pipWindow = await window.documentPictureInPicture.requestWindow({
        width: DOC_PIP.width,
        height: DOC_PIP.height,
      });
      const doc = pipWindow.document;
      const style = doc.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; margin: 0; }
        html, body { height: 100%; }
        body {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 4px 6px;
          background: #141414;
          color: #c8c8c8;
          font: 600 10px/1 system-ui, sans-serif;
          user-select: none;
        }
        #wake-pip-time { font-variant-numeric: tabular-nums; }
      `;
      const time = doc.createElement('span');
      time.id = 'wake-pip-time';
      time.textContent = formatElapsed(Date.now() - startedAt);
      doc.head.append(style);
      doc.body.append(time);

      pipWindow.addEventListener('pagehide', () => {
        if (docPipWindow === pipWindow) docPipWindow = null;
      });
      docPipWindow = pipWindow;
      return true;
    } catch {
      docPipWindow = null;
      return false;
    }
  }

  async function enterVideoPictureInPicture() {
    if (!('pictureInPictureEnabled' in document) || !document.pictureInPictureEnabled) return;
    try {
      await video.play();
      if (video !== document.pictureInPictureElement) {
        await video.requestPictureInPicture();
      }
    } catch {
      setHint('PiP indisponível — áudio e wake lock continuam ativos.');
    }
  }

  async function closeBackgroundPip() {
    if (docPipWindow && !docPipWindow.closed) {
      try {
        docPipWindow.close();
      } catch {
        // ignore
      }
    }
    docPipWindow = null;
    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
      }
    } catch {
      // ignore
    }
  }

  async function openBackgroundMode() {
    if (!backgroundChk.checked) return;

    startSilentAudio();

    const usedDocPip = await openDocumentPip();
    if (usedDocPip) return;

    setupPipStream();
    try {
      await video.play();
    } catch {
      // play pode falhar sem gesto — já temos o clique no botão
    }
    await enterVideoPictureInPicture();
  }

  async function startSession() {
    running = true;
    startedAt = Date.now();
    render();

    await acquireWakeLock();

    await openBackgroundMode();

    setHint(buildActiveHint());

    tickId = setInterval(() => {
      if (shouldAutoStop()) {
        stopSession();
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
    await closeBackgroundPip();
    teardownPipStream();
    stopSilentAudio();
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
    if (document.visibilityState === 'visible') {
      acquireWakeLock();
    } else {
      setHint(buildActiveHint());
    }
  });

  window.addEventListener('pagehide', (event) => {
    // bfcache ao trocar de aba: não encerrar a sessão
    if (event.persisted) return;
    if (running) void stopSession();
  });

  const envHint = describeSecureContext();
  if (envHint) setHint(envHint);

  render();
})();