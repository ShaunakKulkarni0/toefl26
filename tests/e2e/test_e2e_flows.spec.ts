import { expect, test } from "@playwright/test";

test.describe("TOEFL26 E2E Flows (GRADER_MODE=fake)", () => {
  test("Practice Hub sections, Quick Start, single Back nav, and Write an Email grading", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/practice");
    await expect(page.getByRole("heading", { name: "Practice Hub" })).toBeVisible();

    // Separated Reading, Writing, Speaking sections
    await expect(page.getByRole("region", { name: "Reading section" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Writing section" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Speaking section" })).toBeVisible();

    // Quick Start on Write an Email -> verifies fix for Invalid request payload
    const emailCard = page.getByTestId("task-card-write_email");
    await emailCard.getByRole("button", { name: "Quick Start" }).click();

    await expect(page.getByRole("button", { name: "Check answer" })).toBeVisible();
    // Single-item Write an Email hides redundant Back button completely
    await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);

    const editor = page.locator("textarea").first();
    await editor.fill(
      "Dear Library Access Services Manager,\n\nI am writing regarding scanner malfunctions and " +
        "missing reserve textbooks on the third floor over the last three evenings. These gaps are " +
        "delaying my midterm exam preparation. Could you please share an estimated repair date " +
        "and provide temporary scans or an alternate desk pickup?\n\nSincerely,\nJordan Lee",
    );

    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.getByText(/Diagnostic Feedback/i)).toBeVisible();
    await expect(page.getByText(/Invalid request payload/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Exit" }).click();
    await expect(page.getByRole("heading", { name: "Practice Hub" })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("Mock Test launches, restores mid-module on reload, and navigates cleanly", async ({
    page,
  }) => {
    await page.goto("/mock");
    await expect(page.getByRole("heading", { name: /Mock Tests/i })).toBeVisible();

    await page.getByRole("button", { name: "Start", exact: true }).first().click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Microphone ready").check();
    await dialog.getByLabel(/I won't refresh the page/i).check();
    await dialog.getByRole("button", { name: "Start", exact: true }).click();

    await expect(page).toHaveURL(/\/mock\/[a-z0-9-]+$/i);
    // Advance past section intro screen into Reading Module 1
    const continueBtn = page
      .getByRole("button", { name: /Continue|Begin|Start Reading/i })
      .first();
    await continueBtn.click();

    await expect(page.getByText(/Reading/i).first()).toBeVisible();
    const urlBeforeReload = page.url();
    await page.reload();
    await expect(page).toHaveURL(urlBeforeReload);
    await expect(page.getByText(/Reading/i).first()).toBeVisible();
  });

  test("Primary routes satisfy landmark accessibility and clean error-free render", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    for (const route of ["/", "/review", "/dashboard", "/settings", "/content-health"]) {
      await page.goto(route);
      await expect(page.locator("main#main-content")).toBeVisible();
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Skip to main content" })).toBeAttached();
    }

    await expect(
      page.getByRole("heading", { name: /Draft Generator & Review Queue/i }),
    ).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});
