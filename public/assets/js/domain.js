/* Custom domain: on a client's own domain, the home page sends visitors to that client's campaign. */
(function () {
  var h = location.hostname;
  if (/(^|\.)usewirtix\.com$|netlify\.app$|^localhost$|^127\./.test(h)) return;
  document.documentElement.style.visibility = 'hidden';
  fetch('/api/domain?host=' + encodeURIComponent(h)).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (d && d.campaigns && d.campaigns.length) { location.replace('/t/' + d.campaigns[0].slug); return; }
    document.documentElement.style.visibility = '';
  }).catch(function () { document.documentElement.style.visibility = ''; });
})();
