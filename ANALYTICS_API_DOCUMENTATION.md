# SikshaHub Analytics API Documentation

## Ingestion Endpoints (Public / Optional JWT, Rate-Limited)
- `POST /api/v1/analytics/track/pageview` — Records a page view, initializes/renews a 30-min session, deduplicates identical `(sessionId, url)` hits within 5 seconds.
- `POST /api/v1/analytics/track/event` — Records granular engagement/funnel events (`signup_started`, `job_viewed`, `search_performed`, etc.) with Zod schema validation and optional `idempotencyKey`.
- `POST /api/v1/analytics/track/heartbeat` — Updates active session duration and page exit timestamps.
- `POST /api/v1/analytics/consent` — Persists analytics opt-in/opt-out choice and anonymizes visitor identifiers on opt-out.

## Super Admin Endpoints (`authenticateJWT` + `requireRole(['ADMIN'])`)
- `GET /api/v1/analytics/admin/overview` — KPIs, deltas, growth series (`daily`/`weekly`/`monthly`), traffic sources, devices, geography, top pages, and conversion funnels.
- `GET /api/v1/analytics/admin/visitors` — Paginated, searchable, filterable visitor list.
- `GET /api/v1/analytics/admin/visitors/:visitorId` — Visitor profile, sessions, page views, and chronological journey (audit-logged).
- `GET /api/v1/analytics/admin/users` — Paginated user activity summary across Teacher, Employer, HR, and Admin roles.
- `GET /api/v1/analytics/admin/users/:userId` — Detailed user chronological timeline (audit-logged).
- `GET /api/v1/analytics/admin/logins` — Login & session history with success/fail counts and suspicious attempt filtering.
- `GET /api/v1/analytics/admin/registrations` — Registration breakdown and Job Seeker vs Job Poster time series.
- `GET /api/v1/analytics/admin/engagement` — Active users, shortlist rate, CV upload rate, popular subjects/levels/locations.
- `GET /api/v1/analytics/admin/audit-logs` — Append-only system and administrative audit log viewer.
- `POST /api/v1/analytics/admin/audit-export` — Logs CSV/Excel/PDF report exports into `AuditLogModel`.
- `POST /api/v1/analytics/admin/privacy/anonymize` — Anonymizes a visitor or user record on privacy request.
