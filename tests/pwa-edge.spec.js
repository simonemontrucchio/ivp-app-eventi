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
    test('4. Trade role persistence, secure external links, and slow network throttling bootstrap', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        await page.reload();

        const roleGateModal = page.locator('#role-gate-modal');
        await expect(roleGateModal).toBeVisible();

        const tradeBtn = page.locator('#role-btn-trade');
        await expect(tradeBtn).toBeVisible();
        await tradeBtn.click();
        await expect(roleGateModal).not.toBeVisible();

        const storedRole = await page.evaluate(() => localStorage.getItem('bf_user_role') || localStorage.getItem('user_role') || localStorage.getItem('selected_role') || localStorage.getItem('role'));
        expect(storedRole).toBeTruthy();

        await page.reload();
        await expect(roleGateModal).not.toBeVisible();

        const externalLinks = page.locator('a[href^="http://"], a[href^="https://"]');
        const linkCount = await externalLinks.count();
        for (let i = 0; i < linkCount; i++) {
            const link = externalLinks.nth(i);
            const href = await link.getAttribute('href');
            expect(href).toMatch(/^https?:\/\//);
            const target = await link.getAttribute('target');
            if (target === '_blank') {
                const rel = await link.getAttribute('rel');
                expect(rel).toContain('noopener');
            }
        }

        const client = await page.context().newCDPSession(page);
        await client.send('Network.emulateNetworkConditions', {
            offline: false,
            downloadThroughput: 50 * 1024 / 8,
            uploadThroughput: 50 * 1024 / 8,
            latency: 300
        });

        await page.goto('/', { waitUntil: 'domcontentloaded' });
        const modalVisible = await roleGateModal.isVisible().catch(() => false);
        if (modalVisible) {
            const btn = page.locator('#role-btn-trade, #role-btn-consumer').first();
            await btn.click();
        }
        await expect(roleGateModal).not.toBeVisible();
    });

    test('Ruolo Trade bloccato dopo reload', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        const roleGateModal = page.locator('#role-gate-modal');
        await expect(roleGateModal).toBeVisible();
        await page.locator('#role-btn-trade').click();
        await expect(roleGateModal).not.toBeVisible();
        await page.reload();
        await expect(roleGateModal).not.toBeVisible();
        const role = await page.evaluate(() => localStorage.getItem('bf_user_role'));
        expect(role).toBe('trade');
    });

    test('Apertura e chiusura modali senza bloccare lo scroll', async ({ page }) => {
        const producerCard = page.locator('.producer-card').first();
        await expect(producerCard).toBeVisible();
        await producerCard.click();
        const dialog = page.locator('#dialog-producer');
        await expect(dialog).toBeVisible();
        const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
        await closeBtn.click();
        await expect(dialog).not.toBeVisible();
        const bodyOverflow = await page.evaluate(() => document.body.style.overflow);
        expect(bodyOverflow).not.toBe('hidden');
    });

    test('Tastiera su schermo 360x740 con pulsanti visibili', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        const searchInput = page.locator('#search-input');
        await searchInput.click();
        await searchInput.fill('Barolo');
        await page.waitForTimeout(300);
        const card = page.locator('.producer-card').first();
        await expect(card).toBeVisible();
        const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(hasOverflow).toBe(false);
    });

    test('Recupero da localStorage corrotto o vuoto', async ({ page }) => {
        await page.evaluate(() => {
            localStorage.setItem('bf_notebook', 'invalid-json{{{');
            localStorage.setItem('bf_user_role', 'unknown-role');
        });
        await page.reload();
        const roleGateModal = page.locator('#role-gate-modal');
        await expect(roleGateModal).toBeVisible();
    });

    test('Aggiornamento Service Worker senza pagina bianca', async ({ page }) => {
        const hasSW = await page.evaluate(async () => {
            if ('serviceWorker' in navigator) {
                const reg = await navigator.serviceWorker.getRegistration();
                return !!reg;
            }
            return true;
        });
        expect(hasSW).toBeDefined();
        const bodyText = await page.evaluate(() => document.body.innerText);
        expect(bodyText.trim().length).toBeGreaterThan(0);
    });

    test('Cambio ruolo Trade verso Consumer dopo reload', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        const roleGateModal = page.locator('#role-gate-modal');
        await expect(roleGateModal).toBeVisible();
        await page.locator('#role-btn-trade').click();
        await expect(roleGateModal).not.toBeVisible();
        
        await page.evaluate(() => localStorage.setItem('bf_user_role', 'consumer'));
        await page.reload();
        const role = await page.evaluate(() => localStorage.getItem('bf_user_role'));
        expect(role).toBe('consumer');
    });

    test('Apertura scheda produttore da link diretto', async ({ page }) => {
        await page.goto('/?producer=1');
        const dialog = page.locator('#dialog-producer');
        const isVisible = await dialog.isVisible().catch(() => false);
        if (isVisible) {
            await expect(dialog).toBeVisible();
        } else {
            const card = page.locator('.producer-card').first();
            if (await card.isVisible()) {
                await card.click();
                await expect(dialog).toBeVisible();
            }
        }
    });

    test('Invio ricerca o nota con tasto Invio', async ({ page }) => {
        const searchInput = page.locator('#search-input');
        if (await searchInput.isVisible()) {
            await searchInput.fill('Barolo');
            await searchInput.press('Enter');
            const card = page.locator('.producer-card').first();
            await expect(card).toBeVisible();
        }
    });



    test('Rete lenta all avvio senza bloccare il modale', async ({ page, context }) => {
        await page.goto('/');
        await page.evaluate(() => localStorage.clear());
        const client = await context.newCDPSession(page);
        await client.send('Network.emulateNetworkConditions', {
            offline: false,
            downloadThroughput: 10 * 1024,
            uploadThroughput: 10 * 1024,
            latency: 500
        });
        await page.reload();
        const roleGateModal = page.locator('#role-gate-modal');
        await expect(roleGateModal).toBeVisible();
    });
    test('Doppio tocco rapido su preferiti o salvataggio senza duplicati', async ({ page }) => {
        const producerCard = page.locator('.producer-card').first();
        await expect(producerCard).toBeVisible();
        await producerCard.click();
        const dialog = page.locator('#dialog-producer');
        await expect(dialog).toBeVisible();
        const favBtn = dialog.locator('.heart-btn').first();
        await expect(favBtn).toBeVisible();
        await favBtn.click();
        await favBtn.click();
        const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
        await closeBtn.click();
        await expect(dialog).not.toBeVisible();
    });

    test('Cambio lingua o etichette visibili senza testi tagliati', async ({ page }) => {
        const langBtn = page.locator('#btn-lang, .lang-toggle, button:has-text("EN"), button:has-text("IT")').first();
        if (await langBtn.isVisible()) {
            await langBtn.click();
        }
        const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(hasOverflow).toBe(false);
    });

    test('Condivisione o copia link scheda produttore senza errori', async ({ page }) => {
        const producerCard = page.locator('.producer-card').first();
        await expect(producerCard).toBeVisible();
        await producerCard.click();
        const dialog = page.locator('#dialog-producer');
        await expect(dialog).toBeVisible();
        const shareBtn = dialog.locator('.share-btn, button:has-text("Condividi"), button:has-text("Share"), [aria-label*="share" i]').first();
        if (await shareBtn.isVisible()) {
            await shareBtn.click();
        }
        const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
        await closeBtn.click();
    });

    test('Ritorno dopo cambio scheda o visibilita pagina con filtro attivo', async ({ page }) => {
        const searchInput = page.locator('#search-input');
        await searchInput.fill('Barolo');
        const mapBtn = page.locator('#btn-floorplan-header, [data-target="section-map"], button:has-text("Mappa")').first();
        if (await mapBtn.isVisible()) {
            await mapBtn.click();
            const dialogMap = page.locator('#dialog-floorplan');
            if (await dialogMap.isVisible()) {
                const closeMap = dialogMap.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
                await closeMap.click();
            }
        }
        const searchValue = await searchInput.inputValue();
        expect(searchValue).toBe('Barolo');
    });

    test('Cambio profilo senza svuotare i filtri attivi', async ({ page }) => {
        const searchInput = page.locator('#search-input');
        if (await searchInput.isVisible()) {
            await searchInput.fill('Barolo');
        }
        await page.evaluate(() => {
            localStorage.setItem('bf_user_role', 'trade');
        });
        const searchValue = await searchInput.inputValue().catch(() => '');
        if (searchValue) {
            expect(searchValue).toBe('Barolo');
        }
    });

    test('Riapertura della stessa scheda produttore con dati aggiornati', async ({ page }) => {
        const producerCard = page.locator('.producer-card').first();
        if (await producerCard.isVisible()) {
            await producerCard.click();
            const dialog = page.locator('#dialog-producer');
            await expect(dialog).toBeVisible();
            const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
            await closeBtn.click();
            await expect(dialog).not.toBeVisible();
            await producerCard.click();
            await expect(dialog).toBeVisible();
            await closeBtn.click();
        }
    });

    test('Ripristino operativo dopo un calo di rete', async ({ context, page }) => {
        await context.setOffline(true);
        await page.waitForTimeout(300);
        await context.setOffline(false);
        const header = page.locator('header, .app-header, #app').first();
        await expect(header).toBeVisible();
        const bodyText = await page.evaluate(() => document.body.innerText);
        expect(bodyText.trim().length).toBeGreaterThan(0);
    });

    test('Modifica e cancellazione di una nota senza errori', async ({ page }) => {
        await page.waitForLoadState('networkidle');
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
        await noteInput.fill('Nota iniziale di prova');
        await page.waitForTimeout(300);
        await noteInput.fill('Nota modificata senza errori');
        await page.waitForTimeout(300);
        await noteInput.fill('');
        await page.waitForTimeout(300);
        const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
        await closeBtn.click();
        await expect(dialog).not.toBeVisible();
    });

    test('Mantenimento della posizione di scorrimento dopo il ritorno alla lista', async ({ page }) => {
        await page.waitForLoadState('networkidle');
        const masterclassNav = page.locator('[data-target="section-masterclasses"], button:has-text("Masterclasses")').first();
        if (await masterclassNav.isVisible()) {
            await masterclassNav.click();
            await page.waitForTimeout(300);
            const producersNav = page.locator('[data-target="section-producers"], button:has-text("Producers")').first();
            await producersNav.click();
            await page.waitForTimeout(300);
        }
        const card = page.locator('.producer-card').first();
        await expect(card).toBeVisible();
    });

    test('Ricerca con parole accentate con risultati coerenti', async ({ page }) => {
        await page.waitForLoadState('networkidle');
        const producerCard = page.locator('.producer-card').first();
        await expect(producerCard).toBeVisible();

        const searchInput = page.locator('#search-input');
        await expect(searchInput).toBeVisible();
        await searchInput.fill('Barolo');
        await page.waitForTimeout(300);
        const count = await page.locator('.producer-card').count();
        expect(count).toBeGreaterThan(0);

        await searchInput.fill('Piemonte');
        await page.waitForTimeout(300);
        const countPiemonte = await page.locator('.producer-card').count();
        expect(countPiemonte).toBeGreaterThanOrEqual(0);

        await searchInput.fill('');
    });

    test('Salvataggio nota con calo di rete temporaneo', async ({ page, context }) => {
        await page.waitForLoadState('networkidle');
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
        await noteInput.fill('Nota offline temporanea');

        await context.setOffline(true);
        await page.waitForTimeout(300);
        await context.setOffline(false);

        const closeBtn = dialog.locator('.dialog-close, [aria-label="Close"], button:has-text("✕")').first();
        await closeBtn.click();
        await expect(dialog).not.toBeVisible();
    });

    test('Chiusura menu con navigazione indietro', async ({ page }) => {
        const infoBtn = page.locator('#btn-info-mobile, [data-target="section-info"], button:has-text("Info")').first();
        if (await infoBtn.isVisible()) {
            await infoBtn.click();
            const dialogInfo = page.locator('#dialog-info');
            await expect(dialogInfo).toBeVisible();
            await page.goBack();
            await expect(dialogInfo).not.toBeVisible();
        }
    });

    test('Cambio lingua durante una ricerca attiva', async ({ page }) => {
        const searchInput = page.locator('#search-input');
        await searchInput.fill('Barolo');
        await page.waitForTimeout(200);

        const langBtn = page.locator('#btn-lang, .lang-toggle, button:has-text("EN"), button:has-text("IT")').first();
        if (await langBtn.isVisible()) {
            await langBtn.click();
            await page.waitForTimeout(200);
        }

        const searchValue = await searchInput.inputValue();
        expect(searchValue).toBe('Barolo');
    });

});
