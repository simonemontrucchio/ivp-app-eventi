import { buildIndex, search } from './catalogue-search.js';
import {
    MAX_NOTE_LENGTH,
    NOTEBOOK_FILTERS,
    loadNotebook,
    getWineEntry,
    updateWineEntry,
    countSavedWines,
    getNotebookCounts,
    collectSavedItems,
    buildExportMailto
} from './notebook-core.js';
import { renderMasterclasses, renderPartnerSections, resolvePartnerLogoUrl } from './organisations.js';
import {
    initAnalytics,
    trackEvent,
    buildProducerSlug,
    buildWineSlug,
    getUserRole,
    setUserRole
} from './analytics.js';

const GOOGLE_SHEET_API_URL = 'https://script.google.com/macros/s/AKfycbwvFIdO-0r4QqO31GNfflJVvX7H704cJS20x513IPT_LbUGPxpvjiK5X0s-xMliOVTd/exec';
const BATCH_SIZE = 12;
const APP_VERSION = 'v6.5.7';
const EVENT_DATA_CACHE_PREFIX = 'bf_event_data_cache_v1_';

const state = {
    data: null,
    activeSection: 'section-producers',
    indexedWineries: [],
    filteredWineries: [],
    renderedCount: 0,
    observer: null,
    notebook: loadNotebook(),
    notebookFilter: 'all',
    mcFilter: 'all',
    filters: {
        query: '',
        barolo: false,
        organic: false,
        seeking: false,
        sort: 'table'
    }
};

const dom = {
    eventTitle: document.getElementById('event-title'),
    eventDateCity: document.getElementById('event-date-city'),
    mainCounter: document.getElementById('main-counter'),
    producerList: document.getElementById('producer-list'),
    searchInput: document.getElementById('search-input'),
    filterBarolo: document.getElementById('filter-barolo'),
    filterBio: document.getElementById('filter-bio'),
    filterSeeking: document.getElementById('filter-seeking'),
    sortSelect: document.getElementById('sort-select'),
    btnReset: document.getElementById('btn-reset'),
    backToTop: document.getElementById('back-to-top'),
    dialogProducer: document.getElementById('dialog-producer'),
    dialogInfo: document.getElementById('dialog-info'),
    dialogMap: document.getElementById('dialog-floorplan'),
    floorPlanImg: document.getElementById('floor-plan-img'),
    notebookFilters: document.getElementById('notebook-filters'),
    notebookList: document.getElementById('notebook-list'),
    notebookActions: document.getElementById('notebook-actions'),
    exportNotesBtn: document.getElementById('export-notes'),
    countNotebookMobile: document.getElementById('count-notebook'),
    countNotebookDesktop: document.getElementById('count-notebook-desktop'),
    toast: document.getElementById('app-toast')
};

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
    if (/^(https?:\/\/|mailto:|tel:|assets\/)/i.test(trimmed)) {
        return trimmed;
    }
    return fallback;
}

function getInitials(name) {
    const words = String(name || '')
        .trim()
        .split(/\s+/)
        .filter((w) => w && !['&', 'di', 'del', 'della', 'dei', 'e'].includes(w.toLowerCase()));
    if (words.length === 0) return 'BF';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
}

function extractLogoAccentColor(imgEl, cardEl) {
    const FALLBACK_GOLD_RGB = '184, 142, 74';
    if (!cardEl) return;
    if (!imgEl || !imgEl.complete || imgEl.naturalWidth === 0) {
        cardEl.style.setProperty('--logo-glow-rgb', FALLBACK_GOLD_RGB);
        return;
    }

    try {
        const canvas = document.createElement('canvas');
        canvas.width = 8;
        canvas.height = 8;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
            cardEl.style.setProperty('--logo-glow-rgb', FALLBACK_GOLD_RGB);
            return;
        }
        ctx.drawImage(imgEl, 0, 0, 8, 8);
        const { data } = ctx.getImageData(0, 0, 8, 8);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const a = data[i + 3];
            if (a < 100) continue;
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            if (maxC - minC < 28) continue;
            rSum += r;
            gSum += g;
            bSum += b;
            count++;
        }

        if (count > 0) {
            cardEl.style.setProperty(
                '--logo-glow-rgb',
                `${Math.round(rSum / count)}, ${Math.round(gSum / count)}, ${Math.round(bSum / count)}`
            );
        } else {
            cardEl.style.setProperty('--logo-glow-rgb', FALLBACK_GOLD_RGB);
        }
    } catch {
        cardEl.style.setProperty('--logo-glow-rgb', FALLBACK_GOLD_RGB);
    }
}
function createLogoElement(logoUrl, name, className, cardEl = null) {
    const cleanUrl = safeUrl(logoUrl, '');
    if (!cleanUrl) {
        if (cardEl) cardEl.style.setProperty('--logo-glow-rgb', '184, 142, 74');
        return createEl('span', `${className} logo-monogram`, getInitials(name));
    }
    const img = document.createElement('img');
    img.className = className;
    if (/^https?:\/\//i.test(cleanUrl)) {
        try {
            if (new URL(cleanUrl).origin === location.origin) {
                img.crossOrigin = 'anonymous';
            }
        } catch {
            // URL esterno senza CORS gestito in fallback
        }
    }
    img.src = cleanUrl;
    img.alt = `${name || 'Producer'} logo`;
    img.loading = 'lazy';
    img.onload = () => {
        if (cardEl) extractLogoAccentColor(img, cardEl);
    };
    img.onerror = () => {
        if (cardEl) cardEl.style.setProperty('--logo-glow-rgb', '184, 142, 74');
        img.replaceWith(createEl('span', `${className} logo-monogram`, getInitials(name)));
    };
    return img;
}

function showToast(message) {
    if (!dom.toast) return;
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
        dom.toast.classList.remove('is-visible');
    }, 3500);
}

function revealCardsWithStagger(containerEl, scrollRoot = null) {
    if (!containerEl) return;
    if (containerEl._revealObserver) {
        containerEl._revealObserver.disconnect();
    }

    const cards = Array.from(
        containerEl.querySelectorAll('.producer-card:not(.is-revealed), .wine-item:not(.is-revealed), .mc-card:not(.is-revealed)')
    );
    if (cards.length === 0) return;

    const rootBottom = scrollRoot
        ? scrollRoot.getBoundingClientRect().bottom - 80
        : (window.innerHeight || 800) - 80;

    const immediate = [];
    const deferred = [];

    cards.forEach((card) => {
        const rect = card.getBoundingClientRect();
        const isVisibleNow = rect.top < rootBottom && (rect.width > 0 || rect.height > 0);
        if (isVisibleNow && immediate.length < 4) {
            immediate.push(card);
        } else {
            deferred.push(card);
        }
    });

    if (immediate.length > 0) {
        immediate.forEach((card, idx) => {
            card.style.setProperty('--stagger-idx', String(idx));
        });
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                immediate.forEach((card) => card.classList.add('is-revealed'));
            });
        });
    }

    if (deferred.length > 0 && 'IntersectionObserver' in window) {
        const obs = new IntersectionObserver((entries) => {
            const visibleEntries = entries.filter((entry) => entry.isIntersecting);
            if (visibleEntries.length === 0) return;
            visibleEntries.forEach((entry, idx) => {
                const target = entry.target;
                target.style.setProperty('--stagger-idx', String(Math.min(idx, 3)));
                requestAnimationFrame(() => {
                    target.classList.add('is-revealed');
                });
                obs.unobserve(target);
            });
        }, {
            root: scrollRoot,
            rootMargin: '0px 0px -80px 0px',
            threshold: 0.15
        });

        deferred.forEach((card) => obs.observe(card));
        containerEl._revealObserver = obs;
    } else if (deferred.length > 0) {
        deferred.forEach((card) => card.classList.add('is-revealed'));
    }
}

function formatMarketStatus(winery) {
    if (winery.marketStatus === 'Imported') {
        return winery.importerName ? `Imported by ${winery.importerName}` : 'Imported';
    }
    if (winery.marketStatus === 'Seeking') {
        return 'Seeking Importer';
    }
    return winery.importerName || winery.marketStatus || '';
}

