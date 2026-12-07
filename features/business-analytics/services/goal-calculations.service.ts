import type {
  AnalyticsGoalDTO,
  GoalComputedProgressDTO,
  GoalDirectionType,
  GoalProgressStatus,
  GoalUnitType,
  GoalVisibilityType,
  GoalsDashboardSummaryDTO,
} from '../types';
import {
  formatIntegerCount,
  formatInrCurrencyPaise,
  formatPercentValue,
} from '../utils';
import { diffCalendarDays } from './revenue-collections-calculations.service';

export function formatGoalMetricValue(
  value: number | null,
  unit: GoalUnitType,
  currency: string
): string {
  if (value === null) return 'Unavailable';
  if (unit === 'CURRENCY_INR') {
    return formatInrCurrencyPaise(Math.round(value * 100), currency);
  }
  if (unit === 'PERCENT') {
    return formatPercentValue(value);
  }
  return Number.isInteger(value)
    ? formatIntegerCount(value)
    : value.toFixed(1);
}

/**
 * Pure deterministic goal progress & explainable status calculator.
 * - `HIGHER_IS_BETTER`: Achievement % = Actual / Target * 100 (`null` if target <= 0)
 * - `LOWER_IS_BETTER`: Achieved if Actual <= Target (100%); if Actual > Target: Target / Actual * 100 (or 0% when target = 0)
 * - `EXACT_TARGET`: Achieved if within +/-10% band of Target (`target > 0`)
 */
export function computeGoalProgress(params: {
  actualValue: number | null;
  targetValue: number;
  unit: GoalUnitType;
  direction: GoalDirectionType;
  dbStatus: 'ACTIVE' | 'CANCELLED';
  startDate: string;
  endDate: string;
  todayIso: string;
  currency: string;
  restricted?: boolean;
}): GoalComputedProgressDTO {
  const {
    actualValue,
    targetValue,
    unit,
    direction,
    dbStatus,
    startDate,
    endDate,
    todayIso,
    currency,
    restricted = false,
  } = params;

  const targetFormatted = formatGoalMetricValue(targetValue, unit, currency);
  const lastCalculatedAt = new Date().toISOString();

  if (dbStatus === 'CANCELLED') {
    return {
      actualValue,
      actualFormatted: restricted
        ? 'Restricted'
        : formatGoalMetricValue(actualValue, unit, currency),
      targetValue,
      targetFormatted,
      remainingValue: null,
      remainingFormatted: 'N/A',
      achievementPercent: null,
      computedStatus: 'CANCELLED',
      statusNote: 'Goal manually cancelled by authorized manager.',
      lastCalculatedAt,
    };
  }

  if (restricted) {
    return {
      actualValue: null,
      actualFormatted: 'Restricted',
      targetValue,
      targetFormatted,
      remainingValue: null,
      remainingFormatted: 'Restricted',
      achievementPercent: null,
      computedStatus: todayIso < startDate ? 'NOT_STARTED' : todayIso > endDate ? 'OVERDUE' : 'AT_RISK',
      statusNote: 'Requires Finance authorization to read actual monetary metric.',
      lastCalculatedAt,
    };
  }

  if (actualValue === null) {
    return {
      actualValue: null,
      actualFormatted: 'Unavailable',
      targetValue,
      targetFormatted,
      remainingValue: null,
      remainingFormatted: 'Unavailable',
      achievementPercent: null,
      computedStatus:
        todayIso < startDate
          ? 'NOT_STARTED'
          : todayIso > endDate
            ? 'OVERDUE'
            : 'BEHIND',
      statusNote: 'Source KPI denominator is currently zero or unavailable.',
      lastCalculatedAt,
    };
  }

  let achievementPercent: number | null = null;
  let remainingValue = 0;
  let achieved = false;

  if (direction === 'HIGHER_IS_BETTER') {
    if (targetValue > 0) {
      achievementPercent =
        Math.round((actualValue / targetValue) * 1000) / 10;
      remainingValue = Math.max(0, targetValue - actualValue);
      achieved = actualValue >= targetValue;
    }
  } else if (direction === 'LOWER_IS_BETTER') {
    if (actualValue <= targetValue) {
      achieved = true;
      achievementPercent = 100;
      remainingValue = 0;
    } else {
      achieved = false;
      remainingValue = actualValue - targetValue;
      achievementPercent =
        targetValue > 0
          ? Math.max(0, Math.round((targetValue / actualValue) * 1000) / 10)
          : 0;
    }
  } else {
    // EXACT_TARGET (+/-10% band)
    const diff = Math.abs(actualValue - targetValue);
    remainingValue = diff;
    if (targetValue > 0) {
      achieved = diff <= targetValue * 0.1;
      achievementPercent = Math.max(
        0,
        Math.round((1 - diff / targetValue) * 1000) / 10
      );
    } else {
      achieved = actualValue === 0;
      achievementPercent = actualValue === 0 ? 100 : 0;
    }
  }

  let computedStatus: GoalProgressStatus;
  let statusNote: string;

  if (achieved) {
    computedStatus = 'ACHIEVED';
    statusNote =
      direction === 'LOWER_IS_BETTER'
        ? 'Actual metric is at or below ceiling target.'
        : direction === 'EXACT_TARGET'
          ? 'Actual metric is within +/-10% of exact target.'
          : 'Actual KPI reached or exceeded target.';
  } else if (todayIso < startDate) {
    computedStatus = 'NOT_STARTED';
    statusNote = `Scheduled to start on ${startDate}.`;
  } else if (todayIso > endDate) {
    computedStatus = 'OVERDUE';
    statusNote = `Target end date (${endDate}) passed without reaching goal.`;
  } else {
    const totalDays = Math.max(1, diffCalendarDays(endDate, startDate) + 1);
    const elapsedDays = Math.max(
      0,
      Math.min(totalDays, diffCalendarDays(todayIso, startDate) + 1)
    );
    const expectedPct = (elapsedDays / totalDays) * 100;
    const pct = achievementPercent ?? 0;

    if (pct >= expectedPct - 10 || pct >= 75) {
      computedStatus = 'ON_TRACK';
      statusNote = `Tracking ahead of ${expectedPct.toFixed(0)}% time-elapsed pace.`;
    } else if (pct >= expectedPct - 25 || pct >= 50) {
      computedStatus = 'AT_RISK';
      statusNote = `Slightly behind ${expectedPct.toFixed(0)}% elapsed pace; monitor execution.`;
    } else {
      computedStatus = 'BEHIND';
      statusNote = `Significantly behind ${expectedPct.toFixed(0)}% elapsed pace.`;
    }
  }

  return {
    actualValue,
    actualFormatted: formatGoalMetricValue(actualValue, unit, currency),
    targetValue,
    targetFormatted,
    remainingValue,
    remainingFormatted:
      direction === 'LOWER_IS_BETTER' && remainingValue > 0
        ? `${formatGoalMetricValue(remainingValue, unit, currency)} over ceiling`
        : formatGoalMetricValue(remainingValue, unit, currency),
    achievementPercent,
    computedStatus,
    statusNote,
    lastCalculatedAt,
  };
}

