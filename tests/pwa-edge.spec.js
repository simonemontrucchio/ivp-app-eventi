import { test, expect } from '@playwright/test';

test.describe('Barolo & Friends PWA - Edge Cases & PWA', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/');
        
        const roleGateModal = page.locator('#role-gate-modal');
        await expect(roleGateModal).toBeVisible();
        const consumerBtn = page.locator('#role-btn-consumer');
        await expect(consumerBtn).toBeVisible();
        await consumerBtn.click();
        await expect(roleGateModal).not.toBeVisible();
    });

    test('1. Rotazione/resize mobile (390x844 <-> 844x390) senza overflow orizzontale', async ({ page }) => {
        const checkOverflow = async () => {
            const hasOverflow = await page.evaluate(() => {
                return document.documentElement.scrollWidth > document.documentElement.clientWidth;
            });
            expect(hasOverflow, 'Horizontal overflow detected').toBeFalsy();
        };

        await checkOverflow();

        await page.setViewportSize({ width: 844, height: 390 });
        await page.waitForTimeout(300);
        await checkOverflow();

        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(300);
        await checkOverflow();
    });

    test('2. Simulazione offline / reload con Service Worker', async ({ context, page }) => {
        await page.waitForLoadState('networkidle');

        await context.setOffline(true);
        await page.reload();

        const header = page.locator('header, .app-header, #app').first();
        await expect(header).toBeVisible();

        const bodyText = await page.evaluate(() => document.body.innerText);
        expect(bodyText.trim().length).toBeGreaterThan(0);
    });

    test('3. Verifica attributi/link biglietti o stato vuoto coerente', async ({ page }) => {
        const infoBtn = page.locator('#btn-info-mobile');
        await expect(infoBtn).toBeVisible();
        await infoBtn.click();

        const dialogInfo = page.locator('#dialog-info');
        await expect(dialogInfo).toBeVisible();

        const ticketLinks = dialogInfo.locator('a[href*="http"], a[href*="ticket"], a[href*="eventbrite"], a[href*="vivaticket"]');
        const count = await ticketLinks.count();
        if (count > 0) {
            for (let i = 0; i < count; i++) {
                const href = await ticketLinks.nth(i).getAttribute('href');
                expect(href).toBeTruthy();
            }
        } else {
            const emptyState = dialogInfo.locator('.empty-state, p, div').filter({ hasText: /bigliett|ticket|disponibil/i }).first();
            await expect(emptyState).toBeVisible();
        }

        const closeInfo = dialogInfo.locator('.dialog-close, [aria-label="Close"], button:has-text("✕"), button:has-text("Close")').first();
        await expect(closeInfo).toBeVisible();
        await closeInfo.click();
        await expect(dialogInfo).not.toBeVisible();
    });
});
