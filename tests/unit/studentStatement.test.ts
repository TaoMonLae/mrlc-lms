import assert from 'node:assert/strict';
import test from 'node:test';
import { feeAmounts, feeTotals } from '../../shared/feeStatement';
import { attendanceSummary } from '../../shared/schoolReports';
import { toFamilyFees } from '../../lib/familyPortal';

test('fee totals preserve partial payments, voids, legacy receipts and separate currencies', () => {
  const fees = [
    { status: 'PAID', amount: 0.1 },
    { status: 'PARTIAL', amount: 0.3, paidAmount: 0.2 },
    { status: 'WAIVED', amount: 100, paidAmount: 60, balance: 40 },
    { status: 'PENDING', amount: 25, balance: 25, currency: 'USD' },
  ];
  assert.deepEqual(feeAmounts(fees[1]), { balance: 0.1, paidAmount: 0.2 });
  assert.deepEqual(feeTotals(fees), [
    { currency: 'MYR', billed: 0.4, paid: 0.3, balance: 0.1 },
    { currency: 'USD', billed: 25, paid: 0, balance: 25 },
  ]);
});

test('family statements use the assigned currency and exclude closed assignments', () => {
  const row = { totalAmount: 90, outstandingAmount: 70, dueDate: new Date(), feeItem: { name: 'Books', currency: 'THB' } };
  const fees = toFamilyFees([], ['WAIVED', 'PARTIAL', 'PAID'].map(status => ({ ...row, id: status, status })));
  assert.deepEqual(feeTotals(fees), [{ currency: 'THB', billed: 90, paid: 20, balance: 70 }]);
});

test('student attendance uses the report definition of attended days', () => {
  assert.deepEqual(attendanceSummary([{ status: 'PRESENT' }, { status: 'LATE' }, { status: 'EXCUSED' }]), {
    total: 3, present: 1, late: 1, absent: 0, excused: 1, percentage: 66.7,
  });
});
