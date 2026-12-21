const DEVICE_KEY = 'bf_device_id';
const SESSION_KEY = 'bf_session_id';
const QUEUE_KEY = 'bf_analytics_queue';
const ROLE_KEY = 'bf_user_role';
const FLUSH_INTERVAL_MS = 15000;
const MAX_QUEUE_SIZE = 200;

const analyticsState = {
    endpoint: '',
    eventId: '',
    userRole: '',
    initialized: false,
    flushing: false,
    timer: null
};

export function slugify(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\b(societa\s+agricola(?:\s+semplice)?|azienda\s+agricola|soc\.?\s*agr\.?|az\.?\s*agr\.?|s\.s\.a\.?|s\.r\.l\.?|s\.a\.c\.?|s\.s\.|srl|ssa|ss|sac)\b/gi, ' ')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}

export function normalizeEventId(rawId, eventInfo = {}) {
    const raw = String(rawId || '').trim().toLowerCase();
    if (/^bf-[a-z0-9-]+-\d{4}$/.test(raw)) {
        return raw;
    }
    const citySlug = String(eventInfo?.city || 'event')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'event';
    const dateSrc = `${eventInfo?.date || ''} ${eventInfo?.dateLabel || ''}`;
    const yearMatch = dateSrc.match(/\b(20\d{2})\b/);
    const year = yearMatch ? yearMatch[1] : '2027';
    return `bf-${citySlug}-${year}`;
}

export function buildProducerSlug(wineryName) {
    return slugify(wineryName);
}

export function buildWineSlug(wineryName, wineName) {
    return slugify(`${wineryName || ''}_${wineName || ''}`);
}

export function getUserRole() {
    try {
        const val = String(localStorage.getItem(ROLE_KEY) || '').trim().toLowerCase();
        return val === 'trade' || val === 'consumer' ? val : '';
    } catch {
        return analyticsState.userRole || '';
    }
}

export function setUserRole(role) {
    const cleanRole = String(role || '').trim().toLowerCase();
    if (cleanRole !== 'trade' && cleanRole !== 'consumer') return '';
    analyticsState.userRole = cleanRole;
    try {
        localStorage.setItem(ROLE_KEY, cleanRole);
    } catch {
        // Ignora errori storage pieno
    }
    const queue = loadQueue();
    if (queue.length > 0) {
        const updatedQueue = queue.map((ev) => ({
            ...ev,
            userRole: ev.userRole || cleanRole
        }));
        saveQueue(updatedQueue);
    }
    flushAnalytics(false);
    return cleanRole;
}

function generateAnonId(prefix) {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
    return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function getDeviceId() {
    try {
        let id = localStorage.getItem(DEVICE_KEY);
        if (!id) {
            id = generateAnonId('dev');
            localStorage.setItem(DEVICE_KEY, id);
        }
        return id;
    } catch {
        return 'dev_anon';
    }
}

function getSessionId() {
    try {
        let id = sessionStorage.getItem(SESSION_KEY);
        if (!id) {
            id = generateAnonId('ses');
            sessionStorage.setItem(SESSION_KEY, id);
        }
        return id;
    } catch {
        return 'ses_anon';
    }
}

function loadQueue() {
    try {
        const raw = localStorage.getItem(QUEUE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function saveQueue(queue) {
    try {
        localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE_SIZE)));
    } catch {
        // Ignora errori storage pieno per non bloccare la UX
    }
}

export function initAnalytics({ endpoint, eventId, eventInfo }) {
    analyticsState.endpoint = String(endpoint || '').trim();
    analyticsState.eventId = normalizeEventId(eventId, eventInfo);
    analyticsState.userRole = getUserRole();

    if (analyticsState.initialized) {
        flushAnalytics(false);
        return;
    }

    analyticsState.initialized = true;
    analyticsState.timer = setInterval(() => flushAnalytics(false), FLUSH_INTERVAL_MS);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            flushAnalytics(true);
        }
    });

    window.addEventListener('pagehide', () => {
        flushAnalytics(true);
    });

    flushAnalytics(false);
}

export function trackEvent(action, targetId = '', delta = 1, extra = '') {
    if (!action) return;
    const cleanDelta = delta === -1 ? -1 : 1;
    const currentRole = analyticsState.userRole || getUserRole();

    const queue = loadQueue();
    queue.push({
        timestamp: new Date().toISOString(),
        eventId: analyticsState.eventId,
        deviceId: getDeviceId(),
        sessionId: getSessionId(),
        action: String(action).slice(0, 40),
        delta: cleanDelta,
        targetId: String(targetId || '').slice(0, 120),
        extra: String(extra || '').slice(0, 60),
        userRole: currentRole
    });
    saveQueue(queue);
}

export async function flushAnalytics(useKeepalive = false) {
    const activeRole = analyticsState.userRole || getUserRole();
    if (!activeRole) return;
    if (analyticsState.flushing || !analyticsState.endpoint || !analyticsState.eventId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const queue = loadQueue();
    if (queue.length === 0) return;

    const batch = queue.map((ev) => ({
        ...ev,
        eventId: analyticsState.eventId,
        userRole: ev.userRole || activeRole
    }));

    analyticsState.flushing = true;
    try {
        const res = await fetch(analyticsState.endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
                eventId: analyticsState.eventId,
                events: batch
            }),
            keepalive: Boolean(useKeepalive)
        });

        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (json && json.ok === true) {
            const currentQueue = loadQueue();
            const remaining = currentQueue.slice(batch.length);
            saveQueue(remaining);
        }
    } catch {
        // Mantiene la coda intatta per il prossimo tentativo
    } finally {
        analyticsState.flushing = false;
    }
}