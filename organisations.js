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

function buildMcCalendarDates(eventDate, mcTime) {
    const cleanDate = String(eventDate || '').replace(/[^0-9]/g, '');
    const datePart = cleanDate.length === 8 ? cleanDate : '20270208';
    const times = String(mcTime || '').match(/\b(\d{1,2}:\d{2})\b/g) || [];
    const pad = (t) => {
        const [h, m] = t.split(':');
        return `${h.padStart(2, '0')}${m}00`;
    };
    const startT = times[0] ? pad(times[0]) : '120000';
    const endT = times[1] ? pad(times[1]) : '130000';
    return { start: `${datePart}T${startT}`, end: `${datePart}T${endT}` };
}

export function renderMasterclasses(container, data, handlers = {}, activeFilter = 'all') {
    if (!container) return;
    container.replaceChildren();

    const masterclasses = Array.isArray(data?.masterclasses) ? data.masterclasses : [];
    const wineries = Array.isArray(data?.wineries) ? data.wineries : [];
    const eventInfo = data?.event || {};

    if (masterclasses.length === 0) {
        const empty = createEl('div', 'empty-state');
        empty.appendChild(createSvgUse('icon-list'));
        empty.appendChild(createEl('h3', '', 'No masterclasses scheduled'));
        empty.appendChild(createEl('p', '', 'Masterclass sessions will appear here once announced.'));
        container.appendChild(empty);
        return;
    }

    const matchesFilter = (mcWine) => {
        if (!activeFilter || activeFilter === 'all') return true;
        if (activeFilter === 'barolo') {
            return `${mcWine.wineName || ''} ${mcWine.denomination || ''}`.toLowerCase().includes('barolo');
        }
        if (activeFilter === 'organic') {
            return Boolean(mcWine.organic);
        }
        const entry = handlers.getEntry ? handlers.getEntry(mcWine.wineId) : null;
        if (!entry) return false;
        if (activeFilter === 'toTaste') return Boolean(entry.toTaste);
        if (activeFilter === 'tasted') return Boolean(entry.tasted);
        if (activeFilter === 'favourite') return Boolean(entry.favourite);
        if (activeFilter === 'withNotes') return String(entry.note || '').trim().length > 0;
        return true;
    };

    const fragment = document.createDocumentFragment();

    masterclasses.forEach((mc, mcIdx) => {
        const card = createEl('article', 'mc-card');
        card.style.setProperty('--stagger-idx', String(Math.min(mcIdx, 8)));

        const header = createEl('div', 'mc-header');
        const topRow = createEl('div', 'mc-header-top');
        const timeRoom = [mc.time, mc.room].filter(Boolean).join(' • ');
        topRow.appendChild(createEl('div', 'mc-time', timeRoom || 'Masterclass'));

        const calActions = createEl('div', 'mc-cal-actions');

        const icsBtn = createEl('button', 'btn-outline-gold small mc-cal-btn');
        icsBtn.type = 'button';
        icsBtn.appendChild(createSvgUse('icon-calendar', 'btn-icon'));
        icsBtn.appendChild(createEl('span', '', '.ics'));
        icsBtn.addEventListener('click', () => {
            const { start, end } = buildMcCalendarDates(eventInfo.date, mc.time);
            const loc = [mc.room, eventInfo.venue].filter(Boolean).join(', ');
            const ics = [
                'BEGIN:VCALENDAR',
                'VERSION:2.0',
                'BEGIN:VEVENT',
                `DTSTART:${start}`,
                `DTEND:${end}`,
                `SUMMARY:${mc.title || 'Masterclass'}`,
                `DESCRIPTION:${mc.speaker ? `Speaker: ${mc.speaker}` : ''}`,
                `LOCATION:${loc}`,
                'END:VEVENT',
                'END:VCALENDAR'
            ].join('\r\n');
            const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${(mc.title || 'masterclass').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
            a.click();
            URL.revokeObjectURL(url);
        });

        const { start, end } = buildMcCalendarDates(eventInfo.date, mc.time);
        const gcalParams = new URLSearchParams({
            action: 'TEMPLATE',
            text: mc.title || 'Masterclass',
            dates: `${start}/${end}`,
            details: mc.speaker ? `Speaker: ${mc.speaker}` : '',
            location: [mc.room, eventInfo.venue].filter(Boolean).join(', ')
        });
        const gcalLink = createEl('a', 'btn-outline-gold small mc-cal-btn');
        gcalLink.href = `https://calendar.google.com/calendar/render?${gcalParams.toString()}`;
        gcalLink.target = '_blank';
        gcalLink.rel = 'noopener noreferrer';
        gcalLink.appendChild(createSvgUse('icon-calendar', 'btn-icon'));
        gcalLink.appendChild(createEl('span', '', 'Google'));

        calActions.appendChild(icsBtn);
        calActions.appendChild(gcalLink);
        topRow.appendChild(calActions);
        header.appendChild(topRow);

        header.appendChild(createEl('h3', 'mc-title', mc.title || 'Masterclass'));
        if (mc.speaker) header.appendChild(createEl('div', 'mc-speaker', mc.speaker));
        if (mc.target) header.appendChild(createEl('div', 'mc-target', mc.target));
        card.appendChild(header);

        const wines = [...(mc.wines || [])]
            .filter(matchesFilter)
            .sort((a, b) => (a.servingOrder ?? 999) - (b.servingOrder ?? 999));

        const winesList = createEl('div', 'mc-wines-list');

        if (wines.length === 0) {
            winesList.appendChild(createEl('p', 'mc-empty-filter', 'No wines match the selected filter in this session.'));
        } else {
            wines.forEach((mcWine, idx) => {
                const matchedWinery = wineries.find((w) => w.id === mcWine.wineryId) || {
                    id: mcWine.wineryId || 'mc',
                    name: mcWine.wineryName || '',
                    table: '-'
                };

                if (handlers.createWineCard) {
                    const wineObj = {
                        id: mcWine.wineId,
                        name: mcWine.wineName || '',
                        vintage: mcWine.vintage || '',
                        color: mcWine.color || 'red',
                        style: mcWine.style || 'Still',
                        denomination: mcWine.denomination || '',
                        organic: Boolean(mcWine.organic),
                        servingOrder: mcWine.servingOrder ?? (idx + 1),
                        hideTableLabel: true,
                        technicalSheet: mcWine.technicalSheet || ''
                    };
                    const wineCard = handlers.createWineCard(wineObj, matchedWinery, true, (ev) => {
                        if (matchedWinery.id && matchedWinery.id !== 'mc' && handlers.onOpenWinery) {
                            handlers.onOpenWinery(matchedWinery, mcWine.wineName, ev, 'masterclass');
                        }
                    });
                    wineCard.style.setProperty('--stagger-idx', String(Math.min(idx, 8)));
                    winesList.appendChild(wineCard);
                }
            });
        }

        card.appendChild(winesList);
        fragment.appendChild(card);
    });

    container.appendChild(fragment);
}

function normalizeBaseUrl(base) {
    const trimmed = String(base || '').trim();
    if (!trimmed) return '';
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function resolvePartnerLogoUrl(rawLogoUrl, eventInfo = {}) {
    const raw = String(rawLogoUrl || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) {
        return safeUrl(raw, '');
    }
    if (/^assets\//i.test(raw)) {
        return raw;
    }
    const cleanFile = raw.replace(/^\/+/, '');
    const candidateBase =
        normalizeBaseUrl(eventInfo?.partnerLogoBaseUrl) ||
        normalizeBaseUrl(eventInfo?.logoBaseUrl) ||
        'assets/logos/';
    const resolved = safeUrl(`${candidateBase}${cleanFile}`, '');
    return resolved || `assets/logos/${cleanFile}`;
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
            const card = createEl('article', 'partner-card');

            const header = createEl('div', 'partner-header');
            const cleanLogo = resolvePartnerLogoUrl(partner.logoUrl, data?.event);
            const rawFileName = String(partner.logoUrl || '').trim().split('/').pop().split('?')[0];
            const localFallback = rawFileName ? safeUrl(`assets/logos/${rawFileName}`, '') : '';

            if (cleanLogo) {
                const logo = document.createElement('img');
                logo.className = 'partner-logo';
                logo.src = cleanLogo;
                logo.alt = `${partner.name || 'Partner'} logo`;
                logo.loading = 'lazy';
                logo.decoding = 'async';
                logo.onerror = () => {
                    if (!logo.dataset.fallbackTried && localFallback && logo.getAttribute('src') !== localFallback) {
                        logo.dataset.fallbackTried = '1';
                        logo.src = localFallback;
                        return;
                    }
                    logo.classList.add('is-hidden');
                };
                header.appendChild(logo);
            }

            const headerText = createEl('div', 'partner-header-text');
            headerText.appendChild(createEl('h4', 'partner-name', partner.name || ''));

            const siteUrl = safeUrl(partner.website, '');
            if (siteUrl) {
                const link = createEl('a', 'partner-website-link', 'Website ↗');
                link.href = siteUrl;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                headerText.appendChild(link);
            }

            header.appendChild(headerText);
            card.appendChild(header);

            const descText = String(partner.description || '').trim();
            if (descText) {
                const details = createEl('details', 'bio-accordion');
                details.appendChild(createEl('summary', '', 'About'));
                details.appendChild(createEl('p', 'mp-bio-body', descText));
                card.appendChild(details);
            }

            fragment.appendChild(card);
        });
    });

    container.appendChild(fragment);
}