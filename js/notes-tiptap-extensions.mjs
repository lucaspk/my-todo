/** Blocos dobráveis (details/summary) para o editor Notas. */

export function createToggleExtensions(Node, mergeAttributes) {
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

export function insertToggleTemplate() {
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