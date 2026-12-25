'use strict';
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const icon = id => { const t = document.createElement('template'); t.innerHTML = `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`; return t.content.firstChild; };

const FONTS = { sans: ['Sans', 'var(--sans)'], serif: ['Serif', '"Noto Serif TC","Songti TC",serif'], kai: ['Brush', '"LXGW WenKai TC","Kaiti TC",serif'], round: ['Round', '"Chiron GoRound TC",ui-rounded,var(--sans)'] };
const SIZES = { s: ['Small', 15], m: ['Medium', 18], l: ['Large', 22], xl: ['XL', 28] };
const COLORS = { ink: ['Black', '#222222'], gray: ['Gray', '#6A6862'], blue: ['Blue', '#1B72D0'], green: ['Green', '#2F6B47'], red: ['Red', '#B3402E'], purple: ['Purple', '#70458A'] };
const own = (o, k, d) => Object.hasOwn(o, k) ? o[k] : o[d];
const css = s => ({ fontFamily: own(FONTS, s?.font, 'sans')[1], fontSize: own(SIZES, s?.size, 'm')[1] + 'px', color: own(COLORS, s?.color, 'ink')[1] });

/* ---------- storage ---------- */
let db;
const openDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('quick-note', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('items', { keyPath: 'id' }); r.result.createObjectStore('media', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
// Runs fn inside one transaction and resolves only when it has committed.
const tx = (mode, fn) => new Promise((ok, no) => {
  const t = db.transaction(['items', 'media'], mode);
  const r = fn(t.objectStore('items'), t.objectStore('media'));
  t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error);
});
const prefs = Object.assign({ tab: 'todo', lang: 'zh-TW', style: { font: 'sans', size: 'm', color: 'ink' }, backup: 0 }, JSON.parse(localStorage.getItem('prefs') || '{}'));
const savePrefs = () => localStorage.setItem('prefs', JSON.stringify(prefs));

/* ---------- theme: two colours in, readable shades out ---------- */
const MILK = '#E9E6DD';
const THEMES = { sakura: ['Sakura', '#F4B8C6', '#8F3F58'], chick: ['Chick', '#FBE9A9', '#6E4F0A'], sky: ['Baby blue', '#B9DCF2', '#2E5C78'], grass: ['Grass', '#CFE3A8', '#47601F'] };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((n, i) => Math.round(n + (y[i] - n) * t).toString(16).padStart(2, '0')).join(''); };
const lum = h => { const c = rgb(h).map(n => (n /= 255) <= .03928 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const shift = (c, to, ok) => { let r = c; for (let t = .02; !ok(r) && t <= 1; t += .02) r = mix(c, to, t); return r; };
function shades(fill, base, deep = fill) {
  const bar = shift(base, '#ffffff', c => contrast(c, '#5B5953') >= 4.5);
  const bg = bar === MILK ? '#FAF9F6' : mix(bar, '#ffffff', .8), tint = mix(fill, bg, .72);
  const accent = shift(deep, '#000000', c => Math.min(contrast(c, bg), contrast(c, tint)) >= 4.5);
  const on = contrast('#ffffff', fill) >= 4.5 ? '#ffffff' : shift(accent, '#000000', c => contrast(c, fill) >= 4.5);
  return { bar, bg, tint, accent, on, fill, edge: mix(fill, '#000000', .16) };
}
const isHex = c => /^#[0-9a-f]{6}$/i.test(c || '');
function customColors() { const c = prefs.custom || {}; return [isHex(c.fill) ? c.fill : THEMES.sakura[1], isHex(c.base) ? c.base : MILK]; }
function applyTheme() {
  const t = Object.hasOwn(THEMES, prefs.theme) ? THEMES[prefs.theme] : prefs.theme === 'custom' ? null : THEMES.sakura;
  const s = t ? shades(t[1], MILK, t[2]) : shades(...customColors());
  for (const [k, c] of Object.entries(s)) document.documentElement.style.setProperty('--' + k, c);
  $('meta[name=theme-color]').content = s.bar;
}
applyTheme();
function themeControls() {
  const now = prefs.theme === 'custom' || Object.hasOwn(THEMES, prefs.theme) ? prefs.theme : 'sakura', [fill, base] = customColors();
  $('#t-list').replaceChildren(...[...Object.entries(THEMES).map(([k, t]) => [k, t[0], t[1], MILK]), ['custom', 'Custom', fill, base]].map(([k, name, c, b]) => {
    const n = document.createElement('button');
    n.textContent = name; n.style.setProperty('--c', c); n.style.setProperty('--b', b); n.setAttribute('aria-pressed', k === now);
    n.onclick = () => { prefs.theme = k; savePrefs(); applyTheme(); themeControls(); $('#t-list [aria-pressed=true]').focus({ focusVisible: false }); };
    return n;
  }));
  $('#t-custom').hidden = now !== 'custom'; $('#t-fill').value = fill; $('#t-base').value = base;
}
$('#t-fill').oninput = $('#t-base').oninput = () => {
  prefs.custom = { fill: $('#t-fill').value, base: $('#t-base').value }; savePrefs(); applyTheme();
  const n = $('#t-list').lastElementChild; n.style.setProperty('--c', prefs.custom.fill); n.style.setProperty('--b', prefs.custom.base);
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let items = [];
const active = cat => items.filter(i => i.status === 'active' && i.cat === cat).sort((a, b) => b.order - a.order);
const failed = e => { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'Not saved. Your phone is out of space' : 'Not saved. Please try again'); };
const save = async (...list) => { try { await tx('readwrite', s => { list.forEach(i => s.put(i)); }); return true; } catch (e) { failed(e); return false; } };
const purge = i => tx('readwrite', (s, m) => { s.delete(i.id); i.media.forEach(x => m.delete(x.id)); }).then(() => { items = items.filter(x => x !== i); }).catch(failed);

async function addItem({ text = '', url = '', files = [] }) {
  const media = [], blobs = [];
  for (const f of files) {
    const id = uid();
    media.push({ id, kind: f.kind, thumb: await makeThumb(f), secs: f.secs || 0 });
    blobs.push({ id, blob: f.blob });
  }
  const it = { id: uid(), cat: prefs.tab, text, url, media, style: { ...prefs.style }, qty: '', shop: '', status: 'active', created: Date.now(), done: 0, order: Math.max(0, ...items.map(i => i.order)) + 1 };
  try { await tx('readwrite', (s, m) => { s.put(it); blobs.forEach(b => m.put(b)); }); }
  catch (e) { failed(e); return false; }
  items.push(it); render(); $('#scroll').scrollTop = 0;
  navigator.storage?.persist?.().catch(() => {});
  return true;
}

/* ---------- thumbnails ---------- */
function shrink(src, w, h, type = 'image/jpeg', max = 420) {
  const k = Math.min(1, max / Math.max(w, h)), c = el('canvas');
  c.width = Math.max(1, w * k); c.height = Math.max(1, h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL(type, .8);
}
async function makeThumb({ kind, blob }) {
  if (kind === 'audio') return '';
  const url = URL.createObjectURL(blob);
  try {
    if (kind === 'video') return await new Promise(ok => {
      const v = el('video'); v.muted = v.playsInline = true; v.preload = 'auto';
      const stop = r => { clearTimeout(t); ok(r); }, t = setTimeout(() => stop(''), 4000);
      v.onloadeddata = () => { v.currentTime = Math.min(.1, v.duration || 0); };
      v.onseeked = () => { try { stop(shrink(v, v.videoWidth, v.videoHeight)); } catch { stop(''); } };
      v.onerror = () => stop(''); v.src = url; v.load();
    });
    const i = new Image(); i.src = url; await i.decode();
    return shrink(i, i.naturalWidth, i.naturalHeight, kind === 'ink' ? 'image/png' : 'image/jpeg', kind === 'ink' ? 700 : 420);
  } catch { return ''; } finally { URL.revokeObjectURL(url); }
}

/* ---------- list ---------- */
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x : null; } catch { return null; } };
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function when(t) {
  const d = new Date(t), m = (Date.now() - t) / 60000;
  if (m < 1) return 'Just now';
  if (m < 60) return `${Math.floor(m)} min ago`;
  const hm = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (d.toDateString() === new Date().toDateString()) return `Today ${hm}`;
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${hm}`;
}
function linkEl(url) {
  const u = safeUrl(url); if (!u) return null;
  const a = el('a', 'href'); a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.draggable = false;
  a.append(icon('link'), el('span', '', u.hostname.replace(/^www\./, '') + (u.pathname === '/' ? '' : decodeSafe(u.pathname))));
  return a;
}
const decodeSafe = s => { try { return decodeURIComponent(s); } catch { return s; } };
function content(it) {
  const box = el('div', 'main');
  if (it.text) { const t = el('div', 'text', it.text); Object.assign(t.style, css(it.style)); box.append(t); }
  if (it.media.length) {
    const row = el('div', 'thumbs');
    for (const m of it.media) {
      const t = el('div', 'thumb ' + m.kind);
      if (/^data:image\//.test(m.thumb)) { const i = el('img'); i.src = m.thumb; i.alt = { ink: 'Handwriting', photo: 'Photo', video: 'Video' }[m.kind]; i.draggable = false; t.append(i); }
      if (m.kind === 'video' || m.kind === 'audio') t.append(icon('play'));
      if (m.kind === 'audio') t.append('Audio ' + mmss(m.secs));
      row.append(t);
    }
    box.append(row);
  }
  const a = linkEl(it.url); if (a) box.append(a);
  box.append(el('div', 'meta', [it.cat === 'buy' && it.qty, it.cat === 'buy' && it.shop, when(it.status === 'archived' ? it.done : it.created)].filter(Boolean).join(' · ')));
  return box;
}
function render() {
  document.querySelectorAll('[data-tab]').forEach(b => {
    b.setAttribute('aria-pressed', b.dataset.tab === prefs.tab);
    b.querySelector('span').textContent = active(b.dataset.tab).length || '';
  });
  $('#draft').placeholder = prefs.tab === 'buy' ? 'What do you need?' : 'What\'s on your mind?';
  const list = active(prefs.tab);
  $('#empty').hidden = list.length > 0;
  $('#empty').textContent = prefs.tab === 'buy' ? 'Nothing to buy yet.\nAdd something below.' : 'No notes yet.\nAdd a thought below.';
  $('#list').replaceChildren(...list.map(it => {
    const li = el('li', 'item'); li.dataset.id = it.id;
    const face = el('div', 'face'); face.tabIndex = 0;
    const tick = el('button', 'tick'); tick.ariaLabel = 'Select'; tick.setAttribute('role', 'checkbox'); tick.append(icon('check'));
    tick.onclick = () => { picked.has(it.id) ? picked.delete(it.id) : picked.add(it.id); draft.blur(); showPicked(); };
    face.append(tick, content(it));
    face.onkeydown = e => { if (e.key === 'Enter' && e.target === face) { e.preventDefault(); openEdit(it); } };
    li.append(el('div', 'under'), face);
    return li;
  }));
  showPicked();
}

/* ---------- select ---------- */
const picked = new Set();
const pickedItems = () => active(prefs.tab).filter(i => picked.has(i.id));
function showPicked() {
  const n = pickedItems().length;
  document.querySelectorAll('#list .item').forEach(li => { const on = picked.has(li.dataset.id); li.classList.toggle('on', on); li.querySelector('.tick').setAttribute('aria-checked', on); });
  $('#picked').hidden = !n; $('#app footer').hidden = !!n; $('#p-count').textContent = `${n} selected`;
}
$('#p-cancel').onclick = () => { picked.clear(); showPicked(); };
$('#p-delete').onclick = () => finish(pickedItems(), 'deleted');
$('#p-archive').onclick = () => finish(pickedItems(), 'archived');

/* ---------- finish / delete / undo ---------- */
let toastTimer, pending;
function toast(text, undo) {
  clearTimeout(toastTimer); pending?.(); pending = null;
  const t = $('#toast'); t.firstElementChild.textContent = text[0].toUpperCase() + text.slice(1); t.lastElementChild.hidden = !undo;
  t.lastElementChild.onclick = () => { clearTimeout(toastTimer); pending = null; t.hidden = true; undo(); };
  t.hidden = false;
  toastTimer = setTimeout(() => { t.hidden = true; pending?.(); pending = null; }, 5000);
}
async function finish(what, status) {
  const list = [what].flat(), before = list.map(i => ({ status: i.status, done: i.done }));
  if (!list.length) return;
  const back = () => list.forEach((i, n) => Object.assign(i, before[n]));
  list.forEach(i => { i.status = status; i.done = Date.now(); });
  if (!await save(...list)) { back(); render(); return; }
  list.forEach(i => picked.delete(i.id)); render();
  toast((list.length > 1 ? list.length + ' items ' : '') + (status === 'archived' ? 'archived' : 'deleted'), async () => { back(); await save(...list); render(); renderArchive(); });
  // Deleted items stay in storage, marked, until the undo window has passed; leftovers are cleared at next start.
  if (status === 'deleted') pending = () => list.forEach(purge);
}

/* ---------- swipe, long-press sort, tap ---------- */
let g = null, swallow = false;
const listEl = $('#list'), scroller = $('#scroll');
listEl.addEventListener('pointerdown', e => {
  if (g || !e.isPrimary || e.button) return;
  const li = e.target.closest('.item'); if (!li) return;
  swallow = false;
  g = { id: e.pointerId, li, face: li.querySelector('.face'), x: e.clientX, y: e.clientY, cy: e.clientY, dx: 0, mode: '', target: e.target, t: e.timeStamp };
  g.timer = setTimeout(startDrag, 380);
});
window.addEventListener('pointermove', e => {
  if (!g || e.pointerId !== g.id) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y; g.cy = e.clientY;
  if (!g.mode) {
    if (Math.hypot(dx, dy) < 9) return;
    clearTimeout(g.timer);
    if (Math.abs(dx) <= Math.abs(dy)) { swallow = true; g = null; return; }
    g.mode = 'swipe'; swallow = true;
    try { g.li.setPointerCapture(g.id); } catch {}
  }
  if (g.mode === 'swipe') {
    g.dx = dx; g.face.style.transform = `translateX(${dx}px)`;
    g.li.classList.toggle('right', dx > 0); g.li.classList.toggle('left', dx < 0);
    g.li.firstChild.textContent = dx > 0 ? 'Archive' : 'Delete';
  } else moveDrag();
});
function endGesture(e) {
  if (!g || e.pointerId !== g.id) return;
  const s = g; g = null; clearTimeout(s.timer);
  const it = items.find(i => i.id === s.li.dataset.id);
  if (s.mode === 'drag') return endDrag(s);
  if (s.mode === 'swipe') {
    const w = s.li.offsetWidth, fast = Math.abs(s.dx) / (e.timeStamp - s.t) > .6 && Math.abs(s.dx) > 50;
    const go = e.type === 'pointerup' && (Math.abs(s.dx) > w * .32 || fast);
    s.li.classList.add('snap'); s.face.style.transform = go ? `translateX(${Math.sign(s.dx) * w}px)` : '';
    setTimeout(() => go ? finish(it, s.dx > 0 ? 'archived' : 'deleted') : s.li.classList.remove('snap', 'left', 'right'), 200);
  } else if (e.type === 'pointerup' && !s.target.closest('a,button')) { swallow = true; openEdit(it); }
}
window.addEventListener('pointerup', endGesture);
window.addEventListener('pointercancel', endGesture);
listEl.addEventListener('click', e => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false; } }, true);
listEl.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (g?.mode) e.preventDefault(); }, { passive: false });

function startDrag() {
  if (!g) return;
  g.mode = 'drag'; swallow = true; g.top = g.li.offsetTop; g.scroll = scroller.scrollTop;
  g.li.classList.add('drag'); navigator.vibrate?.(10);
  try { g.li.setPointerCapture(g.id); } catch {}
  const tick = () => {
    if (g?.mode !== 'drag') return;
    const r = scroller.getBoundingClientRect(), up = r.top + 60 - g.cy, dn = g.cy - r.bottom + 60;
    if (up > 0) scroller.scrollTop -= Math.min(12, up / 4); else if (dn > 0) scroller.scrollTop += Math.min(12, dn / 4);
    if (up > 0 || dn > 0) moveDrag();
    requestAnimationFrame(tick);
  };
  tick();
}
// Neighbours are moved around the held row, so the touched element never leaves the DOM (iOS would end the touch).
function moveDrag() {
  const { li } = g, pos = () => g.top + g.cy - g.y + scroller.scrollTop - g.scroll;
  let n;
  while ((n = li.previousElementSibling) && pos() < n.offsetTop + n.offsetHeight / 2) li.after(n);
  while ((n = li.nextElementSibling) && pos() + li.offsetHeight > n.offsetTop + n.offsetHeight / 2) li.before(n);
  li.style.transform = `translateY(${pos() - li.offsetTop}px)`;
}
async function endDrag(s) {
  const ids = [...listEl.children].map(l => l.dataset.id), list = ids.map(id => items.find(i => i.id === id));
  const orders = list.map(i => i.order).sort((a, b) => b - a);
  list.forEach((i, n) => { i.order = orders[n]; });
  await save(...list); render();
}

/* ---------- compose ---------- */
const draft = $('#draft');
draft.value = localStorage.getItem('draft') || '';
function grow() {
  draft.style.height = 'auto'; draft.style.height = draft.scrollHeight + 'px';
  $('#add').disabled = !draft.value.trim(); localStorage.setItem('draft', draft.value);
}
// The box is emptied before saving so the next note can be typed at once; a failed save puts the words back.
async function withDraft(add) {
  const was = draft.value; draft.value = ''; grow();
  if (await add(was.trim())) return true;
  draft.value = [was, draft.value].filter(Boolean).join('\n'); grow(); return false;
}
// A note that is only a URL, or contains one, gets a tappable link.
function splitUrl(raw) {
  const m = raw.match(/https?:\/\/[^\s<>"'，。、）」]+/i);
  if (!m || !safeUrl(m[0])) return { text: raw, url: '' };
  return { text: raw.replace(m[0], '').trim(), url: m[0] };
}
const submit = () => { if (draft.value.trim()) withDraft(raw => addItem(splitUrl(raw))); };
draft.oninput = grow;
draft.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); submit(); } };
$('#composer').onsubmit = e => { e.preventDefault(); submit(); };
$('#add').onpointerdown = e => e.preventDefault(); // keep the keyboard open for the next note
// Whatever is already typed becomes the caption of the photo, drawing or recording.
const addWithDraft = files => withDraft(raw => addItem({ ...splitUrl(raw), files }));
// The tool in use is lifted and blue until its screen closes, the photo is in, or typing stops.
let tool = '';
function setTool(k) { tool = k; document.querySelectorAll('[data-new]').forEach(b => b.setAttribute('aria-pressed', b.dataset.new === k)); }
const endTool = () => setTool(document.activeElement === draft ? 'type' : '');
draft.addEventListener('focus', () => setTool('type'));
draft.addEventListener('blur', () => { if (tool === 'type') setTool(''); });
for (const d of ['ink', 'voice', 'link']) $('#d-' + d).addEventListener('close', endTool);
document.addEventListener('pointerdown', e => { if (['photo', 'video', 'library'].includes(tool) && !e.target.closest('.tools')) endTool(); });
document.querySelectorAll('[data-new]').forEach(b => b.onclick = () => {
  const k = b.dataset.new; if (k !== 'type') draft.blur(); setTool(k);
  if (k === 'type') draft.focus(); else if (k === 'ink') openInk(); else if (k === 'voice') openVoice(); else if (k === 'link') openLink(); else $('#f-' + k).click();
});
for (const k of ['photo', 'video', 'library']) $('#f-' + k).onchange = async e => {
  const files = [...e.target.files].map(f => ({ kind: f.type.startsWith('video') ? 'video' : 'photo', blob: f }));
  e.target.value = '';
  if (files.length) await addWithDraft(files);
  if (tool === k) endTool();
};
for (const k of ['photo', 'video', 'library']) $('#f-' + k).addEventListener('cancel', endTool);
setTool('');
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { prefs.tab = b.dataset.tab; picked.clear(); savePrefs(); render(); scroller.scrollTop = 0; });

/* ---------- shared controls ---------- */
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
const press = (box, v) => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
function styleControls(box, style, changed) {
  box.replaceChildren();
  for (const [key, title, set] of [['font', 'Font', FONTS], ['size', 'Size', SIZES], ['color', 'Color', COLORS]]) {
    const wrap = el('div'), row = el('div', key === 'color' ? 'swatches' : 'seg');
    for (const [v, [name, val]] of Object.entries(set)) {
      const b = el('button', '', key === 'color' ? null : name); b.dataset.v = v;
      if (key === 'color') { b.ariaLabel = name; b.style.setProperty('--c', val); }
      if (key === 'font') b.style.fontFamily = val;
      b.onclick = () => { style[key] = v; press(row, v); changed(); };
      row.append(b);
    }
    press(row, style[key]); wrap.append(el('h3', '', title), row); box.append(wrap);
  }
}

/* ---------- edit ---------- */
let cur, urls = [];
const getBlob = async id => (await tx('readonly', (s, m) => m.get(id)))?.blob;
async function openEdit(it) {
  cur = it;
  const t = $('#e-text'); t.value = it.text;
  const paint = () => { Object.assign(t.style, css(it.style)); t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
  $('#e-qty').value = it.qty; $('#e-shop').value = it.shop;
  $('#e-buy').hidden = it.cat !== 'buy'; press($('#e-cat'), it.cat);
  $('#e-link').replaceChildren(...[linkEl(it.url)].filter(Boolean));
  styleControls($('#e-style'), it.style, paint);
  $('#e-media').replaceChildren(); $('#d-edit').showModal(); paint(); t.oninput = paint;
  for (const m of it.media) {
    const blob = await getBlob(m.id).catch(() => null);
    if (cur !== it) return;
    if (!blob) { $('#e-media').append(el('p', 'note', 'This file can\'t be opened')); continue; }
    const u = URL.createObjectURL(blob); urls.push(u);
    const n = el(m.kind === 'video' || m.kind === 'audio' ? m.kind : 'img');
    if (n.tagName === 'IMG') n.alt = m.kind === 'ink' ? 'Handwriting' : 'Photo'; else { n.controls = true; n.playsInline = true; n.preload = 'metadata'; }
    n.src = u; $('#e-media').append(n);
  }
}
function commitEdit() {
  if (!cur) return;
  cur.text = $('#e-text').value.trim(); cur.qty = $('#e-qty').value.trim(); cur.shop = $('#e-shop').value.trim();
  return save(cur);
}
$('#d-edit').addEventListener('close', async () => {
  const it = cur; const p = commitEdit(); cur = null;
  $('#e-media').replaceChildren(); urls.forEach(URL.revokeObjectURL); urls = [];
  await p; render();
  if (it && it.status === 'active' && !it.text && !it.url && !it.media.length) finish(it, 'deleted');
});
$('#e-cat').onclick = e => { const v = e.target.dataset.v; if (v) { cur.cat = v; press($('#e-cat'), v); $('#e-buy').hidden = v !== 'buy'; } };
$('#e-top').onclick = () => { cur.order = Math.max(...items.map(i => i.order)) + 1; $('#d-edit').close(); scroller.scrollTop = 0; };
const editFinish = status => async () => { const it = cur; await commitEdit(); cur = null; $('#d-edit').close(); finish(it, status); };
$('#e-archive').onclick = editFinish('archived');
$('#e-delete').onclick = editFinish('deleted');

/* ---------- handwriting ---------- */
const cv = $('#k-canvas'), cx = cv.getContext('2d');
let strokes = [], stroke = null, inkColor = 'ink', inkW = 6;
for (const [v, [name, c]] of Object.entries(COLORS)) if (['ink', 'blue', 'green', 'red'].includes(v)) {
  const b = el('button'); b.dataset.v = v; b.ariaLabel = name; b.style.setProperty('--c', c);
  b.onclick = () => { inkColor = v; press($('#k-colors'), v); }; $('#k-colors').append(b);
}
press($('#k-colors'), inkColor);
function drawStroke(c, s) {
  const p = s.pts; c.strokeStyle = c.fillStyle = s.color; c.lineWidth = s.w; c.lineCap = c.lineJoin = 'round'; c.beginPath();
  if (p.length === 1) { c.arc(p[0][0], p[0][1], s.w / 2, 0, 7); c.fill(); return; }
  c.moveTo(...p[0]);
  for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
  c.lineTo(...p.at(-1)); c.stroke();
}
function redraw() {
  const d = devicePixelRatio || 1, r = cv.getBoundingClientRect();
  if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
  cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, r.width, r.height);
  strokes.forEach(s => drawStroke(cx, s));
  inkButtons();
}
function inkButtons() { $('#k-save').disabled = $('#k-undo').disabled = $('#k-clear').disabled = !strokes.length; }
function openInk() { strokes = []; stroke = null; $('#d-ink').showModal(); redraw(); }
// While drawing, only the newest piece of the line is painted, so long notes stay as quick as short ones.
function inkTo(x, y, last) {
  const p = stroke.pts, a = p.at(-1);
  if (Math.hypot(x - a[0], y - a[1]) < (last ? .5 : 2)) return;
  p.push(last ? [x, y] : [a[0] + (x - a[0]) * .7, a[1] + (y - a[1]) * .7]); // a light pull evens out finger wobble
  const n = p.length, b = p[n - 1], from = n > 2 ? [(p[n - 3][0] + a[0]) / 2, (p[n - 3][1] + a[1]) / 2] : a;
  cx.strokeStyle = stroke.color; cx.lineWidth = stroke.w; cx.lineCap = cx.lineJoin = 'round';
  cx.beginPath(); cx.moveTo(...from); cx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  if (last) cx.lineTo(...b);
  cx.stroke();
}
cv.onpointerdown = e => {
  if (stroke) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {}
  const r = cv.getBoundingClientRect();
  stroke = { id: e.pointerId, box: r, color: COLORS[inkColor][1], w: inkW, pts: [[e.clientX - r.left, e.clientY - r.top]] };
  strokes.push(stroke); drawStroke(cx, stroke); inkButtons();
};
cv.onpointermove = e => {
  if (!stroke || e.pointerId !== stroke.id) return;
  const more = e.getCoalescedEvents?.() || [];
  for (const p of more.length ? more : [e]) inkTo(p.clientX - stroke.box.left, p.clientY - stroke.box.top);
};
cv.onpointerup = cv.onpointercancel = e => {
  if (e.pointerId !== stroke?.id) return;
  if (e.type === 'pointerup') inkTo(e.clientX - stroke.box.left, e.clientY - stroke.box.top, true);
  stroke = null; redraw();
};
cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); // no magnifier or text selection on iPhone
$('#k-undo').onclick = () => { strokes.pop(); redraw(); };
$('#k-clear').onclick = () => { strokes = []; redraw(); };
press($('#k-width'), String(inkW));
$('#k-width').onclick = e => { const v = e.target.dataset.v; if (v) { inkW = +v; press($('#k-width'), v); } };
$('#k-save').onclick = async () => {
  const xs = strokes.flatMap(s => s.pts.map(p => p[0])), ys = strokes.flatMap(s => s.pts.map(p => p[1])), pad = 12;
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad, w = Math.max(...xs) - x + pad, h = Math.max(...ys) - y + pad;
  const out = el('canvas'); out.width = Math.ceil(w * 2); out.height = Math.ceil(h * 2);
  const c = out.getContext('2d'); c.scale(2, 2); c.translate(-x, -y); strokes.forEach(s => drawStroke(c, s));
  const blob = await new Promise(r => out.toBlob(r, 'image/png'));
  if (await addWithDraft([{ kind: 'ink', blob }])) $('#d-ink').close();
};

/* ---------- voice ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let v = null;
function openVoice() { $('#d-voice').showModal(); setVoice(SR ? 'text' : 'audio'); }
function stopVoice() {
  const s = v; v = null; if (!s) return;
  clearInterval(s.timer); clearTimeout(s.wait); s.dead = true;
  try { s.sr?.abort(); } catch {}
  if (s.rec && s.rec.state !== 'inactive') s.rec.stop();
  s.stream?.getTracks().forEach(t => t.stop());
}
$('#d-voice').addEventListener('close', stopVoice);
async function setVoice(mode, why = '') {
  stopVoice();
  const s = v = { mode, start: 0, chunks: [] };
  press($('#v-mode'), mode); $('#v-mode').hidden = !SR;
  const box = $('#v-text'), hint = $('#v-hint');
  box.hidden = mode !== 'text'; $('#v-time').hidden = mode !== 'audio'; $('#v-time').textContent = '0:00';
  $('#v-save').disabled = mode === 'audio'; hint.textContent = why;
  if (mode === 'text') {
    box.value = '';
    const r = s.sr = new SR(); r.lang = prefs.lang; r.interimResults = r.continuous = true;
    r.onresult = e => { if (s.dead) return; clearTimeout(s.wait); hint.textContent = ''; box.value = [...e.results].map(x => x[0].transcript).join(''); };
    r.onerror = e => { if (!s.dead && e.error !== 'aborted' && e.error !== 'no-speech') setVoice('audio', 'Speech to text isn\'t available now. Recording audio instead.'); };
    r.onend = () => { if (!s.dead) hint.textContent = box.value ? 'You can edit the text.' : 'Nothing heard. Tap “Speech to text” to try again.'; };
    s.wait = setTimeout(() => { hint.textContent = 'Not working? Try “Record audio”, or the mic on your keyboard.'; }, 6000);
    try { r.start(); } catch { setVoice('audio', 'Speech to text isn\'t available now. Recording audio instead.'); }
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (s.dead) { stream.getTracks().forEach(t => t.stop()); return; }
    s.stream = stream; s.rec = new MediaRecorder(stream);
    s.rec.ondataavailable = e => { if (e.data.size) s.chunks.push(e.data); };
    s.rec.start(); s.start = Date.now(); $('#v-save').disabled = false;
    s.timer = setInterval(() => { $('#v-time').textContent = mmss((Date.now() - s.start) / 1000); }, 250);
  } catch { if (!s.dead) hint.textContent = 'Microphone is off. Allow it in iPhone Settings, then try again.'; }
}
$('#v-mode').onclick = e => { if (e.target.dataset.v) setVoice(e.target.dataset.v); };
$('#v-save').onclick = async () => {
  const s = v; if (!s) return;
  if (s.mode === 'text') {
    const said = $('#v-text').value.trim(); if (!said) { $('#v-hint').textContent = 'No text yet.'; return; }
    if (await withDraft(raw => addItem(splitUrl([raw, said].filter(Boolean).join('\n'))))) $('#d-voice').close();
    return;
  }
  $('#v-save').disabled = true; clearInterval(s.timer);
  const secs = (Date.now() - s.start) / 1000;
  if (s.rec.state !== 'inactive') await new Promise(r => { s.rec.onstop = r; s.rec.stop(); });
  if (await addWithDraft([{ kind: 'audio', secs, blob: new Blob(s.chunks, { type: s.rec.mimeType || 'audio/mp4' }) }])) $('#d-voice').close();
  else $('#v-save').disabled = false;
};

/* ---------- link ---------- */
async function openLink() {
  $('#l-url').value = $('#l-note').value = $('#l-err').textContent = '';
  const clip = navigator.clipboard?.readText?.(); // must start inside the tap; iPhone shows its own "Paste" bubble
  $('#d-link').showModal();
  try { const t = (await clip || '').trim(); if (/^https?:\/\/\S+$/i.test(t) && !$('#l-url').value) $('#l-url').value = t; } catch {}
}
$('#l-form').onsubmit = async e => {
  e.preventDefault();
  let u = $('#l-url').value.trim(); if (u && !/^[a-z][a-z\d+.-]*:/i.test(u)) u = 'https://' + u;
  const ok = safeUrl(u);
  if (!ok || !ok.hostname.includes('.')) { $('#l-err').textContent = 'That isn\'t a valid link. Please check it.'; return; }
  const note = $('#l-note').value.trim();
  if (await withDraft(raw => addItem({ text: [raw, note].filter(Boolean).join('\n'), url: ok.href }))) $('#d-link').close();
};

/* ---------- archive ---------- */
function renderArchive() {
  const list = items.filter(i => i.status === 'archived').sort((a, b) => b.done - a.done);
  $('#a-empty').hidden = list.length > 0;
  $('#a-list').replaceChildren(...list.map(it => {
    const li = el('li', 'arch'), ops = el('div', 'ops'), box = content(it); box.style.cssText = 'border:0;padding:0';
    const back = el('button', '', 'Move back'), del = el('button', 'danger', 'Delete forever');
    back.onclick = async () => { it.status = 'active'; it.done = 0; await save(it); render(); renderArchive(); };
    del.onclick = async () => {
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Tap again to delete'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Delete forever'; }, 3000); return; }
      await purge(it); renderArchive();
    };
    ops.append(back, del); li.append(box, ops); return li;
  }));
}
$('#openArchive').onclick = () => { renderArchive(); $('#d-archive').showModal(); };

/* ---------- settings and backup ---------- */
let backupFile = null;
function resetBackup() { backupFile = null; $('#s-backup').textContent = 'Create backup'; $('#s-last').textContent = prefs.backup ? 'Last backup: ' + new Date(prefs.backup).toLocaleDateString('en-US', { dateStyle: 'medium' }) : 'No backup yet.'; }
$('#openSettings').onclick = () => {
  themeControls();
  const paint = () => { Object.assign($('#s-sample').style, css(prefs.style)); savePrefs(); };
  styleControls($('#s-style'), prefs.style, paint); paint(); press($('#s-lang'), prefs.lang); resetBackup(); $('#d-settings').showModal();
};
$('#s-lang').onclick = e => { const v = e.target.dataset.v; if (v) { prefs.lang = v; savePrefs(); press($('#s-lang'), v); } };
const toData = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
// One JSON record per line, so large videos never have to fit in a single string.
async function buildBackup() {
  const parts = [JSON.stringify({ app: 'quick-note', v: 1 }) + '\n'];
  for (const it of items.filter(i => i.status !== 'deleted')) {
    parts.push(JSON.stringify({ item: it }) + '\n');
    for (const m of it.media) { const b = await getBlob(m.id); if (b) parts.push(new Blob([JSON.stringify({ media: m.id, data: await toData(b) }) + '\n'])); }
  }
  return new File(parts, `blink-backup-${new Date().toLocaleDateString('sv')}.txt`, { type: 'text/plain' });
}
$('#s-backup').onclick = async () => {
  const b = $('#s-backup');
  if (!backupFile) { // iPhone only opens the share sheet straight from a tap, so building and saving are two taps
    b.disabled = true; b.textContent = 'Preparing…';
    try { backupFile = await buildBackup(); b.textContent = 'Save backup file'; } catch (e) { console.error(e); resetBackup(); $('#s-last').textContent = 'Backup failed. Please try again.'; }
    b.disabled = false; return;
  }
  try {
    if (navigator.canShare?.({ files: [backupFile] })) await navigator.share({ files: [backupFile] });
    else { const a = el('a'); a.href = URL.createObjectURL(backupFile); a.download = backupFile.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    prefs.backup = Date.now(); savePrefs(); resetBackup();
  } catch (e) { if (e.name !== 'AbortError') $('#s-last').textContent = 'The backup file wasn\'t saved. Please try again.'; }
};
$('#s-restore').onclick = () => $('#f-restore').click();
const str = x => typeof x === 'string' ? x : '', num = x => Number.isFinite(x) ? x : 0;
function cleanItem(i) {
  if (!str(i?.id)) return null;
  return { id: i.id, cat: i.cat === 'buy' ? 'buy' : 'todo', text: str(i.text), url: safeUrl(i.url) ? i.url : '', qty: str(i.qty), shop: str(i.shop),
    media: (Array.isArray(i.media) ? i.media : []).filter(m => str(m?.id) && ['ink', 'photo', 'video', 'audio'].includes(m.kind)).map(m => ({ id: m.id, kind: m.kind, thumb: str(m.thumb), secs: num(m.secs) })),
    style: { font: str(i.style?.font), size: str(i.style?.size), color: str(i.style?.color) },
    status: i.status === 'archived' ? 'archived' : 'active', created: num(i.created), done: num(i.done), order: num(i.order) };
}
$('#f-restore').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const msg = $('#s-last'); msg.textContent = 'Restoring…';
  try {
    const add = [], have = new Set(items.map(i => i.id)), want = new Set(); let head = false, buf = '';
    const line = async l => {
      if (!l) return; const o = JSON.parse(l);
      if (!head) { if (o.app !== 'quick-note') throw Error('format'); head = true; return; }
      if (o.item) { const i = cleanItem(o.item); if (i && !have.has(i.id)) { have.add(i.id); add.push(i); i.media.forEach(m => want.add(m.id)); } }
      else if (want.has(o.media) && /^data:/.test(o.data)) { const blob = await (await fetch(o.data)).blob(); await tx('readwrite', (s, m) => { m.put({ id: o.media, blob }); }); }
    };
    const rd = f.stream().getReader(), dec = new TextDecoder();
    for (;;) {
      const { done, value } = await rd.read(); buf += done ? dec.decode() : dec.decode(value, { stream: true });
      const ls = buf.split('\n'); buf = done ? '' : ls.pop();
      for (const l of ls) await line(l);
      if (done) break;
    }
    if (!head) throw Error('format');
    if (add.length) await tx('readwrite', s => { add.forEach(i => s.put(i)); });
    items.push(...add); render();
    msg.textContent = add.length ? `Restored ${add.length} item${add.length === 1 ? '' : 's'}.` : 'Everything in this backup is already here.';
  } catch (err) { console.error(err); msg.textContent = err.name === 'QuotaExceededError' ? 'Your phone is out of space. The restore didn\'t finish.' : 'That isn\'t a valid backup file. Nothing was changed.'; }
};

/* ---------- start ---------- */
const vv = window.visualViewport;
function fit() { // keep the input row above the iPhone keyboard
  document.documentElement.style.setProperty('--vh', vv.height + 'px');
  $('#app').style.top = vv.offsetTop + 'px';
  document.body.classList.toggle('typing', innerHeight - vv.height > 120);
}
if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit(); }
window.addEventListener('resize', () => { if ($('#d-ink').open) redraw(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) commitEdit(); else if (!g) render(); });

(async () => {
  grow();
  try {
    db = await openDB();
    items = await tx('readonly', s => s.getAll());
    for (const i of items.filter(i => i.status === 'deleted')) await purge(i);
  } catch (e) { console.error(e); toast('Can\'t open your notes. Turn off Private Browsing and reopen'); return; }
  render();
  if (matchMedia('(pointer:fine)').matches) draft.focus();
})();
if ('serviceWorker' in navigator) {
  const had = navigator.serviceWorker.controller; // show a new version right away, unless something is being written
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !g && !picked.size && !draft.value && !document.querySelector('dialog[open]')) location.reload(); });
  navigator.serviceWorker.register('sw.js').catch(console.error);
}
