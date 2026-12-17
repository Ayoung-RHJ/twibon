// WIRTIX Twibbon API - one Netlify Function, storage = Netlify Blobs.
import { getStore } from "@netlify/blobs";

export const config = { path: "/api/*" };

const LIMITS = { frame: 2 * 1024 * 1024, sticker: 500 * 1024, maxStickers: 20 };
const RESERVED = new Set(["api", "manage", "create", "guidelines", "t", "assets", "admin", "login", "app", "report", "brand", "billing", "v1", "domain", "static", "www", "wirtix", "usewirtix"]);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const campaigns = () => getStore({ name: "campaigns", consistency: "strong" });
const assets = () => getStore({ name: "assets", consistency: "strong" });
const clients = () => getStore({ name: "clients", consistency: "strong" });
const USER_RE = /^[a-z0-9._-]{3,30}$/;
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const enc = new TextEncoder();
const env = (k) => (typeof Netlify !== "undefined" && Netlify.env ? Netlify.env.get(k) : process.env[k]) || "";

async function hashPw(pw, saltHex) {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return { salt: hex(salt), hash: hex(bits) };
}
async function hmac(msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(env("SESSION_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}
const safeEq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
async function adminToken() { const exp = Date.now() + 12 * 3600e3; return exp + "." + (await hmac("admin." + exp)); }
async function isAdmin(req) {
  if (!env("SESSION_SECRET")) return false;
  const t = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const [exp, sig] = t.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEq(sig, await hmac("admin." + exp));
}
async function clientToken(u) { const exp = Date.now() + 14 * 24 * 3600e3; return u + ":" + exp + ":" + (await hmac("client." + u + "." + exp)); }
async function clientFrom(req) {
  if (!env("SESSION_SECRET")) return null;
  const t = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const [u, exp, sig] = t.split(":");
  if (!u || !exp || !sig || Number(exp) < Date.now() || !USER_RE.test(u)) return null;
  if (!safeEq(sig, await hmac("client." + u + "." + exp))) return null;
  const c = await clients().get(u, { type: "json" });
  return c ? c : null;
}
const SRC = new Set(["whatsapp", "instagram", "direct", "other"]);
async function verifyTurnstile(token, ip) {
  const secret = env("TURNSTILE_SECRET");
  if (!secret) return true;
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const d = await r.json().catch(() => ({}));
  return !!d.success;
}

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (msg, status = 400) => json({ error: msg }, status);

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const newToken = () => hex(crypto.getRandomValues(new Uint8Array(20)));
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const isPng = (u8) => u8.length > 8 && PNG.every((b, i) => u8[i] === b);

async function getCampaign(slug) {
  if (!SLUG_RE.test(slug)) return null;
  return await campaigns().get(slug, { type: "json" });
}
async function authed(req, slug) {
  const c = await getCampaign(slug);
  if (!c) return { error: fail("Kampanye tidak ditemukan", 404) };
  const token = req.headers.get("x-manage-token") || "";
  if (!token && c.owner) { const cl = await clientFrom(req); if (cl && cl.username === c.owner) return { c, client: cl }; }
  if (!token || (await sha256(token)) !== c.tokenHash) return { error: fail("Tautan kelola tidak valid", 403) };
  return { c };
}
const index = () => getStore({ name: "index", consistency: "strong" });
const PRICES = { pro_month: 99000, pro_year: 790000, event_pass: 249000 };
const ITEM_NAME = { pro_month: "WIRTIX Twibbon Pro (1 bulan)", pro_year: "WIRTIX Twibbon Pro (1 tahun)", event_pass: "WIRTIX Twibbon Event Pass" };
const MAX_FRAMES = 10;
const planOf = (cl) => {
  if (!cl || !cl.plan || cl.plan === "free") return "free";
  if (cl.planUntil && Date.parse(cl.planUntil) < Date.now()) return "free";
  return cl.plan;
};
const getClient = async (u) => (u ? await clients().get(u, { type: "json" }) : null);
function feats(c, cl) {
  const plan = planOf(cl);
  const pass = !!(c && c.passUntil && Date.parse(c.passUntil) > Date.now());
  const pro = plan === "pro" || plan === "business" || pass;
  return { plan, pass, pro, business: plan === "business", maxFrames: pro ? MAX_FRAMES : 1 };
}
const publicView = (c, cl) => {
  const f = feats(c, cl);
  const brand = (f.pro && cl && cl.brand) || {};
  return {
    slug: c.slug, title: c.title, description: c.description, caption: c.caption, organiser: c.organiser,
    status: c.status, ratio: c.ratio, flags: c.flags, stickerCount: c.stickerCount,
    supporters: c.supporters, updatedAt: c.updatedAt,
    frameCount: Math.min(c.frameCount || 1, f.maxFrames),
    brand: { color: brand.color || "", logo: brand.logo ? "/api/brand-logo/" + cl.username + "?v=" + encodeURIComponent(brand.logo) : "" },
    badge: !(f.pro && (brand.hideBadge || (f.business && brand.whiteLabel))),
    whiteLabel: f.business && !!brand.whiteLabel,
  };
};
async function liveCount(owner, exceptSlug) {
  const cp = await campaigns().list(); let n = 0;
  for (const k of cp.blobs) {
    if (k.key === exceptSlug) continue;
    const c = await campaigns().get(k.key, { type: "json" });
    if (c && c.owner === owner && c.status === "live" && !(c.passUntil && Date.parse(c.passUntil) > Date.now())) n++;
  }
  return n;
}
async function freeLimit(c) {
  if (!c.owner) return null;
  const cl = await getClient(c.owner);
  if (feats(c, cl).pro) return null;
  if ((await liveCount(c.owner, c.slug)) >= 1) return fail("Plan Free hanya untuk 1 kampanye aktif. Jeda kampanye lain atau upgrade ke Pro.", 402);
  return null;
}

// ---- Paylabs ----
const pemBody = (pem) => pem.replace(/-----[^-]+-----/g, "").replace(/\\n|\s+/g, "");
const b64ToBuf = (b) => Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0));
const bufToB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function rsaSign(text) {
  const key = await crypto.subtle.importKey("pkcs8", b64ToBuf(pemBody(env("PAYLABS_PRIVATE_KEY"))), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  return bufToB64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(text)));
}
async function rsaVerify(text, sigB64) {
  try {
    const key = await crypto.subtle.importKey("spki", b64ToBuf(pemBody(env("PAYLABS_PUBLIC_KEY"))), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64ToBuf(sigB64), enc.encode(text));
  } catch (e) { return false; }
}
const plTime = () => { const d = new Date(Date.now() + 7 * 3600e3).toISOString().replace("Z", ""); return d.slice(0, 23) + "+07:00"; };
const payEnabled = () => !!(env("PAYLABS_MERCHANT_ID") && env("PAYLABS_PRIVATE_KEY") && env("PAYLABS_BASE_URL"));
async function plHeaders(path, bodyStr) {
  const ts = plTime();
  const sig = await rsaSign("POST:" + path + ":" + (await sha256(bodyStr)) + ":" + ts);
  return { "content-type": "application/json;charset=utf-8", "x-timestamp": ts, "x-signature": sig, "x-partner-id": env("PAYLABS_MERCHANT_ID"), "x-request-id": newToken().slice(0, 32) };
}
async function applyOrder(o) {
  if (o.item === "event_pass") {
    const c = await getCampaign(o.slug); if (!c) return;
    const base = c.passUntil && Date.parse(c.passUntil) > Date.now() ? Date.parse(c.passUntil) : Date.now();
    c.passUntil = new Date(base + 60 * 86400e3).toISOString(); c.updatedAt = new Date().toISOString();
    await campaigns().setJSON(c.slug, c);
  } else {
    const cl = await getClient(o.username); if (!cl) return;
    const days = o.item === "pro_year" ? 365 : 30;
    const cur = planOf(cl);
    if (cur === "business") return;
    const base = cur === "pro" && cl.planUntil && Date.parse(cl.planUntil) > Date.now() ? Date.parse(cl.planUntil) : Date.now();
    cl.plan = "pro"; cl.planUntil = new Date(base + days * 86400e3).toISOString();
    await clients().setJSON(cl.username, cl);
  }
}

