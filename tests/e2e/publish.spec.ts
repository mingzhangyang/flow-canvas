import { expect, test } from '@playwright/test';

for (const [status, message] of [[429, 'Try again in 60 seconds'], [503, 'Gallery service unavailable'], [0, 'Network error']] as const) {
  test('publish feedback ' + status, async ({ page }) => {
    await page.route('**/api/diagrams', route => status
      ? route.fulfill({ status, headers: { 'Retry-After': '60' }, json: { error: 'internal' } })
      : route.abort());
    page.on('dialog', dialog => dialog.accept(dialog.defaultValue()));
    await page.goto('/');
    await page.getByRole('button', { name: 'Open menu' }).first().click();
    await page.getByRole('button', { name: 'Publish Diagram' }).click();
    await expect(page.getByText(message, { exact: false }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });
}
