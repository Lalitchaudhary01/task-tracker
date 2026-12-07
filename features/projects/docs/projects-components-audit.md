# Projects Components — Complete Audit & Dependency Map

Project Path: `/Users/lalit-m4/arthovista/task-tracker/`  
Target Directory: `features/projects/components/`  
Date: December 7, 2026

---

## 1. Component Inventory (`features/projects/components/`)

| Component | File Path | LOC | Purpose & Functionality | Category |
| --- | --- | --- | --- | --- |
| `ProjectsClient` (`ProjectsPage` alias) | `features/projects/components/ProjectsClient.tsx` | 401 | Main `/dashboard/projects` workspace: search + status/dept filter toolbar, Grid/List layout toggle, per-project task completion bars, edit/delete actions, `CreateProjectDialog` & `ConfirmDialog`. | **B — Project-Specific** |
| `ProjectDetailClient` | `features/projects/components/ProjectDetailClient.tsx` | 396 | `/dashboard/projects/[id]` view: fallback lookup via `getProjectByIdAction`, 4 overview KPI cards, Project Tasks list, Project Members panel (+ add/remove), `ProjectMilestonesReadOnlyPanel`, and `CreateProjectDialog`. | **B — Project-Specific** |
| `CreateProjectDialog` (+ `ProjectFormBody`) | `features/projects/components/CreateProjectDialog.tsx` | 458 | Modal dialog for creating or editing a project (`name`, `description`, `ownerId`, `departmentId`, `status`, `startDate`, `deadline`, searchable multi-select member checklist). | **B — Project-Specific** |
| Barrel (`index.ts`) | `features/projects/components/index.ts` | 6 | Re-exports `ProjectsClient`, `ProjectsPage`, `ProjectDetailClient`, `CreateProjectDialog`. | **Barrel** |

---

## 2. Complete Usage & Dependency Mapping

### 2.1 `ProjectsClient` (`ProjectsClient.tsx`)
- **Consumed In:**
  - `app/dashboard/projects/page.tsx` (Server Component rendering `<ProjectsClient />`)
  - Re-exported via `features/projects/components/index.ts` and `features/projects/index.ts`
- **Imports & Dependencies:**
  - Shared primitives: `PageHeader`, `SearchInput`, `FilterDropdown`, `StatusBadge`, `UserAvatar`, `EmptyState`, `ConfirmDialog` (`@/components/common/*`)
  - Feature siblings: `CreateProjectDialog` (**static import**), `useWorkspace` (`@/features/providers`), `formatShortDate`, `cn` (`@/lib/utils`), `lucide-react`

### 2.2 `ProjectDetailClient` (`ProjectDetailClient.tsx`)
- **Consumed In:**
  - `app/dashboard/projects/[id]/page.tsx` (Server Component `<Suspense>` wrapper `ProjectDetailLoader`)
  - Re-exported via `features/projects/components/index.ts` and `features/projects/index.ts`
- **Imports & Dependencies:**
  - Shared primitives: `StatusBadge`, `OverduePill`, `PriorityBadge`, `UserAvatar`, `EmptyState`, `AccessDenied`
  - Feature/Cross-feature imports: `CreateProjectDialog` (**static import**), `ProjectMilestonesReadOnlyPanel` (**static import** from `@/features/finance/components/milestones/ProjectMilestonesReadOnlyPanel`), `getProjectByIdAction` (`../actions`), `isAdminMember` (`@/lib/auth-client`), `useWorkspace`

### 2.3 `CreateProjectDialog` (`CreateProjectDialog.tsx`)
- **Consumed In:**
  - `components/layout/DashboardLayout.tsx` (loaded via `next/dynamic(() => import('@/features/projects').then((m) => m.CreateProjectDialog))`)
  - `features/projects/components/ProjectsClient.tsx` (edit modal, **static import**)
  - `features/projects/components/ProjectDetailClient.tsx` (edit modal, **static import**)
- **Imports & Dependencies:**
  - `Modal`, `UserAvatar` (`@/components/common/*`), `useWorkspace`, `formatRoleLabel`, `isAdminMember`, `REFERENCE_TODAY`, `cn`

---

## 3. Shared Primitives & Cross-App Duplication Findings

Inspected `components/common/` (17 shared UI primitives including `Modal`, `PaginationBar`, `DataTable`, `PageHeader`, `SearchInput`, `FilterDropdown`, `StatusBadge`, `PriorityBadge`, `UserAvatar`, `EmptyState`, `ConfirmDialog`, `AccessDenied`, `LazyFallback`, `RouteLoadingSkeleton`, `RouteErrorState`, `RoleBadge`, `ToastContainer`), `components/layout/`, and other feature modules (`features/dashboard`, `features/hr`, `features/finance`, `features/tasks`).

1. **Duplicated Progress Bar (`Globally Reusable` Candidate → `components/common/ProgressBar.tsx`):**
   Identical `<div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#635BDB]" style={{ width: `${pct}%` }} /></div>` progress track markup is duplicated in **7 locations** across the codebase:
   - `features/projects/components/ProjectsClient.tsx` (Grid card line 250 + List row line 349)
   - `features/projects/components/ProjectDetailClient.tsx` (Completion card line 193)
   - `features/dashboard/components/OverviewClient.tsx` (Project Progress section line 399)
   - `features/hr/components/HrOverviewClient.tsx` (line 169)
   - `features/hr/components/HrOnboardingDashboardClient.tsx` (line 203)
   - `features/hr/components/HrTrainingDashboardClient.tsx` (line 156)
   None of these include accessible ARIA `role="progressbar"` / `aria-valuenow` attributes or 0–100 clamping.

