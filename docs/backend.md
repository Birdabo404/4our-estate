# Backend

The API lives in `api/`. Routes, roles, and how to run it are in [api.md](api.md).

The Next.js app calls that API from `src/lib/data` and `src/lib/actions`. A signed-in browser holds an httpOnly cookie named `estate_session`. `src/proxy.ts` sends a request for `/dashboard/*` to `/login?next=` when that cookie is missing or its expiry has passed.

## Live mode

`DATA_MODE=mock` answers every call from the in-memory catalogue in `src/lib/api/mock`. Remove it, or set any other value, and the Next.js server calls `API_URL` instead. Only the Next.js server talks to the API. The browser never sees the JWT: it lives in `estate_session`, which is `httpOnly`, `sameSite=lax`, and `secure` when `NODE_ENV=production` (every Vercel deployment), so it only travels over HTTPS.

`npx tsx scripts/mock/parity.ts` sends the same requests to the mock and to a running API and diffs the bodies. Set `PARITY_API` to the API base URL and `DATABASE_URL` to its database.

### Vercel (`4our-estate`)

| Variable | Value |
| --- | --- |
| `API_URL` | `https://<api-host>/api/v1`, for example `https://4our-estate-api.onrender.com/api/v1` |
| `DATA_MODE` | delete it, or set `live` |

Redeploy after changing them. `next.config.ts` reads `API_URL` at build time to allow `next/image` to load `https://<api-host>/uploads/**`.

### API host

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | the Postgres 16 connection string. Add `?sslmode=require` when the database is reached over the public internet. |
| `JWT_SECRET` | 32 or more random characters, for example `openssl rand -base64 48` |
| `JWT_EXPIRES_IN` | `7d` |
| `CORS_ORIGIN` | `https://4our-estate.vercel.app`. Add more origins separated by commas. |
| `PUBLIC_API_ORIGIN` | `https://<api-host>`, no trailing slash. Written into uploaded image URLs. |
| `SWAGGER_ENABLED` | `true` (the default) keeps Swagger UI at `https://<api-host>/api/docs` |
| `NODE_ENV` | `production` on Docker hosts (the image sets it). Leave it unset on the Render Node runtime: Render exposes it at build time and `npm ci` would then skip the dev dependencies the build needs. |
| `PORT` | set by Render, Railway, and Fly.io. Default `4000`. |

`TRUST_PROXY` turns on by itself under `NODE_ENV=production` or on Render, Railway, and Fly.io. Set it only to override that.

## Deploy

### Render

`render.yaml` is a Blueprint for a Node web service and a Postgres database. The steps are in [api.md](api.md#deploy-to-render). To run the Docker image instead, create a web service with runtime Docker, root directory `api`, and health check path `/api/v1/health`.

### Docker, Railway, or Fly.io

`api/Dockerfile` builds the API in one stage and runs it as the `node` user in a second. The container runs `prisma migrate deploy`, then `node dist/main`, and its `HEALTHCHECK` calls `/api/v1/health`.

```bash
docker build -t 4our-estate-api api
docker run --rm -p 4000:4000 \
  -e DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/estate \
  -e JWT_SECRET="$(openssl rand -base64 48)" \
  -e CORS_ORIGIN=https://4our-estate.vercel.app \
  -e PUBLIC_API_ORIGIN=http://localhost:4000 \
  4our-estate-api
```

- **Railway.** New service from this repo, root directory `api`. Railway finds the Dockerfile. Add a Postgres plugin and set `DATABASE_URL=${{Postgres.DATABASE_URL}}` plus the variables above.
- **Fly.io.** `cd api && fly launch --no-deploy`, keep the Dockerfile, set `internal_port = 4000`, then `fly postgres create`, `fly postgres attach`, `fly secrets set JWT_SECRET=... CORS_ORIGIN=... PUBLIC_API_ORIGIN=https://<app>.fly.dev`, and `fly deploy`.

The image holds only `api/`. The seed reads the photo catalogue from `src/lib/photography`, so seed from a checkout of the whole repo, pointed at the deployed database:

```bash
cd api
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE" npm run db:seed
```

## HTTPS and encryption

- **In transit.** Vercel and the API host both terminate TLS. The session cookie is `secure` in production. Helmet sends `Strict-Transport-Security` and the other default headers. `trust proxy` makes Express read the client address and scheme from the platform proxy, so the login and inquiry throttles count real clients.
- **Passwords.** bcrypt with cost 12 (`api/src/auth/password.ts`). The API never returns a hash.
- **Tokens.** HS256 JWTs signed with `JWT_SECRET`, valid for `JWT_EXPIRES_IN`. Rotating the secret signs everyone out.
- **At rest.** Managed Postgres on Render, Railway, and Fly.io encrypts its volumes. Backups written by the script below are readable only by their owner (`umask 077`). Store them on an encrypted disk or bucket.
- **Database link.** Add `sslmode=require` to `DATABASE_URL` whenever the API and the database talk over the public internet.

## Backups

`api/scripts/backup-db.sh` (also `npm run db:backup` in `api/`) writes a compressed `pg_dump` custom-format archive and checks it reads back.

```bash
cd api
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE" BACKUP_DIR=./backups BACKUP_KEEP_DAYS=14 npm run db:backup
# Backup written: ./backups/estate-20261213T090000Z.dump (44K)
```

`BACKUP_DIR` defaults to `./backups`. `BACKUP_KEEP_DAYS` deletes older dumps when set. The script strips Prisma's `?schema=` parameter, which `pg_dump` rejects. Use a `pg_dump` of major version 16 or newer. For a daily backup, run it from cron on any machine that can reach the database:

```cron
15 2 * * * cd /srv/4our-estate/api && DATABASE_URL=... BACKUP_KEEP_DAYS=14 ./scripts/backup-db.sh >> /var/log/estate-backup.log 2>&1
```

### Restore

Into a new, empty database:

```bash
createdb -h HOST -U USER estate_restore
pg_restore --no-owner --no-privileges --dbname="postgresql://USER:PASSWORD@HOST/estate_restore" ./backups/estate-20261213T090000Z.dump
```

Over the live database, replacing every table it holds:

```bash
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$DATABASE_URL" ./backups/estate-20261213T090000Z.dump
```

Restart the API afterward. The archive includes `_prisma_migrations`, so `prisma migrate deploy` sees the restored schema as current. To check an archive without restoring it, run `pg_restore --list <file>`.

Free Render Postgres has no backups of its own and expires after 30 days, so run the script before that date and restore into the new database.