function sortWineries(list, sortKey) {
    const copy = [...list];
    if (sortKey === 'az') {
        copy.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (sortKey === 'city') {
        copy.sort((a, b) => (a.city || '').localeCompare(b.city || '') || (a.table ?? 999) - (b.table ?? 999));
    } else {
        copy.sort((a, b) => (a.table ?? 999) - (b.table ?? 999));
    }
    return copy;
}

function updateNotebookBadges() {
    const count = countSavedWines(state.notebook);
    [dom.countNotebookMobile, dom.countNotebookDesktop].forEach((badge) => {
        if (!badge) return;
        badge.textContent = String(count);
        badge.classList.toggle('is-hidden', count === 0);
    });
    if (state.activeSection === 'section-notebook') {
        updateCounter('section-notebook');
    }
}

function handleNotebookPatch(wineId, patch, onUpdated) {
    const res = updateWineEntry(state.notebook, wineId, patch);
    if (!res.ok) {
        if (res.error === 'QUOTA_EXCEEDED') {
            showToast('Storage full! Please export your tasting notes via email.');
        } else {
            showToast('Unable to save note on this device.');
        }
        return false;
    }
    state.notebook = res.notebook;
    updateNotebookBadges();
    if (onUpdated) onUpdated();
    return true;
}

function formatNotebookTimestamp(ts) {
    if (!ts) return '';
    try {
        return new Intl.DateTimeFormat('en-GB', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit'
        }).format(new Date(ts));
    } catch {
        return '';
    }
}

function createWineCard(wine, winery, showProducerHeader = false, onProducerClick = null, notebookMeta = null) {
    const entry = getWineEntry(state.notebook, wine.id);
    const item = createEl('div', 'wine-item');
    item.dataset.wineColor = (wine.color || 'red').toLowerCase();
    if (wine.organic) item.dataset.organic = 'true';

    const wineSlug = buildWineSlug(winery?.name, wine.name);
    const contextExtra = notebookMeta?.sourceType || (wine.hideTableLabel ? 'masterclass' : 'desk');

    const syncCardGlowClasses = () => {
        const cur = getWineEntry(state.notebook, wine.id);
        item.classList.toggle('is-liked', Boolean(cur.favourite));
        item.classList.toggle('has-taste-status', Boolean(cur.toTaste || cur.tasted));
        item.classList.toggle('has-note', cur.note.trim().length > 0);
    };
    syncCardGlowClasses();

    const scheduleSecondaryViewsRefresh = (delayMs) => {
        if (state.activeSection === 'section-notebook') {
            clearTimeout(item._nbTimer);
            item._nbTimer = setTimeout(() => renderNotebook(), delayMs);
        } else {
            renderNotebook();
        }
        if (state.activeSection === 'section-masterclasses' && state.mcFilter !== 'all') {
            clearTimeout(item._mcTimer);
            item._mcTimer = setTimeout(() => renderMasterclassesView(), delayMs);
        }
    };

    if (notebookMeta) {
        const badgeRow = createEl('div', 'notebook-meta-row');
        const hasValidTable = winery?.table != null && winery.table !== '' && winery.table !== '-';
        const isMc = notebookMeta.sourceType === 'masterclass' || !hasValidTable;
        const sourceLabel = isMc
            ? `Masterclass${notebookMeta.sourceType === 'masterclass' && wine.servingOrder != null ? ` • #${wine.servingOrder}` : ''}`
            : `Table ${winery.table}`;
        badgeRow.appendChild(createEl('span', `notebook-source-badge ${isMc ? 'is-masterclass' : 'is-desk'}`, sourceLabel));

        const formattedTime = formatNotebookTimestamp(notebookMeta.updatedAt);
        if (formattedTime) {
            badgeRow.appendChild(createEl('span', 'notebook-timestamp', formattedTime));
        }
        item.appendChild(badgeRow);
    }

    if (showProducerHeader && winery) {
        const headerRow = createEl('div', 'wine-card-top-meta');
        if (!notebookMeta && wine.servingOrder != null) {
            headerRow.appendChild(createEl('span', 'wine-order-badge', `#${wine.servingOrder}`));
        }
        const tableLabel = !notebookMeta && !wine.hideTableLabel && winery.table != null && winery.table !== '' && winery.table !== '-'
            ? ` • Table ${winery.table}`
            : '';
        const canOpen = Boolean(onProducerClick && winery.id && winery.id !== 'mc');
        const prodLine = createEl(
            'div',
            `wine-producer-label${canOpen ? ' is-clickable' : ''}`,
            `${winery.name}${tableLabel}${canOpen ? ' →' : ''}`
        );
        if (canOpen) {
            prodLine.addEventListener('click', (e) => onProducerClick(e));
        }
        headerRow.appendChild(prodLine);
        item.appendChild(headerRow);
    }

    const titleRow = createEl('div', 'wine-title-row');
    const nameEl = createEl('div', 'wine-name', wine.name);
    if (onProducerClick && winery?.id && winery.id !== 'mc') {
        nameEl.style.cursor = 'pointer';
        nameEl.addEventListener('click', (e) => onProducerClick(e));
    }
    titleRow.appendChild(nameEl);

    const heartBtn = createEl('button', `heart-btn${entry.favourite ? ' active' : ''}`);
    heartBtn.type = 'button';
    heartBtn.setAttribute('aria-label', 'Toggle favourite');
    heartBtn.setAttribute('aria-pressed', String(entry.favourite));
    heartBtn.appendChild(createSvgUse('icon-heart'));
    heartBtn.addEventListener('click', () => {
        const nextFav = !getWineEntry(state.notebook, wine.id).favourite;
        if (handleNotebookPatch(wine.id, { favourite: nextFav })) {
            trackEvent('wine_favourite', wineSlug, nextFav ? 1 : -1, contextExtra);
            heartBtn.classList.toggle('active', nextFav);
            heartBtn.setAttribute('aria-pressed', String(nextFav));
            syncCardGlowClasses();
            if (nextFav) {
                heartBtn.classList.remove('is-popping');
                void heartBtn.offsetWidth;
                heartBtn.classList.add('is-popping');
                clearTimeout(heartBtn._popTimer);
                heartBtn._popTimer = setTimeout(() => {
                    heartBtn.classList.remove('is-popping');
                }, 700);
            } else {
                heartBtn.classList.remove('is-popping');
            }
            scheduleSecondaryViewsRefresh(nextFav ? 650 : 220);
        }
    });
    titleRow.appendChild(heartBtn);
    item.appendChild(titleRow);

    const meta = createEl('div', 'wine-meta');
    meta.appendChild(createEl('span', `wine-type-badge ${wine.color || 'red'}`));
    const parts = [wine.denomination, wine.vintage, wine.style].filter(Boolean);
    meta.appendChild(createEl('span', '', parts.join(' • ')));
    if (wine.organic) {
        const orgWrap = createEl('span', 'wine-organic-tag');
        orgWrap.appendChild(createSvgUse('icon-grape', 'grape-icon'));
        orgWrap.appendChild(createEl('span', '', 'Organic'));
        meta.appendChild(orgWrap);
    }
    item.appendChild(meta);

    const safeTechSheet = safeUrl(wine.technicalSheet, '');
    if (safeTechSheet && /^https:\/\//i.test(safeTechSheet)) {
        const techLink = createEl('a', 'mc-tech-sheet-link', 'Technical sheet ↗');
        techLink.href = safeTechSheet;
        techLink.target = '_blank';
        techLink.rel = 'noopener noreferrer';
        techLink.addEventListener('click', () => {
            trackEvent('pdf_open', wineSlug, 1, 'technical_sheet');
        });
        item.appendChild(techLink);
    }

    const statusRow = createEl('div', `wine-status-pills${entry.toTaste || entry.tasted ? ' has-active' : ''}`);
    const pairGroup = createEl('div', 'taste-pair-group');
    const pillButtons = {};

    const syncPillUI = () => {
        const current = getWineEntry(state.notebook, wine.id);
        statusRow.classList.toggle('has-active', Boolean(current.toTaste || current.tasted));
        Object.entries(pillButtons).forEach(([k, b]) => {
            const isActive = Boolean(current[k]);
            b.classList.toggle('active', isActive);
            b.setAttribute('aria-pressed', String(isActive));
        });
    };

    const createStatusPill = (key, otherKey, label, iconId, extraClass) => {
        const active = Boolean(getWineEntry(state.notebook, wine.id)[key]);
        const btn = createEl('button', `status-pill ${extraClass}${active ? ' active' : ''}`);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(active));
        btn.appendChild(createSvgUse(iconId, 'pill-icon'));
        btn.appendChild(createEl('span', '', label));
        btn.addEventListener('click', () => {
            const prevState = getWineEntry(state.notebook, wine.id);
            const nextVal = !prevState[key];
            const wasOtherActive = Boolean(prevState[otherKey]);
            const patch = nextVal ? { [key]: true, [otherKey]: false } : { [key]: false };
            if (handleNotebookPatch(wine.id, patch)) {
                const actionName = key === 'toTaste' ? 'wine_totaste' : 'wine_tasted';
                const otherAction = otherKey === 'toTaste' ? 'wine_totaste' : 'wine_tasted';
                trackEvent(actionName, wineSlug, nextVal ? 1 : -1, contextExtra);
                if (nextVal && wasOtherActive) {
                    trackEvent(otherAction, wineSlug, -1, contextExtra);
                }

                syncPillUI();
                syncCardGlowClasses();
                if (nextVal) {
                    btn.classList.remove('is-popping');
                    void btn.offsetWidth;
                    btn.classList.add('is-popping');
                    clearTimeout(btn._popTimer);
                    btn._popTimer = setTimeout(() => {
                        btn.classList.remove('is-popping');
                    }, 600);
                } else {
                    btn.classList.remove('is-popping');
                }
                scheduleSecondaryViewsRefresh(nextVal ? 580 : 180);
            }
        });
        pillButtons[key] = btn;
        return btn;
    };

    pairGroup.appendChild(createStatusPill('toTaste', 'tasted', 'To taste', 'icon-glass-full', 'pill-to-taste'));
    pairGroup.appendChild(createStatusPill('tasted', 'toTaste', 'Tasted', 'icon-glass-empty', 'pill-tasted'));
    statusRow.appendChild(pairGroup);

    const hasNote = entry.note.trim().length > 0;
    const noteToggleBtn = createEl(
        'button',
        `status-pill note-toggle-btn${hasNote ? ' has-note' : ''}`,
        hasNote ? 'Note ✓' : '+ Note'
    );
    noteToggleBtn.type = 'button';
    noteToggleBtn.setAttribute('aria-expanded', String(hasNote));
    statusRow.appendChild(noteToggleBtn);
    item.appendChild(statusRow);

    const noteWrap = createEl('div', `wine-note-wrap${hasNote ? '' : ' is-hidden'}`);
    const textarea = document.createElement('textarea');
    textarea.className = 'wine-note-input';
    textarea.placeholder = 'Write your tasting notes...';
    textarea.maxLength = MAX_NOTE_LENGTH;
    textarea.value = entry.note;

    const charCounter = createEl('div', 'note-char-count', `${entry.note.length}/${MAX_NOTE_LENGTH}`);

    const syncNoteBtnLabel = (isOpen) => {
        const hasVal = textarea.value.trim().length > 0;
        noteToggleBtn.textContent = isOpen ? '− Close' : (hasVal ? 'Note ✓' : '+ Note');
        noteToggleBtn.classList.toggle('has-note', hasVal);
    };

    noteToggleBtn.addEventListener('click', () => {
        const isHidden = noteWrap.classList.toggle('is-hidden');
        noteToggleBtn.setAttribute('aria-expanded', String(!isHidden));
        syncNoteBtnLabel(!isHidden);
        if (!isHidden) textarea.focus();
    });

    let hadSavedNote = hasNote;
    let noteTimer;
    textarea.addEventListener('input', () => {
        const val = textarea.value.slice(0, MAX_NOTE_LENGTH);
        if (textarea.value !== val) textarea.value = val;
        charCounter.textContent = `${val.length}/${MAX_NOTE_LENGTH}`;
        syncNoteBtnLabel(true);

        clearTimeout(noteTimer);
        noteTimer = setTimeout(() => {
            if (handleNotebookPatch(wine.id, { note: val })) {
                const nowHasNote = val.trim().length > 0;
                if (nowHasNote !== hadSavedNote) {
                    trackEvent('wine_note', wineSlug, nowHasNote ? 1 : -1, contextExtra);
                    hadSavedNote = nowHasNote;
                }
                syncCardGlowClasses();
                scheduleSecondaryViewsRefresh(120);
            }
        }, 250);
    });

    noteWrap.appendChild(textarea);
    noteWrap.appendChild(charCounter);
    item.appendChild(noteWrap);

    return item;
}

