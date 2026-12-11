# HRMS Staging & Production Deployment Runbook

> **Target Application:** `/Users/lalit-m4/arthovista/task-tracker`
> **Module:** `features/hr/hrms/`
> **Prisma Migrations Included:**
> 1. `prisma/migrations/20261210161500_hrms_migration/migration.sql`
> 2. `prisma/migrations/20261210170000_hrms_phase_b_hardening/migration.sql`

---

## 1. Required Environment Variables

Verify every required variable on the target host before applying migrations or booting the Next.js server (never commit secrets to Git):

| Variable | Required? | Purpose & Validation Rules |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | Target PostgreSQL connection string (must explicitly verify host/database name is **staging** during staging rollouts, and **production** only during scheduled production maintenance windows). |
| `SESSION_SECRET` / `AUTH_SECRET` | **Yes** | Existing Task Tracker HMAC/session secret. Never modify across active sessions unless forcing global logouts. |
| `HRMS_BIOMETRIC_ENCRYPTION_KEY` | **Yes (Prod)** | High-entropy secret (`>= 16` chars, recommended 32+ random bytes / 64 hex chars, e.g. `openssl rand -hex 32`). Used with HKDF-SHA256 + AES-256-GCM to encrypt `EmployeeBiometric.descriptorsEncrypted`. Server fails closed in `NODE_ENV=production` if omitted or too short. |
| `DRIVE_PRIVATE_STORAGE_DIR` | **Yes (Snapshots)** | Absolute filesystem directory outside `public/` (e.g. `/var/lib/task-tracker/private-drive`) with read/write permissions for the Node runtime user. Required for biometric reference snapshot writes; never expose via HTTP static serving. |
| `SMTP_*` / WhatsApp Config | Optional | Existing Task Tracker email/WhatsApp notification transport credentials. Notification failures never roll back HRMS DB transactions. |

---

## 2. Pre-Deployment Backup & Safety Checks

1. **Verify target database identity (never deploy blindly):**
   ```bash
   # Inspect sanitized host/database without printing credentials
   node -e "const u = new URL(process.env.DATABASE_URL); console.log({ host: u.hostname, port: u.port, db: u.pathname })"
   ```
2. **Create a database snapshot / `pg_dump` before running migrations:**
   ```bash
   pg_dump "$DATABASE_URL" -Fc -f "backup-pre-hrms-$(date +%Y%m%d-%H%M%S).dump"
   ```
3. **Inspect pending migrations:**
   ```bash
   npx prisma migrate status
   ```
4. **Confirm private storage directory exists and is outside `public/`:**
   ```bash
   mkdir -p "$DRIVE_PRIVATE_STORAGE_DIR" && chmod 700 "$DRIVE_PRIVATE_STORAGE_DIR"
   ```

---

## 3. Exact Deployment Sequence

Execute these steps on **Staging first**, validate completely, then repeat during the **Production** maintenance window:

### Step 1: Pull release & install dependencies
```bash
cd /path/to/task-tracker
npm ci
```

### Step 2: Apply additive PostgreSQL migrations
```bash
npx prisma migrate deploy
npx prisma generate
```
Verify status reports all migrations applied cleanly (`Database schema is up to date`).

### Step 3: Verify database tables, constraints & indexes
Confirm the following tables and FKs exist in PostgreSQL (`psql "$DATABASE_URL" -c "\dt"`):
- `HrmsPolicySettings` (`HrmsPolicySettings_workspaceId_key`, `HrmsPolicySettings_updatedById_idx`, `HrmsPolicySettings_updatedById_fkey`)
- `EmployeeBiometric` (`EmployeeBiometric_userId_key`, `EmployeeBiometric_workspaceId_consentAccepted_idx`, consent + encryption + snapshot metadata columns)
- `AttendanceRecord` (`AttendanceRecord_workspaceId_userId_dateKey_key`)
- `AttendanceCorrectionRequest` (`AttendanceCorrectionRequest_userId_fkey`)
- `LeaveBalance` (`LeaveBalance_workspaceId_userId_year_key`)
- `LeaveRequest`, `Holiday`, `CompanyEvent`, `HrAnnouncement`, `HrAnnouncementRead`

### Step 4: Build & start application
```bash
npm run build
npm run start
```

---

## 4. Post-Deployment RBAC & Policy Setup

1. Sign in as workspace **Admin**.
2. Navigate to **Admin → HR Access** (`/admin/hr-access`) and grant explicit permissions per role:
   - **HR Role:** `hr.view`, `hr.attendance.view`, `hr.attendance.manage`, `hr.attendance.enroll`, `hr.leaves.view`, `hr.leaves.approve`, `hr.holidays.manage`, `hr.events.manage`, `hr.announcements.manage`, `hr.reports.view`, `hr.reports.export`.
   - **Read-Only HR Auditor (optional):** `hr.view`, `hr.attendance.view`, `hr.leaves.view`, `hr.reports.view` (never `approve`, `manage`, `enroll`, or `export`).
   - **Direct Managers:** No `hr.*` permission required for direct-report leave approvals (scoped automatically via `User.managerId === user.id` on **My Leaves** `/dashboard/my-leaves`).
