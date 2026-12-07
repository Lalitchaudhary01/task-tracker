import { z } from 'zod';

export const hrEntityIdSchema = z
  .string()
  .trim()
  .min(1, 'Record ID is required.')
  .max(80);

export const paginationQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(''),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(12),
});

export const departmentListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['ALL', 'ACTIVE', 'INACTIVE']).optional().default('ALL'),
});

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2, 'Department name must be at least 2 characters.').max(80),
  description: z.string().trim().max(400).optional().default(''),
  headId: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

export const updateDepartmentSchema = z.object({
  id: hrEntityIdSchema,
  name: z.string().trim().min(2, 'Department name must be at least 2 characters.').max(80).optional(),
  description: z.string().trim().max(400).optional(),
  headId: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const toggleDepartmentStatusSchema = z.object({
  id: hrEntityIdSchema,
  isActive: z.boolean(),
});

export const deleteDepartmentSchema = z.object({
  id: hrEntityIdSchema,
  reassignDepartmentId: z.string().trim().max(80).nullable().optional(),
});

export const teamListQuerySchema = paginationQuerySchema.extend({
  departmentId: z.string().trim().max(80).optional().default('ALL'),
  status: z.enum(['ALL', 'ACTIVE', 'INACTIVE']).optional().default('ALL'),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2, 'Team name must be at least 2 characters.').max(80),
  description: z.string().trim().max(400).optional().default(''),
  departmentId: hrEntityIdSchema,
  leadId: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

export const updateTeamSchema = z.object({
  id: hrEntityIdSchema,
  name: z.string().trim().min(2, 'Team name must be at least 2 characters.').max(80).optional(),
  description: z.string().trim().max(400).optional(),
  departmentId: hrEntityIdSchema.optional(),
  leadId: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const toggleTeamStatusSchema = z.object({
  id: hrEntityIdSchema,
  isActive: z.boolean(),
});

export const deleteTeamSchema = z.object({
  id: hrEntityIdSchema,
  reassignToTeamId: z.string().trim().max(80).nullable().optional(),
});

export const employeeDirectoryQuerySchema = paginationQuerySchema.extend({
  departmentId: z.string().trim().max(80).optional().default('ALL'),
  teamId: z.string().trim().max(80).optional().default('ALL'),
  roleId: z.string().trim().max(80).optional().default('ALL'),
  status: z.enum(['ALL', 'ACTIVE', 'INACTIVE', 'DELETED']).optional().default('ALL'),
  employmentType: z
    .enum(['ALL', 'FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'])
    .optional()
    .default('ALL'),
  includeDeleted: z.boolean().optional().default(false),
});

export const updateEmployeeLifecycleSchema = z.object({
  userId: hrEntityIdSchema,
  employeeCode: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9_-]*$/, 'Employee code may only use letters, numbers, hyphens, and underscores.')
    .nullable()
    .optional(),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']).optional(),
  phone: z.string().trim().max(32).optional(),
  onboardingStatus: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD']).optional(),
  roleTitle: z.string().trim().min(1).max(120).optional(),
  departmentId: hrEntityIdSchema.optional(),
  teamId: z.string().trim().max(80).nullable().optional(),
  managerId: z.string().trim().max(80).nullable().optional(),
  teamLeadId: z.string().trim().max(80).nullable().optional(),
  location: z.string().trim().max(120).optional(),
  joinedDate: z.string().trim().max(24).optional(),
  bio: z.string().trim().max(500).optional(),
});

export const deactivateEmployeeSchema = z.object({
  userId: hrEntityIdSchema,
  reassignToUserId: z.string().trim().max(80).nullable().optional(),
  reason: z.string().trim().max(300).optional(),
});

export const softDeleteEmployeeSchema = z.object({
  userId: hrEntityIdSchema,
  reassignToUserId: z.string().trim().max(80).nullable().optional(),
  acknowledgeOutstanding: z.boolean().optional().default(false),
  confirmationText: z.string().trim().max(80).optional(),
});

export const restoreEmployeeSchema = z.object({
  userId: hrEntityIdSchema,
  activateImmediately: z.boolean().optional().default(false),
});

export const updateHrSettingsSchema = z.object({
  hrEmployeeCodePrefix: z
    .string()
    .trim()
    .min(2, 'Prefix must be at least 2 characters.')
    .max(16)
    .regex(/^[A-Za-z0-9_-]+$/, 'Prefix may only contain letters, numbers, hyphens, and underscores.'),
  hrDefaultEmploymentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']),
  hrRequireReassignmentOnDeactivate: z.boolean(),
});

export const employeeDocumentCategorySchema = z.enum([
  'OFFER_LETTER',
  'APPOINTMENT_LETTER',
  'IDENTITY_PROOF',
  'ADDRESS_PROOF',
  'PAN_CARD',
  'AADHAAR_CARD',
  'BANK_DETAILS',
  'EDUCATIONAL_CERTIFICATES',
  'EXPERIENCE_LETTER',
  'NDA_EMPLOYMENT_AGREEMENT',
  'SALARY_SLIPS',
  'APPRAISAL_LETTERS',
  'RESIGNATION_LETTER',
  'RELIEVING_LETTER',
  'OTHER',
]);

export const employeeDocumentVerificationSchema = z.enum([
  'PENDING',
  'VERIFIED',
  'REJECTED',
  'RENEWAL_REQUIRED',
]);

export const employeeDocumentVisibilitySchema = z.enum([
  'HR_AND_EMPLOYEE',
  'HR_ONLY',
]);

export const employeeDocumentsQuerySchema = paginationQuerySchema.extend({
  employeeId: z.string().trim().max(80).optional().default('ALL'),
  category: z
    .union([z.literal('ALL'), employeeDocumentCategorySchema])
    .optional()
    .default('ALL'),
  verificationStatus: z
    .union([z.literal('ALL'), employeeDocumentVerificationSchema])
    .optional()
    .default('ALL'),
  expiryStatus: z
    .enum([
      'ALL',
      'EXPIRED',
      'EXPIRING_7D',
      'EXPIRING_30D',
      'VALID',
      'RENEWAL_NEEDED',
    ])
    .optional()
    .default('ALL'),
  includeArchived: z.boolean().optional().default(false),
});

export const uploadEmployeeDocumentMetaSchema = z.object({
  employeeId: hrEntityIdSchema,
  category: employeeDocumentCategorySchema,
  title: z.string().trim().min(2, 'Document title must be at least 2 characters.').max(140),
  description: z.string().trim().max(500).optional().default(''),
  expiryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must use YYYY-MM-DD format.')
    .nullable()
    .optional(),
  isRequired: z.boolean().optional().default(false),
  visibility: employeeDocumentVisibilitySchema.optional().default('HR_AND_EMPLOYEE'),
  changeNote: z.string().trim().max(300).optional().default(''),
});

export const updateEmployeeDocumentMetaSchema = z.object({
  documentId: hrEntityIdSchema,
  category: employeeDocumentCategorySchema.optional(),
  title: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(500).optional(),
  expiryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must use YYYY-MM-DD format.')
    .nullable()
    .optional(),
  isRequired: z.boolean().optional(),
  visibility: employeeDocumentVisibilitySchema.optional(),
});

export const verifyEmployeeDocumentSchema = z.object({
  documentId: hrEntityIdSchema,
  verificationStatus: employeeDocumentVerificationSchema,
  verificationNotes: z.string().trim().max(400).optional().default(''),
});

export const archiveEmployeeDocumentSchema = z.object({
  documentId: hrEntityIdSchema,
  archive: z.boolean(),
});

export const offboardingExitTypeSchema = z.enum([
  'RESIGNATION',
  'TERMINATION',
  'CONTRACT_END',
  'OTHER',
]);

export const offboardingCaseStatusSchema = z.enum([
  'INITIATED',
  'IN_PROGRESS',
  'PENDING_APPROVAL',
  'COMPLETED',
  'CANCELLED',
]);

export const offboardingTaskStatusSchema = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'SKIPPED',
]);

export const offboardingApprovalTypeSchema = z.enum(['HR', 'MANAGER', 'FINANCE']);

export const offboardingApprovalStatusSchema = z.enum(['APPROVED', 'REJECTED']);

export const offboardingListQuerySchema = paginationQuerySchema.extend({
  status: z.union([z.literal('ALL'), offboardingCaseStatusSchema]).optional().default('ALL'),
  exitType: z.union([z.literal('ALL'), offboardingExitTypeSchema]).optional().default('ALL'),
});

export const initiateOffboardingSchema = z.object({
  employeeId: hrEntityIdSchema,
  initiationDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid initiation date.'),
  lastWorkingDay: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid last working day.'),
  noticePeriodDays: z.coerce.number().int().min(0).max(365).optional().default(0),
  exitType: offboardingExitTypeSchema,
  exitReason: z.string().trim().min(3, 'Exit reason is required.').max(600),
  hrOwnerId: z.string().trim().max(80).nullable().optional(),
  managerId: z.string().trim().max(80).nullable().optional(),
  templateId: z.string().trim().max(80).nullable().optional(),
  internalRemarks: z.string().trim().max(1000).optional().default(''),
});

export const updateOffboardingTaskSchema = z.object({
  taskId: hrEntityIdSchema,
  status: offboardingTaskStatusSchema.optional(),
  assignedToId: z.string().trim().max(80).nullable().optional(),
  dueDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  remarks: z.string().trim().max(500).optional(),
  documentId: z.string().trim().max(80).nullable().optional(),
});

export const executeHandoverSchema = z.object({
  caseId: hrEntityIdSchema,
  projectOwnerTransfers: z
    .array(
      z.object({
        projectId: hrEntityIdSchema,
        newOwnerId: hrEntityIdSchema,
      })
    )
    .optional()
    .default([]),
  removeMembershipProjectIds: z.array(hrEntityIdSchema).optional().default([]),
  openTasksReassignToUserId: z.string().trim().max(80).nullable().optional(),
  reportingReassignToUserId: z.string().trim().max(80).nullable().optional(),
  leadTeamReassignToUserId: z.string().trim().max(80).nullable().optional(),
});

export const decideOffboardingApprovalSchema = z.object({
  caseId: hrEntityIdSchema,
  approvalType: offboardingApprovalTypeSchema,
  decision: offboardingApprovalStatusSchema,
  comments: z.string().trim().max(600).optional().default(''),
});

export const completeOffboardingSchema = z.object({
  caseId: hrEntityIdSchema,
  overrideUsed: z.boolean().optional().default(false),
  overrideReason: z.string().trim().max(600).optional().default(''),
});

export const cancelOffboardingSchema = z.object({
  caseId: hrEntityIdSchema,
  reason: z.string().trim().min(3, 'Cancellation reason is required.').max(400),
});

export const createOffboardingTemplateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(400).optional().default(''),
  exitType: offboardingExitTypeSchema.nullable().optional(),
  items: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        description: z.string().trim().max(400).optional().default(''),
        defaultRoleHint: z.enum(['HR', 'MANAGER', 'FINANCE', 'IT']).default('HR'),
        dueDaysOffset: z.coerce.number().int().min(-90).max(90).default(0),
        isRequired: z.boolean().default(true),
      })
    )
    .min(1, 'Template must contain at least one checklist item.'),
});

