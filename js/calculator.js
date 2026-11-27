'use strict';

/** Calculadora estilo Google — expressões, científica básica */
(() => {
  const panel = document.getElementById('panel-calculator');
  if (!panel) return;

  const shell = panel.querySelector('.calc-google');
  const mainEl = panel.querySelector('#calc-main');
  const exprEl = panel.querySelector('#calc-expr');
  const historyBtn = panel.querySelector('#calc-history-btn');
  const historyPanel = panel.querySelector('#calc-history-panel');
  const invBtn = panel.querySelector('#calc-inv-btn');
  if (!shell || !mainEl) return;

  const MAX_DIGITS = 14;
  const HISTORY_MAX = 12;

  let expression = '';
  let lastResult = null;
  let justEvaluated = false;
  let lastFormulaLine = '';
  let angleMode = 'deg';
  let invMode = false;
  const history = [];

  const FN_LABELS = {
    sin: { normal: 'sin', inv: 'sin⁻¹' },
    cos: { normal: 'cos', inv: 'cos⁻¹' },
    tan: { normal: 'tan', inv: 'tan⁻¹' },
    ln: { normal: 'ln', inv: 'eˣ' },
    log: { normal: 'log', inv: '10ˣ' },
    log2: { normal: 'log₂', inv: '2ˣ' },
  };

  function normalizeForParse(src) {
    return src
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/\s+/g, '');
  }

  function displayExpression(src) {
    return src
      .replace(/\*/g, '×')
      .replace(/\//g, '÷')
      .replace(/(^|[^\d])-/g, (m, pre) => `${pre}−`);
  }

  function formatNum(n) {
    if (!Number.isFinite(n)) return 'Erro';
    if (Math.abs(n) >= 1e14 || (Math.abs(n) > 0 && Math.abs(n) < 1e-11)) {
      return n.toExponential(8).replace(/\.?0+e/, 'e');
    }
    const rounded = Math.round((n + Number.EPSILON) * 1e12) / 1e12;
    const str = String(rounded);
    if (str.replace(/^-/, '').length <= MAX_DIGITS) return str;
    return String(Number(rounded.toPrecision(MAX_DIGITS)));
  }

  function factorial(n) {
    if (!Number.isFinite(n) || n < 0 || Math.floor(n) !== n) return NaN;
    if (n > 170) return Infinity;
    let out = 1;
    for (let i = 2; i <= n; i++) out *= i;
    return out;
  }

  function applyFunc(name, arg) {
    const rad = angleMode === 'deg' ? (arg * Math.PI) / 180 : arg;
    switch (name) {
      case 'sin': return Math.sin(rad);
      case 'cos': return Math.cos(rad);
      case 'tan': return Math.tan(rad);
      case 'asin': return angleMode === 'deg' ? (Math.asin(arg) * 180) / Math.PI : Math.asin(arg);
      case 'acos': return angleMode === 'deg' ? (Math.acos(arg) * 180) / Math.PI : Math.acos(arg);
      case 'atan': return angleMode === 'deg' ? (Math.atan(arg) * 180) / Math.PI : Math.atan(arg);
      case 'ln': return Math.log(arg);
      case 'log': return Math.log10(arg);
      case 'log2': return Math.log2(arg);
      case 'exp': return Math.exp(arg);
      case 'pow10': return Math.pow(10, arg);
      case 'pow2': return Math.pow(2, arg);
      default: return arg;
    }
  }

  function tokenize(expr) {
    const tokens = [];
    let p = 0;

    const readWord = () => {
      let j = p;
      while (j < expr.length && /[a-z]/i.test(expr[j])) j++;
      return expr.slice(p, j);
    };

    while (p < expr.length) {
      const c = expr[p];

      if (c === ' ' || c === '\t') { p++; continue; }

      if (c === 'π') {
        tokens.push({ type: 'NUMBER', value: Math.PI });
        p++;
        continue;
      }

      if (c === '√') {
        tokens.push({ type: 'SQRT' });
        p++;
        if (expr[p] === '(') {
          tokens.push({ type: 'LPAREN' });
          p++;
        }
        continue;
      }

      if (/[a-z]/i.test(c)) {
        const word = readWord().toLowerCase();
        p += word.length;
        const funcs = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'log2', 'exp', 'pow10', 'pow2']);
        if (funcs.has(word)) {
          tokens.push({ type: 'FUNC', value: word });
          continue;
        }
        throw new SyntaxError('unknown ' + word);
      }

      if (c === 'e') {
        const nxt = expr[p + 1];
        if (!nxt || !/[a-z]/i.test(nxt)) {
          tokens.push({ type: 'NUMBER', value: Math.E });
          p++;
          continue;
        }
      }

      if (c >= '0' && c <= '9' || c === '.') {
        let j = p;
        if (c === '.') j++;
        while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
        const slice = expr.slice(p, j);
        if ((slice.match(/\./g) || []).length > 1) throw new SyntaxError('bad number');
        tokens.push({ type: 'NUMBER', value: Number(slice) });
        p = j;
        continue;
      }

      if (c === '!') { tokens.push({ type: 'FACTORIAL' }); p++; continue; }
      if (c === '(') { tokens.push({ type: 'LPAREN' }); p++; continue; }
      if (c === ')') { tokens.push({ type: 'RPAREN' }); p++; continue; }
      if (c === '+') { tokens.push({ type: 'PLUS' }); p++; continue; }
      if (c === '-') { tokens.push({ type: 'MINUS' }); p++; continue; }
      if (c === '*') { tokens.push({ type: 'STAR' }); p++; continue; }
      if (c === '/') { tokens.push({ type: 'SLASH' }); p++; continue; }
      if (c === '^') { tokens.push({ type: 'CARET' }); p++; continue; }

      throw new SyntaxError('bad char ' + c);
    }

    return tokens;
  }

  function evaluateExpression(expr) {
    const tokens = tokenize(expr);
    let i = 0;

    const peek = () => tokens[i];
    const consume = (type) => {
      const t = tokens[i];
      if (!t || t.type !== type) throw new SyntaxError('expected ' + type);
      i++;
      return t;
    };

    const parseExpression = () => {
      let left = parseTerm();
      while (peek()?.type === 'PLUS' || peek()?.type === 'MINUS') {
        const op = consume(peek().type).type;
        const right = parseTerm();
        left = op === 'PLUS' ? left + right : left - right;
      }
      return left;
    };

    const parseTerm = () => {
      let left = parsePower();
      while (peek()?.type === 'STAR' || peek()?.type === 'SLASH') {
        const op = consume(peek().type).type;
        const right = parsePower();
        if (op === 'SLASH' && right === 0) return NaN;
        left = op === 'STAR' ? left * right : left / right;
      }
      return left;
    };

    const parsePower = () => {
      let left = parseUnary();
      if (peek()?.type === 'CARET') {
        consume('CARET');
        const right = parsePower();
        return Math.pow(left, right);
      }
      return left;
    };

    const parseUnary = () => {
      if (peek()?.type === 'MINUS') {
        consume('MINUS');
        return -parseUnary();
      }
      if (peek()?.type === 'PLUS') {
        consume('PLUS');
        return parseUnary();
      }
      if (peek()?.type === 'SQRT') {
        consume('SQRT');
        const v = parseUnary();
        if (v < 0) return NaN;
        return Math.sqrt(v);
      }
      return parsePrimary();
    };

    const parsePrimary = () => {
      let value;

      if (peek()?.type === 'FUNC') {
        const name = consume('FUNC').value;
        if (peek()?.type !== 'LPAREN') throw new SyntaxError('func needs (');
        consume('LPAREN');
        const arg = parseExpression();
        consume('RPAREN');
        value = applyFunc(name, arg);
      } else if (peek()?.type === 'NUMBER') {
        value = consume('NUMBER').value;
      } else if (peek()?.type === 'LPAREN') {
        consume('LPAREN');
        value = parseExpression();
        consume('RPAREN');
      } else {
        throw new SyntaxError('unexpected');
      }

      while (peek()?.type === 'FACTORIAL') {
        consume('FACTORIAL');
        value = factorial(value);
      }

      return value;
    };

    const result = parseExpression();
    if (i < tokens.length) throw new SyntaxError('trailing');
    return result;
  }

  function tryEvaluate(src) {
    if (!src || !String(src).trim()) return null;
    const raw = normalizeForParse(src);
    if (/[+\-*/^!]$/.test(raw)) return null;
    try {
      const value = evaluateExpression(raw);
      return Number.isFinite(value) ? value : null;
    } catch {
      return null;
    }
  }

  function balanceParens(src) {
    let depth = 0;
    for (const ch of src) {
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth < 0) return false;
      }
    }
    return depth === 0;
  }

  function resolveFuncName(name) {
    if (!invMode) return name;
    const map = { sin: 'asin', cos: 'acos', tan: 'atan', ln: 'exp', log: 'pow10', log2: 'pow2' };
    return map[name] || name;
  }

  function updateClearLabels() {
    const needsC = expression.length > 0;
    shell.querySelectorAll('[data-action="clear"]').forEach((btn) => {
      btn.textContent = needsC ? 'C' : 'AC';
      btn.setAttribute('data-clear-mode', needsC ? 'C' : 'AC');
    });
  }

  function updateFnLabels() {
    Object.entries(FN_LABELS).forEach(([fn, labels]) => {
      shell.querySelectorAll(`.calc-fn-${fn}`).forEach((el) => {
        el.textContent = invMode ? labels.inv : labels.normal;
      });
    });
    invBtn?.classList.toggle('is-inv-active', invMode);
  }

  function renderHistory() {
    if (!historyPanel) return;
    historyPanel.replaceChildren();
    if (!history.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Sem histórico ainda.';
      historyPanel.appendChild(empty);
      return;
    }
    history.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = item;
      btn.addEventListener('click', () => {
        const [lhs, rhs] = item.split('=');
        if (rhs) {
          expression = rhs.trim();
          lastResult = Number(expression) || null;
          justEvaluated = true;
          lastFormulaLine = item;
          render();
        }
        historyPanel.hidden = true;
        historyBtn?.setAttribute('aria-expanded', 'false');
      });
      historyPanel.appendChild(btn);
    });
  }

  function render() {
    const shown = expression ? displayExpression(expression) : '0';
    mainEl.textContent = justEvaluated && lastFormulaLine
      ? (lastResult !== null ? formatNum(lastResult) : shown)
      : shown;
    mainEl.classList.toggle('is-expr', !justEvaluated && shown.length > 12);

    if (justEvaluated && lastFormulaLine) {
      const parts = lastFormulaLine.split('=');
      exprEl.textContent = parts.length > 1 ? `${parts[0].trim()} =` : lastFormulaLine;
      exprEl.classList.remove('is-error');
    } else if (!justEvaluated && expression) {
      const preview = tryEvaluate(expression);
      if (preview !== null) {
        exprEl.textContent = `${displayExpression(expression)} =`;
        exprEl.classList.remove('is-error');
      } else if (!balanceParens(expression)) {
        exprEl.textContent = 'Parênteses desbalanceados';
        exprEl.classList.add('is-error');
      } else {
        exprEl.textContent = '';
        exprEl.classList.remove('is-error');
      }
    } else {
      exprEl.textContent = '';
      exprEl.classList.remove('is-error');
    }

    updateClearLabels();
  }

  function resetAll() {
    expression = '';
    lastResult = null;
    justEvaluated = false;
    lastFormulaLine = '';
    render();
  }

  function clearEntry() {
    expression = '';
    justEvaluated = false;
    lastFormulaLine = '';
    render();
  }

  function onClear(btn) {
    const mode = btn?.getAttribute('data-clear-mode')
      || shell.querySelector('[data-action="clear"]')?.getAttribute('data-clear-mode');
    if (mode === 'C') clearEntry();
    else resetAll();
  }

  function beginEdit() {
    if (justEvaluated) lastFormulaLine = '';
    justEvaluated = false;
  }

  function shouldResetOnAppend(ch) {
    if (!justEvaluated) return false;
    return /[0-9.(√πe]/.test(ch);
  }

  function append(raw) {
    if (shouldResetOnAppend(raw)) expression = '';
    else if (justEvaluated && /[+\-*/^]/.test(raw)) {
      expression = formatNum(lastResult);
    }
    beginEdit();
    expression += raw;
    render();
  }

  function insertOperator(sym) {
    beginEdit();
    if (!expression && lastResult !== null) expression = formatNum(lastResult);
    if (!expression) {
      if (sym === '−' || sym === '-') append('-');
      return;
    }
    const tail = expression.slice(-1);
    if ('+-*/^−×÷!'.includes(tail)) {
      expression = expression.slice(0, -1) + sym;
    } else if (tail === '(' || tail === '√') {
      if (sym === '−' || sym === '-') append('-');
      else return;
    } else {
      append(sym);
    }
    render();
  }

  function inputDigit(d) {
    if (shouldResetOnAppend(d)) expression = '';
    beginEdit();
    expression += d;
    render();
  }

  function inputDot() {
    if (shouldResetOnAppend('.')) expression = '';
    beginEdit();
    const m = expression.match(/(\d+\.?\d*|\.\d*)$/);
    if (m && m[0].includes('.')) return;
    if (!m || m[0] === '') expression += '0';
    expression += '.';
    render();
  }

  function applyPercent() {
    beginEdit();
    const m = expression.match(/(\d+\.?\d*|\.\d+)$/);
    if (!m) return;
    const num = Number(m[0]) / 100;
    const start = expression.length - m[0].length;
    expression = expression.slice(0, start) + formatNum(num);
    render();
  }

  function toggleSign() {
    beginEdit();
    const m = expression.match(/(\d+\.?\d*|\.\d+)$/);
    if (m) {
      const num = m[0];
      const start = expression.length - num.length;
      if (start > 0 && expression[start - 1] === '-') {
        expression = expression.slice(0, start - 1) + expression.slice(start);
      } else {
        expression = expression.slice(0, start) + '-' + num;
      }
    } else if (!expression || /[+\-*/^(√!]$/.test(expression.slice(-1))) {
      expression += '-';
    }
    render();
  }

  function onSqrt() {
    if (shouldResetOnAppend('√')) expression = '';
    beginEdit();
    const tail = expression.slice(-1);
    if (tail && /[0-9)!πe]/.test(tail)) append('×');
    append('√(');
  }

  function onPower() {
    insertOperator('^');
  }

  function insertFunc(name) {
    beginEdit();
    const resolved = resolveFuncName(name);
    const tail = expression.slice(-1);
    if (tail && /[0-9)!πe]/.test(tail)) append('×');
    append(`${resolved}(`);
  }

  function onFactorial() {
    beginEdit();
    if (!expression) return;
    const tail = expression.slice(-1);
    if (tail === '!' || /[+\-*/^(√^]/.test(tail)) return;
    append('!');
    render();
  }

  function onAns() {
    if (lastResult === null) return;
    beginEdit();
    const tail = expression.slice(-1);
    if (tail && /[0-9)πe]/.test(tail)) append('×');
    append(formatNum(lastResult));
    render();
  }

  function onExp() {
    beginEdit();
    append('×10^(');
  }

  function onReciprocal() {
    beginEdit();
    const trailing = expression.match(/(\d+\.?\d*|\.\d+)$/);
    if (trailing) {
      const n = Number(trailing[0]);
      if (n === 0) return;
      const start = expression.length - trailing[0].length;
      expression = expression.slice(0, start) + formatNum(1 / n);
      render();
      return;
    }
    const value = expression ? tryEvaluate(expression) : null;
    if (value !== null && value !== 0) {
      expression = formatNum(1 / value);
      render();
      return;
    }
    if (lastResult !== null && lastResult !== 0) {
      expression = formatNum(1 / lastResult);
      render();
      return;
    }
    append('1/(');
    render();
  }

  function onConst(which) {
    beginEdit();
    const tail = expression.slice(-1);
    if (tail && /[0-9)πe]/.test(tail)) append('×');
    append(which === 'pi' ? 'π' : 'e');
    render();
  }

  function onEquals() {
    if (!expression) return;
    if (!balanceParens(expression)) return;
    const value = tryEvaluate(expression);
    if (value === null) return;
    const formatted = formatNum(value);
    lastFormulaLine = `${displayExpression(expression)} = ${formatted}`;
    history.unshift(lastFormulaLine);
    if (history.length > HISTORY_MAX) history.pop();
    renderHistory();
    expression = formatted;
    lastResult = value;
    justEvaluated = true;
    render();
  }

  function backspace() {
    if (justEvaluated) {
      resetAll();
      return;
    }
    if (!expression) return;
    const m = expression.match(/(asin|acos|atan|log2|sin|cos|tan|log|ln|exp|pow10|pow2)$/);
    if (m) {
      expression = expression.slice(0, -m[0].length);
    } else if (expression.endsWith('√(')) {
      expression = expression.slice(0, -2);
    } else if (expression.endsWith('×10^(')) {
      expression = expression.slice(0, -5);
    } else {
      expression = expression.slice(0, -1);
    }
    render();
  }

  function handleAction(action, detail, el) {
    switch (action) {
      case 'clear': onClear(el); break;
      case 'sign': toggleSign(); break;
      case 'backspace': backspace(); break;
      case 'percent': applyPercent(); break;
      case 'digit': inputDigit(detail); break;
      case 'dot': inputDot(); break;
      case 'op': {
        const map = { divide: '÷', multiply: '×', subtract: '−', add: '+' };
        insertOperator(map[detail] || detail);
        break;
      }
      case 'lparen': append('('); break;
      case 'rparen': append(')'); break;
      case 'power': onPower(); break;
      case 'sqrt': onSqrt(); break;
      case 'equals': onEquals(); break;
      case 'factorial': onFactorial(); break;
      case 'ans': onAns(); break;
      case 'exp': onExp(); break;
      case 'reciprocal': onReciprocal(); break;
      case 'const': onConst(detail); break;
      case 'func': insertFunc(detail); break;
      case 'inv':
        invMode = !invMode;
        updateFnLabels();
        break;
      case 'angle':
        angleMode = detail;
        shell.querySelectorAll('.calc-angle-btn').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.angle === detail);
        });
        break;
      default: break;
    }
  }

  shell.addEventListener('click', (e) => {
    const btn = e.target.closest('.calc-key, .calc-angle-btn');
    if (!btn) return;
    const { action, digit, op: opKey, equals, func, const: constName, angle } = btn.dataset;
    if (action) handleAction(action, angle || constName || func, btn);
    else if (digit !== undefined) handleAction('digit', digit, btn);
    else if (opKey) handleAction('op', opKey, btn);
    else if (equals !== undefined) handleAction('equals', undefined, btn);
  });

  historyBtn?.addEventListener('click', () => {
    const open = historyPanel.hidden;
    historyPanel.hidden = !open;
    historyBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) renderHistory();
  });

  function insertFromKeyboard(ch) {
    if (/[0-9]/.test(ch)) inputDigit(ch);
    else if (ch === '.') inputDot();
    else if (ch === '+') insertOperator('+');
    else if (ch === '-') insertOperator('−');
    else if (ch === '*') insertOperator('×');
    else if (ch === '/') insertOperator('÷');
    else if (ch === '^') onPower();
    else if (ch === '(') append('(');
    else if (ch === ')') append(')');
  }

  window.addEventListener('keydown', (e) => {
    if (panel.hidden) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;

    if (e.key === 'Enter' || e.key === '=') {
      e.preventDefault();
      onEquals();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      resetAll();
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      backspace();
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      onSqrt();
      return;
    }
    if (e.key.length === 1 && /[0-9+\-*/().^]/.test(e.key)) {
      e.preventDefault();
      insertFromKeyboard(e.key);
    }
  });

  updateFnLabels();
  renderHistory();
  render();
})();