'use strict';

function initPaint(root) {
  if (!root || root.dataset.paintReady === '1') return;

  const canvas = root.querySelector('#paint-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const sizeInput = root.querySelector('#size');
  const sizeValue = root.querySelector('#size-value');
  const pencilInput = root.querySelector('#pencil-size');
  const pencilValue = root.querySelector('#pencil-size-value');
  const eraserInput = root.querySelector('#eraser-size');
  const eraserValue = root.querySelector('#eraser-size-value');
  const penSizeGroup = root.querySelector('#pen-size-group');
  const pencilSizeGroup = root.querySelector('#pencil-size-group');
  const eraserSizeGroup = root.querySelector('#eraser-size-group');
  const colorGroup = root.querySelector('#paint-color-group');
  const colorPicker = root.querySelector('#paint-color-picker');

  let tool = 'pencil';
  let color = '#000000';
  let pencilWidth = 2;
  let penWidth = 8;
  let eraserWidth = 16;
  let drawing = false;
  let last = null;

  const undoButton = root.querySelector('#undo');
  const redoButton = root.querySelector('#redo');
  const undoStack = [];
  const redoStack = [];
  const MAX_HISTORY = 30;

  const canvasFrame = root.querySelector('.paint-canvas-area');

  function capture() {
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  }

  function applySnapshot(snapshot) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.putImageData(snapshot, 0, 0);
  }

  function updateHistoryButtons() {
    undoButton.disabled = undoStack.length === 0;
    redoButton.disabled = redoStack.length === 0;
  }

  function pushUndoCheckpoint() {
    undoStack.push(capture());
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    updateHistoryButtons();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(capture());
    applySnapshot(undoStack.pop());
    updateHistoryButtons();
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(capture());
    applySnapshot(redoStack.pop());
    updateHistoryButtons();
  }

  function currentWidth() {
    if (tool === 'pencil') return pencilWidth;
    if (tool === 'eraser') return eraserWidth;
    return penWidth;
  }

  function applyBrushStyle() {
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      const ink = 'rgba(0, 0, 0, 1)';
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
    }
    ctx.lineWidth = currentWidth();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  function fillBackground() {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function clearCanvas() {
    if (!confirm('Limpar todo o desenho? Esta ação pode ser desfeita.')) return;
    pushUndoCheckpoint();
    fillBackground();
  }

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * canvas.width / rect.width,
      y: (e.clientY - rect.top) * canvas.height / rect.height
    };
  }

  function stampDot(point) {
    applyBrushStyle();
    ctx.beginPath();
    ctx.arc(point.x, point.y, currentWidth() / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function startStroke(e) {
    if (e.button !== undefined && e.button !== 0) return;
    pushUndoCheckpoint();
    drawing = true;
    canvas.setPointerCapture(e.pointerId);
    last = toCanvas(e);
    stampDot(last);
  }

  function continueStroke(e) {
    if (!drawing) return;
    const p = toCanvas(e);
    applyBrushStyle();
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last = p;
  }

  function endStroke() {
    drawing = false;
    ctx.globalCompositeOperation = 'source-over';
  }

  function setColor(next) {
    color = next;
    root.querySelectorAll('.paint-swatch').forEach(btn => {
      const match = btn.dataset.color.toLowerCase() === next.toLowerCase();
      btn.classList.toggle('active', match);
      btn.setAttribute('aria-pressed', match ? 'true' : 'false');
    });
    if (colorPicker && colorPicker.value.toLowerCase() !== next.toLowerCase()) {
      colorPicker.value = next;
    }
    if (tool === 'eraser') selectTool('pen');
  }

  function selectTool(next) {
    tool = next;
    root.querySelectorAll('.paint-tool').forEach(btn => {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    pencilSizeGroup.hidden = tool !== 'pencil';
    penSizeGroup.hidden = tool !== 'pen';
    eraserSizeGroup.hidden = tool !== 'eraser';
    colorGroup.hidden = tool === 'eraser';
    if (colorPicker) colorPicker.hidden = tool === 'eraser';
    canvas.classList.toggle('paint-canvas--eraser', tool === 'eraser');
  }

  function exportPng() {
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const fctx = flat.getContext('2d');
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, flat.width, flat.height);
    fctx.drawImage(canvas, 0, 0);
    const link = document.createElement('a');
    link.download = `desenho-${new Date().toISOString().slice(0, 10)}.png`;
    link.href = flat.toDataURL('image/png');
    link.click();
  }

  function paintPanelActive() {
    return !root.hidden && !root.hasAttribute('hidden');
  }

  function resizeCanvasToDisplay() {
    const box = canvasFrame || canvas;
    const rect = box.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));

    if (targetW === canvas.width && targetH === canvas.height) return;

    const prev = capture();
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.globalCompositeOperation = 'source-over';
    if (prev.width === targetW && prev.height === targetH) {
      applySnapshot(prev);
    } else {
      fillBackground();
      const temp = document.createElement('canvas');
      temp.width = prev.width;
      temp.height = prev.height;
      temp.getContext('2d').putImageData(prev, 0, 0);
      ctx.drawImage(temp, 0, 0, targetW, targetH);
    }
  }

  canvas.addEventListener('pointerdown', startStroke);
  canvas.addEventListener('pointermove', continueStroke);
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  canvas.addEventListener('lostpointercapture', endStroke);

  root.querySelectorAll('.paint-tool').forEach(btn => {
    btn.addEventListener('click', () => selectTool(btn.dataset.tool));
  });

  undoButton.addEventListener('click', undo);
  redoButton.addEventListener('click', redo);
  root.querySelector('#clear').addEventListener('click', clearCanvas);
  root.querySelector('#paint-export').addEventListener('click', exportPng);

  document.addEventListener('keydown', e => {
    if (!paintPanelActive()) return;
    if (e.target.matches('input, textarea, select')) return;

    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (mod && key === 'z' && e.shiftKey) {
      e.preventDefault();
      redo();
      return;
    }
    if (mod && key === 'z') {
      e.preventDefault();
      undo();
      return;
    }
    if (mod && key === 'y') {
      e.preventDefault();
      redo();
      return;
    }

    if (!mod && !e.altKey) {
      if (key === 'l') selectTool('pencil');
      else if (key === 'p') selectTool('pen');
      else if (key === 'b') selectTool('eraser');
    }
  });

  root.querySelectorAll('.paint-swatch').forEach(btn => {
    btn.addEventListener('click', () => setColor(btn.dataset.color));
  });

  colorPicker?.addEventListener('input', () => setColor(colorPicker.value));

  sizeInput.addEventListener('input', () => {
    penWidth = Number(sizeInput.value);
    sizeValue.textContent = penWidth;
  });

  pencilInput.addEventListener('input', () => {
    pencilWidth = Number(pencilInput.value);
    pencilValue.textContent = pencilWidth;
  });

  eraserInput.addEventListener('input', () => {
    eraserWidth = Number(eraserInput.value);
    eraserValue.textContent = eraserWidth;
  });

  const ro = new ResizeObserver(() => resizeCanvasToDisplay());
  ro.observe(canvasFrame || canvas);

  if (root.id === 'panel-paint' && root.closest('main.app')) {
    new MutationObserver(() => {
      if (paintPanelActive()) requestAnimationFrame(resizeCanvasToDisplay);
    }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  }

  fillBackground();
  selectTool('pencil');
  setColor(color);
  updateHistoryButtons();
  requestAnimationFrame(() => resizeCanvasToDisplay());

  root.dataset.paintReady = '1';
}

(function () {
  const root = document.getElementById('panel-paint');
  if (root) initPaint(root);
})();