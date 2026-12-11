# Future CRM Integration Contract (`arthoVista_Crm` ↔ `task-tracker/features/hr/hrms`)

> **Status:** Architecture Contract Only (CRM codebase has NOT been modified).
> **Authoritative HRMS Owner:** `/Users/lalit-m4/arthovista/task-tracker/features/hr/hrms/`
> **Target Consumer:** `/Users/lalit-m4/arthovista/arthoVista_Crm/`

---

## 1. System Ownership Boundaries

| Domain Entity | Authoritative System (`Source of Truth`) | CRM Usage Mode |
|---|---|---|
| Employee Master (`User`, `employeeCode`, `employmentType`, `status`, `managerId`) | **Task Tracker (`task-tracker`)** | Read-only sync / federated lookup via signed service API |
| Departments & Teams (`Department`, `Team`) | **Task Tracker (`task-tracker`)** | Read-only team hierarchy & sales territory alignment |
| Attendance, Biometrics, Leaves, Holidays, Announcements | **Task Tracker HRMS (`features/hr/hrms/`)** | Self-service deep links or scoped read-only status badges (e.g., "On Leave Today") |
| Sales Leads, Deals, Quotations, Recruitment Leads (`Lead`) | **ArthoVista CRM (`arthoVista_Crm`)** | CRM-owned; unaffected |

---

## 2. Employee Identity & Workspace Mapping

- **Task Tracker Identity:** `User.id` (CUID), `User.email` (unique), `User.employeeCode` (unique per `workspaceId`, e.g. `AV-EMP-0001`), `User.workspaceId` (`default` in Task Tracker single-tenant default mode).
- **CRM Identity:** `User.id`, `User.email`, `Organization.id`, `Organization.slug`, `UserOrganizationRole`.
- **Recommended Correlation Key:**
  1. Primary match: canonical lowercased `email` + optional verified `externalHrUserId` column to be added on CRM `User` during CRM integration phase.
  2. Secondary display identifier: `employeeCode` (`AV-EMP-*`).
  3. **Workspace ↔ Organization Mapping:** Maintain an explicit mapping table or env/config map `{ taskTrackerWorkspaceId -> crmOrganizationId }` because CRM is strictly multi-tenant (`Organization`) whereas Task Tracker defaults to `workspaceId = "default"`. Never infer tenant boundaries from display names alone.

---

## 3. Authentication & Service-to-Service Security

- **Rule:** Do NOT expose unauthenticated public HRMS endpoints in `task-tracker`.
- **Interactive Browser SSO (Recommended):**
  - Shared IdP / OIDC / signed session handoff or reverse-proxy cookie domain sharing if both apps sit under `*.arthovista.com`.
  - Deep links from CRM to self-service (`/dashboard/my-attendance`, `/dashboard/my-leaves`) require Task Tracker session authentication (`proxy.ts` + `requireAuth()`).
- **Server-to-Server API Auth (For CRM Read Badges / Sales Rep Availability):**
  - CRM backend calls Task Tracker integration APIs using HMAC-SHA256 signed service-to-service bearer tokens (`X-Hrms-Service-Key` + `X-Hrms-Signature` + timestamp replay window `<= 60s`), bound to an explicit `workspaceId` allowlist.
  - CRM frontend must NEVER hold Task Tracker service credentials directly.

---

## 4. Proposed Integration API Contract (Future Phase)

| Method & Endpoint (Task Tracker `/api/integrations/hrms/*`) | Purpose | Required Permission / Scope | Payload / Response Summary |
|---|---|---|---|
| `GET /api/integrations/hrms/employees` | Sync active employees & departments into CRM sales assignment dropdowns | Service scope `hrms:directory.read` | `{ workspaceId, employees: [{ id, employeeCode, name, email, departmentName, managerEmail, availability, status }] }` (Zero biometric fields!) |
| `GET /api/integrations/hrms/availability?date=YYYY-MM-DD` | Show "Present / On Leave" availability indicator on CRM lead routing | Service scope `hrms:attendance.summary.read` | `{ dateKey, statuses: [{ email, employeeCode, status: 'PRESENT' | 'ON_LEAVE' | 'ABSENT' | 'HOLIDAY' }] }` |
| `GET /api/integrations/hrms/holidays?year=2026` | Exclude company holidays from CRM SLA & follow-up timers | Service scope `hrms:holidays.read` | `{ holidays: [{ dateKey, name, type, isOptional }] }` |

> **Explicit Exclusion:** Biometric templates (`EmployeeBiometric.descriptorsJson`, snapshots, `faceDistance`) and private HR documents (`EmployeeDocument`) MUST NEVER be exposed over CRM integration APIs.

---

## 5. Error Handling & Resilience Contract

- **Standard Envelope:** `{ ok: boolean, error?: { code: 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'WORKSPACE_MISMATCH' | 'RATE_LIMITED', message: string }, data?: T }`
- **Graceful Degradation in CRM:** CRM lead assignment and pipeline operations MUST NOT fail closed if the HRMS availability service is unreachable; fall back cleanly to cached availability or `"Availability Unknown"`.
- **RBAC Mapping:**
  - CRM `ADMIN` / `OWNER` ≠ automatic HR Admin (`hr.*`). Grant `hr.*` access explicitly inside Task Tracker (`Admin -> HR Access`) so CRM sales managers only inspect direct-team availability rather than workspace-wide HR records.
