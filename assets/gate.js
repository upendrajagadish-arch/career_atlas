'use strict';
/* Landing gate: admin-approved accounts, and a 1-hour demo that signs itself out. */
const DEMO_MS = 60 * 60 * 1000;
const USERS_KEY = 'ca.users.v1';
const SESSION_KEY = 'ca.session.v1';
const ADMIN_EMAIL = 'admin@careeratlas.local';
const ADMIN_PASSWORD = 'CareerAtlas#2026';

const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } };
const writeJSON = (k, v) => localStorage.setItem(k, JSON.stringify(v));
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const users = () => readJSON(USERS_KEY, []);
const saveUsers = list => writeJSON(USERS_KEY, list);
const session = () => readJSON(SESSION_KEY, null);
const saveSession = s => s ? writeJSON(SESSION_KEY, s) : localStorage.removeItem(SESSION_KEY);

function showNote(text, bad) {
  const el = document.getElementById('gateNote');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text || '';
  el.classList.toggle('bad', !!bad);
}
function showPanel(name) {
  document.querySelectorAll('.gate-tab').forEach(b => b.classList.toggle('on', b.dataset.gateTab === name));
  document.querySelectorAll('.gate-form').forEach(f => { f.hidden = f.dataset.panel !== name; });
}

async function ensureAdmin() {
  const list = users();
  if (list.some(u => u.role === 'admin')) return;
  list.unshift({
    id: 'admin',
    name: 'Admin',
    email: ADMIN_EMAIL,
    pass: await sha256(ADMIN_PASSWORD),
    status: 'approved',
    role: 'admin',
  });
  saveUsers(list);
}

function openApp(s) {
  document.body.classList.add('authed');
  const gate = document.getElementById('gate');
  if (gate) gate.hidden = true;
  renderSession(s);
}
function closeApp(message) {
  document.body.classList.remove('authed');
  const gate = document.getElementById('gate');
  if (gate) gate.hidden = false;
  const slot = document.getElementById('sessionSlot');
  if (slot) { slot.hidden = true; slot.innerHTML = ''; }
  showNote(message || '', !!message);
  stopClock();
}

let clock = 0;
function stopClock() { if (clock) { clearInterval(clock); clock = 0; } }
function remain(s) { return s && s.kind === 'demo' ? s.expiresAt - Date.now() : Infinity; }
function clockText(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return [h, m, sec].map(n => String(n).padStart(2, '0')).join(':');
}
function renderSession(s) {
  const slot = document.getElementById('sessionSlot');
  if (!slot || !s) return;
  const admin = s.kind === 'user' && s.role === 'admin';
  const pending = users().filter(u => u.status === 'pending').length;
  slot.hidden = false;
  slot.innerHTML = s.kind === 'demo'
    ? `<span class="sess demo" title="Demo ends and signs out at zero"><b id="demoClock">${clockText(remain(s))}</b><small>demo left</small></span><button type="button" class="icon-btn" id="btnLogout">Sign out</button>`
    : `<span class="sess">${gateEsc(s.name)}</span>${admin ? `<button type="button" class="icon-btn" id="btnApprove">Approvals${pending ? ` <b class="badge">${pending}</b>` : ''}</button>` : ''}<button type="button" class="icon-btn" id="btnLogout">Sign out</button>`;
  document.getElementById('btnLogout').onclick = () => { saveSession(null); closeApp(s.kind === 'demo' ? 'Signed out of the demo.' : 'Signed out.'); };
  const ap = document.getElementById('btnApprove');
  if (ap) ap.onclick = openApprovals;
  stopClock();
  if (s.kind === 'demo') {
    clock = setInterval(() => {
      const left = remain(session());
      const el = document.getElementById('demoClock');
      if (el) el.textContent = clockText(left);
      if (left <= 0) endDemo();
    }, 250);
  }
}
function endDemo() {
  const s = session();
  if (!s || s.kind !== 'demo') return;
  if (s.expiresAt > Date.now()) return;
  saveSession(null);
  closeApp('The 1-hour demo has ended. You have been signed out.');
  showPanel('demo');
}
function gateEsc(v) {
  return String(v || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function openApprovals() {
  let box = document.getElementById('approveModal');
  if (!box) {
    box = document.createElement('div');
    box.id = 'approveModal';
    box.className = 'modal';
    box.innerHTML = '<div class="modal-card gate-approve" role="dialog" aria-modal="true"><header class="m-head"><div class="m-headl"><span class="pill">Admin</span><h2>Permit accounts</h2><p>Approve a request to allow a normal sign-in. Denied accounts stay closed.</p></div><button class="m-close" id="approveClose" aria-label="Close">✕</button></header><div class="m-body" id="approveBody"></div></div>';
    document.body.appendChild(box);
    box.addEventListener('click', e => { if (e.target === box) box.hidden = true; });
    box.querySelector('#approveClose').onclick = () => { box.hidden = true; };
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-approve]');
      if (!b) return;
      const [act, id] = b.dataset.approve.split(':');
      const list = users();
      const u = list.find(x => x.id === id);
      if (u && u.role !== 'admin') u.status = act === 'yes' ? 'approved' : 'denied';
      saveUsers(list);
      paintApprovals();
      const s = session();
      if (s) renderSession(s);
    });
  }
  box.hidden = false;
  paintApprovals();
}
function paintApprovals() {
  const body = document.getElementById('approveBody');
  if (!body) return;
  const list = users().filter(u => u.role !== 'admin');
  if (!list.length) { body.innerHTML = '<p class="muted">No access requests yet.</p>'; return; }
  body.innerHTML = `<div class="approve-list">${list.map(u => `<article class="approve-row"><div><b>${gateEsc(u.name)}</b><small>${gateEsc(u.email)}</small></div><span class="jb-tag">${gateEsc(u.status)}</span><div class="jb-act">${u.status === 'approved' ? '' : `<button type="button" class="chip-btn primary" data-approve="yes:${gateEsc(u.id)}">Permit</button>`}${u.status === 'denied' ? '' : `<button type="button" class="chip-btn" data-approve="no:${gateEsc(u.id)}">Deny</button>`}</div></article>`).join('')}</div>`;
}

