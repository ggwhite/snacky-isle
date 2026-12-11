/* "Ask Snacky Isle" floating chat (launcher + dialog, like the resume site's AskResume.vue). Only loaded when the
   site is built with a chat URL (tools/build_site.py). Sends the question (and this chat's last 3 question/answer
   pairs) to the chat Worker; keeps the chat in page memory only: no cookies, no storage. Answers are shown as
   plain text, never as HTML. The dialog can be expanded, and on desktop drag-resized from its top-left grip; the
   size is kept in a variable for this tab only. */
(function () {
  var root = document.getElementById('ask');
  if (!root || !root.getAttribute('data-endpoint') || !window.fetch) return;

  var MAX = 500;         // the Worker rejects longer questions
  var TURNS = 6;         // and accepts at most 6 history turns (3 question/answer pairs, question first)
  var ANSWER_MAX = 1200; // with answers in history up to 1200 characters

  var endpoint = root.getAttribute('data-endpoint');
  var label = { user: root.getAttribute('data-you'), assistant: root.getAttribute('data-ai') };
  var launch = root.querySelector('.ask-launch');
  var panel = root.querySelector('.ask-panel');
  var closeBtn = root.querySelector('.ask-close');
  var sizeBtn = root.querySelector('.ask-size');
  var grip = root.querySelector('.ask-grip');
  var logEl = root.querySelector('.ask-log');
  var errEl = root.querySelector('.ask-error');
  var suggest = root.querySelector('.ask-suggest');
  var form = root.querySelector('.ask-form');
  var input = root.querySelector('#ask-input');
  var sendBtn = root.querySelector('.ask-send');
  var chips = root.querySelectorAll('.ask-chip');
  var log = []; // { role: 'user' | 'assistant', content }
  var busy = false;

  // size: expanded (big card / full screen on phones) or a drag-resized size, for this tab only (no storage)
  var MIN_W = 320, MIN_H = 360, GAP = 40, PHONE = 480;
  var expanded = false;
  var custom = null; // { w, h } in px, set by dragging the grip

  function clampSize(w, h) {
    return {
      w: Math.round(Math.min(Math.max(w, MIN_W), window.innerWidth - GAP)),
      h: Math.round(Math.min(Math.max(h, MIN_H), window.innerHeight - GAP)),
    };
  }
  function applySize() {
    panel.classList.toggle('is-expanded', expanded);
    sizeBtn.setAttribute('aria-pressed', expanded ? 'true' : 'false');
    sizeBtn.setAttribute('aria-label', sizeBtn.getAttribute(expanded ? 'data-shrink' : 'data-expand'));
    sizeBtn.firstChild.textContent = expanded ? '\u2921' : '\u2922'; // ⤡ shrink, ⤢ expand
    if (custom && !expanded && window.innerWidth > PHONE) {
      var c = clampSize(custom.w, custom.h);
      panel.style.width = c.w + 'px';
      panel.style.height = c.h + 'px';
      panel.style.maxHeight = 'none';
    } else {
      panel.style.width = panel.style.height = panel.style.maxHeight = '';
    }
  }

  // drag-resize from the top-left corner (the card is pinned bottom-right, so CSS resize cannot do it)
  var drag = null;
  grip.addEventListener('pointerdown', function (e) {
    if (expanded || window.innerWidth <= PHONE || e.button !== 0) return;
    var r = panel.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, id: e.pointerId };
    grip.setPointerCapture(e.pointerId);
    panel.classList.add('is-resizing');
    e.preventDefault();
  });
  grip.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    custom = clampSize(drag.w + (drag.x - e.clientX), drag.h + (drag.y - e.clientY));
    applySize();
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    panel.classList.remove('is-resizing');
  }
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);
  window.addEventListener('resize', function () { if (!panel.hidden) applySize(); });

  function show() {
    panel.hidden = false;
    launch.hidden = true;
    launch.setAttribute('aria-expanded', 'true');
    input.focus({ preventScroll: true });
  }
  function close() {
    if (panel.hidden) return;
    panel.hidden = true;
    launch.hidden = false;
    launch.setAttribute('aria-expanded', 'false');
    launch.focus({ preventScroll: true });
  }

  function bubble(role, text, extra) {
    var li = document.createElement('li');
    li.className = 'ask-msg ask-' + role + (extra ? ' ' + extra : '');
    var who = document.createElement('span');
    who.className = 'ask-who';
    who.textContent = label[role];
    var p = document.createElement('p');
    p.textContent = text;
    li.appendChild(who);
    li.appendChild(p);
    logEl.appendChild(li);
    logEl.scrollTop = logEl.scrollHeight;
    return li;
  }

  function setBusy(b) {
    busy = b;
    logEl.setAttribute('aria-busy', b ? 'true' : 'false');
    sendBtn.disabled = b || !input.value.trim();
    for (var i = 0; i < chips.length; i++) chips[i].disabled = b;
  }

  function send(text) {
    var question = (text || '').trim().slice(0, MAX);
    if (!question || busy) return;
    errEl.hidden = true;
    // the log is always question/answer pairs, so the last 6 turns start with a question
    var history = log.slice(-TURNS).map(function (m) {
      return { role: m.role, content: m.role === 'assistant' ? m.content.slice(0, ANSWER_MAX) : m.content };
    });
    suggest.hidden = true;
    var qEl = bubble('user', question);
    var wait = bubble('assistant', root.getAttribute('data-thinking'), 'ask-busy');
    input.value = '';
    setBusy(true);
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl && setTimeout(function () { ctl.abort(); }, 30000);
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question, history: history }),
      signal: ctl ? ctl.signal : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok || typeof body.answer !== 'string') throw new Error('chat failed');
        return body.answer;
      });
    }).then(function (answer) {
      wait.remove();
      log.push({ role: 'user', content: question }, { role: 'assistant', content: answer });
      bubble('assistant', answer);
    }).catch(function () {
      wait.remove();
      qEl.remove(); // drop the unanswered question so history stays question/answer pairs
      if (!log.length) suggest.hidden = false;
      input.value = question; // let the visitor send it again
      errEl.textContent = root.getAttribute('data-error');
      errEl.hidden = false;
    }).then(function () {
      if (timer) clearTimeout(timer);
      setBusy(false);
      if (!panel.hidden) input.focus({ preventScroll: true });
    });
  }

  launch.addEventListener('click', show);
  sizeBtn.addEventListener('click', function () { expanded = !expanded; applySize(); });
  closeBtn.addEventListener('click', close);
  // Esc closes the dialog wherever focus is on the page
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
  input.addEventListener('input', function () { sendBtn.disabled = busy || !input.value.trim(); });
  for (var i = 0; i < chips.length; i++) {
    chips[i].addEventListener('click', function (e) { send(e.currentTarget.textContent); });
  }
  sendBtn.disabled = true;
  root.hidden = false;
})();
