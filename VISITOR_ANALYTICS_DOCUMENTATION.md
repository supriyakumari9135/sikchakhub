# SikshaHub Visitor Analytics Documentation

## Overview
The **Visitor Analytics** module tracks anonymous first-party visitor sessions, page views, device/browser breakdown, approximate IP/edge geographic region, traffic attribution, and conversion funnels into MongoDB (`VisitorModel`, `VisitorSessionModel`, `PageViewModel`, `AnalyticsEventModel`) and renders real-time reports in **Super Admin → Analytics & Monitoring**.

## Architecture
- **Frontend Tracker**: `frontend/src/utils/analyticsTracker.ts` generates a random non-guessable `sikchakhub_visitor_id` (`vis_*`) in `localStorage` and `sikchakhub_session_id` (`sess_*`) in `sessionStorage`.
- **Automatic Page Tracking**: `frontend/src/App.tsx` tracks route transitions (`POST /api/v1/analytics/track/pageview`) and active time heartbeats every 30 seconds (`POST /api/v1/analytics/track/heartbeat`), sending final session duration via `navigator.sendBeacon` on tab close.
- **Session Expiration**: Sessions expire after 30 minutes of inactivity. A new session increments `totalSessions` and transitions repeat visitors to `RETURNING`.
- **Dashboard Views** (`frontend/src/components/admin/AdminAnalyticsMonitoring.tsx`):
  1. Visitor Analytics (11 KPI cards with previous-period deltas, Visitor Growth Line Chart, Traffic Donut, Device/OS/Browser, Geographic breakdown, Conversion Funnel, Platform Engagement)
  2. User Activity
  3. Visitor History (Filterable table + Visitor Journey Timeline modal)
  4. Registration Analytics
  5. Traffic Sources
  6. Page Performance
  7. Login & Session History
  8. System Activity Logs
