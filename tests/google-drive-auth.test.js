import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import worker from '../workers/google-drive-auth/worker.js';

// Supply Vite's build-time environment when running the app modules in Node.
const viteEnv = {};
globalThis.__learniumTestViteEnv = viteEnv;
const configHooks = registerHooks({
  load(url, context, nextLoad) {
    if (url === new URL('../src/core/sync/config.js', import.meta.url).href) {
      const source = readFileSync(fileURLToPath(url), 'utf8')
        .replaceAll('import.meta.env', 'globalThis.__learniumTestViteEnv');
      return { format: 'module', source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const SERVICE = 'https://learnium-auth.example.workers.dev';
const APP = 'https://emesteea.github.io';
const CLIENT_ID = '376239237944-9iru463jsmsbsek7h8ln08v1s8ipicg0.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const SECRET = 'test-client-secret-never-send-to-browser';

// Minimal IndexedDB implementation covering the operations used by sync storage.
function createIndexedDB() {
  const databases = new Map();

  function open(name, version) {
    const request = {};
    setTimeout(() => {
      let database = databases.get(name);
      const upgrade = !database;
      if (!database) {
        database = { name, version, stores: new Map(), queue: Promise.resolve() };
        databases.set(name, database);
      }
      const db = {
        name,
        version,
        objectStoreNames: { contains: (store) => database.stores.has(store) },
        createObjectStore(store, options) {
          database.stores.set(store, { keyPath: options.keyPath, data: new Map() });
        },
        close() {},
        transaction(stores, mode = 'readonly') {
          const names = Array.isArray(stores) ? stores : [stores];
          for (const store of names) {
            if (!database.stores.has(store)) throw new Error(`Unknown store: ${store}`);
          }
          return createTransaction(database, names, mode);
        },
      };
      request.result = db;
      if (upgrade) request.onupgradeneeded?.({ target: request });
      request.onsuccess?.({ target: request });
    }, 0);
    return request;
  }

  function createTransaction(database, names, mode) {
    let finished = false;
    let started = false;
    let scheduled = false;
    const operations = [];
    let release;
    let snapshot;

    const previous = database.queue;
    database.queue = new Promise((resolve) => { release = resolve; });

    const tx = {
      error: null,
      objectStore(name) {
        if (!names.includes(name)) throw new Error(`Store ${name} is not part of this transaction.`);
        const definition = database.stores.get(name);
        const enqueue = (action, write = false) => {
          if (finished) throw new Error('Transaction is inactive.');
          if (write && mode !== 'readwrite') throw new Error('Transaction is read-only.');
          const request = { result: undefined, error: null };
          operations.push({ request, action });
          schedule();
          return request;
        };
        return {
          keyPath: definition.keyPath,
          get: (key) => enqueue(() => structuredClone(definition.data.get(key))),
          getAll: () => enqueue(() => structuredClone([...definition.data.values()])),
          put: (value) => {
            const copy = structuredClone(value);
            return enqueue(() => {
              definition.data.set(copy[definition.keyPath], copy);
              return copy[definition.keyPath];
            }, true);
          },
          delete: (key) => enqueue(() => { definition.data.delete(key); }, true),
        };
      },
      abort() {
        if (finished) throw new Error('Transaction is inactive.');
        finished = true;
        operations.length = 0;
        setTimeout(() => {
          if (snapshot) {
            for (const [name, data] of snapshot) database.stores.get(name).data = data;
          }
          previous.then(() => {
            tx.onabort?.({ target: tx });
            release();
          });
        }, 0);
      },
    };

    function schedule() {
      if (!started || scheduled || finished) return;
      scheduled = true;
      setTimeout(step, 0);
    }

    function step() {
      scheduled = false;
      if (finished) return;
      const operation = operations.shift();
      if (operation) {
        try {
          operation.request.result = operation.action();
          operation.request.onsuccess?.({ target: operation.request });
        } catch (error) {
          operation.request.error = error;
          tx.error = error;
          operation.request.onerror?.({ target: operation.request });
          tx.onerror?.({ target: operation.request });
          if (!finished) tx.abort();
        }
        schedule();
        return;
      }
      finished = true;
      tx.oncomplete?.({ target: tx });
      release();
    }

    previous.then(() => {
      if (finished) return;
      snapshot = new Map(names.map((name) => [name, structuredClone(database.stores.get(name).data)]));
      started = true;
      schedule();
    });
    return tx;
  }

  return { open, databases };
}

const originalGlobals = new Map();
function setGlobal(name, value) {
  if (!originalGlobals.has(name)) {
    originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  }
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}

let storage;
let config;
let auth;
let env;
let google;
let cookies;
let session;
let moduleVersion = 0;

function setLocation(href) {
  const url = new URL(href);
  window.location = {
    href: url.href,
    origin: url.origin,
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    assign(target) { window.location.redirectedTo = target; },
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function rememberCookies(response) {
  for (const value of response.headers.getSetCookie()) {
    const [pair, ...attributes] = value.split(';');
    const index = pair.indexOf('=');
    const name = pair.slice(0, index);
    if (attributes.some((attribute) => attribute.trim() === 'Max-Age=0')) cookies.delete(name);
    else cookies.set(name, pair.slice(index + 1));
  }
}

async function workerGet(url, { sendCookies = true, headers = {} } = {}) {
  const requestHeaders = new Headers(headers);
  if (sendCookies && cookies.size) {
    requestHeaders.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
  }
  const response = await worker.fetch(new Request(url, { headers: requestHeaders }), env);
  rememberCookies(response);
  assertSecurityHeaders(response);
  return response;
}

async function workerPost(path, body, origin = APP) {
  const headers = { 'Content-Type': 'application/json' };
  if (origin !== null) headers.Origin = origin;
  const response = await worker.fetch(new Request(`${SERVICE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  }), env);
  assertSecurityHeaders(response);
  return response;
}

function assertSecurityHeaders(response) {
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
}

async function mockedFetch(input, options = {}) {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  google.calls.push({ url, options });
  assert.ok(options.signal, `Fetch must have a timeout signal: ${url}`);

  if (url.startsWith(`${SERVICE}/`)) {
    if (google.workerOffline) throw new TypeError('Failed to fetch');
    const headers = new Headers(options.headers);
    headers.set('Origin', window.location.origin);
    const response = await worker.fetch(new Request(url, {
      method: options.method,
      headers,
      body: options.body,
      signal: options.signal,
    }), env);
    assertSecurityHeaders(response);
    const text = await response.clone().text();
    google.browserResponses.push(text);
    if (google.afterWorkerResponse) await google.afterWorkerResponse(url, response);
    return response;
  }

  if (url === 'https://oauth2.googleapis.com/token') {
    const params = new URLSearchParams(options.body);
    assert.equal(params.get('client_secret'), env.GOOGLE_CLIENT_SECRET);
    assert.equal(params.get('client_id'), env.GOOGLE_CLIENT_ID || CLIENT_ID);

    if (params.get('grant_type') === 'authorization_code') {
      const code = params.get('code');
      const saved = google.codes.get(code);
      google.codes.delete(code);
      if (!saved) return jsonResponse({ error: 'invalid_grant' }, 400);
      const verifier = params.get('code_verifier') || '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (challenge !== saved.challenge || params.get('redirect_uri') !== saved.redirectUri) {
        return jsonResponse({ error: 'invalid_grant' }, 400);
      }
      const refreshToken = `refresh-secret-${randomUUID()}`;
      google.refreshTokens.add(refreshToken);
      google.issuedRefreshTokens.push(refreshToken);
      const result = {
        access_token: `access-${++google.counter}`,
        refresh_token: refreshToken,
        expires_in: 3600,
        token_type: 'Bearer',
        scope: google.scope,
      };
      if (google.omitRefreshToken) delete result.refresh_token;
      return jsonResponse(result);
    }

    if (params.get('grant_type') === 'refresh_token') {
      google.refreshes++;
      if (google.refreshGate) await google.refreshGate;
      if (google.refreshMode === 'network') throw new TypeError('Failed to fetch');
      if (google.refreshMode === 'server') return jsonResponse({ error: 'internal_failure' }, 503);
      if (google.refreshMode === 'revoked' || !google.refreshTokens.has(params.get('refresh_token'))) {
        return jsonResponse({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400);
      }
      const result = {
        access_token: `access-${++google.counter}`,
        expires_in: 3600,
        token_type: 'Bearer',
        scope: SCOPE,
      };
      if (google.rotate) {
        const rotated = `refresh-secret-${randomUUID()}`;
        google.refreshTokens.delete(params.get('refresh_token'));
        google.refreshTokens.add(rotated);
        google.issuedRefreshTokens.push(rotated);
        result.refresh_token = rotated;
      }
      return jsonResponse(result);
    }
    throw new Error('Unexpected grant type.');
  }

  if (url === 'https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress,displayName)') {
    assert.match(new Headers(options.headers).get('Authorization'), /^Bearer access-/);
    return jsonResponse({
      user: { permissionId: 'google-user-1', emailAddress: 'learner@example.com', displayName: 'Learner' },
    });
  }

  throw new Error(`Unexpected fetch: ${url}`);
}

before(async () => {
  setGlobal('indexedDB', createIndexedDB());
  setGlobal('window', {});
  window.history = {
    state: { page: 'settings' },
    replaceState(state, _title, url) {
      this.state = state;
      setLocation(new URL(url, window.location.href).href);
    },
  };
  setGlobal('sessionStorage', {
    getItem: (key) => session.has(key) ? session.get(key) : null,
    setItem: (key, value) => session.set(key, String(value)),
    removeItem: (key) => session.delete(key),
  });
  setGlobal('navigator', {});
  setGlobal('fetch', mockedFetch);
  storage = await import('../src/core/sync/storage.js');
  config = await import('../src/core/sync/config.js');
});

beforeEach(async () => {
  env = { GOOGLE_CLIENT_SECRET: SECRET };
  cookies = new Map();
  session = new Map();
  google = {
    calls: [],
    codes: new Map(),
    refreshTokens: new Set(),
    issuedRefreshTokens: [],
    browserResponses: [],
    counter: 0,
    refreshes: 0,
    scope: SCOPE,
  };
  setLocation(`${APP}/Learnium-2/?view=settings#drive`);
  for (const store of ['meta', 'records']) {
    await storage.syncTransaction(store, 'readwrite', (tx) => {
      // Clear existing rows through the supported delete operation.
      const objectStore = tx.objectStore(store);
      const request = objectStore.getAll();
      request.onsuccess = () => {
        for (const row of request.result) objectStore.delete(row.key);
      };
    });
  }
  viteEnv.VITE_GOOGLE_AUTH_URL = SERVICE;
  auth = await import(`../src/core/sync/auth.js?test=${++moduleVersion}`);
});

after(() => {
  configHooks.deregister();
  delete globalThis.__learniumTestViteEnv;
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
});

async function authorize({ denied = false } = {}) {
  await auth.beginConnection();
  const startUrl = window.location.redirectedTo;
  assert.ok(startUrl.startsWith(`${SERVICE}/auth/start?`));
  const startResponse = await workerGet(startUrl);
  assert.equal(startResponse.status, 302);
  const googleUrl = new URL(startResponse.headers.get('Location'));
  assert.equal(googleUrl.origin, 'https://accounts.google.com');

  const callback = new URL(googleUrl.searchParams.get('redirect_uri'));
  callback.searchParams.set('state', googleUrl.searchParams.get('state'));
  if (denied) {
    callback.searchParams.set('error', 'access_denied');
  } else {
    const code = `code-${randomUUID()}`;
    google.codes.set(code, {
      challenge: googleUrl.searchParams.get('code_challenge'),
      redirectUri: googleUrl.searchParams.get('redirect_uri'),
    });
    callback.searchParams.set('code', code);
  }
  return { startUrl, startResponse, googleUrl, callback };
}

async function returnFromGoogle(options) {
  const flow = await authorize(options);
  const response = await workerGet(flow.callback.href);
  assert.equal(response.status, 302);
  const location = response.headers.get('Location');
  setLocation(location);
  return { ...flow, location, params: new URLSearchParams(new URL(location).hash.slice(1)) };
}

async function connect() {
  await returnFromGoogle();
  assert.equal(await auth.completeConnection(), true);
  return auth.getConnection();
}

function tamper(value) {
  const parts = value.split('.');
  const bytes = Buffer.from(parts[2], 'base64url');
  bytes[0] ^= 1;
  parts[2] = bytes.toString('base64url');
  return parts.join('.');
}

test('storage uses a separate database and commits or rolls back transactions', async () => {
  const db = indexedDB.databases.get('learnium-2-sync');
  assert.equal(db.version, 1);
  assert.deepEqual([...db.stores.keys()], ['meta', 'records']);
  assert.equal(db.stores.get('meta').keyPath, 'key');
  assert.equal(db.stores.get('records').keyPath, 'key');
  assert.equal(indexedDB.databases.has('chess-notebook-local'), false);

  assert.equal(await storage.getMeta('missing'), undefined);
  await storage.setMeta('example', { count: 1 });
  assert.deepEqual(await storage.getMeta('example'), { count: 1 });
  await storage.deleteMeta('example');
  assert.equal(await storage.getMeta('example'), undefined);

  await storage.syncTransaction(['meta', 'records'], 'readwrite', (tx) => {
    tx.objectStore('records').put({ key: 'record-1', value: 42 });
    tx.objectStore('meta').put({ key: 'cursor', value: 1 });
  });
  assert.deepEqual(await storage.getAllSync('records'), [{ key: 'record-1', value: 42 }]);

  await assert.rejects(storage.syncTransaction('records', 'readwrite', (tx) => {
    tx.objectStore('records').delete('record-1');
    throw new Error('cancel');
  }), /cancel/);
  assert.equal((await storage.getAllSync('records')).length, 1);
});

test('configuration validates and normalizes authentication service URLs', async () => {
  assert.equal(config.GOOGLE_CLIENT_ID, CLIENT_ID);
  assert.equal(config.DRIVE_SCOPE, SCOPE);
  await storage.setMeta('authServiceUrl', 'https://previous.example.com');
  assert.equal(await config.getAuthServiceUrl(), SERVICE);

  viteEnv.VITE_GOOGLE_AUTH_URL = '';
  assert.equal(await config.getAuthServiceUrl(), 'https://learnium-2-auth.emesteea29nov.workers.dev');
  delete viteEnv.VITE_GOOGLE_AUTH_URL;
  assert.equal(await config.getAuthServiceUrl(), 'https://learnium-2-auth.emesteea29nov.workers.dev');

  viteEnv.VITE_GOOGLE_AUTH_URL = ' https://auth.example.com/some/path?x=1#hash ';
  assert.equal(await config.getAuthServiceUrl(), 'https://auth.example.com');
  for (const url of ['http://localhost:8787', 'http://127.0.0.1:8787']) {
    viteEnv.VITE_GOOGLE_AUTH_URL = `${url}/`;
    assert.equal(await config.getAuthServiceUrl(), url);
  }
  for (const url of ['', 'invalid', 'http://example.com', 'http://localhost.example.com',
    'javascript:alert(1)', 'https://user:password@example.com', null]) {
    assert.throws(() => config.normalizeAuthServiceUrl(url), /valid authentication service URL/);
  }
  viteEnv.VITE_GOOGLE_AUTH_URL = 'http://example.com';
  await assert.rejects(config.getAuthServiceUrl(), /valid authentication service URL/);
});

test('health reports whether the worker is configured', async () => {
  assert.deepEqual(await (await workerGet(`${SERVICE}/health`)).json(), { ok: true, configured: true });
  env = {};
  assert.deepEqual(await (await workerGet(`${SERVICE}/health`)).json(), { ok: true, configured: false });
});

test('connects with offline authorization, PKCE, and encrypted persistent credentials', async () => {
  assert.equal(await auth.completeConnection(), false);
  const flow = await returnFromGoogle();
  const query = flow.googleUrl.searchParams;
  assert.equal(query.get('client_id'), CLIENT_ID);
  assert.equal(query.get('scope'), SCOPE);
  assert.equal(query.get('response_type'), 'code');
  assert.equal(query.get('access_type'), 'offline');
  assert.equal(query.get('prompt'), 'consent');
  assert.equal(query.get('code_challenge_method'), 'S256');
  assert.equal(query.get('redirect_uri'), `${SERVICE}/auth/callback`);
  assert.equal(query.get('include_granted_scopes'), 'false');
  assert.match(flow.startResponse.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax;.*Secure/);

  const returned = new URL(flow.location);
  assert.equal(returned.search, '?view=settings');
  assert.ok(flow.params.get('package'));

  const first = auth.completeConnection();
  assert.equal(window.location.href, `${APP}/Learnium-2/?view=settings#drive`);
  const second = auth.completeConnection();
  assert.equal(await first, true);
  assert.equal(await second, true);

  const connection = await auth.getConnection();
  assert.deepEqual(Object.keys(connection).sort(), ['account', 'connectedAt', 'credential', 'serviceUrl']);
  assert.deepEqual(connection.account, {
    id: 'google-user-1',
    email: 'learner@example.com',
    name: 'Learner',
  });
  assert.equal(connection.serviceUrl, SERVICE);
  assert.ok(Date.parse(connection.connectedAt));

  const exposed = JSON.stringify({
    connection,
    metadata: await storage.getAllSync('meta'),
    responses: google.browserResponses,
    location: flow.location,
  });
  assert.equal(exposed.includes(SECRET), false);
  for (const token of google.issuedRefreshTokens) assert.equal(exposed.includes(token), false);

  const token = await auth.getAccessToken();
  assert.equal(token, 'access-1');
  const reloaded = await import(`../src/core/sync/auth.js?reload=${++moduleVersion}`);
  assert.deepEqual(await reloaded.getConnection(), connection);
  assert.equal(await reloaded.getAccessToken(), token);
  assert.equal(google.refreshes, 0);
  assert.equal(await auth.completeConnection(), false);

  setLocation(flow.location);
  await assert.rejects(auth.completeConnection(), /does not match/);
});

test('refreshes expired tokens, deduplicates concurrent requests, and saves rotated credentials', async () => {
  const connection = await connect();
  const cache = await storage.getMeta('accessToken');
  await storage.setMeta('accessToken', { ...cache, expiresAt: Date.now() - 1 });

  let release;
  google.refreshGate = new Promise((resolve) => { release = resolve; });
  google.rotate = true;
  const requests = [
    auth.getAccessToken(),
    auth.getAccessToken(),
    auth.getAccessToken({ force: true }),
  ];
  release();
  const tokens = await Promise.all(requests);
  assert.deepEqual(tokens, ['access-2', 'access-2', 'access-2']);
  assert.equal(google.refreshes, 1);
  assert.notEqual((await auth.getConnection()).credential, connection.credential);

  google.refreshGate = null;
  google.rotate = false;
  assert.equal(await auth.getAccessToken(), 'access-2');
  assert.deepEqual(
    await Promise.all([auth.getAccessToken({ force: true }), auth.getAccessToken({ force: true })]),
    ['access-3', 'access-3'],
  );
  assert.equal(google.refreshes, 2);

  const reloaded = await import(`../src/core/sync/auth.js?reload=${++moduleVersion}`);
  await storage.deleteMeta('accessToken');
  assert.equal(await reloaded.getAccessToken(), 'access-4');
});

test('network failures preserve the connection and allow later refresh', async () => {
  const connection = await connect();
  google.refreshMode = 'network';
  await assert.rejects(auth.getAccessToken({ force: true }), (error) => error.code === 'upstream_unavailable');
  google.refreshMode = 'server';
  await assert.rejects(auth.getAccessToken({ force: true }), (error) => error.code === 'upstream_unavailable');
  google.workerOffline = true;
  await assert.rejects(auth.getAccessToken({ force: true }), (error) => error.code === 'network_error');

  assert.deepEqual(await auth.getConnection(), connection);
  assert.equal(await auth.isReconnectRequired(), false);
  google.workerOffline = false;
  google.refreshMode = null;
  assert.equal(await auth.getAccessToken({ force: true }), 'access-2');
});

test('revoked refresh tokens require reconnection without deleting local data', async () => {
  const connection = await connect();
  await storage.syncTransaction('records', 'readwrite', (tx) => {
    tx.objectStore('records').put({ key: 'pending', value: 'unsynced change' });
  });
  google.refreshMode = 'revoked';
  await assert.rejects(auth.getAccessToken({ force: true }), (error) => error.code === 'reconnect_required');
  assert.deepEqual(await auth.getConnection(), connection);
  assert.equal(await storage.getMeta('accessToken'), undefined);
  assert.equal(await auth.isReconnectRequired(), true);
  await assert.rejects(auth.getAccessToken(), (error) => error.code === 'reconnect_required');
  assert.equal((await storage.getAllSync('records')).length, 1);

  google.refreshMode = null;
  await connect();
  assert.equal(await auth.isReconnectRequired(), false);
  assert.ok(await auth.getAccessToken());
});

test('disconnect removes local credentials without revoking the Google grant', async () => {
  const first = await connect();
  const second = await connect();
  assert.notEqual(first.credential, second.credential);

  assert.deepEqual(await auth.disconnectConnection(), { disconnected: true, notified: true });
  assert.equal(await auth.getConnection(), null);
  assert.equal(await storage.getMeta('accessToken'), undefined);
  assert.equal(google.calls.some((call) => call.url.includes('/revoke')), false);
  assert.equal(google.refreshTokens.size, 2);
  await assert.rejects(auth.getAccessToken(), (error) => error.code === 'not_connected');

  const otherDevice = await workerPost('/auth/refresh', { credential: first.credential });
  assert.equal(otherDevice.status, 200);

  await connect();
  google.workerOffline = true;
  assert.deepEqual(await auth.disconnectConnection(), { disconnected: true, notified: false });
  assert.equal(await auth.getConnection(), null);
});

test('disconnect during refresh prevents the refresh from restoring credentials', async () => {
  await connect();
  let release;
  let started;
  const start = new Promise((resolve) => { started = resolve; });
  google.refreshGate = new Promise((resolve) => { release = resolve; });
  google.afterWorkerResponse = async () => {};

  const refreshing = auth.getAccessToken({ force: true });
  const rejection = assert.rejects(refreshing, (error) => error.code === 'not_connected');
  const interval = setInterval(() => {
    if (google.refreshes) {
      clearInterval(interval);
      started();
    }
  }, 1);
  await start;
  await auth.disconnectConnection();
  release();
  await rejection;
  assert.equal(await auth.getConnection(), null);
  assert.equal(await storage.getMeta('accessToken'), undefined);
});

test('denied consent and missing Drive permission return clear errors and clean the URL', async () => {
  const existing = await connect();
  await returnFromGoogle({ denied: true });
  await assert.rejects(auth.completeConnection(), (error) => {
    assert.equal(error.code, 'access_denied');
    assert.match(error.message, /permission was denied/);
    return true;
  });
  assert.equal(window.location.href, `${APP}/Learnium-2/?view=settings#drive`);
  assert.deepEqual(await auth.getConnection(), existing);

  google.scope = '';
  await returnFromGoogle();
  await assert.rejects(auth.completeConnection(), /Google Drive permission was not granted/);
  assert.equal(window.location.hash, '#drive');

  google.scope = SCOPE;
  google.omitRefreshToken = true;
  await returnFromGoogle();
  await assert.rejects(auth.completeConnection(), /persistent access/);
  assert.deepEqual(await auth.getConnection(), existing);
});

test('rejects tampered credentials, state, and authorization packages', async () => {
  const flow = await authorize();
  const badCallback = new URL(flow.callback);
  badCallback.searchParams.set('state', tamper(flow.callback.searchParams.get('state')));
  assert.equal((await workerGet(badCallback.href)).status, 400);

  const noCookie = await workerGet(flow.callback.href, { sendCookies: false });
  assert.equal(noCookie.status, 400);

  const response = await workerGet(flow.callback.href);
  const location = response.headers.get('Location');
  const params = new URLSearchParams(new URL(location).hash.slice(1));
  const pending = JSON.parse([...session.values()][0]);
  const body = {
    package: params.get('package'),
    state: pending.state,
    verifier: pending.verifier,
  };

  assert.equal((await workerPost('/auth/complete', { ...body, package: tamper(body.package) })).status, 400);
  assert.equal((await workerPost('/auth/complete', { ...body, verifier: 'a'.repeat(43) })).status, 403);
  assert.equal((await workerPost('/auth/complete', { ...body, state: 'b'.repeat(43) })).status, 403);
  assert.equal((await workerPost('/auth/complete', body, 'http://localhost:5174')).status, 403);

  setLocation(location);
  assert.equal(await auth.completeConnection(), true);
  const connection = await auth.getConnection();
  const tampered = await workerPost('/auth/refresh', { credential: tamper(connection.credential) });
  assert.equal(tampered.status, 401);
  assert.equal((await tampered.json()).error, 'reconnect_required');

  // Encrypted objects cannot be reused for a different purpose.
  assert.equal((await workerPost('/auth/refresh', { credential: body.package })).status, 401);
  assert.equal((await workerPost('/auth/refresh', { credential: connection.credential }, 'http://localhost:5174')).status, 403);

  // Google authorization codes are single-use.
  assert.equal((await workerPost('/auth/complete', body)).status, 400);
});

test('rejects login CSRF and disconnect cancels a pending sign-in', async () => {
  const flow = await returnFromGoogle();
  session.clear();
  await assert.rejects(auth.completeConnection(), /does not match/);
  assert.equal(await auth.getConnection(), null);
  assert.equal(window.location.hash, '');

  setLocation(`${APP}/Learnium-2/`);
  await returnFromGoogle();
  await auth.disconnectConnection();
  await assert.rejects(auth.completeConnection(), /does not match/);

  const another = await returnFromGoogle();
  const params = new URLSearchParams(new URL(another.location).hash.slice(1));
  params.set('state', 'z'.repeat(43));
  setLocation(`${APP}/Learnium-2/#${params}`);
  await assert.rejects(auth.completeConnection(), /does not match/);
  assert.equal(await auth.getConnection(), null);
  assert.ok(flow.location);
});

test('expires abandoned authorization flows', async (t) => {
  const flow = await returnFromGoogle();
  const pending = JSON.parse([...session.values()][0]);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 11 * 60 * 1000);

  const response = await workerPost('/auth/complete', {
    package: flow.params.get('package'),
    state: pending.state,
    verifier: pending.verifier,
  });
  assert.equal(response.status, 400);
  await assert.rejects(auth.completeConnection(), /expired/);
});

test('restricts return origins and paths and supports additional configured origins', async () => {
  const start = (returnTo) => {
    const url = new URL(`${SERVICE}/auth/start`);
    url.search = new URLSearchParams({
      return_to: returnTo,
      state: 's'.repeat(43),
      code_challenge: 'c'.repeat(43),
      code_challenge_method: 'S256',
    }).toString();
    return workerGet(url.href);
  };

  for (const allowed of [
    `${APP}/Learnium-2/`,
    `${APP}/Learnium-2/index.html?x=1`,
    'http://localhost:5174/Learnium-2/',
    'http://127.0.0.1:5174/Learnium-2/',
  ]) {
    assert.equal((await start(allowed)).status, 302, allowed);
  }

  for (const denied of [
    'https://evil.example/Learnium-2/',
    'https://emesteea.github.io.evil.example/Learnium-2/',
    'http://emesteea.github.io/Learnium-2/',
    'http://localhost:5173/Learnium-2/',
    `${APP}/Learnium/`,
    `${APP}/Learnium-2`,
    `${APP}/Learnium-2-other/`,
    `${APP}/Learnium-2/../other/`,
    `${APP}/Learnium-2/%2e%2e/other/`,
    `${APP}/Learnium-2/%252e%252e/other/`,
    `${APP}/Learnium-2/..%2fother/`,
    `${APP}/Learnium-2/..%5cother/`,
    `${APP}/Learnium-2/\\other`,
    'https://user@emesteea.github.io/Learnium-2/',
    '//emesteea.github.io/Learnium-2/',
    'javascript:alert(1)',
  ]) {
    const response = await start(denied);
    assert.equal(response.status, 400, denied);
    assert.equal(response.headers.get('Location'), null);
  }

  env.ALLOWED_ORIGINS = 'https://preview.example.com, https://another.example.com';
  assert.equal((await start('https://preview.example.com/Learnium-2/')).status, 302);
  assert.equal((await start('https://preview.example.com/other/')).status, 400);

  env.GOOGLE_CLIENT_ID = 'custom-client.apps.googleusercontent.com';
  const custom = await start(`${APP}/Learnium-2/`);
  assert.equal(new URL(custom.headers.get('Location')).searchParams.get('client_id'), env.GOOGLE_CLIENT_ID);
});

test('allows CORS only for permitted origins', async () => {
  for (const origin of [APP, 'http://localhost:5174', 'http://127.0.0.1:5174']) {
    const response = await worker.fetch(new Request(`${SERVICE}/auth/refresh`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    }), env);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
    assertSecurityHeaders(response);
  }

  for (const origin of ['https://evil.example', 'null', null]) {
    const response = await workerPost('/auth/refresh', { credential: 'anything' }, origin);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  }
  const preflight = await worker.fetch(new Request(`${SERVICE}/auth/refresh`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
  }), env);
  assert.equal(preflight.status, 403);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), null);
});

test('supports a separate encryption key and requires reconnection after key changes', async () => {
  env.ENCRYPTION_KEY = 'separate-test-encryption-key';
  const connection = await connect();
  assert.equal((await workerPost('/auth/refresh', { credential: connection.credential })).status, 200);

  delete env.ENCRYPTION_KEY;
  const response = await workerPost('/auth/refresh', { credential: connection.credential });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'reconnect_required');
});

test('aborts timed-out Google and worker requests without revoking the connection', async (t) => {
  const connection = await connect();
  const originalSetTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, delay, ...args) => {
    return originalSetTimeout(callback, delay === 15000 || delay === 30000 ? 1 : delay, ...args);
  });

  const originalFetch = globalThis.fetch;
  const hangingFetch = (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { keepAlive: true });
  });

  globalThis.fetch = async (url, options) => {
    if (String(url) === 'https://oauth2.googleapis.com/token') return hangingFetch(url, options);
    return originalFetch(url, options);
  };
  try {
    await assert.rejects(auth.getAccessToken({ force: true }), (error) => error.code === 'upstream_unavailable');
    globalThis.fetch = hangingFetch;
    await assert.rejects(auth.getAccessToken({ force: true }), (error) => error.code === 'network_error');
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(await auth.getConnection(), connection);
  assert.equal(await auth.isReconnectRequired(), false);
});