// ==========================================
// Phase 4: Employee Onboarding & Training Schemas
// ==========================================

export const onboardingRecordStatusSchema = z.enum([
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
]);

export const onboardingPhaseSchema = z.enum([
  'BEFORE_JOINING',
  'FIRST_DAY',
  'FIRST_WEEK',
  'FIRST_MONTH',
]);

export const onboardingOwnerTypeSchema = z.enum([
  'EMPLOYEE',
  'MANAGER',
  'HR',
  'IT',
]);

export const onboardingItemStatusSchema = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'SKIPPED',
]);

export const trainingAssignmentStatusSchema = z.enum([
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'FAILED',
]);

export const onboardingTemplateItemInputSchema = z.object({
  phase: onboardingPhaseSchema,
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().default(''),
  ownerType: onboardingOwnerTypeSchema.default('HR'),
  assignedUserId: z.string().trim().max(80).nullable().optional(),
  dueDaysOffset: z.coerce.number().int().min(-90).max(180).default(0),
  isMandatory: z.boolean().default(true),
  requiresDocument: z.boolean().default(false),
  documentCategory: employeeDocumentCategorySchema.nullable().optional(),
});

export const createOnboardingTemplateSchema = z.object({
  name: z.string().trim().min(2, 'Template name is required.').max(120),
  description: z.string().trim().max(600).optional().default(''),
  departmentId: z.string().trim().max(80).nullable().optional(),
  roleId: z.string().trim().max(80).nullable().optional(),
  employmentType: z
    .enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'])
    .nullable()
    .optional(),
  requiredDocCategories: z
    .array(employeeDocumentCategorySchema)
    .optional()
    .default([]),
  policyTitle: z.string().trim().min(2).max(160).optional(),
  policySummary: z.string().trim().max(1000).optional(),
  items: z
    .array(onboardingTemplateItemInputSchema)
    .min(1, 'Template must contain at least one checklist item.'),
});

