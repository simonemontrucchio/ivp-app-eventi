const STORAGE_KEY = 'bf_notebook_v1';
export const MAX_NOTE_LENGTH = 1000;

export const NOTEBOOK_FILTERS = [
    { id: 'all', label: 'All Saved', icon: null },
    { id: 'toTaste', label: 'To taste', icon: 'icon-glass-full' },
    { id: 'tasted', label: 'Tasted', icon: 'icon-glass-empty' },
    { id: 'favourite', label: 'Favourite', icon: 'icon-heart' },
    { id: 'withNotes', label: 'With notes', icon: 'icon-note' },
    { id: 'producers', label: 'Producers', icon: 'icon-users' }
];

export function loadNotebook() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

export function saveNotebook(notebook) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(notebook));
        return { ok: true };
    } catch (err) {
        if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
            return { ok: false, error: 'QUOTA_EXCEEDED' };
        }
        return { ok: false, error: 'STORAGE_ERROR' };
    }
}

export function getWineEntry(notebook, wineId) {
    const entry = notebook[wineId];
    return {
        favourite: Boolean(entry?.favourite),
        tasted: Boolean(entry?.tasted),
        toTaste: Boolean(entry?.toTaste),
        note: typeof entry?.note === 'string' ? entry.note : '',
        updatedAt: typeof entry?.updatedAt === 'number' ? entry.updatedAt : null
    };
}

export function isEntryActive(entry) {
    return Boolean(entry.favourite || entry.tasted || entry.toTaste || entry.note.trim().length > 0);
}

export function updateWineEntry(notebook, wineId, patch) {
    const current = getWineEntry(notebook, wineId);
    const nextNote = typeof patch.note === 'string'
        ? patch.note.slice(0, MAX_NOTE_LENGTH)
        : current.note;

    const updated = {
        ...current,
        ...patch,
        note: nextNote,
        updatedAt: Date.now()
    };

    const nextNotebook = { ...notebook };
    if (isEntryActive(updated)) {
        nextNotebook[wineId] = updated;
    } else {
        delete nextNotebook[wineId];
    }

    const result = saveNotebook(nextNotebook);
    if (!result.ok) {
        return { ok: false, error: result.error, notebook };
    }
    return { ok: true, notebook: nextNotebook };
}

export function countSavedWines(notebook) {
    return Object.values(notebook).filter((entry) => entry && isEntryActive(entry)).length;
}

export function collectSavedItems(data, notebook, filterId = 'all') {
    const wineries = Array.isArray(data?.wineries) ? data.wineries : [];
    const masterclasses = Array.isArray(data?.masterclasses) ? data.masterclasses : [];
    const items = [];
    const seenWineIds = new Set();

    const pushIfMatches = (winery, wine, sourceType, masterclassTitle = '') => {
        if (!wine?.id || seenWineIds.has(wine.id)) return;
        const entry = getWineEntry(notebook, wine.id);
        if (!isEntryActive(entry)) return;

        if (filterId === 'toTaste' && !entry.toTaste) return;
        if (filterId === 'tasted' && !entry.tasted) return;
        if (filterId === 'favourite' && !entry.favourite) return;
        if (filterId === 'withNotes' && entry.note.trim().length === 0) return;

        seenWineIds.add(wine.id);
        items.push({ winery, wine, entry, sourceType, masterclassTitle });
    };

    wineries.forEach((winery) => {
        (winery.wines || []).forEach((wine) => pushIfMatches(winery, wine, 'desk'));
    });

    masterclasses.forEach((mc) => {
        (mc.wines || []).forEach((mcWine) => {
            const winery = wineries.find((w) => w.id === mcWine.wineryId) || {
                id: mcWine.wineryId || 'mc',
                name: mcWine.wineryName || mc.title,
                table: '-'
            };
            pushIfMatches(
                winery,
                {
                    id: mcWine.wineId,
                    name: mcWine.wineName,
                    vintage: mcWine.vintage || '',
                    color: mcWine.color || 'red',
                    style: mcWine.style || 'Still',
                    organic: Boolean(mcWine.organic),
                    servingOrder: mcWine.servingOrder,
                    denomination: mcWine.denomination || mc.title
                },
                'masterclass',
                mc.title || ''
            );
        });
    });

    if (filterId === 'producers') {
        items.sort((a, b) =>
            (a.winery.name || '').localeCompare(b.winery.name || '') ||
            (a.wine.name || '').localeCompare(b.wine.name || '')
        );
    }

    return items;
}

export function buildExportMailto(eventTitle, items) {
    const lines = [`${eventTitle || 'Barolo & Friends'} - My Tasting Notes`, ''];
    items.forEach(({ winery, wine, entry }) => {
        const flags = [
            entry.favourite ? 'Favourite' : '',
            entry.tasted ? 'Tasted' : '',
            entry.toTaste ? 'To taste' : ''
        ].filter(Boolean).join(', ');

        lines.push(`${wine.name} (${wine.vintage || 'NV'}) - ${winery.name} [Table ${winery.table ?? '-'}]`);
        if (flags) lines.push(`Status: ${flags}`);
        if (entry.note.trim()) lines.push(`Notes: ${entry.note.trim()}`);
        lines.push('');
    });

    const subject = encodeURIComponent(`${eventTitle || 'Barolo & Friends'} - Tasting Notes`);
    const body = encodeURIComponent(lines.join('\n'));
    return `mailto:?subject=${subject}&body=${body}`;
}

export function getNotebookCounts(data, notebook) {
    const items = collectSavedItems(data, notebook, 'all');
    const producerIds = new Set();
    let toTaste = 0;
    let tasted = 0;
    let favourite = 0;
    let withNotes = 0;

    items.forEach(({ winery, entry }) => {
        if (entry.toTaste) toTaste++;
        if (entry.tasted) tasted++;
        if (entry.favourite) favourite++;
        if (entry.note.trim().length > 0) withNotes++;
        const pKey = winery?.id || winery?.name;
        if (pKey) producerIds.add(pKey);
    });

    return {
        all: items.length,
        toTaste,
        tasted,
        favourite,
        withNotes,
        producers: producerIds.size
    };
}