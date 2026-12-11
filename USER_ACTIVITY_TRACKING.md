# SikshaHub User Activity Tracking Documentation

## Tracked Entities & Timelines
All authenticated lifecycle actions across **Job Seekers (`TEACHER`)**, **Job Posters (`EMPLOYER`)**, **HR Accounts (`HR`)**, and **Super Admins (`ADMIN`)** are stored in `UserActivityModel` (`backend/src/db/mongodb.ts`) and linked with `VisitorModel`, `VisitorSessionModel`, `LoginHistoryModel`, `JobApplicationModel`, `JobVacancyModel`, and `InterviewModel`.

## Integrated Backend Hooks
- **Registration (`POST /api/v1/auth/register`)**: Links anonymous `visitorId` (when consent is granted), logs `signup_completed` event, and records `ACCOUNT_CREATED`.
- **Verification (`POST /api/v1/auth/otp/verify-email`, `/verify-phone`)**: Logs `email_verified` / `phone_verified` idempotently and records timeline entries.
- **Login & Logout (`POST /api/v1/auth/login`, `POST /api/v1/auth/logout`)**: Records `LoginHistoryModel` (`SUCCESS` / `FAILED`), device/browser/OS, IP address (admin-only), suspicious attempt detection, and session duration on logout.
- **Jobs, Applications & Interviews**:
  - `POST /api/v1/jobs` → `job_posted` / `JOB_CREATED`
  - `POST /api/v1/applications` → `job_applied` / `JOB_APPLIED`
  - `PATCH /api/v1/applications/:id/stage` (`SHORTLISTED`) → `application_shortlisted` / `APPLICATION_SHORTLISTED`
  - `POST /api/v1/interviews` → `interview_scheduled` / `INTERVIEW_SCHEDULED`