export const updateOnboardingTemplateSchema = createOnboardingTemplateSchema.extend({
  templateId: hrEntityIdSchema,
  isActive: z.boolean().optional(),
});

export const onboardingListQuerySchema = paginationQuerySchema.extend({
  status: z.union([z.literal('ALL'), onboardingRecordStatusSchema]).optional().default('ALL'),
  departmentId: z.string().trim().max(80).optional().default('ALL'),
});

export const assignEmployeeOnboardingSchema = z.object({
  employeeId: hrEntityIdSchema,
  templateId: z.string().trim().max(80).nullable().optional(),
  joiningDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Joining date must use YYYY-MM-DD format.'),
  hrOwnerId: z.string().trim().max(80).nullable().optional(),
  managerId: z.string().trim().max(80).nullable().optional(),
  hrNotes: z.string().trim().max(1000).optional().default(''),
});

export const updateOnboardingItemSchema = z.object({
  itemId: hrEntityIdSchema,
  status: onboardingItemStatusSchema.optional(),
  assignedToId: z.string().trim().max(80).nullable().optional(),
  dueDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  employeeNotes: z.string().trim().max(600).optional(),
  reviewerComments: z.string().trim().max(600).optional(),
  documentId: z.string().trim().max(80).nullable().optional(),
});

