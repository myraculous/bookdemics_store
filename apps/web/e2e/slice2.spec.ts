/**
 * SL-2 browser checks: AC-03 (school uploads a messy spreadsheet), AC-04 (staff intake from WhatsApp,
 * voice-note correction, invitation, confirm), AC-09 (school isolation) and SC-SEC-02 (upload checks).
 * Runs at 390 px and 1280 px (playwright.config.ts projects).
 */
import { expect, test, type Page } from "@playwright/test";
import { getDb, schema } from "@bookdemics/db";
import { and, desc, eq } from "drizzle-orm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ADMIN_STATE, AMAKA_STATE } from "./global-setup";
import { freshEmail, latestEmailOtp } from "./otp";

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

test.describe.configure({ mode: "serial" });

async function noHorizontalOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, "page scrolls sideways").toBeLessThanOrEqual(1);
}

async function count(page: Page, chip: string) {
  const text = await page.getByTestId(`chip-${chip}`).locator("span").innerText();
  return Number(text);
}

/** Email-code sign-in through the UI; the code is read from the database (never shown on screen). */
async function emailSignIn(page: Page, email: string) {
  const field = page.getByLabel("Email address");
  if ((await field.inputValue()) !== email) await field.fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel("6-digit code")).toBeVisible();
  await page.getByLabel("6-digit code").fill(await latestEmailOtp(email));
  await page.getByRole("button", { name: "Continue" }).click();
}

