import { test, expect } from '@playwright/test';

test('homepage explains all four workflows and supports exploring steps', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveTitle('Eval — The AI Behind Learning');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Deeper understanding.');
  for (const id of ['generation', 'analysis', 'langgraph', 'agent']) {
    const section = page.locator(`#${id}`);
    await expect(section.getByRole('heading', { level: 2 })).toBeVisible();
    const buttons = section.getByRole('button');
    for (const button of await buttons.all()) {
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(section.locator('.step-detail strong')).toHaveText(await button.locator('strong').innerText());
    }
    await expect(section.getByRole('button', { pressed: true })).toHaveCount(1);
  }
  await expect(page.locator('#agent .source-note')).toContainText('does not include a live tool-calling chatbot backend');
  expect(errors).toEqual([]);
});

test('mobile navigation and diagrams fit the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'LangGraph' }).click();
  await expect(page).toHaveURL(/#langgraph$/);
  await expect(page.locator('#langgraph').getByRole('heading')).toBeInViewport();
  await page.locator('#langgraph').getByRole('button', { name: /Repair quiz/ }).click();
  await expect(page.locator('#langgraph .step-detail')).toContainText('returns to validation');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('graph steps work with the keyboard and old routes show the homepage', async ({ page }) => {
  await page.goto('/student/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const node = page.locator('#generation').getByRole('button', { name: /Prepare text/ });
  await node.focus();
  await page.keyboard.press('Enter');
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#generation .step-detail strong')).toHaveText('Prepare text');
});
