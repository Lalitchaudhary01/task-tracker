# Global Notification Centre — Phase 1 Prisma Schema Sync Review

**Review Date:** December 8, 2026  
**Target Database Engine:** PostgreSQL 17.2 (`db.prisma.io:5432`)  
**Prisma Version:** 6.19.3  
**Review Mode:** Strictly read-only (no `prisma db push`, migrations, resets, deployments, or Git pushes executed).

---

## 1. Executive Verdict

- **Production Sync Status:** **NOT APPLIED.** Verified directly against the live PostgreSQL catalog that zero Phase 1 columns, enums, indexes, or tables exist yet, and no `_prisma_migrations` table exists.
- **Data Loss / Table Rewrite Risk:** **None.** Every change is strictly additive with constant SQL defaults or nullable columns. On PostgreSQL 17.2, `ALTER TABLE "Notification" ADD COLUMN ... DEFAULT ...` is metadata-only (no table rewrite), and `"Notification"` currently contains **17 rows**, `"User"` has **4 rows**, and `"WorkspaceSettings"` has **1 row**.
- **Legacy Compatibility:** **100% compatible after `db push`.** All 4 users and all 17 existing `Notification` rows belong to `workspaceId = "default"`, matching `@default("default")`.
- **Deployment Sequencing Requirement:** **`npx prisma db push` MUST execute before deploying Phase 1 application code**, because updated queries in `lib/workspace-loader.ts` and `features/notifications/` select the new `Notification` columns (`workspaceId`, `actorId`, `category`, `eventType`, `severity`, `readAt`, `archivedAt`).

---

## 2. Live Database vs. Updated `prisma/schema.prisma` Comparison

### 2.1 Live Production Schema Snapshot (Read-Only Inspection)
Verified from `information_schema` and `pg_catalog`:
- **Database Version:** `PostgreSQL 17.2 on x86_64-pc-linux-musl`
- **Prisma Migrations Table (`_prisma_migrations`):** Does **not** exist (`TABLES` check returned only `Notification`, `User`, `WorkspaceSettings`). Schema synchronization in this project uses direct `prisma db push`.
- **Current `"Notification"` Columns (10 total):**
  - `id` (`text`, `NOT NULL`, `PK`)
  - `userId` (`text`, `NOT NULL`)
  - `title` (`text`, `NOT NULL`)
  - `message` (`text`, `NOT NULL`)
  - `timestamp` (`text`, `NOT NULL`)
  - `read` (`boolean`, `NOT NULL`, `DEFAULT false`)
  - `link` (`text`, `NOT NULL`)
  - `targetId` (`text`, `NULL`)
  - `targetType` (`text`, `NULL`)
  - `createdAt` (`timestamp without time zone`, `NOT NULL`, `DEFAULT CURRENT_TIMESTAMP`)
- **Current `"Notification"` Constraints (2):**
  - `Notification_pkey`: `PRIMARY KEY (id)`
  - `Notification_userId_fkey`: `FOREIGN KEY ("userId") REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE CASCADE`
- **Current `"Notification"` Indexes (4):**
  - `Notification_pkey` `(id)`
  - `Notification_userId_createdAt_idx` `("userId", "createdAt")`
  - `Notification_userId_read_idx` `("userId", read)`
  - `Notification_userId_targetId_targetType_read_idx` `("userId", "targetId", "targetType", read)`
- **Phase 1 Notification Enums / Tables in Live DB:** None (`ENUMS: []`; neither `UserNotificationPreference` nor `NotificationTemplate` exists).

---

## 3. Exact Schema Additions (`git diff HEAD -- prisma/schema.prisma`)

### 3.1 New PostgreSQL Enums (4)
| Enum Name | Values |
|---|---|
| `NotificationCategory` | `GENERAL`, `TASKS`, `PROJECTS`, `HR`, `DRIVE`, `ANALYTICS`, `FINANCE`, `SECURITY`, `SYSTEM` |
| `NotificationSeverity` | `INFO`, `SUCCESS`, `WARNING`, `URGENT` |
| `NotificationChannel` | `IN_APP`, `EMAIL`, `WHATSAPP` |
| `NotificationPreferenceScope` | `GLOBAL`, `CATEGORY`, `EVENT` |

