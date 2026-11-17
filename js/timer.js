'use strict';

(() => {
  const root = document.getElementById('panel-timer');
  if (!root) return;

  const KEY = 'timer-saved-durations';
  const PRESETS = [5, 15, 30].map(min => min * 60000);

  const face = root.querySelector('.timer-face');
  const display = root.querySelector('#display');
  const progress = root.querySelector('#progress');
  const statusLabel = root.querySelector('#status');
  const toggleBtn = root.querySelector('#toggle');
  const resetBtn = root.querySelector('#reset');
  const saveBtn = root.querySelector('#save');
  const removeBtn = root.querySelector('#remove');
  const savedSelect = root.querySelector('#saved');

  let totalMs = 0;
  let remainingMs = 0;
  let endAt = 0;
  let timerId = null;
  let audioCtx = null;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function format(ms) {
    const s = Math.ceil(ms / 1000);
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }

  function parseTime(text) {
    const value = text.trim();
    let ms = null;
    const mmss = value.match(/^(\d{1,3}):(\d{1,2})$/);
    if (mmss && Number(mmss[2]) < 60) {
      ms = (Number(mmss[1]) * 60 + Number(mmss[2])) * 1000;
    } else if (/^\d{1,3}$/.test(value)) {
      ms = Number(value) * 60000;
    }
    return ms > 0 ? ms : null;
  }

  function render() {
    const running = timerId !== null;
    const finished = remainingMs === 0 && totalMs > 0;
    display.readOnly = running;
    if (document.activeElement !== display) display.value = format(remainingMs);
    progress.style.width = (totalMs ? (remainingMs / totalMs) * 100 : 0) + '%';
    statusLabel.textContent = running
      ? 'Rodando'
      : finished ? 'Concluído' : remainingMs < totalMs ? 'Pausado' : 'Pronto';
    toggleBtn.textContent = running ? 'Pausar' : 'Iniciar';
  }

  function loadSaved() {
    try {
      const list = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(list) ? list.filter(n => typeof n === 'number' && n > 0) : [];
    } catch {
      return [];
    }
  }

  function storeSaved(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch {
      // storage indisponível
    }
  }

  function makeGroup(label, values) {
    const group = document.createElement('optgroup');
    group.label = label;
    values.forEach(ms => group.append(new Option(format(ms), String(ms))));
    return group;
  }

  function renderOptions() {
    const saved = loadSaved().filter(ms => !PRESETS.includes(ms)).sort((a, b) => a - b);
    savedSelect.innerHTML = '';
    savedSelect.append(makeGroup('Presets', PRESETS));
    if (saved.length) savedSelect.append(makeGroup('Salvas', saved));

    if ([...PRESETS, ...saved].includes(totalMs)) {
      savedSelect.value = String(totalMs);
    } else {
      savedSelect.prepend(new Option('Personalizado', '', true, true));
    }
    removeBtn.disabled = !saved.includes(Number(savedSelect.value));
  }

  function stop() {
    if (timerId === null) return;
    clearInterval(timerId);
    timerId = null;
    remainingMs = Math.max(0, endAt - Date.now());
  }

  function setDuration(ms) {
    stop();
    totalMs = ms;
    remainingMs = ms;
    face.classList.remove('done');
    render();
    renderOptions();
  }

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }

  function beep() {
    if (!audioCtx) return;
    for (let i = 0; i < 3; i++) {
      const t = audioCtx.currentTime + i * 0.4;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  }

  function tick() {
    remainingMs = Math.max(0, endAt - Date.now());
    if (remainingMs === 0) {
      clearInterval(timerId);
      timerId = null;
      face.classList.add('done');
      beep();
    }
    render();
  }

  function start() {
    ensureAudio();
    if (remainingMs <= 0) {
      remainingMs = totalMs;
      face.classList.remove('done');
    }
    if (remainingMs <= 0) return;
    endAt = Date.now() + remainingMs;
    timerId = setInterval(tick, 250);
    tick();
  }

  function reset() {
    stop();
    remainingMs = totalMs;
    face.classList.remove('done');
    render();
  }

  display.addEventListener('change', () => {
    const ms = parseTime(display.value);
    if (ms) setDuration(ms);
    else display.value = format(totalMs);
  });

  display.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      display.value = format(totalMs);
      display.blur();
    }
  });

  savedSelect.addEventListener('change', () => {
    if (savedSelect.value) setDuration(Number(savedSelect.value));
  });

  saveBtn.addEventListener('click', () => {
    if (totalMs <= 0 || PRESETS.includes(totalMs)) return;
    const list = loadSaved();
    if (!list.includes(totalMs)) list.push(totalMs);
    storeSaved(list);
    renderOptions();
  });

  removeBtn.addEventListener('click', () => {
    const value = Number(savedSelect.value);
    if (PRESETS.includes(value)) return;
    storeSaved(loadSaved().filter(n => n !== value));
    renderOptions();
  });

  toggleBtn.addEventListener('click', () => {
    if (timerId !== null) {
      stop();
      render();
    } else {
      start();
    }
  });

  resetBtn.addEventListener('click', reset);

  setDuration(PRESETS[0]);
})();