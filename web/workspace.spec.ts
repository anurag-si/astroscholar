import { test, expect } from "@playwright/test";
test.use({ channel: "chrome", baseURL: "http://127.0.0.1:8000" });
test("saved papers persist and link to the source PDF", async ({ page }) => {
  await page.goto("/");
  const first = page.locator(".card").first();
  const title = await first.locator("h3").innerText();
  await first.getByLabel("Bookmark paper").click();
  await page.reload();
  await page.getByRole("button", { name: /Saved papers/ }).click();
  await expect(first.locator("h3")).toHaveText(title);
  await first.locator(".open").click();
  const pdf = page.getByRole("link", { name: /PDF/ });
  const url = await pdf.getAttribute("href");
  const result = await page.request.get(url!, {
    headers: { Range: "bytes=0-4" },
  });
  expect((await result.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("comparison retrieves both papers and restores chat after refresh", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  for (const n of [0, 1]) await page.locator(".card .open").nth(n).click();
  await page.getByRole("button", { name: "Compare (2)" }).click();
  await expect(page.locator(".actions")).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".cite").first()).toHaveAttribute(
    "href",
    /^\/api\/pdf\/\d+#page=\d+/,
  );
  const sources = await page
    .locator(".sources a")
    .evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("href")?.split("#")[0]),
    );
  expect(new Set(sources).size).toBe(2);
  await page.reload();
  await page.locator(".history button").first().click();
  await expect(page.locator(".cite").first()).toBeVisible();
});

test("mobile navigation and NASA discovery", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".card").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByLabel("Open navigation").click();
  await page.getByRole("button", { name: "Discover" }).click();
  await page.getByText("Perseverance rover", { exact: true }).click();
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 25000 });
  await page.locator(".open").first().click();
  await expect(page.getByRole("link", { name: "NASA" })).toHaveAttribute(
    "href",
    /^https:\/\/ntrs.nasa.gov\/citations\//,
  );
});
