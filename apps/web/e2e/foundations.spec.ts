import { expect, test } from "@playwright/test";

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@bookdemics.example.test";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "Demo!2345-admin";

test("home renders search and bulk-order entry with visible focus", async ({ page }, info) => {
  await page.goto("/?utm_source=whatsapp&utm_medium=share");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("right edition");
  await expect(page.getByRole("main").getByRole("searchbox", { name: /search by title/i })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("searchbox", { name: /search by title/i })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start a bulk order" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.screenshot({ path: `test-results/home-${info.project.name}.png`, fullPage: true });
});

test("staff console requires sign-in and shows roles for the admin", async ({ page }, info) => {
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fstaff|\/sign-in\?next=\/staff/);
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("wrong-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't sign you in" })).toContainText("don't match");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Work queue" })).toBeVisible();
  await expect(page.getByText(/roles: .*admin/)).toBeVisible();
  await page.screenshot({ path: `test-results/staff-${info.project.name}.png`, fullPage: true });
});

test("private file route never reveals whether a file exists", async ({ request }) => {
  const res = await request.get("/files/00000000-0000-0000-0000-000000000000", { maxRedirects: 0 });
  expect(res.status()).toBe(404);
});

test("health endpoint reports database", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(await res.json()).toMatchObject({ status: "ok", db: "ok" });
});

test("no horizontal overflow on the home page", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
