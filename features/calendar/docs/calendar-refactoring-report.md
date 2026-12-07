# Calendar Module — Refactoring & Optimization Report

Date: December 7, 2026  
Scope: `features/calendar/components/CalendarClient.tsx`

## Summary of Changes
- **Dynamic "Today" Date Resolution:** Replaced all hardcoded `'2026-12-01'` date strings (initial state, "Today" button reset, and Month/Week `isToday` highlights) with `todayYmdLocal()` from `@/lib/domain-helpers`.
- **Type Safety Cleanup:** Typed `CalendarEvent.status` strictly as `TaskStatus | ProjectStatus`, removing the unsafe `ev.status as Priority & never` cast when rendering `<StatusBadge />`.
