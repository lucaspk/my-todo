'use strict';

function createToggleExtensions(Node, mergeAttributes) {
  const ToggleTitle = Node.create({
    name: 'toggleTitle',
    content: 'inline*',
    defining: true,
    parseHTML() {
      return [{ tag: 'summary' }];
    },
    renderHTML() {
      return ['summary', { class: 'notes-toggle-summary' }, 0];
    },
  });

  const ToggleContent = Node.create({
    name: 'toggleContent',
    content: 'block+',
    parseHTML() {
      return [
        { tag: 'div[data-toggle-body]' },
        { tag: 'div.notes-toggle-body' },
      ];
    },
    renderHTML() {
      return ['div', { 'data-toggle-body': '', class: 'notes-toggle-body' }, 0];
    },
  });

  const Toggle = Node.create({
    name: 'toggle',
    group: 'block',
    content: 'toggleTitle toggleContent',
    defining: true,
    isolating: true,
    addAttributes() {
      return {
        open: {
          default: true,
          parseHTML: (el) => el.hasAttribute('open'),
          renderHTML: (attrs) => (attrs.open ? { open: 'open' } : {}),
        },
      };
    },
    parseHTML() {
      return [
        { tag: 'details[data-toggle]' },
        { tag: 'details.notes-toggle' },
      ];
    },
    renderHTML({ HTMLAttributes }) {
      return [
        'details',
        mergeAttributes(HTMLAttributes, {
          class: 'notes-toggle notes-toggle-node',
          'data-toggle': '',
        }),
        0,
      ];
    },
  });

  return [Toggle, ToggleTitle, ToggleContent];
}

function insertToggleTemplate() {
  return {
    type: 'toggle',
    attrs: { open: true },
    content: [
      {
        type: 'toggleTitle',
        content: [{ type: 'text', text: 'Título dobrável' }],
      },
      {
        type: 'toggleContent',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Conteúdo aqui…' }] }],
      },
    ],
  };
}

