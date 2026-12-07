import { test, expect } from "@playwright/test";

test("visitors can switch through all roles without auth or API requests", async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url()); });
  await page.goto("/");
  for (const role of ["student", "teacher", "admin", "superadmin"]) {
    await page.selectOption("#demo-role", role);
    await expect(page).toHaveURL(`/${role}/dashboard`);
    await expect(page.locator(".eval-shell")).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  }
  await page.goBack();
  await expect(page.locator("#demo-role")).toHaveValue("admin");
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});

test("sample quiz scores answers locally", async ({ page }) => {
  await page.goto("/student/quiz/practice/test-1");
  for (const answer of ["Queue", "O(log n)", "Preorder"]) {
    await page.getByRole("radio", { name: answer, exact: true }).check();
    await page.getByRole("button", { name: /^(Next|Submit)$/ }).click();
    if (answer !== "Preorder") await page.getByRole("button", { name: /next question|continue/i }).click();
  }
  await expect(page.getByText("Quiz complete", { exact: true })).toBeVisible();
  await expect(page.getByText("3 / 3", { exact: true })).toBeVisible();
});

test("landing role chooser fits a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "One platform. Four perspectives." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.selectOption("#demo-role", "teacher");
  await expect(page).toHaveURL("/teacher/dashboard");
});

test("course edits stay local and reset on reload", async ({ page }) => {
  await page.goto("/student/practice/courses");
  await page.getByRole("button", { name: /new course/i }).first().click();
  await page.getByLabel("Course Name *", { exact: true }).pressSequentially("Demo revision course");
  await page.getByRole("button", { name: "Create Course", exact: true }).click();
  await expect(page.getByText("Demo revision course", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("Demo revision course", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Computer Science Foundations", { exact: true }).first()).toBeVisible();
});

test("sample reports show the class results and percentage scores", async ({ page }) => {
  await page.goto("/teacher/reports/class-1");
  await expect(page).toHaveURL("/teacher/reports/class-1");
  await expect(page.getByRole("heading", { name: "Alex Morgan", exact: true })).toBeVisible();
  await expect(page.getByText("80%", { exact: true })).toBeVisible();
  await page.goto("/student/reports");
  await expect(page.getByText("67%", { exact: true })).toBeVisible();
  await expect(page.getByText("3m", { exact: true })).toBeVisible();
  await expect(page.getByText("58% mastery", { exact: true })).toBeVisible();
});
