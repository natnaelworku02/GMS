# GMS Phase 1 Hosting Plan

## Objective

Deploy one secure, durable GMS production stack on an AletCloud Pro VPS. The
cloud deployment is the only writable system until LAN synchronization is
implemented and tested separately.

## Architecture

- Caddy terminates HTTPS and serves one public domain.
- Next.js serves the web application.
- FastAPI serves `/api/*` and health endpoints.
- PostgreSQL stores durable business data in a fixed named Docker volume.
- Redis stores rate-limit and temporary application state in a fixed named
  Docker volume.
- Database dumps are written to a protected host directory and copied to
  off-server storage.

## Ordered checklist

### A. Repository prerequisites

- [x] Disable browser-side offline mutation replay. Offline users may read
  cached information, but writes require a reachable cloud or future LAN API.
- [x] Package the Next.js frontend as a production Docker image.
- [x] Route the frontend and API through one HTTPS domain.
- [x] Assign explicit permanent names to all Docker volumes.
- [x] Tune container memory limits for a 4 GB VPS.
- [x] Create a backup automatically before migrations and deployment.
- [x] Wait for container health checks before declaring deployment successful.
- [x] Run frontend lint/build and production Compose/script validation.
- [x] Run all 36 backend tests inside Docker.
- [x] Build the production API and standalone Next.js images.
- [x] Start an isolated production stack and pass all five service health
  checks.
- [x] Verify HTTPS frontend routing, API readiness, and administrator login.
- [x] Remove and recreate every container without removing volumes, then
  verify the database state remained intact.
- [x] Create a real PostgreSQL custom-format dump, restore it into a temporary
  database, and verify role, user, and migration counts.

### B. External prerequisites

- [ ] Purchase AletCloud Pro VPS (2 vCPU, 4 GB RAM, 30 GB SSD).
- [ ] Attach a public IPv4 address.
- [ ] Obtain control of the production domain or subdomain.
- [ ] Create an SSH key and add it to the VPS.
- [ ] Choose off-server backup storage and obtain credentials.

### C. Server preparation

- [ ] Install Ubuntu LTS security updates.
- [ ] Create a non-root deployment account with sudo access.
- [ ] Disable password SSH login after key access is verified.
- [ ] Enable a firewall permitting only SSH, HTTP, and HTTPS.
- [ ] Install Docker Engine and the Compose plugin.
- [ ] Add a 2 GB swap file for temporary build spikes.
- [ ] Configure automatic security updates, NTP, and the Africa/Addis_Ababa
  timezone.
- [ ] Clone the repository to one permanent path, for example `/opt/gms/app`.
- [ ] Create `/opt/gms/backups` with restrictive permissions.

### D. Production configuration

- [ ] Copy `backend/.env.production.example` to `backend/.env`.
- [ ] Set the production domain and exact trusted host.
- [ ] Generate unique PostgreSQL, Redis, JWT, and administrator secrets.
- [ ] Set operational seed-user passwords only when those accounts are wanted.
- [ ] Set `BACKUP_PATH=/opt/gms/backups`.
- [ ] Keep `backend/.env` readable only by the deployment administrator.
- [ ] Confirm that no secret is committed to Git.

### E. First deployment

- [ ] Point the domain A record to the public IPv4 address.
- [ ] Run `sudo ./scripts/deploy.sh` from `backend/`.
- [ ] Confirm every container is healthy.
- [ ] Confirm HTTPS, login, logout, and token refresh.
- [ ] Confirm Super Admin, Inventory Manager, Tools Manager, and Job Card
  Officer permissions.
- [ ] Complete one test job from owner/vehicle through job card, proforma,
  inventory usage, invoice, and payment.
- [ ] Restart the stack and confirm the test data remains.

### F. Backup acceptance gate

- [ ] Create a manual PostgreSQL dump after the first deployment.
- [ ] Copy the dump outside the VPS and record a checksum.
- [ ] Restore the dump into a temporary PostgreSQL database.
- [ ] Verify row counts and a sample job-card history after restoration.
- [ ] Schedule database dumps at least every six hours.
- [ ] Schedule daily off-server transfer and alert when it fails.
- [ ] Enable provider-level server backups or snapshots as a second layer.

Production data entry must not begin until the restore test succeeds.

## Safe redeployment rule

Every deployment must use the same Compose project and named volumes. The
deployment sequence is backup, migration, build, start, health verification.
Never run `docker compose down -v`, delete `gms_postgres_data`, or rebuild the
VPS without first verifying an off-server backup.

## Deferred LAN phase

LAN synchronization is not part of Phase 1. Until its event log, idempotency,
soft deletion, conflict handling, and secure sync credentials are implemented,
the cloud database remains the only writable source of truth.