// ---- Netlify domains ----
async function netlifyAliases(siteId, fn) {
  const tok = env("NETLIFY_TOKEN"); if (!tok || !siteId) throw new Error("Custom domain belum diaktifkan. Hubungi tim WIRTIX.");
  const h = { authorization: "Bearer " + tok, "content-type": "application/json" };
  const r = await fetch("https://api.netlify.com/api/v1/sites/" + siteId, { headers: h });
  if (!r.ok) throw new Error("Gagal membaca pengaturan situs (" + r.status + ")");
  const site = await r.json();
  const next = fn(site.domain_aliases || []);
  const u = await fetch("https://api.netlify.com/api/v1/sites/" + siteId, { method: "PATCH", headers: h, body: JSON.stringify({ domain_aliases: next }) });
  if (!u.ok) throw new Error("Gagal mendaftarkan domain (" + u.status + "). Pastikan domain belum dipakai situs lain.");
  return site;
}
const HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const privateView = (c) => {
  const { tokenHash, ...rest } = c;
  return rest;
};

async function readBinary(req, max) {
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length > max) return { error: fail("File terlalu besar (maks. " + Math.round(max / 1024) + " KB)", 413) };
  if (!isPng(buf)) return { error: fail("File harus berupa gambar PNG") };
  return { buf };
}

