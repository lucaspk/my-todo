'use strict';

(() => {
  const STORAGE_KEY = 'my-todo-db';
  const panel = document.getElementById('panel-todo');
  if (!panel) return;

  const input = document.getElementById('todo-input');
  const listContainer = document.getElementById('todo-list');
  const statsValue = document.getElementById('stats-value');
  const statsSub = document.getElementById('stats-sub');
  const toolbarMeta = document.getElementById('toolbar-meta');
  const listTitle = document.getElementById('list-title');
  const footerSummary = document.getElementById('footer-summary');
  const todoProgress = document.getElementById('todo-progress');
  const todoFooter = document.getElementById('todo-footer');
  const progressBar = panel.querySelector('.progress-bar');
  const progressTrack = document.getElementById('todo-progressbar');

  let db = loadDb();
  let currentTab = 'today';
  let dragIndex = null;

  function newId() {
    return Date.now() + Math.floor(Math.random() * 1000);
  }

  function persistDb(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ today: data.today, all: data.all }));
  }

  function loadDb() {
    const legacy = JSON.parse(localStorage.getItem('my-todos') || 'null');
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');

    if (raw && typeof raw === 'object') {
      const today = Array.isArray(raw.today) ? raw.today : [];
      let all = Array.isArray(raw.all)
        ? raw.all
        : Array.isArray(raw.repo)
          ? raw.repo
          : [];
      const completed = Array.isArray(raw.completed) ? raw.completed : [];
      if (completed.length) all = completed.concat(all);

      const data = { today, all };
      const needsMigration =
        completed.length > 0 ||
        Object.prototype.hasOwnProperty.call(raw, 'completed') ||
        Object.prototype.hasOwnProperty.call(raw, 'repo') ||
        !Array.isArray(raw.all);
      if (needsMigration) persistDb(data);
      return data;
    }

    if (Array.isArray(legacy)) {
      const data = { today: legacy, all: [] };
      persistDb(data);
      return data;
    }

    return { today: [], all: [] };
  }

  function save() {
    persistDb(db);
    render();
  }

  function getActiveListKey() {
    return currentTab === 'all' ? 'all' : 'today';
  }

  function getActiveList() {
    return db[getActiveListKey()];
  }

  function addTodo() {
    const text = input.value.trim();
    if (!text) return;

    db.today.unshift({ id: newId(), text, done: false });
    input.value = '';
    save();
    input.focus();
  }

  function handleEnter(e) {
    if (e.key === 'Enter') addTodo();
  }

  function deleteTodo(id) {
    const key = getActiveListKey();
    db[key] = db[key].filter(t => t.id !== id);
    save();
  }

  function toggleTodo(id) {
    const key = getActiveListKey();
    db[key] = db[key].map(t => (t.id === id ? { ...t, done: !t.done } : t));
    save();
  }

  function clearCompleted() {
    const key = getActiveListKey();
    if (!db[key].some(t => t.done)) return;
    db[key] = db[key].filter(t => !t.done);
    save();
  }

  function switchTab(tab, opts = {}) {
    if (tab !== 'today' && tab !== 'all') tab = 'today';
    currentTab = tab;
    panel.querySelectorAll('.tab').forEach(el => {
      el.classList.remove('active');
      el.setAttribute('aria-selected', 'false');
    });

    const activeTab = document.getElementById(`tab-${tab}`);
    if (activeTab) {
      activeTab.classList.add('active');
      activeTab.setAttribute('aria-selected', 'true');
    }
    render();

    if (!opts.fromHash && window.appNav) {
      window.appNav.setFromTodoTab(tab);
    }
  }

  function editTodo(id, el) {
    const originalText = el.innerText;
    const parent = el.parentNode;

    const editInput = document.createElement('input');
    editInput.type = 'text';
    editInput.className = 'edit-input';
    editInput.value = originalText;

    parent.replaceChild(editInput, el);
    editInput.focus();
    editInput.select();

    const finishEdit = () => {
      const newText = editInput.value.trim();
      if (newText && newText !== originalText) {
        const key = getActiveListKey();
        db[key] = db[key].map(t => (t.id === id ? { ...t, text: newText } : t));
        save();
      } else {
        render();
      }
    };

    editInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') finishEdit();
      if (e.key === 'Escape') render();
    });
    editInput.addEventListener('blur', finishEdit);
  }

  function onDragStart(e, index) {
    dragIndex = index;
    e.currentTarget.classList.add('dragging');
  }

  function onDragOver(e, index) {
    e.preventDefault();
    if (dragIndex === null || dragIndex === index) return;

    const visible = getActiveList();
    const dragged = visible[dragIndex];
    const target = visible[index];
    if (!dragged || !target) return;

    const key = getActiveListKey();
    const list = db[key];
    const from = list.findIndex(t => t.id === dragged.id);
    const to = list.findIndex(t => t.id === target.id);
    if (from === -1 || to === -1) return;

    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    dragIndex = index;
    render();
  }

  function onDragEnd(e) {
    e.currentTarget.classList.remove('dragging');
    dragIndex = null;
    save();
  }

  function updateTabCounts() {
    [['count-today', db.today.length], ['count-all', db.all.length]].forEach(([id, n]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = n > 0 ? String(n) : '';
      el.hidden = n === 0;
    });
  }

  function updateMeta() {
    const list = getActiveList();
    const total = list.length;
    const completed = list.filter(t => t.done).length;
    const active = total - completed;
    const percent = total ? Math.round((completed / total) * 100) : 0;

    updateTabCounts();
    if (todoProgress) todoProgress.hidden = total === 0;

    statsValue.textContent = `${percent}%`;
    statsSub.textContent =
      completed === 0
        ? `${active} pendente${active === 1 ? '' : 's'}`
        : `${completed} de ${total} concluída${completed === 1 ? '' : 's'}`;
    toolbarMeta.textContent = `${active} pendente${active === 1 ? '' : 's'}`;

    if (progressBar) progressBar.style.width = `${percent}%`;
    if (progressTrack) {
      progressTrack.setAttribute('aria-valuenow', String(percent));
      progressTrack.setAttribute('aria-label', `${completed} de ${total} tarefas concluídas`);
    }

    listTitle.textContent =
      currentTab === 'all' ? 'Lista de todas as tarefas' : 'Lista de hoje';

    if (!total) {
      footerSummary.textContent = '';
    } else if (completed === 0) {
      footerSummary.textContent = `${total} tarefa${total === 1 ? '' : 's'} nesta lista`;
    } else {
      footerSummary.textContent =
        `${active} pendente${active === 1 ? '' : 's'} · ${completed} concluída${completed === 1 ? '' : 's'}`;
    }
  }

  function renderEmptyState() {
    const li = document.createElement('li');
    li.className = 'empty-state';
    li.innerHTML =
      currentTab === 'all'
        ? '<div><strong>Nenhuma tarefa aqui</strong>Use «Hoje» no dia a dia e mova para cá o que quiser guardar.</div>'
        : '<div><strong>Sua lista está vazia</strong>Adicione uma tarefa acima para começar.</div>';
    listContainer.appendChild(li);
  }

  function moveToToday(id) {
    const idx = db.all.findIndex(t => t.id === id);
    if (idx === -1) return;
    const [item] = db.all.splice(idx, 1);
    db.today.unshift(item);
    save();
  }

  function moveToAll(id) {
    const idx = db.today.findIndex(t => t.id === id);
    if (idx === -1) return;
    const [item] = db.today.splice(idx, 1);
    db.all.unshift(item);
    save();
  }

  function escapeHtml(text) {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function render() {
    listContainer.innerHTML = '';

    const list = getActiveList();
    updateMeta();

    const clearBtn = document.getElementById('clear-completed-btn');
    const hasCompleted = list.some(t => t.done);
    if (clearBtn) clearBtn.hidden = !hasCompleted;
    if (todoFooter) todoFooter.hidden = list.length === 0 && !hasCompleted;

    if (!list.length) {
      renderEmptyState();
      return;
    }

    list.forEach((todo, index) => {
      const li = document.createElement('li');
      li.className = `todo-item ${todo.done ? 'completed' : ''}`;
      li.draggable = true;
      li.addEventListener('dragstart', e => onDragStart(e, index));
      li.addEventListener('dragover', e => onDragOver(e, index));
      li.addEventListener('dragend', onDragEnd);

      const moveBtn =
        currentTab === 'today'
          ? `<button type="button" class="btn-move" data-action="move-all" data-id="${todo.id}" aria-label="Mover para todas">Todas</button>`
          : `<button type="button" class="btn-move" data-action="move-today" data-id="${todo.id}" aria-label="Mover para hoje">Hoje</button>`;

      li.innerHTML = `
        <input type="checkbox" class="check-box" data-action="toggle" data-id="${todo.id}"
          ${todo.done ? 'checked' : ''}
          aria-label="${todo.done ? 'Marcar como pendente' : 'Marcar como concluída'}">
        <div class="todo-main">
          <div class="drag-handle" aria-hidden="true">⋮⋮</div>
          <p class="todo-text" data-action="edit" data-id="${todo.id}">${escapeHtml(todo.text)}</p>
        </div>
        <div class="todo-meta">
          ${moveBtn}
          <button type="button" class="btn-del" data-action="delete" data-id="${todo.id}" aria-label="Excluir tarefa">×</button>
        </div>
      `;

      listContainer.appendChild(li);
    });
  }

  listContainer.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el || el.dataset.action === 'edit') return;
    const id = Number(el.dataset.id);
    switch (el.dataset.action) {
      case 'toggle':
        toggleTodo(id);
        break;
      case 'delete':
        deleteTodo(id);
        break;
      case 'move-all':
        moveToAll(id);
        break;
      case 'move-today':
        moveToToday(id);
        break;
      case 'edit':
        editTodo(id, el);
        break;
      default:
        break;
    }
  });

  listContainer.addEventListener('dblclick', e => {
    const text = e.target.closest('.todo-text[data-action="edit"]');
    if (text) editTodo(Number(text.dataset.id), text);
  });

  Object.assign(window, {
    addTodo,
    handleEnter,
    switchTab,
    clearCompleted,
    getTodoSubTab: () => currentTab,
  });

  render();
})();