/**
 * SL-1 acceptance checks at 390 px and 1280 px:
 * AC-01 ISBN search → right edition → checkout → test payment → confirmed;
 * staff fulfil (dispatch + deliver); catalogue import by paste; no horizontal overflow.
 */
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./global-setup";


async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(0);
}

async function buyFifthEdition(page: Page, shot?: string): Promise<string> {
  await page.goto("/");
  const header = page.getByRole("banner");
  await header.getByRole("searchbox", { name: /search by title/i }).fill("978-0-00-000002-6");
  await header.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/books\/.*matched=isbn/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("New Horizon Mathematics for JSS 1");
  await expect(page.getByText("5th ed.").first()).toBeVisible();
  await expect(page.getByText("ISBN 978-0-00-000002-6").first()).toBeVisible();
  await noOverflow(page);
  if (shot) await page.screenshot({ path: `test-results/${shot}-edition.png`, fullPage: true });
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();
  await page.goto("/cart");
  await noOverflow(page);
  await page.getByRole("link", { name: "Checkout" }).click();
  await page.getByLabel("Full name").fill("Amina Test");
  await page.getByLabel("Phone number").fill("0803 000 0101");
  await page.getByLabel(/Abuja Central/).check();
  await page.getByLabel("Street address").fill("12 Demo Crescent");
  await page.getByLabel("Area / district").fill("Wuse 2");
  await page.getByLabel(/Test payment/).check();
  await noOverflow(page);
  if (shot) await page.screenshot({ path: `test-results/${shot}-checkout.png`, fullPage: true });
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\//);
  await page.getByRole("button", { name: "Approve test payment" }).click();
  await expect(page.getByText("Your order is confirmed")).toBeVisible();
  const heading = await page.getByRole("heading", { level: 1 }).textContent();
  const ref = heading!.replace("Order ", "").trim();
  expect(ref).toMatch(/^BD-\d{6}-\d{4}$/);
  await noOverflow(page);
  if (shot) await page.screenshot({ path: `test-results/${shot}-confirmed.png`, fullPage: true });
  return ref;
}

/** Staff tests reuse the admin session saved by global-setup.ts (sign-in itself is covered in foundations). */
async function signInStaff(page: Page, next: string) {
  await page.context().addCookies((JSON.parse(readFileSync(ADMIN_STATE, "utf8")) as { cookies: Parameters<BrowserContext["addCookies"]>[0] }).cookies);
  await page.goto(next);
}

test("AC-01: ISBN search finds the exact edition and a test payment confirms the order", async ({ page }, info) => {
  await buyFifthEdition(page, `ac01-${info.project.name}`);
});

test("superseded edition with no stock offers sourcing, not checkout", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await header.getByRole("searchbox", { name: /search by title/i }).fill("9780000000019");
  await header.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("4th ed.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /5th ed/ }).first()).toBeVisible();
});

test("staff dispatch and delivery move the order to delivered", async ({ page }, info) => {
  const ref = await buyFifthEdition(page);
  await signInStaff(page, `/staff/orders/${ref}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ref);
  await expect(page.getByText("Confirmed").first()).toBeVisible();
  await noOverflow(page);
  await page.getByRole("button", { name: /Dispatch all 1 remaining/ }).click();
  await expect(page.getByText(/Shipment 1 · dispatched/)).toBeVisible();
  await page.getByRole("button", { name: "Mark delivered" }).click();
  await expect(page.getByText(/Shipment 1 · delivered/)).toBeVisible();
  await expect(page.getByText("Delivered", { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: `test-results/staff-order-${info.project.name}.png`, fullPage: true });
  await page.goto("/staff");
  await expect(page.getByRole("heading", { name: "Work queue" })).toBeVisible();
  await noOverflow(page);
});

test("catalogue import: paste, preview, commit, and the book becomes searchable", async ({ page }, info) => {
  const sku = `E2E-${info.project.name.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
  const titleName = `Playwright Reader ${sku}`;
  await signInStaff(page, "/staff/catalogue/import");
  await expect(page.getByRole("heading", { name: "Catalogue import" })).toBeVisible();
  const csv = [
    "sku,isbn13,title,authors,edition_label,format,publisher,year,price_naira,category,classes,subjects,curricula,receive_qty",
    `${sku},,${titleName},Test Author,1st ed.,paperback,Savannah Press,2025,2500,general,,,,3`,
    `${sku}-BAD,,Bad Price Book,Test Author,1st ed.,paperback,Savannah Press,2025,free,general,,,,0`,
  ].join("\n");
  await page.getByLabel(/Or paste CSV rows/).fill(csv);
  await page.getByRole("button", { name: "Check file" }).click();
  await expect(page.getByTestId("import-summary")).toContainText("1 ready");
  await expect(page.getByTestId("import-summary")).toContainText("1 with problems");
  await noOverflow(page);
  await page.getByRole("button", { name: "Import 1 rows" }).click();
  await expect(page.getByText(/Imported: 1 new, 0 updated, 3 copies received, 1 rows skipped/)).toBeVisible();
  await page.goto(`/search?q=${encodeURIComponent(titleName)}`);
  await expect(page.getByText(titleName).first()).toBeVisible();
});

test("staff pages fit the screen", async ({ page }) => {
  await signInStaff(page, "/staff/stock");
  for (const path of ["/staff/stock", "/staff/orders", "/staff/enquiries", "/staff/settings/zones", "/staff/catalogue/import"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await noOverflow(page);
  }
});
