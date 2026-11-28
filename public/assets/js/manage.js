/* WIRTIX Twibbon - manage page */
(function () {
  const { $, api, toast, copy } = TW;
  const m = location.pathname.match(/^\/manage\/([^/]+)\/([0-9a-f]{40})/);
  if (!m) { $('#mMsg').hidden = false; return; }
  const slug = m[1], token = m[2];
  const H = { 'X-Manage-Token': token, 'Content-Type': 'application/json' };
  let C = null;

  function fill(c) {
    C = c;
    const v = '?v=' + encodeURIComponent(c.updatedAt || '');
    $('#mTitle').textContent = c.title;
    $('#mSup').textContent = (c.supporters || 0).toLocaleString();
    $('#mDl').textContent = (c.downloads || 0).toLocaleString();
    $('#mRep').textContent = (c.reports || 0).toLocaleString();
    const st = $('#mStatus'); st.textContent = c.status === 'live' ? 'Live' : c.status === 'paused' ? 'Paused' : 'Draft';
    st.className = 'pill' + (c.status === 'live' ? ' on' : '');
    $('#mToggle').textContent = c.status === 'live' ? 'Pause' : 'Resume'; $('#mToggle').hidden = c.status === 'draft';
    const fr = $('#mFrame'); if (c.hasFrame) { fr.src = '/api/assets/' + slug + '/frame' + v; $('#mThumb').src = fr.src; } else fr.removeAttribute('src');
    $('#mFrameName').textContent = slug + '-frame.png'; $('#mFrameMeta').textContent = 'Ratio ' + c.ratio;
    $('#mPackTitle').textContent = 'Sticker pack · ' + c.stickerCount + ' of ' + TW.LIMITS.maxStickers;
    const box = $('#mThumbs'); box.innerHTML = '';
    for (let i = 0; i < c.stickerCount; i++) {
      const d = document.createElement('div'); d.className = 'tile'; d.style.cssText = 'width:100%;height:auto;aspect-ratio:1;cursor:default'; d.innerHTML = '<img alt="" style="width:62%;height:62%">';
      d.querySelector('img').src = '/api/assets/' + slug + '/s/' + i + v; box.appendChild(d);
    }
    if (!c.stickerCount) box.innerHTML = '<span class="hint">Tidak ada stiker.</span>';
    $('#oDefault').checked = !!c.flags.defaultStickers; $('#oText').checked = !!c.flags.allowText; $('#oTransform').checked = c.flags.allowTransform !== false;
    const pub = location.origin + '/t/' + slug;
    $('#mLink').textContent = pub.replace(/^https?:\/\//, ''); $('#mOpen').href = pub;
    $('#eTitle').value = c.title; $('#eDesc').value = c.description || ''; $('#eCap').value = c.caption || ''; $('#eOrg').value = c.organiser || '';
  }
  async function load() {
    try { fill(await api('/campaigns/' + slug + '/manage', { headers: { 'X-Manage-Token': token } })); $('#mMain').hidden = false; TW.save({ slug, title: C.title, manage: location.pathname }); }
    catch (e) { $('#mMsg').hidden = false; }
  }
  const patch = async (body, okMsg) => { fill(await api('/campaigns/' + slug, { method: 'PATCH', headers: H, body: JSON.stringify(body) })); if (okMsg) toast(okMsg); };
  const flags = () => ({ defaultStickers: $('#oDefault').checked, allowText: $('#oText').checked, allowTransform: $('#oTransform').checked });

  $('#mCopy').addEventListener('click', () => copy(location.origin + '/t/' + slug, 'Tautan publik disalin'));
  $('#mToggle').addEventListener('click', async () => {
    try { fill(await api('/campaigns/' + slug + '/status', { method: 'POST', headers: H, body: JSON.stringify({ status: C.status === 'live' ? 'paused' : 'live' }) })); toast(C.status === 'live' ? 'Kampanye aktif' : 'Kampanye dijeda'); }
    catch (e) { toast(e.message); }
  });
  $('#mEdit').addEventListener('click', () => { $('#mSaveMsg').textContent = ''; $('#eDlg').showModal(); });
  $('#eCancel').addEventListener('click', () => { $('#eDlg').close(); fill(C); });
  $('#mSave').addEventListener('click', async () => {
    const msg = $('#mSaveMsg'); msg.textContent = '';
    try { await patch({ title: $('#eTitle').value, description: $('#eDesc').value, caption: $('#eCap').value, organiser: $('#eOrg').value, flags: flags() }, 'Changes saved'); $('#eDlg').close(); }
    catch (e) { msg.className = 'err'; msg.textContent = e.message; }
  });

  $('#mFrameFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const msg = $('#mFrameMsg'); msg.className = 'hint'; msg.textContent = 'Memeriksa...';
    const r = await TW.validateFrame(f);
    if (!r.ok) { msg.className = 'err'; msg.textContent = r.checks.filter(c => !c.ok).map(c => c.note || c.label).join(' '); return; }
    if (r.ratio !== C.ratio) { msg.className = 'err'; msg.textContent = 'Frame baru harus memakai rasio yang sama (' + C.ratio + ').'; return; }
    try {
      msg.textContent = 'Mengunggah...';
      await api('/campaigns/' + slug + '/frame', { method: 'PUT', headers: { 'X-Manage-Token': token, 'Content-Type': 'image/png' }, body: f });
      msg.className = 'ok'; msg.textContent = 'Frame diganti'; await load();
    } catch (err) { msg.className = 'err'; msg.textContent = err.message; }
  });

  $('#mPackFiles').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    const msg = $('#mPackMsg'); msg.className = 'hint';
    if (files.length > TW.LIMITS.maxStickers) { msg.className = 'err'; msg.textContent = 'Maksimal ' + TW.LIMITS.maxStickers + ' stickers.'; return; }
    const bad = [];
    for (const f of files) { const r = await TW.validateSticker(f); if (!r.ok) bad.push(f.name + ': ' + r.errs.join(', ')); }
    if (bad.length) { msg.className = 'err'; msg.textContent = 'Tidak ada yang diubah. ' + bad.join(' | '); return; }
    try {
      msg.textContent = 'Mengganti paket...';
      await api('/campaigns/' + slug + '/stickers', { method: 'DELETE', headers: { 'X-Manage-Token': token } });
      for (let i = 0; i < files.length; i++) {
        msg.textContent = 'Mengunggah ' + (i + 1) + '/' + files.length + '...';
        await api('/campaigns/' + slug + '/stickers/' + i, { method: 'PUT', headers: { 'X-Manage-Token': token, 'Content-Type': 'image/png' }, body: files[i] });
      }
      msg.className = 'ok'; msg.textContent = 'Paket diganti'; await load();
    } catch (err) { msg.className = 'err'; msg.textContent = err.message + '. Upload the pack again.'; await load(); }
  });


  $('#mAddFiles').addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    const msg = $('#mPackMsg'); msg.className = 'hint';
    if (C.stickerCount + files.length > TW.LIMITS.maxStickers) { msg.className = 'err'; msg.textContent = 'Maksimal ' + TW.LIMITS.maxStickers + ' stickers. You have ' + C.stickerCount + '.'; return; }
    const bad = [];
    for (const f of files) { const r = await TW.validateSticker(f); if (!r.ok) bad.push(f.name + ': ' + r.errs.join(', ')); }
    if (bad.length) { msg.className = 'err'; msg.textContent = 'Tidak ada yang ditambahkan. ' + bad.join(' | '); return; }
    try {
      for (let i = 0; i < files.length; i++) { msg.textContent = 'Mengunggah ' + (i + 1) + '/' + files.length + '...'; await api('/campaigns/' + slug + '/stickers/' + (C.stickerCount + i), { method: 'PUT', headers: { 'X-Manage-Token': token, 'Content-Type': 'image/png' }, body: files[i] }); }
      msg.className = 'ok'; msg.textContent = 'Stiker ditambahkan'; await load();
    } catch (err) { msg.className = 'err'; msg.textContent = err.message; await load(); }
  });

  $('#mDelete').addEventListener('click', async () => {
    if (!confirm('Hapus kampanye ini secara permanen? Tautan publik akan berhenti berfungsi.')) return;
    try { await api('/campaigns/' + slug, { method: 'DELETE', headers: { 'X-Manage-Token': token } }); TW.unsave(slug); location.href = '/'; }
    catch (e) { toast(e.message); }
  });

  load();
})();
