'use strict';

/** Navegação principal (Todo / Paint / Timer) no index. */
(() => {
  const tabs = document.querySelectorAll('.app-tab');
  if (!tabs.length) return;

  const panels = {
    todo: document.getElementById('panel-todo'),
    paint: document.getElementById('panel-paint'),
    timer: document.getElementById('panel-timer'),
  };

  function switchAppPanel(name) {
    tabs.forEach(tab => {
      const active = tab.dataset.panel === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    Object.entries(panels).forEach(([key, el]) => {
      if (el) el.hidden = key !== name;
    });

    document.body.classList.toggle('app-view-paint', name === 'paint');
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => switchAppPanel(tab.dataset.panel));
  });
})();