function createProducerCard(winery, batchIdx = 0) {
    const card = createEl('article', 'producer-card');
    card.style.setProperty('--stagger-idx', String(Math.min(batchIdx, 8)));
    if (winery.marketStatus === 'Seeking') {
        card.dataset.status = 'seeking';
    }
    if (winery.organic) {
        card.dataset.organic = 'true';
    }
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.addEventListener('click', (e) => openProducerDialog(winery, '', e, 'home_list'));
    card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openProducerDialog(winery, '', e, 'home_list');
        }
    });

    const top = createEl('div', 'card-top');
    top.appendChild(createEl('span', 'card-region', `${winery.city || ''}${winery.region ? `, ${winery.region}` : ''}`));
    const tableWrap = createEl('span', 'card-table', 'Table ');
    tableWrap.appendChild(createEl('strong', '', winery.table ?? '-'));
    top.appendChild(tableWrap);
    card.appendChild(top);

    const titleRow = createEl('div', 'card-title-row');
    titleRow.appendChild(createLogoElement(winery.logoUrl, winery.name, 'grid-logo', card));
    titleRow.appendChild(createEl('h3', 'card-title', winery.name));
    card.appendChild(titleRow);

    const statusText = formatMarketStatus(winery);
    if (statusText) {
        const statusWrap = createEl('div', 'card-status');
        const statusClass = winery.marketStatus === 'Imported'
            ? ' is-imported'
            : (winery.marketStatus === 'Seeking' ? ' is-seeking' : '');
        statusWrap.appendChild(createEl('span', `status-badge${statusClass}`, statusText));
        card.appendChild(statusWrap);
    }

    const bottom = createEl('div', 'card-bottom');
    const wineCount = Array.isArray(winery.wines) ? winery.wines.length : 0;
    const leftMeta = createEl('span', 'card-bottom-meta');
    leftMeta.appendChild(createEl('span', '', `${wineCount} ${wineCount === 1 ? 'wine' : 'wines'}`));
    if (winery.organic) {
        const orgBadge = createEl('span', 'card-organic-tag');
        orgBadge.appendChild(createSvgUse('icon-grape', 'grape-icon'));
        orgBadge.appendChild(createEl('span', '', 'Organic'));
        leftMeta.appendChild(orgBadge);
    }
    bottom.appendChild(leftMeta);
    bottom.appendChild(createEl('span', 'view-link', 'View wines →'));
    card.appendChild(bottom);

    return card;
}

function renderNextBatch() {
    const existingSentinel = document.getElementById('lazy-sentinel');
    if (existingSentinel) existingSentinel.remove();

    const slice = state.filteredWineries.slice(state.renderedCount, state.renderedCount + BATCH_SIZE);
    const fragment = document.createDocumentFragment();

    slice.forEach((winery, idx) => {
        fragment.appendChild(createProducerCard(winery, idx));
    });

    dom.producerList.appendChild(fragment);
    state.renderedCount += slice.length;
    revealCardsWithStagger(dom.producerList);

    if (state.renderedCount < state.filteredWineries.length) {
        const sentinel = createEl('div', 'lazy-sentinel');
        sentinel.id = 'lazy-sentinel';
        dom.producerList.appendChild(sentinel);
        state.observer?.observe(sentinel);
    }
}

function renderProducerGrid() {
    if (state.observer) state.observer.disconnect();
    dom.producerList.replaceChildren();
    state.renderedCount = 0;

    if (state.filteredWineries.length === 0) {
        const empty = createEl('div', 'empty-state');
        empty.appendChild(createSvgUse('icon-search'));
        empty.appendChild(createEl('h3', '', 'No producers found'));
        empty.appendChild(createEl('p', '', 'Try adjusting your search terms or resetting the active filters.'));
        dom.producerList.appendChild(empty);
        return;
    }

    state.observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            renderNextBatch();
        }
    }, { rootMargin: '200px' });

    renderNextBatch();
}

function applyFiltersAndRender() {
    const matched = search(state.indexedWineries, state.filters.query, {
        barolo: state.filters.barolo,
        organic: state.filters.organic,
        seeking: state.filters.seeking
    });

    state.filteredWineries = sortWineries(matched, state.filters.sort);
    if (state.activeSection === 'section-producers') {
        updateCounter('section-producers');
    }
    renderProducerGrid();
}

