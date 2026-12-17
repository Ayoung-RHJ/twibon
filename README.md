# WIRTIX Twibbon (Phase 1 to 3)

Static pages + one Netlify Function (`/api/*`) + one Edge Function (campaign link previews) + Netlify Blobs. No external database.

## Pages
- `/` home, `/create` create campaign, `/guidelines`, `/t/<slug>` supporter page, `/manage/<slug>/<token>` manage link
- `/login` and `/app` client dashboard (Campaigns, Analytics, Brand kit, Plan & billing, Account)
- `/admin` WIRTIX provider console, `/report?slug=` printable PDF report

## Environment variables (Netlify > Site configuration > Environment variables, mark as secret)
| Key | Needed for |
|---|---|
| `ADMIN_PASSWORD` | Provider console login |
| `SESSION_SECRET` | Admin and client sessions (32+ random characters) |
| `TURNSTILE_SECRET` | Cloudflare Turnstile check on campaign creation (optional; off when empty) |
| `PAYLABS_MERCHANT_ID`, `PAYLABS_BASE_URL`, `PAYLABS_PRIVATE_KEY`, `PAYLABS_PUBLIC_KEY` | Online checkout (Pro, Event Pass). Off when empty |
| `NETLIFY_TOKEN` | Custom domains for Business clients. Off when empty |

Paylabs notify URL: `https://twibbon.usewirtix.com/api/paylabs/notify`.

## Plans
Free: 1 live campaign per account, 1 frame, badge. Pro (Rp99.000/month, Rp790.000/year): unlimited campaigns, 10 frames, analytics, CSV, PDF, brand kit.
Event Pass (Rp249.000, 60 days, one campaign): Pro features for that campaign. Business: set from the console; custom domain, white-label, API.
Campaigns created with a manage link and no account keep working as before.

## Known limits
- Counters use read-then-write: two supporters at the same instant can count as one.
- Paylabs notification signature check follows the request-signing rule; confirm in the Paylabs sandbox before production.
- Blobs only work on Netlify. Local testing needs `netlify dev`.