/**
 * Pure visibility & workspace check enforcing department & owner boundaries.
 */
export function canUserViewGoal(params: {
  goal: {
    workspaceId: string;
    visibility: GoalVisibilityType;
    departmentId: string | null;
    ownerId: string | null;
    createdById: string;
  };
  viewer: {
    id: string;
    workspaceId: string;
    departmentId: string | null;
    isAdmin: boolean;
    roleName: string;
  };
}): boolean {
  const { goal, viewer } = params;
  if (goal.workspaceId !== viewer.workspaceId) return false;
  if (viewer.isAdmin || viewer.roleName === 'ADMIN') return true;
  if (goal.ownerId === viewer.id || goal.createdById === viewer.id) {
    return true;
  }
  if (goal.visibility === 'OWNER_ONLY') return false;
  if (goal.visibility === 'DEPARTMENT') {
    return Boolean(goal.departmentId && goal.departmentId === viewer.departmentId);
  }
  return true; // WORKSPACE
}

export function computeGoalDashboardSummary(
  goals: AnalyticsGoalDTO[],
  todayIso: string
): GoalsDashboardSummaryDTO {
  const currentMonth = todayIso.slice(0, 7);
  const nonCancelled = goals.filter((g) => g.progress.computedStatus !== 'CANCELLED');

  const achievedGoals = nonCancelled.filter(
    (g) => g.progress.computedStatus === 'ACHIEVED'
  ).length;
  const onTrackGoals = nonCancelled.filter(
    (g) => g.progress.computedStatus === 'ON_TRACK'
  ).length;
  const atRiskGoals = nonCancelled.filter(
    (g) => g.progress.computedStatus === 'AT_RISK'
  ).length;
  const behindGoals = nonCancelled.filter(
    (g) => g.progress.computedStatus === 'BEHIND'
  ).length;
  const overdueGoals = nonCancelled.filter(
    (g) => g.progress.computedStatus === 'OVERDUE'
  ).length;
  const dueThisMonthGoals = nonCancelled.filter(
    (g) =>
      g.progress.computedStatus !== 'ACHIEVED' &&
      g.endDate.slice(0, 7) === currentMonth
  ).length;

  const pcts = nonCancelled
    .map((g) => g.progress.achievementPercent)
    .filter((p): p is number => p !== null);
  const overallAchievementPercent =
    pcts.length > 0
      ? Math.round(
          (pcts.reduce((sum, p) => sum + Math.min(100, p), 0) / pcts.length) * 10
        ) / 10
      : null;

  return {
    totalActiveGoals: nonCancelled.length,
    achievedGoals,
    onTrackGoals,
    atRiskGoals,
    behindGoals,
    overdueGoals,
    dueThisMonthGoals,
    overallAchievementPercent,
  };
}
