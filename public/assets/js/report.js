(() => {
  const $ = s => document.querySelector(s);
  const slug = new URLSearchParams(location.search).get('slug') || '';
  let t = ''; try { t = localStorage.getItem('tw_client') || ''; } catch (_) {}
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  $('#pr').addEventListener('click', () => window.print());
  if (!t) { $('#st').textContent = 'Masuk ke dashboard dulu untuk membuka laporan.'; return; }
  fetch('/api/client/campaigns/' + encodeURIComponent(slug) + '/stats', { headers: { Authorization: 'Bearer ' + t } }).then(r => r.json().then(d => ({ ok: r.ok, d }))).then(({ ok, d }) => {
    if (!ok) { $('#st').textContent = d.error || 'Laporan tidak tersedia.'; return; }
    if (d.locked) { $('#st').textContent = 'Laporan PDF tersedia di plan Pro atau Event Pass.'; return; }
    $('#st').textContent = 'Klik Save as PDF, lalu pilih "Save as PDF" di dialog cetak.';
    document.title = d.title + ' - Campaign report';
    $('#t').textContent = d.title;
    $('#by').textContent = (d.organiser ? d.organiser + ' · ' : '') + 'twibbon.usewirtix.com/t/' + d.slug;
    if (d.brandLogo) { $('#lg').src = d.brandLogo; $('#lg').hidden = false; }
    const wk = d.daily.slice(-7).reduce((n, x) => n + x.n, 0);
    $('#kS').textContent = d.supporters.toLocaleString('id-ID'); $('#kD').textContent = d.downloads.toLocaleString('id-ID'); $('#k7').textContent = wk.toLocaleString('id-ID'); $('#kK').textContent = d.stickersUsed.toLocaleString('id-ID');
    const rows = d.daily.slice().reverse().filter(x => x.n).slice(0, 18).map(x => `<tr><td>${x.d}</td><td>${x.n}</td></tr>`).join('');
    $('#tb').innerHTML = '<tr><th>Date</th><th>Downloads</th></tr>' + (rows || '<tr><td>Belum ada unduhan</td><td></td></tr>');
    const lab = { whatsapp: 'WhatsApp', instagram: 'Instagram', direct: 'Direct', other: 'Other' };
    $('#src').innerHTML = Object.keys(lab).map(k => `<tr><td>${lab[k]}</td><td>${(d.sources[k] || 0).toLocaleString('id-ID')}</td></tr>`).join('');
    $('#stk').innerHTML = d.stickers.length ? d.stickers.map(s => `<tr><td>${esc(s.key[0] === 'd' ? s.key.slice(2) : 'Sticker ' + (Number(s.key.slice(1)) + 1))}</td><td>${s.n}</td></tr>`).join('') : '<tr><td>Belum ada</td><td></td></tr>';
    $('#gen').textContent = 'Dibuat ' + new Date().toLocaleString('id-ID');
    const cv = $('#ch'), x = cv.getContext('2d'), W = cv.width, H = cv.height, pl = 50, pb = 34, pt = 12, max = Math.max(4, ...d.daily.map(q => q.n)), bw = (W - pl - 10) / d.daily.length;
    x.font = '22px Montserrat, Arial'; x.fillStyle = '#5B6475'; x.strokeStyle = '#EEF1F5';
    for (let i = 0; i <= 4; i++) { const y = pt + (H - pt - pb) * (1 - i / 4); x.beginPath(); x.moveTo(pl, y); x.lineTo(W - 10, y); x.stroke(); x.textAlign = 'right'; x.fillText(Math.round(max * i / 4), pl - 8, y + 7); }
    x.fillStyle = '#D4AF37';
    d.daily.forEach((q, i) => { const h = (H - pt - pb) * q.n / max; x.fillRect(pl + i * bw + 3, H - pb - h, bw - 6, h); });
    x.fillStyle = '#5B6475'; x.textAlign = 'left'; x.fillText(d.daily[0].d, pl, H - 6); x.textAlign = 'right'; x.fillText(d.daily[d.daily.length - 1].d, W - 10, H - 6);
    $('#pg').hidden = false;
  }).catch(() => { $('#st').textContent = 'Gagal memuat laporan.'; });
})();
