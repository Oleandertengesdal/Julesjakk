# Deployment

This guide puts Sjakkportal online with three free services:

| Part | Service | Free tier (at the time of writing, November 2026) |
|------|---------|------------------------------------------------------|
| Frontend | [Vercel](https://vercel.com) Hobby | Static hosting, global CDN, HTTPS |
| Backend | [Render](https://render.com) free web service | 512 MB RAM, 750 instance hours a month, **sleeps after 15 minutes without traffic** |
| Database | [Neon](https://neon.com) Free | Serverless PostgreSQL, 100 compute-hours and 1 GB storage per project, scales to zero when idle |

```mermaid
flowchart LR
  B["Browser"] -- "https://sjakkportal.vercel.app<br/>pages + /api/*" --> V["Vercel"]
  V -- "rewrite /api/* (HTTPS)" --> R["Render<br/>sjakkportal-api"]
  B -- "wss://sjakkportal-api.onrender.com/ws" --> R
  R -- "JDBC + TLS" --> N[("Neon<br/>PostgreSQL")]
```

Two points shape this setup:

- **`/api` is proxied through Vercel.** The browser then sees one site, so the refresh cookie is
  first-party. If the page on `vercel.app` called `onrender.com` directly, the cookie would be third-party:
  Safari always blocks those, and users would be logged out on every reload.
- **The WebSocket goes straight to Render**, because Vercel rewrites cannot carry WebSockets. That
  is fine: the socket authenticates with the access token, not with the cookie.

Plan about 30 minutes. You need a GitHub account with the repository pushed, and accounts on the
three services (signing in with GitHub works for all of them).

## 1. Database (Neon)

The repository is set up for Neon's CLI: [`neon.ts`](../neon.ts) declares the project's services
(Postgres only) and the branch policy, and `.neon` (git-ignored) names the organisation, project and branch.

1. From the repository root, with the [Neon CLI](https://neon.com/docs/reference/neon-cli):

   ```bash
   neon init -y --org-id <org> --project-id <project> --branch production --services postgres
   neon deploy        # provisions what neon.ts declares and writes the connection strings to .env.local
   ```

   Or create the project in the Neon console (PostgreSQL **16**, region **AWS Europe Central 1
   (Frankfurt)**, next to the backend) and copy both connection strings from **Connect**.
2. You get two URLs, and the backend takes them **as Neon writes them**, no JDBC conversion needed:

   ```
   DATABASE_URL="postgresql://neondb_owner:…@ep-…-pooler.c-10.eu-central-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require"
   DATABASE_URL_UNPOOLED="postgresql://neondb_owner:…@ep-….c-10.eu-central-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require"
   ```

   - `DATABASE_URL` is the **pooled** endpoint (host ending in `-pooler`, PgBouncer in transaction mode).
     The app's queries go through it. The JDBC driver's protocol-level prepared statements work through
     Neon's pooler, and the app uses no session-level features (no `SET`, `LISTEN`, advisory locks or temp tables).
   - `DATABASE_URL_UNPOOLED` is the **direct** endpoint. Flyway's migrations use it, as Neon recommends,
     because migration tools rely on session-level features the pooler does not keep. If you leave it out,
     the backend derives it from `DATABASE_URL` by dropping `-pooler` from the host.
   - The backend converts both to JDBC itself (`DatabaseUrls`): it keeps `sslmode` and `channel_binding`,
     takes the user and password from the URL, and logs only the host and database.
     The older form (`jdbc:postgresql://…` plus `DATABASE_USERNAME` and `DATABASE_PASSWORD`) still works.
3. Check it from your machine before deploying (Java 21 needed):

   ```bash
   npm run build      # frontend build and backend jar
   npm start          # the backend, with the variables from .env.local
   npm run smoke      # in a second terminal: the app answers and its database health is UP
   ```

   The startup log says which connection each part uses:
   `Database from DATABASE_URL: queries via jdbc:postgresql://ep-…-pooler…/neondb, migrations via jdbc:postgresql://ep-…/neondb`.
   `npm run smoke -- --write` also creates two test players, registers games and corrects a result
   (it needs `SMOKE_ADMIN_USERNAME` / `SMOKE_ADMIN_PASSWORD`). Run that one on a throwaway branch
   (`neon checkout smoke-test`, which `neon.ts` expires after 7 days), not on production.

You do not create any tables: Flyway creates the schema on the backend's first start.

## 2. Backend (Render)

1. **Dashboard → New → Blueprint**, connect the GitHub repository. Render reads
   [`render.yaml`](../render.yaml) and proposes one web service, `sjakkportal-api` (Docker, free plan, Frankfurt).
2. Fill in the variables it asks for:

   | Variable | Value |
   |----------|-------|
   | `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | The two Neon URLs from step 1, pasted as they are (without the quotes) |
   | `SJAKKPORTAL_ALLOWED_ORIGINS` | The frontend address you will get in step 3, e.g. `https://sjakkportal.vercel.app`. Exact, no trailing slash. You can correct it later |
   | `SJAKKPORTAL_ADMIN_USERNAME` | e.g. `admin` |
   | `SJAKKPORTAL_ADMIN_PASSWORD` | A temporary password (you must change it at first login) |

   `SJAKKPORTAL_JWT_SECRET` is generated by Render and kept across deploys. The other variables have
   sensible values in the Blueprint.
3. **Apply.** The first build takes a few minutes (Gradle downloads dependencies, then builds the
   image). Render deploys when `/actuator/health/liveness` answers `UP`.
4. Note the service URL, normally `https://sjakkportal-api.onrender.com`. If the name was taken, Render
   adds a suffix (`sjakkportal-api-x1y2.onrender.com`). Use your actual URL in step 3.
5. Check: `https://<your-service>.onrender.com/actuator/health` → `{"status":"UP"}`.

From now on Render redeploys on every push to the default branch that touches `backend/`.

## 3. Frontend (Vercel)

1. If the Render URL is not exactly `https://sjakkportal-api.onrender.com`, edit both places it stands in
   [`frontend/vercel.json`](../frontend/vercel.json): the `/api/:path*` rewrite's
   `destination`, and `connect-src` in the Content-Security-Policy. Commit and push.
2. **Add New → Project**, import the repository, and set **Root Directory** to `frontend`. Vercel
   detects Vite, and `vercel.json` supplies the commands (`npm ci`, `npm run build`, output `dist`).
3. **Environment Variables** (Production):

   | Variable | Value |
   |----------|-------|
   | `VITE_WS_URL` | `wss://<your-service>.onrender.com/ws` |

   Leave `VITE_API_URL` unset: `/api` stays on the same origin.
4. **Deploy.** `npm ci` also copies the Stockfish engine into `public/stockfish` (the `postinstall` script).
5. Note the production domain (Project → Domains). If it differs from what you put in
   `SJAKKPORTAL_ALLOWED_ORIGINS`, fix that variable in Render. Saving it redeploys the backend.

`VITE_*` values are compiled into the JavaScript. After changing one, redeploy the frontend.

## 4. First login

1. Open the site. The first request may show **"Serveren våkner…"** while Render starts the backend.
2. Log in with the bootstrap admin. You are taken straight to **choose a new password**.

   ![The login page](images/login.png)

3. In Render, **delete** `SJAKKPORTAL_ADMIN_USERNAME` and `SJAKKPORTAL_ADMIN_PASSWORD`. They are only
   read when no admin exists, but there is no reason to keep a password lying around.
4. **Admin → Invitasjoner → Ny invitasjon**: create a code with as many uses as family members and an
   expiry of a week, and send the link (`/register?kode=…`) to the family.
5. Small children who should not have logins: **Admin → Spillere og passord → Spiller uten innlogging**.

## 5. Smoke test

| Check | Expected |
|-------|----------|
| `https://<frontend>/api/ping` | 204 (proxied to Render) |
| Log in, reload the page | Still logged in (the refresh cookie works through the proxy) |
| Register a game as one player, confirm as the other | Ratings change on both profiles |
| Start a live game on a phone, open `/tv` on another device, enter a move | The TV updates within a second (the WebSocket works) |
| Open a finished game with moves → **Analyser med Stockfish** | Accuracy and grades appear within seconds (CSP allows the WASM engine) |
| Browser console on any page | No "Refused to…" CSP messages |
| `curl -sI https://<frontend>/` | `content-security-policy`, `strict-transport-security` and the other headers from `vercel.json` |

## Cold starts

On the free plan Render stops the backend after 15 minutes without HTTP requests or WebSocket
messages, and starts it again on the next request.
- **The wait.** Starting a Java service on a free instance's fraction of a CPU can take a minute or more.
- **What users see.** The browser shows "Serveren våkner etter en pause…" and polls `/api/ping` for up
  to three minutes. Then it repeats what the page was loading. Vercel waits up to 120 seconds for the
  backend, so a long wake-up can show one gateway error first; the app treats that the same way and keeps waiting.

  ![The wake-up banner at the bottom of the page while the backend starts](images/waking-up.png)

- **Writes are never repeated automatically.** If a save button was what woke the server, the user
  sees `CHESS-CLIENT-004` and presses it again. Nothing is saved twice.
- **Keeping it awake.** An open page with live updates (TV mode, a live game) sends WebSocket
  heartbeats every 10 seconds, which keeps the backend awake. On Christmas Eve with the TV on, it never sleeps.
- **The Neon database** also scales to zero after 5 minutes without queries; its wake-up takes well under a
  second. Two settings make sure the backend lets it sleep: idle database connections close after a minute
  without keep-alive queries, and Render's health check (every 5 seconds) uses `/actuator/health/liveness`,
  which doesn't query the database. Otherwise Neon would run whenever the backend runs, and its free plan's
  100 compute hours a month could run out.

### Christmas holidays

From **20 December 2026 to 1 January 2027** the backend is awake **10:00–20:00 Oslo time**, so nobody waits
for it during the day, and **at most 10 hours a day**, because Render's 750 free hours a month are shared with
the account's other projects. Two pieces work together:

1. **GitHub wakes it at 10:00.** A sleeping server can't wake itself, so
   [`wake-for-holidays.yml`](../.github/workflows/wake-for-holidays.yml) calls `/api/ping` at 10:00, 10:10
   and 10:20 (GitHub sometimes starts scheduled runs late, never early), and checks once an hour until 18:07
   in case Render restarted it. It does nothing outside the dates.
2. **The backend keeps itself awake.** From 10:00, `KeepAwakePinger` calls the server's own public address
   (`RENDER_EXTERNAL_URL`, which Render sets) at `/api/ping` every 10 minutes. The request goes out and back
   in through Render's front door, so Render counts it as traffic. It doesn't touch the database. The last
   ping is before 19:45, and Render puts the server to sleep 15 minutes after the last request: by 20:00.

Cost: at most 10 instance hours a day, about 130 for the whole holiday. Visits outside 10:00–20:00 still wake
the server as usual (with the usual wait) and use hours while someone is on the site. Neon only runs when
someone uses the site.

**To check it**, open Render → service → Logs on a holiday morning: from about 10:00 there is a
`Kept awake: … answered 204` line every 10 minutes, the last one before 19:45. GitHub → Actions → *Wake the
server for the holidays* shows the morning runs. The workflow can also be started by hand (*Run workflow*)
to test it before the holiday.

**Other dates or hours**: set `SJAKKPORTAL_KEEP_AWAKE_FROM` and `SJAKKPORTAL_KEEP_AWAKE_UNTIL` on Render (the
hours are `daily-from` and `daily-until` in `application.yml`), and change the workflow to match. After
1 January both simply stop; nothing needs to be removed.

To remove cold starts entirely, switch the Render service to the **Starter** plan ($7 a month at the
time of writing), which never sleeps and has more CPU. Change `plan: free` to `plan: starter` in
`render.yaml`, or change the plan in the dashboard.

The free plan's 750 instance hours a month cover one service running all month.

## Client address (optional)

Leave this alone unless the shared login limit becomes a nuisance. [SECURITY.md](SECURITY.md#client-address-behind-proxies) explains the trade-off.

1. Log in as admin and open **Admin → Tilkobling**. It shows the connection address, the forwarding headers that
   arrived (`X-Forwarded-For`, `X-Real-IP`, `True-Client-IP` …) and the address currently used for rate limits.
2. Compare with your own public IP (e.g. from your router, or a "what is my IP" page). Find a header
   that contains it, and count its position from the **right** in that header's comma-separated list (the last entry is 1).
3. In Render set `SJAKKPORTAL_CLIENT_IP_HEADER` to that header and `SJAKKPORTAL_CLIENT_IP_TRUSTED_HOPS`
   to that position. Redeploy, reload **Tilkobling**, and check that "Brukes for grenser" now shows your address.
4. Check from a phone on mobile data too: it should show a different address.

## Custom domain

1. Add the domain in Vercel (Project → Domains) and follow its DNS instructions.
2. Add it to `SJAKKPORTAL_ALLOWED_ORIGINS` in Render (comma-separated, e.g.
   `https://sjakk.example.no,https://sjakkportal.vercel.app`).
3. Nothing else changes: `/api` is still proxied, and the WebSocket still goes to your `onrender.com` address, which the CSP in `frontend/vercel.json` names.

To give the backend a custom domain as well (e.g. `api.sjakk.example.no`):
1. Add it in Render.
2. Update the rewrite destination in `vercel.json`.
3. Set `VITE_WS_URL` to the new address.
4. Add `wss://api.sjakk.example.no` to `connect-src` in the CSP.

**Preview deployments.** Vercel preview URLs are different origins. They work only if added to
`SJAKKPORTAL_ALLOWED_ORIGINS`; for a family site it is simpler to test locally.

## Stockfish and cross-origin isolation

The site uses Stockfish's single-threaded build, which runs anywhere without special headers.

The multi-threaded build is faster on desktops. It needs `SharedArrayBuffer`, which browsers only
allow on a cross-origin-isolated page:
- `Cross-Origin-Opener-Policy: same-origin` (already set);
- **and** `Cross-Origin-Embedder-Policy: require-corp`.

The engine driver uses the multi-threaded build automatically when the page is isolated. Adding COEP in
`vercel.json` would enable it. It is left out because COEP also blocks any cross-origin resource that
does not opt in, which makes future changes brittle. Depth-14 analysis takes a few seconds single-threaded, which is fast enough.

## Backups

Neon keeps a short history on the free plan, so you can restore the database to an earlier point
(Neon console → Restore). The length of that window depends on the current plan terms. Before
Christmas, and now and then otherwise, take a dump you keep yourself:

```bash
# Needs pg_dump 16 or newer (brew install postgresql@16, or the postgres:16 Docker image)
pg_dump "postgresql://USER:PASSWORD@HOST/neondb?sslmode=require" --format=custom --no-owner \
  --file "sjakkportal-$(date +%F).dump"

# Restore into an empty database:
pg_restore --no-owner --dbname "postgresql://USER:PASSWORD@HOST/newdb?sslmode=require" sjakkportal-2026-12-23.dump
```

Use the direct (not `-pooler`) host. The dump contains password hashes; store it like a password.

## Operations

| Task | How |
|------|-----|
| Logs | Render → service → Logs. Every line has the request's trace id in square brackets; search for the id a user saw in an error message |
| Health | `/actuator/health` (database included), for you and the smoke test. Render checks `/actuator/health/liveness` (no database) every 5 seconds and restarts the service if it fails |
| Deploy a change | Push to the default branch. CI runs both test suites; Render and Vercel deploy what changed |
| Roll back | Render → Deploys → pick an earlier deploy → Rollback; Vercel → Deployments → Promote. Database migrations only add things, so an older backend version still works with a newer schema in most cases; check the migration first |
| Schema change | Add `backend/src/main/resources/db/migration/V2__….sql`. Flyway applies it at startup. Never edit a migration that has run in production |
| Reset a password | Admin → Spillere og passord |
| Disable the site temporarily | Render → Suspend service |

## Running elsewhere

The backend is a plain Docker image and needs only PostgreSQL 16 and the environment variables in the
[README](../README.md#configuration):

```bash
docker build -t sjakkportal-api backend
docker run -p 8080:8080 \
  -e DATABASE_URL=jdbc:postgresql://db:5432/sjakkportal -e DATABASE_USERNAME=… -e DATABASE_PASSWORD=… \
  -e SJAKKPORTAL_JWT_SECRET="$(openssl rand -base64 48)" -e SJAKKPORTAL_ALLOWED_ORIGINS=https://sjakk.example.no \
  sjakkportal-api
```

The frontend is static files (`npm run build` → `dist/`). Any web server works if it does three things:
- serves `index.html` for unknown paths (client-side routing);
- proxies `/api/` to the backend;
- sets the headers from `vercel.json`.

If the server can also proxy WebSockets (nginx, Caddy), proxy `/ws` too and leave `VITE_WS_URL` empty.
Then everything runs on one origin.

The image's JVM settings are tuned for 512 MB. On a larger machine, override them with `JAVA_TOOL_OPTIONS`.
