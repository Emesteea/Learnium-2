import { getAuthServiceUrl, normalizeAuthServiceUrl } from './config.js';
import { accountTransaction as syncTransaction, getAccountMeta as getMeta, idbRequest } from './storage.js';
import { accountRequest, cacheAccountState, currentAccountSession, getSession } from '../session.js';
import {
  createWorkspace, getWorkspaceId, getWorkspaceOwner, listWorkspaces,
  selectWorkspace, setWorkspaceOwner, workspaceKey,
} from '../profiles.js';

export const PUBLISH_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const PENDING_KEY = 'learnium-2-drive-auth-pending';
const RETURN_PARAM = 'learnium_drive_auth';
const TOKEN_KEY = 'accessToken';
const RECONNECT_KEY = 'authReconnectRequired';
const REVISION_KEY = 'authRevision';
const FLOW_TTL = 10 * 60 * 1000;
const FETCH_TIMEOUT = 30000;

const RETURN_ERRORS = {
  access_denied: 'Google Drive permission was denied. Allow access to Learnium app data to connect Google Drive.',
  insufficient_scope: 'Google Drive permission was not granted. Connect again and allow access to Learnium app data.',
  invalid_flow: 'The Google Drive sign-in request is invalid or has expired. Please connect again.',
  not_configured: 'The Google Drive authentication service is not configured. Add the GOOGLE_CLIENT_SECRET secret to the worker.',
};

let activeTokenRequest = null;
let activeCompletion = null;
let identityHandler = null;

export function setIdentityHandler(handler) {
  identityHandler = handler;
}

function authError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function reconnectError() {
  return authError('reconnect_required', 'Your Google Drive connection has expired or was revoked. Please reconnect Google Drive.');
}

function disconnectedError() {
  return authError('not_connected', 'Google Drive is not connected on this device.');
}

function changedError() {
  return authError('connection_changed', 'The Google Drive connection changed on this device. Please try again.');
}

function encode64(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomToken() {
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) {
    throw authError('insecure_context', 'Google Drive connection requires HTTPS or localhost.');
  }
  return encode64(crypto.getRandomValues(new Uint8Array(32)));
}

