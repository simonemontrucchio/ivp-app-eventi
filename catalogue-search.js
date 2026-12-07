/**
 * Normalizza una stringa per la ricerca: lowercase e rimozione accenti/diacritici.
 * @param {string} value
 * @returns {string}
 */
export function normalizeText(value) {
    if (!value) return '';
    return String(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

/**
 * Costruisce un indice piatto pre-calcolato a partire dai dati del catalogo.
 * @param {{ wineries?: Array }} data
 * @returns {Array<{ id: string, winery: object, index: string, hasBarolo: boolean, isOrganic: boolean, isSeeking: boolean }>}
 */
export function buildIndex(data) {
    const wineries = Array.isArray(data?.wineries) ? data.wineries : [];

    return wineries.map((winery) => {
        const wines = Array.isArray(winery.wines) ? winery.wines : [];

        const wineTokens = wines.map((w) => [
            w.name,
            w.denomination,
            w.vintage,
            w.color,
            w.style
        ].join(' '));

        const rawText = [
            winery.name,
            winery.city,
            winery.region,
            winery.table != null ? `table ${winery.table}` : '',
            winery.marketStatus,
            winery.importerName,
            winery.bio,
            ...wineTokens
        ].join(' ');

        const index = normalizeText(rawText);
        const hasBarolo = wines.some((w) =>
            normalizeText(`${w.name} ${w.denomination}`).includes('barolo')
        );

        return {
            id: winery.id,
            winery,
            index,
            hasBarolo,
            isOrganic: Boolean(winery.organic),
            isSeeking: normalizeText(winery.marketStatus) === 'seeking'
        };
    });
}

/**
 * Esegue la ricerca istantanea per intersezione di termini e filtri rapidi.
 * @param {Array} indexedWineries
 * @param {string} queryText
 * @param {{ barolo?: boolean, organic?: boolean, seeking?: boolean }} [filters]
 * @returns {Array}
 */
export function search(indexedWineries, queryText = '', filters = {}) {
    const terms = normalizeText(queryText)
        .split(/\s+/)
        .filter(Boolean);

    return indexedWineries
        .filter((entry) => {
            if (filters.barolo && !entry.hasBarolo) return false;
            if (filters.organic && !entry.isOrganic) return false;
            if (filters.seeking && !entry.isSeeking) return false;

            if (terms.length === 0) return true;
            return terms.every((term) => entry.index.includes(term));
        })
        .map((entry) => entry.winery);
}