3. Navigate to **HR → Attendance** (`/hr/attendance`) → **Geofence & Shift Policy** and configure:
   - Office location name, accurate GPS coordinates (`officeLatitude`, `officeLongitude`), and `geofenceRadiusMeters` (default `150m`).
   - Shift hours (`09:30`–`18:30`), `lateGraceMinutes` (`30`), `halfDayHoursThreshold` (`4`), `requiredDailyHours` (`8`), `workingDaysCsv`.
   - `enforceGeofence` (`true` for office attendance), `requireFaceVerification` (`true`/`false`), and yearly default quotas (`CL`/`SL`/`EL`).

---

## 5. Post-Deployment Smoke Test Checklist

Execute against staging (and quick read/punch smoke test on production) before sign-off:

- [ ] **Employee Self-Service:** Open `/dashboard/my-attendance`, accept Biometric Consent (`2026-12-v1`), verify GPS inside geofence, check in, check out, submit correction request, and verify pagination works on history.
- [ ] **Missing Biometric Block:** When `requireFaceVerification = true` and employee has not completed face enrollment, confirm Check-In button shows `Enrollment Required` and blocks check-in submission.
- [ ] **Geofence Enforcement:** Verify check-in AND check-out fail cleanly outside geofence or without GPS coordinates when `enforceGeofence = true`.
- [ ] **Biometric Privacy:** Confirm HR cannot enroll an employee on `/hr/attendance/enroll/[id]` until consent is accepted; enroll employee; inspect DB `EmployeeBiometric` row to verify `descriptorsJson = '[]'`, `descriptorsEncrypted` contains AES-GCM envelope, and snapshot file resides under `DRIVE_PRIVATE_STORAGE_DIR` (not DB).
- [ ] **Leave Concurrency & Separation of Duties:** Confirm employee cannot approve own leave; Manager only sees direct reportees; holiday/weekend dates are excluded from deducted leave days; overlapping/overdraft leaves reject.
- [ ] **Offboarding Retention Purge:** Complete an offboarding case for a test user (`/hr/offboarding`) and confirm their biometric template and private snapshot file are deleted while historical `AttendanceRecord` and `LeaveRequest` rows remain intact.
- [ ] **Reports & Exports:** Open `/hr/reports`, paginate employee rows, test search/department filter, and download both CSV and Excel exports (verify multi-page employees are included in export).
- [ ] **Existing HR Modules:** Confirm `/hr/employees`, `/hr/departments`, `/hr/teams`, `/hr/documents`, `/hr/onboarding`, `/hr/training`, `/hr/offboarding` load cleanly.

---

## 6. Backup & Rollback Strategy

- **Safe Additive Schema Design:** Both `20261210161500_hrms_migration` and `20261210170000_hrms_phase_b_hardening` are purely additive (`CREATE TABLE`, `ADD COLUMN`, `CREATE INDEX`, `ADD CONSTRAINT`) with zero destructive column/table drops.
- **Application Code Rollback:** If an application defect occurs after deployment, roll back the application container/deployment tag to the previous commit; existing Task Tracker tables and data remain untouched and compatible.
- **Database Rollback (only if strictly necessary before HRMS writes exist):** Restore from the pre-migration `pg_dump` snapshot taken in Section 2, or revoke HR access via `/admin/hr-access` while keeping DB history preserved.
- **Key Rotation Warning:** Rotating `HRMS_BIOMETRIC_ENCRYPTION_KEY` invalidates decryption of existing `descriptorsEncrypted` unless re-encrypted with a migration script or employees re-enroll biometrics. Back up `HRMS_BIOMETRIC_ENCRYPTION_KEY` in the organization's secrets vault before deployment.

---

## 7. Troubleshooting

| Symptom | Likely Cause | Resolution |
| :--- | :--- | :--- |
| `500 Biometric encryption key is not configured` on enrollment/check-in | `HRMS_BIOMETRIC_ENCRYPTION_KEY` missing or `< 16` chars in production | Set a >= 32-char secret in server env and restart runtime |
| `503 Private biometric snapshot storage is not configured` during enrollment | `DRIVE_PRIVATE_STORAGE_DIR` unset or non-writable | Set `DRIVE_PRIVATE_STORAGE_DIR` to a writable private directory and restart |
| Face recognition fails in air-gapped network | `@vladmandic/face-api` runtime script loaded from CDN fallback | Bundle `face-api.js` into `public/face-api/face-api.js` alongside `/public/models/*` |
| Employee sees `Enrollment Required` on Check-In | `requireFaceVerification = true` and employee lacks active biometric enrollment | Employee accepts consent in **My Attendance**, then HR enrolls descriptors in `/hr/attendance/enroll/[id]` |
| HR user gets `403 Forbidden` on `/hr/reports` or `/hr/leaves` | Missing granular permission (only `hr.view` was assigned) | Grant explicit `hr.reports.view` / `hr.leaves.view` in `/admin/hr-access` |