function updateCounter(sectionId = state.activeSection) {
    if (!dom.mainCounter) return;

    if (sectionId === 'section-notebook') {
        dom.mainCounter.classList.add('is-hidden');
        return;
    }

    dom.mainCounter.classList.remove('is-hidden');

    if (sectionId === 'section-masterclasses') {
        const mcs = Array.isArray(state.data?.masterclasses) ? state.data.masterclasses : [];
        const mcWines = mcs.reduce((sum, mc) => sum + (Array.isArray(mc.wines) ? mc.wines.length : 0), 0);
        dom.mainCounter.textContent = `${mcs.length} ${mcs.length === 1 ? 'masterclass' : 'masterclasses'} • ${mcWines} ${mcWines === 1 ? 'wine' : 'wines'}`;
        return;
    }

    if (sectionId === 'section-partners') {
        dom.mainCounter.textContent = 'Official partners & sponsors';
        return;
    }

    const totalWineries = state.filteredWineries.length;
    const totalWines = state.filteredWineries.reduce(
        (sum, w) => sum + (Array.isArray(w.wines) ? w.wines.length : 0),
        0
    );
    dom.mainCounter.textContent = `${totalWineries} ${totalWineries === 1 ? 'producer' : 'producers'} • ${totalWines} ${totalWines === 1 ? 'wine' : 'wines'}`;
}

function openProducerDialog(winery, highlightWineName = '', triggerEvent = null, sourceContext = 'home_list') {
    const logo = document.getElementById('mp-logo');
    const logoFallback = document.getElementById('mp-logo-fallback');
    const sheetHeader = dom.dialogProducer?.querySelector('.sheet-header');
    const sheetBody = dom.dialogProducer?.querySelector('.sheet-body');
    const cleanLogo = safeUrl(winery.logoUrl, '');
    const prodSlug = buildProducerSlug(winery.name);
    const validSource = ['home_list', 'masterclass', 'notebook'].includes(sourceContext) ? sourceContext : 'home_list';

    trackEvent('producer_open', prodSlug, 1, validSource);

    if (cleanLogo) {
        logo.src = cleanLogo;
        logo.alt = `${winery.name || 'Producer'} logo`;
        logo.classList.remove('is-hidden');
        logoFallback?.classList.add('is-hidden');
        sheetHeader?.style.setProperty('--logo-glow-url', `url("${cleanLogo}")`);
        logo.onerror = () => {
            logo.classList.add('is-hidden');
            sheetHeader?.style.removeProperty('--logo-glow-url');
            if (logoFallback) {
                logoFallback.textContent = getInitials(winery.name);
                logoFallback.classList.remove('is-hidden');
            }
        };
    } else {
        logo.classList.add('is-hidden');
        sheetHeader?.style.removeProperty('--logo-glow-url');
        if (logoFallback) {
            logoFallback.textContent = getInitials(winery.name);
            logoFallback.classList.remove('is-hidden');
        }
    }

    document.getElementById('mp-name').textContent = winery.name || '';
    document.getElementById('mp-desk').textContent = winery.table ?? '-';
    document.getElementById('mp-region').textContent = `${winery.city || ''}${winery.region ? `, ${winery.region}` : ''}`;

    const prodEl = document.getElementById('mp-production');
    if (prodEl) {
        const prodText = String(winery.production || '').trim();
        prodEl.textContent = prodText;
        prodEl.classList.toggle('is-hidden', !prodText);
    }

    const bioAccordion = document.getElementById('mp-bio-accordion');
    const bioTextEl = document.getElementById('mp-bio-text');
    if (bioAccordion && bioTextEl) {
        const storyText = String(winery.bio || '').trim();
        bioTextEl.textContent = storyText;
        bioAccordion.open = false;
        bioAccordion.classList.toggle('is-hidden', !storyText);
    }

    const modalStatus = formatMarketStatus(winery);
    const statusBadge = document.getElementById('mp-status-badge');
    if (modalStatus) {
        document.getElementById('mp-market-status').textContent = modalStatus;
        statusBadge.className = `status-badge${winery.marketStatus === 'Imported' ? ' is-imported' : (winery.marketStatus === 'Seeking' ? ' is-seeking' : '')}`;
    } else {
        statusBadge.className = 'status-badge is-hidden';
    }

    const iconsRight = document.getElementById('mp-icons-right');
    iconsRight.replaceChildren();
    const hospitalityIcons = {
        accommodation: 'icon-bed',
        restaurant: 'icon-restaurant',
        vineyard: 'icon-vineyard',
        pool: 'icon-pool'
    };
    (winery.hospitality || []).forEach((item) => {
        const iconId = hospitalityIcons[item];
        if (!iconId) return;
        const badge = createEl('span', 'eno-icon');
        badge.title = item;
        badge.appendChild(createSvgUse(iconId));
        iconsRight.appendChild(badge);
    });

    const contactName = document.getElementById('mp-contact-name');
    const contactRole = document.getElementById('mp-contact-role');
    const websiteLink = document.getElementById('mp-website');
    const emailLink = document.getElementById('mp-email');

    contactName.textContent = winery.contact?.name || 'Producer Team';
    contactRole.textContent = winery.contact?.role || '';

    const safeSite = safeUrl(winery.website, '');
    if (safeSite) {
        websiteLink.href = safeSite;
        websiteLink.textContent = safeSite.replace(/^https?:\/\//, '');
        websiteLink.classList.remove('is-hidden');
        websiteLink.onclick = () => trackEvent('external_link', prodSlug, 1, 'website');
    } else {
        websiteLink.classList.add('is-hidden');
        websiteLink.onclick = null;
    }

    if (winery.contact?.email) {
        emailLink.href = `mailto:${winery.contact.email}`;
        emailLink.classList.remove('is-hidden');
        emailLink.onclick = () => trackEvent('external_link', prodSlug, 1, 'email');
    } else {
        emailLink.classList.add('is-hidden');
        emailLink.onclick = null;
    }

    const winesWrap = document.getElementById('mp-wines');
    winesWrap.replaceChildren();
    (winery.wines || []).forEach((wine) => {
        winesWrap.appendChild(createWineCard(wine, winery, false));
    });

    openDialogSmooth(dom.dialogProducer, triggerEvent);
    requestAnimationFrame(() => {
        revealCardsWithStagger(winesWrap, sheetBody || null);
    });

    if (highlightWineName) {
        const targetNorm = highlightWineName.toLowerCase().trim();
        const cards = winesWrap.querySelectorAll('.wine-item');
        for (const card of cards) {
            const title = card.querySelector('.wine-name')?.textContent?.toLowerCase() || '';
            if (title.includes(targetNorm) || targetNorm.includes(title)) {
                card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                card.classList.add('is-highlighted');
                setTimeout(() => card.classList.remove('is-highlighted'), 1600);
                break;
            }
        }
    }
}

function renderNotebookFilters() {
    if (!dom.notebookFilters) return;
    dom.notebookFilters.replaceChildren();

    const counts = state.data
        ? getNotebookCounts(state.data, state.notebook)
        : { all: 0, toTaste: 0, tasted: 0, favourite: 0, withNotes: 0, producers: 0 };

    NOTEBOOK_FILTERS.forEach((f) => {
        const btn = createEl('button', `filter-btn${state.notebookFilter === f.id ? ' active' : ''}`);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(state.notebookFilter === f.id));
        if (f.icon) {
            btn.appendChild(createSvgUse(f.icon, 'filter-icon'));
        }
        btn.appendChild(createEl('span', '', `${f.label} · ${counts[f.id] ?? 0}`));
        btn.addEventListener('click', () => {
            state.notebookFilter = f.id;
            trackEvent('filter_use', `notebook_${f.id}`, 1, 'notebook');
            renderNotebookFilters();
            renderNotebook();
        });
        dom.notebookFilters.appendChild(btn);
    });
}


