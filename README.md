# Climagile API — Next.js 15

API service for **climagile.fr** — captures leads and beta-inscriptions, sends
notification emails, and generates PDF reports server-side.

This is a port of the legacy PHP service (`api/lead.php`, `api/beta.php`) to
Next.js 15 App Router with TypeScript, Drizzle ORM, and `@react-pdf/renderer`.

---

## Stack

| Layer        | Choice                                                      |
| ------------ | ----------------------------------------------------------- |
| Framework    | **Next.js 15** (App Router, RSC, Node runtime)              |
| Language     | **TypeScript 5** (strict)                                   |
| UI runtime   | **React 19**                                                |
| ORM          | **Drizzle ORM 0.36** + **mysql2 3.11**                      |
| Validation   | **Zod 3.23** (runtime env + payload schemas)                |
| Email        | **nodemailer 6.9** (SMTP, optional STARTTLS/TLS)            |
| PDF          | **@react-pdf/renderer 4** (server-side rendering)          |
| Logging      | **pino 9** + **pino-pretty** (dev)                          |
| Tests        | **vitest 2.1** + **@vitest/ui**                             |
| Linting      | **eslint 9** + **eslint-config-next**                       |

---

## Directory layout

```
climagile-api-nextjs/
├── drizzle/
│   └── 0001_init.sql              # manual SQL migration for o2switch
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── lead/route.ts      # POST /api/lead  (placeholder, 501)
│   │   │   ├── beta/route.ts      # POST /api/beta  (placeholder, 501)
│   │   │   ├── health/route.ts    # GET  /api/health
│   │   │   └── pdf/[id]/route.ts  # GET  /api/pdf/[id]  (placeholder, 501)
│   │   └── layout.tsx
│   ├── lib/
│   │   ├── env.ts                 # Zod-validated runtime env
│   │   ├── logger.ts              # pino + PII redaction
│   │   └── db/
│   │       ├── index.ts           # Drizzle/MySQL2 singleton (pool=10)
│   │       └── schema.ts          # leads, beta_inscriptions, rate_limit, rate_limit_backoff
│   └── middleware.ts              # CORS preflight + security headers
├── next.config.ts                 # output: 'standalone', serverExternalPackages
├── drizzle.config.ts              # Drizzle Kit (mysql dialect)
├── tsconfig.json                  # strict TS, paths @/* → src/*
├── package.json
├── .env.example
├── .gitignore
└── README.md
```

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy and edit the env file
cp .env.example .env
# Fill in DB creds, HMAC secret (32+ hex), SMTP, etc.

# 3. Apply the database schema (pick ONE)

# Option A — Drizzle Kit (dev):
npm run db:push

# Option B — Manual SQL (o2switch / managed hosting):
#   Open phpMyAdmin → SQL tab → paste drizzle/0001_init.sql → Execute

# 4. Start the dev server
npm run dev
# → http://localhost:3000/api/health  (should return ok:true)
```

---

## Scripts

| Script               | Description                                          |
| -------------------- | ---------------------------------------------------- |
| `npm run dev`        | Start Next.js dev server on :3000                    |
| `npm run build`      | Production build (`.next/standalone/`)               |
| `npm run start`      | Start the production build                           |
| `npm run lint`       | ESLint (Next.js config)                              |
| `npm run typecheck`  | `tsc --noEmit`                                       |
| `npm test`           | Vitest (single run)                                  |
| `npm run test:ui`    | Vitest with the in-browser UI                        |
| `npm run test:watch` | Vitest in watch mode                                 |
| `npm run db:push`    | Push schema to the database (dev)                    |
| `npm run db:generate`| Generate a new Drizzle migration from schema diffs   |
| `npm run db:migrate` | Apply pending Drizzle migrations                     |
| `npm run db:studio`  | Open Drizzle Studio (DB GUI)                         |

---

## Environment variables

All variables are validated at boot by Zod (`src/lib/env.ts`). In **prod**, a
missing or invalid value throws and crashes the process. In **dev**, the loader
falls back to defaults where possible and logs a warning.

See **`.env.example`** for the full list and defaults. Highlights:

| Variable                       | Default                    | Notes                                  |
| ------------------------------ | -------------------------- | -------------------------------------- |
| `CLIMAGILE_ENV`                | `prod`                     | `dev` / `prod` / `test`                |
| `CLIMAGILE_DB_USER`            | —                          | Required                               |
| `CLIMAGILE_DB_PASS`            | —                          | Required (non-empty in prod)           |
| `CLIMAGILE_DB_SOCKET`          | —                          | UNIX socket path (o2switch recommended)|
| `CLIMAGILE_ALLOWED_ORIGINS`    | `https://climagile.fr`     | CSV of allowed origins for CORS        |
| `CLIMAGILE_HMAC_SECRET`        | —                          | Min 32 chars in prod, identical to front `PUBLIC_HMAC_SECRET` |
| `CLIMAGILE_HMAC_TOLERANCE`     | `300`                      | Anti-replay window, seconds (30-3600)  |
| `CLIMAGILE_LEADS_TO`           | —                          | Destination email for lead alerts      |
| `CLIMAGILE_BETA_TO`            | ← `CLIMAGILE_LEADS_TO`     | Destination email for beta alerts      |
| `CLIMAGILE_DISABLE_MAIL`       | `0`                        | `1` = dry-run, log instead of send     |
| `CLIMAGILE_RATE_LIMIT_LEAD`    | `5`                        | Requests per minute per IP             |
| `CLIMAGILE_RATE_LIMIT_BETA`    | `3`                        | Requests per minute per IP             |
| `CLIMAGILE_MAX_PAYLOAD_SIZE`   | `65536`                    | Max body size in bytes (1 KB – 1 MB)   |

