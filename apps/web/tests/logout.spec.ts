import { expect, test, type Page } from "@playwright/test";

const password = process.env.E2E_REAL_PASSWORD ?? "IntegrationPass123!";

async function signIn(page: Page) {
  const response = await page.request.post("/api/v1/auth/login", { data: { identifier: "admin", password } });
  expect(response.ok()).toBe(true);
  return response.json();
}

async function clickLogout(page: Page) {
  await page.getByRole("button", { name: "账户菜单" }).click();
  await page.getByRole("menuitem", { name: "退出登录", exact: true }).click();
}

for (const storedToken of [null, "stale-token"]) {
  test(`logs out with ${storedToken ? "a stale" : "no"} tab CSRF token`, async ({ page }) => {
    const session = await signIn(page);
    await page.addInitScript(({ token, user }) => {
      if (sessionStorage.getItem("logout-test-initialized")) return;
      sessionStorage.setItem("logout-test-initialized", "1");
      sessionStorage.setItem("netsentinel.user", JSON.stringify(user));
      if (token) sessionStorage.setItem("netsentinel.csrf", token);
      else sessionStorage.removeItem("netsentinel.csrf");
    }, { token: storedToken, user: session.user });
    await page.goto("/");
    await clickLogout(page);
    await expect(page.getByRole("heading", { name: "登录控制台" })).toBeVisible({ timeout: 5000 });
    expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
    expect(await page.evaluate(() => sessionStorage.getItem("netsentinel.csrf"))).toBeNull();
  });
}

test("logs out after the shared session cookie changes in an open tab", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "运行总览" })).toBeVisible();
  await signIn(page);
  await clickLogout(page);
  await expect(page.getByRole("heading", { name: "登录控制台" })).toBeVisible({ timeout: 5000 });
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
});

test("shows an error and keeps the session if the server cannot log out", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.route("**/api/v1/auth/logout", (route) => route.fulfill({ status: 503, json: { detail: "OPERATION_FAILED" } }));
  await clickLogout(page);
  await expect(page.getByRole("alert").filter({ hasText: "退出登录失败" })).toBeVisible({ timeout: 5000 });
  expect((await page.request.get("/api/v1/auth/me")).ok()).toBe(true);
});
