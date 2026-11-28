// WIRTIX Twibbon API - one Netlify Function, storage = Netlify Blobs.
import { getStore } from "@netlify/blobs";

export const config = { path: "/api/*" };

const LIMITS = { frame: 2 * 1024 * 1024, sticker: 500 * 1024, maxStickers: 20 };
const RESERVED = new Set(["api", "manage", "create", "guidelines", "t", "assets", "admin", "login", "static", "www", "wirtix", "usewirtix"]);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const campaigns = () => getStore({ name: "campaigns", consistency: "strong" });
const assets = () => getStore({ name: "assets", consistency: "strong" });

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
  if (!c) return { error: fail("Campaign not found", 404) };
  const token = req.headers.get("x-manage-token") || "";
  if (!token || (await sha256(token)) !== c.tokenHash) return { error: fail("Invalid manage link", 403) };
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
  if (buf.length > max) return { error: fail("File is too large (max " + Math.round(max / 1024) + " KB)", 413) };
  if (!isPng(buf)) return { error: fail("File must be a PNG image") };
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
      if (!SLUG_RE.test(slug)) return json({ available: false, reason: "Use 3-40 letters, numbers or hyphens" });
      if (RESERVED.has(slug)) return json({ available: false, reason: "This link is reserved" });
      return json({ available: !(await getCampaign(slug)) });
    }

    // POST /api/campaigns  (create draft)
    if (parts[0] === "campaigns" && parts.length === 1 && method === "POST") {
      const b = await req.json().catch(() => null);
      if (!b) return fail("Invalid request");
      const slug = clean(b.slug, 40).toLowerCase();
      if (!SLUG_RE.test(slug) || RESERVED.has(slug)) return fail("This link is not allowed");
      if (await getCampaign(slug)) return fail("This link is already taken", 409);
      const title = clean(b.title, 80);
      if (title.length < 3) return fail("Title is too short");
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
        if (!c || c.status === "draft") return fail("Campaign not found", 404);
        return json(publicView(c));
      }
      // PATCH details
      if (!sub && method === "PATCH") {
        const a = await authed(req, slug); if (a.error) return a.error;
        const b = await req.json().catch(() => ({}));
        const c = a.c;
        if (b.title !== undefined) { const t = clean(b.title, 80); if (t.length < 3) return fail("Title is too short"); c.title = t; }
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
        if (!Number.isInteger(i) || i < 0 || i >= LIMITS.maxStickers) return fail("Sticker slot out of range");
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
        if (!["live", "paused"].includes(next)) return fail("Invalid status");
        if (next === "live" && !a.c.hasFrame) return fail("Upload a frame before publishing");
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
        if (!c || c.status !== "live") return fail("Campaign not available", 404);
        const b = await req.json().catch(() => ({}));
        c.downloads += 1; if (b.first) c.supporters += 1;
        await campaigns().setJSON(slug, c);
        return json({ supporters: c.supporters, downloads: c.downloads });
      }
      // POST report
      if (sub === "report" && method === "POST") {
        const c = await getCampaign(slug);
        if (!c || c.status === "draft") return fail("Campaign not found", 404);
        const b = await req.json().catch(() => ({}));
        c.reports += 1;
        c.reportLog = [...(c.reportLog || []), { at: new Date().toISOString(), reason: clean(b.reason, 200) }].slice(-50);
        await campaigns().setJSON(slug, c);
        return json({ ok: true });
      }
    }

    // GET /api/assets/:slug/frame | /s/:i
    if (parts[0] === "assets" && parts[1] && method === "GET") {
      const slug = parts[1].toLowerCase();
      const c = await getCampaign(slug);
      if (!c) return fail("Not found", 404);
      if (c.status === "draft") {
        const a = await authed(req, slug); if (a.error) return a.error;
      }
      const key = parts[2] === "frame" ? slug + "/frame" : parts[2] === "s" && /^\d+$/.test(parts[3] || "") ? slug + "/s/" + parts[3] : null;
      if (!key) return fail("Not found", 404);
      const buf = await assets().get(key, { type: "arrayBuffer" });
      if (!buf) return fail("Not found", 404);
      return new Response(buf, { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" } });
    }

    return fail("Not found", 404);
  } catch (e) {
    console.error(e);
    return fail("Server error", 500);
  }
};
