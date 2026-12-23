// The "Report a mistake" box. Sends only when somebody presses Send, only to the address in report_box.json.
(function () {
'use strict';
const C = window.REPORT_BOX, $ = id => document.getElementById('report-' + id);
const MAX = 2000, MIN_MS = 3000, WAIT_MS = 20000;
const box = document.getElementById('report'), form = box.querySelector('form');
const connected = C.enabled === true && !!C.endpoint && ['message', 'source', 'card', 'contact'].every(k => C.fields[k]);
const cards = new Map(window.WALL.nodes.map(n => [n.id, n.name]));
let opened = 0, sending = false;

for (const [id, name] of [...cards].sort((a, b) => a[1].localeCompare(b[1], 'en'))) $('card').append(new Option(name, id));
$('off').hidden = connected;
$('send').disabled = !connected;

function status(text, cls) { $('status').textContent = text; $('status').className = cls || ''; }
function complain(field, text) {
  const p = $(field + '-bad'); p.textContent = text; p.hidden = !text;
  if (text) $(field).setAttribute('aria-invalid', 'true'); else $(field).removeAttribute('aria-invalid');
  return !text;
}
function count() { const n = $('message').value.length; $('count').textContent = `${n} of ${MAX} characters`; }
function isWebLink(s) {
  if (!/^https?:\/\/\S+$/i.test(s)) return false;
  try { return /[^.]\.[^.]/.test(new URL(s).hostname); } catch { return false; }
}
function check() {
  const text = $('message').value, link = $('source').value.trim();
  const a = complain('message', !text.trim() ? 'Please write what is wrong or missing.' : text.length > MAX ? `Please shorten it to ${MAX} characters.` : '');
  const b = complain('source', !link ? 'Please add a link to the source.' : !isWebLink(link) ? 'This must be a full link that starts with http:// or https://' : '');
  if (!a) $('message').focus(); else if (!b) $('source').focus();
  return a && b;
}

window.openReport = id => { // id: the card it was opened from, or nothing
  if (id) $('card').value = id; else if (!$('message').value) $('card').value = '';
  if (!sending) status('');
  opened = performance.now(); count();
  box.showModal(); box.scrollTop = 0;
};

async function send() {
  const f = C.fields, id = $('card').value, body = new URLSearchParams();
  body.set(f.message, $('message').value);
  body.set(f.source, $('source').value.trim());
  body.set(f.card, id ? `${cards.get(id)} (${id})` : '');
  body.set(f.contact, $('contact').value.trim());
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT_MS);
  sending = true; $('fields').disabled = true; status('Sending...');
  try {
    // no-cors: the answer cannot be read. "Sent" means only that the request went out without an error.
    await fetch(C.endpoint, { method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', body, signal: stop.signal });
    form.reset(); count(); opened = performance.now();
    status('Sent, thank you.', 'sent');
  } catch {
    status('Sending failed. Your text is still here, please try again.', 'failed');
  } finally {
    clearTimeout(timer); sending = false; $('fields').disabled = false;
  }
}

form.addEventListener('submit', e => {
  e.preventDefault();
  if (!connected || sending) return;
  status('');
  if (!check()) return;
  if ($('website').value) { $('website').value = ''; return status('Not sent: a hidden field was filled in, as robots do. If you are a person, press Send again.', 'failed'); }
  if (performance.now() - opened < MIN_MS) return status('Not sent yet: that was very fast. Please wait three seconds and press Send again.', 'failed');
  send();
});
$('message').addEventListener('input', () => { count(); if ($('message').value.trim()) complain('message', ''); });
$('source').addEventListener('input', () => complain('source', ''));
$('open').onclick = () => window.openReport();
$('x').onclick = () => box.close(); // the text stays until it is sent or the page is left
})();
