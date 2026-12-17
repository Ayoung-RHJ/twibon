/* WIRTIX Twibbon - create wizard */
(function () {
  const { $, $$, api, toast, copy } = TW;
  const state = { sample: null, frameFile: null, frameImg: null, ratio: null, stickers: [], step: 1, mode: 'sample', slugOk: false, defaults: [], publishing: false };
  const STEPS = ['Frame', 'Stickers', 'Details'];

  /* ---------- stepper ---------- */
  function drawStepper() {
    $('#stepper').innerHTML = STEPS.map((s, i) => {
      const n = i + 1, cls = n === state.step ? 'on' : n < state.step ? 'done' : '';
      return (i ? '<span class="ln ' + (n <= state.step ? 'on' : '') + '"></span>' : '') +
        '<span class="s ' + cls + '"><span class="n">' + (n < state.step ? '&#10003;' : n) + '</span><span>' + s + '</span></span>';
    }).join('');
  }
  const TITLES = ['Upload your frame', 'Add your sticker pack', 'Campaign details'];
  function go(n) {
    state.step = n;
    if (n === 3) setTimeout(cfInit, 0);
    ['s1', 's2', 's3', 's4'].forEach((id, i) => { $('#' + id).hidden = i + 1 !== n; });
    $('#stepTitle').textContent = n === 4 ? 'Your campaign is live' : TITLES[n - 1];
    if (n === 4) $('#stepper').hidden = true; else { $('#stepper').hidden = false; drawStepper(); }
    if (n === 2) { drawTray(); drawPreview($('#pmCv'), 'sample'); }
    if (n === 3) drawPreview($('#detPrev'), 'sample');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- sample portrait for previews ---------- */
  function drawSamplePhoto(ctx, W, H) {
    const im = state.sample;
    if (!im) { ctx.fillStyle = '#C9D3E3'; ctx.fillRect(0, 0, W, H); return; }
    const sc = Math.max(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * sc, h = im.naturalHeight * sc;
    ctx.drawImage(im, (W - w) / 2, (H - h) * 0.3, w, h);
  }
  function drawPreview(cv, mode) {
    if (!state.frameImg) { const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); return; }
    const r = state.frameImg.naturalHeight / state.frameImg.naturalWidth;
    cv.width = 360; cv.height = Math.round(360 * r);
    const x = cv.getContext('2d'), W = cv.width, H = cv.height;
    x.clearRect(0, 0, W, H);
    if (mode === 'sample') drawSamplePhoto(x, W, H);
    else if (mode === 'transparent') {
      const t = 18; for (let yy = 0; yy < H; yy += t) for (let xx = 0; xx < W; xx += t) { x.fillStyle = ((xx / t + yy / t) % 2) ? '#1B2538' : '#121B2B'; x.fillRect(xx, yy, t, t); }
    } else { x.fillStyle = '#0E1522'; x.fillRect(0, 0, W, H); }
    x.drawImage(state.frameImg, 0, 0, W, H);
    if (mode === 'safe') { const m = 60 * W / 1080; x.setLineDash([6, 5]); x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.strokeRect(m, m, W - 2 * m, H - 2 * m); x.setLineDash([]); }
  }

  /* ---------- step 1: frame ---------- */
  async function onFrame(file) {
    if (!file) return;
    const res = await TW.validateFrame(file);
    $('#frameChecksBox').hidden = false;
    $('#frameChecks').innerHTML = res.checks.map(c =>
      '<div class="chk' + (c.ok ? '' : ' bad') + '"><i>' + (c.ok ? '&#10003;' : '&#10005;') + '</i><div><b></b>' + (c.note ? '<small></small>' : '') + '</div></div>').join('');
    $$('#frameChecks .chk').forEach((el, i) => { el.querySelector('b').textContent = res.checks[i].label; const s = el.querySelector('small'); if (s) s.textContent = res.checks[i].note; });
    if (res.ok) { state.frameFile = file; state.frameImg = res.img; state.ratio = res.ratio; }
    else { state.frameFile = null; state.frameImg = res.img || null; state.ratio = null; }
    $('#next1').disabled = !res.ok;
    drawPreview($('#framePrev'), state.mode);
    $$('[data-r]').forEach(p => p.classList.toggle('on', p.dataset.r === state.ratio));
  }
  $('#frameFile').addEventListener('change', e => { onFrame(e.target.files[0]); e.target.value = ''; });
  ['dragover', 'dragenter'].forEach(ev => $('#frameDrop').addEventListener(ev, e => { e.preventDefault(); e.currentTarget.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => $('#frameDrop').addEventListener(ev, e => { e.preventDefault(); e.currentTarget.classList.remove('over'); }));
  $('#frameDrop').addEventListener('drop', e => onFrame(e.dataTransfer.files[0]));
  $('#prevModes').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]'); if (!b) return;
    state.mode = b.dataset.mode; $$('#prevModes .pill').forEach(p => p.classList.toggle('on', p === b)); drawPreview($('#framePrev'), state.mode);
  });
  $('#next1').addEventListener('click', () => state.frameFile && go(2));

  /* ---------- step 2: stickers ---------- */
  function drawPack() {
    const box = $('#thumbs'); box.innerHTML = '';
    state.stickers.forEach((s, i) => {
      const d = document.createElement('div'); d.className = 'thumb';
      d.innerHTML = '<div class="im"><img alt=""></div><span></span><button type="button" aria-label="Remove sticker">&times;</button>';
      d.querySelector('img').src = s.url; d.querySelector('span').textContent = s.file.name.slice(0, 22);
      d.querySelector('button').onclick = () => { URL.revokeObjectURL(s.url); state.stickers.splice(i, 1); drawPack(); drawTray(); };
      box.appendChild(d);
    });
    $('#packTitle').textContent = 'Your pack · ' + state.stickers.length + ' of ' + TW.LIMITS.maxStickers;
    $('#packEmpty').hidden = state.stickers.length > 0;
  }
  function drawTray() {
    const t = $('#trayPrev'); t.innerHTML = '';
    const add = url => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tile'; b.tabIndex = -1; const i = document.createElement('img'); i.alt = ''; i.src = url; b.appendChild(i); t.appendChild(b); };
    state.stickers.forEach(s => add(s.url));
    if ($('#optDefault').checked) state.defaults.forEach(d => add(d.url));
    if (!t.children.length) t.innerHTML = '<span class="hint">Tidak ada stiker.</span>';
  }
  async function onStickers(files) {
    const errs = []; const box = $('#stErrors'); box.innerHTML = '';
    for (const f of files) {
      if (state.stickers.length >= TW.LIMITS.maxStickers) { errs.push('Maksimal ' + TW.LIMITS.maxStickers + ' stiker. File selebihnya dilewati.'); break; }
      const r = await TW.validateSticker(f);
      if (r.ok) state.stickers.push({ file: f, url: URL.createObjectURL(f) }); else errs.push(f.name + ': ' + r.errs.join(', '));
    }
    errs.forEach(m => { const d = document.createElement('div'); d.className = 'err'; d.textContent = m; box.appendChild(d); });
    drawPack(); drawTray();
  }
  $('#stFiles').addEventListener('change', e => { onStickers([...e.target.files]); e.target.value = ''; });
  ['dragover', 'dragenter'].forEach(ev => $('#stDrop').addEventListener(ev, e => { e.preventDefault(); e.currentTarget.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => $('#stDrop').addEventListener(ev, e => { e.preventDefault(); e.currentTarget.classList.remove('over'); }));
  $('#stDrop').addEventListener('drop', e => onStickers([...e.dataTransfer.files]));
  $('#optDefault').addEventListener('change', drawTray);
  $('#back2').addEventListener('click', () => go(1));
  $('#next2').addEventListener('click', () => go(3));

  /* ---------- step 3: details ---------- */
  const slugify = s => s.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  let slugTimer = 0, slugTouched = false;
  async function checkSlug() {
    const v = $('#fSlug').value; const msg = $('#slugMsg');
    state.slugOk = false; msg.className = 'hint';
    if (v.length < 3) { msg.textContent = 'Minimal 3 huruf, angka, atau tanda hubung.'; return; }
    msg.textContent = 'Memeriksa...';
    try {
      const r = await api('/slug-check?slug=' + encodeURIComponent(v));
      if ($('#fSlug').value !== v) return;
      state.slugOk = !!r.available;
      msg.className = r.available ? 'ok' : 'err';
      msg.textContent = r.available ? 'Tautan tersedia. ' + location.host + '/t/' + v : (r.reason || 'Tautan ini sudah dipakai');
    } catch (e) { msg.className = 'err'; msg.textContent = 'Tautan tidak dapat diperiksa. Coba lagi.'; }
  }
  $('#fSlug').addEventListener('input', e => { slugTouched = true; const v = slugify(e.target.value); if (v !== e.target.value) e.target.value = v; clearTimeout(slugTimer); slugTimer = setTimeout(checkSlug, 350); });
  $('#fTitle').addEventListener('input', e => { if (!slugTouched) { $('#fSlug').value = slugify(e.target.value); clearTimeout(slugTimer); slugTimer = setTimeout(checkSlug, 350); } });
  const mk = () => { $('#mkTitle').textContent = $('#fTitle').value.trim() || '[Campaign title]'; $('#mkBy').textContent = 'by ' + ($('#fOrg').value.trim() || '[Client name]'); $('#mkDesc').textContent = $('#fDesc').value.trim() || '[Campaign description, 2 lines. Why people should join.]'; };
  ['fTitle', 'fOrg', 'fDesc'].forEach(id => $('#' + id).addEventListener('input', mk));
  $('#back3').addEventListener('click', () => go(2));

  /* ---------- Turnstile ---------- */
  const SITEKEY = '0x4AAAAAAGjqJeJ6IjzKcLkX';
  let cfId = null; state.cf = '';
  let cfLoading = false;
  function cfInit() {
    if (!window.turnstile) {
      if (!cfLoading) { cfLoading = true; const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; sc.async = true; document.head.appendChild(sc); }
      setTimeout(cfInit, 400); return;
    }
    if (cfId !== null) return;
    cfId = turnstile.render('#cfBox', { sitekey: SITEKEY, theme: 'dark', callback: t => { state.cf = t; }, 'expired-callback': () => { state.cf = ''; }, 'error-callback': () => { state.cf = ''; } });
  }

  /* ---------- publish ---------- */
  const put = (url, body, token) => api(url, { method: 'PUT', headers: { 'X-Manage-Token': token, 'Content-Type': 'image/png' }, body });
  const auth = token => ({ 'X-Manage-Token': token, 'Content-Type': 'application/json' });
  async function publish() {
    if (state.publishing) return;
    const msg = $('#pubMsg'); msg.textContent = '';
    const title = $('#fTitle').value.trim(), slug = $('#fSlug').value.trim(), email = $('#fEmail').value.trim();
    if (title.length < 3) { msg.textContent = 'Mohon isi judul kampanye.'; $('#fTitle').focus(); return; }
    if (slug.length < 3) { msg.textContent = 'Mohon pilih tautan publik.'; $('#fSlug').focus(); return; }
    if (!state.slugOk) { await checkSlug(); if (!state.slugOk) { msg.textContent = 'Mohon pilih tautan yang tersedia.'; $('#fSlug').focus(); return; } }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = 'Alamat email tampaknya tidak valid.'; $('#fEmail').focus(); return; }
    if (!$('#fTerms').checked) { msg.textContent = 'Mohon konfirmasi bahwa Anda memiliki hak atas karya Anda.'; return; }
    const btn = $('#publish'); state.publishing = true; btn.disabled = true;
    const label = btn.innerHTML;
    try {
      let created = state.created;
      if (!created) {
        btn.textContent = 'Membuat...';
        created = state.created = await api('/campaigns', {
          method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, (() => { try { const t = localStorage.getItem('tw_client'); return t ? { Authorization: 'Bearer ' + t } : {}; } catch (_) { return {}; } })()),
          body: JSON.stringify({
            cfToken: state.cf, slug, title, description: $('#fDesc').value, caption: $('#fCaption').value, organiser: $('#fOrg').value, email, ratio: state.ratio,
            flags: { defaultStickers: $('#optDefault').checked, allowText: $('#optText').checked, allowTransform: $('#optTransform').checked },
          }),
        });
        TW.save({ slug: created.slug, title, manage: '/manage/' + created.slug + '/' + created.token });
      }
      const { token } = created;
      if (!state.frameDone) { btn.textContent = 'Mengunggah frame...'; await put('/campaigns/' + created.slug + '/frame', state.frameFile, token); state.frameDone = true; }
      state.stickersDone = state.stickersDone || 0;
      for (let i = state.stickersDone; i < state.stickers.length; i++) {
        btn.textContent = 'Mengunggah stiker ' + (i + 1) + '/' + state.stickers.length + '...';
        await put('/campaigns/' + created.slug + '/stickers/' + i, state.stickers[i].file, token);
        state.stickersDone = i + 1;
      }
      btn.textContent = 'Menerbitkan...';
      await api('/campaigns/' + created.slug + '/publish', { method: 'POST', headers: auth(token), body: '{}' });
      showDone(created, title, email);
    } catch (e) {
      if (!state.created && window.turnstile && cfId !== null) { try { turnstile.reset(cfId); state.cf = ''; } catch (_) {} }
      msg.textContent = (e.message || 'Terjadi kesalahan') + '. Data Anda aman. Tekan Publish lagi untuk mencoba ulang.';
      btn.innerHTML = label;
    } finally { state.publishing = false; btn.disabled = false; }
  }
  $('#publish').addEventListener('click', publish);

  function showDone(c, title, email) {
    state.done = true;
    const c_slug = c.slug; const pub = location.origin + '/t/' + c.slug, man = location.origin + '/manage/' + c.slug + '/' + c.token;
    $('#pubLink').textContent = pub.replace(/^https?:\/\//, ''); $('#manLink').textContent = man.replace(/^https?:\/\//, '');
    $('#copyPub').onclick = () => copy(pub, 'Tautan publik disalin');
    $('#copyMan').onclick = () => copy(man, 'Tautan kelola disalin');
    $('#openPub').href = pub; $('#goManage').href = man;
    const text = title + ' - add your photo: ' + pub;
    $('#shWa').href = 'https://wa.me/?text=' + encodeURIComponent(text);
    $('#shX').href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text);
    $('#mailMan').href = 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('Manage link: ' + title) +
      '&body=' + encodeURIComponent('Jaga kerahasiaan tautan ini.\n\nKelola kampanye Anda:\n' + man + '\n\nTautan publik:\n' + pub);
    go(4);
    $('#stepKick').textContent = 'Done'; $('#stepSub').hidden = false;
    $('#shIg').onclick = e => { e.preventDefault(); copy(pub, 'Tautan disalin. Tempel di Instagram'); };
    $('#dlQr').onclick = async () => { try { await TW.saveBlob(await TW.qrBlob(pub), c_slug + '-qr.png'); } catch (e) { toast(e.message || 'QR gagal diunduh'); } };
    const draw = () => TW.qr($('#qr'), pub);
    if (window.qrcode) draw(); else window.addEventListener('load', draw);
  }

  /* ---------- warn before leaving with unsaved work ---------- */
  window.addEventListener('beforeunload', e => { if (state.frameFile && !state.done) { e.preventDefault(); e.returnValue = ''; } });

  TW.samplePhoto().then(im => { state.sample = im; drawPreview($('#framePrev'), state.mode); });
  TW.defaultStickerImages().then(d => { state.defaults = d; if (state.step === 2) drawTray(); });
  drawStepper(); drawPack();
})();