export default async (req, context) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = req.method;
  try {
    // GET /api/slug-check?slug=
    if (parts[0] === "slug-check" && method === "GET") {
      const slug = (url.searchParams.get("slug") || "").toLowerCase();
      if (!SLUG_RE.test(slug)) return json({ available: false, reason: "Gunakan 3-40 huruf, angka, atau tanda hubung" });
      if (RESERVED.has(slug)) return json({ available: false, reason: "Tautan ini dicadangkan" });
      return json({ available: !(await getCampaign(slug)) });
    }

    // POST /api/campaigns  (create draft)
    if (parts[0] === "campaigns" && parts.length === 1 && method === "POST") {
      const b = await req.json().catch(() => null);
      if (!b) return fail("Permintaan tidak valid");
      const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("cf-connecting-ip") || "";
      if (!(await verifyTurnstile(b.cfToken, ip))) return fail("Verifikasi keamanan gagal. Muat ulang halaman lalu coba lagi.", 403);
      const slug = clean(b.slug, 40).toLowerCase();
      if (!SLUG_RE.test(slug) || RESERVED.has(slug)) return fail("Tautan ini tidak diizinkan");
      if (await getCampaign(slug)) return fail("Tautan ini sudah dipakai", 409);
      const title = clean(b.title, 80);
      if (title.length < 3) return fail("Judul terlalu pendek");
      const token = newToken();
      const now = new Date().toISOString();
      const cl = await clientFrom(req);
      const c = {
        owner: cl ? cl.username : "",
        slug, tokenHash: await sha256(token), title,
        description: clean(b.description, 400), caption: clean(b.caption, 300),
        organiser: clean(b.organiser, 80), email: clean(b.email, 120),
        ratio: ["1:1", "4:5", "9:16"].includes(b.ratio) ? b.ratio : "1:1",
        flags: {
          defaultStickers: !!(b.flags && b.flags.defaultStickers),
          allowText: !!(b.flags && b.flags.allowText),
          allowTransform: !(b.flags && b.flags.allowTransform === false),
        },
        status: "draft", hasFrame: false, stickerCount: 0, supporters: 0, downloads: 0, reports: 0, reportLog: [],
        createdAt: now, updatedAt: now,
      };
      await campaigns().setJSON(slug, c);
      return json({ slug, token }, 201);
    }

    if (parts[0] === "campaigns" && parts[1]) {
      const slug = parts[1].toLowerCase();
      const sub = parts[2];

      // GET /api/campaigns/:slug  (public)
      if (!sub && method === "GET") {
        const c = await getCampaign(slug);
        if (!c || c.status === "draft") return fail("Kampanye tidak ditemukan", 404);
        return json(publicView(c, await getClient(c.owner)));
      }
      // PATCH details
      if (!sub && method === "PATCH") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const b = await req.json().catch(() => ({}));
        const c = a.c;
        if (b.title !== undefined) { const t = clean(b.title, 80); if (t.length < 3) return fail("Judul terlalu pendek"); c.title = t; }
        if (b.description !== undefined) c.description = clean(b.description, 400);
        if (b.caption !== undefined) c.caption = clean(b.caption, 300);
        if (b.organiser !== undefined) c.organiser = clean(b.organiser, 80);
        if (b.flags) c.flags = { defaultStickers: !!b.flags.defaultStickers, allowText: !!b.flags.allowText, allowTransform: b.flags.allowTransform !== false };
        c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(slug, c);
        return json(privateView(c));
      }
      // DELETE campaign
      if (!sub && method === "DELETE") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const list = await assets().list({ prefix: slug + "/" });
        for (const k of list.blobs) await assets().delete(k.key);
        await campaigns().delete(slug);
        return json({ ok: true });
      }
      // PUT frame
      if (sub === "frame" && method === "PUT") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const r = await readBinary(req, LIMITS.frame); if (r.error) return r.error;
        await assets().set(slug + "/frame", r.buf);
        a.c.hasFrame = true; a.c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(slug, a.c);
        return json({ ok: true });
      }
      // PUT sticker /stickers/:i   |  DELETE /stickers (clear)
      if (sub === "stickers" && parts[3] !== undefined && method === "PUT") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const i = Number(parts[3]);
        if (!Number.isInteger(i) || i < 0 || i >= LIMITS.maxStickers) return fail("Nomor stiker di luar batas");
        const r = await readBinary(req, LIMITS.sticker); if (r.error) return r.error;
        await assets().set(slug + "/s/" + i, r.buf);
        a.c.stickerCount = Math.max(a.c.stickerCount, i + 1); a.c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(slug, a.c);
        return json({ ok: true });
      }
      if (sub === "stickers" && parts[3] === undefined && method === "DELETE") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const list = await assets().list({ prefix: slug + "/s/" });
        for (const k of list.blobs) await assets().delete(k.key);
        a.c.stickerCount = 0; a.c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(slug, a.c);
        return json({ ok: true });
      }
      // PUT/DELETE extra frames /frames/:i (1..9)
      if (sub === "frames" && parts[3] !== undefined && (method === "PUT" || method === "DELETE")) {
        const a = await authed(req, slug); if (a.error) return a.error;
        const i = Number(parts[3]);
        const f = feats(a.c, a.client || (await getClient(a.c.owner)));
        const n = a.c.frameCount || 1;
        if (!Number.isInteger(i) || i < 1 || i >= MAX_FRAMES) return fail("Nomor frame di luar batas");
        if (method === "PUT") {
          if (i >= f.maxFrames) return fail("Multiple frames tersedia mulai plan Pro atau Event Pass", 402);
          if (i > n) return fail("Tambahkan frame secara berurutan");
          const r = await readBinary(req, LIMITS.frame); if (r.error) return r.error;
          await assets().set(slug + "/f/" + i, r.buf);
          a.c.frameCount = Math.max(n, i + 1);
        } else {
          if (i >= n) return fail("Frame tidak ditemukan", 404);
          for (let j = i; j < n - 1; j++) { const nx = await assets().get(slug + "/f/" + (j + 1), { type: "arrayBuffer" }); if (nx) await assets().set(slug + "/f/" + j, nx); }
          await assets().delete(slug + "/f/" + (n - 1));
          a.c.frameCount = n - 1;
        }
        a.c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(slug, a.c);
        return json({ ok: true, frameCount: a.c.frameCount });
      }
      // POST publish / status
      if ((sub === "publish" || sub === "status") && method === "POST") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const b = await req.json().catch(() => ({}));
        let next = sub === "publish" ? "live" : b.status;
        if (!["live", "paused"].includes(next)) return fail("Status tidak valid");
        if (next === "live" && !a.c.hasFrame) return fail("Unggah frame sebelum menerbitkan");
        if (next === "live" && a.c.status !== "live") { const lim = await freeLimit(a.c); if (lim) return lim; }
        a.c.status = next; a.c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(slug, a.c);
        return json(privateView(a.c));
      }
      // GET manage view
      if (sub === "manage" && method === "GET") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const f = feats(a.c, await getClient(a.c.owner));
        return json({ ...privateView(a.c), frameCount: a.c.frameCount || 1, maxFrames: f.maxFrames, pro: f.pro, plan: f.plan, pass: f.pass });
      }
      // POST count (supporter downloaded)
      if (sub === "count" && method === "POST") {
        const c = await getCampaign(slug);
        if (!c || c.status !== "live") return fail("Kampanye tidak tersedia", 404);
        const b = await req.json().catch(() => ({}));
        c.downloads += 1; if (b.first) c.supporters += 1;
        const src = SRC.has(b.src) ? b.src : "direct";
        c.sources = c.sources || {}; c.sources[src] = (c.sources[src] || 0) + 1;
        if (Array.isArray(b.stickers)) {
          c.stickerUse = c.stickerUse || {};
          for (const k of b.stickers.slice(0, 30)) {
            const key = clean(k, 24); if (!/^(c\d{1,2}|d:[a-z0-9_-]{1,20})$/.test(key)) continue;
            if (c.stickerUse[key] !== undefined || Object.keys(c.stickerUse).length < 60) c.stickerUse[key] = (c.stickerUse[key] || 0) + 1;
          }
        }
        const d = today(); c.daily = c.daily || {}; c.daily[d] = (c.daily[d] || 0) + 1;
        const keys = Object.keys(c.daily).sort(); while (keys.length > 35) delete c.daily[keys.shift()];
        await campaigns().setJSON(slug, c);
        return json({ supporters: c.supporters, downloads: c.downloads });
      }
      // POST report
      if (sub === "report" && method === "POST") {
        const c = await getCampaign(slug);
        if (!c || c.status === "draft") return fail("Kampanye tidak ditemukan", 404);
        const b = await req.json().catch(() => ({}));
        c.reports += 1;
        c.reportLog = [...(c.reportLog || []), { at: new Date().toISOString(), reason: clean(b.reason, 200) }].slice(-50);
        await campaigns().setJSON(slug, c);
        return json({ ok: true });
      }
    }

    // ---- Client area ----
    if (parts[0] === "client") {
      if (parts[1] === "login" && method === "POST") {
        const b = await req.json().catch(() => ({}));
        const u = clean(b.username, 30).toLowerCase();
        const cl = USER_RE.test(u) ? await clients().get(u, { type: "json" }) : null;
        const ok = cl && safeEq((await hashPw(String(b.password || ""), cl.salt)).hash, cl.pwHash);
        if (!ok) { await new Promise((r) => setTimeout(r, 800)); return fail("Username atau password salah", 401); }
        return json({ token: await clientToken(u), name: cl.name, username: u });
      }
      const me = await clientFrom(req);
      if (!me) return fail("Sesi berakhir. Masuk lagi.", 401);
      const owned = async () => {
        const cp = await campaigns().list(); const out = [];
        for (const k of cp.blobs) { const c = await campaigns().get(k.key, { type: "json" }); if (c && c.owner === me.username && c.status !== "draft") out.push(c); }
        return out;
      };
      const lastDays = (c, n) => {
        const out = [];
        for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.now() + 7 * 3600e3 - i * 86400e3).toISOString().slice(0, 10); out.push({ d, n: (c.daily && c.daily[d]) || 0 }); }
        return out;
      };
      if (parts[1] === "me" && method === "GET") {
        const list = await owned();
        const rows = list.map((c) => ({
          slug: c.slug, title: c.title, status: c.status, supporters: c.supporters || 0,
          week: lastDays(c, 7).reduce((n, x) => n + x.n, 0), updatedAt: c.updatedAt,
          passUntil: c.passUntil && Date.parse(c.passUntil) > Date.now() ? c.passUntil : null,
        })).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
        const pf = feats(null, me);
        const brand = me.brand || {};
        return json({
          name: me.name, username: me.username, phone: me.phone || "",
          plan: pf.plan, planUntil: pf.plan === "free" ? null : me.planUntil || null, payEnabled: payEnabled(),
          brand: { color: brand.color || "", hideBadge: !!brand.hideBadge, whiteLabel: !!brand.whiteLabel, logo: brand.logo ? "/api/brand-logo/" + me.username + "?v=" + encodeURIComponent(brand.logo) : "" },
          domain: me.domain || null, apiKeyLast4: me.apiKeyLast4 || "",
          prices: PRICES,
          stats: { supporters: rows.reduce((n, r) => n + r.supporters, 0), week: rows.reduce((n, r) => n + r.week, 0), live: rows.filter((r) => r.status === "live").length },
          campaigns: rows,
        });
      }
      if (parts[1] === "password" && method === "POST") {
        const b = await req.json().catch(() => ({}));
        if (!safeEq((await hashPw(String(b.current || ""), me.salt)).hash, me.pwHash)) return fail("Password saat ini salah", 403);
        const pw = String(b.next || "");
        if (pw.length < 8) return fail("Password baru minimal 8 karakter");
        const h = await hashPw(pw); me.salt = h.salt; me.pwHash = h.hash;
        await clients().setJSON(me.username, me);
        return json({ ok: true });
      }
      if (parts[1] === "campaigns" && parts[2] && method !== "OPTIONS") {
        const c = await getCampaign(parts[2].toLowerCase());
        if (!c || c.owner !== me.username) return fail("Kampanye tidak ditemukan", 404);
        if (parts[3] === "stats" && method === "GET") {
          const daily = lastDays(c, 30);
          const su = c.stickerUse || {};
          if (!feats(c, me).pro) return json({ locked: true, slug: c.slug, title: c.title, status: c.status, updatedAt: c.updatedAt, supporters: c.supporters || 0, downloads: c.downloads || 0, today: daily[daily.length - 1].n });
          return json({ locked: false, organiser: c.organiser || "", brandLogo: me.brand && me.brand.logo ? "/api/brand-logo/" + me.username + "?v=" + encodeURIComponent(me.brand.logo) : "",
            slug: c.slug, title: c.title, status: c.status, updatedAt: c.updatedAt, supporters: c.supporters || 0, downloads: c.downloads || 0,
            today: daily[daily.length - 1].n, stickersUsed: Object.values(su).reduce((n, x) => n + x, 0), daily,
            sources: { whatsapp: 0, instagram: 0, direct: 0, other: 0, ...(c.sources || {}) },
            stickers: Object.entries(su).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([key, n]) => ({ key, n })),
          });
        }
        if (parts[3] === "status" && method === "POST") {
          const b = await req.json().catch(() => ({}));
          if (!["live", "paused"].includes(b.status)) return fail("Status tidak valid");
          if (b.status === "live" && !c.hasFrame) return fail("Kampanye belum punya frame");
          if (b.status === "live" && c.status !== "live") { const lim = await freeLimit(c); if (lim) return lim; }
          c.status = b.status; c.updatedAt = new Date().toISOString();
          await campaigns().setJSON(c.slug, c);
          return json({ ok: true });
        }
      }
      // ---- plan, brand, domain, api key, checkout ----
      const myFeats = feats(null, me);
      if (parts[1] === "phone" && method === "POST") {
        const b = await req.json().catch(() => ({}));
        const ph = String(b.phone || "").replace(/[^0-9+]/g, "");
        if (!/^\+?[0-9]{9,15}$/.test(ph)) return fail("Nomor WhatsApp tidak valid");
        me.phone = ph; await clients().setJSON(me.username, me);
        return json({ ok: true });
      }
      if (parts[1] === "brand" && !parts[2] && method === "POST") {
        if (!myFeats.pro) return fail("Brand kit tersedia mulai plan Pro", 402);
        const b = await req.json().catch(() => ({}));
        me.brand = me.brand || {};
        if (b.color !== undefined) { const col = String(b.color || "").trim(); if (col && !/^#[0-9a-fA-F]{6}$/.test(col)) return fail("Warna harus format #RRGGBB"); me.brand.color = col; }
        if (b.hideBadge !== undefined) me.brand.hideBadge = !!b.hideBadge;
        if (b.whiteLabel !== undefined) { if (!myFeats.business && b.whiteLabel) return fail("White-label tersedia di plan Business", 402); me.brand.whiteLabel = !!b.whiteLabel; }
        await clients().setJSON(me.username, me);
        return json({ ok: true, brand: me.brand });
      }
      if (parts[1] === "brand" && parts[2] === "logo" && method === "PUT") {
        if (!myFeats.pro) return fail("Brand kit tersedia mulai plan Pro", 402);
        const buf = new Uint8Array(await req.arrayBuffer());
        if (buf.length > 300 * 1024) return fail("Logo maks. 300 KB", 413);
        if (!isPng(buf)) return fail("Logo harus PNG (latar transparan disarankan)");
        await assets().set("brand/" + me.username + "/logo", buf);
        me.brand = me.brand || {}; me.brand.logo = new Date().toISOString();
        await clients().setJSON(me.username, me);
        return json({ ok: true, brand: me.brand });
      }
      if (parts[1] === "brand" && parts[2] === "logo" && method === "DELETE") {
        await assets().delete("brand/" + me.username + "/logo");
        me.brand = me.brand || {}; me.brand.logo = ""; await clients().setJSON(me.username, me);
        return json({ ok: true, brand: me.brand });
      }
      if (parts[1] === "domain" && method === "POST" && !parts[2]) {
        if (!myFeats.business) return fail("Custom domain tersedia di plan Business", 402);
        const b = await req.json().catch(() => ({}));
        const host = clean(b.host, 253).toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        if (!HOST_RE.test(host) || /usewirtix\.com$|netlify\.app$/.test(host)) return fail("Domain tidak valid");
        const taken = await index().get("domain:" + host, { type: "json" });
        if (taken && taken.username !== me.username) return fail("Domain sudah dipakai akun lain", 409);
        const old = me.domain && me.domain.host;
        try { await netlifyAliases(context && context.site && context.site.id, (al) => [...al.filter((d) => d !== old), host]); } catch (e) { return fail(e.message, 502); }
        if (old && old !== host) await index().delete("domain:" + old);
        await index().setJSON("domain:" + host, { username: me.username });
        me.domain = { host, status: "pending", at: new Date().toISOString() };
        await clients().setJSON(me.username, me);
        return json({ ok: true, domain: me.domain });
      }
      if (parts[1] === "domain" && parts[2] === "verify" && method === "POST") {
        if (!me.domain) return fail("Belum ada domain");
        const r = await fetch("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(me.domain.host) + "&type=CNAME", { headers: { accept: "application/dns-json" } }).then((x) => x.json()).catch(() => ({}));
        const ok = (r.Answer || []).some((a) => /twibbon-wirtix\.netlify\.app\.?$|twibbon\.usewirtix\.com\.?$/i.test(a.data || ""));
        me.domain.status = ok ? "verified" : "pending"; me.domain.checked = new Date().toISOString();
        await clients().setJSON(me.username, me);
        return json({ ok, domain: me.domain });
      }
      if (parts[1] === "domain" && method === "DELETE") {
        if (me.domain) {
          const host = me.domain.host;
          try { await netlifyAliases(context && context.site && context.site.id, (al) => al.filter((d) => d !== host)); } catch (e) { /* ignore */ }
          await index().delete("domain:" + host);
          me.domain = null; await clients().setJSON(me.username, me);
        }
        return json({ ok: true });
      }
      if (parts[1] === "apikey" && method === "POST") {
        if (!myFeats.business) return fail("API tersedia di plan Business", 402);
        if (me.apiKeyHash) await index().delete("key:" + me.apiKeyHash);
        const key = "wtx_live_" + newToken();
        me.apiKeyHash = await sha256(key); me.apiKeyLast4 = key.slice(-4);
        await index().setJSON("key:" + me.apiKeyHash, { username: me.username });
        await clients().setJSON(me.username, me);
        return json({ key, last4: me.apiKeyLast4 });
      }
      if (parts[1] === "checkout" && method === "POST") {
        const b = await req.json().catch(() => ({}));
        const item = String(b.item || "");
        if (!PRICES[item]) return fail("Pilihan plan tidak valid");
        if (!payEnabled()) return fail("Pembayaran online belum aktif. Hubungi tim WIRTIX untuk upgrade.", 503);
        if (!me.phone) return fail("Isi nomor WhatsApp di halaman Account sebelum checkout.", 400);
        let slug = "";
        if (item === "event_pass") {
          const c = await getCampaign(clean(b.slug, 40).toLowerCase());
          if (!c || c.owner !== me.username) return fail("Pilih kampanye untuk Event Pass");
          slug = c.slug;
        }
        const tradeNo = "TW" + Date.now().toString(36).toUpperCase() + newToken().slice(0, 6).toUpperCase();
        const origin = new URL(req.url).origin;
        const body = {
          requestId: newToken().slice(0, 32), merchantId: env("PAYLABS_MERCHANT_ID"), merchantTradeNo: tradeNo,
          amount: PRICES[item].toFixed(2), phoneNumber: me.phone, productName: ITEM_NAME[item], payer: clean(me.name, 30),
          notifyUrl: origin + "/api/paylabs/notify", redirectUrl: origin + "/app#billing/" + tradeNo, lang: "id",
        };
        const bodyStr = JSON.stringify(body);
        const path = "/payment/v2.3/h5/createLink";
        const r = await fetch(env("PAYLABS_BASE_URL").replace(/\/$/, "") + path, { method: "POST", headers: await plHeaders(path, bodyStr), body: bodyStr });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || d.errCode !== "0" || !d.url) { console.error("paylabs", r.status, JSON.stringify(d)); return fail("Checkout gagal dibuat" + (d.errCodeDes ? ": " + d.errCodeDes : "") + ". Coba lagi.", 502); }
        await index().setJSON("order:" + tradeNo, { tradeNo, username: me.username, item, slug, amount: PRICES[item], status: "pending", createdAt: new Date().toISOString() });
        return json({ url: d.url, tradeNo });
      }
      if (parts[1] === "orders" && parts[2] && method === "GET") {
        const o = await index().get("order:" + clean(parts[2], 40), { type: "json" });
        if (!o || o.username !== me.username) return fail("Pesanan tidak ditemukan", 404);
        return json(o);
      }
      return fail("Tidak ditemukan", 404);
    }

    // ---- Paylabs notification ----
    if (parts[0] === "paylabs" && parts[1] === "notify" && method === "POST") {
      const raw = await req.text();
      let d = {}; try { d = JSON.parse(raw); } catch (e) { return fail("bad body"); }
      const ts = req.headers.get("x-timestamp") || "", sig = req.headers.get("x-signature") || "";
      const h = await sha256(JSON.stringify(d));
      const paths = [url.pathname, "/api/paylabs/notify"];
      let ok = false;
      for (const pth of paths) { if (await rsaVerify("POST:" + pth + ":" + h + ":" + ts, sig)) { ok = true; break; } }
      if (!ok) { console.error("paylabs notify: bad signature", d.merchantTradeNo); return fail("invalid signature", 401); }
      const o = await index().get("order:" + clean(d.merchantTradeNo, 40), { type: "json" });
      if (o && o.status !== "paid") {
        if (d.status === "02" && Number(d.amount) >= o.amount) { o.status = "paid"; o.paidAt = new Date().toISOString(); o.platformTradeNo = d.platformTradeNo || ""; await applyOrder(o); }
        else if (d.status === "09") o.status = "failed";
        await index().setJSON("order:" + o.tradeNo, o);
      }
      const resp = JSON.stringify({ requestId: d.requestId || newToken().slice(0, 32), errCode: "0", merchantId: env("PAYLABS_MERCHANT_ID") });
      let hdrs = { "content-type": "application/json;charset=utf-8" };
      try { hdrs = await plHeaders("/api/paylabs/notify", resp); } catch (e) { }
      return new Response(resp, { headers: hdrs });
    }

    // ---- Public API v1 (Business) ----
    if (parts[0] === "v1" && parts[1] === "campaigns" && method === "GET") {
      const key = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
      const ix = key ? await index().get("key:" + (await sha256(key)), { type: "json" }) : null;
      const cl = ix && (await getClient(ix.username));
      if (!cl || cl.apiKeyHash !== (await sha256(key))) return fail("API key tidak valid", 401);
      if (!feats(null, cl).business) return fail("API tersedia di plan Business", 402);
      const cp = await campaigns().list(); const out = [];
      for (const k of cp.blobs) {
        const c = await campaigns().get(k.key, { type: "json" });
        if (c && c.owner === cl.username && c.status !== "draft") out.push({ slug: c.slug, title: c.title, status: c.status, supporters: c.supporters || 0, downloads: c.downloads || 0, daily: c.daily || {} });
      }
      return json({ campaigns: out });
    }

    // ---- Custom domain lookup ----
    if (parts[0] === "domain" && method === "GET") {
      const host = clean(url.searchParams.get("host"), 253).toLowerCase();
      const ix = host ? await index().get("domain:" + host, { type: "json" }) : null;
      if (!ix) return fail("Domain tidak dikenal", 404);
      const cl = await getClient(ix.username);
      const cp = await campaigns().list(); const out = [];
      for (const k of cp.blobs) { const c = await campaigns().get(k.key, { type: "json" }); if (c && c.owner === ix.username && c.status === "live") out.push({ slug: c.slug, title: c.title, updatedAt: c.updatedAt }); }
      return json({ name: cl ? cl.name : "", campaigns: out.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "")) });
    }

    // ---- Brand logo ----
    if (parts[0] === "brand-logo" && parts[1] && method === "GET") {
      const buf = await assets().get("brand/" + clean(parts[1], 30).toLowerCase() + "/logo", { type: "arrayBuffer" });
      if (!buf) return fail("Tidak ditemukan", 404);
      return new Response(buf, { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" } });
    }

    // ---- Admin console ----
    if (parts[0] === "admin") {
      if (parts[1] === "login" && method === "POST") {
        if (!env("ADMIN_PASSWORD") || !env("SESSION_SECRET")) return fail("Console belum dikonfigurasi di Netlify", 503);
        const b = await req.json().catch(() => ({}));
        const ok = safeEq(await sha256("a:" + String(b.password || "")), await sha256("a:" + env("ADMIN_PASSWORD")));
        if (!ok) { await new Promise((r) => setTimeout(r, 800)); return fail("Password salah", 401); }
        return json({ token: await adminToken() });
      }
      if (!(await isAdmin(req))) return fail("Sesi berakhir. Masuk lagi.", 401);

      if (parts[1] === "overview" && method === "GET") {
        const cl = await clients().list();
        const clientList = [];
        for (const k of cl.blobs) { const c = await clients().get(k.key, { type: "json" }); if (c) clientList.push({ username: c.username, name: c.name, createdAt: c.createdAt, plan: planOf(c), planUntil: planOf(c) === "free" ? null : c.planUntil || null, phone: c.phone || "" }); }
        const cp = await campaigns().list();
        const list = [];
        for (const k of cp.blobs) { const c = await campaigns().get(k.key, { type: "json" }); if (c) list.push(c); }
        const d = today();
        const rows = list.filter((c) => c.status !== "draft").map((c) => ({
          slug: c.slug, title: c.title, status: c.status, owner: c.owner || "", organiser: c.organiser || "",
          supporters: c.supporters || 0, downloads: c.downloads || 0, today: (c.daily && c.daily[d]) || 0,
          reports: c.reports || 0, reportLog: (c.reportLog || []).slice(-5), updatedAt: c.updatedAt,
        })).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
        const stats = {
          clients: clientList.length,
          live: rows.filter((r) => r.status === "live").length,
          todayDownloads: rows.reduce((n, r) => n + r.today, 0),
          openReports: rows.reduce((n, r) => n + r.reports, 0),
        };
        return json({ stats, clients: clientList.map((c) => ({ ...c, campaigns: rows.filter((r) => r.owner === c.username).length })), campaigns: rows });
      }
      if (parts[1] === "clients" && parts.length === 2 && method === "POST") {
        const b = await req.json().catch(() => ({}));
        const username = clean(b.username, 30).toLowerCase(), name = clean(b.name, 80), pw = String(b.password || "");
        if (name.length < 2) return fail("Nama client terlalu pendek");
        if (!USER_RE.test(username)) return fail("Username 3-30 karakter: huruf kecil, angka, titik, strip");
        if (pw.length < 8) return fail("Password minimal 8 karakter");
        if (await clients().get(username)) return fail("Username sudah dipakai", 409);
        const h = await hashPw(pw);
        await clients().setJSON(username, { username, name, salt: h.salt, pwHash: h.hash, createdAt: new Date().toISOString() });
        return json({ ok: true, username }, 201);
      }
      if (parts[1] === "clients" && parts[2] && parts[3] === "plan" && method === "POST") {
        const c = await getClient(parts[2].toLowerCase());
        if (!c) return fail("Client tidak ditemukan", 404);
        const b = await req.json().catch(() => ({}));
        if (!["free", "pro", "business"].includes(b.plan)) return fail("Plan tidak valid");
        c.plan = b.plan;
        const days = Number(b.days || 0);
        c.planUntil = b.plan !== "free" && days > 0 ? new Date(Date.now() + days * 86400e3).toISOString() : null;
        await clients().setJSON(c.username, c);
        return json({ ok: true });
      }
      if (parts[1] === "clients" && parts[2] && parts[3] === "reset" && method === "POST") {
        const username = parts[2].toLowerCase();
        const c = await clients().get(username, { type: "json" });
        if (!c) return fail("Client tidak ditemukan", 404);
        const b = await req.json().catch(() => ({}));
        const pw = String(b.password || "");
        if (pw.length < 8) return fail("Password minimal 8 karakter");
        const h = await hashPw(pw);
        c.salt = h.salt; c.pwHash = h.hash;
        await clients().setJSON(username, c);
        return json({ ok: true });
      }
      if (parts[1] === "campaigns" && parts[2] && method === "POST") {
        const c = await getCampaign(parts[2].toLowerCase());
        if (!c) return fail("Kampanye tidak ditemukan", 404);
        const b = await req.json().catch(() => ({}));
        if (parts[3] === "status") {
          if (!["live", "paused"].includes(b.status)) return fail("Status tidak valid");
          if (b.status === "live" && !c.hasFrame) return fail("Kampanye belum punya frame");
          c.status = b.status;
        } else if (parts[3] === "owner") {
          const o = clean(b.owner, 30).toLowerCase();
          if (o && !(await clients().get(o))) return fail("Client tidak ditemukan", 404);
          c.owner = o;
        } else if (parts[3] === "dismiss") {
          c.reports = 0; c.reportLog = [];
        } else return fail("Tidak ditemukan", 404);
        c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(c.slug, c);
        return json({ ok: true });
      }
      return fail("Tidak ditemukan", 404);
    }

    // GET /api/assets/:slug/frame | /s/:i
    if (parts[0] === "assets" && parts[1] && method === "GET") {
      const slug = parts[1].toLowerCase();
      const c = await getCampaign(slug);
      if (!c) return fail("Tidak ditemukan", 404);
      if (c.status === "draft") {
        const a = await authed(req, slug); if (a.error) return a.error;
      }
      const key = parts[2] === "frame" ? slug + "/frame" : parts[2] === "s" && /^\d+$/.test(parts[3] || "") ? slug + "/s/" + parts[3] : parts[2] === "f" && /^[1-9]$/.test(parts[3] || "") ? slug + "/f/" + parts[3] : null;
      if (!key) return fail("Tidak ditemukan", 404);
      const buf = await assets().get(key, { type: "arrayBuffer" });
      if (!buf) return fail("Tidak ditemukan", 404);
      const cc = c.status === "draft" ? "private, no-store" : "public, max-age=31536000, immutable";
      return new Response(buf, { headers: { "content-type": "image/png", "cache-control": cc } });
    }

    return fail("Tidak ditemukan", 404);
  } catch (e) {
    console.error(e);
    return fail("Terjadi kesalahan server", 500);
  }
};