function renderNotebook() {
    if (!dom.notebookList || !state.data) return;
    const isConsumer = getUserRole() === 'consumer';
    const effectiveData = isConsumer ? { ...state.data, masterclasses: [] } : state.data;

    renderNotebookFilters();
    const items = collectSavedItems(effectiveData, state.notebook, state.notebookFilter);

    dom.notebookList.replaceChildren();
    dom.notebookActions?.classList.toggle('is-hidden', items.length === 0);

    if (items.length === 0) {
        const empty = createEl('div', 'empty-state');
        empty.appendChild(createSvgUse('icon-heart'));
        empty.appendChild(createEl('h3', '', 'No saved wines yet'));
        empty.appendChild(createEl('p', '', 'Tap the heart, mark To taste / Tasted, or write a note on any wine to see it here.'));
        dom.notebookList.appendChild(empty);
        return;
    }

    const fragment = document.createDocumentFragment();
    let lastWineryId = null;

    items.forEach(({ winery, wine, entry, sourceType, masterclassTitle }) => {
        if (state.notebookFilter === 'producers' && winery.id !== lastWineryId) {
            const hasTable = winery.table != null && winery.table !== '' && winery.table !== '-';
            const groupLabel = hasTable ? `${winery.name} — Table ${winery.table}` : winery.name;
            fragment.appendChild(createEl('h3', 'notebook-producer-group', groupLabel));
            lastWineryId = winery.id;
        }
        fragment.appendChild(
            createWineCard(
                wine,
                winery,
                state.notebookFilter !== 'producers',
                (ev) => openProducerDialog(winery, wine.name, ev, 'notebook'),
                { sourceType, masterclassTitle, updatedAt: entry.updatedAt }
            )
        );
    });

    dom.notebookList.appendChild(fragment);
    revealCardsWithStagger(dom.notebookList);
}

function updateBottomNavIndicator(targetId = state.activeSection) {
    const bottomNav = document.querySelector('.bottom-nav');
    if (!bottomNav) return;
    const isConsumer = getUserRole() === 'consumer';
    const order = isConsumer
        ? ['section-producers', 'section-notebook']
        : ['section-producers', 'section-masterclasses', 'section-notebook'];
    const idx = Math.max(0, order.indexOf(targetId));
    bottomNav.classList.toggle('is-consumer', isConsumer);
    bottomNav.style.setProperty('--active-idx', String(idx));
}

function hydrateRoleGateContent(eventInfo) {
    const eventMetaEl = document.getElementById('role-gate-event-meta');
    const tradeHours = document.getElementById('role-trade-hours');
    const consumerHours = document.getElementById('role-consumer-hours');

    if (eventMetaEl) {
        const metaText = [eventInfo?.city, eventInfo?.dateLabel].filter(Boolean).join(', ');
        eventMetaEl.textContent = metaText;
        eventMetaEl.classList.toggle('is-hidden', !metaText);
    }
    if (tradeHours) {
        const tHours = String(eventInfo?.hours?.trade || '').trim();
        tradeHours.textContent = tHours;
        tradeHours.classList.toggle('is-hidden', !tHours);
    }
    if (consumerHours) {
        const cHours = String(eventInfo?.hours?.consumers || '').trim();
        consumerHours.textContent = cHours;
        consumerHours.classList.toggle('is-hidden', !cHours);
    }
}

function applyRoleGuardrails(role) {
    const isConsumer = role === 'consumer';
    document.querySelectorAll('[data-target="section-masterclasses"]').forEach((btn) => {
        btn.classList.toggle('is-hidden', isConsumer);
    });

    const mcSection = document.getElementById('section-masterclasses');
    if (isConsumer && mcSection) {
        mcSection.classList.remove('active');
    }

    const roleLabel = document.getElementById('footer-role-label');
    if (roleLabel) {
        roleLabel.textContent = role === 'trade'
            ? 'Profile: Trade'
            : (role === 'consumer' ? 'Profile: Consumer' : 'Profile: Not selected');
    }

    if (isConsumer && (state.activeSection === 'section-masterclasses' || window.location.hash.includes('masterclass'))) {
        state.activeSection = 'section-producers';
        if (window.location.hash.includes('masterclass')) {
            history.replaceState(null, '', window.location.pathname + window.location.search);
        }
        document.querySelectorAll('.nav-item, .nav-item-desktop').forEach((b) => {
            b.classList.toggle('active', b.dataset.target === 'section-producers');
        });
        document.querySelectorAll('.page-section').forEach((sec) => {
            sec.classList.toggle('active', sec.id === 'section-producers');
        });
        updateCounter('section-producers');
    }

    updateBottomNavIndicator(state.activeSection);
    if (state.data) {
        renderMasterclassesView();
        renderNotebook();
    }
}

let roleGateSavedScrollY = 0;
let isRoleGateScrollLocked = false;

function handleRoleGateTouchMove(e) {
    if (!e.target || !e.target.closest('.role-gate-card')) {
        e.preventDefault();
    }
}

function lockRoleGateScroll() {
    if (isRoleGateScrollLocked) return;
    isRoleGateScrollLocked = true;
    roleGateSavedScrollY = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add('is-role-gate-open');
    document.body.classList.add('is-role-gate-open');
    document.body.style.top = `-${roleGateSavedScrollY}px`;
    document.addEventListener('touchmove', handleRoleGateTouchMove, { passive: false });
}

function unlockRoleGateScroll() {
    if (!isRoleGateScrollLocked) return;
    isRoleGateScrollLocked = false;
    document.removeEventListener('touchmove', handleRoleGateTouchMove);
    document.documentElement.classList.remove('is-role-gate-open');
    document.body.classList.remove('is-role-gate-open');
    document.body.style.top = '';
    window.scrollTo(0, roleGateSavedScrollY);
}

function openRoleGateModal(onRoleSelected = null) {
    const modal = document.getElementById('role-gate-modal');
    const tradeBtn = document.getElementById('role-btn-trade');
    const consumerBtn = document.getElementById('role-btn-consumer');
    if (!modal || !tradeBtn || !consumerBtn) return;

    hydrateRoleGateContent(state.data?.event || {});
    lockRoleGateScroll();
    modal.classList.remove('is-hidden');

    const handleChoice = (chosenRole) => {
        const prevRole = getUserRole();
        setUserRole(chosenRole);
        modal.classList.add('is-hidden');
        unlockRoleGateScroll();
        applyRoleGuardrails(chosenRole);
        if (prevRole && prevRole !== chosenRole) {
            trackEvent('role_change', chosenRole, 1, prevRole);
        }
        if (onRoleSelected) onRoleSelected(chosenRole);
    };

    tradeBtn.onclick = () => handleChoice('trade');
    consumerBtn.onclick = () => handleChoice('consumer');
}


function setupNavigation() {
    const navButtons = document.querySelectorAll('.nav-item, .nav-item-desktop');
    const sections = document.querySelectorAll('.page-section');

    const switchTab = (targetId) => {
        const safeTarget = getUserRole() === 'consumer' && targetId === 'section-masterclasses'
            ? 'section-producers'
            : targetId;
        state.activeSection = safeTarget;
        navButtons.forEach((b) => b.classList.toggle('active', b.dataset.target === safeTarget));
        sections.forEach((sec) => sec.classList.toggle('active', sec.id === safeTarget));
        updateBottomNavIndicator(safeTarget);
        if (safeTarget === 'section-producers') revealCardsWithStagger(dom.producerList);
        if (safeTarget === 'section-notebook') renderNotebook();
        if (safeTarget === 'section-masterclasses') renderMasterclassesView();
        updateCounter(safeTarget);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    navButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetId = btn.dataset.target;
            if (!targetId || btn.classList.contains('active')) return;
            if (getUserRole() === 'consumer' && targetId === 'section-masterclasses') return;

            updateBottomNavIndicator(targetId);

            if (document.startViewTransition) {
                document.startViewTransition(() => switchTab(targetId));
            } else {
                switchTab(targetId);
            }
        });
    });

    window.addEventListener('hashchange', () => {
        if (getUserRole() === 'consumer' && window.location.hash.includes('masterclass')) {
            switchTab('section-producers');
        }
    });
}

function buildEventCalendarDates(eventInfo) {
    let datePart = '';
    const rawDate = String(eventInfo?.date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        datePart = rawDate.replace(/-/g, '');
    } else if (rawDate || eventInfo?.dateLabel) {
        const parsed = new Date(rawDate || eventInfo.dateLabel);
        if (!Number.isNaN(parsed.getTime())) {
            const y = parsed.getFullYear();
            const m = String(parsed.getMonth() + 1).padStart(2, '0');
            const d = String(parsed.getDate()).padStart(2, '0');
            datePart = `${y}${m}${d}`;
        }
    }
    if (!datePart) datePart = '20270208';

    const allTimes = `${eventInfo?.hours?.trade || ''} ${eventInfo?.hours?.consumers || ''}`
        .match(/\b(\d{1,2}:\d{2})\b/g) || [];
    const padTime = (t) => {
        const [h, m] = t.split(':');
        return `${h.padStart(2, '0')}${m}00`;
    };
    const startT = allTimes[0] ? padTime(allTimes[0]) : '110000';
    const endT = allTimes[allTimes.length - 1] ? padTime(allTimes[allTimes.length - 1]) : '190000';
    return { start: `${datePart}T${startT}`, end: `${datePart}T${endT}` };
}

