/* Shortcut registry, Ctrl key hints, command palette and shortcut help.
   Self-contained: no dependency, no storage of its own, no network. The app supplies the commands and where to keep the
   person's settings. A command only calls what its button already does, so confirmations and saving stay with the app.

   Command: { commandId, label, description, shortcut, scope: 'common'|'app', context, enabled(), handler(), targetElement(),
              showKeyHint, editableContext, accessibilityLabel, keywords, native, allowInModal }
   native: the app already handles this key itself; it is listed and hinted here but never bound twice. */
function createShortcuts(opt) {
  const doc = document, win = window;
  const IS_MAC = opt.mac ?? /Mac|iPhone|iPad/.test(navigator.platform || '');
  const commands = opt.commands;
  const HOLD_MS = 300;
  let cfg = { hints: true, keys: {} };
  const readCfg = () => {
    let v = null;
    try { v = opt.load(); } catch { /* keep the defaults */ }
    cfg = { hints: v?.hints !== false, keys: v && typeof v.keys === 'object' && v.keys ? { ...v.keys } : {} };
  };
  const writeCfg = () => opt.save({ hints: cfg.hints, keys: { ...cfg.keys } });
  readCfg();

  /* ---------- key combinations ---------- */
  const parse = (s) => {
    if (!s) return null;
    const parts = s.split('+'), key = parts.pop();
    return { ctrl: parts.includes('Ctrl'), alt: parts.includes('Alt'), shift: parts.includes('Shift'), key };
  };
  const CODES = { Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`' };
  /* The printed letter when it is a Latin one, otherwise the key position: Hangul, Hebrew and Greek layouts and the
     macOS Option key all report another character for the same key. */
  const keyOf = (e) => {
    if (e.key === '?') return '?';
    if (/^[a-z0-9]$/i.test(e.key)) return e.key.toUpperCase();
    const m = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(e.code || '');
    if (m) return m[1] || m[2];
    if (CODES[e.code] && (e.altKey || e.key.length > 1 || e.key.charCodeAt(0) > 126)) return CODES[e.code];
    return e.key;
  };
  const comboOf = (e) => {
    const key = keyOf(e), ctrl = IS_MAC ? e.metaKey : e.ctrlKey;
    return (ctrl ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && key !== '?' ? 'Shift+' : '') + key;
  };
  const foreignModifier = (e) => (IS_MAC ? e.ctrlKey : e.metaKey) || (e.getModifierState && e.getModifierState('AltGraph'));
  const shown = (s) => (IS_MAC ? s.replace('Ctrl', '⌘').replace('Alt', '⌥').replace('Shift', '⇧').replace(/\+(?=.)/g, ' ') : s.replace(/\+(?=.)/g, ' + '));
  const compact = (s) => (IS_MAC ? shown(s) : s);
  const keyFor = (c) => (!c.native && typeof cfg.keys[c.commandId] === 'string' ? cfg.keys[c.commandId] : c.shortcut || '');
  /* Keys the browser, the system or text editing owns. */
  const RESERVED = /^(Ctrl\+(Shift\+)?[NTW]|Ctrl\+[0-9CVXAZYFLRHJOUDEG]|Ctrl\+Shift\+[IJCBOMRKVZAPSYE]|Alt\+[DEF]|(Ctrl\+)?Alt\+Arrow.*|Ctrl\+Alt\+.*|Alt\+(Tab|F4| ))$/;
  function check(commandId, combo) {
    const p = parse(combo);
    if (!p || !(p.ctrl || p.alt) || p.key.length !== 1 || p.key === ' ') return { ok: false, message: 'Ctrl 또는 Alt와 글자 하나를 함께 눌러 주세요.' };
    if (RESERVED.test(combo) || (opt.reserved || []).includes(combo)) return { ok: false, message: `${shown(combo)} 는 브라우저나 편집기가 쓰는 키입니다. 다른 키를 골라 주세요.` };
    const other = commands.find((c) => c.commandId !== commandId && keyFor(c) === combo);
    if (other) return { ok: false, message: `${shown(combo)} 는 이미 "${other.label}"에 쓰고 있습니다.` };
    return { ok: true };
  }
  function setKey(commandId, combo) {
    const r = check(commandId, combo);
    if (!r.ok) return r;
    const c = commands.find((x) => x.commandId === commandId);
    if (combo === c.shortcut) delete cfg.keys[commandId]; else cfg.keys[commandId] = combo;
    writeCfg();
    return r;
  }
  function reset() { cfg = { hints: true, keys: {} }; writeCfg(); }
  function setHints(on) { cfg.hints = !!on; writeCfg(); if (!on) stopHints(); }

  /* ---------- state ---------- */
  const typing = (t) => !!(t && t.closest && (t.closest('textarea,select,[contenteditable]:not([contenteditable="false"])') || (t.closest('input') && !/^(checkbox|radio|button|range|color|file|submit)$/.test(t.type || ''))));
  const inModal = () => !!(opt.isModal && opt.isModal());
  const enabled = (c) => { try { return !c.enabled || !!c.enabled(); } catch { return false; } };
  const runnable = (c) => enabled(c) && (!inModal() || !!c.allowInModal);
  const usableNow = (c) => runnable(c) && (!typing(doc.activeElement) || (!!c.editableContext && !(IS_MAC && /Alt/.test(keyFor(c)))));
  function run(c) { if (runnable(c)) c.handler(); }

  /* ---------- key hints ---------- */
  let holdTimer = 0, hintLayer = null, redraw = 0, watcher = null, spent = false;
  const isHold = (e) => e.key === (IS_MAC ? 'Meta' : 'Control');
  const targetOf = (c) => { try { return (c.targetElement && c.targetElement()) || null; } catch { return null; } };
  function visibleRect(el) {
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[inert],[hidden]')) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 4 || r.right < 4 || r.top > win.innerHeight - 4 || r.left > win.innerWidth - 4) return null;
    const x = Math.min(win.innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(win.innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const top = doc.elementFromPoint(x, y);
    return top && (el.contains(top) || top.contains(el)) ? r : null;
  }
  function drawHints() {
    redraw = 0;
    if (!hintLayer) return;
    hintLayer.replaceChildren();
    const placed = [];
    for (const c of commands) {
      const key = keyFor(c);
      if (!key || c.showKeyHint === false || !usableNow(c)) continue;
      const r = visibleRect(targetOf(c));
      if (!r) continue;
      const tag = doc.createElement('span');
      tag.className = 'jk-hint';
      tag.textContent = compact(key);
      tag.dataset.command = c.commandId;
      hintLayer.append(tag);
      const w = tag.offsetWidth, h = tag.offsetHeight, cx = r.left + r.width / 2 - w / 2;
      const spots = [[cx, r.bottom - 5], [cx, r.top - h + 5], [r.right - 4, r.top + r.height / 2 - h / 2], [r.left - w + 4, r.top + r.height / 2 - h / 2], [cx, r.bottom + h - 2], [cx, r.bottom + 2 * h]];
      const fit = spots.map(([x, y]) => ({ x: Math.min(win.innerWidth - w - 2, Math.max(2, x)), y: Math.min(win.innerHeight - h - 2, Math.max(2, y)) }))
        .find((s) => !placed.some((p) => s.x < p.x + p.w + 2 && p.x < s.x + w + 2 && s.y < p.y + p.h + 1 && p.y < s.y + h + 1));
      if (!fit) { tag.remove(); continue; }
      tag.style.left = `${fit.x}px`;
      tag.style.top = `${fit.y}px`;
      placed.push({ ...fit, w, h });
    }
  }
  const queueDraw = () => { if (hintLayer && !redraw) redraw = win.requestAnimationFrame(drawHints); };
  function showHints() {
    holdTimer = 0;
    if (hintLayer || !cfg.hints || layer) return;
    hintLayer = doc.createElement('div');
    hintLayer.className = 'jk-hints';
    hintLayer.setAttribute('aria-hidden', 'true');
    doc.documentElement.append(hintLayer); // outside <body>, so the watcher below does not see its own labels
    watcher = new MutationObserver(queueDraw);
    watcher.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'class', 'inert', 'open'] });
    drawHints();
  }
  function stopHints() {
    if (holdTimer) { win.clearTimeout(holdTimer); holdTimer = 0; }
    if (watcher) { watcher.disconnect(); watcher = null; }
    if (hintLayer) { hintLayer.remove(); hintLayer = null; }
  }
  /* another key, click or wheel while Ctrl is down: this press is a normal shortcut, not a request for hints */
  const spend = () => { if (holdTimer || hintLayer) { spent = true; stopHints(); } };

  /* ---------- palette and help layers ---------- */
  let layer = null;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  function openLayer(cls, label) {
    closeLayer();
    stopHints();
    const back = el('div', `jk-layer ${cls}`), box = el('div', 'jk-box'), from = doc.activeElement;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', label);
    back.append(box);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) { e.preventDefault(); closeLayer(); } });
    doc.body.append(back);
    layer = { back, box, from, key: null };
    return box;
  }
  function closeLayer(restore = true) {
    if (!layer) return;
    const { back, from } = layer;
    layer = null;
    back.remove();
    if (restore && from && from.isConnected && from.focus) from.focus({ preventScroll: true });
  }
  const flat = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
  function search(q) {
    const words = String(q).toLowerCase().split(/\s+/).filter(Boolean).map(flat);
    return commands.filter((c) => c.palette !== false && enabled(c) && words.every((w) => flat([c.label, c.description, ...(c.keywords || [])].join(' ')).includes(w)));
  }
  function openPalette() {
    if (inModal()) return;
    const box = openLayer('jk-palette', '명령 팔레트');
    const input = el('input', 'jk-input'), list = el('div', 'jk-list');
    input.type = 'text';
    input.placeholder = '기능 이름을 입력하세요';
    input.autocomplete = 'off';
    input.spellcheck = false;
    for (const [k, v] of Object.entries({ role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'jk-list', 'aria-autocomplete': 'list', 'aria-label': '기능 검색' })) input.setAttribute(k, v);
    list.id = 'jk-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', '실행할 수 있는 기능');
    box.append(input, list, el('p', 'jk-foot', '↑ ↓ 선택 · Enter 실행 · Esc 닫기'));
    let rows = [], at = 0;
    const mark = () => {
      rows.forEach((r, i) => r.node.setAttribute('aria-selected', String(i === at)));
      if (rows[at]) { input.setAttribute('aria-activedescendant', rows[at].node.id); rows[at].node.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
    };
    const go = (c) => { closeLayer(); run(c); };
    const draw = () => {
      list.replaceChildren();
      rows = [];
      at = 0;
      const found = search(input.value);
      for (const [scope, name] of [['common', '공통 기능'], ['app', opt.appName]]) {
        const part = found.filter((c) => c.scope === scope);
        if (!part.length) continue;
        const group = el('div', 'jk-group');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', name);
        group.append(el('div', 'jk-group-name', name));
        for (const c of part) {
          const node = el('div', 'jk-item'), text = el('span', 'jk-text');
          node.id = `jk-opt-${rows.length}`;
          node.dataset.command = c.commandId;
          node.setAttribute('role', 'option');
          if (c.accessibilityLabel) node.setAttribute('aria-label', c.accessibilityLabel);
          text.append(el('span', 'jk-label', c.label), el('span', 'jk-desc', c.description));
          node.append(text);
          if (keyFor(c)) node.append(el('kbd', 'jk-key', shown(keyFor(c))));
          const i = rows.length;
          node.addEventListener('pointermove', () => { if (at !== i) { at = i; mark(); } });
          node.addEventListener('click', () => go(c));
          group.append(node);
          rows.push({ node, c });
        }
        list.append(group);
      }
      if (!rows.length) list.append(el('p', 'jk-empty', '지금 화면에서 실행할 수 있는 기능이 없습니다.'));
      mark();
    };
    input.addEventListener('input', draw);
    layer.key = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (rows.length) { at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; mark(); } return true; }
      if (e.key === 'Enter') { if (rows[at] && !e.repeat) go(rows[at].c); return true; }
      return e.key === 'Tab';
    };
    draw();
    input.focus();
  }
  const groupsOf = () => [['공통 단축키', commands.filter((c) => c.scope === 'common')], [`${opt.appName} 단축키`, commands.filter((c) => c.scope === 'app')]];
  /** List of every shortcut with the person's settings. Used by the help layer and inside the app's own settings screen. */
  function renderSettings(host) {
    host.replaceChildren();
    host.classList.add('jk-settings');
    const note = el('p', 'jk-note', '');
    note.setAttribute('role', 'status');
    const label = el('label', 'jk-toggle'), box = el('input');
    box.type = 'checkbox';
    box.checked = cfg.hints;
    box.addEventListener('change', () => { setHints(box.checked); note.textContent = box.checked ? '단축키 안내를 켰습니다.' : '단축키 안내를 껐습니다.'; });
    label.append(box, el('span', '', `${IS_MAC ? '⌘' : 'Ctrl'} 키를 누르고 있으면 단축키 안내 표시`));
    host.append(label);
    for (const [name, list] of groupsOf()) {
      const rows = list.filter((c) => keyFor(c) || !c.native);
      if (!rows.length) continue;
      host.append(el('h4', 'jk-h', name));
      for (const c of rows) {
        const row = el('div', 'jk-row'), key = el('kbd', 'jk-key', keyFor(c) ? shown(keyFor(c)) : '팔레트');
        row.dataset.command = c.commandId;
        row.append(el('span', 'jk-label', c.label), key);
        if (c.native || c.fixed) row.append(el('span', 'jk-fixed', '고정'));
        else {
          const change = el('button', 'jk-change', '변경');
          change.type = 'button';
          change.setAttribute('aria-label', `${c.label} 단축키 변경`);
          change.addEventListener('click', () => {
            change.textContent = '키 입력…';
            note.textContent = `${c.label}: 새 키를 누르세요. Esc를 누르면 취소합니다.`;
            const end = (msg) => { capture = null; change.textContent = '변경'; note.textContent = msg; change.removeEventListener('blur', cancel); };
            const cancel = () => end('바꾸지 않았습니다.');
            change.addEventListener('blur', cancel);
            capture = (e) => {
              if (/^(Control|Alt|Shift|Meta)$/.test(e.key)) return;
              if (e.key === 'Escape') return cancel();
              const combo = comboOf(e), r = setKey(c.commandId, combo);
              if (!r.ok) { note.textContent = r.message; return; }
              key.textContent = shown(combo);
              end(`${c.label} 단축키를 ${shown(combo)} 로 바꿨습니다.`);
            };
          });
          row.append(change);
        }
        host.append(row);
      }
    }
    const back = el('button', 'jk-reset', '기본값으로 되돌리기');
    back.type = 'button';
    back.addEventListener('click', () => { reset(); renderSettings(host); host.querySelector('.jk-note').textContent = '기본값으로 되돌렸습니다.'; host.querySelector('.jk-reset').focus(); });
    host.append(note, back);
  }
  function openHelp() {
    if (inModal()) return;
    const box = openLayer('jk-help', '키보드 단축키'), head = el('div', 'jk-head'), close = el('button', 'jk-close', '닫기'), body = el('div', 'jk-body');
    close.type = 'button';
    close.addEventListener('click', () => closeLayer());
    head.append(el('h3', '', '키보드 단축키'), close);
    box.append(head, body);
    renderSettings(body);
    layer.key = (e) => {
      if (e.key !== 'Tab') return false;
      const f = [...box.querySelectorAll('button,input')], i = f.indexOf(doc.activeElement);
      f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length]?.focus();
      return true;
    };
    close.focus();
  }

  /* ---------- keyboard ---------- */
  let capture = null;
  const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  function onKeyDown(e) {
    if (e.isComposing || e.keyCode === 229) { spend(); return; }
    if (capture) { swallow(e); capture(e); return; }
    if (isHold(e) && !e.altKey && !e.shiftKey && !(IS_MAC ? e.ctrlKey : e.metaKey)) {
      if (!e.repeat && !layer && cfg.hints) { spent = false; stopHints(); holdTimer = win.setTimeout(() => { if (!spent) showHints(); }, HOLD_MS); }
      return;
    }
    const wasHint = !!hintLayer;
    spend();
    if (layer) {
      if (e.key === 'Escape') { swallow(e); closeLayer(); return; }
      if (layer.key && layer.key(e)) { swallow(e); return; }
      if (comboOf(e) === keyFor(commands.find((c) => c.commandId === 'common.palette') || {})) { swallow(e); closeLayer(); return; }
      e.stopImmediatePropagation(); // the screen behind never sees keys typed here
      return;
    }
    if (e.key === 'Escape' && wasHint) { swallow(e); return; }
    if (e.defaultPrevented || foreignModifier(e)) return;
    const combo = comboOf(e), c = commands.find((x) => !x.native && keyFor(x) === combo && enabled(x));
    if (!c) return;
    if (inModal() && !c.allowInModal) return;
    if (typing(e.target) || typing(doc.activeElement)) { if (!c.editableContext || (IS_MAC && e.altKey)) return; }
    swallow(e);
    if (!e.repeat) c.handler();
  }
  const onKeyUp = (e) => { if (isHold(e)) { spent = false; stopHints(); } };
  const onHidden = () => { spent = false; stopHints(); };
  /* The key is added to a button's tooltip and to aria-keyshortcuts when it is pointed at or focused. */
  function onPoint(e) {
    const at = e.target;
    if (!at || !at.closest) return;
    for (const c of commands) {
      const key = keyFor(c), t = key && targetOf(c);
      if (!t || !t.contains(at)) continue;
      const aria = (IS_MAC ? key.replace('Ctrl', 'Meta') : key.replace('Ctrl', 'Control'));
      if (t.getAttribute('aria-keyshortcuts') !== aria) t.setAttribute('aria-keyshortcuts', aria);
      const base = t.dataset.jkTitle ?? (t.title || c.label);
      if (/\((Ctrl|←|→|\?)/.test(base)) return;
      t.dataset.jkTitle = base;
      const next = `${base} (${compact(key)})`;
      if (t.title !== next) t.title = next;
      return;
    }
  }
  const on = [[win, 'keydown', onKeyDown, true], [win, 'keyup', onKeyUp, true], [win, 'blur', onHidden, false], [doc, 'visibilitychange', onHidden, false], [win, 'pointerdown', spend, true], [win, 'wheel', spend, { capture: true, passive: true }], [win, 'scroll', queueDraw, { capture: true, passive: true }], [win, 'resize', queueDraw, false], [doc, 'pointerover', onPoint, { passive: true }], [doc, 'focusin', onPoint, false]];
  for (const [t, k, f, o] of on) t.addEventListener(k, f, o);
  function destroy() { stopHints(); closeLayer(false); for (const [t, k, f, o] of on) t.removeEventListener(k, f, o); }

  return { commands, keyFor, shown, check, setKey, reset, setHints, reload: readCfg, settings: () => ({ hints: cfg.hints, keys: { ...cfg.keys } }), openPalette, openHelp, renderSettings, closeLayer, isOpen: () => !!layer, search, destroy };
}

export { createShortcuts };
