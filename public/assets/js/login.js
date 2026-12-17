(() => {
  const { $, api } = TW;
  try { if (localStorage.getItem('tw_client')) { location.replace('/app'); return; } } catch (_) {}
  async function go() {
    const m = $('#lMsg'); m.textContent = '';
    const username = $('#lUser').value.trim(), password = $('#lPw').value;
    if (!username || !password) { m.textContent = 'Isi username dan password.'; return; }
    const b = $('#lGo'); b.disabled = true;
    try {
      const r = await api('/client/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      try { localStorage.setItem('tw_client', r.token); } catch (_) {}
      location.href = '/app';
    } catch (e) { m.textContent = e.message; b.disabled = false; }
  }
  $('#lGo').addEventListener('click', go);
  $('#lPw').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
})();