---

## HMAC signature (front ↔ back)

The same `t=<ts>,v1=<hex>` Stripe-compatible format used by the legacy PHP
service is used here. The signature is:

```
signed_payload = "<unix_ts>.<raw_body>"
signature      = hmac_sha256_hex(CLIMAGILE_HMAC_SECRET, signed_payload)
header_value   = "t=<ts>,v1=<sig>"
```

- Tolerance: `|now − t| ≤ CLIMAGILE_HMAC_TOLERANCE` (default 300 s).
- The front bundle includes a matching `PUBLIC_HMAC_SECRET` (this is
  anti-script-kiddie defence, not a real secret; rate-limit + validation +
  honeypot are the real protective layers).

---

## CORS

`src/middleware.ts` enforces a strict whitelist:

- Preflight (`OPTIONS`) returns **204** with CORS headers **only** if the
  request's `Origin` is in the whitelist.
- Allowed methods: `GET, POST, OPTIONS`.
- Allowed headers: `Content-Type, X-Climagile-Signature, X-Request-ID,
  Authorization`.
- `X-Content-Type-Options: nosniff` and `Referrer-Policy` are added on every
  API response.

---

## Database

Schema is defined in `src/lib/db/schema.ts` (Drizzle) and mirrored in
`drizzle/0001_init.sql` (manual MySQL).

| Table                | Purpose                                                    |
| -------------------- | ---------------------------------------------------------- |
| `leads`              | One row per captured lead                                  |
| `beta_inscriptions`  | One row per beta sign-up (idempotent via `UNIQUE uk_email`)|
| `rate_limit`         | Per-(ip, endpoint, minute) counter                         |
| `rate_limit_backoff` | Per-(ip, endpoint) exponential backoff (1→32 min)          |

> **Note:** `rate_limit` and `rate_limit_backoff` accumulate forever.
> Schedule a cron `DELETE FROM rate_limit WHERE window_start < NOW() - INTERVAL
> 1 DAY` to keep the table bounded.

---

## Logging

Pino JSON logs, one event per line. PII is redacted at two levels:

1. **Path-based redaction** (configured in `pino`): `*.email`, `*.telephone`,
   `*.nom`, `*.societe`, `*.password`, `*.token`, `*.secret`, `*.hmac`, and
   a handful of `context.*` / `*.payload.*` paths.
2. **Manual redaction** via `redactPII(value)` for shapes that are
   dynamically built (e.g. ad-hoc context).

In `dev`, output is human-friendly (`pino-pretty`); in `prod`, plain JSON to
stdout (or `CLIMAGILE_LOG_FILE` if set).

---

## Deployment

The project uses Next.js **standalone output** for low-memory hosts.

```bash
npm ci --omit=dev
npm run build
# → .next/standalone/ is a self-contained Node app
```

Deploy by:

1. Copying `.next/standalone/` to `~/app/`
2. Copying `.next/static/` into `.next/standalone/.next/static`
3. Copying `public/` into `.next/standalone/public/` (if any)
4. Pointing a reverse proxy (Apache/LiteSpeed + `.htaccess`, or `pm2`) at
   `node server.js`

### o2switch specifics

o2switch shared hosting can run Node.js via **cPanel → Setup Node.js App**
(Phusion Passenger + LiteSpeed). See the upstream guide for the exact
application-manager steps. Use `output: 'standalone'` (already set) to keep
the bundle small.

For the database, prefer a **UNIX socket** (`CLIMAGILE_DB_SOCKET`) over TCP —
lower latency, no port forwarding required.

---

## Roadmap

- [ ] Port `lib/Validator.php` to Zod (`src/lib/validators/`)
- [ ] Port `lib/Hmac.php` signature verification (`src/lib/hmac.ts`)
- [ ] Port `lib/RateLimiter.php` (MySQL counter + backoff)
- [ ] Port `lib/Mailer.php` to nodemailer (SMTP)
- [ ] Port `lib/LeadService.php` orchestration
- [ ] Implement `POST /api/lead`
- [ ] Implement `POST /api/beta`
- [ ] Implement `GET /api/pdf/[id]` with `@react-pdf/renderer`
- [ ] Wire the front to call the new endpoints
- [ ] Add unit + integration tests (Vitest)

---

## License

Proprietary — © Climagile.
