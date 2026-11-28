# WIRTIX Twibbon (Phase 1)

Static pages + one Netlify Function + Netlify Blobs. No database, no extra accounts.

## Deploy (GitHub -> Netlify -> Cloudflare)

1. GitHub: New repository `wirtix-twibbon` (Private). Upload all files of this folder, keeping the folders (`public`, `netlify`, `netlify.toml`, `package.json`). Commit to `main`.
2. Netlify: Add new site -> Import an existing project -> GitHub -> pick `wirtix-twibbon` -> Branch `main`.
   Build command: leave empty. Publish directory: `public`. Functions directory: `netlify/functions` (read from netlify.toml). Deploy.
3. Netlify: Site configuration -> Domain management -> Add a domain -> `twibbon.usewirtix.com`.
4. Cloudflare DNS: add `CNAME`, name `twibbon`, target `<your-site>.netlify.app`, Proxy status **DNS only** (grey cloud).
5. Back in Netlify, wait for the HTTPS certificate to be issued (a few minutes).

## Test after deploy
Open `/guidelines`, download the 1:1 frame template, make a frame, create a campaign at `/create`, open the public link on your phone, add a photo, download.
Save the manage link: it is the only way to edit the campaign.

## Known limits
- Counters use read-then-write: two supporters at the same instant can count as one.
- No rate limiting or captcha yet. Add Cloudflare rules or Turnstile before a large public launch.
- "Email it to me" opens the creator's mail app (mailto). No email service is connected.
- Social preview (WhatsApp/X) of `/t/slug` shows the generic WIRTIX image, not the campaign frame.
- Blobs only work on Netlify. Local testing needs `netlify dev`.
- Phase 2 (provider console, abuse reports review) and Phase 3 are not built.