async function boot() {
  await ensureAdmin();
  document.querySelectorAll('.gate-tab').forEach(b => b.addEventListener('click', () => { showNote(''); showPanel(b.dataset.gateTab); }));
  document.getElementById('gateSignin').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const email = String(fd.get('email') || '').trim().toLowerCase();
    const pass = await sha256(fd.get('password') || '');
    const u = users().find(x => x.email === email);
    if (!u || u.pass !== pass) { showNote('Email or password does not match.', true); return; }
    if (u.status === 'pending') { showNote('This account is waiting for an admin to permit it.', true); return; }
    if (u.status === 'denied') { showNote('An admin denied this account.', true); return; }
    const s = { kind: 'user', id: u.id, name: u.name, email: u.email, role: u.role, startedAt: Date.now() };
    saveSession(s);
    showNote('');
    openApp(s);
  });
  document.getElementById('gateRequest').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const email = String(fd.get('email') || '').trim().toLowerCase();
    const name = String(fd.get('name') || '').trim();
    if (users().some(u => u.email === email)) { showNote('That email already has a request or an account.', true); return; }
    const list = users();
    list.push({ id: 'u' + Date.now().toString(36), name, email, pass: await sha256(fd.get('password') || ''), status: 'pending', role: 'user' });
    saveUsers(list);
    e.target.reset();
    showPanel('signin');
    showNote('Request sent. Sign in after an admin permits this account.');
  });
  document.getElementById('gateDemo').addEventListener('submit', e => {
    e.preventDefault();
    const now = Date.now();
    const s = { kind: 'demo', name: 'Demo', startedAt: now, expiresAt: now + DEMO_MS };
    saveSession(s);
    showNote('');
    openApp(s);
  });

  const s = session();
  if (s && s.kind === 'demo' && s.expiresAt <= Date.now()) {
    saveSession(null);
    closeApp('The 1-hour demo has ended. You have been signed out.');
    showPanel('demo');
    return;
  }
  if (s && (s.kind === 'user' || s.kind === 'demo')) openApp(s);
  else closeApp('');
  document.addEventListener('visibilitychange', () => { if (!document.hidden) endDemo(); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