function openDialogSmooth(dialogEl, triggerEvent = null) {
    if (!dialogEl) return;
    const sheet = dialogEl.querySelector('.dialog-sheet');
    if (sheet) {
        sheet.style.setProperty('--origin-x', '50%');
        sheet.style.setProperty('--origin-y', '50%');
    }
    if (!dialogEl.open) dialogEl.showModal();

    if (sheet && triggerEvent) {
        const sheetRect = sheet.getBoundingClientRect();
        let tapX = triggerEvent.clientX;
        let tapY = triggerEvent.clientY;
        if (!tapX && !tapY && triggerEvent.currentTarget?.getBoundingClientRect) {
            const r = triggerEvent.currentTarget.getBoundingClientRect();
            tapX = r.left + r.width / 2;
            tapY = r.top + r.height / 2;
        }
        if (tapX && tapY && sheetRect.width > 0 && sheetRect.height > 0) {
            const ox = Math.max(0, Math.min(100, ((tapX - sheetRect.left) / sheetRect.width) * 100));
            const oy = Math.max(0, Math.min(100, ((tapY - sheetRect.top) / sheetRect.height) * 100));
            sheet.style.setProperty('--origin-x', `${Math.round(ox)}%`);
            sheet.style.setProperty('--origin-y', `${Math.round(oy)}%`);
        }
    }
}

function closeDialogSmooth(dialogEl) {
    if (!dialogEl || !dialogEl.open || dialogEl.classList.contains('is-closing')) return;
    dialogEl.classList.add('is-closing');
    setTimeout(() => {
        dialogEl.classList.remove('is-closing');
        if (dialogEl.open) dialogEl.close();
    }, 400);
}

function setupDialogs() {
    const dialogPartners = document.getElementById('dialog-partners');

    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const dialog = document.getElementById(btn.dataset.closeDialog);
            closeDialogSmooth(dialog);
        });
    });

    [dom.dialogProducer, dom.dialogInfo, dom.dialogMap, dialogPartners].forEach((dialog) => {
        if (!dialog) return;
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog) closeDialogSmooth(dialog);
        });
        dialog.addEventListener('cancel', (e) => {
            e.preventDefault();
            closeDialogSmooth(dialog);
        });
    });

    document.getElementById('btn-info-desktop')?.addEventListener('click', (e) => openDialogSmooth(dom.dialogInfo, e));
    document.getElementById('btn-info-mobile')?.addEventListener('click', (e) => openDialogSmooth(dom.dialogInfo, e));
    document.getElementById('btn-open-partners-desktop')?.addEventListener('click', (e) => openDialogSmooth(dialogPartners, e));
    document.getElementById('btn-open-partners-header')?.addEventListener('click', (e) => openDialogSmooth(dialogPartners, e));
    document.getElementById('btn-open-partners-footer')?.addEventListener('click', (e) => openDialogSmooth(dialogPartners, e));
    document.getElementById('btn-floorplan-header')?.addEventListener('click', (e) => {
        trackEvent('floorplan_open', 'floorplan', 1, 'header');
        openDialogSmooth(dom.dialogMap, e);
    });
    document.getElementById('btn-open-map')?.addEventListener('click', (e) => {
        trackEvent('floorplan_open', 'floorplan', 1, 'info_modal');
        dom.dialogInfo.close();
        openDialogSmooth(dom.dialogMap, e);
    });

    document.getElementById('btn-calendar-ics')?.addEventListener('click', () => {
        const ev = state.data?.event || {};
        const fullTitle = ev.city && !String(ev.title || '').toLowerCase().includes(String(ev.city).toLowerCase())
            ? `${ev.title} ${ev.city}`.trim()
            : (ev.title || 'Barolo & Friends');
        const { start, end } = buildEventCalendarDates(ev);
        const ics = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'BEGIN:VEVENT',
            `DTSTART:${start}`,
            `DTEND:${end}`,
            `SUMMARY:${fullTitle}`,
            `LOCATION:${ev.venue || ''}`,
            'END:VEVENT',
            'END:VCALENDAR'
        ].join('\r\n');
        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fullTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
        a.click();
        URL.revokeObjectURL(url);
    });

    let mapZoom = 1;
    const applyMapZoom = (nextZoom) => {
        mapZoom = Math.min(3, Math.max(1, nextZoom));
        if (dom.floorPlanImg) {
            dom.floorPlanImg.style.width = `${Math.round(mapZoom * 100)}%`;
        }
        const resetBtn = document.getElementById('map-zoom-reset');
        if (resetBtn) resetBtn.textContent = `${Math.round(mapZoom * 100)}%`;
    };

    document.getElementById('map-zoom-in')?.addEventListener('click', () => applyMapZoom(mapZoom + 0.6));
    document.getElementById('map-zoom-out')?.addEventListener('click', () => applyMapZoom(mapZoom - 0.6));
    document.getElementById('map-zoom-reset')?.addEventListener('click', () => applyMapZoom(1));
    dom.floorPlanImg?.addEventListener('dblclick', () => applyMapZoom(mapZoom > 1 ? 1 : 2.2));
}

function renderMasterclassesView() {
    if (!state.data) return;
    const mcContainer = document.getElementById('masterclass-list');
    if (getUserRole() === 'consumer') {
        mcContainer?.replaceChildren();
        return;
    }
    renderMasterclasses(
        mcContainer,
        state.data,
        {
            onOpenWinery: openProducerDialog,
            createWineCard,
            getEntry: (wineId) => getWineEntry(state.notebook, wineId)
        },
        state.mcFilter
    );
    revealCardsWithStagger(mcContainer);
}

function setupControls() {
    dom.searchInput?.addEventListener('input', (e) => {
        state.filters.query = e.target.value;
        applyFiltersAndRender();
    });

    const toggleFilter = (btn, key) => {
        btn?.addEventListener('click', () => {
            state.filters[key] = !state.filters[key];
            btn.classList.toggle('active', state.filters[key]);
            btn.setAttribute('aria-pressed', String(state.filters[key]));
            if (state.filters[key]) {
                trackEvent('filter_use', key, 1, 'producers');
            }
            applyFiltersAndRender();
        });
    };

    toggleFilter(dom.filterBarolo, 'barolo');
    toggleFilter(dom.filterBio, 'organic');
    toggleFilter(dom.filterSeeking, 'seeking');

    const mcFilterBtns = document.querySelectorAll('#masterclass-filters [data-mc-filter]');
    mcFilterBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            state.mcFilter = btn.dataset.mcFilter || 'all';
            mcFilterBtns.forEach((b) => {
                const isActive = b === btn;
                b.classList.toggle('active', isActive);
                b.setAttribute('aria-pressed', String(isActive));
            });
            trackEvent('filter_use', `mc_${state.mcFilter}`, 1, 'masterclass');
            renderMasterclassesView();
        });
    });

    dom.sortSelect?.addEventListener('change', (e) => {
        state.filters.sort = e.target.value;
        applyFiltersAndRender();
    });

    dom.btnReset?.addEventListener('click', () => {
        state.filters = { query: '', barolo: false, organic: false, seeking: false, sort: 'table' };
        if (dom.searchInput) dom.searchInput.value = '';
        if (dom.sortSelect) dom.sortSelect.value = 'table';
        [dom.filterBarolo, dom.filterBio, dom.filterSeeking].forEach((btn) => {
            btn?.classList.remove('active');
            btn?.setAttribute('aria-pressed', 'false');
        });
        applyFiltersAndRender();
    });

    dom.exportNotesBtn?.addEventListener('click', () => {
        const items = collectSavedItems(state.data, state.notebook, 'all');
        if (items.length === 0) return;
        window.location.href = buildExportMailto(state.data?.event?.title, items);
    });

    window.addEventListener('scroll', () => {
        dom.backToTop?.classList.toggle('is-hidden', window.scrollY < 300);
    }, { passive: true });

    dom.backToTop?.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

