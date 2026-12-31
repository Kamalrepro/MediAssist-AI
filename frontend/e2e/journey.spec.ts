import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const PASSWORD = "Sample-pass-2026";
const fixture = path.join(__dirname, "fixtures", "sample-prescription.png");

async function register(page: Page) {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.goto("/register/");
  await page.getByLabel("Your name").fill("E2E Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  for (const id of ["c-terms", "c-privacy", "c-health", "c-ai", "c-loc", "c-notif"]) await page.locator(`#${id}`).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/dashboard/);
  return email;
}

async function uploadSample(page: Page) {
  await page.goto("/upload/");
  await page.locator('input[type=file][aria-label="Choose files"]').setInputFiles(fixture);
  await page.locator("#ack").check();
  await page.getByRole("button", { name: /Upload .*and read/ }).click();
  await expect(page).toHaveURL(/analysis/, { timeout: 20_000 });
  await expect(page.getByText("Step 1 of 2: check what was read")).toBeVisible({ timeout: 45_000 });
}

test("landing page explains the product", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Understand your prescription/ })).toBeVisible();
  await expect(page.getByText("Never prescribes")).toBeVisible();
});

test("protected pages redirect to sign in", async ({ page }) => {
  await page.goto("/dashboard/");
  await expect(page).toHaveURL(/login/);
});

test("register, upload, verify and get an explanation with next steps", async ({ page }) => {
  await register(page);
  await uploadSample(page);
  // OCR-only fallback (no AI key on this test server): medicine lines are read and flagged for checking.
  await expect(page.getByText(/AI provider not configured/)).toBeVisible();
  const firstMed = page.locator("#m0-name");
  await expect(firstMed).toHaveValue(/Paracetamol/);
  await page.locator("#m0-dosage_as_written").fill("1-0-1");
  await page.locator("#m0-duration_as_written").fill("5 days");
  await page.locator("#confirm").check();
  await page.getByRole("button", { name: /Explain my prescription/ }).click();
  await expect(page.getByRole("tab", { name: "Next steps" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Routine", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: /Medicines/ }).click();
  await expect(page.getByText("From your prescription").first()).toBeVisible();
  await expect(page.getByText("1-0-1").first()).toBeVisible();
});

test("reported chest pain escalates to emergency with a call-112 action", async ({ page }) => {
  await register(page);
  await uploadSample(page);
  await page.locator("#s-chest_pain").check();
  await expect(page.getByText(/If this is happening now, call 112/)).toBeVisible();
  await page.locator("#confirm").check();
  await page.getByRole("button", { name: /Explain my prescription/ }).click();
  await expect(page.getByText("Get emergency help now")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Call 112" })).toHaveAttribute("href", "tel:112");
});

test("duplicate upload is detected", async ({ page }) => {
  await register(page);
  await uploadSample(page);
  await page.goto("/upload/");
  await page.locator('input[type=file][aria-label="Choose files"]').setInputFiles(fixture);
  await page.locator("#ack").check();
  await page.getByRole("button", { name: /Upload .*and read/ }).click();
  await expect(page.getByText(/already uploaded this file/)).toBeVisible();
});

test("find a doctor, see honest availability, record and cancel an appointment", async ({ page }) => {
  await register(page);
  await page.goto("/doctors/");
  await expect(page.getByRole("link", { name: "Sample Heart Clinic" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("No ratings available").first()).toBeVisible();
  await page.getByLabel("Speciality").selectOption("Cardiologist");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("link", { name: "Sample Family Clinic" })).toHaveCount(0);
  await page.getByRole("link", { name: "Book" }).first().click();
  await expect(page.getByText("Live slots are not available for this clinic")).toBeVisible();
  await page.locator("#booked").check();
  await page.getByRole("button", { name: "Save appointment" }).click();
  await expect(page.getByText("Appointment saved")).toBeVisible();
  await expect(page.getByText(/not verified by MediAssist/)).toBeVisible();
  await page.getByRole("link", { name: "View appointments" }).click();
  await page.getByRole("button", { name: "Cancel" }).first().click();
  await expect(page.getByText(/cancel with the clinic too/)).toBeVisible();
});

test("export data and delete account", async ({ page }) => {
  await register(page);
  await page.goto("/privacy/");
  await page.getByRole("button", { name: "Prepare my data" }).click();
  await expect(page.locator("pre")).toContainText('"email"');
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("layout fits the screen without sideways scrolling", async ({ page }) => {
  await register(page);
  for (const p of ["/dashboard/", "/upload/", "/doctors/", "/appointments/", "/record/", "/profile/", "/privacy/"]) {
    await page.goto(p);
    await expect(page.locator("h1").first()).toBeVisible();
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${p}`).toBeLessThanOrEqual(1);
  }
});

test("health record timeline and medicine schedule", async ({ page }) => {
  await register(page);
  await uploadSample(page);
  await page.locator("#m0-dosage_as_written").fill("1-0-1");
  await page.locator("#confirm").check();
  await page.getByRole("button", { name: /Explain my prescription/ }).click();
  await expect(page.getByText("Your daily schedule")).toBeVisible({ timeout: 30_000 });
  await page.goto("/record/");
  await expect(page.getByRole("heading", { name: "Health record" })).toBeVisible();
  await expect(page.getByText(/Prescription · sample-prescription.png/)).toBeVisible();
});

test("privacy policy is public", async ({ page }) => {
  await page.goto("/privacy-policy/");
  await expect(page.getByRole("heading", { name: "Privacy policy" })).toBeVisible();
  const r = await page.request.get("/.well-known/assetlinks.json");
  expect(r.ok()).toBeTruthy();
});