export const updateOnboardingRecordStatusSchema = z.object({
  onboardingId: hrEntityIdSchema,
  status: onboardingRecordStatusSchema,
  holdReason: z.string().trim().max(500).optional().default(''),
  hrNotes: z.string().trim().max(1000).optional(),
});

export const selfCompleteOnboardingItemSchema = z.object({
  itemId: hrEntityIdSchema,
  status: z.enum(['IN_PROGRESS', 'COMPLETED']),
  employeeNotes: z.string().trim().max(600).optional(),
  documentId: z.string().trim().max(80).nullable().optional(),
});

export const acknowledgePolicySchema = z.object({
  onboardingId: hrEntityIdSchema,
  policyKey: z.string().trim().min(2).max(80).default('COMPANY_HANDBOOK_POLICIES'),
  notes: z.string().trim().max(400).optional().default(''),
});

export const trainingCoursesQuerySchema = paginationQuerySchema.extend({
  category: z.string().trim().max(80).optional().default('ALL'),
  mandatory: z.enum(['ALL', 'MANDATORY', 'OPTIONAL']).optional().default('ALL'),
  includeArchived: z.boolean().optional().default(false),
});

export const createTrainingCourseSchema = z.object({
  title: z.string().trim().min(2, 'Course title is required.').max(140),
  description: z.string().trim().max(1000).optional().default(''),
  category: z.string().trim().min(2).max(80).default('Company & Culture'),
  departmentId: z.string().trim().max(80).nullable().optional(),
  roleId: z.string().trim().max(80).nullable().optional(),
  materialTitle: z.string().trim().max(160).optional().default(''),
  materialUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || v.startsWith('https://') || v.startsWith('http://') || v.startsWith('/'), {
      message: 'Material URL must start with https://, http://, or /.',
    })
    .optional()
    .default(''),
  materialDocumentId: z.string().trim().max(80).nullable().optional(),
  estimatedMinutes: z.coerce.number().int().min(5).max(2400).default(30),
  isMandatory: z.boolean().default(false),
  hasAssessment: z.boolean().default(false),
  passingScore: z.coerce.number().int().min(1).max(100).nullable().optional(),
  renewalDays: z.coerce.number().int().min(30).max(3650).nullable().optional(),
});

