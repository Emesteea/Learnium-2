import { getAccessToken } from './sync/auth.js';
import { getCommunityConnection as getConnection } from './session.js';
import { getAuthServiceUrl, normalizeAuthServiceUrl } from './sync/config.js';

const VISITOR_KEY = 'learnium2-visitor';
const SETTING_KEY = 'learnium2-usage-statistics';
const SESSION_KEY = 'learnium2-visit';
const SESSION_IDLE = 30 * 60 * 1000;

let started = false;
let queue = [];
let timer = null;
let sending = Promise.resolve();
let unavailable = false;
let memoryVisitor = '';
let memoryDisabled = false;
let errorCount = 0;

function read(storage, key) {
  try { return globalThis[storage]?.getItem(key) || ''; } catch { return ''; }
}
function write(storage, key, value) {
  try {
    if (value === null) globalThis[storage]?.removeItem(key);
    else globalThis[storage]?.setItem(key, value);
  } catch { /* Statistics are optional when browser storage is unavailable. */ }
}

export function statisticsEnabled() {
  return !memoryDisabled && read('localStorage', SETTING_KEY) !== 'off';
}

export function getVisitorId() {
  return read('localStorage', VISITOR_KEY) || memoryVisitor;
}

function visitorId() {
  let value = getVisitorId();
  if (!value) {
    value = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    memoryVisitor = value;
    write('localStorage', VISITOR_KEY, value);
  }
  return value;
}

export async function serviceUrl() {
  const override = import.meta.env?.VITE_COMMUNITY_URL;
  return override ? normalizeAuthServiceUrl(override) : getAuthServiceUrl();
}

export function forgetVisitor() {
  memoryVisitor = '';
  write('localStorage', VISITOR_KEY, null);
  write('sessionStorage', SESSION_KEY, null);
  queue = [];
}

export async function deleteVisitorStatistics() {
  const visitor = getVisitorId();
  forgetVisitor();
  if (!visitor) return;
  try {
    const base = await serviceUrl();
    await fetch(`${base}/community/analytics/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor }),
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
      keepalive: true, signal: AbortSignal.timeout(10000),
    });
  } catch { /* Visitor records also expire automatically. */ }
}

export function setStatisticsEnabled(enabled) {
  memoryDisabled = !enabled;
  write('localStorage', SETTING_KEY, enabled ? 'on' : 'off');
  if (!enabled) {
    clearTimeout(timer);
    timer = null;
    void deleteVisitorStatistics();
  } else if (started) {
    unavailable = false;
    ensureVisit();
    schedule();
  }
}

function context() {
  const ua = navigator.userAgent || '';
  const tablet = /iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const device = tablet ? 'tablet' : /Mobi|Android|iPhone|iPod/i.test(ua) ? 'mobile' : 'desktop';
  let browser = 'Other';
  if (/Edg(e|A|iOS)?\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser\//.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';
  let referrer = '';
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    if (ref && ref.hostname !== location.hostname && !/(^|\.)accounts\.google\.com$/.test(ref.hostname)) referrer = ref.hostname;
  } catch { /* No referring website. */ }
  return {
    language: String(navigator.language || 'unknown').split('-')[0].toLowerCase(),
    device, browser, referrer,
  };
}

function ensureVisit() {
  if (!statisticsEnabled()) return;
  const last = Number(read('sessionStorage', SESSION_KEY)) || 0;
  write('sessionStorage', SESSION_KEY, String(Date.now()));
  if (!last || Date.now() - last > SESSION_IDLE) {
    if (queue.length < 100) queue.push({ type: 'visit', value: '' });
  }
}

export function track(type, value = '') {
  if (!statisticsEnabled() || unavailable) return;
  if (started) ensureVisit();
  if (queue.length >= 100) return;
  queue.push({ type, value: String(value || '').slice(0, 60) });
  if (started) schedule();
}

function schedule(delay = 2500) {
  if (timer || !started) return;
  timer = setTimeout(() => {
    timer = null;
    void flushStatistics();
  }, delay);
}

async function send(events, leaving) {
  if (!statisticsEnabled() || unavailable || !events.length) return;
  const base = await serviceUrl();
  const connection = await getConnection().catch(() => null);
  const headers = { 'Content-Type': 'application/json' };
  if (connection) {
    try { headers.Authorization = `Bearer ${connection.managed ? connection.credential : await getAccessToken()}`; }
    catch { /* Send as a visitor if the sign-in needs to be renewed. */ }
  }
  if (!statisticsEnabled()) return;
  const payload = { visitor: visitorId(), events, context: context() };
  const options = {
    method: 'POST', headers, body: JSON.stringify(payload),
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    keepalive: leaving,
  };
  let response = await fetch(`${base}/community/analytics`, options);
  if ((response.status === 401 || response.status === 403) && headers.Authorization && statisticsEnabled()) {
    await response.body?.cancel();
    response = await fetch(`${base}/community/analytics`, { ...options, headers: { 'Content-Type': 'application/json' } });
  }
  if (response.status === 404 || response.status === 503) unavailable = true;
  await response.body?.cancel();
}

export function flushStatistics({ leaving = false } = {}) {
  clearTimeout(timer);
  timer = null;
  if (!started || !queue.length) return sending;
  if (!statisticsEnabled()) {
    queue = [];
    return sending;
  }
  const events = queue.splice(0, queue.length);
  const run = async () => {
    for (let i = 0; i < events.length; i += 30) {
      try { await send(events.slice(i, i + 30), leaving); }
      catch {
        // Statistics must never interrupt learning. Stop after a network or service failure
        // only when the service is known to be outdated.
        if (leaving) break;
      }
    }
  };
  if (leaving) return run();
  sending = sending.then(run, run);
  return sending;
}

export function startAnalytics() {
  if (started) return;
  started = true;
  if (statisticsEnabled()) {
    const pending = queue;
    queue = [];
    ensureVisit();
    queue.push(...pending);
  } else queue = [];

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushStatistics({ leaving: true });
  });
  window.addEventListener('pagehide', () => { void flushStatistics({ leaving: true }); });
  window.addEventListener('storage', (event) => {
    if (event.key === SETTING_KEY) {
      memoryDisabled = false;
      if (!statisticsEnabled()) queue = [];
    }
  });
  const reportError = (kind) => {
    if (errorCount >= 5) return;
    errorCount += 1;
    track('error', kind);
  };
  window.addEventListener('error', (event) => {
    if (event instanceof ErrorEvent) reportError('application');
  });
  window.addEventListener('unhandledrejection', () => reportError('unhandled promise'));
  if (queue.length) schedule(800);
}
