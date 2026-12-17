(() => {
  const { $, $$, api, toast } = TW;
  const K = 'tw_client';
  const tok = () => { try { return localStorage.getItem(K) || ''; } catch (_) { return ''; } };
  if (!tok()) { location.replace('/login'); return; }
  const H = () => ({ Authorization: 'Bearer ' + tok(), 'Content-Type': 'application/json' });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const out = () => { try { localStorage.removeItem(K); } catch (_) {} location.replace('/login'); };
  const get = async path => { try { return await api(path, { headers: H() }); } catch (e) { if (/Sesi/.test(e.message)) out(); throw e; } };
  let ME = null, ST = null;

  async function loadMe() {
    ME = await get('/client/me');
    $('#wName').textContent = ME.name;
    const PL = { free: 'FREE', pro: 'PRO', business: 'BUSINESS' };
    $('#wPlan').textContent = PL[ME.plan] || 'FREE'; $('#wPlan').hidden = false;
    $('#phNum').value = ME.phone || '';
    applyLocks(); $('#acName').textContent = ME.name; $('#acUser').textContent = '@' + ME.username;
    $('#dSup').textContent = ME.stats.supporters.toLocaleString(); $('#dWk').textContent = ME.stats.week.toLocaleString(); $('#dLive').textContent = ME.stats.live;
    const rows = ME.campaigns.map(c =>
      `<div class="tr"><div class="cp"><img src="/api/assets/${esc(c.slug)}/frame?v=${encodeURIComponent(c.updatedAt)}" alt=""><b>${esc(c.title)}</b></div>` +
      `<div><span class="pill ${c.status === 'live' ? 'on' : 'off'}">${c.status === 'live' ? 'LIVE' : 'PAUSED'}</span></div><div>${c.supporters.toLocaleString()}</div><div>${c.week.toLocaleString()}</div>` +
      `<div class="ac"><a href="#analytics/${esc(c.slug)}">Stats</a> &middot; <button data-st="${esc(c.slug)}" data-to="${c.status === 'live' ? 'paused' : 'live'}">${c.status === 'live' ? 'Pause' : 'Resume'}</button> &middot; <a href="/manage/${esc(c.slug)}">Edit</a></div></div>`).join('');
    $('#dTbl').innerHTML = '<div class="tr th"><div>Campaign</div><div>Status</div><div>Supporters</div><div>Last 7 days</div><div>Actions</div></div>' +
      (rows || '<div class="tr" style="display:block"><p class="soft" style="margin:0">Belum ada kampanye. Klik New campaign untuk membuat yang pertama, atau minta tim WIRTIX menghubungkan kampanye lama Anda ke akun ini.</p></div>');
  }

  /* ---------- analytics ---------- */
  function chart(daily) {
    const cv = $('#aChart'), r = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * r; cv.height = h * r; const x = cv.getContext('2d'); x.scale(r, r); x.clearRect(0, 0, w, h);
    const pl = 34, pb = 26, pt = 10, pr = 14, W = w - pl - pr, Hh = h - pt - pb;
    const max = Math.max(4, ...daily.map(d => d.n)), nice = Math.ceil(max / 4) * 4;
    x.font = '11px Montserrat, sans-serif'; x.fillStyle = '#7C879B'; x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = pt + Hh - (Hh * i / 4); x.beginPath(); x.moveTo(pl, y); x.lineTo(w - pr, y); x.stroke(); x.textAlign = 'right'; x.fillText(Math.round(nice * i / 4), pl - 6, y + 4); }
    const px = i => pl + (W * i / (daily.length - 1)), py = n => pt + Hh - (Hh * n / nice);
    const g = x.createLinearGradient(0, pt, 0, pt + Hh); g.addColorStop(0, 'rgba(212,175,55,.35)'); g.addColorStop(1, 'rgba(212,175,55,0)');
    x.beginPath(); daily.forEach((d, i) => i ? x.lineTo(px(i), py(d.n)) : x.moveTo(px(i), py(d.n))); x.lineTo(px(daily.length - 1), pt + Hh); x.lineTo(px(0), pt + Hh); x.closePath(); x.fillStyle = g; x.fill();
    x.beginPath(); daily.forEach((d, i) => i ? x.lineTo(px(i), py(d.n)) : x.moveTo(px(i), py(d.n))); x.strokeStyle = '#D4AF37'; x.lineWidth = 2.5; x.lineJoin = 'round'; x.stroke();
    const last = daily.length - 1; x.beginPath(); x.arc(px(last), py(daily[last].n), 4, 0, 7); x.fillStyle = '#E6C355'; x.fill();
    x.fillStyle = '#7C879B'; x.textAlign = 'left'; x.fillText(daily[0].d.slice(5), pl, h - 6); x.textAlign = 'right'; x.fillText(daily[last].d.slice(5), w - pr, h - 6);
  }
  const defThumb = id => { const d = TW.DEFAULT_STICKERS.find(s => s.id === id); return d ? TW.svgUrl(d.svg) : ''; };
  async function showStats(slug) {
    try { ST = await get('/client/campaigns/' + slug + '/stats'); } catch (e) { toast(e.message); return; }
    $('#aLock').hidden = !ST.locked; $('#aFull').hidden = !!ST.locked; $('#aCsv').hidden = $('#aPdf').hidden = !!ST.locked;
    if (ST.locked) {
      $('#aThumb').src = '/api/assets/' + slug + '/frame?v=' + encodeURIComponent(ST.updatedAt);
      $('#aSt').textContent = ST.status === 'live' ? 'LIVE' : 'PAUSED'; $('#aSt').className = 'pill ' + (ST.status === 'live' ? 'on' : 'off');
      $('#aSup').textContent = ST.supporters.toLocaleString(); $('#aToday').textContent = ST.today.toLocaleString(); $('#aStk').textContent = '-';
      return;
    }
    $('#aThumb').src = '/api/assets/' + slug + '/frame?v=' + encodeURIComponent(ST.updatedAt);
    $('#aSt').textContent = ST.status === 'live' ? 'LIVE' : 'PAUSED'; $('#aSt').className = 'pill ' + (ST.status === 'live' ? 'on' : 'off');
    $('#aSup').textContent = ST.supporters.toLocaleString(); $('#aToday').textContent = ST.today.toLocaleString(); $('#aStk').textContent = ST.stickersUsed.toLocaleString();
    const S = ST.sources, lab = { whatsapp: 'WhatsApp', instagram: 'Instagram', direct: 'Direct', other: 'Other' };
    $('#aSrc').innerHTML = Object.keys(lab).map(k => `<div class="src"><span>${lab[k]}</span><b>${(S[k] || 0).toLocaleString()}</b></div>`).join('');
    $('#aPop').innerHTML = ST.stickers.length ? ST.stickers.map(s => {
      const u = s.key[0] === 'd' ? defThumb(s.key.slice(2)) : '/api/assets/' + slug + '/s/' + s.key.slice(1) + '?v=' + encodeURIComponent(ST.updatedAt);
      const name = s.key[0] === 'd' ? s.key.slice(2) : 'Sticker ' + (Number(s.key.slice(1)) + 1);
      return `<div class="src" style="align-items:center"><span style="display:flex;align-items:center;gap:10px"><img src="${u}" alt="" onerror="this.style.visibility='hidden'" style="width:30px;height:30px;object-fit:contain">${esc(name)}</span><b style="color:#D4AF37">${s.n.toLocaleString()}</b></div>`;
    }).join('') : '<p class="hint">Belum ada stiker yang dipakai.</p>';
    $('#aNote').textContent = 'Data harian 30 hari terakhir. Pencatatan dimulai sejak fitur ini aktif.';
    requestAnimationFrame(() => chart(ST.daily));
  }
  function csv() {
    if (!ST) return;
    const rows = ['date,downloads', ...ST.daily.map(d => d.d + ',' + d.n)];
    const b = new Blob([rows.join('\n')], { type: 'text/csv' });
    TW.saveBlob(b, ST.slug + '-downloads.csv');
  }

  /* ---------- routing ---------- */
  async function route() {
    const [v, arg] = (location.hash.replace('#', '') || 'campaigns').split('/');
    $$('.side a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
    ['Campaigns', 'Analytics', 'Brand', 'Billing', 'Account'].forEach(n => { $('#v' + n).hidden = n.toLowerCase() !== v; });
    if (v === 'brand') { if (!ME) await loadMe(); fillBrand(); }
    if (v === 'billing') { if (!ME) await loadMe(); fillBilling(arg); }
    if (v === 'analytics') {
      if (!ME) await loadMe();
      const list = ME.campaigns;
      $('#aSel').innerHTML = list.map(c => `<option value="${esc(c.slug)}">${esc(c.title)}</option>`).join('');
      if (!list.length) { $('#aSup').textContent = $('#aToday').textContent = $('#aStk').textContent = '0'; $('#aNote').textContent = 'Belum ada kampanye untuk dianalisis.'; return; }
      const slug = list.find(c => c.slug === arg) ? arg : list[0].slug; $('#aSel').value = slug; showStats(slug);
    }
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('resize', () => { if (ST && !$('#vAnalytics').hidden) chart(ST.daily); });
  $('#aSel').addEventListener('change', e => { location.hash = 'analytics/' + e.target.value; });
  $('#aCsv').addEventListener('click', csv);
  $('#aPdf').addEventListener('click', () => { if (ST) window.open('/report?slug=' + encodeURIComponent(ST.slug), '_blank'); });

  /* ---------- plan locks ---------- */
  const isPro = () => ME && (ME.plan === 'pro' || ME.plan === 'business');
  function applyLocks() {
    $$('[data-need]').forEach(el => {
      const need = el.dataset.need, ok = need === 'pro' ? isPro() : ME.plan === 'business';
      el.classList.toggle('locked', !ok);
      el.querySelectorAll('.lk').forEach(l => { l.hidden = ok; });
    });
  }

  /* ---------- brand kit ---------- */
  function fillBrand() {
    const b = ME.brand;
    $('#bColor').value = b.color || ''; if (b.color) $('#bColorPick').value = b.color;
    $('#bBadge').checked = !b.hideBadge; $('#bBadge').disabled = !isPro(); $('#bWhite').checked = !!b.whiteLabel;
    $('#bLogo').hidden = !b.logo; $('#bLogoTxt').hidden = !!b.logo; if (b.logo) $('#bLogo').src = b.logo; $('#bLogoDel').hidden = !b.logo;
    const d = ME.domain;
    $('#dHost').value = d ? d.host : '';
    $('#dName').textContent = d ? d.host.split('.')[0] : 'twibbon';
    $('#dStatus').textContent = !d ? 'NOT SET' : d.status === 'verified' ? 'VERIFIED' : 'PENDING';
    $('#dStatus').className = 'pill ' + (d && d.status === 'verified' ? 'on' : 'off');
    $('#dVerify').hidden = !d; $('#dDel').hidden = !d;
    $('#kVal').textContent = ME.apiKeyLast4 ? 'wtx_live_' + '\u2022'.repeat(12) + ME.apiKeyLast4 : 'No key yet';
    $('#kGen').textContent = ME.apiKeyLast4 ? 'Regenerate' : 'Generate key'; $('#kCopy').hidden = true;
    $('#xSel').innerHTML = ME.campaigns.map(c => `<option value="${esc(c.slug)}">${esc(c.title)}</option>`).join('') || '<option value="">No campaigns</option>';
  }
  const post = (path, body, method = 'POST') => api(path, { method, headers: H(), body: JSON.stringify(body || {}) });
  $('#bColorPick').addEventListener('input', e => { $('#bColor').value = e.target.value.toUpperCase(); });
  $('#bSave').addEventListener('click', async () => {
    const m = $('#bMsg'); m.textContent = '';
    try { await post('/client/brand', { color: $('#bColor').value.trim(), hideBadge: !$('#bBadge').checked, whiteLabel: $('#bWhite').checked }); toast('Brand disimpan'); await loadMe(); fillBrand(); }
    catch (e) { m.textContent = e.message; }
  });
  $('#bLogoFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const m = $('#bMsg'); m.textContent = '';
    if (f.type !== 'image/png') { m.textContent = 'Logo harus PNG.'; return; }
    if (f.size > 300 * 1024) { m.textContent = 'Logo maks. 300 KB.'; return; }
    try { await api('/client/brand/logo', { method: 'PUT', headers: { Authorization: 'Bearer ' + tok(), 'Content-Type': 'image/png' }, body: f }); toast('Logo diunggah'); await loadMe(); fillBrand(); }
    catch (er) { m.textContent = er.message; }
  });
  $('#bLogoDel').addEventListener('click', async () => { try { await api('/client/brand/logo', { method: 'DELETE', headers: H() }); await loadMe(); fillBrand(); } catch (e) { toast(e.message); } });
  $('#dSave').addEventListener('click', async () => {
    const m = $('#dMsg'); m.textContent = '';
    try { await post('/client/domain', { host: $('#dHost').value }); toast('Domain disimpan. Tambahkan record CNAME, lalu Verify.'); await loadMe(); fillBrand(); }
    catch (e) { m.textContent = e.message; }
  });
  $('#dVerify').addEventListener('click', async () => {
    const m = $('#dMsg'); m.textContent = '';
    try { const r = await post('/client/domain/verify'); toast(r.ok ? 'Domain terverifikasi. SSL dibuat otomatis dalam beberapa menit.' : 'Record CNAME belum terdeteksi. DNS bisa butuh beberapa jam.'); await loadMe(); fillBrand(); }
    catch (e) { m.textContent = e.message; }
  });
  $('#dDel').addEventListener('click', async () => { if (!confirm('Hapus custom domain?')) return; try { await api('/client/domain', { method: 'DELETE', headers: H() }); await loadMe(); fillBrand(); } catch (e) { toast(e.message); } });
  let newKey = '';
  $('#kGen').addEventListener('click', async () => {
    if (ME.apiKeyLast4 && !confirm('Key lama akan berhenti bekerja. Lanjutkan?')) return;
    try { const r = await post('/client/apikey'); newKey = r.key; $('#kVal').textContent = r.key; $('#kCopy').hidden = false; ME.apiKeyLast4 = r.last4; $('#kGen').textContent = 'Regenerate'; toast('Salin key sekarang. Key hanya ditampilkan sekali.'); }
    catch (e) { toast(e.message); }
  });
  $('#kCopy').addEventListener('click', () => TW.copy(newKey, 'Key disalin'));
  $('#xCsv').addEventListener('click', async () => { const sl = $('#xSel').value; if (!sl) return; try { ST = await get('/client/campaigns/' + sl + '/stats'); if (ST.locked) return toast('Fitur Pro'); csv(); } catch (e) { toast(e.message); } });
  $('#xPdf').addEventListener('click', () => { const sl = $('#xSel').value; if (sl) window.open('/report?slug=' + encodeURIComponent(sl), '_blank'); });

  /* ---------- billing ---------- */
  let period = 'month';
  const rp = n => 'Rp' + n.toLocaleString('id-ID');
  function fillBilling(tradeNo) {
    const until = ME.planUntil ? ' sampai ' + new Date(ME.planUntil).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    $('#plNow').textContent = 'Plan saat ini: ' + ({ free: 'Free', pro: 'Pro', business: 'Business' }[ME.plan]) + until + '. Tanpa iklan dan tanpa watermark di semua plan.';
    ['cFree', 'cPro', 'cBiz'].forEach(id => $('#' + id).classList.remove('cur'));
    $('#cFree .btn').textContent = 'Choose Free'; $('#cPro .btn').textContent = 'Choose Pro'; $('#cBiz .btn').textContent = 'Contact sales';
    const cur = { free: 'cFree', pro: 'cPro', business: 'cBiz' }[ME.plan]; $('#' + cur).classList.add('cur');
    $('#' + cur + ' .btn').textContent = 'Current plan';
    $('#cFree .btn').hidden = ME.plan === 'free' ? false : true;
    setPeriod(period);
    if (tradeNo) checkOrder(tradeNo);
  }
  function setPeriod(p) {
    period = p; $('#pmM').classList.toggle('on', p === 'month'); $('#pmY').classList.toggle('on', p === 'year');
    $('#ppPro').textContent = rp(p === 'year' ? ME.prices.pro_year : ME.prices.pro_month);
    $('#ppProPer').textContent = p === 'year' ? '/ year' : '/ month';
    $('#ppProSub').textContent = p === 'year' ? 'Setara Rp65.833 per bulan. Untuk creator dan brand yang rutin bikin kampanye.' : 'Rp790.000 per tahun. Untuk creator dan brand yang rutin bikin kampanye.';
    if (ME.plan === 'pro') $('#cPro .btn').textContent = 'Extend Pro';
    if (ME.plan === 'pro') $('#cPro').classList.remove('cur');
  }
  $('#pmM').addEventListener('click', () => setPeriod('month'));
  $('#pmY').addEventListener('click', () => setPeriod('year'));
  async function checkout(item, slug) {
    if (!ME.payEnabled) { toast('Pembayaran online belum aktif. Hubungi tim WIRTIX untuk upgrade.'); return false; }
    if (!ME.phone) { toast('Isi nomor WhatsApp di Account dulu.'); location.hash = 'account'; return false; }
    const r = await post('/client/checkout', { item, slug });
    location.href = r.url; return true;
  }
  $('#cPro .btn').addEventListener('click', async () => { try { await checkout(period === 'year' ? 'pro_year' : 'pro_month'); } catch (e) { toast(e.message); } });
  $('#cPass .btn').addEventListener('click', () => {
    $('#passSel').innerHTML = ME.campaigns.map(c => `<option value="${esc(c.slug)}">${esc(c.title)}${c.passUntil ? ' (pass aktif)' : ''}</option>`).join('');
    $('#passMsg').textContent = ME.campaigns.length ? '' : 'Buat kampanye dulu sebelum membeli Event Pass.';
    $('#passDlg').showModal();
  });
  $('#passCancel').addEventListener('click', () => $('#passDlg').close());
  $('#passGo').addEventListener('click', async () => {
    const sl = $('#passSel').value; if (!sl) return;
    try { const ok = await checkout('event_pass', sl); if (!ok) $('#passDlg').close(); } catch (e) { $('#passMsg').textContent = e.message; }
  });
  async function checkOrder(no, n = 0) {
    const box = $('#plMsg'); box.hidden = false;
    try {
      const o = await get('/client/orders/' + encodeURIComponent(no));
      if (o.status === 'paid') { box.innerHTML = '<b>Pembayaran diterima.</b> <span class="soft">Plan Anda sudah aktif.</span>'; await loadMe(); fillBilling(); return; }
      if (o.status === 'failed') { box.innerHTML = '<b>Pembayaran gagal.</b> <span class="soft">Silakan coba lagi.</span>'; return; }
      box.innerHTML = '<b>Menunggu konfirmasi pembayaran...</b> <span class="soft">Halaman ini diperbarui otomatis.</span>';
      if (n < 40) setTimeout(() => checkOrder(no, n + 1), 3000);
    } catch (e) { box.hidden = true; }
  }

  /* ---------- account phone ---------- */
  $('#phGo').addEventListener('click', async () => {
    const m = $('#phMsg'); m.textContent = '';
    try { await post('/client/phone', { phone: $('#phNum').value }); ME.phone = $('#phNum').value; toast('Nomor disimpan'); } catch (e) { m.textContent = e.message; }
  });
  $('#dTbl').addEventListener('click', async e => {
    const b = e.target.closest('button[data-st]'); if (!b) return;
    try { await api('/client/campaigns/' + b.dataset.st + '/status', { method: 'POST', headers: H(), body: JSON.stringify({ status: b.dataset.to }) }); toast(b.dataset.to === 'paused' ? 'Kampanye dijeda' : 'Kampanye aktif'); await loadMe(); }
    catch (er) { toast(er.message); }
  });
  $('#wBtn').addEventListener('click', () => { const m = $('#wMenu'); m.hidden = !m.hidden; $('#wBtn').setAttribute('aria-expanded', String(!m.hidden)); });
  document.addEventListener('click', e => { if (!e.target.closest('.who')) $('#wMenu').hidden = true; });
  $('#wMenu').addEventListener('click', e => { if (e.target.closest('a')) $('#wMenu').hidden = true; });
  $('#wOut').addEventListener('click', out);
  $('#pGo').addEventListener('click', async () => {
    const m = $('#pMsg'); m.textContent = '';
    try { await api('/client/password', { method: 'POST', headers: H(), body: JSON.stringify({ current: $('#pCur').value, next: $('#pNew').value }) }); $('#pCur').value = $('#pNew').value = ''; toast('Password diperbarui'); }
    catch (e) { m.textContent = e.message; }
  });
  (async () => { try { await loadMe(); } catch (e) { toast(e.message); } route(); })();
})();
