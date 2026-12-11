/* "Ask Snacky Isle" floating chat (launcher + dialog, like the resume site's AskResume.vue). Only loaded when the
   site is built with a chat URL (tools/build_site.py). Sends the question (and this chat's last 3 question/answer
   pairs) to the chat Worker; keeps the chat in page memory only: no cookies, no storage. Answers are shown as
   plain text, never as HTML. */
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
  var logEl = root.querySelector('.ask-log');
  var errEl = root.querySelector('.ask-error');
  var suggest = root.querySelector('.ask-suggest');
  var form = root.querySelector('.ask-form');
  var input = root.querySelector('#ask-input');
  var sendBtn = root.querySelector('.ask-send');
  var chips = root.querySelectorAll('.ask-chip');
  var log = []; // { role: 'user' | 'assistant', content }
  var busy = false;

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
