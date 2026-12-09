import { prisma } from '@/lib/prisma';
import { AuthError } from '@/lib/rbac';
import type { FinanceReportsQueryInput } from '../schemas/finance-report.schema';
import type {
  ClientReportRowDTO,
  FinanceAccessContextDTO,
  FinanceCurrencyFormat,
  FinanceProfileDTO,
  FinanceReportsResponseDTO,
  PaymentScheduleStatus,
  PeriodicReportRowDTO,
  ProjectReportRowDTO,
  ReportDatePreset,
  ReportLedgerRowDTO,
  ReportPeriodGranularity,
} from '../types';
import {
  deriveInstallmentCalculation,
  formatCurrencyPaise,
  getTodayIsoDateInTimezone,
  parseDecimalToPaise,
} from './payment-calculation.service';

export function resolveReportDateRange(
  preset: ReportDatePreset,
  todayIso: string,
  customFrom?: string,
  customTo?: string
): { fromDate: string; toDate: string } {
  const [y, m, d] = todayIso.split('-').map((n) => Number.parseInt(n, 10));
  const todayUtc = new Date(Date.UTC(y, m - 1, d));

  const formatIso = (dt: Date) => dt.toISOString().slice(0, 10);
  const addDays = (dt: Date, days: number) =>
    new Date(dt.getTime() + days * 24 * 60 * 60 * 1000);

  switch (preset) {
    case 'TODAY':
      return { fromDate: todayIso, toDate: todayIso };
    case 'LAST_7_DAYS':
      return { fromDate: formatIso(addDays(todayUtc, -6)), toDate: todayIso };
    case 'LAST_30_DAYS':
      return { fromDate: formatIso(addDays(todayUtc, -29)), toDate: todayIso };
    case 'THIS_MONTH':
      return {
        fromDate: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`,
        toDate: todayIso,
      };
    case 'PREVIOUS_MONTH': {
      const prevStart = new Date(Date.UTC(y, m - 2, 1));
      const prevEnd = new Date(Date.UTC(y, m - 1, 0));
      return { fromDate: formatIso(prevStart), toDate: formatIso(prevEnd) };
    }
    case 'THIS_QUARTER': {
      const qStartMonth = Math.floor((m - 1) / 3) * 3;
      const qStart = new Date(Date.UTC(y, qStartMonth, 1));
      return { fromDate: formatIso(qStart), toDate: todayIso };
    }
    case 'THIS_YEAR':
      return {
        fromDate: `${String(y).padStart(4, '0')}-01-01`,
        toDate: todayIso,
      };
    case 'CUSTOM':
      return {
        fromDate: customFrom || todayIso,
        toDate: customTo || todayIso,
      };
  }
}

export function getPeriodBucket(
  isoDate: string,
  granularity: ReportPeriodGranularity
): { bucketKey: string; label: string } {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  switch (granularity) {
    case 'DAILY':
      return { bucketKey: isoDate, label: isoDate };
    case 'WEEKLY': {
      const dt = new Date(Date.UTC(y, m - 1, d));
      const day = dt.getUTCDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(dt.getTime() + diffToMonday * 24 * 60 * 60 * 1000);
      const key = monday.toISOString().slice(0, 10);
      return { bucketKey: key, label: `Week of ${key}` };
    }
    case 'MONTHLY': {
      const key = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
      return { bucketKey: key, label: key };
    }
    case 'QUARTERLY': {
      const q = Math.floor((m - 1) / 3) + 1;
      const key = `${y}-Q${q}`;
      return { bucketKey: key, label: key };
    }
    case 'YEARLY': {
      const key = `${y}`;
      return { bucketKey: key, label: key };
    }
  }
}

export function dateToIsoInTimezone(dt: Date, timezone: string): string {
  const iana = timezone.includes('Asia/Kolkata')
    ? 'Asia/Kolkata'
    : timezone.includes('UTC')
      ? 'UTC'
      : timezone.trim() || 'Asia/Kolkata';

  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: iana,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

export interface ReportAggregateInput {
  currency: string;
  locale: FinanceCurrencyFormat;
  timezone: string;
  todayIso: string;
  fromDate: string;
  toDate: string;
  granularity: ReportPeriodGranularity;
  contracts: Array<{
    id: string;
    clientId: string;
    projectId: string | null;
    contractValuePaise: number;
    status: string;
  }>;
  schedules: Array<{
    id: string;
    scheduleReference: string;
    clientId: string;
    clientName: string;
    clientCode: string;
    projectId: string | null;
    projectCode: string | null;
    projectName: string | null;
    projectStatus: string | null;
    status: PaymentScheduleStatus;
    totalAmountPaise: number;
    installments: Array<{
      id: string;
      installmentReference: string;
      dueDate: string;
      scheduledPaise: number;
      manualPayments: Array<{
        id: string;
        reference: string;
        method: string;
        paymentDate: string;
        amountPaise: number;
        verificationStatus: string;
      }>;
      gatewayTransactions: Array<{
        id: string;
        reference: string;
        method: string;
        occurredIsoDate: string;
        amountPaise: number;
        gatewayStatus: string;
      }>;
      refunds: Array<{
        id: string;
        reference: string;
        processedIsoDate: string;
        amountPaise: number;
        status: string;
      }>;
    }>;
  }>;
  milestones: Array<{
    id: string;
    projectId: string;
    projectCode: string;
    projectName: string;
    projectStatus: string;
    status: string;
    releaseState: string;
  }>;
  reconciliationOpenCount: number;
  reconciliationResolvedCount: number;
  remindersSentCount: number;
  remindersDeliveredCount: number;
  remindersFailedCount: number;
}

export function aggregateFinancialReportData(input: ReportAggregateInput) {
  const { currency, locale, fromDate, toDate, granularity, todayIso } = input;

  let totalContractValuePaise = 0;
  let totalScheduledValuePaise = 0;
  let manualVerifiedPaise = 0;
  let gatewayCapturedPaise = 0;
  let refundsProcessedPaise = 0;
  let outstandingPaise = 0;
  let overduePaise = 0;
  let partiallyPaidPaise = 0;
  let partiallyPaidCount = 0;
  let pendingVerificationPaise = 0;
  let pendingVerificationCount = 0;

  const clientMap = new Map<
    string,
    {
      clientId: string;
      clientName: string;
      clientCode: string;
      contractValuePaise: number;
      scheduledValuePaise: number;
      grossCollectedPaise: number;
      refundsProcessedPaise: number;
      outstandingPaise: number;
      overduePaise: number;
      overdueInstallmentsCount: number;
    }
  >();

  const projectMap = new Map<
    string,
    {
      projectId: string;
      projectCode: string;
      projectName: string;
      projectStatus: string;
      contractValuePaise: number;
      scheduledValuePaise: number;
      grossCollectedPaise: number;
      refundsProcessedPaise: number;
      outstandingPaise: number;
      milestonesTotal: number;
      milestonesReleased: number;
      milestonesOnHold: number;
    }
  >();

  const periodMap = new Map<
    string,
    {
      bucketKey: string;
      label: string;
      manualVerifiedPaise: number;
      gatewayCapturedPaise: number;
      refundsProcessedPaise: number;
      receiptCount: number;
    }
  >();

  const methodMap = new Map<string, { count: number; amountPaise: number }>();
  const ledgerRows: ReportLedgerRowDTO[] = [];

  for (const con of input.contracts) {
    if (con.status === 'TERMINATED' || con.status === 'ARCHIVED') continue;
    totalContractValuePaise += con.contractValuePaise;

    const clientEntry = clientMap.get(con.clientId);
    if (clientEntry) {
      clientEntry.contractValuePaise += con.contractValuePaise;
    }
    if (con.projectId) {
      const projEntry = projectMap.get(con.projectId);
      if (projEntry) {
        projEntry.contractValuePaise += con.contractValuePaise;
      }
    }
  }

  const ensurePeriodBucket = (isoDate: string) => {
    const b = getPeriodBucket(isoDate, granularity);
    const existing = periodMap.get(b.bucketKey) ?? {
      bucketKey: b.bucketKey,
      label: b.label,
      manualVerifiedPaise: 0,
      gatewayCapturedPaise: 0,
      refundsProcessedPaise: 0,
      receiptCount: 0,
    };
    periodMap.set(b.bucketKey, existing);
    return existing;
  };

  for (const sch of input.schedules) {
    const clientEntry = clientMap.get(sch.clientId) ?? {
      clientId: sch.clientId,
      clientName: sch.clientName,
      clientCode: sch.clientCode,
      contractValuePaise: 0,
      scheduledValuePaise: 0,
      grossCollectedPaise: 0,
      refundsProcessedPaise: 0,
      outstandingPaise: 0,
      overduePaise: 0,
      overdueInstallmentsCount: 0,
    };

    const projectEntry = sch.projectId
      ? projectMap.get(sch.projectId) ?? {
          projectId: sch.projectId,
          projectCode: sch.projectCode || '',
          projectName: sch.projectName || 'Unnamed Project',
          projectStatus: sch.projectStatus || 'Active',
          contractValuePaise: 0,
          scheduledValuePaise: 0,
          grossCollectedPaise: 0,
          refundsProcessedPaise: 0,
          outstandingPaise: 0,
          milestonesTotal: 0,
          milestonesReleased: 0,
          milestonesOnHold: 0,
        }
      : null;

    if (sch.status !== 'CANCELLED' && sch.status !== 'DRAFT') {
      totalScheduledValuePaise += sch.totalAmountPaise;
      clientEntry.scheduledValuePaise += sch.totalAmountPaise;
      if (projectEntry) {
        projectEntry.scheduledValuePaise += sch.totalAmountPaise;
      }
    }

    for (const inst of sch.installments) {
      let lifetimeVerifiedManual = 0;
      let instPendingManual = 0;

      for (const mp of inst.manualPayments) {
        if (mp.verificationStatus === 'VERIFIED') {
          lifetimeVerifiedManual += mp.amountPaise;

          if (mp.paymentDate >= fromDate && mp.paymentDate <= toDate) {
            manualVerifiedPaise += mp.amountPaise;
            clientEntry.grossCollectedPaise += mp.amountPaise;
            if (projectEntry) projectEntry.grossCollectedPaise += mp.amountPaise;

            const bucket = ensurePeriodBucket(mp.paymentDate);
            bucket.manualVerifiedPaise += mp.amountPaise;
            bucket.receiptCount += 1;

            const mStat = methodMap.get(`MANUAL:${mp.method}`) ?? {
              count: 0,
              amountPaise: 0,
            };
            mStat.count += 1;
            mStat.amountPaise += mp.amountPaise;
            methodMap.set(`MANUAL:${mp.method}`, mStat);

            ledgerRows.push({
              id: mp.id,
              reference: mp.reference,
              source: 'MANUAL',
              method: mp.method,
              clientName: sch.clientName,
              scheduleReference: sch.scheduleReference,
              installmentReference: inst.installmentReference,
              date: mp.paymentDate,
              amountPaise: mp.amountPaise,
              amountDisplay: formatCurrencyPaise(mp.amountPaise, currency, locale),
              status: mp.verificationStatus,
            });
          }
        } else if (mp.verificationStatus === 'PENDING_VERIFICATION') {
          instPendingManual += mp.amountPaise;
          pendingVerificationPaise += mp.amountPaise;
          pendingVerificationCount += 1;
        }
      }

      let lifetimeCapturedGateway = 0;
      for (const tx of inst.gatewayTransactions) {
        if (tx.gatewayStatus !== 'CAPTURED') continue;
        lifetimeCapturedGateway += tx.amountPaise;

        if (tx.occurredIsoDate >= fromDate && tx.occurredIsoDate <= toDate) {
          gatewayCapturedPaise += tx.amountPaise;
          clientEntry.grossCollectedPaise += tx.amountPaise;
          if (projectEntry) projectEntry.grossCollectedPaise += tx.amountPaise;

          const bucket = ensurePeriodBucket(tx.occurredIsoDate);
          bucket.gatewayCapturedPaise += tx.amountPaise;
          bucket.receiptCount += 1;

          const mStat = methodMap.get(`RAZORPAY:${tx.method}`) ?? {
            count: 0,
            amountPaise: 0,
          };
          mStat.count += 1;
          mStat.amountPaise += tx.amountPaise;
          methodMap.set(`RAZORPAY:${tx.method}`, mStat);

          ledgerRows.push({
            id: tx.id,
            reference: tx.reference,
            source: 'RAZORPAY',
            method: tx.method,
            clientName: sch.clientName,
            scheduleReference: sch.scheduleReference,
            installmentReference: inst.installmentReference,
            date: tx.occurredIsoDate,
            amountPaise: tx.amountPaise,
            amountDisplay: formatCurrencyPaise(tx.amountPaise, currency, locale),
            status: tx.gatewayStatus,
          });
        }
      }

      let lifetimeProcessedRefunds = 0;
      for (const ref of inst.refunds) {
        if (ref.status !== 'PROCESSED') continue;
        lifetimeProcessedRefunds += ref.amountPaise;

        if (ref.processedIsoDate >= fromDate && ref.processedIsoDate <= toDate) {
          refundsProcessedPaise += ref.amountPaise;
          clientEntry.refundsProcessedPaise += ref.amountPaise;
          if (projectEntry) projectEntry.refundsProcessedPaise += ref.amountPaise;

          const bucket = ensurePeriodBucket(ref.processedIsoDate);
          bucket.refundsProcessedPaise += ref.amountPaise;

          ledgerRows.push({
            id: ref.id,
            reference: ref.reference,
            source: 'REFUND',
            method: 'RAZORPAY_REFUND',
            clientName: sch.clientName,
            scheduleReference: sch.scheduleReference,
            installmentReference: inst.installmentReference,
            date: ref.processedIsoDate,
            amountPaise: ref.amountPaise,
            amountDisplay: formatCurrencyPaise(ref.amountPaise, currency, locale),
            status: ref.status,
          });
        }
      }

      if (sch.status !== 'CANCELLED' && sch.status !== 'DRAFT') {
        const lifetimeNetPaid = Math.max(
          0,
          lifetimeVerifiedManual + lifetimeCapturedGateway - lifetimeProcessedRefunds
        );
        const calc = deriveInstallmentCalculation({
          scheduledPaise: inst.scheduledPaise,
          verifiedPaidPaise: lifetimeNetPaid,
          pendingPaise: instPendingManual,
          scheduleStatus: sch.status,
          dueDate: inst.dueDate,
          todayDate: todayIso,
        });

        outstandingPaise += calc.remainingPaise;
        clientEntry.outstandingPaise += calc.remainingPaise;
        if (projectEntry) projectEntry.outstandingPaise += calc.remainingPaise;

        if (calc.overduePaise > 0) {
          overduePaise += calc.overduePaise;
          clientEntry.overduePaise += calc.overduePaise;
          clientEntry.overdueInstallmentsCount += 1;
        }
        if (calc.effectiveStatus === 'PARTIALLY_PAID') {
          partiallyPaidCount += 1;
          partiallyPaidPaise += calc.remainingPaise;
        }
      }
    }

    clientMap.set(sch.clientId, clientEntry);
    if (projectEntry && sch.projectId) {
      projectMap.set(sch.projectId, projectEntry);
    }
  }

  // Merge contracts tied to clients/projects even before schedules exist
  for (const con of input.contracts) {
    if (con.status === 'TERMINATED' || con.status === 'ARCHIVED') continue;
    const c = clientMap.get(con.clientId);
    if (c && c.contractValuePaise === 0) {
      // Ensure contract values on clients without schedules are still tracked if client wasn't in schedule list
    }
  }

  for (const ms of input.milestones) {
    const p = projectMap.get(ms.projectId) ?? {
      projectId: ms.projectId,
      projectCode: ms.projectCode,
      projectName: ms.projectName,
      projectStatus: ms.projectStatus,
      contractValuePaise: 0,
      scheduledValuePaise: 0,
      grossCollectedPaise: 0,
      refundsProcessedPaise: 0,
      outstandingPaise: 0,
      milestonesTotal: 0,
      milestonesReleased: 0,
      milestonesOnHold: 0,
    };
    p.milestonesTotal += 1;
    if (ms.releaseState === 'RELEASED' || ms.releaseState === 'OVERRIDDEN') {
      p.milestonesReleased += 1;
    }
    if (ms.status === 'ON_HOLD') {
      p.milestonesOnHold += 1;
    }
    projectMap.set(ms.projectId, p);
  }

  // Reconcile contract totals cleanly onto clientMap / projectMap entries
  for (const c of clientMap.values()) {
    c.contractValuePaise = input.contracts
      .filter(
        (con) =>
          con.clientId === c.clientId &&
          con.status !== 'TERMINATED' &&
          con.status !== 'ARCHIVED'
      )
      .reduce((s, con) => s + con.contractValuePaise, 0);
  }
  for (const p of projectMap.values()) {
    p.contractValuePaise = input.contracts
      .filter(
        (con) =>
          con.projectId === p.projectId &&
          con.status !== 'TERMINATED' &&
          con.status !== 'ARCHIVED'
      )
      .reduce((s, con) => s + con.contractValuePaise, 0);
  }

  const grossCollectedPaise = manualVerifiedPaise + gatewayCapturedPaise;
  const netReceivedPaise = Math.max(0, grossCollectedPaise - refundsProcessedPaise);

  const periodicSeries: PeriodicReportRowDTO[] = Array.from(periodMap.values())
    .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey))
    .map((b) => {
      const gross = b.manualVerifiedPaise + b.gatewayCapturedPaise;
      const net = Math.max(0, gross - b.refundsProcessedPaise);
      return {
        bucketKey: b.bucketKey,
        label: b.label,
        manualVerifiedPaise: b.manualVerifiedPaise,
        manualVerifiedDisplay: formatCurrencyPaise(b.manualVerifiedPaise, currency, locale),
        gatewayCapturedPaise: b.gatewayCapturedPaise,
        gatewayCapturedDisplay: formatCurrencyPaise(b.gatewayCapturedPaise, currency, locale),
        grossCollectedPaise: gross,
        grossCollectedDisplay: formatCurrencyPaise(gross, currency, locale),
        refundsProcessedPaise: b.refundsProcessedPaise,
        refundsProcessedDisplay: formatCurrencyPaise(b.refundsProcessedPaise, currency, locale),
        netCollectedPaise: net,
        netCollectedDisplay: formatCurrencyPaise(net, currency, locale),
        receiptCount: b.receiptCount,
      };
    });

  const clientReports: ClientReportRowDTO[] = Array.from(clientMap.values())
    .map((c) => {
      const net = Math.max(0, c.grossCollectedPaise - c.refundsProcessedPaise);
      return {
        clientId: c.clientId,
        clientName: c.clientName,
        clientCode: c.clientCode,
        contractValuePaise: c.contractValuePaise,
        contractValueDisplay: formatCurrencyPaise(c.contractValuePaise, currency, locale),
        scheduledValuePaise: c.scheduledValuePaise,
        scheduledValueDisplay: formatCurrencyPaise(c.scheduledValuePaise, currency, locale),
        grossCollectedPaise: c.grossCollectedPaise,
        grossCollectedDisplay: formatCurrencyPaise(c.grossCollectedPaise, currency, locale),
        refundsProcessedPaise: c.refundsProcessedPaise,
        refundsProcessedDisplay: formatCurrencyPaise(c.refundsProcessedPaise, currency, locale),
        netReceivedPaise: net,
        netReceivedDisplay: formatCurrencyPaise(net, currency, locale),
        outstandingPaise: c.outstandingPaise,
        outstandingDisplay: formatCurrencyPaise(c.outstandingPaise, currency, locale),
        overduePaise: c.overduePaise,
        overdueDisplay: formatCurrencyPaise(c.overduePaise, currency, locale),
        overdueInstallmentsCount: c.overdueInstallmentsCount,
      };
    })
    .sort((a, b) => b.netReceivedPaise - a.netReceivedPaise || b.outstandingPaise - a.outstandingPaise);

  const projectReports: ProjectReportRowDTO[] = Array.from(projectMap.values())
    .map((p) => {
      const net = Math.max(0, p.grossCollectedPaise - p.refundsProcessedPaise);
      return {
        projectId: p.projectId,
        projectCode: p.projectCode,
        projectName: p.projectName,
        projectStatus: p.projectStatus,
        contractValuePaise: p.contractValuePaise,
        contractValueDisplay: formatCurrencyPaise(p.contractValuePaise, currency, locale),
        scheduledValuePaise: p.scheduledValuePaise,
        scheduledValueDisplay: formatCurrencyPaise(p.scheduledValuePaise, currency, locale),
        netReceivedPaise: net,
        netReceivedDisplay: formatCurrencyPaise(net, currency, locale),
        outstandingPaise: p.outstandingPaise,
        outstandingDisplay: formatCurrencyPaise(p.outstandingPaise, currency, locale),
        milestonesTotal: p.milestonesTotal,
        milestonesReleased: p.milestonesReleased,
        milestonesOnHold: p.milestonesOnHold,
      };
    })
    .sort((a, b) => b.netReceivedPaise - a.netReceivedPaise || b.scheduledValuePaise - a.scheduledValuePaise);

  const methodBreakdown = Array.from(methodMap.entries())
    .map(([method, stat]) => ({
      method,
      count: stat.count,
      amountPaise: stat.amountPaise,
      amountDisplay: formatCurrencyPaise(stat.amountPaise, currency, locale),
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  ledgerRows.sort((a, b) => b.date.localeCompare(a.date));

  return {
    kpis: {
      totalContractValueDisplay: formatCurrencyPaise(totalContractValuePaise, currency, locale),
      totalContractValuePaise,
      totalScheduledValueDisplay: formatCurrencyPaise(totalScheduledValuePaise, currency, locale),
      totalScheduledValuePaise,
      manualVerifiedDisplay: formatCurrencyPaise(manualVerifiedPaise, currency, locale),
      manualVerifiedPaise,
      gatewayCapturedDisplay: formatCurrencyPaise(gatewayCapturedPaise, currency, locale),
      gatewayCapturedPaise,
      grossCollectedDisplay: formatCurrencyPaise(grossCollectedPaise, currency, locale),
      grossCollectedPaise,
      refundsProcessedDisplay: formatCurrencyPaise(refundsProcessedPaise, currency, locale),
      refundsProcessedPaise,
      netReceivedDisplay: formatCurrencyPaise(netReceivedPaise, currency, locale),
      netReceivedPaise,
      outstandingDisplay: formatCurrencyPaise(outstandingPaise, currency, locale),
      outstandingPaise,
      overdueDisplay: formatCurrencyPaise(overduePaise, currency, locale),
      overduePaise,
      partiallyPaidDisplay: formatCurrencyPaise(partiallyPaidPaise, currency, locale),
      partiallyPaidCount,
      pendingVerificationDisplay: formatCurrencyPaise(pendingVerificationPaise, currency, locale),
      pendingVerificationPaise,
      pendingVerificationCount,
    },
    operations: {
      methodBreakdown,
      reconciliationOpenCount: input.reconciliationOpenCount,
      reconciliationResolvedCount: input.reconciliationResolvedCount,
      remindersSentCount: input.remindersSentCount,
      remindersDeliveredCount: input.remindersDeliveredCount,
      remindersFailedCount: input.remindersFailedCount,
    },
    periodicSeries,
    clientReports,
    projectReports,
    ledgerRows,
  };
}

export async function loadFinanceReportsData(
  context: FinanceAccessContextDTO,
  profile: FinanceProfileDTO,
  query: FinanceReportsQueryInput
): Promise<FinanceReportsResponseDTO> {
  if (!context.capabilities.includes('finance.reports.view')) {
    throw new AuthError(
      'Forbidden: You do not have permission to view Finance reports.',
      403
    );
  }

  const todayIso = getTodayIsoDateInTimezone(profile.timezone);
  const { fromDate, toDate } = resolveReportDateRange(
    query.preset,
    todayIso,
    query.fromDate,
    query.toDate
  );

  const clientFilter = query.clientId !== 'ALL' ? { clientId: query.clientId } : {};
  const projectFilter = query.projectId !== 'ALL' ? { projectId: query.projectId } : {};

  const [
    contractRows,
    scheduleRows,
    milestoneRows,
    reconRows,
    reminderRows,
    clientOptions,
    projectOptions,
  ] = await Promise.all([
    prisma.financeContract.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...clientFilter,
        ...projectFilter,
      },
      select: {
        id: true,
        clientId: true,
        projectId: true,
        contractValue: true,
        status: true,
      },
    }),
    prisma.paymentSchedule.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...clientFilter,
        ...projectFilter,
      },
      include: {
        client: { select: { id: true, name: true, code: true } },
        project: { select: { id: true, code: true, name: true, status: true } },
        installments: {
          include: {
            manualPayments: {
              select: {
                id: true,
                paymentReference: true,
                paymentMethod: true,
                paymentDate: true,
                amount: true,
                verificationStatus: true,
              },
            },
            transactions: {
              select: {
                id: true,
                internalReference: true,
                paymentMethod: true,
                capturedAt: true,
                createdAt: true,
                amount: true,
                gatewayStatus: true,
              },
            },
            refunds: {
              select: {
                id: true,
                refundReference: true,
                processedAt: true,
                updatedAt: true,
                amount: true,
                status: true,
              },
            },
          },
        },
      },
    }),
    prisma.projectMilestone.findMany({
      where: {
        workspaceId: context.workspaceId,
        ...clientFilter,
        ...projectFilter,
      },
      include: {
        project: { select: { code: true, name: true, status: true } },
      },
    }),
    prisma.paymentReconciliationIssue.groupBy({
      by: ['status'],
      where: { workspaceId: context.workspaceId },
      _count: { _all: true },
    }),
    prisma.financeReminderJob.groupBy({
      by: ['status'],
      where: { workspaceId: context.workspaceId },
      _count: { _all: true },
    }),
    prisma.driveClient.findMany({
      where: { workspaceId: context.workspaceId, status: 'ACTIVE' },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        code: true,
        contactPerson: true,
        industry: true,
        status: true,
      },
    }),
    prisma.project.findMany({
      where: { department: { workspaceId: context.workspaceId } },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true, status: true },
    }),
  ]);

  const currency = profile.defaultCurrency || 'INR';
  const aggregated = aggregateFinancialReportData({
    currency,
    locale: profile.currencyFormat,
    timezone: profile.timezone,
    todayIso,
    fromDate,
    toDate,
    granularity: query.granularity,
    contracts: contractRows.map((c) => ({
      id: c.id,
      clientId: c.clientId,
      projectId: c.projectId,
      contractValuePaise: parseDecimalToPaise(c.contractValue.toString()),
      status: c.status,
    })),
    schedules: scheduleRows.map((sch) => ({
      id: sch.id,
      scheduleReference: sch.scheduleReference,
      clientId: sch.clientId,
      clientName: sch.client.name,
      clientCode: sch.client.code,
      projectId: sch.projectId,
      projectCode: sch.project?.code ?? null,
      projectName: sch.project?.name ?? null,
      projectStatus: sch.project?.status ?? null,
      status: sch.status as PaymentScheduleStatus,
      totalAmountPaise: parseDecimalToPaise(sch.totalAmount.toString()),
      installments: sch.installments.map((inst) => ({
        id: inst.id,
        installmentReference: inst.installmentReference,
        dueDate: inst.dueDate,
        scheduledPaise: parseDecimalToPaise(inst.amount.toString()),
        manualPayments: inst.manualPayments.map((m) => ({
          id: m.id,
          reference: m.paymentReference,
          method: m.paymentMethod,
          paymentDate: m.paymentDate,
          amountPaise: parseDecimalToPaise(m.amount.toString()),
          verificationStatus: m.verificationStatus,
        })),
        gatewayTransactions: inst.transactions.map((t) => ({
          id: t.id,
          reference: t.internalReference,
          method: t.paymentMethod,
          occurredIsoDate: dateToIsoInTimezone(
            t.capturedAt ?? t.createdAt,
            profile.timezone
          ),
          amountPaise: parseDecimalToPaise(t.amount.toString()),
          gatewayStatus: t.gatewayStatus,
        })),
        refunds: inst.refunds.map((r) => ({
          id: r.id,
          reference: r.refundReference,
          processedIsoDate: dateToIsoInTimezone(
            r.processedAt ?? r.updatedAt,
            profile.timezone
          ),
          amountPaise: parseDecimalToPaise(r.amount.toString()),
          status: r.status,
        })),
      })),
    })),
    milestones: milestoneRows.map((m) => ({
      id: m.id,
      projectId: m.projectId,
      projectCode: m.project.code,
      projectName: m.project.name,
      projectStatus: m.project.status,
      status: m.status,
      releaseState: m.releaseState,
    })),
    reconciliationOpenCount: reconRows
      .filter((r) => r.status === 'OPEN' || r.status === 'INVESTIGATING')
      .reduce((sum, r) => sum + r._count._all, 0),
    reconciliationResolvedCount: reconRows
      .filter((r) => r.status === 'RESOLVED' || r.status === 'DISMISSED')
      .reduce((sum, r) => sum + r._count._all, 0),
    remindersSentCount: reminderRows
      .filter((j) =>
        ['SENT', 'ACCEPTED', 'DELIVERED', 'READ'].includes(j.status)
      )
      .reduce((sum, j) => sum + j._count._all, 0),
    remindersDeliveredCount: reminderRows
      .filter((j) => j.status === 'DELIVERED' || j.status === 'READ')
      .reduce((sum, j) => sum + j._count._all, 0),
    remindersFailedCount: reminderRows
      .filter((j) => j.status === 'FAILED')
      .reduce((sum, j) => sum + j._count._all, 0),
  });

  const totalLedgerCount = aggregated.ledgerRows.length;
  const start = (query.page - 1) * query.pageSize;

  return {
    context,
    profile,
    appliedFilter: {
      preset: query.preset,
      fromDate,
      toDate,
      granularity: query.granularity,
      category: query.category,
      clientId: query.clientId,
      projectId: query.projectId,
    },
    kpis: aggregated.kpis,
    operations: aggregated.operations,
    periodicSeries: aggregated.periodicSeries,
    clientReports: aggregated.clientReports,
    projectReports: aggregated.projectReports,
    ledgerRows: aggregated.ledgerRows.slice(start, start + query.pageSize),
    totalLedgerCount,
    page: query.page,
    pageSize: query.pageSize,
    clients: clientOptions,
    projects: projectOptions,
  };
}
