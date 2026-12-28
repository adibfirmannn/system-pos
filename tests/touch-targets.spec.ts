import { test, expect, Page } from '@playwright/test';

/**
 * Tombol sentuh minimal 48px (target tablet Android).
 *
 * Tes ini login ke Supabase dev sungguhan (hanya membaca, tidak menulis data), lalu membuka setiap
 * tab di lebar 768px dan 1280px dan memastikan semua elemen yang bisa diketuk minimal 48×48px.
 * Akun bisa diganti lewat env E2E_USER / E2E_PASSWORD (default: akun seed Kasir).
 */

const USER = process.env.E2E_USER || 'kasir@fenina.com';
const PASSWORD = process.env.E2E_PASSWORD || 'kasirpassword';
const MIN = 48;

const VIEWPORTS = [
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

async function login(page: Page) {
  await page.goto('/');
  await page.locator('#login-email').fill(USER);
  await page.locator('#login-password').fill(PASSWORD);
  await page.locator('#login-submit-btn').click();
  await expect(page.locator('aside nav')).toBeVisible({ timeout: 30_000 });
}

/** Elemen yang bisa diketuk, terlihat, dan lebih kecil dari 48px. Checkbox/radio dikecualikan. */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [role=button]'));
    return nodes
      .filter((el) => {
        if (el instanceof HTMLInputElement && ['checkbox', 'radio', 'hidden', 'file'].includes(el.type)) return false;
        if (el.closest('[aria-hidden="true"]')) return false;
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || style.visibility === 'hidden' || style.display === 'none') return false;
        return r.height < min - 0.5 || r.width < min - 0.5;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        const label = (el.innerText || el.getAttribute('aria-label') || (el as HTMLInputElement).placeholder || el.title || el.tagName)
          .trim().replace(/\s+/g, ' ').slice(0, 40);
        return `${Math.round(r.width)}x${Math.round(r.height)} ${el.tagName.toLowerCase()} "${label}"`;
      });
  }, MIN);
}

for (const vp of VIEWPORTS) {
  test(`semua tombol minimal 48px di ${vp.width}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    await login(page);

    const problems: string[] = [];
    const tabCount = await page.locator('aside nav button').count();
    for (let i = 0; i < tabCount; i++) {
      const tab = page.locator('aside nav button').nth(i);
      const name = (await tab.getAttribute('aria-label')) || (await tab.innerText()).trim();
      await tab.click();
      await page.waitForTimeout(800);
      for (const item of await smallTargets(page)) problems.push(`[${name}] ${item}`);
    }

    const unique = [...new Set(problems)];
    expect(unique, `Elemen di bawah ${MIN}px:\n${unique.join('\n')}`).toEqual([]);
  });
}