function hydrateEventHeader(eventInfo) {
    if (!eventInfo) return;
    if (eventInfo.title) dom.eventTitle.textContent = eventInfo.title;
    if (dom.eventDateCity) {
        dom.eventDateCity.classList.remove('is-skeleton');
        dom.eventDateCity.textContent = [eventInfo.city, eventInfo.dateLabel].filter(Boolean).join(', ');
    }
    if (eventInfo.floorPlanImage && dom.floorPlanImg) {
        dom.floorPlanImg.src = safeUrl(eventInfo.floorPlanImage, 'assets/floorplan.webp');
    }

    const fullTitle = eventInfo.city && !String(eventInfo.title || '').toLowerCase().includes(String(eventInfo.city).toLowerCase())
        ? `${eventInfo.title} ${eventInfo.city}`.trim()
        : (eventInfo.title || 'Barolo & Friends');

    const infoTitle = document.getElementById('info-event-title');
    const infoDate = document.getElementById('info-event-date');
    const infoVenue = document.getElementById('info-event-venue');
    if (infoTitle) infoTitle.textContent = fullTitle;
    if (infoDate && eventInfo.dateLabel) infoDate.textContent = eventInfo.dateLabel;
    if (infoVenue && eventInfo.venue) infoVenue.textContent = eventInfo.venue;

    const tradeHoursEl = document.getElementById('info-trade-hours');
    const tradeBlock = document.getElementById('info-trade-block');
    if (eventInfo.hours?.trade) {
        if (tradeHoursEl) tradeHoursEl.textContent = `${eventInfo.hours.trade}:`;
        tradeBlock?.classList.remove('is-hidden');
    } else if (!eventInfo.tradeUrl) {
        tradeBlock?.classList.add('is-hidden');
    }

    const consHoursEl = document.getElementById('info-consumers-hours');
    const consBlock = document.getElementById('info-consumers-block');
    if (eventInfo.hours?.consumers) {
        if (consHoursEl) consHoursEl.textContent = `${eventInfo.hours.consumers}:`;
        consBlock?.classList.remove('is-hidden');
    } else if (!eventInfo.ticketsUrl) {
        consBlock?.classList.add('is-hidden');
    }

    const bindOptionalLink = (id, url, trackAction, trackTarget, trackExtra) => {
        const el = document.getElementById(id);
        if (!el) return;
        const clean = safeUrl(url, '');
        if (clean) {
            el.href = clean;
            el.classList.remove('is-hidden');
            el.onclick = () => trackEvent(trackAction, trackTarget, 1, trackExtra);
        } else {
            el.classList.add('is-hidden');
            el.onclick = null;
        }
    };

    bindOptionalLink('btn-tickets-url', eventInfo.ticketsUrl, 'external_link', 'tickets_url', 'info_modal');
    bindOptionalLink('btn-trade-url', eventInfo.tradeUrl, 'external_link', 'trade_url', 'info_modal');
    bindOptionalLink('btn-territory-pdf', eventInfo.territoryMapPdfUrl, 'pdf_open', 'territory_map', 'info_modal');

    const mapsBtn = document.getElementById('btn-google-maps');
    if (mapsBtn && eventInfo.venue) {
        mapsBtn.href = `https://maps.google.com/?q=${encodeURIComponent(eventInfo.venue)}`;
        mapsBtn.onclick = () => trackEvent('external_link', 'google_maps', 1, 'info_modal');
    }

    const gcalBtn = document.getElementById('btn-google-calendar');
    if (gcalBtn) {
        const { start, end } = buildEventCalendarDates(eventInfo);
        const params = new URLSearchParams({
            action: 'TEMPLATE',
            text: fullTitle,
            dates: `${start}/${end}`,
            details: `${fullTitle} - Walk-Around Tasting`,
            location: eventInfo.venue || ''
        });
        gcalBtn.href = `https://calendar.google.com/calendar/render?${params.toString()}`;
        gcalBtn.onclick = () => trackEvent('external_link', 'google_calendar', 1, 'info_modal');
    }
}

function showAppUpdateModal(waitingWorker) {
    const modal = document.getElementById('app-update-modal');
    const backdrop = document.getElementById('app-update-backdrop');
    const closeBtn = document.getElementById('app-update-close');
    const ctaBtn = document.getElementById('app-update-cta');
    if (!modal || !ctaBtn || !waitingWorker) return;

    const hideModal = () => {
        modal.classList.add('is-hidden');
    };

    ctaBtn.disabled = false;
    ctaBtn.textContent = 'Update Now';
    modal.classList.remove('is-hidden');

    ctaBtn.onclick = () => {
        ctaBtn.disabled = true;
        ctaBtn.textContent = 'Updating...';
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    };

    if (closeBtn) closeBtn.onclick = hideModal;
    if (backdrop) backdrop.onclick = hideModal;
}

function setupPwa() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshing) return;
            refreshing = true;
            window.location.reload();
        });

        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js')
                .then((registration) => {
                    if (registration.waiting) {
                        showAppUpdateModal(registration.waiting);
                    }

                    registration.addEventListener('updatefound', () => {
                        const newWorker = registration.installing;
                        if (!newWorker) return;
                        newWorker.addEventListener('statechange', () => {
                            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                                showAppUpdateModal(newWorker);
                            }
                        });
                    });
                })
                .catch((err) => {
                    console.warn('SW registration failed:', err);
                });
        });
    }

    initInstallBanner();

    const installArea = document.getElementById('pwa-install-area');
    const installBtn = document.getElementById('pwa-install-btn');
    const iosTooltip = document.getElementById('ios-install-tooltip');
    if (!installArea || !installBtn) return;

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

    let deferredPrompt = null;

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        installArea.classList.remove('is-hidden');
    });

    window.addEventListener('appinstalled', () => {
        trackEvent('pwa_install', 'pwa', 1, 'installed');
    });

    if (isIos && !isStandalone) {
        installArea.classList.remove('is-hidden');
    }

    installBtn.addEventListener('click', async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            const choice = await deferredPrompt.userChoice;
            if (choice?.outcome === 'accepted') {
                trackEvent('pwa_install', 'pwa', 1, 'prompt_accepted');
            }
            deferredPrompt = null;
            installArea.classList.add('is-hidden');
            return;
        }
        if (isIos && iosTooltip) {
            iosTooltip.classList.toggle('is-hidden');
        }
    });
}

function initInstallBanner() {
    const banner = document.getElementById('install-app-banner');
    const backdrop = document.getElementById('install-modal-backdrop');
    const ctaBtn = document.getElementById('install-banner-cta');
    const closeBtn = document.getElementById('install-banner-close');
    const iosSteps = document.getElementById('install-ios-steps');
    if (!banner || !ctaBtn || !closeBtn || !iosSteps) return;

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isStandalone) {
        banner.classList.add('is-hidden');
        return;
    }

    let deferredPrompt = null;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

    const hideBanner = () => {
        banner.classList.add('is-hidden');
    };

    const showIfRoleReady = () => {
        if (getUserRole()) {
            banner.classList.remove('is-hidden');
        } else {
            window.addEventListener('bf:role-selected', () => {
                banner.classList.remove('is-hidden');
            }, { once: true });
        }
    };

    closeBtn.addEventListener('click', hideBanner);
    backdrop?.addEventListener('click', hideBanner);

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        ctaBtn.classList.remove('is-hidden');
        iosSteps.classList.add('is-hidden');
        showIfRoleReady();
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        hideBanner();
    });

    ctaBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
            trackEvent('pwa_install', 'pwa', 1, 'banner_accepted');
            hideBanner();
        }
        deferredPrompt = null;
    });

    if (isIos) {
        ctaBtn.classList.add('is-hidden');
        iosSteps.classList.remove('is-hidden');
        showIfRoleReady();
    }
}

let listenersInitialized = false;

function getEventCacheKey(sheetId) {
    return `${EVENT_DATA_CACHE_PREFIX}${sheetId || 'default'}`;
}

function saveEventDataCache(sheetId, data) {
    try {
        const payload = {
            savedAt: Date.now(),
            sheetId: sheetId || 'default',
            data
        };
        localStorage.setItem(getEventCacheKey(sheetId), JSON.stringify(payload));
    } catch {
        // Ignora QuotaExceededError o errori di accesso storage
    }
}

function loadEventDataCache(sheetId) {
    try {
        const keysToTry = [getEventCacheKey(sheetId)];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(EVENT_DATA_CACHE_PREFIX) && !keysToTry.includes(k)) {
                keysToTry.push(k);
            }
        }
        for (const key of keysToTry) {
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (parsed && parsed.data && Array.isArray(parsed.data.wineries)) {
                return {
                    data: parsed.data,
                    savedAt: parsed.savedAt || null
                };
            }
        }
    } catch {
        return null;
    }
    return null;
}

