# Notifications Module — Refactoring & Optimization Report

Date: December 7, 2026  
Scope: `features/notifications/components/NotificationsClient.tsx`

## Summary of Changes
- **Safe Internal Navigation (`getSafeNotificationHref`):** Added strict allowlist sanitization ensuring `notification.link` starts with a single `/` (rejecting protocol-relative `//`, backslashes `\`, control/newline characters, or external URLs) with `/dashboard` fallback before calling `router.push(...)`.
- **Pagination:** Added client pagination via shared `@/components/common/PaginationBar` (`PAGE_SIZE = 20`) for large notification feeds.
