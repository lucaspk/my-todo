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

  const canvasFrame = root.querySelector('.paint-canvas-area');
  const worldEl = root.querySelector('#paint-world');
  const textLayer = root.querySelector('#paint-text-layer');

  let tool = 'pencil';
  let color = '#000000';
  let pencilWidth = 2;
  let penWidth = 8;
  let eraserWidth = 16;
  let textFontSize = 22;

  let drawing = false;
  let last = null;
  let spaceHeld = false;
  let panning = false;
  let panPointerLast = null;
  let panX = 0;
  let panY = 0;
  let worldCssW = 0;
  let worldCssH = 0;
  let edgePanRaf = 0;
  let edgePanClient = null;
  let textPlaceStart = null;
  let textBlurReady = false;

  let activeTextEl = null;

  const undoButton = root.querySelector('#undo');
  const redoButton = root.querySelector('#redo');
  const undoStack = [];
  const redoStack = [];
  const MAX_HISTORY = 30;

  const EXPAND_CSS = 640;
  const EDGE_MARGIN = 44;
  const EDGE_PAN_SPEED = 10;
  const WORLD_EDGE = 56;

  function dpr() {
    return Math.min(window.devicePixelRatio || 1, 2);
  }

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
    commitActiveTextEditor(false);
    redoStack.push(capture());
    applySnapshot(undoStack.pop());
    updateHistoryButtons();
  }

  function redo() {
    if (!redoStack.length) return;
    commitActiveTextEditor(false);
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

  function viewportRect() {
    return canvasFrame.getBoundingClientRect();
  }

  function maxPanX() {
    return Math.max(0, worldCssW - canvasFrame.clientWidth);
  }

  function maxPanY() {
    return Math.max(0, worldCssH - canvasFrame.clientHeight);
  }

  function readPanFromScroll() {
    panX = canvasFrame.scrollLeft;
    panY = canvasFrame.scrollTop;
  }

  function applyPanToScroll() {
    panX = Math.min(maxPanX(), Math.max(0, panX));
    panY = Math.min(maxPanY(), Math.max(0, panY));
    canvasFrame.scrollLeft = panX;
    canvasFrame.scrollTop = panY;
  }

  function clampPan() {
    readPanFromScroll();
    applyPanToScroll();
  }

  function updateWorldElSize() {
    if (!worldEl) return;
    worldEl.style.width = `${worldCssW}px`;
    worldEl.style.height = `${worldCssH}px`;
  }

  function bitmapScale() {
    return canvas.width / worldCssW;
  }

  function toWorld(e) {
    const vr = viewportRect();
    const cssX = e.clientX - vr.left + canvasFrame.scrollLeft;
    const cssY = e.clientY - vr.top + canvasFrame.scrollTop;
    const scale = bitmapScale();
    return { x: cssX * scale, y: cssY * scale, cssX, cssY };
  }

  function setWorldCssSize(w, h, opts = {}) {
    const scale = dpr();
    const bitmapW = Math.max(1, Math.round(w * scale));
    const bitmapH = Math.max(1, Math.round(h * scale));

    if (bitmapW === canvas.width && bitmapH === canvas.height && w === worldCssW && h === worldCssH) {
      return;
    }

    const prev = canvas.width && canvas.height ? capture() : null;
    const shiftBitmapX = Math.round((opts.shiftCssX || 0) * scale);
    const shiftBitmapY = Math.round((opts.shiftCssY || 0) * scale);

    worldCssW = w;
    worldCssH = h;
    canvas.width = bitmapW;
    canvas.height = bitmapH;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    updateWorldElSize();

    ctx.globalCompositeOperation = 'source-over';
    fillBackground();

    if (prev) {
      ctx.putImageData(prev, shiftBitmapX, shiftBitmapY);
    }

    if (opts.shiftCssX) panX += opts.shiftCssX;
    if (opts.shiftCssY) panY += opts.shiftCssY;
    applyPanToScroll();
  }

  function growWorld(dir) {
    let addLeft = 0;
    let addRight = 0;
    let addTop = 0;
    let addBottom = 0;
    if (dir.left) addLeft = EXPAND_CSS;
    if (dir.right) addRight = EXPAND_CSS;
    if (dir.top) addTop = EXPAND_CSS;
    if (dir.bottom) addBottom = EXPAND_CSS;

    const nextW = worldCssW + addLeft + addRight;
    const nextH = worldCssH + addTop + addBottom;
    setWorldCssSize(nextW, nextH, { shiftCssX: addLeft, shiftCssY: addTop });
  }

  function ensureWorldFitsPoint(point) {
    const scale = bitmapScale();
    const marginBitmap = WORLD_EDGE * scale;
    const need = { left: false, right: false, top: false, bottom: false };

    if (point.x < marginBitmap) need.left = true;
    if (point.x > canvas.width - marginBitmap) need.right = true;
    if (point.y < marginBitmap) need.top = true;
    if (point.y > canvas.height - marginBitmap) need.bottom = true;

    if (need.left || need.right || need.top || need.bottom) growWorld(need);
  }

  function initWorldFromViewport() {
    const rect = canvasFrame.getBoundingClientRect();
    const baseW = Math.max(400, Math.round(rect.width) || 800);
    const baseH = Math.max(320, Math.round(rect.height) || 600);
    worldCssW = 0;
    worldCssH = 0;
    panX = 0;
    panY = 0;
    setWorldCssSize(baseW * 2, baseH * 2);
    panX = Math.round(baseW * 0.25);
    panY = Math.round(baseH * 0.25);
    applyPanToScroll();
    fillBackground();
  }

  function ensureWorldFitsViewport() {
    const rect = canvasFrame.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    if (worldCssW >= rect.width && worldCssH >= rect.height) return;
    initWorldFromViewport();
  }

  function clearCanvas() {
    if (!confirm('Limpar todo o desenho? Esta ação pode ser desfeita.')) return;
    commitActiveTextEditor(false);
    pushUndoCheckpoint();
    fillBackground();
  }

  function stampDot(point) {
    applyBrushStyle();
    ctx.beginPath();
    ctx.arc(point.x, point.y, currentWidth() / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function shouldPanGesture(e) {
    if (spaceHeld || e.button === 1 || e.buttons === 4) return true;
    return tool === 'hand' && (e.button === undefined || e.button === 0);
  }

  function updateAreaCursor() {
    canvasFrame.classList.toggle('paint-canvas-area--pan-ready', (spaceHeld || tool === 'hand') && !panning);
    canvasFrame.classList.toggle('paint-canvas-area--panning', panning);
    canvasFrame.classList.toggle('paint-canvas-area--text', tool === 'text' && !spaceHeld);
    canvasFrame.classList.toggle('paint-canvas-area--hand', tool === 'hand' && !panning);
    canvas.classList.toggle('paint-canvas--eraser', tool === 'eraser');
  }

  function stopEdgePanLoop() {
    edgePanClient = null;
    if (edgePanRaf) {
      cancelAnimationFrame(edgePanRaf);
      edgePanRaf = 0;
    }
  }

  function edgePanStep() {
    edgePanRaf = 0;
    if (!drawing || !edgePanClient) return;

    const vr = viewportRect();
    const x = edgePanClient.x - vr.left;
    const y = edgePanClient.y - vr.top;
    let moved = false;

    if (x < EDGE_MARGIN) {
      panX = Math.max(0, panX - EDGE_PAN_SPEED);
      moved = true;
    } else if (x > vr.width - EDGE_MARGIN) {
      panX = Math.min(maxPanX(), panX + EDGE_PAN_SPEED);
      moved = true;
    }
    if (y < EDGE_MARGIN) {
      panY = Math.max(0, panY - EDGE_PAN_SPEED);
      moved = true;
    } else if (y > vr.height - EDGE_MARGIN) {
      panY = Math.min(maxPanY(), panY + EDGE_PAN_SPEED);
      moved = true;
    }
    if (moved) applyPanToScroll();

    edgePanRaf = requestAnimationFrame(edgePanStep);
  }

  function startEdgePanLoop(e) {
    edgePanClient = { x: e.clientX, y: e.clientY };
    if (!edgePanRaf) edgePanRaf = requestAnimationFrame(edgePanStep);
  }

  function startStroke(e) {
    if (tool === 'text') {
      if (e.button !== undefined && e.button !== 0) return;
      if (spaceHeld) return;
      if (activeTextEl && e.target === activeTextEl) return;
      e.preventDefault();
      textPlaceStart = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      return;
    }

    if (shouldPanGesture(e)) {
      if (e.button !== undefined && e.button !== 0 && e.button !== 1) return;
      e.preventDefault();
      panning = true;
      readPanFromScroll();
      panPointerLast = { x: e.clientX, y: e.clientY };
      canvasFrame.setPointerCapture(e.pointerId);
      updateAreaCursor();
      return;
    }

    if (e.button !== undefined && e.button !== 0) return;

    const p = toWorld(e);
    ensureWorldFitsPoint(p);

    pushUndoCheckpoint();
    drawing = true;
    canvas.setPointerCapture(e.pointerId);
    last = toWorld(e);
    stampDot(last);
    startEdgePanLoop(e);
  }

  function continueStroke(e) {
    if (panning && panPointerLast) {
      panX -= e.clientX - panPointerLast.x;
      panY -= e.clientY - panPointerLast.y;
      panPointerLast = { x: e.clientX, y: e.clientY };
      applyPanToScroll();
      return;
    }

    if (!drawing) return;

    edgePanClient = { x: e.clientX, y: e.clientY };

    let p = toWorld(e);
    ensureWorldFitsPoint(p);
    p = toWorld(e);

    applyBrushStyle();
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last = p;
  }

  function endStroke(e) {
    if (tool === 'text' && textPlaceStart && textPlaceStart.pointerId === e.pointerId) {
      const dx = e.clientX - textPlaceStart.x;
      const dy = e.clientY - textPlaceStart.y;
      textPlaceStart = null;
      if (Math.hypot(dx, dy) >= 8) return;

      if (activeTextEl) {
        const r = activeTextEl.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right
          && e.clientY >= r.top && e.clientY <= r.bottom;
        if (inside) return;
        commitActiveTextEditor(true);
        return;
      }

      const p = toWorld(e);
      openTextEditor(p.cssX, p.cssY);
      return;
    }

    if (panning) {
      panning = false;
      panPointerLast = null;
      updateAreaCursor();
      try {
        canvasFrame.releasePointerCapture(e.pointerId);
      } catch (_) { /* noop */ }
      return;
    }

    if (!drawing) return;
    drawing = false;
    stopEdgePanLoop();
    ctx.globalCompositeOperation = 'source-over';
  }

  function commitActiveTextEditor(pushHistory = true) {
    if (!activeTextEl) return;

    const text = activeTextEl.value.replace(/\r\n/g, '\n');
    const left = parseFloat(activeTextEl.style.left) || 0;
    const top = parseFloat(activeTextEl.style.top) || 0;
    const fontPx = parseFloat(activeTextEl.style.fontSize) || textFontSize;
    const ink = activeTextEl.style.color || color;

    activeTextEl.remove();
    activeTextEl = null;

    const trimmed = text.trimEnd();
    if (!trimmed) return;

    if (pushHistory) pushUndoCheckpoint();

    const scale = bitmapScale();
    const fontSize = fontPx * scale;
    const lineHeight = fontSize * 1.35;
    const lines = trimmed.split('\n');

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = ink;
    ctx.font = `${fontSize}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => {
      ctx.fillText(line, left * scale, top * scale + i * lineHeight);
    });
    ctx.restore();
  }

  function openTextEditor(cssX, cssY) {
    if (!textLayer) return;
    commitActiveTextEditor();

    const scale = bitmapScale();
    ensureWorldFitsPoint({ x: cssX * scale, y: cssY * scale });

    const el = document.createElement('textarea');
    el.className = 'paint-text-editor';
    el.rows = 2;
    el.setAttribute('aria-label', 'Caixa de texto');
    el.style.left = `${cssX}px`;
    el.style.top = `${cssY}px`;
    el.style.color = color;
    el.style.fontSize = `${textFontSize}px`;

    textBlurReady = false;
    textLayer.appendChild(el);
    activeTextEl = el;

    el.addEventListener('blur', () => {
      if (!textBlurReady) return;
      commitActiveTextEditor(true);
    });

    el.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        el.value = '';
        el.blur();
      }
      ev.stopPropagation();
    });

    el.addEventListener('pointerdown', ev => ev.stopPropagation());

    requestAnimationFrame(() => {
      el.focus();
      textBlurReady = true;
    });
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
    if (activeTextEl) {
      activeTextEl.style.color = color;
    }
  }

  function selectTool(next) {
    if (next !== 'text') commitActiveTextEditor(true);
    tool = next;
    root.querySelectorAll('.paint-tool').forEach(btn => {
      const active = btn.dataset.tool === tool;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    pencilSizeGroup.hidden = tool !== 'pencil';
    penSizeGroup.hidden = tool !== 'pen' && tool !== 'text';
    eraserSizeGroup.hidden = tool !== 'eraser';
    const penSizeLabel = penSizeGroup?.querySelector('label');
    if (penSizeLabel) {
      penSizeLabel.textContent = tool === 'text' ? 'Tamanho da fonte' : 'Ponta da caneta';
    }
    colorGroup.hidden = tool === 'eraser';
    if (colorPicker) colorPicker.hidden = tool === 'eraser';
    updateAreaCursor();
  }

  function exportPng() {
    commitActiveTextEditor(true);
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

  function syncTextFontFromPen() {
    textFontSize = Math.max(12, Math.round(penWidth * 2.75));
    if (tool === 'text' && sizeValue) sizeValue.textContent = penWidth;
  }

  canvasFrame.addEventListener('scroll', () => {
    panX = canvasFrame.scrollLeft;
    panY = canvasFrame.scrollTop;
  }, { passive: true });

  canvasFrame.addEventListener('pointerdown', startStroke);
  canvasFrame.addEventListener('pointermove', continueStroke);
  canvasFrame.addEventListener('pointerup', endStroke);
  canvasFrame.addEventListener('pointercancel', endStroke);
  canvasFrame.addEventListener('lostpointercapture', endStroke);
  canvasFrame.addEventListener('contextmenu', e => e.preventDefault());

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

    if (key === ' ' && !e.repeat) {
      e.preventDefault();
      spaceHeld = true;
      updateAreaCursor();
      return;
    }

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
      else if (key === 't') selectTool('text');
      else if (key === 'm') selectTool('hand');
    }
  });

  document.addEventListener('keyup', e => {
    if (e.key === ' ' && paintPanelActive()) {
      spaceHeld = false;
      updateAreaCursor();
    }
  });

  window.addEventListener('blur', () => {
    spaceHeld = false;
    updateAreaCursor();
  });

  root.querySelectorAll('.paint-swatch').forEach(btn => {
    btn.addEventListener('click', () => setColor(btn.dataset.color));
  });

  colorPicker?.addEventListener('input', () => setColor(colorPicker.value));

  sizeInput.addEventListener('input', () => {
    penWidth = Number(sizeInput.value);
    sizeValue.textContent = penWidth;
    syncTextFontFromPen();
  });

  pencilInput.addEventListener('input', () => {
    pencilWidth = Number(pencilInput.value);
    pencilValue.textContent = pencilWidth;
  });

  eraserInput.addEventListener('input', () => {
    eraserWidth = Number(eraserInput.value);
    eraserValue.textContent = eraserWidth;
  });

  const ro = new ResizeObserver(() => clampPan());
  ro.observe(canvasFrame);

  if (root.id === 'panel-paint' && root.closest('main.app')) {
    new MutationObserver(() => {
      if (paintPanelActive()) {
        requestAnimationFrame(() => {
          ensureWorldFitsViewport();
          clampPan();
        });
      }
    }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  }

  initWorldFromViewport();
  selectTool('pencil');
  setColor(color);
  syncTextFontFromPen();
  updateHistoryButtons();
  updateAreaCursor();

  root.dataset.paintReady = '1';
}

(function () {
  document.querySelectorAll('#panel-paint').forEach(initPaint);
})();