2. **Duplicated Task Completion Calculation:**
   `projects` × `tasks` completion calculation logic (`tasks.filter(t => t.projectId === project.id)` + `Completed` ratio) is duplicated in `ProjectsClient.tsx` (inside `useMemo`), `ProjectDetailClient.tsx`, and `OverviewClient.tsx`.

3. **Existing Global Primitives Not Yet Leveraged in Projects:**
   - `PaginationBar` (`components/common/PaginationBar.tsx`) exists globally and can paginate large project lists and large project task lists cleanly without inventing new UI controls.
   - `OverlayLoadingFallback` and `PanelLoadingFallback` (`components/common/LazyFallback.tsx`) exist for dynamic dialogs and secondary panels.

---

## 4. Performance, Bundling & Re-Render Audit Issues

| ID | Location | Issue | Severity |
| --- | --- | --- | --- |
| **P1** | `components/layout/DashboardLayout.tsx:22-25, 96` | `dynamic(() => import('@/features/projects').then((m) => m.CreateProjectDialog))` pulls the entire `@/features/projects` barrel (`ProjectsClient` + `ProjectDetailClient` + `CreateProjectDialog`) AND mounts `<CreateProjectDialog />` eagerly before `createProjectModalOpen` is ever `true`. | **High** |
| **P2** | `ProjectsClient.tsx:46-78` | `O(P × T)` nested `.filter()` scan runs across ALL `tasks` for every `project` on every single `search` keystroke, `statusFilter`, or `deptFilter` change (instead of pre-indexing task counts by `projectId` in an independent `O(T)` memo on `[tasks]`). | **High** |
| **P3** | `ProjectsClient.tsx:22, 378-398` | `CreateProjectDialog` (458 LOC) and `ConfirmDialog` are statically imported and eagerly rendered even when closed (`editingProject === null`, `projectToDelete === null`). | **Medium** |
| **P4** | `ProjectDetailClient.tsx:19, 21, 387-393` | `CreateProjectDialog` and Finance's `ProjectMilestonesReadOnlyPanel` are statically imported, increasing initial `/dashboard/projects/[id]` JS payload even before modal open or secondary panel load. | **High** |
| **P5** | `ProjectsClient.tsx` (Grid & List) | Inline card and row JSX inside `.map()` re-renders every card/row on search/modal toggle; no pagination when workspaces accumulate many projects; lacks `useDeferredValue` for large search filtering. | **Medium** |
| **P6** | `ProjectDetailClient.tsx` | Single 396-line client component combines KPI overview cards, task list, member add/remove panel, finance panel, and edit modal; large project task lists render unpaginated. | **Medium** |
| **P7** | `ProjectDetailClient.tsx` & `ProjectsClient.tsx` | Missing accessible `role="progressbar"` on completion bars and missing confirmation / busy disabled state while adding a project member (`handleAddMember` doesn't lock button during async submit). | **Low** |

---

## 5. Planned Classification & Refactoring Roadmap

1. **Category A — Extract Globally Reusable Primitive:**
   - Create `components/common/ProgressBar.tsx` (clamped `0..100`, `role="progressbar"`, ARIA attributes, customizable bar color/height) and adopt it in `ProjectsClient` cards/rows, `ProjectDetailClient`, and `OverviewClient` (keeping HR safe & minimal or updating its duplicate tracks too).
   - Add pure shared helper `summarizeProjectTasks` / `buildProjectTaskStatsMap` cleanly without unnecessary wrapper bloat.
2. **Category B — Decompose Project Feature Components (`features/projects/components/`):**
   - `ProjectCard.tsx` (`React.memo`, grid card UI using `ProgressBar`)
   - `ProjectListRow.tsx` (`React.memo`, list row UI using `ProgressBar`)
   - `ProjectOverviewCards.tsx` (`React.memo`, 4 summary KPI cards using `ProgressBar`)
   - `ProjectTasksSection.tsx` (task list with optional client search / `PaginationBar` for large task lists)
   - `ProjectMembersPanel.tsx` (member roster + busy-guarded Add/Remove controls)
   - Slim, fast `ProjectsClient.tsx` & `ProjectDetailClient.tsx` orchestrating memoized data and dynamic panels/modals.
3. **Category C — Lazy Loading & Code Splitting:**
   - Fix `DashboardLayout.tsx` direct import `@/features/projects/components/CreateProjectDialog` and mount only when `createProjectModalOpen` is true.
   - Dynamically import `CreateProjectDialog` (`OverlayLoadingFallback`) and `ConfirmDialog` in `ProjectsClient.tsx` (mounted only when `editingProject` / `projectToDelete` is non-null).
   - Dynamically import `ProjectMilestonesReadOnlyPanel` (`PanelLoadingFallback`) and `CreateProjectDialog` (`OverlayLoadingFallback`) in `ProjectDetailClient.tsx` (edit dialog mounted only when `editOpen` is true).
