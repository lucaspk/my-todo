'use strict';

/** Navegação principal (Todo / Paint / Timer / Calc / Wake / LaTeX / Notas) no index — sincronizada com `location.hash`. */
(() => {
  const tabs = document.querySelectorAll('.app-tab');
  if (!tabs.length) return;

  const VALID_PANELS = new Set(['todo', 'paint', 'timer', 'calculator', 'wake', 'latex', 'notes']);
  const DEFAULT_PANEL = 'todo';

  const panels = {
    todo: document.getElementById('panel-todo'),
    paint: document.getElementById('panel-paint'),
    timer: document.getElementById('panel-timer'),
    calculator: document.getElementById('panel-calculator'),
    wake: document.getElementById('panel-wake'),
    latex: document.getElementById('panel-latex'),
    notes: document.getElementById('panel-notes'),
  };

  let applyingHash = false;
  let activeAppPanel = DEFAULT_PANEL;

  function parseHash() {
    const raw = (location.hash || '').replace(/^#/, '').trim().toLowerCase();
    if (!raw) return { panel: DEFAULT_PANEL, todoSub: 'today' };

    if (raw === 'paint') return { panel: 'paint', todoSub: 'today' };
    if (raw === 'timer') return { panel: 'timer', todoSub: 'today' };
    if (raw === 'calc' || raw === 'calculator') return { panel: 'calculator', todoSub: 'today' };
    if (raw === 'wake') return { panel: 'wake', todoSub: 'today' };
    if (raw === 'latex') return { panel: 'latex', todoSub: 'today' };
    if (raw === 'notes' || raw === 'notas') return { panel: 'notes', todoSub: 'today' };

    if (raw === 'todo' || raw === 'todo-hoje' || raw === 'todo/today') {
      return { panel: 'todo', todoSub: 'today' };
    }
    if (raw === 'todo-all' || raw === 'todo-todas' || raw === 'todo/all' || raw === 'todo/todas') {
      return { panel: 'todo', todoSub: 'all' };
    }

    if (VALID_PANELS.has(raw)) return { panel: raw, todoSub: 'today' };
    return { panel: DEFAULT_PANEL, todoSub: 'today' };
  }

  function formatHash(panel, todoSub = 'today') {
    if (panel === 'paint') return '#paint';
    if (panel === 'timer') return '#timer';
    if (panel === 'calculator') return '#calc';
    if (panel === 'wake') return '#wake';
    if (panel === 'latex') return '#latex';
    if (panel === 'notes') return '#notes';
    if (panel === 'todo' && todoSub === 'all') return '#todo-all';
    return '#todo';
  }

  function writeHash(panel, todoSub = 'today') {
    const next = formatHash(panel, todoSub);
    if (location.hash === next) return;
    const path = location.pathname + location.search + next;
    history.pushState({ appPanel: panel, todoSub }, '', path);
  }

  function switchAppPanel(name, options = {}) {
    const updateHash = options.updateHash !== false;
    let todoSub = options.todoSub ?? 'today';
    if (!VALID_PANELS.has(name)) name = DEFAULT_PANEL;

    tabs.forEach(tab => {
      const active = tab.dataset.panel === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    Object.entries(panels).forEach(([key, el]) => {
      if (el) el.hidden = key !== name;
    });

    if (name === 'latex' && typeof window.latexApp?.refreshPreviewIfVisible === 'function') {
      window.latexApp.refreshPreviewIfVisible();
    }

    if (name === 'todo' && typeof window.switchTab === 'function') {
      window.switchTab(todoSub, { fromHash: true });
    }

    const prev = activeAppPanel;
    activeAppPanel = name;

    try {
      if (name === 'notes' && typeof window.notesApp?.onPanelVisible === 'function') {
        void window.notesApp.onPanelVisible();
      } else if (prev === 'notes' && name !== 'notes' && typeof window.notesApp?.onPanelHidden === 'function') {
        window.notesApp.onPanelHidden();
      }
    } catch (err) {
      console.error(err);
    }

    if (updateHash && !applyingHash) {
      writeHash(name, name === 'todo' ? todoSub : 'today');
    }
  }

  function applyHash() {
    applyingHash = true;
    const { panel, todoSub } = parseHash();
    switchAppPanel(panel, { updateHash: false, todoSub });
    applyingHash = false;
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const name = tab.dataset.panel;
      const todoSub = name === 'todo' && typeof window.getTodoSubTab === 'function'
        ? window.getTodoSubTab()
        : 'today';
      switchAppPanel(name, { todoSub });
    });
  });

  window.addEventListener('hashchange', applyHash);
  window.addEventListener('popstate', applyHash);

  window.appNav = {
    setFromTodoTab(sub) {
      switchAppPanel('todo', { todoSub: sub });
    },
  };

  queueMicrotask(applyHash);
})();