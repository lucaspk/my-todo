# My Todo

App estático com **Todo**, **Paint**, **Timer**, **Wake**, **LaTeX** e **Notas** em abas, tema claro/escuro e dados no `localStorage`.

## Estrutura

```
my-todo/
├── index.html          # app principal (Todo + Paint + Timer + Wake + LaTeX)
├── paint.html          # Paint avulso
├── timer.html          # Timer avulso
├── wake.html           # Wake avulso
├── css/
│   ├── base.css        # tokens, tema, layout, chrome
│   ├── todo.css        # lista de tarefas
│   ├── paint.css       # desenho
│   ├── timer.css       # cronômetro
│   ├── wake.css        # manter tela ativa
│   ├── latex.css       # editor LaTeX
│   └── notes.css       # notas Markdown / texto
└── js/
    ├── theme.js        # toggle claro/escuro (global)
    ├── shell.js        # abas do index
    ├── todo.js         # listas Hoje / Todas
    ├── paint.js        # canvas e ferramentas
    ├── timer.js        # temporizador
    ├── wake.js         # wake lock / sessão ativa
    ├── latex.js        # editor LaTeX (várias páginas, export)
    └── notes.js        # notas Markdown (Tiptap) + texto
```

## Como rodar

Abra `index.html` no navegador (servidor local opcional).

## Todo

- **Hoje**: lista do dia
- **Todas**: arquivo persistente (`localStorage`: `today` + `all`)
- Mover entre listas, arrastar para reordenar, excluir concluídas

## Wake

Sessão para evitar que a tela apague: **Screen Wake Lock**, áudio silencioso e **Picture-in-Picture** opcionais. Abra `#wake` ou a aba Wake. Não move o mouse do sistema.

## Notas

Editor com **várias notas**, autosave (`my-todo-notes`), **Markdown** com formatação inline (estilo Notion, via Tiptap) ou **texto puro**. Alterne por nota, exporte `.md`/`.txt` ou **PDF**. Abra `#notes`.

## LaTeX

Editor com **várias páginas** (abas internas estilo segmentado), salvamento automático em `localStorage` (`my-todo-latex`), renomear, excluir, exportar `.tex` bruto ou **PDF** via pré-visualização ([LaTeX.js](https://latex.js.org/) + impressão em canvas). Abra `#latex` ou a aba LaTeX. A compilação no navegador cobre um subconjunto do LaTeX (não é pdfLaTeX completo); use **Exportar .tex** para compilar offline se precisar.

## Tema

Preferência em `localStorage` (`my-todo-theme`). Na primeira visita segue o sistema até você usar o toggle.



# TODO
[] DEVE SER POSSÍVEL EXPORTAR PRA JSON -> UM JSON GLOBAL COM TUDO
[] REGISTRAR OUTRAS APLICAÇÕES NO README
[] AQUI ESTÁ A LISTA DAS OUTRAS QUE DEVEM EXISTIR AQUI
    [] HABIT TRACKER
    [] PLANNER ANUAL
    [] DIARIO DE GRATIDAO
        - nota daquele dia de 0..5 -> frase pq?
    [] mapa mental -> ferramenta com export como png

    [] Adaptar todo para ser kanban -> todo, wip, done?
    [] gerador de senhas
    [] lista de desejos / wishlist
    [] lista de compras - supermercado - múltiplas listas?
