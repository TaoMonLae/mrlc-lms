import { moneyMinor } from './financeControls';

type Fee = {
  amount: number;
  paidAmount?: number | null;
  balance?: number | null;
  currency?: string | null;
  status: string;
};

export function feeAmounts(fee: Fee) {
  if (fee.status === 'WAIVED') return { paidAmount: 0, balance: 0 };
  const paidAmount = fee.paidAmount ?? (fee.status === 'PAID' ? fee.amount : 0);
  const balance = fee.balance == null ? moneyMinor(fee.amount) - moneyMinor(paidAmount) : moneyMinor(fee.balance);
  return { paidAmount, balance: Math.max(0, balance) / 100 };
}

export function feeTotals(rows: Fee[], fallbackCurrency = 'MYR') {
  const totals = new Map<string, { billed: number; paid: number; balance: number }>();
  for (const row of rows) {
    const code = row.currency || fallbackCurrency;
    const total = totals.get(code) ?? { billed: 0, paid: 0, balance: 0 };
    totals.set(code, total);
    if (row.status === 'WAIVED') continue;
    const { paidAmount, balance } = feeAmounts(row);
    total.billed += moneyMinor(row.amount);
    total.paid += moneyMinor(paidAmount);
    total.balance += moneyMinor(balance);
  }
  return Array.from(totals, ([currency, total]) => ({
    currency, billed: total.billed / 100, paid: total.paid / 100, balance: total.balance / 100,
  }));
}
