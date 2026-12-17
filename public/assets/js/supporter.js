/* WIRTIX Twibbon - supporter page */
(function () {
  const { $, $$, api, toast, copy } = TW;
  const slug = (location.pathname.match(/^\/t\/([^/]+)/) || [])[1];
  const S = { c: null, frame: null, stickers: [], photo: null, items: [], sel: null, tab: 'move', color: '#FFFFFF', blob: null, url: null, W: 0, H: 0 };
  const COLORS = ['#FFFFFF', '#D4AF37', '#0A0F18', '#F0626B', '#4ADE80', '#5AA9FF'];
  const views = ['v-msg', 'v-land', 'v-edit', 'v-pick', 'v-done'];
  const show = id => views.forEach(v => { $('#' + v).hidden = v !== id; });
  const msg = (t, d) => { $('#msgTitle').textContent = t; $('#msgText').textContent = d; show('v-msg'); };
  const joinedKey = () => 'tw_joined_' + slug;

  /* ---------- load ---------- */
  async function init() {
    if (!slug) return msg('Campaign not found', 'Tautan ini mungkin salah.');
    let c;
    try { c = await api('/campaigns/' + encodeURIComponent(slug)); }
    catch (e) { return msg('Campaign not found', 'Tautan ini mungkin salah atau kampanye sudah dihapus.'); }
    if (c.status !== 'live') return msg('Campaign paused', 'Penyelenggara menjeda kampanye ini. Silakan cek lagi nanti.');
    S.c = c; document.title = c.title + ' - Twibbon';
    const v = '?v=' + encodeURIComponent(c.updatedAt || '');
    try { S.frame = await TW.loadImage('/api/assets/' + slug + '/frame' + v); } catch (e) { return msg('Campaign unavailable', 'Frame tidak dapat dimuat.'); }
    S.frames = [S.frame];
    for (let i = 1; i < (c.frameCount || 1); i++) { try { S.frames.push(await TW.loadImage('/api/assets/' + slug + '/f/' + i + v)); } catch (e) { } }
    applyBrand(c); buildFramePick();
    S.W = S.frame.naturalWidth; S.H = S.frame.naturalHeight;
    const list = [];
    for (let i = 0; i < c.stickerCount; i++) list.push(TW.loadImage('/api/assets/' + slug + '/s/' + i + v).then(img => ({ img, url: '/api/assets/' + slug + '/s/' + i + v })).catch(() => null));
    S.stickers = (await Promise.all(list)).filter(Boolean);
    if (c.flags.defaultStickers) S.stickers = S.stickers.concat((await TW.defaultStickerImages()).map(d => ({ ...d, def: true })));
    $('#cTitle').textContent = c.title;
    $('#cBy').textContent = c.organiser ? 'by ' + c.organiser : ''; $('#cByRow').hidden = !c.organiser;
    $('#cDesc').textContent = c.description || '';
    $('#cCount').textContent = (c.supporters || 0).toLocaleString();
    drawLanding(); show('v-land');
  }
  function applyBrand(c) {
    const b = c.brand || {};
    if (b.color) { const r = document.documentElement.style; r.setProperty('--gold', b.color); r.setProperty('--gg', b.color); }
    if (b.logo || c.whiteLabel) $$('img[src="/assets/img/logo.webp"]').forEach(im => { if (im.closest('.foot')) return; if (b.logo) { im.src = b.logo; im.alt = c.organiser || ''; } else im.style.visibility = 'hidden'; });
    if (!c.badge) { $$('.foot').forEach(f => { const s = f.querySelector('span'); if (s) s.style.visibility = 'hidden'; }); $$('a[href="/"]').forEach(a => { if (/twibbon/i.test(a.textContent)) a.hidden = true; }); }
  }
  function buildFramePick() {
    [$('#fPick'), $('#fPick2')].forEach(box => {
      box.innerHTML = ''; box.hidden = S.frames.length < 2;
      S.frames.forEach((f, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Frame ' + (i + 1)); b.className = f === S.frame ? 'on' : '';
        const im = document.createElement('img'); im.src = f.src; im.alt = ''; b.appendChild(im);
        b.onclick = () => { S.frame = f; buildFramePick(); drawLanding(); if (S.photo) render(); };
        box.appendChild(b);
      });
    });
  }
  async function drawLanding() {
    const cv = $('#prev'); cv.width = 300; cv.height = Math.round(300 * S.H / S.W);
    const x = cv.getContext('2d'), sp = await TW.samplePhoto();
    x.fillStyle = '#C9D3E3'; x.fillRect(0, 0, cv.width, cv.height);
    if (sp) { const sc = Math.max(cv.width / sp.naturalWidth, cv.height / sp.naturalHeight), w = sp.naturalWidth * sc, h = sp.naturalHeight * sc; x.drawImage(sp, (cv.width - w) / 2, (cv.height - h) * 0.3, w, h); }
    x.drawImage(S.frame, 0, 0, cv.width, cv.height);
  }

  /* ---------- editor state ---------- */
  const cv = $('#cv'), ctx = cv.getContext('2d');
  function startEdit(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) return toast('Silakan pilih gambar');
    TW.fileImage(file).then(img => {
      const sc = Math.max(S.W / img.naturalWidth, S.H / img.naturalHeight);
      S.photo = { img, x: S.W / 2, y: S.H / 2, base: sc, k: 1, rot: 0, flip: false };
      S.items = []; S.sel = null; S.tab = 'move';
      cv.width = S.W; cv.height = S.H;
      buildTray(); setTab('move'); show('v-edit'); render(); window.scrollTo(0, 0);
    }).catch(() => toast('Foto ini tidak dapat dibuka. Coba foto lain.'));
  }
  ['pick', 'cam'].forEach(id => $('#' + id).addEventListener('change', e => { startEdit(e.target.files[0]); e.target.value = ''; }));
  $('#backBtn').addEventListener('click', () => show('v-land'));

  /* ---------- drawing ---------- */
  function textMetrics(it) {
    ctx.save(); ctx.font = '800 ' + it.fs + 'px Montserrat, Arial, sans-serif';
    const w = ctx.measureText(it.text).width; ctx.restore(); return { w, h: it.fs * 1.2 };
  }
  function itemSize(it) { return it.kind === 'text' ? textMetrics(it) : { w: it.w, h: it.w * it.img.naturalHeight / it.img.naturalWidth }; }
  function drawItem(it) {
    ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot * Math.PI / 180);
    if (it.kind === 'text') {
      ctx.font = '800 ' + it.fs + 'px Montserrat, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = it.fs * 0.14; ctx.strokeStyle = it.color === '#0A0F18' ? '#FFFFFF' : 'rgba(0,0,0,.55)'; ctx.strokeText(it.text, 0, 0);
      ctx.fillStyle = it.color; ctx.fillText(it.text, 0, 0);
    } else { const { w, h } = itemSize(it); ctx.drawImage(it.img, -w / 2, -h / 2, w, h); }
    ctx.restore();
  }
  function render(exporting) {
    ctx.clearRect(0, 0, S.W, S.H); ctx.fillStyle = '#0E1522'; ctx.fillRect(0, 0, S.W, S.H);
    const p = S.photo;
    if (p) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot * Math.PI / 180); ctx.scale(p.base * p.k * (p.flip ? -1 : 1), p.base * p.k);
      ctx.drawImage(p.img, -p.img.naturalWidth / 2, -p.img.naturalHeight / 2); ctx.restore();
    }
    ctx.drawImage(S.frame, 0, 0, S.W, S.H);
    S.items.forEach(drawItem);
    if (!exporting && S.sel) {
      const it = S.sel, { w, h } = itemSize(it);
      ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot * Math.PI / 180);
      ctx.setLineDash([14, 10]); ctx.lineWidth = Math.max(3, S.W / 300); ctx.strokeStyle = '#D4AF37'; ctx.strokeRect(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16); ctx.restore();
    }
  }

  function srcOf() {
    const q = new URLSearchParams(location.search), u = (q.get('utm_source') || q.get('src') || '').toLowerCase(), r = (document.referrer || '').toLowerCase();
    const x = u + ' ' + r;
    if (/whatsapp|wa\.me|\bwa\b/.test(x)) return 'whatsapp';
    if (/instagram/.test(x)) return 'instagram';
    return r && !r.includes(location.host) ? 'other' : 'direct';
  }

  /* ---------- tray, tabs, sliders ---------- */
  function buildTray() {
    const t = $('#panel-stickers'); t.innerHTML = '';
    S.stickers.forEach((s, idx) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tile'; b.setAttribute('aria-label', 'Add sticker');
      const i = document.createElement('img'); i.alt = ''; i.src = s.url; b.appendChild(i);
      b.onclick = () => { const it = { kind: 'sticker', key: s.def ? 'd:' + s.id : 'c' + idx, img: s.img, x: S.W / 2, y: S.H / 2, w: S.W * 0.25, rot: 0 }; S.items.push(it); S.sel = it; syncControls(); render(); };
      t.appendChild(b);
    });
    const more = document.createElement('button'); more.type = 'button'; more.className = 'tile'; more.setAttribute('aria-label', 'More stickers'); more.innerHTML = TW.icon('plus'); more.style.color = 'var(--gold)'; more.onclick = () => openPick('default'); t.appendChild(more);
    const tabs = $$('#tabs button');
    tabs.find(b => b.dataset.tab === 'stickers').hidden = !S.stickers.length;
    tabs.find(b => b.dataset.tab === 'text').hidden = !S.c.flags.allowText;
    $('#sw').innerHTML = COLORS.map(c => '<button type="button" aria-label="Colour ' + c + '" data-c="' + c + '" style="background:' + c + '"' + (c === S.color ? ' class="on"' : '') + '></button>').join('');
  }
  function setTab(k) {
    S.tab = k;
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === k));
    $('#panel-stickers').hidden = k !== 'stickers'; $('#panel-adjust').hidden = k !== 'adjust';
    if (k === 'move') S.sel = null;
    syncControls(); render();
  }
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab === 'text') openPick('text'); else setTab(b.dataset.tab); });
  $('#sw').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; S.color = b.dataset.c;
    $$('#sw button').forEach(x => x.classList.toggle('on', x === b));
    if (S.sel && S.sel.kind === 'text') { S.sel.color = S.color; render(); }
  });
  function syncControls() {
    const it = S.sel, sl = $('.sl'), r1 = $('#r1'), r2 = $('#r2');
    $('#rmSel').hidden = !it;
    if (!it) { sl.hidden = false; $('#l1').textContent = 'ZOOM'; r1.min = 100; r1.max = 400; r1.value = Math.round(S.photo.k * 100); r2.value = Math.round(S.photo.rot); return; }
    sl.hidden = !S.c.flags.allowTransform;
    $('#l1').textContent = 'SIZE'; r1.min = 30; r1.max = 300;
    r1.value = Math.round(it.kind === 'text' ? it.fs / (S.W * 0.07) * 100 : it.w / (S.W * 0.25) * 100); r2.value = Math.round(it.rot);
  }
  $('#r1').addEventListener('input', e => {
    const v = +e.target.value, it = S.sel;
    if (!it) S.photo.k = v / 100; else if (it.kind === 'text') it.fs = S.W * 0.07 * v / 100; else it.w = S.W * 0.25 * v / 100;
    render();
  });
  $('#r2').addEventListener('input', e => { const v = +e.target.value; if (S.sel) S.sel.rot = v; else S.photo.rot = v; render(); });
  $('#addTxt').addEventListener('click', () => {
    const t = $('#txt').value.trim(); if (!t) return toast('Ketik teks terlebih dahulu');
    const it = { kind: 'text', text: t.slice(0, 30), x: S.W / 2, y: S.H * 0.78, fs: S.W * 0.07, rot: 0, color: S.color };
    S.items.push(it); S.sel = it; $('#txt').value = ''; $('#txtPrev').textContent = 'Bangga ikut serta!'; show('v-edit'); setTab('stickers'); window.scrollTo(0, 0);
  });
  $('#flip').addEventListener('click', () => { S.photo.flip = !S.photo.flip; render(); });
  $('#reset').addEventListener('click', () => { Object.assign(S.photo, { x: S.W / 2, y: S.H / 2, k: 1, rot: 0, flip: false }); S.sel = null; syncControls(); render(); });
  $('#rmSel').addEventListener('click', removeSel);
  function removeSel() { if (!S.sel) return; S.items = S.items.filter(i => i !== S.sel); S.sel = null; syncControls(); render(); }
  document.addEventListener('keydown', e => { if (!$('#v-edit').hidden && (e.key === 'Delete' || e.key === 'Backspace') && S.sel && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); removeSel(); } });

  /* ---------- sticker picker screen ---------- */
  function addSticker(st) {
    const it = { kind: 'sticker', img: st.img, x: S.W / 2, y: S.H / 2, w: S.W * 0.25, rot: 0 };
    S.items.push(it); S.sel = it; show('v-edit'); setTab('stickers'); window.scrollTo(0, 0);
  }
  function openPick(group) {
    const hasDef = S.stickers.some(s => s.def), hasPack = S.stickers.some(s => !s.def);
    const groups = [];
    if (hasDef) groups.push(['default', 'Default']); if (hasPack) groups.push(['pack', 'Campaign pack']); if (S.c.flags.allowText) groups.push(['text', 'Text']);
    if (!groups.find(g => g[0] === group)) group = groups.length ? groups[0][0] : 'default';
    $('#pickPills').innerHTML = groups.map(g => '<button type="button" class="pill' + (g[0] === group ? ' on' : '') + '" data-g="' + g[0] + '">' + g[1] + '</button>').join('');
    const grid = $('#pickGrid'); grid.innerHTML = '';
    if (group !== 'text') S.stickers.filter(s => group === 'default' ? s.def : !s.def).forEach(st => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tile'; b.setAttribute('aria-label', 'Add sticker');
      const i = document.createElement('img'); i.alt = ''; i.src = st.url; b.appendChild(i); b.onclick = () => addSticker(st); grid.appendChild(b);
    });
    grid.hidden = group === 'text'; $('#pickText').hidden = !S.c.flags.allowText;
    show('v-pick'); window.scrollTo(0, 0);
  }
  $('#pickPills').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) openPick(b.dataset.g); });
  $('#pickBack').addEventListener('click', () => { show('v-edit'); window.scrollTo(0, 0); });
  $('#txt').addEventListener('input', e => { $('#txtPrev').textContent = e.target.value || 'Bangga ikut serta!'; });

  /* ---------- pointer gestures ---------- */
  const ptrs = new Map(); let g = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * S.W / r.width, y: (e.clientY - r.top) * S.H / r.height }; };
  function hit(p) {
    for (let i = S.items.length - 1; i >= 0; i--) {
      const it = S.items[i], { w, h } = itemSize(it), a = -it.rot * Math.PI / 180, dx = p.x - it.x, dy = p.y - it.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a), pad = 20;
      if (Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= h / 2 + pad) return it;
    }
    return null;
  }
  const target = () => S.sel || S.photo;
  function begin() {
    const t = target(), pts = [...ptrs.values()];
    if (pts.length === 1) g = { type: 'drag', sx: pts[0].x, sy: pts[0].y, ox: t.x, oy: t.y };
    else if (pts.length >= 2) {
      const [a, b] = pts, d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      g = { type: 'pinch', d, ang: Math.atan2(b.y - a.y, b.x - a.x), size: S.sel ? (S.sel.kind === 'text' ? S.sel.fs : S.sel.w) : S.photo.k, rot: t.rot };
    }
  }
  cv.addEventListener('pointerdown', e => {
    if (!S.photo) return;
    cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, pos(e));
    if (ptrs.size === 1) { const h = hit(pos(e)); if (h !== S.sel && (h || S.tab === 'move')) { S.sel = h; syncControls(); } else if (!h && S.tab !== 'move') { S.sel = null; syncControls(); } }
    begin(); render();
  });
  cv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId) || !g) return;
    ptrs.set(e.pointerId, pos(e)); const t = target(), pts = [...ptrs.values()];
    if (g.type === 'drag' && pts.length === 1) { t.x = g.ox + (pts[0].x - g.sx); t.y = g.oy + (pts[0].y - g.sy); }
    else if (g.type === 'pinch' && pts.length >= 2) {
      const [a, b] = pts, d = Math.hypot(b.x - a.x, b.y - a.y) || 1, f = d / g.d;
      const free = S.sel ? S.c.flags.allowTransform : true;
      if (free) {
        if (S.sel) { if (S.sel.kind === 'text') S.sel.fs = Math.max(S.W * 0.02, g.size * f); else S.sel.w = Math.max(S.W * 0.05, g.size * f); }
        else S.photo.k = Math.min(6, Math.max(0.5, g.size * f));
        t.rot = g.rot + (Math.atan2(b.y - a.y, b.x - a.x) - g.ang) * 180 / Math.PI;
        t.rot = ((t.rot + 180) % 360 + 360) % 360 - 180;
      }
    }
    syncSliders(); render();
  });
  function syncSliders() {
    const it = S.sel; if (!it) { $('#r1').value = Math.round(S.photo.k * 100); $('#r2').value = Math.round(S.photo.rot); }
    else { $('#r1').value = Math.round(it.kind === 'text' ? it.fs / (S.W * 0.07) * 100 : it.w / (S.W * 0.25) * 100); $('#r2').value = Math.round(it.rot); }
  }
  const up = e => { ptrs.delete(e.pointerId); if (ptrs.size) { const t = target(); g = null; begin(); } else g = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { if (!S.photo || S.sel) return; e.preventDefault(); S.photo.k = Math.min(6, Math.max(0.5, S.photo.k * (e.deltaY < 0 ? 1.06 : 0.94))); syncSliders(); render(); }, { passive: false });

  /* ---------- export ---------- */
  $('#dl').addEventListener('click', async () => {
    const btn = $('#dl'); btn.disabled = true;
    try {
      S.sel = null; render(true);
      const blob = await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('Export failed')), 'image/png'));
      if (S.url) URL.revokeObjectURL(S.url);
      S.blob = blob; S.url = URL.createObjectURL(blob);
      const name = slug + '-twibbon.png';
      const a = $('#dlAgain'); a.href = S.url; a.download = name;
      $('#resImg').src = S.url;
      const first = !localStorage.getItem(joinedKey());
      let n = null;
      try { const r = await api('/campaigns/' + slug + '/count', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ first, src: srcOf(), stickers: S.items.filter(i => i.kind === 'sticker' && i.key).map(i => i.key) }) }); n = r.supporters; if (first) localStorage.setItem(joinedKey(), '1'); } catch (e) { }
      $('#resNo').textContent = n ? 'Supporter #' + n.toLocaleString() : 'Terima kasih sudah ikut serta';
      if (n) $('#cCount').textContent = n.toLocaleString();
      const tmp = document.createElement('a'); tmp.href = S.url; tmp.download = name; document.body.appendChild(tmp); tmp.click(); tmp.remove();
      show('v-done'); window.scrollTo(0, 0);
    } catch (e) { toast('Gambar gagal dibuat. Coba lagi.'); render(); }
    finally { btn.disabled = false; }
  });

  /* ---------- result page ---------- */
  const pubUrl = () => location.origin + '/t/' + slug;
  const caption = () => (S.c.caption ? S.c.caption + ' ' : S.c.title + ' ') + pubUrl();
  async function shareFile() {
    const f = new File([S.blob], slug + '-twibbon.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], text: caption() }); } catch (e) { } return true; }
    return false;
  }
  $('#shChat').addEventListener('click', () => window.open('https://wa.me/?text=' + encodeURIComponent(caption()), '_blank', 'noopener'));
  $('#shStory').addEventListener('click', async () => { if (!(await shareFile())) toast('Unduh gambarnya, lalu unggah ke story Anda'); });
  $('#shMore').addEventListener('click', async () => {
    if (await shareFile()) return;
    if (navigator.share) { try { await navigator.share({ text: caption() }); } catch (e) { } } else copy(caption(), 'Caption dan tautan disalin');
  });
  $('#shLink').addEventListener('click', () => copy(pubUrl(), 'Tautan disalin'));
  $('#another').addEventListener('click', () => { show('v-land'); window.scrollTo(0, 0); });

  /* ---------- report ---------- */
  const dlg = $('#repDlg');
  $('#reportLink').addEventListener('click', e => { e.preventDefault(); $('#repText').value = ''; dlg.showModal(); });
  dlg.addEventListener('close', async () => {
    if (dlg.returnValue !== 'send') return;
    const reason = $('#repText').value.trim();
    if (!reason) return toast('Mohon jelaskan masalahnya');
    try { await api('/campaigns/' + slug + '/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) }); toast('Laporan terkirim. Terima kasih.'); }
    catch (e) { toast('Laporan gagal dikirim'); }
  });

  init();
})();