(() => {
  const panel = document.getElementById('panel-notes');
  if (!panel) return;

  const STORAGE_KEY = 'my-todo-notes';
  const DEBOUNCE_MS = 450;

  const DEFAULT_MD = `# Nova nota

Escreva em **Markdown** com prévia inline, estilo Notion.

- Item com marcador
- Outro item

\`\`\`
print("olá")
\`\`\`

<details class="notes-toggle notes-toggle-node" data-toggle open>
<summary class="notes-toggle-summary">Seção dobrável</summary>
<div class="notes-toggle-body" data-toggle-body>
<p>Clique na seta para expandir ou recolher.</p>
</div>
</details>
`;

  const DEFAULT_TXT = `Comece a escrever texto puro aqui…
`;

  const els = {
    docTabs: document.getElementById('notes-doc-tabs'),
    docTitle: document.getElementById('notes-doc-title'),
    docMeta: document.getElementById('notes-doc-meta'),
    status: document.getElementById('notes-save-status'),
    mdHost: document.getElementById('notes-md-host'),
    mdMount: document.getElementById('notes-md-editor'),
    txtEditor: document.getElementById('notes-txt-editor'),
    btnSave: document.getElementById('notes-btn-save'),
    btnExport: document.getElementById('notes-btn-export'),
    btnExportPdf: document.getElementById('notes-btn-export-pdf'),
    btnRename: document.getElementById('notes-btn-rename'),
    btnDelete: document.getElementById('notes-btn-delete'),
    tabAdd: document.getElementById('notes-doc-tab-add'),
    modeMd: document.getElementById('notes-mode-md'),
    modeTxt: document.getElementById('notes-mode-txt'),
    renameDialog: document.getElementById('notes-rename-dialog'),
    renameInput: document.getElementById('notes-rename-input'),
    renameCancel: document.getElementById('notes-rename-cancel'),
    renameForm: document.getElementById('notes-rename-form'),
    mdFormat: document.getElementById('notes-md-format'),
    fmtH2: document.getElementById('notes-fmt-h2'),
    fmtBullet: document.getElementById('notes-fmt-bullet'),
    fmtToggle: document.getElementById('notes-fmt-toggle'),
    fmtCode: document.getElementById('notes-fmt-code'),
  };

  let state = loadState();
  let saveTimer = null;
  let renameTargetId = null;
  let tiptapLib = null;
  let mdEditor = null;
  let mountingMd = false;
  let html2pdfPromise = null;

  function newId() {
    return `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  }

  function defaultDoc(name = 'Nota 1', mode = 'markdown') {
    return {
      id: newId(),
      name,
      mode,
      content: mode === 'text' ? DEFAULT_TXT : DEFAULT_MD,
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
          mode: d.mode === 'text' ? 'text' : 'markdown',
          content: typeof d.content === 'string' ? d.content : DEFAULT_MD,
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

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function activeDoc() {
    return state.docs.find((d) => d.id === state.activeId) || state.docs[0];
  }

  function formatRelativeTime(ts) {
    const diff = Date.now() - ts;
    if (diff < 60_000) return 'agora mesmo';
    if (diff < 3_600_000) return `há ${Math.round(diff / 60_000)} min`;
    return `há ${Math.round(diff / 3_600_000)} h`;
  }

  function setStatus(kind, text) {
    els.status.textContent = text;
    els.status.classList.remove('is-saving', 'is-ok', 'is-error');
    if (kind) els.status.classList.add(kind);
  }

  function updateChrome() {
    const doc = activeDoc();
    if (!doc) return;
    els.docTitle.textContent = doc.name;
    const modeLabel = doc.mode === 'text' ? 'Texto' : 'Markdown';
    els.docMeta.textContent = `${state.docs.length} nota${state.docs.length === 1 ? '' : 's'} · ${modeLabel} · ${formatRelativeTime(doc.updatedAt)}`;
    els.modeMd.classList.toggle('active', doc.mode === 'markdown');
    els.modeMd.setAttribute('aria-pressed', doc.mode === 'markdown' ? 'true' : 'false');
    els.modeTxt.classList.toggle('active', doc.mode === 'text');
    els.modeTxt.setAttribute('aria-pressed', doc.mode === 'text' ? 'true' : 'false');
    const ext = doc.mode === 'text' ? '.txt' : '.md';
    els.btnExport.title = `Salvar arquivo ${ext}`;
    const extEl = document.getElementById('notes-export-ext');
    if (extEl) extEl.textContent = ext;
  }

  function slugFileName(name) {
    const base = (name || 'nota').trim().replace(/\s+/g, '-');
    const safe = base.replace(/[^a-zA-Z0-9._-]/g, '').replace(/-+/g, '-');
    return safe || 'nota';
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

  function getDocContentFromUi(doc) {
    if (doc.mode === 'text') return els.txtEditor.value;
    if (mdEditor && mdEditor.storage?.markdown) {
      return mdEditor.storage.markdown.getMarkdown();
    }
    return doc.content;
  }

  function flushEditorToActive() {
    const doc = activeDoc();
    if (!doc) return;
    const next = getDocContentFromUi(doc);
    if (doc.content === next) return;
    doc.content = next;
    doc.updatedAt = Date.now();
  }

  function scheduleSave() {
    setStatus('is-saving', 'Salvando…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushEditorToActive();
      persist();
      updateChrome();
      setStatus('is-ok', 'Salvo');
    }, DEBOUNCE_MS);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    flushEditorToActive();
    persist();
    updateChrome();
    setStatus('is-ok', 'Salvo');
  }

  function destroyMdEditor() {
    try {
      if (mdEditor) {
        mdEditor.destroy();
        mdEditor = null;
      }
    } catch (err) {
      console.error(err);
      mdEditor = null;
    }
    if (els.mdMount) els.mdMount.replaceChildren();
  }

  async function ensureTiptap() {
    if (tiptapLib) return tiptapLib;
    tiptapLib = import('https://esm.sh/@tiptap/core@2.10.3').then(async (core) => {
      const [starter, markdownMod, placeholderMod] = await Promise.all([
        import('https://esm.sh/@tiptap/starter-kit@2.10.3'),
        import('https://esm.sh/tiptap-markdown@0.8.10'),
        import('https://esm.sh/@tiptap/extension-placeholder@2.10.3'),
      ]);
      const toggleExtensions = createToggleExtensions(core.Node, core.mergeAttributes);
      return {
        Editor: core.Editor,
        StarterKit: starter.default,
        Markdown: markdownMod.Markdown,
        Placeholder: placeholderMod.default,
        toggleExtensions,
      };
    });
    return tiptapLib;
  }

  function findToggleNodePos(view, detailsEl) {
    let pos = view.posAtDOM(detailsEl, 0);
    if (pos < 0) return null;
    let node = view.state.doc.nodeAt(pos);
    if (node?.type.name === 'toggle') return { pos, node };
    if (pos > 0) {
      node = view.state.doc.nodeAt(pos - 1);
      if (node?.type.name === 'toggle') return { pos: pos - 1, node };
    }
    return null;
  }

  function applyToggleOpenState(detailsEl, open) {
    detailsEl.open = open;
    if (open) detailsEl.setAttribute('open', '');
    else detailsEl.removeAttribute('open');
  }

  function toggleDetailsAtDom(editor, detailsEl) {
    const view = editor.view;
    const found = findToggleNodePos(view, detailsEl);
    if (!found) return;
    const open = !found.node.attrs.open;
    view.dispatch(view.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, open }));
    applyToggleOpenState(detailsEl, open);
    scheduleSave();
  }

  function showMdBootError(message) {
    destroyMdEditor();
    els.mdMount.replaceChildren();
    const p = document.createElement('p');
    p.className = 'notes-boot-error';
    p.textContent = message;
    els.mdMount.appendChild(p);
  }

  async function mountMdEditor(content) {
    if (mountingMd) return;
    mountingMd = true;
    try {
      destroyMdEditor();
      const { Editor, StarterKit, Markdown, Placeholder, toggleExtensions } = await ensureTiptap();
      mdEditor = new Editor({
        element: els.mdMount,
        extensions: [
          StarterKit.configure({
            bulletList: { keepMarks: true },
            orderedList: { keepMarks: true },
            codeBlock: {
              HTMLAttributes: { class: 'notes-code-block' },
            },
          }),
          Markdown.configure({
            html: true,
            transformPastedText: true,
            transformCopiedText: true,
          }),
          ...toggleExtensions,
          Placeholder.configure({
            placeholder: 'Título, listas e negrito aparecem formatados enquanto você digita…',
          }),
        ],
        content: content || '',
        editorProps: {
          attributes: {
            class: 'notes-prosemirror',
          },
        },
        onUpdate: () => scheduleSave(),
      });
    } catch (err) {
      console.error(err);
      showMdBootError(
        'Não foi possível iniciar o editor Markdown (rede ou biblioteca). Use o modo Texto ou abra via localhost.'
      );
      setStatus('is-error', 'Editor indisponível');
    } finally {
      mountingMd = false;
    }
  }

  function shouldMountMarkdown() {
    const doc = activeDoc();
    return doc?.mode === 'markdown' && !panel.hidden;
  }

  function showEditorForMode(mode) {
    const isText = mode === 'text';
    els.txtEditor.hidden = !isText;
    els.mdHost.hidden = isText;
    if (els.mdFormat) els.mdFormat.hidden = isText;
  }

  function runMdCommand(fn) {
    if (!mdEditor || activeDoc()?.mode !== 'markdown') return;
    fn(mdEditor);
    scheduleSave();
  }

  async function syncEditorFromActive() {
    const doc = activeDoc();
    if (!doc) return;
    showEditorForMode(doc.mode);
    if (doc.mode === 'text') {
      destroyMdEditor();
      els.txtEditor.value = doc.content;
    } else if (shouldMountMarkdown()) {
      await mountMdEditor(doc.content);
    } else {
      destroyMdEditor();
    }
    updateChrome();
  }

  function renderDocTabs() {
    els.docTabs.replaceChildren();
    state.docs.forEach((doc) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'latex-doc-tab' + (doc.id === state.activeId ? ' active' : '');
      btn.role = 'tab';
      btn.setAttribute('aria-selected', doc.id === state.activeId ? 'true' : 'false');
      btn.title = doc.name;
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

  async function switchDoc(id) {
    if (id === state.activeId) return;
    flushEditorToActive();
    state.activeId = id;
    persist();
    renderDocTabs();
    await syncEditorFromActive();
    setStatus('is-ok', 'Salvo');
  }

  async function setMode(mode) {
    const doc = activeDoc();
    if (!doc || doc.mode === mode) return;
    flushEditorToActive();
    const body = getDocContentFromUi(doc);
    doc.mode = mode;
    if (mode === 'text' && mdEditor) {
      doc.content = mdEditor.storage.markdown.getMarkdown();
    } else if (mode === 'markdown') {
      doc.content = body;
    }
    doc.updatedAt = Date.now();
    persist();
    await syncEditorFromActive();
    setStatus('is-ok', mode === 'text' ? 'Modo texto' : 'Modo Markdown');
  }

  function createDoc() {
    flushEditorToActive();
    const n = state.docs.length + 1;
    const doc = defaultDoc(`Nota ${n}`, 'markdown');
    state.docs.push(doc);
    state.activeId = doc.id;
    persist();
    renderDocTabs();
    syncEditorFromActive();
    setStatus('is-ok', 'Nova nota');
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
    if (!window.confirm(`Excluir "${doc.name}"?`)) return;
    state.docs = state.docs.filter((d) => d.id !== doc.id);
    state.activeId = state.docs[0].id;
    persist();
    renderDocTabs();
    syncEditorFromActive();
    setStatus('is-ok', 'Nota excluída');
  }

  function exportFile() {
    flushEditorToActive();
    persist();
    const doc = activeDoc();
    const content = doc.content;
    if (doc.mode === 'text') {
      downloadBlob(`${slugFileName(doc.name)}.txt`, 'text/plain;charset=utf-8', content);
    } else {
      downloadBlob(`${slugFileName(doc.name)}.md`, 'text/markdown;charset=utf-8', content);
    }
    setStatus('is-ok', 'Arquivo baixado');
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

  function buildNotesPdfSheet(doc) {
    const sheet = document.createElement('div');
    sheet.className = 'notes-pdf-sheet';

    if (doc.mode === 'text' || !mdEditor) {
      const pre = document.createElement('pre');
      pre.className = 'notes-pdf-plain';
      pre.textContent = doc.content;
      sheet.appendChild(pre);
      return sheet;
    }

    flushEditorToActive();
    const body = document.createElement('div');
    body.innerHTML = mdEditor.getHTML();
    body.querySelectorAll('details.notes-toggle-node').forEach((details) => {
      details.setAttribute('open', '');
      details.open = true;
      const inner = details.querySelector('.notes-toggle-body');
      if (inner) inner.style.display = 'block';
    });
    sheet.appendChild(body);
    return sheet;
  }

  async function exportPdf() {
    flushEditorToActive();
    persist();
    const doc = activeDoc();
    setStatus('is-saving', 'Gerando PDF…');

    const sheet = buildNotesPdfSheet(doc);
    sheet.setAttribute('aria-hidden', 'true');
    sheet.style.position = 'fixed';
    sheet.style.left = '-12000px';
    sheet.style.top = '0';
    document.body.appendChild(sheet);

    try {
      const html2pdf = await ensureHtml2Pdf();
      await html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: `${slugFileName(doc.name)}.pdf`,
          image: { type: 'jpeg', quality: 0.95 },
          html2canvas: { scale: 2, useCORS: true, logging: false },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'] },
        })
        .from(sheet)
        .save();
      setStatus('is-ok', 'PDF exportado');
    } catch (err) {
      setStatus('is-error', 'Falha no PDF');
      console.error(err);
    } finally {
      sheet.remove();
    }
  }

  els.txtEditor.addEventListener('input', scheduleSave);

  els.mdMount.addEventListener('mousedown', (e) => {
    if (!mdEditor) return;
    const summary = e.target.closest('summary.notes-toggle-summary');
    if (!summary) return;
    const details = summary.closest('details.notes-toggle-node');
    if (!details) return;
    const rect = summary.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x > 34) return;
    e.preventDefault();
    e.stopPropagation();
    toggleDetailsAtDom(mdEditor, details);
  }, true);
  els.tabAdd.addEventListener('click', createDoc);
  els.btnSave.addEventListener('click', saveNow);
  els.btnExport.addEventListener('click', exportFile);
  els.btnExportPdf?.addEventListener('click', exportPdf);
  els.btnRename.addEventListener('click', () => openRenameDialog(state.activeId));
  els.btnDelete.addEventListener('click', deleteDoc);
  els.modeMd.addEventListener('click', () => setMode('markdown'));
  els.modeTxt.addEventListener('click', () => setMode('text'));

  els.fmtH2?.addEventListener('click', () => {
    runMdCommand((ed) => {
      ed.chain().focus().toggleHeading({ level: 2 }).run();
    });
  });

  els.fmtBullet?.addEventListener('click', () => {
    runMdCommand((ed) => {
      ed.chain().focus().toggleBulletList().run();
    });
  });

  els.fmtToggle?.addEventListener('click', () => {
    runMdCommand((ed) => {
      ed.chain().focus().insertContent(insertToggleTemplate()).run();
    });
  });

  els.fmtCode?.addEventListener('click', () => {
    runMdCommand((ed) => {
      ed.chain().focus().toggleCodeBlock().run();
    });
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

  renderDocTabs();
  const doc0 = activeDoc();
  showEditorForMode(doc0?.mode || 'markdown');
  if (doc0?.mode === 'text') els.txtEditor.value = doc0.content;
  setStatus('is-ok', 'Salvo');
  updateChrome();
  queueMicrotask(() => {
    if (shouldMountMarkdown()) syncEditorFromActive();
  });

  window.notesApp = {
    async onPanelVisible() {
      if (panel.hidden) return;
      if (shouldMountMarkdown() && !mdEditor && !mountingMd) {
        await syncEditorFromActive();
      }
    },
    onPanelHidden() {
      try {
        destroyMdEditor();
      } catch (err) {
        console.error(err);
      }
    },
  };
})();