# HR Module — Architecture, Security & Performance Audit

- **Scale:** 9 action files, 10 service files, 21 component files, schemas/types (`features/hr/`), 19 route entry points (`app/hr/**` + `/dashboard/my-{documents,onboarding,training}`).
- **External Consumers:** `features/team/actions/team.actions.ts`, `features/users/components/UsersClient.tsx` & `UserFormModal.tsx`, `app/api/hr/documents/[id]/route.ts`.
- **Key Findings:**
  1. **Action DB Leak:** `employee-document.actions.ts:283` calls `prisma.employeeDocument.findUnique` directly inside a Server Action instead of delegating to `employee-document.service.ts` / repository.
  2. **Missing Zod & Scope Guards:** `getEmployeeDocumentSummaryAction`, `replaceEmployeeDocumentVersionAction` metadata, `listOnboardingTemplatesAction`, `toggleOnboardingTemplateStateAction`, and `toggleTrainingCourseArchiveAction` omit Zod checks; `updateOnboardingRecordStatusAction` reads `input.status` before `.safeParse()`; `training.service.ts:updateTrainingCourse` & `onboarding.service.ts` skip workspace verification on related IDs.
  3. **Performance & UI:** Sequential independent queries in `employee-lifecycle.service.ts` and `training.service.ts`, loop `projectMember.upsert` in `executeSafeAssignmentHandover`, 3 remaining inline progress bars (`HrOnboardingDetailClient`, `MyOnboardingClient`, `MyTrainingClient`), unpaginated training tables, no `useDeferredValue`, and static inline modals in 11 oversized components.
