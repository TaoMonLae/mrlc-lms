import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import { CURRENT_RELEASE } from '../../src/data/releases';
const fixturePath = '/tmp/mrlc-finance-fixtures.json';
test.skip(!fs.existsSync(fixturePath), 'Create disposable fixtures using scripts/finance-test-fixtures.ts');
const fixtures = fs.existsSync(fixturePath) ? JSON.parse(fs.readFileSync(fixturePath, 'utf8')) : {};
const headers = { Authorization: `Bearer ${fixtures.token}` };

async function signIn(page: Page) {
  await page.addInitScript(({ token, release }) => {
    sessionStorage.setItem('auth_token', token);
    const user = JSON.parse(atob(token.split('.')[1]));
    localStorage.setItem('mrlc:release-seen:' + user.userId, release);
  }, { token: fixtures.token, release: CURRENT_RELEASE.id });
}

test('cash reports exclude in-kind and foreign currency, and recognize receipt dates', async ({ request }) => {
  const summary = await request.get('/api/financial-reports/summary?fiscalYear=2026', { headers });
  expect(summary.ok()).toBeTruthy(); expect((await summary.json()).income.donations).toBe(18000);
  const report = await request.get('/api/financial-reports/income-expense?startDate=2026-08-01&endDate=2026-08-31', { headers });
  const body = await report.json(); expect(report.ok()).toBeTruthy();
  expect(body.income.total).toBe(18000); expect(body.income.detail).toHaveLength(1);
  const cash = await request.get('/api/financial-reports/cash-flow?startDate=2026-01-01&endDate=2027-12-31', { headers });
  const data = await cash.json(); expect(data.monthlyCashFlow).toHaveLength(24);
  expect(data.monthlyCashFlow[6].inflow.total).toBe(0); expect(data.monthlyCashFlow[7].inflow.total).toBe(18000);
  expect(data.summary.endingBalance).toBe(data.summary.netCashFlow);
});
test('API denies students and rejects invalid periods', async ({ request }) => {
  expect((await request.get('/api/financial-reports/summary', { headers: { Authorization: `Bearer ${fixtures.studentToken}` } })).status()).toBe(403);
  expect((await request.get('/api/financial-reports/summary?startDate=2026-02-31&endDate=2026-03-01', { headers })).status()).toBe(400);
});
test('new donation is a non-deductible pledge by default', async ({ request }) => {
  const response = await request.post('/api/donations', { headers, data: { donorId: fixtures.donor, amount: 10, donationDate: '2026-09-01' } });
  expect(response.status()).toBe(201); const gift = await response.json();
  expect(gift.isTaxDeductible).toBe(false); expect(gift.status).toBe('PENDING');
  expect((await request.delete(`/api/donations/${gift.id}`, { headers })).ok()).toBeTruthy();
});
for (const viewport of [{ name: 'desktop', width: 1440, height: 1050 }, { name: 'mobile', width: 390, height: 844 }]) {
  test(`finance overview and instalment form work on ${viewport.name}`, async ({ page, request }) => {
    await signIn(page);
    await page.setViewportSize(viewport);
    const summary = await (await request.get('/api/financial-reports/summary?fiscalYear=2026', { headers })).json();
    const receipts = summary.income.total.toLocaleString('en', { minimumFractionDigits: 2 });
    await page.goto('/financial');
    await expect(page.getByRole('heading', { name: 'Finance overview' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Financial position' })).toContainText(receipts);
    await expect(page.getByText('Classroom learning supplies', { exact: true })).toBeVisible();
    await page.screenshot({ path: `/tmp/finance-${viewport.name}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
    const violations = (await new AxeBuilder({ page }).include('.finance-workspace').withTags(['wcag2a','wcag2aa']).analyze()).violations.filter(v => ['serious','critical'].includes(v.impact || ''));
    expect(violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    const before = await (await request.get(`/api/expenses/${fixtures.payable}`, { headers })).json();
    const expectedBalance = before.amount + (before.taxAmount || 0) - before.payments.reduce((sum: number, p: any) => sum + p.amount, 0) - 100;
    if (viewport.name === 'desktop') {
      await page.getByRole('button', { name: 'Toggle theme between light and dark mode' }).click();
      await page.getByRole('menuitem', { name: 'Dark', exact: true }).click();
      await expect(page.locator('html')).toHaveClass(/dark/);
      await expect(page.getByRole('region', { name: 'Financial position' })).toContainText(receipts);
      await page.screenshot({ path: '/tmp/finance-dark.png' });
      const darkViolations = (await new AxeBuilder({ page }).include('.finance-workspace').withTags(['wcag2a','wcag2aa']).analyze()).violations.filter(v => ['serious','critical'].includes(v.impact || ''));
      expect(darkViolations.map(v => [v.id, v.nodes.map(n => n.html)])).toEqual([]);
      await page.getByRole('button', { name: 'Toggle theme between light and dark mode' }).click();
      await page.getByRole('menuitem', { name: 'Light', exact: true }).click();
    }
    await page.goto(`/expenses/${fixtures.payable}`);
    await page.getByRole('button', { name: 'Record Payment', exact: true }).click();
    await expect(page.getByRole('form', { name: 'Record expense payment' })).toBeVisible();
    await page.getByLabel('Amount (MYR)', { exact: true }).fill('100');
    await page.getByLabel('Bank or receipt reference').fill(`TEST-${viewport.name}-${Date.now()}`);
    await page.getByLabel('Paying account or cash box').fill('School operating account');
    await page.screenshot({ path: `/tmp/finance-payment-${viewport.name}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Confirm payment record' }).click();
    await expect(page.getByRole('form', { name: 'Record expense payment' })).not.toBeVisible();
    await expect(page.getByRole('region', { name: 'Expense payment position' })).toContainText(expectedBalance.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  });
}

for (const width of [1440, 390]) {
  test(`finance registers show records and fit at ${width}px`, async ({ page }, testInfo) => {
    test.setTimeout(180000);
    await signIn(page);
    await page.setViewportSize({ width, height: 920 });
    for (const [route, value] of [
      ['fees', 'Test Learner'], ['fee-structures', 'Term fees'], ['fee-assignments', 'Course materials'],
      ['expenses', 'Classroom learning supplies'], ['budgets', 'Learning materials'], ['vendors', 'Classroom Supplies'],
    ]) {
      await page.goto('/' + route, { waitUntil: 'domcontentloaded' });
      const workspace = page.locator('.finance-workspace');
      await expect(workspace.locator('.finance-register tbody')).toContainText(value);
      await expect(workspace.getByRole('navigation')).toBeVisible();
      expect(await workspace.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().right <= innerWidth + 1), route).toBeTruthy();
      await page.screenshot({ path: testInfo.outputPath(`${route}.png`) });
      const issues = (await new AxeBuilder({ page }).include('.finance-workspace').withTags(['wcag2a', 'wcag2aa']).analyze()).violations;
      expect.soft(issues.filter(v => ['serious', 'critical'].includes(v.impact || '')).map(v => [v.id, v.nodes.map(n => n.target)]), route).toEqual([]);
    }
    await page.locator('.finance-register tbody tr').filter({ hasText: 'Classroom Supplies' }).getByRole('link', { name: /1 expense/ }).click();
    await expect(page.locator('.finance-register tbody')).toContainText('September classroom rent');
    await expect(page.locator('.finance-register tbody')).not.toContainText('Classroom learning supplies');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.locator('.finance-register tbody')).toContainText('Classroom learning supplies');
    for (const title of ['Classroom learning supplies', 'September classroom rent']) {
      const submitted = page.locator('.finance-register tbody tr').filter({ hasText: title });
      await expect(submitted).toHaveCount(1);
      await expect(submitted.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    }
  });
}

test('assignments and register totals agree across partial collections', async ({ request }) => {
  const summary = async () => (await (await request.get('/api/financial-reports/summary?fiscalYear=2026', { headers })).json()).accountsReceivable;
  const before = await summary();
  const structure = await request.post('/api/fee-structures', { headers, data: {
    name: 'Day tuition', academicYear: 2026, effectiveFromDate: '2026-01-01', applyToDayStudents: true,
  } });
  expect(structure.status()).toBe(201);
  const { id } = await structure.json();
  const path = `/api/fee-structures/${id}`;
  expect((await request.post(path + '/items', { headers, data: { name: 'Day tuition', amount: 100 } })).status()).toBe(201);
  expect((await request.put(path, { headers, data: { status: 'ACTIVE', term: 'Term 1' } })).ok()).toBeTruthy();
  const results = await Promise.all([1, 2].map(() => request.post(path + '/assign', { headers })));
  const counts = await Promise.all(results.map(async response => {
    const body = await response.json();
    expect(response.ok(), body.error).toBeTruthy();
    return body.count;
  }));
  expect(counts.sort()).toEqual([0, 1]);
  const [row] = await (await request.get('/api/fee-assignments?feeStructureId=' + id, { headers })).json();
  expect((await summary()).outstanding).toBe(before.outstanding + 100);
  const pay = (amount: number) => request.post(`/api/fee-assignments/${row.id}/pay`, { headers, data: { amount, paymentMethod: 'CASH' } });
  const part = await pay(30);
  expect(part.ok()).toBeTruthy();
  const { payment } = await part.json();
  expect((await summary()).outstanding).toBe(before.outstanding + 70);
  const profile = await (await request.get(`/api/fees?studentId=${fixtures.student}&profile=1`, { headers })).json();
  expect(profile.rows.filter((item: any) => item.description.includes('Day tuition') && item.balance === 70)).toHaveLength(1);
  expect((await pay(71)).status()).toBe(400);
  const final = await request.post(`/api/fees/${payment.id}/pay`, { headers, data: { amount: 70 } });
  expect(final.ok()).toBeTruthy();
  expect(await summary()).toEqual(before);
  expect((await pay(1)).status()).toBe(409);
  expect((await request.put(path, { headers, data: { status: 'ARCHIVED' } })).ok()).toBeTruthy();
  expect((await request.delete('/api/fee-items/' + row.feeItemId, { headers })).status()).toBe(409);
  expect((await request.delete(path, { headers })).status()).toBe(409);
  expect((await request.post('/api/fee-discounts', { headers, data: {
    feeStructureIds: [id], discountType: 'PERCENTAGE', value: 10, name: 'Test discount', validFrom: '2026-01-01',
  } })).status()).toBe(201);
  const plan = await request.post('/api/payment-plans', { headers, data: {
    name: 'Monthly', feeStructureId: id, studentId: fixtures.student, totalAmount: 100, numberOfInstallments: 3, firstInstallmentDue: '2026-01-31',
  } });
  expect(plan.status()).toBe(201);
  const { installments } = await plan.json();
  expect(installments.map((item: any) => item.amount)).toEqual([33.34, 33.33, 33.33]);
  expect(installments[1].dueDate.slice(0, 10)).toBe('2026-02-28');
});

test('linked drafts protect their vendor and budget until staff remove the links', async ({ request, page }) => {
  await signIn(page);
  const name = 'Supplier ' + Date.now();
  const vendor = await request.post('/api/vendors', { headers, data: { name } });
  expect(vendor.status()).toBe(201);
  const { id: vendorId } = await vendor.json();
  const budget = await request.post('/api/budgets', { headers, data: {
    name: 'Equipment', fiscalYear: 2026, allocatedAmount: 100, startDate: '2026-01-01', endDate: '2026-12-31',
  } });
  expect(budget.status()).toBe(201);
  const { id: budgetId } = await budget.json();
  const budgetPath = '/api/budgets/' + budgetId;
  const changed = await request.put(budgetPath, { headers, data: { alertThreshold: 0.65 } });
  expect((await changed.json()).alertThreshold).toBe(0.65);
  const expense = await request.post('/api/expenses', { headers, data: {
    title: 'Desk lamp', category: 'ACADEMIC', amount: 90, taxAmount: 5, expenseDate: '2026-10-03', vendorId, budgetId,
  } });
  expect(expense.status()).toBe(201);
  const { id } = await expense.json();
  expect((await request.delete('/api/vendors/' + vendorId, { headers })).status()).toBe(409);
  expect((await request.delete(budgetPath, { headers })).status()).toBe(409);
  await page.goto('/expenses?budgetId=' + budgetId);
  await expect(page.locator('.finance-register tbody')).toContainText('Desk lamp');
  await expect(page.locator('.finance-register tbody')).not.toContainText('Classroom learning supplies');
  await page.goto('/expenses/' + id + '/edit');
  for (const [field, linked] of [['vendor', name], ['budget', 'Equipment']]) {
    const selector = page.locator('#' + field);
    await expect(selector).toContainText(linked);
    await selector.click();
    await expect(page.getByRole('option', { name: 'None', exact: true })).toBeVisible();
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await expect(selector).not.toContainText(linked);
    await expect(page.getByRole('listbox')).toBeHidden();
  }
  const response = page.waitForResponse(r => r.url().endsWith('/api/expenses/' + id) && r.request().method() === 'PUT');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  expect(await (await response).json()).toMatchObject({ budgetId: null, vendorId: null, totalAmount: 95 });
  await page.waitForURL('**/expenses/' + id);
  expect((await request.delete('/api/expenses/' + id, { headers })).ok()).toBeTruthy();
  expect((await request.delete(budgetPath, { headers })).ok()).toBeTruthy();
  await page.goto('/vendors');
  await page.getByRole('button', { name: 'Delete ' + name }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete vendor' }).click();
  await expect(page.getByRole('link', { name })).toHaveCount(0);
  expect((await request.get('/api/vendors/' + vendorId, { headers })).status()).toBe(404);
});

test('fee profile opens unpaid balances and all reports honor the selected year', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 890 });
  await page.goto('/fees/students/' + fixtures.student);
  await expect(page.locator('.finance-workspace')).toContainText('Test Learner');
  await page.getByRole('button', { name: 'Pay Balance' }).first().click();
  await expect(page.getByRole('dialog').getByLabel(/Amount Received/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  for (const report of ['monthly', 'income-expense', 'budget-vs-actual']) {
    await page.goto('/financial/reports/' + report + '?year=2025');
    await expect(page.getByRole('combobox', { name: 'Fiscal year' })).toContainText('2025');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), report).toBeTruthy();
  }
});

test('a December bill due in January appears in the correct period for each view', async ({ request }) => {
  const balance = async (query: string) => {
    const response = await request.get('/api/fees?' + query, { headers });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).find((row: { studentId: string; currency: string }) =>
      row.studentId === fixtures.student && row.currency === 'MYR')?.balance ?? 0;
  };
  const invalid = await request.post('/api/fees', { headers, data: {
    studentId: fixtures.student, totalAmount: 45, amountPaid: 0, dueDate: '2027-02-29',
  } });
  expect(invalid.status()).toBe(400);
  const december = await balance('month=2026-12');
  const dueThisYear = await balance('year=2026&basis=due');
  const dueNextYear = await balance('year=2027&basis=due');
  const charge = await request.post('/api/fees', { headers, data: {
    studentId: fixtures.student, totalAmount: 45, amountPaid: 0, billingMonth: '2026-12', dueDate: '2027-01-05',
  } });
  expect(charge.status()).toBe(201);
  const { id } = await charge.json();
  try {
    expect(await balance('month=2026-12')).toBe(december + 45);
    expect(await balance('year=2026&basis=due')).toBe(dueThisYear);
    expect(await balance('year=2027&basis=due')).toBe(dueNextYear + 45);
  } finally {
    const result = await request.post('/api/fees/' + id + '/void', { headers, data: { reason: 'Test charge' } });
    expect(result.ok()).toBeTruthy();
  }
});
