// Campaign link previews: put each campaign's own title, description and frame into the page meta tags,
// so WhatsApp, Instagram, X and search engines show the campaign instead of the generic WIRTIX card.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default async (request, context) => {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/t\/([a-z0-9-]{3,40})\/?$/);
  const res = await context.next();
  if (!m || !(res.headers.get("content-type") || "").includes("text/html")) return res;
  let c;
  try {
    const r = await fetch(new URL("/api/campaigns/" + m[1], url.origin));
    if (!r.ok) return res;
    c = await r.json();
  } catch (e) {
    return res;
  }
  const slug = m[1];
  const title = esc((c.title || "Twibbon") + " - Twibbon");
  const desc = esc(c.description || "Ikut dukung " + (c.title || "kampanye ini") + ". Tambahkan fotomu ke frame resmi dan bagikan.");
  const page = url.origin + "/t/" + slug;
  const img = url.origin + "/api/assets/" + slug + "/frame?v=" + encodeURIComponent(c.updatedAt || "");
  let html = await res.text();
  const set = (re, val) => { html = html.replace(re, val); };
  set(/<title>[^<]*<\/title>/, "<title>" + title + "</title>");
  set(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + desc + '">');
  set(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + page + '">');
  set(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + title + '">');
  set(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + desc + '">');
  set(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + page + '">');
  set(/<meta property="og:image" content="[^"]*">/, '<meta property="og:image" content="' + img + '">');
  set(/<meta property="og:image:width" content="[^"]*">/, '<meta property="og:image:width" content="1080">');
  set(/<meta property="og:image:height" content="[^"]*">/, '<meta property="og:image:height" content="' + (c.ratio === "9:16" ? 1920 : c.ratio === "4:5" ? 1350 : 1080) + '">');
  set(/<meta property="og:image:alt" content="[^"]*">/, '<meta property="og:image:alt" content="' + esc("Frame " + (c.title || "")) + '">');
  set(/<meta name="twitter:card" content="[^"]*">/, '<meta name="twitter:card" content="summary">');
  set(/<meta name="twitter:title" content="[^"]*">/, '<meta name="twitter:title" content="' + title + '">');
  set(/<meta name="twitter:description" content="[^"]*">/, '<meta name="twitter:description" content="' + desc + '">');
  set(/<meta name="twitter:image" content="[^"]*">/, '<meta name="twitter:image" content="' + img + '">');
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  return new Response(html, { status: res.status, headers });
};

export const config = { path: "/t/*" };