### 3.2 New Columns on `"Notification"` (8 Additive Columns)
| Column | Prisma Type | Nullability / Default | Purpose |
|---|---|---|---|
| `workspaceId` | `String` | `NOT NULL DEFAULT 'default'` | Workspace tenant discriminator |
| `actorId` | `String?` | `NULL` | Optional triggering actor FK -> `User(id)` |
| `category` | `NotificationCategory` | `NOT NULL DEFAULT 'GENERAL'` | Module/domain category |
| `eventType` | `String` | `NOT NULL DEFAULT 'GENERAL'` | Typed event identifier |
| `severity` | `NotificationSeverity` | `NOT NULL DEFAULT 'INFO'` | Severity level |
| `readAt` | `DateTime?` | `NULL` | Timestamp when marked read |
| `archivedAt` | `DateTime?` | `NULL` | Soft-archive timestamp |
| `metadataJson` | `String` | `NOT NULL DEFAULT '{}'` | Sanitized event metadata JSON |

### 3.3 New Indexes on `"Notification"` (4 Non-Unique Indexes)
- `@@index([workspaceId, userId, read, archivedAt, createdAt])`
- `@@index([workspaceId, userId, category, archivedAt, createdAt])`
- `@@index([workspaceId, eventType, createdAt])`
- `@@index([actorId])`

### 3.4 Relations Added / Updated
- `"Notification"`:
  - `user` relation renamed explicitly to `@relation("NotificationRecipient", fields: [userId], references: [id], onDelete: Cascade)` (SQL FK `"Notification_userId_fkey"` unchanged).
  - `actor` optional relation added: `@relation("NotificationActor", fields: [actorId], references: [id], onDelete: SetNull)` (new FK on `actorId`).
- `"User"`:
  - Schema-level relation properties only (`notifications`, `actedNotifications`, `notificationPreferences`) — **zero DDL changes to `"User"` table**.

### 3.5 New Tables (2)
1. **`"UserNotificationPreference"`**
   - Columns: `id` (`PK`), `workspaceId` (`DEFAULT 'default'`), `userId` (`FK -> User(id) ON DELETE CASCADE`), `preferenceScope` (`DEFAULT 'GLOBAL'`), `category` (`DEFAULT 'GENERAL'`), `eventType` (`DEFAULT '*'`), `enabled` (`DEFAULT true`), `inAppEnabled` (`DEFAULT true`), `emailEnabled` (`DEFAULT true`), `whatsAppEnabled` (`DEFAULT false`), `createdAt`, `updatedAt`.
   - Constraints & Indexes: `@@unique([workspaceId, userId, preferenceScope, category, eventType])`, `@@index([workspaceId, userId])`, `@@index([userId, enabled])`.
2. **`"NotificationTemplate"`**
   - Columns: `id` (`PK`), `workspaceId` (`DEFAULT 'default'`), `name`, `key`, `category` (`DEFAULT 'GENERAL'`), `eventType`, `channel` (`DEFAULT 'IN_APP'`), `subjectTemplate`, `messageTemplate`, `defaultLink` (`DEFAULT ''`), `isActive` (`DEFAULT true`), `createdAt`, `updatedAt`.
   - Constraints & Indexes: `@@unique([workspaceId, key])`, `@@index([workspaceId, category, eventType, channel, isActive])`, `@@index([isActive])`.

---

## 4. Existing Production Data & `workspaceId = "default"` Impact

Live counts inspected via read-only SQL queries:
- **`Notification` rows:** `17` total (`2` unread, `15` read, `2` distinct recipients; created between `2026-12-01T11:55:38.798Z` and `2026-12-07T04:52:49.938Z`).
- **`User` workspace distribution:** All `4` users in `"User"` have `workspaceId = "default"`.
- **`Notification` joined to `User.workspaceId`:** All `17` notifications (`2` unread, `15` read) belong to users with `workspaceId = "default"` (`0` orphan rows, `0` non-default workspace rows).
- **`WorkspaceSettings` rows:** `1` row (`id = "default"`, `emailNotifications = true`, `deadlineReminders = true`, `commentMentions = true`).

**Impact:**
- Setting `Notification.workspaceId DEFAULT 'default'` accurately matches **100% (17/17)** of existing records.
- No backfill script (`UPDATE "Notification" SET "workspaceId" = ...`) is required for existing data.

---

## 5. Foreign Keys & Referential Integrity Verification

| Foreign Key | Action | Safety Assessment |
|---|---|---|
| `Notification.userId -> User.id` | `ON UPDATE CASCADE ON DELETE CASCADE` | Preserved identically from existing DB constraint (`Notification_userId_fkey`). Zero orphaned `userId` rows exist. |
| `Notification.actorId -> User.id` | `ON UPDATE CASCADE ON DELETE SET NULL` | Column is nullable (`actorId String?`); defaults to `NULL` for legacy rows and safely sets `NULL` if an actor account is hard-deleted without wiping recipient notifications. |
| `UserNotificationPreference.userId -> User.id` | `ON UPDATE CASCADE ON DELETE CASCADE` | Cleanly removes preference records if a `User` is hard-deleted. Table starts empty. |
| `workspaceId` columns | Scalar string (`@default("default")`) | Matches the existing codebase pattern across `Department`, `Team`, `User`, `DriveClient`, `FinanceProfile`, etc. (no `Workspace` table exists in schema). |

