/**
 * The monitoring officer's workflow end to end in a real browser against the
 * dev server and the local D1 database (`npm run db:reset` first): sign in,
 * import the supplied export, read the report, open the dashboard, review an
 * alert, and open a transaction with its source email.
 */

import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';

/** Playwright runs from the project root. */
const MBOX = join(process.cwd(), 'data', 'transaction_alerts.mbox');

// Serial: the review test relies on the import. Generous budget: on the dev server the first
// request compiles each route and the 200-email import itself takes tens of seconds on local D1.
test.describe.configure({ mode: 'serial', timeout: 300_000 });

/** The alert pop-up opens whenever unread risk alerts exist; close it so it never sits over what a test clicks. */
async function dismissAlertPopup(page: Page) {
  const dismiss = page.getByRole('dialog').getByRole('button', { name: 'Dismiss' });
  if (await dismiss.isVisible({ timeout: 2000 }).catch(() => false)) {
    await dismiss.click();
    await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => null);
  }
}


test('officer signs in, imports the export and sees the oracle figures', async ({ page }) => {
  await page.goto('/login');
  await page.fill('#email', 'officer@arkcapital.test');
  await page.fill('#password', 'Officer!2026');
  await page.click('button[type=submit]');
  await expect(page).toHaveURL(/\/officer$/, { timeout: 120_000 });
  await dismissAlertPopup(page);
  await expect(page.locator('h1')).toContainText('Welcome back');

  await page.goto('/officer/imports');
  await page.getByRole('button', { name: /New import/ }).click();
  await page.setInputFiles('input[type=file]', MBOX);
  const button = page.getByRole('button', { name: /Import notifications/ });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page).toHaveURL(/\/officer\/imports\/import-/, { timeout: 180_000 });
  const main = page.locator('main');
  await expect(main).toContainText('200');
  await expect(main).toContainText(/182 \+ 11 \+ 7 = 200 of 200 emails accounted for|0 \+ 193 \+ 7 = 200 of 200 emails accounted for/);

  await page.goto('/officer/companies/co-alpha');
  await expect(page.locator('main')).toContainText('₦2,655,000');
  await page.goto('/officer/companies/co-horizon');
  await expect(page.locator('main')).toContainText('₦14,880,000');
});

test('officer reviews an alert and opens the transaction behind it', async ({ page }) => {
  await page.goto('/login');
  await page.fill('#email', 'officer@arkcapital.test');
  await page.fill('#password', 'Officer!2026');
  await page.click('button[type=submit]');
  await expect(page).toHaveURL(/\/officer$/, { timeout: 120_000 });

  await page.goto('/officer/alerts?rule=large_outgoing_transfer');
  await dismissAlertPopup(page);
  const first = page.locator('main a[href^="/officer/alerts/"]').first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page.locator('h1')).toContainText('Large outgoing transfer');

  await page.getByRole('button', { name: /^Review$/ }).click();
  await page.fill('#observation', 'Supplier invoice checked against the contract.');
  await page.getByRole('button', { name: /Save note/ }).click();
  await expect(page.locator('[role=dialog]')).toContainText('Supplier invoice checked', { timeout: 30_000 });
  await page.getByRole('button', { name: /^Close$/ }).click();

  const txn = page.locator('main a[href^="/officer/transactions/"]').first();
  await txn.click();
  // The dev server compiles the detail route on first visit; allow for it like the sign-in waits above.
  await expect(page.locator('main')).toContainText('Original notification', { timeout: 120_000 });
  await expect(page.locator('main')).toContainText('Matches reported');
});

test('a company user cannot see another company', async ({ page }) => {
  await page.goto('/login');
  await page.fill('#email', 'finance@alphacommodities.test');
  await page.fill('#password', 'Alpha!2026');
  await page.click('button[type=submit]');
  await expect(page).toHaveURL(/\/company$/, { timeout: 120_000 });
  await dismissAlertPopup(page);
  await expect(page.locator('h1')).toContainText('Alpha Commodities');
  await page.goto('/officer');
  await expect(page).toHaveURL(/\/company$/, { timeout: 120_000 });
  const register = await page.goto('/company/transactions?companyId=co-horizon');
  expect(register?.status()).toBe(200);
  await expect(page.locator('main')).not.toContainText('Horizon Trading');
});
