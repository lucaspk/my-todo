    const STORAGE_KEY = 'my-todo-db';

    function newId() {
      return Date.now() + Math.floor(Math.random() * 1000);
    }

    function loadDb() {
      // Migration from older versions that stored a single list in `my-todos`.
      const legacy = JSON.parse(localStorage.getItem('my-todos') || 'null');
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');

      if (raw && typeof raw === 'object') {
        return {
          today: Array.isArray(raw.today) ? raw.today : [],
          repo: Array.isArray(raw.repo) ? raw.repo : [],
          completed: Array.isArray(raw.completed) ? raw.completed : []
        };
      }

      if (Array.isArray(legacy)) {
        return { today: legacy, repo: [], completed: [] };
      }

      return { today: [], repo: [], completed: [] };
    }

    let db = loadDb();
    let currentTab = 'today'; // today | completed | all(repo)
    let dragIndex = null;

    const input = document.getElementById('todo-input');
    const listContainer = document.getElementById('todo-list');
    const statsValue = document.getElementById('stats-value');
    const statsSub = document.getElementById('stats-sub');
    const toolbarMeta = document.getElementById('toolbar-meta');
    const listTitle = document.getElementById('list-title');
    const footerSummary = document.getElementById('footer-summary');
    const progressBar = document.querySelector('.progress-bar');

    function save() {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      render();
    }

    function getActiveListKey() {
      // "All tasks" is the repository view.
      if (currentTab === 'all') return 'repo';
      if (currentTab === 'completed') return 'completed';
      return 'today';
    }

    function getActiveList() {
      return db[getActiveListKey()];
    }

    function addTodo() {
      const text = input.value.trim();
      if (!text) return;

      db.today.unshift({
        id: newId(),
        text,
        done: false
      });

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
      db[key] = db[key].map(t => t.id === id ? { ...t, done: !t.done } : t);
      save();
    }

    function clearCompleted() {
      const key = getActiveListKey();
      const hasCompleted = db[key].some(t => t.done);
      if (!hasCompleted) return;
      db[key] = db[key].filter(t => !t.done);
      save();
    }

    function switchTab(tab) {
      currentTab = tab;
      document.querySelectorAll('.tab').forEach(el => {
        el.classList.remove('active');
        el.setAttribute('aria-selected', 'false');
      });

      const activeTab = document.getElementById(`tab-${tab}`);
      activeTab.classList.add('active');
      activeTab.setAttribute('aria-selected', 'true');
      render();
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
          db[key] = db[key].map(t => t.id === id ? { ...t, text: newText } : t);
          save();
        } else {
          render();
        }
      };

      editInput.onkeypress = (e) => {
        if (e.key === 'Enter') finishEdit();
        if (e.key === 'Escape') render();
      };
      editInput.onblur = finishEdit;
    }

    function onDragStart(e, index) {
      dragIndex = index;
      e.currentTarget.classList.add('dragging');
    }

    function onDragOver(e, index) {
      e.preventDefault();
      if (dragIndex === null || dragIndex === index) return;

      const visibleTodos = getFilteredTodos();
      const draggedVisibleItem = visibleTodos[dragIndex];
      const targetVisibleItem = visibleTodos[index];
      if (!draggedVisibleItem || !targetVisibleItem) return;

      const key = getActiveListKey();
      const list = db[key];
      const from = list.findIndex(t => t.id === draggedVisibleItem.id);
      const to = list.findIndex(t => t.id === targetVisibleItem.id);
      if (from === -1 || to === -1) return;

      const [draggedItem] = list.splice(from, 1);
      list.splice(to, 0, draggedItem);
      dragIndex = index;
      render();
    }

    function onDragEnd(e) {
      e.currentTarget.classList.remove('dragging');
      dragIndex = null;
      save();
    }

    function getFilteredTodos() {
      const list = getActiveList();
      return list.filter(t => {
        return true;
      });
    }

    function updateMeta(filtered) {
      const list = getActiveList();
      const total = list.length;
      const completed = list.filter(t => t.done).length;
      const active = total - completed;
      const percent = total ? Math.round((completed / total) * 100) : 0;

      statsValue.textContent = `${percent}%`;
      statsSub.textContent = `${completed} of ${total} completed`;
      toolbarMeta.textContent = `${active} active task${active === 1 ? '' : 's'}`;
      if (progressBar) progressBar.style.width = `${percent}%`;
      listTitle.textContent =
        currentTab === 'completed' ? 'Completed tasks' :
        currentTab === 'all' ? 'All tasks (repository)' :
        'Today tasks';

      if (!total) {
        footerSummary.textContent = 'Nothing here yet';
      } else if (currentTab === 'completed') {
        footerSummary.textContent = `${filtered.length} completed task${filtered.length === 1 ? '' : 's'} shown`;
      } else {
        footerSummary.textContent = `${total} total task${total === 1 ? '' : 's'} • ${completed} completed`;
      }
    }

    function renderEmptyState() {
      const li = document.createElement('li');
      li.className = 'empty-state';
      li.innerHTML =
        currentTab === 'completed'
          ? '<div><strong>No completed tasks yet</strong>Move completed items here to keep a history.</div>'
          : currentTab === 'all'
          ? '<div><strong>Your repository is empty</strong>Add tasks today, then move them here when needed.</div>'
          : '<div><strong>Your today list is empty</strong>Add your first task to get started.</div>';
      listContainer.appendChild(li);
    }

    function moveToToday(id) {
      const idx = db.repo.findIndex(t => t.id === id);
      if (idx === -1) return;
      const [item] = db.repo.splice(idx, 1);
      db.today.unshift(item);
      save();
    }

    function moveToRepo(id) {
      const idx = db.today.findIndex(t => t.id === id);
      if (idx === -1) return;
      const [item] = db.today.splice(idx, 1);
      db.repo.unshift(item);
      save();
    }

    function moveCompletedToCompletedTab() {
      if (currentTab !== 'today' && currentTab !== 'all') return;
      const sourceKey = currentTab === 'all' ? 'repo' : 'today';
      const source = db[sourceKey];
      const moved = source.filter(t => t.done);
      if (!moved.length) return;

      db[sourceKey] = source.filter(t => !t.done);
      // Keep the most recently "moved" at the top.
      db.completed = moved.reverse().concat(db.completed);
      save();
      switchTab('completed');
    }

    function render() {
      listContainer.innerHTML = '';

      const filtered = getFilteredTodos();
      updateMeta(filtered);

      const moveCompletedBtn = document.getElementById('move-completed-btn');
      if (moveCompletedBtn) {
        const show = currentTab === 'today' || currentTab === 'all';
        moveCompletedBtn.style.display = show ? '' : 'none';
      }

      if (!filtered.length) {
        renderEmptyState();
        return;
      }

      filtered.forEach((todo, index) => {
        const li = document.createElement('li');
        li.className = `todo-item ${todo.done ? 'completed' : ''}`;
        li.draggable = true;

        li.ondragstart = (e) => onDragStart(e, index);
        li.ondragover = (e) => onDragOver(e, index);
        li.ondragend = (e) => onDragEnd(e);

        li.innerHTML = `
          <input
            type="checkbox"
            class="check-box"
            ${todo.done ? 'checked' : ''}
            onchange="toggleTodo(${todo.id})"
            aria-label="Mark task as ${todo.done ? 'incomplete' : 'complete'}"
          >

          <div class="todo-main">
            <div class="drag-handle" aria-hidden="true">⋮⋮</div>
            <p class="todo-text" ondblclick="editTodo(${todo.id}, this)">${todo.text}</p>
          </div>

          <div class="todo-meta">
            ${
              currentTab === 'today'
                ? `<button class="btn-move" onclick="moveToRepo(${todo.id})" aria-label="Move to all tasks">Move</button>`
                : currentTab === 'all'
                ? `<button class="btn-move" onclick="moveToToday(${todo.id})" aria-label="Move to today tasks">Move</button>`
                : ''
            }
            <button class="btn-del" onclick="deleteTodo(${todo.id})" aria-label="Delete task">×</button>
          </div>
        `;

        listContainer.appendChild(li);
      });
    }

    render();