test.describe("AC-03 school uploads a booklist spreadsheet", () => {
  test.use({ storageState: AMAKA_STATE });

  test("map columns, fix rows, choose editions, remove repeats, add and send", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/school/requests/new");
    await page.getByLabel("Name for this list").fill(`JSS 1 booklist (e2e ${test.info().project.name})`);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/school\/requests\/R-\d+\?add=upload/);
    const requestUrl = page.url().split("?")[0]!;

    await page.getByLabel("Booklist file").setInputFiles(path.join(FIXTURES, "greenfield_jss1_booklist.xlsx"));
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByRole("heading", { name: "Match your columns" })).toBeVisible();
    // The title row is skipped and row 2 is detected as the header.
    await expect(page.getByLabel("Header row")).toHaveValue("1");
    await expect(page.getByRole("navigation", { name: "Sheets" })).toContainText("JSS2");
    await noHorizontalOverflow(page);
    await page.getByRole("button", { name: "Check rows" }).click();

    await expect(page.getByRole("heading", { name: "Check your list" })).toBeVisible();
    await expect(page.getByTestId("chip-all")).toContainText("40");
    expect(await count(page, "fix")).toBe(3);
    await noHorizontalOverflow(page);
    const previewUrl = page.url().split("?")[0]!;

    // Fix: the two missing quantities and "ten".
    await page.goto(`${previewUrl}?show=fix`);
    for (let left = 3; left > 0; left--) {
      const row = page.getByTestId("import-row").first();
      await row.getByRole("spinbutton").fill(String(10 + left));
      await row.getByRole("button", { name: "Save" }).click();
      await expect(page.getByTestId("chip-fix")).toContainText(String(left - 1));
    }

    // Choose edition: take the first candidate for each.
    await page.goto(`${previewUrl}?show=choose`);
    for (let left = await count(page, "choose"); left > 0; left--) {
      const row = page.getByTestId("import-row").first();
      await row.getByRole("radio").first().check();
      await row.getByRole("button", { name: "Use this edition" }).click();
      await expect(page.getByTestId("chip-choose")).toContainText(String(left - 1));
    }

    // Possible repeats: remove the later copy of each pair.
    await page.goto(`${previewUrl}?show=repeat`);
    let removed = 0;
    while ((await count(page, "repeat")) > 0) {
      const before = await count(page, "repeat");
      await page.getByTestId("import-row").last().getByRole("button", { name: "Remove" }).click();
      removed++;
      await expect.poll(() => count(page, "repeat")).toBeLessThan(before);
      expect(removed).toBeLessThan(5);
    }
    expect(await count(page, "skipped")).toBe(removed);

    // Titles not in the catalogue go to sourcing.
    await page.goto(`${previewUrl}?show=source`);
    const toSource = await count(page, "source");
    expect(toSource).toBeGreaterThan(0);
    for (let left = toSource; left > 0; left--) {
      await page.getByTestId("import-row").first().getByRole("button", { name: "Ask Bookdemics to source" }).click();
      await expect(page.getByTestId("chip-source")).toContainText(String(left - 1));
    }
    await page.goto(`${previewUrl}?show=all`);
    await expect(page.getByText("Bookdemics will find this book")).toHaveCount(toSource);

    const kept = 40 - removed;
    await page.getByTestId("commit-import").getByRole("button", { name: `Add ${kept} books to my list` }).click();
    await expect(page).toHaveURL(new RegExp(`${requestUrl.replace(/[/.]/g, "\\$&")}`));
    await expect(page.getByTestId("request-line")).toHaveCount(kept);
    // The quantity the school wrote ("ten") is kept as the original.
    await expect(page.locator("body")).toContainText("ten");
    await noHorizontalOverflow(page);

    await page.getByTestId("primary-action").getByRole("button", { name: "Send list to Bookdemics" }).click();
    await expect(page.getByText("Bookdemics is reviewing your list")).toBeVisible();

    // Uploading the same file again does not add anything twice.
    await page.goto(`${requestUrl}?add=upload`);
    await expect(page.getByLabel("Booklist file")).toHaveCount(0);
  });

  test("SC-SEC-02 rejects a file whose contents don't match its name", async ({ page }) => {
    await page.goto("/school/requests/new");
    await page.getByLabel("Name for this list").fill("Upload check");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Booklist file").setInputFiles({ name: "booklist.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ\u0090\u0000 not really a pdf") });
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByRole("alert").or(page.locator("[role=status]")).filter({ hasText: /can't|isn't|doesn't|match/i }).first()).toBeVisible();
    await page.getByLabel("Booklist file").setInputFiles({ name: "virus.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByText(/can't be uploaded|isn't a file type|not allowed|file type/i).first()).toBeVisible();
  });
});

test.describe("AC-04 staff intake, voice-note correction and invitation", () => {
  test("WhatsApp list becomes a request the school confirms through an invite link", async ({ browser }, info) => {
    test.setTimeout(150_000);
    const staffCtx = await browser.newContext({ ...info.project.use, storageState: ADMIN_STATE });
    const staff = await staffCtx.newPage();
    await staff.goto("/staff/requests/new");
    await staff.getByLabel("Existing school").selectOption({ label: "Sunrise Montessori (Abuja)" });
    await staff.getByLabel("Request name").fill(`Primary 3 list (e2e ${info.project.name})`);
    await staff.getByLabel("Pasted message").fill(await (await import("node:fs/promises")).readFile(path.join(FIXTURES, "sunrise_whatsapp.txt"), "utf8"));
    await staff.getByLabel("Files and voice notes (up to 10)").setInputFiles(path.join(FIXTURES, "sunrise_note.ogg"));
    await staff.getByRole("button", { name: "Create request and read lines" }).click();
    await expect(staff).toHaveURL(/\/staff\/requests\/R-\d+$/);
    const ref = staff.url().split("/").pop()!;
    await expect(staff.getByTestId("staff-line")).toHaveCount(8);
    await expect(staff.locator("audio")).toHaveCount(1);
    await noHorizontalOverflow(staff);

    // Correction from the voice note: English 40 → 45, the original stays visible.
    const english = staff.getByTestId("staff-line").filter({ hasText: "Bright Path English Pupil's Book 3" });
    await english.getByText("Add correction from this note").click();
    await english.getByLabel("New quantity").fill("45");
    await english.getByLabel("What they said").fill("make Primary 3 English 45 not 40");
    await english.getByRole("button", { name: "Save correction" }).click();
    await expect(english.getByTestId("line-qty")).toContainText("45");
    await expect(english.getByTestId("line-qty").locator("s, del").first()).toContainText("40");

    await staff.getByRole("button", { name: "Send to school to confirm" }).click();
    await expect(staff.getByText("Waiting on school confirmation").first()).toBeVisible();

    const contactEmail = freshEmail("bello");
    await staff.getByLabel("Contact name").fill("Mrs. Bello");
    await staff.getByLabel("Email", { exact: true }).fill(contactEmail);
    await staff.getByLabel("WhatsApp number (optional)").fill("0803 555 0123");
    await staff.getByRole("button", { name: "Create invitation" }).click();
    const message = await staff.getByTestId("invite-message").inputValue();
    const link = message.match(/https?:\/\/\S+\/invite\/[\w-]+/)?.[0];
    expect(link, "invite link in message").toBeTruthy();
    const invitePath = new URL(link!).pathname;

    // The contact opens the link, signs up with an email code and lands on the request.
    const schoolCtx = await browser.newContext({ ...info.project.use });
    const school = await schoolCtx.newPage();
    await school.goto(invitePath);
    await expect(school.getByText(`invited to Sunrise Montessori by Bookdemics to review Request ${ref}`)).toBeVisible();
    await noHorizontalOverflow(school);
    await expect(school.getByLabel("Email address")).toHaveValue(contactEmail);
    await emailSignIn(school, contactEmail);
    await expect(school).toHaveURL(new RegExp(`/school/requests/${ref}(\\?welcome=1)?$`));
    const schoolEnglish = school.getByTestId("request-line").filter({ hasText: "Bright Path English Pupil's Book 3" });
    await expect(schoolEnglish.getByTestId("line-qty")).toContainText("45");
    await noHorizontalOverflow(school);
    await school.getByTestId("primary-action").getByRole("button", { name: "Confirm list" }).click();
    await expect(school.getByText("List confirmed")).toBeVisible();

    await staff.reload();
    await expect(staff.getByText(/confirmed/i).first()).toBeVisible();

    // The link is single-use: someone else can't join with it (desktop only, to stay under the code-sending limit).
    if (info.project.name === "desktop") {
      const otherCtx = await browser.newContext({ ...info.project.use });
      const other = await otherCtx.newPage();
      await other.goto(invitePath);
      await emailSignIn(other, freshEmail("other"));
      await expect(other.getByText("already been used by someone else")).toBeVisible();
      await otherCtx.close();
    }
    await schoolCtx.close();
    await staffCtx.close();
  });
});

test.describe("AC-09 a school only sees its own requests and files", () => {
  test.use({ storageState: AMAKA_STATE });

  test("another school's request and file URLs are not found", async ({ page }) => {
    const db = getDb();
    const [other] = await db
      .select({ ref: schema.request.ref, id: schema.request.id })
      .from(schema.request)
      .innerJoin(schema.organisation, eq(schema.organisation.id, schema.request.organisationId))
      .where(eq(schema.organisation.name, "Sunrise Montessori"))
      .orderBy(desc(schema.request.createdAt))
      .limit(1);
    expect(other, "a Sunrise request exists (AC-04 ran first)").toBeTruthy();
    const res = await page.goto(`/school/requests/${other!.ref}`);
    expect(res?.status()).toBe(404);
    await expect(page.locator("body")).not.toContainText("Sunrise");

    const [file] = await db
      .select({ id: schema.attachment.id })
      .from(schema.attachment)
      .where(and(eq(schema.attachment.ownerType, "request"), eq(schema.attachment.ownerId, other!.id)))
      .limit(1);
    if (file) {
      const f = await page.request.get(`/files/${file.id}`, { maxRedirects: 0 });
      expect(f.status()).toBe(404);
    }
  });
});
