(() => {
  const { $, api, toast } = TW;
  const KEY = 'tw_admin';
  const tok = () => { try { return sessionStorage.getItem(KEY) || ''; } catch (_) { return ''; } };
  const hdr = () => ({ Authorization: 'Bearer ' + tok(), 'Content-Type': 'application/json' });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let data = null;

  function show(on) {
    $('#aLogin').hidden = on; $('#aMain').hidden = !on; $('#aOut').hidden = !on;
  }
  async function login() {
    const m = $('#aLoginMsg'); m.textContent = '';
    const password = $('#aPw').value;
    if (!password) { m.textContent = 'Masukkan password.'; return; }
    try {
      const r = await api('/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      try { sessionStorage.setItem(KEY, r.token); } catch (_) {}
      $('#aPw').value = '';
      await load();
    } catch (e) { m.textContent = e.message; }
  }
  function logout() { try { sessionStorage.removeItem(KEY); } catch (_) {} show(false); }

  async function load() {
    try { data = await api('/admin/overview', { headers: hdr() }); }
    catch (e) { if (/Sesi/.test(e.message)) { logout(); $('#aLoginMsg').textContent = e.message; } else toast(e.message); return; }
    show(true); render();
  }

  function render() {
    const s = data.stats;
    $('#sCl').textContent = s.clients; $('#sLive').textContent = s.live; $('#sDl').textContent = s.todayDownloads; $('#sRep').textContent = s.openReports;
    $('#nCl').textContent = '(' + data.clients.length + ')';
    $('#nCp').textContent = '(' + data.campaigns.length + ')';
    const reported = data.campaigns.filter(c => c.reports > 0);
    $('#nRp').textContent = '(' + reported.length + ')';

    $('#clList').innerHTML = data.clients.length ? data.clients.map(c =>
      `<div class="arow"><div><b>${esc(c.name)}</b><small>@${esc(c.username)} &middot; ${c.campaigns} campaigns${c.phone ? ' &middot; ' + esc(c.phone) : ''}${c.planUntil ? ' &middot; until ' + new Date(c.planUntil).toLocaleDateString('id-ID') : ''}</small></div><div class="acts">` +
      `<select data-plan="${esc(c.username)}" aria-label="Plan">${['free', 'pro', 'business'].map(p => `<option value="${p}"${p === c.plan ? ' selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}</select>` +
      `<button class="btn btn-ghost btn-sm" data-reset="${esc(c.username)}">Reset password</button></div></div>`
    ).join('') : '<p class="soft" style="padding:8px 0">Belum ada client. Buat akun pertama di atas.</p>';

    const opts = o => '<option value="">No owner</option>' + data.clients.map(c => `<option value="${esc(c.username)}"${c.username === o ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
    $('#cpList').innerHTML = data.campaigns.length ? data.campaigns.map(c =>
      `<div class="arow"><div><b>${esc(c.title)}</b><small>/t/${esc(c.slug)} &middot; ${c.supporters} supporters &middot; ${c.today} today &middot; ${c.status === 'live' ? 'Live' : 'Paused'}</small></div>` +
      `<div class="acts"><select data-owner="${esc(c.slug)}" aria-label="Owner">${opts(c.owner)}</select><a class="btn btn-ghost btn-sm" href="/t/${esc(c.slug)}" target="_blank" rel="noopener">Preview</a>` +
      `<button class="btn btn-ghost btn-sm" data-status="${esc(c.slug)}" data-to="${c.status === 'live' ? 'paused' : 'live'}">${c.status === 'live' ? 'Pause' : 'Resume'}</button></div></div>`
    ).join('') : '<p class="soft" style="padding:8px 0">Belum ada kampanye yang terbit.</p>';

    $('#rpList').innerHTML = reported.length ? reported.map(c =>
      `<div class="arow"><div><b>/t/${esc(c.slug)}</b> &middot; ${c.reports} reports<small>${c.reportLog.map(r => '&ldquo;' + esc(r.reason || 'No reason') + '&rdquo;').join(' &middot; ')}</small></div>` +
      `<div class="acts"><button class="btn btn-ghost btn-sm" data-dismiss="${esc(c.slug)}">Dismiss</button><button class="btn btn-ghost btn-sm" data-status="${esc(c.slug)}" data-to="paused">Pause campaign</button></div></div>`
    ).join('') : '<p class="soft" style="padding:8px 0">Tidak ada laporan terbuka.</p>';
  }

  async function act(path, body, okMsg) {
    try { await api(path, { method: 'POST', headers: hdr(), body: JSON.stringify(body || {}) }); if (okMsg) toast(okMsg); await load(); }
    catch (e) { toast(e.message); }
  }

  const genPw = () => {
    const a = 'abcdefghjkmnpqrstuvwxyz', n = '23456789', all = a + n + 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const r = crypto.getRandomValues(new Uint32Array(12));
    let out = ''; for (let i = 0; i < 12; i++) out += all[r[i] % all.length];
    return out;
  };

  async function createClient() {
    const m = $('#cMsg'); m.textContent = '';
    const body = { name: $('#cName').value, username: $('#cUser').value, password: $('#cPw').value };
    try {
      await api('/admin/clients', { method: 'POST', headers: hdr(), body: JSON.stringify(body) });
      const msg = 'Akun dibuat. Username: ' + body.username.toLowerCase() + ' | Password: ' + body.password;
      try { await navigator.clipboard.writeText(msg); toast('Akun dibuat. Kredensial disalin.'); } catch (_) { toast('Akun dibuat'); }
      $('#cName').value = $('#cUser').value = $('#cPw').value = '';
      await load();
    } catch (e) { m.textContent = e.message; }
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('button,a'); if (!t) return;
    if (t.dataset.reset) {
      const pw = genPw();
      if (!confirm('Reset password untuk @' + t.dataset.reset + '? Password baru akan disalin ke clipboard.')) return;
      api('/admin/clients/' + encodeURIComponent(t.dataset.reset) + '/reset', { method: 'POST', headers: hdr(), body: JSON.stringify({ password: pw }) })
        .then(async () => { try { await navigator.clipboard.writeText('Username: ' + t.dataset.reset + ' | Password: ' + pw); toast('Password baru disalin'); } catch (_) { prompt('Password baru:', pw); } })
        .catch(err => toast(err.message));
    } else if (t.dataset.status) act('/admin/campaigns/' + t.dataset.status + '/status', { status: t.dataset.to }, t.dataset.to === 'paused' ? 'Kampanye dijeda' : 'Kampanye aktif');
    else if (t.dataset.dismiss) act('/admin/campaigns/' + t.dataset.dismiss + '/dismiss', {}, 'Laporan ditutup');
  });
  document.addEventListener('change', e => {
    const pl = e.target.closest('select[data-plan]');
    if (pl) {
      let days = 0;
      if (pl.value !== 'free') { const d = prompt('Aktif berapa hari? Kosongkan untuk tanpa batas waktu.', pl.value === 'pro' ? '30' : ''); if (d === null) { load(); return; } days = Number(d) || 0; }
      act('/admin/clients/' + pl.dataset.plan + '/plan', { plan: pl.value, days }, 'Plan diperbarui');
      return;
    }
    const s = e.target.closest('select[data-owner]');
    if (s) act('/admin/campaigns/' + s.dataset.owner + '/owner', { owner: s.value }, 'Pemilik diperbarui');
  });

  $('#aGo').addEventListener('click', login);
  $('#aPw').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
  $('#aLogout').addEventListener('click', logout);
  $('#cCreate').addEventListener('click', createClient);
  $('#cGen').addEventListener('click', () => { $('#cPw').value = genPw(); });
  if (tok()) load();
})();
