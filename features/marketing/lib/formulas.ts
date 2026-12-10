export function decimalToPaise(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const num = Number(typeof value === 'object' && value !== null && 'toString' in value ? String(value) : value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function paiseToDecimalString(paise: number): string {
  return (Math.round(paise) / 100).toFixed(2);
}

export function formatMarketingCurrency(paise: number, currency = 'INR'): string {
  const amount = paise / 100;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function computeCostPerLeadPaise(
  spendPaise: number,
  leadsCount: number
): number | null {
  if (leadsCount <= 0) return null;
  return Math.round(spendPaise / leadsCount);
}

export function computeCostPerAcquisitionPaise(
  spendPaise: number,
  conversionsCount: number
): number | null {
  if (conversionsCount <= 0) return null;
  return Math.round(spendPaise / conversionsCount);
}

export function computeConversionRatePct(
  numeratorCount: number,
  denominatorCount: number
): number | null {
  if (denominatorCount <= 0) return null;
  return Number(((numeratorCount / denominatorCount) * 100).toFixed(2));
}

/**
 * ROAS = Revenue Attributed / Ad Spend (ratio, e.g. 3.20 means 3.20x return on spend).
 */
export function computeRoasRatio(
  attributedRevenuePaise: number,
  spendPaise: number
): number | null {
  if (spendPaise <= 0) return null;
  return Number((attributedRevenuePaise / spendPaise).toFixed(2));
}

/**
 * ROI = ((Revenue Attributed - Spend) / Spend) * 100 (% net return).
 * Strictly distinct from ROAS.
 */
export function computeRoiPct(
  attributedRevenuePaise: number,
  spendPaise: number
): number | null {
  if (spendPaise <= 0) return null;
  return Number(
    (((attributedRevenuePaise - spendPaise) / spendPaise) * 100).toFixed(2)
  );
}

export function computeBudgetUtilizationPct(
  actualSpendPaise: number,
  plannedBudgetPaise: number
): number | null {
  if (plannedBudgetPaise <= 0) return null;
  return Number(((actualSpendPaise / plannedBudgetPaise) * 100).toFixed(1));
}

export function buildUtmTrackingUrl(params: {
  baseUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmTerm?: string;
  utmContent?: string;
}): { ok: true; url: string } | { ok: false; error: string } {
  const rawBase = params.baseUrl.trim();
  if (!rawBase) {
    return { ok: false, error: 'Landing page URL is required.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawBase);
  } catch {
    return { ok: false, error: 'Enter a valid URL starting with http:// or https://.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// URLs are allowed.' };
  }

  const assignParam = (key: string, val?: string) => {
    const clean = val?.trim();
    if (clean) {
      parsed.searchParams.set(key, clean);
    }
  };

  assignParam('utm_source', params.utmSource);
  assignParam('utm_medium', params.utmMedium);
  assignParam('utm_campaign', params.utmCampaign);
  assignParam('utm_term', params.utmTerm);
  assignParam('utm_content', params.utmContent);

  return { ok: true, url: parsed.toString() };
}

export function escapeMarketingCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildMarketingCsv(
  headers: string[],
  rows: Array<Array<unknown>>
): string {
  const lines = [headers.map(escapeMarketingCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeMarketingCsvCell).join(','));
  }
  return lines.join('\r\n');
}
