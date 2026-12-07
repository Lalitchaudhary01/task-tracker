# HR Module — Refactoring & Optimization Report

Date: December 7, 2026  
Scope: `features/hr/`

## Summary of Changes
- **Repository Layer (`features/hr/repositories/hr.repository.ts`, `index.ts`):** Introduced dedicated repository queries for active HR workspace entities and department lookups (`findHrDepartmentInWorkspace`).
- **Schema Validation Hardening (`features/hr/schemas/hr.schemas.ts`):** Added 4 missing Zod validation schemas covering employee document versioning, onboarding status/template options, and training course archiving (`updateOnboardingRecordStatusSchema`, `toggleTrainingCourseArchiveSchema`).
- **Action Layer Cleanup & Safety:** Removed direct `prisma` queries from `features/hr/actions/employee-document.actions.ts` by delegating version replacement and authorization checks to `replaceEmployeeDocumentVersion` in the service layer; updated `onboarding.actions.ts` and `training.actions.ts` to validate and read strictly from `parsed.data`.
- **Service Optimizations & Isolation:** Parallelized `validateTrainingCourseRefs` on course create/update in `training.service.ts`; enforced workspace and active user checks on `assignedUserId` and scoped dashboard lookups in `onboarding.service.ts`; batched project ownership promotion inside transactions (`batchPromoteProjectOwnershipInTx`) and parallelized validation checks in `employee-lifecycle.service.ts`.
- **Shared UI Primitive Adoption:** Replaced custom progress bar elements with `@/components/common/ProgressBar` across `HrOnboardingDetailClient.tsx`, `MyOnboardingClient.tsx`, and `MyTrainingClient.tsx`.