function showOfflineBanner(savedAt = null) {
    const banner = document.getElementById('offline-top-banner');
    const textEl = document.getElementById('offline-banner-text');
    const closeBtn = document.getElementById('offline-banner-close');
    if (!banner || !textEl) return;

    const savedLabel = savedAt ? formatNotebookTimestamp(savedAt) : '';
    textEl.textContent = savedLabel
        ? `Offline mode: showing saved event data (${savedLabel}).`
        : 'Offline mode: showing saved event data.';

    banner.classList.remove('is-hidden');
    document.body.classList.add('has-offline-banner');

    if (closeBtn && !closeBtn.dataset.bound) {
        closeBtn.dataset.bound = '1';
        closeBtn.addEventListener('click', () => {
            banner.classList.add('is-hidden');
            document.body.classList.remove('has-offline-banner');
        });
    }
}

let appOpenTracked = false;

function hideTopStatusBanner() {
    clearTimeout(showTopStatusBanner._autoHideTimer);
    const banner = document.getElementById('offline-top-banner');
    if (banner) {
        banner.classList.add('is-hidden');
        banner.classList.remove('is-updated');
    }
}

function showTopStatusBanner({ mode, savedAt = null }) {
    clearTimeout(showTopStatusBanner._autoHideTimer);
    const banner = document.getElementById('offline-top-banner');
    const textEl = document.getElementById('offline-banner-text');
    const closeBtn = document.getElementById('offline-banner-close');
    if (!banner || !textEl) return;

    const savedLabel = savedAt ? formatNotebookTimestamp(savedAt) : '';
    const nowLabel = formatNotebookTimestamp(Date.now());

    if (mode === 'up_to_date') {
        textEl.textContent = nowLabel
            ? `Online • Catalogue up to date (${nowLabel})`
            : 'Online • Catalogue up to date';
        banner.classList.add('is-updated');
        showTopStatusBanner._autoHideTimer = setTimeout(hideTopStatusBanner, 3200);
    } else if (mode === 'updated') {
        textEl.textContent = nowLabel
            ? `Online • Catalogue updated with new data (${nowLabel})`
            : 'Online • Catalogue updated with new data';
        banner.classList.add('is-updated');
        showTopStatusBanner._autoHideTimer = setTimeout(hideTopStatusBanner, 4000);
    } else if (mode === 'syncing') {
        textEl.textContent = savedLabel
            ? `Showing saved data (${savedLabel}) • Checking for updates...`
            : 'Showing saved data • Checking for updates...';
        banner.classList.remove('is-updated');
    } else {
        textEl.textContent = savedLabel
            ? `Offline mode • Showing saved data (${savedLabel})`
            : 'Offline mode • Showing saved data';
        banner.classList.remove('is-updated');
    }

    banner.classList.remove('is-hidden');

    if (closeBtn && !closeBtn.dataset.bound) {
        closeBtn.dataset.bound = '1';
        closeBtn.addEventListener('click', hideTopStatusBanner);
    }
}

function applyCatalogData(data, { bannerMode = 'none', savedAt = null } = {}) {
    if (Array.isArray(data?.partnerSections)) {
        data.partnerSections.forEach((sec) => {
            (sec.items || []).forEach((partner) => {
                partner.logoUrl = resolvePartnerLogoUrl(partner.logoUrl, data?.event);
            });
        });
    }

    state.data = data;
    hydrateEventHeader(data.event);
    hydrateRoleGateContent(data.event);
    state.indexedWineries = buildIndex(data);
    applyFiltersAndRender();
    applyRoleGuardrails(getUserRole());
    renderPartnerSections(document.getElementById('partners-list'), state.data);

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    initAnalytics({
        endpoint: GOOGLE_SHEET_API_URL,
        eventId: data?.event?.id || '',
        eventInfo: data?.event || {}
    });
    if (!appOpenTracked) {
        trackEvent('app_open', data?.event?.id || 'event', 1, isStandalone ? 'pwa' : 'browser');
        appOpenTracked = true;
    }

    if (bannerMode === 'syncing' || bannerMode === 'offline') {
        showTopStatusBanner({ mode: bannerMode, savedAt });
    } else if (bannerMode === 'updated') {
        showTopStatusBanner({ mode: 'updated' });
    } else {
        hideTopStatusBanner();
    }
}

async function init() {
    if (!listenersInitialized) {
        document.querySelectorAll('.footer-version').forEach((el) => {
            el.textContent = APP_VERSION;
        });
        setupNavigation();
        setupDialogs();
        setupControls();
        setupPwa();
        updateNotebookBadges();
        renderNotebookFilters();
        document.getElementById('btn-change-role')?.addEventListener('click', () => {
            openRoleGateModal((chosenRole) => {
                window.dispatchEvent(new CustomEvent('bf:role-selected', { detail: chosenRole }));
            });
        });
        const storedRole = getUserRole();
        if (!storedRole) {
            openRoleGateModal((chosenRole) => {
                window.dispatchEvent(new CustomEvent('bf:role-selected', { detail: chosenRole }));
            });
        } else {
            applyRoleGuardrails(storedRole);
        }
        listenersInitialized = true;
    }

    const initialCached = loadEventDataCache('');
    if (initialCached) {
        applyCatalogData(initialCached.data, {
            bannerMode: 'syncing',
            savedAt: initialCached.savedAt
        });
    }

    let sheetId = '';
    try {
        if (!GOOGLE_SHEET_API_URL.startsWith('http')) {
            throw new Error('Missing Google Sheet API URL');
        }

        try {
            const cfgRes = await fetch('./event-config.json');
            if (cfgRes.ok) {
                const cfg = await cfgRes.json();
                sheetId = (cfg.sheetId || '').trim();
            }
        } catch {
            // Se event-config.json non è raggiungibile usa il foglio principale dello script
        }

        const dataUrl = sheetId
            ? `${GOOGLE_SHEET_API_URL}?sheet=${encodeURIComponent(sheetId)}`
            : GOOGLE_SHEET_API_URL;

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        let response;
        try {
            response = await fetch(dataUrl, { signal: controller.signal });
        } finally {
            clearTimeout(timeoutId);
        }

        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!data || typeof data !== 'object' || !Array.isArray(data.wineries)) {
            throw new Error('Invalid event payload');
        }

        const isDataChanged = !initialCached || JSON.stringify(data) !== JSON.stringify(initialCached.data);
        saveEventDataCache(sheetId, data);

        if (isDataChanged) {
            applyCatalogData(data, { bannerMode: initialCached ? 'updated' : 'none' });
        } else {
            showTopStatusBanner({ mode: 'up_to_date' });
        }
    } catch (err) {
        console.warn('Online fetch failed, checking offline cache:', err);
        if (initialCached) {
            showTopStatusBanner({ mode: 'offline', savedAt: initialCached.savedAt });
            return;
        }

        const fallbackCached = loadEventDataCache(sheetId);
        if (fallbackCached) {
            applyCatalogData(fallbackCached.data, {
                bannerMode: 'offline',
                savedAt: fallbackCached.savedAt
            });
            return;
        }

        if (dom.eventDateCity) {
            dom.eventDateCity.classList.remove('is-skeleton');
            dom.eventDateCity.textContent = 'Connection unavailable';
        }
        dom.mainCounter.textContent = 'Unable to load catalogue';

        const errorBox = createEl('div', 'empty-state');
        errorBox.appendChild(createSvgUse('icon-info'));
        errorBox.appendChild(createEl('h3', '', 'Unable to load event data'));
        errorBox.appendChild(createEl('p', '', 'Please check your internet connection and try again.'));
        const retryBtn = createEl('button', 'btn-outline-gold', 'Retry');
        retryBtn.type = 'button';
        retryBtn.id = 'btn-retry-load';
        retryBtn.style.marginTop = '16px';
        retryBtn.addEventListener('click', () => {
            dom.mainCounter.textContent = 'Loading catalogue...';
            if (dom.eventDateCity) {
                dom.eventDateCity.textContent = '';
                dom.eventDateCity.classList.add('is-skeleton');
            }
            init();
        });
        errorBox.appendChild(retryBtn);

        dom.producerList.replaceChildren(errorBox);
        showToast('Unable to load event data. Check your connection.');
    }
}
init();