function readPending() {
  try {
    const value = sessionStorage.getItem(PENDING_KEY);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

function clearPending() {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* Storage may be unavailable. */ }
}

async function post(serviceUrl, path, body) {
  const base = normalizeAuthServiceUrl(serviceUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    let response;
    let data;
    try {
      response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      const text = await response.text();
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    } catch {
      throw authError(
        'network_error',
        controller.signal.aborted
          ? 'The Google Drive authentication service timed out. Please try again.'
          : 'Could not reach the Google Drive authentication service. Check your internet connection and try again.',
      );
    }
    if (!response.ok) {
      if (data?.error === 'reconnect_required' || data?.error === 'invalid_grant') {
        throw reconnectError();
      }
      throw authError(
        typeof data?.error === 'string' ? data.error : 'service_error',
        typeof data?.message === 'string' && data.message
          ? data.message
          : 'The Google Drive authentication service returned an error. Please try again.',
      );
    }
    if (!data || typeof data !== 'object') {
      throw authError('service_error', 'The Google Drive authentication service returned an invalid response. Please try again.');
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function readState() {
  return syncTransaction('meta', 'readonly', async (tx) => {
    const store = tx.objectStore('meta');
    const rows = await Promise.all(
      ['connection', TOKEN_KEY, RECONNECT_KEY, REVISION_KEY].map((key) => idbRequest(store.get(key))),
    );
    return {
      connection: rows[0]?.value || null,
      cache: rows[1]?.value || null,
      reconnect: rows[2]?.value || null,
      revision: rows[3]?.value ?? null,
    };
  });
}

// Run a synchronous set of writes only if the connection has not changed.
async function updateIfCurrent(expected, update) {
  return syncTransaction('meta', 'readwrite', (tx) => {
    const store = tx.objectStore('meta');
    let applied = false;
    const request = store.get(REVISION_KEY);
    request.onsuccess = () => {
      const revision = request.result?.value ?? null;
      if (revision !== expected) return;
      const connectionRequest = store.get('connection');
      connectionRequest.onsuccess = () => {
        try {
          update(store, connectionRequest.result?.value || null);
          applied = true;
        } catch {
          tx.abort();
        }
      };
    };
    return {
      get applied() { return applied; },
    };
  }).then((result) => result.applied);
}

function tokenCache(data, revision) {
  if (typeof data.accessToken !== 'string' || !data.accessToken ||
      !Number.isFinite(data.expiresIn) || data.expiresIn <= 0) {
    throw authError('service_error', 'The Google Drive authentication service returned an invalid access token. Please try again.');
  }
  const lifetime = data.expiresIn * 1000;
  const margin = Math.min(60000, lifetime / 10);
  return {
    accessToken: data.accessToken,
    expiresAt: Date.now() + lifetime - margin,
    revision,
  };
}

function validCache(state) {
  return Boolean(
    state.cache &&
    typeof state.cache.accessToken === 'string' &&
    state.cache.accessToken &&
    state.cache.revision === state.revision &&
    state.cache.expiresAt > Date.now(),
  );
}

function put(store, key, value) {
  store.put({ key, value });
}

export async function getConnection() {
  const session = getSession();
  if (session) {
    const account = currentAccountSession();
    if (!account) return null;
    const connection = (await getMeta('connection')) || null;
    return connection?.managed ? connection : null;
  }
  return (await getMeta('connection')) || null;
}

export async function getStoredConnection(workspace = getWorkspaceId()) {
  return (await getMeta('connection', workspace)) || null;
}

export async function clearLocalDriveConnection(workspace = getWorkspaceId()) {
  await syncTransaction('meta', 'readwrite', (tx) => {
    const store = tx.objectStore('meta');
    store.delete('connection');
    store.delete(TOKEN_KEY);
    store.delete(RECONNECT_KEY);
    put(store, REVISION_KEY, randomToken());
  }, workspace);
  activeTokenRequest = null;
}

// Mirror the account's Drive connection into the workspace used by the synchronisation engine.
export async function applyDriveState(state, workspace = getWorkspaceId()) {
  const session = getSession();
  const drive = state?.drive;
  const existing = await getMeta('connection', workspace);
  if (!drive?.connected) {
    if (existing) await clearLocalDriveConnection(workspace);
    return null;
  }
  if (existing?.managed && existing.account.id === drive.id &&
      existing.driveRevision === drive.revision && existing.scope === drive.scope) {
    return existing;
  }
  const connection = {
    managed: true,
    serviceUrl: session?.serviceUrl || await getAuthServiceUrl(),
    account: { id: drive.id, email: drive.email || '', name: drive.name || '' },
    connectedAt: drive.connectedAt || new Date().toISOString(),
    driveRevision: drive.revision,
    scope: drive.scope || '',
  };
  await syncTransaction('meta', 'readwrite', (tx) => {
    const store = tx.objectStore('meta');
    put(store, 'connection', connection);
    store.delete(TOKEN_KEY);
    store.delete(RECONNECT_KEY);
    put(store, REVISION_KEY, randomToken());
  }, workspace);
  return connection;
}

export async function beginIdentitySignIn() {
  return startAuthorization({ identity: true });
}

export async function resolveWorkspaceOwner() {
  const owner = getWorkspaceOwner();
  if (owner) return owner;
  const connection = await getConnection();
  if (connection?.account?.id) {
    setWorkspaceOwner(connection.account);
    return connection.account;
  }
  const engine = await getMeta('engine');
  if (engine?.accountId) {
    const previous = { id: engine.accountId, name: '', email: '' };
    setWorkspaceOwner(previous);
    return previous;
  }
  return null;
}

export async function isReconnectRequired() {
  const state = await readState();
  return Boolean(state.connection && state.reconnect && state.reconnect.revision === state.revision);
}

export async function beginConnection(options = {}) {
  const session = getSession();
  if (session && !currentAccountSession()) {
    return beginIdentitySignIn();
  }
  if (currentAccountSession()) return startAuthorization({ ...options, drive: true });
  return startAuthorization(options);
}

async function startAuthorization({ publishing = false, publishScope = false, identity = false, drive = false, different = false } = {}) {
  const serviceUrl = await getAuthServiceUrl();
  if (!serviceUrl) {
    throw authError('not_configured', 'Configure the Google Drive authentication service URL before connecting.');
  }
  const current = new URL(window.location.href);
  if (!current.pathname.startsWith('/Learnium-2/')) {
    throw authError('invalid_return_url', 'Connect Google Drive from a Learnium 2 page.');
  }
  const state = randomToken();
  const verifier = randomToken();
  const challenge = encode64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const snapshot = identity ? { connection: null, revision: null } : await readState();
  if (publishing && !snapshot.connection) throw disconnectedError();
  const account = currentAccountSession();
  const linked = account?.state?.drive;
  const loginHint = drive && !different ? (linked?.email || account?.user?.email || '') : '';

  let originalHash = current.hash;
  if (new URLSearchParams(originalHash.slice(1)).has(RETURN_PARAM)) originalHash = '';

  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({
      state,
      verifier,
      serviceUrl,
      revision: snapshot.revision,
      originalHash,
      ...(publishing ? { publishing: true, accountId: snapshot.connection.account.id } : {}),
      ...(identity ? { identity: true, sourceWorkspace: getWorkspaceId(), sourceSession: getSession()?.id || null } : {}),
      ...(drive ? { drive: true, sourceSession: account.id, learniumAccount: account.user.id } : {}),
      createdAt: Date.now(),
    }));
  } catch {
    throw authError('storage_unavailable', 'Learnium could not save the sign-in request. Allow browser storage and try again.');
  }

  const start = new URL('/auth/start', serviceUrl);
  start.search = new URLSearchParams({
    return_to: `${current.origin}${current.pathname}${current.search}`,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...(publishing || publishScope || (drive && linked?.scope?.split(/\s+/).includes(PUBLISH_SCOPE)) ? { publishing: '1' } : {}),
    ...(identity ? { mode: 'identity' } : drive ? { mode: 'drive' } : {}),
    ...(loginHint ? { login_hint: loginHint } : {}),
  }).toString();
  window.location.assign(start.href);
}

function rememberAuthEvent(event) {
  try {
    if (localStorage.getItem('learnium2-usage-statistics') === 'off') return;
    const events = JSON.parse(sessionStorage.getItem('learnium2-auth-events') || '[]');
    sessionStorage.setItem('learnium2-auth-events', JSON.stringify([...events, event].slice(-5)));
  } catch { /* Statistics are optional. */ }
}

export async function completeConnection() {
  const current = new URL(window.location.href);
  const params = new URLSearchParams(current.hash.slice(1));
  if (!params.has(RETURN_PARAM)) {
    return activeCompletion ? activeCompletion : false;
  }

  const pending = readPending();
  const state = params.get('state');
  const matches = Boolean(pending && typeof state === 'string' && state === pending.state);

  current.hash = matches && typeof pending.originalHash === 'string' ? pending.originalHash : '';
  window.history.replaceState(window.history.state, '', `${current.pathname}${current.search}${current.hash}`);

  const completion = (async () => {
    if (!matches) {
      throw authError('invalid_flow', 'This Google request does not match a request started in this tab. Please try again.');
    }
    clearPending();
    const identityError = 'Google sign-in could not be completed or has expired. Please try again.';
    if (!Number.isFinite(pending.createdAt) || Date.now() - pending.createdAt > FLOW_TTL ||
        pending.createdAt > Date.now() + 60000) {
      throw authError('invalid_flow', pending.identity ? identityError : RETURN_ERRORS.invalid_flow);
    }
    if (params.has('error')) {
      const code = params.get('error');
      const known = Object.hasOwn(RETURN_ERRORS, code);
      if (pending.identity && code === 'access_denied') throw authError(code, 'Google sign-in was cancelled. You can try again or continue as a guest.');
      if (pending.identity && code !== 'not_configured') throw authError(known ? code : 'invalid_flow', identityError);
      throw authError(known ? code : 'invalid_flow', known ? RETURN_ERRORS[code] : RETURN_ERRORS.invalid_flow);
    }
    const packageValue = params.get('package');
    if (!packageValue) throw authError('invalid_flow', pending.identity ? identityError : RETURN_ERRORS.invalid_flow);

    const data = await post(pending.serviceUrl, '/auth/complete', {
      package: packageValue,
      state: pending.state,
      verifier: pending.verifier,
    });
    if (pending.identity) {
      if (typeof data.session !== 'string' || !data.user?.id) {
        throw authError('service_error', 'The Learnium service needs an update before you can sign in.');
      }
      if (!identityHandler) throw authError('invalid_flow', RETURN_ERRORS.invalid_flow);
      rememberAuthEvent('sign_in');
      return identityHandler(data, pending);
    }
    if (typeof data.credential !== 'string' || !data.credential ||
        !data.account || typeof data.account.id !== 'string' || !data.account.id) {
      throw authError('service_error', 'The Google Drive authentication service returned an invalid connection. Please connect again.');
    }

    if (pending.drive) {
      const account = currentAccountSession();
      if (!account || account.id !== pending.sourceSession || account.user.id !== pending.learniumAccount) {
        throw authError('connection_changed', 'Your Learnium account changed. Sign in and connect Google Drive again.');
      }
      const state = await accountRequest('/drive/link', {
        method: 'POST',
        body: { credential: data.credential, scope: data.scope || '' },
        session: account,
      });
      cacheAccountState(state, account.id);
      await applyDriveState(state, account.workspace);
      return true;
    }

    if (pending.publishing) {
      if (data.account.id !== pending.accountId) {
        throw authError('connection_changed', 'Choose the same Google account that you use for Learnium to enable publishing. Your existing connection is unchanged.');
      }
      if (typeof data.scope !== 'string' || !data.scope.split(/\s+/).includes(PUBLISH_SCOPE)) {
        throw authError('insufficient_scope', 'Permission to publish challenges was not granted. Your existing Google Drive connection is unchanged.');
      }
    }

    const revision = randomToken();
    const cache = tokenCache(data, revision);
    const connection = {
      credential: data.credential,
      serviceUrl: normalizeAuthServiceUrl(pending.serviceUrl),
      account: {
        id: data.account.id,
        email: typeof data.account.email === 'string' ? data.account.email : '',
        name: typeof data.account.name === 'string' ? data.account.name : '',
      },
      connectedAt: new Date().toISOString(),
      ...(pending.publishing ? { scope: data.scope } : {}),
    };
    const owner = await resolveWorkspaceOwner();
    const existingWorkspace = listWorkspaces().find((ws) => ws.owner?.id === connection.account.id);
    const targetWorkspace = owner?.id === connection.account.id
      ? getWorkspaceId()
      : existingWorkspace?.id || (owner ? createWorkspace({ owner: connection.account }) : getWorkspaceId());

    if (targetWorkspace !== getWorkspaceId()) {
      const currentState = await readState();
      if (currentState.revision !== (pending.revision ?? null)) {
        throw authError('connection_changed', 'The Google Drive connection changed while signing in. Please connect again.');
      }
      await syncTransaction('meta', 'readwrite', (tx) => {
        const store = tx.objectStore('meta');
        put(store, 'connection', connection);
        put(store, TOKEN_KEY, cache);
        put(store, REVISION_KEY, revision);
        store.delete(RECONNECT_KEY);
      }, targetWorkspace);
      setWorkspaceOwner(connection.account, targetWorkspace);
      // Leave the previous account's local data in its own workspace.
      await syncTransaction('meta', 'readwrite', (tx) => {
        const store = tx.objectStore('meta');
        store.delete('connection');
        store.delete(TOKEN_KEY);
        store.delete(RECONNECT_KEY);
        put(store, REVISION_KEY, randomToken());
      });
      selectWorkspace(targetWorkspace);
      rememberAuthEvent('sign_in');
      try {
        sessionStorage.setItem('learnium2-account-message', `Signed in as ${connection.account.email || connection.account.name || 'Google user'}. Your Google accounts keep separate profiles.`);
      } catch { /* The account is still connected. */ }
      window.location.reload();
      return new Promise(() => {});
    }

    const saved = await updateIfCurrent(pending.revision ?? null, (store) => {
      put(store, 'connection', connection);
      put(store, TOKEN_KEY, cache);
      put(store, REVISION_KEY, revision);
      store.delete(RECONNECT_KEY);
    });
    if (!saved) {
      throw authError('connection_changed', 'The Google Drive connection changed while signing in. Please connect again.');
    }
    activeTokenRequest = null;
    setWorkspaceOwner(connection.account);
    if (!pending.publishing) rememberAuthEvent('sign_in');
    return true;
  })();

  activeCompletion = completion;
  try {
    return await completion;
  } finally {
    if (activeCompletion === completion) activeCompletion = null;
  }
}

async function throwChanged() {
  if (!(await getConnection())) throw disconnectedError();
  throw changedError();
}

async function obtainToken(entry) {
  const initial = await readState();
  if (!initial.connection) throw disconnectedError();
  if (getSession() && (!currentAccountSession() || !initial.connection.managed)) throw disconnectedError();

  const check = (state) => {
    if (!state.connection) throw disconnectedError();
    if (state.revision !== initial.revision) throw changedError();
  };

  if (!entry.force && validCache(initial)) {
    entry.phase = 'cached';
    return initial.cache.accessToken;
  }

  const refresh = async () => {
    const state = await readState();
    check(state);

    if (validCache(state)) {
      // Another tab may have refreshed while this tab waited for the lock.
      const refreshedElsewhere = state.cache.accessToken !== initial.cache?.accessToken;
      if (!entry.force || refreshedElsewhere) {
        entry.phase = 'cached';
        return state.cache.accessToken;
      }
    }

    if (!entry.force && state.reconnect && state.reconnect.revision === state.revision) {
      throw reconnectError();
    }

    entry.phase = 'refreshing';
    let data;
    try {
      if (state.connection.managed) {
        const account = currentAccountSession();
        if (!account) throw disconnectedError();
        data = await accountRequest('/drive/token', { method: 'POST', body: { force: Boolean(entry.force) }, session: account });
        if (currentAccountSession()?.id !== account.id) throw disconnectedError();
      } else {
        data = await post(state.connection.serviceUrl, '/auth/refresh', {
          credential: state.connection.credential,
        });
      }
    } catch (error) {
      if (error.code === 'reconnect_required') {
        let newerToken;
        const applied = await updateIfCurrent(state.revision, (store, connection) => {
          if (!connection) return;
          // Preserve a credential rotated by another tab.
          if (connection.credential !== state.connection.credential) {
            newerToken = true;
            return;
          }
          store.delete(TOKEN_KEY);
          put(store, RECONNECT_KEY, { revision: state.revision });
        });
        if (!applied) await throwChanged();
        if (newerToken) throw changedError();
      }
      throw error;
    }

    const cache = tokenCache(data, state.revision);
    const credential = data.credential === undefined ? state.connection.credential : data.credential;
    if (!state.connection.managed && (typeof credential !== 'string' || !credential)) {
      throw authError('service_error', 'The Google Drive authentication service returned an invalid connection. Please try again.');
    }

    let conflict = false;
    const applied = await updateIfCurrent(state.revision, (store, connection) => {
      if (!connection) {
        conflict = true;
        return;
      }
      if (connection.credential !== state.connection.credential) {
        // Another tab rotated the credential. Keep its newer stored credential.
        if (credential !== state.connection.credential && credential !== connection.credential) {
          conflict = true;
          return;
        }
      } else if (credential !== connection.credential) {
        put(store, 'connection', { ...connection, credential });
      }
      put(store, TOKEN_KEY, cache);
      store.delete(RECONNECT_KEY);
    });
    if (!applied) await throwChanged();
    if (conflict) throw changedError();
    entry.phase = 'refreshed';
    return cache.accessToken;
  };

  const locks = globalThis.navigator?.locks;
  if (locks && typeof locks.request === 'function') {
    return locks.request(workspaceKey('learnium-2-drive-auth-refresh'), refresh);
  }
  return refresh();
}

export async function getAccessToken({ force = false } = {}) {
  force = Boolean(force);
  while (activeTokenRequest) {
    const active = activeTokenRequest;
    if (!force || active.force || active.phase === 'refreshing' || active.phase === 'refreshed') {
      return active.promise;
    }
    if (active.phase === 'reading') {
      active.force = true;
      return active.promise;
    }
    // The active request selected a cached token. Wait, then perform a forced refresh.
    await active.promise.catch(() => undefined);
  }

  const entry = { force, phase: 'reading', promise: null };
  activeTokenRequest = entry;
  entry.promise = (async () => {
    try {
      return await obtainToken(entry);
    } finally {
      if (activeTokenRequest === entry) activeTokenRequest = null;
    }
  })();
  return entry.promise;
}

export async function disconnectConnection() {
  const account = currentAccountSession();
  const existing = await getMeta('connection');
  if (account && existing?.managed) {
    // Disconnecting Drive applies to the account because its authorisation is stored in Cloudflare.
    const state = await accountRequest('/drive/disconnect', { method: 'POST', session: account });
    cacheAccountState(state, account.id);
    clearPending();
    await clearLocalDriveConnection();
    return { disconnected: true, notified: true };
  }
  clearPending();
  activeTokenRequest = null;
  const revision = randomToken();
  const connection = await syncTransaction('meta', 'readwrite', async (tx) => {
    const store = tx.objectStore('meta');
    const row = await idbRequest(store.get('connection'));
    store.delete('connection');
    store.delete(TOKEN_KEY);
    store.delete(RECONNECT_KEY);
    put(store, REVISION_KEY, revision);
    return row?.value || null;
  });
  activeTokenRequest = null;

  if (!connection) return { disconnected: true, notified: false };
  try {
    await post(connection.serviceUrl, '/auth/disconnect', { credential: connection.credential });
    return { disconnected: true, notified: true };
  } catch {
    // Local disconnection succeeds even when the device is offline.
    return { disconnected: true, notified: false };
  }
}
