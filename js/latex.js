'use strict';

(() => {
  const panel = document.getElementById('panel-latex');
  if (!panel) return;

  const STORAGE_KEY = 'my-todo-latex';
  const LAYOUT_KEY = 'my-todo-latex-layout';
  const LATEX_JS_BASE = 'https://cdn.jsdelivr.net/npm/latex.js@0.12.6/dist/';
  const DEBOUNCE_MS = 450;
  const PREVIEW_DEBOUNCE_MS = 650;

  const DEFAULT_TEMPLATE = `\\documentclass{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath}

\\title{Minha página}
\\author{Você}
\\date{\\today}

\\begin{document}
\\maketitle

Olá, \\LaTeX{}! Escreva aqui.

\\[
  E = mc^2
\\]

\\end{document}
`;

  const els = {
    docTabs: document.getElementById('latex-doc-tabs'),
    docTitle: document.getElementById('latex-doc-title'),
    docMeta: document.getElementById('latex-doc-meta'),
    editor: document.getElementById('latex-editor'),
    linenos: document.getElementById('latex-linenos'),
    editorStats: document.getElementById('latex-editor-stats'),
    preview: document.getElementById('latex-preview'),
    status: document.getElementById('latex-save-status'),
    workspace: document.getElementById('latex-workspace'),
    btnRename: document.getElementById('latex-btn-rename'),
    btnDelete: document.getElementById('latex-btn-delete'),
    btnRefresh: document.getElementById('latex-btn-refresh'),
    btnSave: document.getElementById('latex-btn-save'),
    btnExportTex: document.getElementById('latex-btn-export-tex'),
    btnExportPdf: document.getElementById('latex-btn-export-pdf'),
    tabAdd: document.getElementById('latex-doc-tab-add'),
    renameDialog: document.getElementById('latex-rename-dialog'),
    renameInput: document.getElementById('latex-rename-input'),
    renameCancel: document.getElementById('latex-rename-cancel'),
    renameForm: document.getElementById('latex-rename-form'),
    layoutButtons: panel.querySelectorAll('.latex-layout-toggle [data-layout]'),
  };

  let state = loadState();
  let saveTimer = null;
  let previewTimer = null;
  let latexLibPromise = null;
  let html2pdfPromise = null;
  let previewToken = 0;
  let renameTargetId = null;
  let layout = loadLayout();

  function newId() {
    return `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  }

  function defaultDoc(name = 'Documento 1') {
    return {
      id: newId(),
      name,
      content: DEFAULT_TEMPLATE,
      updatedAt: Date.now(),
    };
  }

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw && Array.isArray(raw.docs) && raw.docs.length) {
        const docs = raw.docs.map((d) => ({
          id: String(d.id || newId()),
          name: String(d.name || 'Sem nome'),
          content: typeof d.content === 'string' ? d.content : DEFAULT_TEMPLATE,
          updatedAt: Number(d.updatedAt) || Date.now(),
        }));
        let activeId = raw.activeId;
        if (!docs.some((d) => d.id === activeId)) activeId = docs[0].id;
        return { activeId, docs };
      }
    } catch {
      /* ignore */
    }
    const doc = defaultDoc();
    return { activeId: doc.id, docs: [doc] };
  }

  function loadLayout() {
    const v = localStorage.getItem(LAYOUT_KEY);
    return v === 'source' || v === 'preview' || v === 'split' ? v : 'split';
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function activeDoc() {
    return state.docs.find((d) => d.id === state.activeId) || state.docs[0];
  }

  function formatRelativeTime(ts) {
    const diff = Date.now() - ts;
    if (diff < 60_000) return 'agora mesmo';
    if (diff < 3_600_000) {
      const m = Math.round(diff / 60_000);
      return `há ${m} min`;
    }
    const h = Math.round(diff / 3_600_000);
    return `há ${h} h`;
  }

  function setStatus(kind, text) {
    els.status.textContent = text;
    els.status.classList.remove('is-saving', 'is-ok', 'is-error', 'is-preview');
    if (kind) els.status.classList.add(kind);
  }

  function updateChrome() {
    const doc = activeDoc();
    if (!doc) return;
    els.docTitle.textContent = doc.name;
    els.docMeta.textContent = `${state.docs.length} página${state.docs.length === 1 ? '' : 's'} · editado ${formatRelativeTime(doc.updatedAt)}`;
    updateEditorStats();
    updateLineNumbers();
  }

  function updateEditorStats() {
    const text = els.editor.value;
    const lines = text.length ? text.split('\n').length : 0;
    const chars = text.length;
    els.editorStats.textContent = `${lines} linha${lines === 1 ? '' : 's'} · ${chars} caractere${chars === 1 ? '' : 's'}`;
  }

  function updateLineNumbers() {
    const lines = Math.max(1, els.editor.value.split('\n').length);
    let buf = '';
    for (let i = 1; i <= lines; i += 1) buf += (i === 1 ? '' : '\n') + i;
    els.linenos.textContent = buf;
  }

  function syncLineScroll() {
    els.linenos.scrollTop = els.editor.scrollTop;
  }

  function setLayout(mode) {
    if (mode !== 'split' && mode !== 'source' && mode !== 'preview') mode = 'split';
    layout = mode;
    localStorage.setItem(LAYOUT_KEY, mode);
    els.workspace.dataset.layout = mode;
    els.layoutButtons.forEach((btn) => {
      const active = btn.dataset.layout === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (mode !== 'source') schedulePreview();
  }

  function renderDocTabs() {
    els.docTabs.replaceChildren();
    state.docs.forEach((doc) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'latex-doc-tab' + (doc.id === state.activeId ? ' active' : '');
      btn.role = 'tab';
      btn.setAttribute('aria-selected', doc.id === state.activeId ? 'true' : 'false');
      btn.title = `${doc.name} — duplo-clique para renomear`;
      btn.textContent = doc.name;
      btn.addEventListener('click', () => switchDoc(doc.id));
      btn.addEventListener('dblclick', (e) => {
        e.preventDefault();
        openRenameDialog(doc.id);
      });
      els.docTabs.appendChild(btn);
    });
    els.btnDelete.disabled = state.docs.length <= 1;
    updateChrome();
  }

  function syncEditorFromActive() {
    const doc = activeDoc();
    if (!doc) return;
    els.editor.value = doc.content;
    updateChrome();
    schedulePreview();
  }

  function switchDoc(id) {
    if (id === state.activeId) return;
    flushEditorToActive();
    state.activeId = id;
    persist();
    renderDocTabs();
    syncEditorFromActive();
    setStatus('is-ok', 'Salvo');
  }

  function flushEditorToActive() {
    const doc = activeDoc();
    if (!doc) return;
    const next = els.editor.value;
    if (doc.content === next) return;
    doc.content = next;
    doc.updatedAt = Date.now();
  }

  function scheduleSave() {
    setStatus('is-saving', 'Salvando…');
    updateEditorStats();
    updateLineNumbers();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushEditorToActive();
      persist();
      updateChrome();
      setStatus('is-ok', 'Salvo');
    }, DEBOUNCE_MS);
  }

  function schedulePreview() {
    if (layout === 'source') return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      renderPreview().catch(() => {});
    }, PREVIEW_DEBOUNCE_MS);
  }

  function createDoc() {
    flushEditorToActive();
    const n = state.docs.length + 1;
    const doc = defaultDoc(`Documento ${n}`);
    state.docs.push(doc);
    state.activeId = doc.id;
    persist();
    renderDocTabs();
    syncEditorFromActive();
    setStatus('is-ok', 'Nova página');
  }

  function openRenameDialog(id) {
    const doc = state.docs.find((d) => d.id === id);
    if (!doc || !els.renameDialog) return;
    renameTargetId = id;
    els.renameInput.value = doc.name;
    els.renameDialog.showModal();
    queueMicrotask(() => {
      els.renameInput.focus();
      els.renameInput.select();
    });
  }

  function commitRename() {
    if (!renameTargetId) return;
    const doc = state.docs.find((d) => d.id === renameTargetId);
    if (!doc) return;
    const trimmed = els.renameInput.value.trim();
    if (!trimmed) return;
    doc.name = trimmed;
    doc.updatedAt = Date.now();
    persist();
    renderDocTabs();
    setStatus('is-ok', 'Renomeado');
    renameTargetId = null;
  }

  function deleteDoc() {
    if (state.docs.length <= 1) return;
    const doc = activeDoc();
    if (!doc) return;
    const ok = window.confirm(`Excluir "${doc.name}"? Não dá para desfazer.`);
    if (!ok) return;
    state.docs = state.docs.filter((d) => d.id !== doc.id);
    state.activeId = state.docs[0].id;
    persist();
    renderDocTabs();
    syncEditorFromActive();
    setStatus('is-ok', 'Página excluída');
  }

  function slugFileName(name) {
    const base = (name || 'documento').trim().replace(/\s+/g, '-');
    const safe = base.replace(/[^a-zA-Z0-9._-]/g, '').replace(/-+/g, '-');
    return safe || 'documento';
  }

  function downloadBlob(filename, mime, contents) {
    const blob = new Blob([contents], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    flushEditorToActive();
    persist();
    updateChrome();
    setStatus('is-ok', 'Salvo');
  }

  function exportTex() {
    flushEditorToActive();
    persist();
    const doc = activeDoc();
    downloadBlob(`${slugFileName(doc.name)}.tex`, 'application/x-tex;charset=utf-8', doc.content);
    setStatus('is-ok', 'Exportado .tex');
  }

  function ensureLatexLib() {
    if (window.latexjs) return Promise.resolve(window.latexjs);
    if (!latexLibPromise) {
      latexLibPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `${LATEX_JS_BASE}latex.js`;
        script.async = true;
        script.onload = () => {
          if (window.latexjs) resolve(window.latexjs);
          else reject(new Error('latex.js não carregou'));
        };
        script.onerror = () => reject(new Error('Falha ao carregar latex.js (rede?)'));
        document.head.appendChild(script);
      });
    }
    return latexLibPromise;
  }

  function ensureHtml2Pdf() {
    if (window.html2pdf) return Promise.resolve(window.html2pdf);
    if (!html2pdfPromise) {
      html2pdfPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js';
        script.async = true;
        script.onload = () => {
          if (window.html2pdf) resolve(window.html2pdf);
          else reject(new Error('html2pdf não carregou'));
        };
        script.onerror = () => reject(new Error('Falha ao carregar html2pdf'));
        document.head.appendChild(script);
      });
    }
    return html2pdfPromise;
  }

  function formatSyntaxError(err) {
    if (err && err.name === 'SyntaxError' && err.location && err.location.start) {
      const { line, column } = err.location.start;
      return `Erro na linha ${line}, coluna ${column}\n\n${err.message}`;
    }
    return String(err && err.message ? err.message : err);
  }

  function setPreviewContent(node) {
    els.preview.replaceChildren();
    const paper = document.createElement('div');
    paper.className = 'latex-preview-paper';
    if (node) paper.appendChild(node);
    els.preview.appendChild(paper);
  }

  function showPreviewLoading() {
    els.preview.replaceChildren();
    const paper = document.createElement('div');
    paper.className = 'latex-preview-paper';
    const p = document.createElement('p');
    p.className = 'latex-preview-loading';
    p.textContent = 'Compilando prévia…';
    paper.appendChild(p);
    els.preview.appendChild(paper);
  }

  async function renderPreview() {
    const token = ++previewToken;
    const source = els.editor.value;

    if (!source.trim()) {
      els.preview.replaceChildren();
      const paper = document.createElement('div');
      paper.className = 'latex-preview-paper';
      const p = document.createElement('p');
      p.className = 'latex-preview-empty';
      p.textContent = 'Comece a escrever LaTeX — a prévia aparece aqui em tempo quase real.';
      paper.appendChild(p);
      els.preview.appendChild(paper);
      return;
    }

    setStatus('is-preview', 'Compilando…');
    showPreviewLoading();

    try {
      const latexjs = await ensureLatexLib();
      if (token !== previewToken) return;

      const generator = new latexjs.HtmlGenerator({ hyphenate: false });
      const parsed = latexjs.parse(source, { generator });
      if (token !== previewToken) return;

      const root = document.createElement('div');
      root.className = 'latex-preview-root';
      root.appendChild(parsed.stylesAndScripts(LATEX_JS_BASE));
      root.appendChild(parsed.domFragment());
      parsed.applyLengthsAndGeometryToDom(root);

      setPreviewContent(root);
      setStatus('is-ok', 'Prévia ok');
    } catch (err) {
      if (token !== previewToken) return;
      const pre = document.createElement('pre');
      pre.className = 'latex-preview-error';
      pre.textContent = formatSyntaxError(err);
      setPreviewContent(pre);
      setStatus('is-error', 'Erro na prévia');
    }
  }

  async function exportPdf() {
    flushEditorToActive();
    persist();
    const doc = activeDoc();
    setStatus('is-saving', 'Gerando PDF…');
    try {
      if (layout === 'source') setLayout('split');
      await renderPreview();
      const root = els.preview.querySelector('.latex-preview-root');
      if (!root) {
        setStatus('is-error', 'Corrija erros antes do PDF');
        return;
      }
      const html2pdf = await ensureHtml2Pdf();
      await html2pdf()
        .set({
          margin: [12, 12, 12, 12],
          filename: `${slugFileName(doc.name)}.pdf`,
          image: { type: 'jpeg', quality: 0.95 },
          html2canvas: { scale: 2, useCORS: true, logging: false },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'] },
        })
        .from(root)
        .save();
      setStatus('is-ok', 'PDF exportado');
    } catch (err) {
      setStatus('is-error', 'Falha no PDF');
      console.error(err);
    }
  }

  els.editor.addEventListener('input', () => {
    scheduleSave();
    schedulePreview();
  });

  els.editor.addEventListener('scroll', syncLineScroll);

  els.tabAdd.addEventListener('click', createDoc);
  els.btnRename.addEventListener('click', () => openRenameDialog(state.activeId));
  els.btnDelete.addEventListener('click', deleteDoc);
  els.btnRefresh.addEventListener('click', () => {
    renderPreview().catch(() => {});
  });
  els.btnSave?.addEventListener('click', saveNow);
  els.btnExportTex.addEventListener('click', exportTex);
  els.btnExportPdf.addEventListener('click', exportPdf);

  els.layoutButtons.forEach((btn) => {
    btn.addEventListener('click', () => setLayout(btn.dataset.layout));
  });

  els.renameCancel.addEventListener('click', () => {
    renameTargetId = null;
    els.renameDialog.close();
  });

  els.renameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    commitRename();
    els.renameDialog.close();
  });

  els.renameDialog.addEventListener('cancel', () => {
    renameTargetId = null;
  });

  setLayout(layout);
  renderDocTabs();
  syncEditorFromActive();
  setStatus('is-ok', 'Salvo');

  window.latexApp = {
    refreshPreviewIfVisible() {
      if (panel.hidden) return;
      if (layout === 'source') return;
      renderPreview().catch(() => {});
    },
  };
})();