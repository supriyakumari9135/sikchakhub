# SikshaHub Analytics Security & Privacy

1. **Strict Backend RBAC**: All `/api/v1/analytics/admin/*` routes enforce `authenticateJWT` + `requireRole(['ADMIN'])`. Non-Admin roles (`HR`, `EMPLOYER`, `TEACHER`) receive `403 Forbidden`.
2. **Sensitive Data Stripping**: `sanitizeMetadata()` in `backend/src/services/analyticsService.ts` strips keys including `password`, `passwordHash`, `otp`, `code`, `token`, `jwt`, `secret`, `authorization`, `cvText`, `resumeBase64`, and `apiKey` before saving any analytics event or user activity record.
3. **No Invasive Fingerprinting or GPS**: Uses randomly generated `vis_*` / `sess_*` tokens rather than browser/canvas fingerprinting. Geographic info is derived only from CDN/proxy headers (`cf-ipcountry`, `x-vercel-ip-*`, etc.) and marked `isApproximate: true`.
4. **User Consent & Anonymization**: `PrivacyConsentBanner` (`frontend/src/components/PrivacyConsentBanner.tsx`) lets visitors opt out at any time, immediately halting tracking and anonymizing existing visitor records via `POST /api/v1/analytics/consent`.
5. **Immutable Audit Trail**: `AuditLogModel` exposes read-only query routes (`GET /api/v1/analytics/admin/audit-logs`) with no edit or delete endpoints; sensitive detail views and CSV/Excel/PDF exports are automatically audit-logged.
6. **Rate Limiting & Identity Integrity**: Ingestion routes enforce per-IP rate limiting (240 req/min) and derive `userId`/`userRole` exclusively from verified JWTs when authenticated.
