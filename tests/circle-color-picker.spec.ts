import "./sample-data";
import { expect, test } from "@playwright/test";

// The "Colour mark" picker in the Add a circle pop-up shows each colour's ring
// next to its name, and the chosen colour is what the form sends.

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.5.${process.pid % 250}.${++visitor}` });

test("colour mark picker shows a ring beside every colour and sends the choice", async ({ page }) => {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "admin@weallcanada.local", password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);

  await page.goto("/stewards/circles");
  await page.getByRole("button", { name: "Add a circle" }).click();
  const dialog = page.locator("#add-circle-dialog");

  const button = dialog.locator("[data-color-button]");
  await expect(button).toBeVisible();
  await expect(button.locator(".weall-circle")).toHaveCount(1);

  await button.click();
  // Only the colour list's options (the pop-up also has a parent circle drop-down since Roadmap 4.6).
  const options = dialog.locator("[data-color-list]").getByRole("option");
  const count = await options.count();
  expect(count).toBeGreaterThan(1);
  for (let i = 0; i < count; i++) {
    await expect(options.nth(i).locator(".weall-circle svg")).toHaveCount(1);
  }

  // Pick the second colour with the mouse.
  const second = options.nth(1);
  const name = (await second.innerText()).trim();
  const expected = await second.getAttribute("data-value");
  await second.click();
  await expect(dialog.getByRole("listbox")).toBeHidden();
  await expect(button).toContainText(name);

  const sent = await page.evaluate(() =>
    new FormData(document.querySelector<HTMLFormElement>("#add-circle-form")!).get("colorToken"),
  );
  expect(sent).toBe(expected);

  // Escape closes the list but leaves the pop-up open.
  await button.click();
  await page.keyboard.press("Escape");
  await expect(dialog.getByRole("listbox")).toBeHidden();
  await expect(dialog).toBeVisible();
});
