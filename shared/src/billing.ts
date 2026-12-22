export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface BillTotals {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
}

/**
 * Computes bill totals server/client-consistently from either a numeric subtotal
 * or an array of line totals. Clamps discount to [0, subtotal].
 */
export function calculateBillTotals(
  subtotalOrLineTotals: number | readonly number[],
  gstPercent: number,
  discountAmount = 0,
): BillTotals {
  const rawSubtotal = Array.isArray(subtotalOrLineTotals)
    ? subtotalOrLineTotals.reduce((acc, item) => acc + (Number.isFinite(item) ? item : 0), 0)
    : Number(subtotalOrLineTotals);

  const subtotal = round2(Math.max(0, Number.isFinite(rawSubtotal) ? rawSubtotal : 0));
  const safeGst = Math.max(0, Number.isFinite(gstPercent) ? gstPercent : 0);
  const safeDiscountInput = Number.isFinite(discountAmount) ? discountAmount : 0;
  const clampedDiscount = round2(Math.min(subtotal, Math.max(0, safeDiscountInput)));
  const taxableAmount = round2(Math.max(0, subtotal - clampedDiscount));
  const taxAmount = round2((taxableAmount * safeGst) / 100);
  const totalAmount = round2(taxableAmount + taxAmount);

  return {
    subtotal,
    discountAmount: clampedDiscount,
    taxableAmount,
    taxAmount,
    totalAmount,
  };
}

export interface BuildUpiUriParams {
  upiId: string;
  upiName: string;
  amount: number;
  orderRef: string;
  note?: string;
}

/**
 * Builds an RFC-compliant UPI deep link when a merchant UPI ID is configured.
 * Returns null if no UPI ID is configured.
 */
export function buildUpiUri(params: BuildUpiUriParams): string | null {
  const pa = params.upiId.trim();
  if (!pa) return null;

  const pn = (params.upiName || 'Hotel Savali Pure Veg').trim();
  const am = round2(Math.max(0, params.amount)).toFixed(2);
  const tr = params.orderRef.trim();
  const tn = (params.note || `Hotel Savali ${tr}`).trim();

  const query = new URLSearchParams({
    pa,
    pn,
    am,
    cu: 'INR',
    tn,
  });

  if (tr) {
    query.set('tr', tr);
  }

  return `upi://pay?${query.toString()}`;
}
