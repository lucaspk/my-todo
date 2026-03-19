 let todos = JSON.parse(localStorage.getItem('my-todos')) || [];
    let currentTab = 'all';
    let dragIndex = null;

    const input = document.getElementById('todo-input');
    const listContainer = document.getElementById('todo-list');
    const statsValue = document.getElementById('stats-value');
    const statsSub = document.getElementById('stats-sub');
    const toolbarMeta = document.getElementById('toolbar-meta');
    const listTitle = document.getElementById('list-title');
    const footerSummary = document.getElementById('footer-summary');

    function save() {
      localStorage.setItem('my-todos', JSON.stringify(todos));
      render();
    }

    function addTodo() {
      const text = input.value.trim();
      if (!text) return;

      todos.unshift({
        id: Date.now(),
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
      todos = todos.filter(t => t.id !== id);
      save();
    }

    function toggleTodo(id) {
      todos = todos.map(t => t.id === id ? { ...t, done: !t.done } : t);
      save();
    }

    function clearCompleted() {
      const hasCompleted = todos.some(t => t.done);
      if (!hasCompleted) return;
      todos = todos.filter(t => !t.done);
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
          todos = todos.map(t => t.id === id ? { ...t, text: newText } : t);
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

      const from = todos.findIndex(t => t.id === draggedVisibleItem.id);
      const to = todos.findIndex(t => t.id === targetVisibleItem.id);
      if (from === -1 || to === -1) return;

      const [draggedItem] = todos.splice(from, 1);
      todos.splice(to, 0, draggedItem);
      dragIndex = index;
      render();
    }

    function onDragEnd(e) {
      e.currentTarget.classList.remove('dragging');
      dragIndex = null;
      save();
    }

    function getFilteredTodos() {
      return todos.filter(t => {
        if (currentTab === 'completed') return t.done;
        return true;
      });
    }

    function updateMeta(filtered) {
      const total = todos.length;
      const completed = todos.filter(t => t.done).length;
      const active = total - completed;
      const percent = total ? Math.round((completed / total) * 100) : 0;

      statsValue.textContent = `${percent}%`;
      statsSub.textContent = `${completed} of ${total} completed`;
      toolbarMeta.textContent = `${active} active task${active === 1 ? '' : 's'}`;
      listTitle.textContent = currentTab === 'completed' ? 'Completed tasks' : 'All tasks';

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
      li.innerHTML = currentTab === 'completed'
        ? '<div><strong>No completed tasks yet</strong>Finish something and it will appear here.</div>'
        : '<div><strong>Your list is empty</strong>Add your first task to get started.</div>';
      listContainer.appendChild(li);
    }

    function render() {
      listContainer.innerHTML = '';

      const filtered = getFilteredTodos();
      updateMeta(filtered);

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
            <button class="btn-del" onclick="deleteTodo(${todo.id})" aria-label="Delete task">✕</button>
          </div>
        `;

        listContainer.appendChild(li);
      });
    }

    render();