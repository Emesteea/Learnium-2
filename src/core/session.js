import { getWorkspaceId, isBackgroundProfile } from './profiles.js';
import { getAuthServiceUrl } from './sync/config.js';

export const SESSION_KEY = 'learnium2-session';

export function getSession() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

export function saveSession(session) {
  if (!session) {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function sessionId() {
  return crypto.randomUUID();
}

export function currentAccountSession() {
  const session = getSession();
  return session?.mode === 'account' && session.workspace === getWorkspaceId() && session.token ? session : null;
}

export function sessionAllowsCurrentWorkspace() {
  const session = getSession();
  if (!session || !['account', 'guest'].includes(session.mode)) return false;
  return session.workspace === getWorkspaceId();
}

export async function accountRequest(path = '', { method = 'GET', body, session = currentAccountSession(), keepalive = false } = {}) {
  if (!session?.token) throw Object.assign(new Error('Sign in to Learnium to continue.'), { code: 'sign_in_required' });
  const base = session.serviceUrl || await getAuthServiceUrl();
  let response;
  try {
    response = await fetch(`${base}/account${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${session.token}`,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(method === 'POST' ? { body: JSON.stringify(body || {}) } : {}),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      keepalive,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw Object.assign(new Error('Could not reach the Learnium account service. Your changes remain saved on this device.'), { code: 'network_error' });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = Object.assign(new Error(data?.message || 'The Learnium account service could not complete this request.'), {
      code: data?.error || 'service_error',
      status: response.status,
    });
    if ((error.code === 'session_expired' || error.code === 'account_deleted') && typeof window !== 'undefined') {
      const current = getSession();
      if (current?.id === session.id) window.dispatchEvent(new CustomEvent('learnium-session-expired', { detail: error.code }));
    }
    throw error;
  }
  if (!data || typeof data !== 'object') throw new Error('The Learnium account service returned an invalid response.');
  return data;
}

export function cacheAccountState(state, expectedId = getSession()?.id) {
  const current = getSession();
  if (!current || current.mode !== 'account' || current.id !== expectedId || state?.user?.id !== current.user?.id) return current;
  const { session, created, ...rest } = state;
  return saveSession({ ...current, user: state.user, state: rest });
}

export async function getCommunityConnection() {
  const session = currentAccountSession();
  if (session) return { account: { ...session.user }, credential: session.token, managed: true };
  if (getSession()) return null;
  const { getConnection } = await import('./sync/auth.js');
  return getConnection();
}

export function accountUser() {
  const session = currentAccountSession();
  return session ? { ...session.user } : null;
}

export function hidePrivateShell() {
  if (typeof document === 'undefined') return;
  const shell = document.querySelector('#app-shell');
  if (shell) {
    shell.hidden = true;
    shell.inert = true;
  }
  if (isBackgroundProfile()) document.body.replaceChildren();
}
