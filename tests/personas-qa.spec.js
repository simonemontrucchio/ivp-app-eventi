import { test, expect } from '@playwright/test';

test.describe('Barolo & Friends PWA - QA Personas', () => {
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

    test('COPIONE 1 — Visitatore frettoloso (Onboarding & Navigazione rapida)', async ({ page }) => {
        const consoleErrors = [];
        page.on('console', msg => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });

        const checkOverflow = async () => {
            const hasOverflow = await page.evaluate(() => {
                return document.documentElement.scrollWidth > document.documentElement.clientWidth;
            });
            expect(hasOverflow, 'Horizontal overflow detected').toBeFalsy();
        };

        await checkOverflow();
        await expect(page.locator('#section-producers')).toBeVisible();

        const producerCard = page.locator('.producer-card, article.producer-card').first();
        await expect(producerCard).toBeVisible();
        await producerCard.click();

        const producerDialog = page.locator('#dialog-producer');
        await expect(producerDialog).toBeVisible();

        const closeBtn = producerDialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
        await expect(closeBtn).toBeVisible();
        await closeBtn.click();
        await expect(producerDialog).not.toBeVisible();

        await checkOverflow();
        expect(consoleErrors).toEqual([]);
    });

    test('COPIONE 2 — Buyer / Degustatore (Ricerca, Like e Persistenza Notebook)', async ({ page }) => {
        const searchInput = page.locator('#search-input');
        await searchInput.fill('Barolo');

        const producerCard = page.locator('.producer-card').first();
        await expect(producerCard).toBeVisible();
        await producerCard.click();

        const dialog = page.locator('#dialog-producer');
        await expect(dialog).toBeVisible();

        const favBtn = dialog.locator('.heart-btn').first();
        await expect(favBtn).toBeVisible();
        await favBtn.click();

        const noteToggle = dialog.locator('.note-toggle-btn').first();
        await expect(noteToggle).toBeVisible();
        await noteToggle.click();

        const noteInput = dialog.locator('textarea, input[type="text"]').first();
        await expect(noteInput).toBeVisible();
        await noteInput.fill('Ottimo vino strutturato, tannini eleganti.');

        const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕"), button:has-text("Close")').first();
        await expect(closeBtn).toBeVisible();
        await closeBtn.click();
        await expect(dialog).not.toBeVisible();

        const notebookBadge = page.locator('#count-notebook').first();
        await expect(notebookBadge).toBeVisible();
        const badgeText = await notebookBadge.textContent();
        expect(Number(badgeText)).toBeGreaterThan(0);

        await page.reload();

        const reloadedNotebookBadge = page.locator('#count-notebook').first();
        await expect(reloadedNotebookBadge).toBeVisible();
        const reloadedBadgeText = await reloadedNotebookBadge.textContent();
        expect(Number(reloadedBadgeText)).toBeGreaterThan(0);
    });

    test('COPIONE 3 — Utente in fiera che cerca stand e info (Mappa, Masterclass e Biglietti)', async ({ page }) => {
        const infoBtn = page.locator('#btn-info-mobile');
        await expect(infoBtn).toBeVisible();
        await infoBtn.click();

        const dialogInfo = page.locator('#dialog-info');
        await expect(dialogInfo).toBeVisible();

        const ticketLinks = dialogInfo.locator('a[href*="http"], a[href*="ticket"]');
        const count = await ticketLinks.count();
        expect(count).toBeGreaterThan(0);
        for (let i = 0; i < count; i++) {
            const href = await ticketLinks.nth(i).getAttribute('href');
            expect(href).toBeTruthy();
        }

        const closeInfo = dialogInfo.locator('.dialog-close, [aria-label="Close"], button:has-text("✕"), button:has-text("Close")').first();
        await expect(closeInfo).toBeVisible();
        await closeInfo.click();
        await expect(dialogInfo).not.toBeVisible();

        const floorplanBtn = page.locator('#btn-floorplan-header, [data-target="section-map"]').first();
        await expect(floorplanBtn).toBeVisible();
        await floorplanBtn.click();

        const dialogMap = page.locator('#dialog-floorplan');
        await expect(dialogMap).toBeVisible();

        const closeMap = dialogMap.locator('.dialog-close, [aria-label="Close"], button:has-text("✕"), button:has-text("Close")').first();
        await expect(closeMap).toBeVisible();
        await closeMap.click();
        await expect(dialogMap).not.toBeVisible();
    });

    test('COPIONE 4 — Stress & Edge Cases ("Utente maldestro")', async ({ page }) => {
        const searchInput = page.locator('#search-input');
        await searchInput.click();
        await searchInput.fill('zzzzzznonexistent');

        const hasOverflow = await page.evaluate(() => {
            return document.documentElement.scrollWidth > document.documentElement.clientWidth;
        });
        expect(hasOverflow).toBeFalsy();

        await searchInput.fill('');
        const producerCard = page.locator('.producer-card').first();
        await expect(producerCard).toBeVisible();
        await producerCard.click();

        const dialog = page.locator('#dialog-producer');
        await expect(dialog).toBeVisible();

        const noteToggle = dialog.locator('.note-toggle-btn').first();
        await expect(noteToggle).toBeVisible();
        await noteToggle.click();

        const noteInput = dialog.locator('textarea').first();
        await expect(noteInput).toBeVisible();
        await noteInput.fill("Test note with 'quotes', 🍷 emoji, and <script>alert('xss')</script>");
        await page.keyboard.press('Tab');

        const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕"), button:has-text("Close")').first();
        await expect(closeBtn).toBeVisible();
        await closeBtn.click();
        await expect(dialog).not.toBeVisible();

        const isBodyLocked = await page.evaluate(() => {
            return document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden';
        });
        expect(isBodyLocked).toBeFalsy();
    });

    test('COPIONE 5 — Cambio profilo Trade <-> Consumer e coerenza contatori/localStorage dopo reload', async ({ page }) => {
        const roleLabelBefore = page.locator('#footer-role-label');
        await expect(roleLabelBefore).toBeVisible();

        const changeRoleBtn = page.locator('#btn-change-role');
        await expect(changeRoleBtn).toBeVisible();
        await changeRoleBtn.click();

        const roleGateModal = page.locator('#role-gate-modal');
        await expect(roleGateModal).toBeVisible();

        const tradeBtn = page.locator('#role-btn-trade');
        await expect(tradeBtn).toBeVisible();
        await tradeBtn.click();
        await expect(roleGateModal).not.toBeVisible();

        const storedRole = await page.evaluate(() => localStorage.getItem('bf_user_role'));
        expect(storedRole).toBe('trade');

        await page.reload();

        const reloadedStoredRole = await page.evaluate(() => localStorage.getItem('bf_user_role'));
        expect(reloadedStoredRole).toBe('trade');

        const roleLabelAfter = page.locator('#footer-role-label');
        await expect(roleLabelAfter).toBeVisible();
        const roleText = await roleLabelAfter.textContent();
        expect(roleText).toContain('Trade');
    });
});

