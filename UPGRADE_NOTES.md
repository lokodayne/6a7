# 6A7 Memory Platform — v2 upgrade notes

## Run

```
npm install
npm run dev      # Vite dev server (API included) → http://localhost:5173
npm run build && npm start   # production server → http://127.0.0.1:8765
```

## Environment variables (all optional)

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB / Atlas connection string. When set, the site uses MongoDB instead of SQLite. |
| `MONGODB_DB` | Database name in the cluster (default `6a7`). |
| `ANTHROPIC_API_KEY` | Turns on the AI features (photo captions/tags, AI album suggestions). Without it, AI buttons explain that AI is off. |
| `ADMIN_PASSWORD`, `ADMIN_PIN` | Admin credentials used **only when the admin account is first created**. Change the defaults before going public. |
| `AUTH_SECRET` | Token signing secret (otherwise generated and stored in the DB). |
| `SQLITE_PATH` | Use another SQLite file (e.g. a test copy). |
| `PORT`, `HOST` | Production server address. |

## What changed (architecture)

- **Data**: two new tables, added non-destructively — `docs` (generic content store: memories, albums, events, students, guestbook, comments, capsules, achievements, tracks, settings, logs, analytics) and `media` (uploaded files, served from `/api/v2/media/:id` with immutable caching). Existing tables are untouched.
- **API**: `api/v2.js` (mounted at `/api/v2/*` from `api/hub.js`). Roles: admin (6a7 account + PIN) · teacher (publish/approve) · member (submit memories for review, comment, react) · guest (view, guestbook).
- **Frontend**: new shell + pages in `src/pages`, design system in `src/styles/v2.css` + `src/styles/pages.css`, motion hooks in `src/ui/motion.js`, router in `src/app/router.js`. Chat (`/chat`) and Dashboard (`/dashboard`) keep their original UI.
- **Routes**: shared list in `lib/routes.js` (mirrored in `vercel.json` and `public/sw.js`). New names are reserved so student HTML pages can't take them.
- **Backups**: `npm start` copies `data/6a7.sqlite` to `data/backups/` daily (keeps 7). Admin → Backup downloads/restores a full JSON backup including media.

## Known limits

- On Vercel the database is the serverless JSON fallback in `/tmp` — it is **not persistent**. Use the Node server (or move to a hosted database) for real data.
- Uploads go through JSON bodies: photos are auto-compressed; videos are limited to ~3 MB (use YouTube links for longer videos).
- The codebase stays JavaScript + plain CSS (no TypeScript/Tailwind/Framer Motion migration) to avoid a risky rewrite and extra weight.

## MongoDB

1. Copy `.env.example` to `.env` and set `MONGODB_URI` (Atlas → Connect → Drivers).
2. Import data: `npm run migrate:mongo` (default source `data/backups/6a7-2026-12-02.sqlite`; pass another path to import a different file; add `-- --wipe` to make MongoDB match the file exactly). Safe to re-run.
3. `npm start` (or `npm run dev`). Admin → Overview → System health should show engine `mongodb`.

Without `MONGODB_URI` the site keeps using `data/6a7.sqlite` exactly as before. On Vercel, add `MONGODB_URI` in Project → Settings → Environment Variables and data becomes persistent. In Atlas → Network Access, allow your machine's IP (or 0.0.0.0/0 for Vercel).