export const updateTrainingCourseSchema = createTrainingCourseSchema.extend({
  courseId: hrEntityIdSchema,
  isActive: z.boolean().optional(),
});

export const trainingAssignmentsQuerySchema = paginationQuerySchema.extend({
  status: z.union([z.literal('ALL'), trainingAssignmentStatusSchema]).optional().default('ALL'),
  courseId: z.string().trim().max(80).optional().default('ALL'),
  overdueOnly: z.boolean().optional().default(false),
});

export const assignTrainingSchema = z.object({
  courseId: hrEntityIdSchema,
  targetScope: z.enum(['EMPLOYEES', 'DEPARTMENT', 'TEAM']).default('EMPLOYEES'),
  employeeIds: z.array(hrEntityIdSchema).optional().default([]),
  departmentId: z.string().trim().max(80).nullable().optional(),
  teamId: z.string().trim().max(80).nullable().optional(),
  trainerId: z.string().trim().max(80).nullable().optional(),
  dueDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must use YYYY-MM-DD format.')
    .nullable()
    .optional(),
  notes: z.string().trim().max(600).optional().default(''),
});

export const updateTrainingProgressSchema = z.object({
  assignmentId: hrEntityIdSchema,
  progressPct: z.coerce.number().int().min(0).max(100),
  activityNote: z.string().trim().max(500).optional().default(''),
});

export const submitTrainingAssessmentSchema = z.object({
  assignmentId: hrEntityIdSchema,
  score: z.coerce.number().int().min(0).max(100),
  submissionNotes: z.string().trim().max(800).optional().default(''),
});

export const reviewTrainingCompletionSchema = z.object({
  assignmentId: hrEntityIdSchema,
  status: z.enum(['COMPLETED', 'FAILED', 'IN_PROGRESS']),
  score: z.coerce.number().int().min(0).max(100).nullable().optional(),
  reviewerFeedback: z.string().trim().max(800).optional().default(''),
  certificateDocumentId: z.string().trim().max(80).nullable().optional(),
  certificateNotes: z.string().trim().max(500).optional().default(''),
});

export const replaceDocumentVersionMetaSchema = z.object({
  changeNote: z.string().trim().max(400).optional().default(''),
  expiryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry date must use YYYY-MM-DD format.')
    .nullable()
    .optional(),
});

export const listOnboardingTemplatesOptionsSchema = z
  .object({
    includeArchived: z.boolean().optional(),
    activeOnly: z.boolean().optional(),
  })
  .optional();

export const toggleOnboardingTemplateStateSchema = z.object({
  templateId: hrEntityIdSchema,
  isActive: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const toggleTrainingCourseArchiveSchema = z.object({
  courseId: hrEntityIdSchema,
  isArchived: z.boolean(),
});