---

## 6. Data Loss, Locking & Table Rewrite Risk Assessment

- **Data Loss Risk:** **None.** Zero tables, columns, enums, constraints, or indexes are dropped or narrowed.
- **Unique Constraint Conflict Risk:** **None.** New `UNIQUE` indexes (`@@unique`) are only on the two newly created empty tables (`UserNotificationPreference`, `NotificationTemplate`).
- **Table Rewrite Risk:** **None.** On PostgreSQL 17.2 (PG 11+ fast default behavior), `ALTER TABLE "Notification" ADD COLUMN` with non-volatile constants (`'default'`, `'GENERAL'`, `'INFO'`, `'{}'`) or `NULL` updates table metadata only without rewriting existing heap tuples.
- **Locking Duration:** `ALTER TABLE` briefly takes `ACCESS EXCLUSIVE` for metadata update and `CREATE INDEX` takes `SHARE` locks for the 4 new indexes on `"Notification"`. At **17 rows**, lock acquisition and index build complete in milliseconds.

---

## 7. Application Read Compatibility Check

After `prisma db push` completes, all existing production rows (`17` notifications) will have:
- `workspaceId = 'default'`
- `actorId = NULL`
- `category = 'GENERAL'`
- `eventType = 'GENERAL'`
- `severity = 'INFO'`
- `read = true` (15 rows) or `false` (2 rows)
- `readAt = NULL`
- `archivedAt = NULL`
- `metadataJson = '{}'`

Verified callers reading these rows:
- **`lib/workspace-loader.ts`** (`loadWorkspaceUserFeeds`, `loadWorkspaceBundleSingleQuery`): queries `WHERE n."userId" = ${userId} AND n."workspaceId" = ${workspaceId} AND n."archivedAt" IS NULL`. Matches all 17 legacy rows and maps nullable fields safely (`targetId ?? undefined`, `actorId ?? null`, `readAt ?? null`, `archivedAt ?? null`).
- **`features/notifications/repositories/notification.repository.ts`** (`listUserNotificationRecords`, `countUserUnreadNotificationRecords`, `markUserNotificationReadRecord`, `markAllUserNotificationsReadRecord`, `archiveUserNotificationRecord`): filters `workspaceId` + `archivedAt: null`; reads and updates legacy `read: false` rows cleanly (`readAt` remains `NULL` for historical already-read rows and populates on newly read items).
- **`features/notifications/components/NotificationsClient.tsx` & `components/layout/Header.tsx`**: consume `NotificationItem` identically (`id`, `title`, `message`, `timestamp`, `read`, `link`, `targetId`, `targetType`), so all 17 existing records render with zero UI breakage.

**Important Coupling Warning:** `lib/workspace-loader.ts` selects the new columns (`workspaceId`, `actorId`, `category`, `eventType`, `severity`, `readAt`, `archivedAt`) directly in raw SQL. Therefore, the updated Phase 1 app code **must not** be deployed ahead of `prisma db push`.

---

## 8. Safe, Non-Destructive Synchronization Plan

Execute only after explicit user approval:

1. **Pre-Sync Snapshot Check (Optional Read-Only Sanity Check):**
   - Confirm database connectivity and verify current `"Notification"` row count (`17`).
2. **Apply Additive Schema Push (No Destructive Flags):**
   - Run strictly:
     ```bash
     npx prisma db push
     ```
   - Never pass `--force-reset` or `--accept-data-loss`. If Prisma prints any destructive warning unexpectedly, abort immediately.
3. **Regenerate Client & Bootstrap Permissions/Catalog:**
   - Ensure Prisma client matches:
     ```bash
     npx prisma generate
     ```
4. **Post-Sync Live Verification (Read-Only):**
   - Query `information_schema.columns`, `pg_type`, `pg_indexes`, and `SELECT COUNT(*) FROM "Notification"` to confirm `17` rows preserved (`2` unread, `15` read, `workspaceId = 'default'`), 4 enums created, 8 columns + 4 indexes added on `"Notification"`, and `UserNotificationPreference` + `NotificationTemplate` tables created.
   - Verify `loadWorkspaceBundleForUser` / `listUserNotificationRecords` read legacy notifications cleanly without SQL errors.
5. **Application Deployment (Only After Step 4 Succeeds):**
   - Deploy/commit the Phase 1 application changes (keeping all cron endpoints `/api/cron/finance-reminders` and `/api/cron/analytics-reports` paused).
