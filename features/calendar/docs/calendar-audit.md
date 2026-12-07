# Calendar Module — Architecture, Security & Performance Audit

- **Files:** `CalendarClient.tsx` (559 LOC), `components/index.ts`, `index.ts`.
- **Consumers:** `app/dashboard/calendar/page.tsx`.
- **Key Findings:**
  1. **Bug:** Hardcodes `'2026-12-01'` as initial date, "Today" jump target, and current-day highlight instead of runtime `todayYmdLocal()`.
  2. **Type Safety:** Unsafe cast `ev.status as Priority & never` when passing status strings into `<StatusBadge>` / badge logic.
  3. **Performance:** Subscribes to full `useWorkspace()` context without `React.memo` on calendar day cells or event buttons.
