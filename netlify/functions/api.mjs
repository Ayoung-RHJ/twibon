// WIRTIX Twibbon API - one Netlify Function, storage = Netlify Blobs.
import { getStore } from "@netlify/blobs";

export const config = { path: "/api/*" };

const LIMITS = { frame: 2 * 1024 * 1024, sticker: 500 * 1024, maxStickers: 20 };
const RESERVED = new Set(["api", "manage", "create", "guidelines", "t", "assets", "admin", "login", "static", "www", "wirtix", "usewirtix"]);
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
  if (!token || (await sha256(token)) !== c.tokenHash) return { error: fail("Tautan kelola tidak valid", 403) };
  return { c };
}
const publicView = (c) => ({
  slug: c.slug, title: c.title, description: c.description, caption: c.caption, organiser: c.organiser,
  status: c.status, ratio: c.ratio, flags: c.flags, stickerCount: c.stickerCount,
  supporters: c.supporters, updatedAt: c.updatedAt,
});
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

export default async (req) => {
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
      const c = {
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
        return json(publicView(c));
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
      // POST publish / status
      if ((sub === "publish" || sub === "status") && method === "POST") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const b = await req.json().catch(() => ({}));
        let next = sub === "publish" ? "live" : b.status;
        if (!["live", "paused"].includes(next)) return fail("Status tidak valid");
        if (next === "live" && !a.c.hasFrame) return fail("Unggah frame sebelum menerbitkan");
        a.c.status = next; a.c.updatedAt = new Date().toISOString();
        await campaigns().setJSON(slug, a.c);
        return json(privateView(a.c));
      }
      // GET manage view
      if (sub === "manage" && method === "GET") {
        const a = await authed(req, slug); if (a.error) return a.error;
        return json(privateView(a.c));
      }
      // POST count (supporter downloaded)
      if (sub === "count" && method === "POST") {
        const c = await getCampaign(slug);
        if (!c || c.status !== "live") return fail("Kampanye tidak tersedia", 404);
        const b = await req.json().catch(() => ({}));
        c.downloads += 1; if (b.first) c.supporters += 1;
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
        for (const k of cl.blobs) { const c = await clients().get(k.key, { type: "json" }); if (c) clientList.push({ username: c.username, name: c.name, createdAt: c.createdAt }); }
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
      const key = parts[2] === "frame" ? slug + "/frame" : parts[2] === "s" && /^\d+$/.test(parts[3] || "") ? slug + "/s/" + parts[3] : null;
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
