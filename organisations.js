function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
}

function createSvgUse(iconId, className) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    if (className) svg.setAttribute('class', className);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#${iconId}`);
    svg.appendChild(use);
    return svg;
}

function safeUrl(url, fallback = '#') {
    if (!url || typeof url !== 'string') return fallback;
    const trimmed = url.trim();
    if (/^(https?:\/\/|assets\/)/i.test(trimmed)) {
        return trimmed;
    }
    return fallback;
}

export function renderMasterclasses(container, data, handlers = {}) {
    if (!container) return;
    container.replaceChildren();

    const masterclasses = Array.isArray(data?.masterclasses) ? data.masterclasses : [];
    const wineries = Array.isArray(data?.wineries) ? data.wineries : [];

    if (masterclasses.length === 0) {
        const empty = createEl('div', 'empty-state');
        empty.appendChild(createSvgUse('icon-list'));
        empty.appendChild(createEl('h3', '', 'No masterclasses scheduled'));
        empty.appendChild(createEl('p', '', 'Masterclass sessions will appear here once announced.'));
        container.appendChild(empty);
        return;
    }

    const fragment = document.createDocumentFragment();

    masterclasses.forEach((mc) => {
        const card = createEl('article', 'mc-card');

        const header = createEl('div', 'mc-header');
        const timeRoom = [mc.time, mc.room].filter(Boolean).join(' • ');
        if (timeRoom) header.appendChild(createEl('div', 'mc-time', timeRoom));
        header.appendChild(createEl('h3', 'mc-title', mc.title || 'Masterclass'));
        if (mc.speaker) header.appendChild(createEl('div', 'mc-speaker', mc.speaker));
        if (mc.target) header.appendChild(createEl('div', 'mc-target', mc.target));
        card.appendChild(header);

        const wines = [...(mc.wines || [])].sort(
            (a, b) => (a.servingOrder ?? 999) - (b.servingOrder ?? 999)
        );

        wines.forEach((mcWine) => {
            const row = createEl('div', 'mc-wine-row');

            const info = createEl('div', 'mc-wine-info');
            const orderPrefix = mcWine.servingOrder != null ? `${mcWine.servingOrder}. ` : '';
            const vintageSuffix = mcWine.vintage ? ` (${mcWine.vintage})` : '';
            info.appendChild(createEl('strong', '', `${orderPrefix}${mcWine.wineName || ''}${vintageSuffix}`));
            info.appendChild(createEl('span', '', mcWine.wineryName || ''));

            const matchedWinery = wineries.find((w) => w.id === mcWine.wineryId);
            if (matchedWinery && handlers.onOpenWinery) {
                info.style.cursor = 'pointer';
                info.addEventListener('click', () => handlers.onOpenWinery(matchedWinery));
            }
            row.appendChild(info);

            if (mcWine.wineId && handlers.getEntry && handlers.onToggleFavourite) {
                const isFav = Boolean(handlers.getEntry(mcWine.wineId).favourite);
                const heartBtn = createEl('button', `mc-heart-btn${isFav ? ' active' : ''}`);
                heartBtn.type = 'button';
                heartBtn.setAttribute('aria-label', 'Toggle favourite');
                heartBtn.setAttribute('aria-pressed', String(isFav));
                heartBtn.appendChild(createSvgUse('icon-heart'));
                heartBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const nextFav = !Boolean(handlers.getEntry(mcWine.wineId).favourite);
                    if (handlers.onToggleFavourite(mcWine.wineId, nextFav)) {
                        heartBtn.classList.toggle('active', nextFav);
                        heartBtn.setAttribute('aria-pressed', String(nextFav));
                    }
                });
                row.appendChild(heartBtn);
            }

            card.appendChild(row);
        });

        fragment.appendChild(card);
    });

    container.appendChild(fragment);
}

export function renderPartnerSections(container, data) {
    if (!container) return;
    container.replaceChildren();

    const sections = Array.isArray(data?.partnerSections) ? data.partnerSections : [];
    if (sections.length === 0) {
        const empty = createEl('div', 'empty-state');
        empty.appendChild(createSvgUse('icon-info'));
        empty.appendChild(createEl('h3', '', 'No partners listed'));
        empty.appendChild(createEl('p', '', 'Event partners and sponsors will appear here.'));
        container.appendChild(empty);
        return;
    }

    const fragment = document.createDocumentFragment();

    sections.forEach((section) => {
        if (section.title) {
            fragment.appendChild(createEl('h3', 'partner-section-title', section.title));
        }

        (section.items || []).forEach((partner) => {
            const card = createEl('article', 'mc-card partner-card');

            const top = createEl('div', 'partner-top');
            const logo = document.createElement('img');
            logo.className = 'partner-logo';
            logo.src = safeUrl(partner.logoUrl, 'assets/icon-192.png');
            logo.alt = `${partner.name || 'Partner'} logo`;
            logo.loading = 'lazy';
            logo.onerror = () => { logo.src = 'assets/icon-192.png'; };
            top.appendChild(logo);

            const textWrap = createEl('div', 'partner-info');
            textWrap.appendChild(createEl('h4', 'partner-name', partner.name || ''));
            if (partner.description) {
                textWrap.appendChild(createEl('p', 'partner-desc', partner.description));
            }

            const siteUrl = safeUrl(partner.website, '');
            if (siteUrl) {
                const link = createEl('a', 'partner-link', siteUrl.replace(/^https?:\/\//, ''));
                link.href = siteUrl;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                textWrap.appendChild(link);
            }

            top.appendChild(textWrap);
            card.appendChild(top);
            fragment.appendChild(card);
        });
    });

    container.appendChild(fragment);
}