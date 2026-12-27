// Learnium 2 Google Drive authentication service.
// This file is self-contained and can be pasted into the Cloudflare dashboard.
// Required encrypted secret: GOOGLE_CLIENT_SECRET.
// Optional secret: ENCRYPTION_KEY. Changing either active key requires users to reconnect.
// Google OAuth authorized redirect URI: https://<your-worker>/auth/callback

const DEFAULT_CLIENT_ID = '376239237944-9iru463jsmsbsek7h8ln08v1s8ipicg0.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const PUBLISH_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DEFAULT_ORIGINS = [
  'https://emesteea.github.io',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
];
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ABOUT_URL = 'https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress,displayName)';
const FLOW_TTL = 10 * 60 * 1000;
const FETCH_TIMEOUT = 15000;
const MAX_BODY = 32768;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const MESSAGES = {
  access_denied: 'Google Drive permission was denied. Allow access to Learnium app data to connect Google Drive.',
  insufficient_scope: 'Google Drive permission was not granted. Connect again and allow access to Learnium app data.',
  invalid_flow: 'The Google Drive sign-in request is invalid or has expired. Please connect again.',
  reconnect_required: 'Your Google Drive connection has expired or was revoked. Please reconnect Google Drive.',
  not_configured: 'The Google Drive authentication service is not configured. Add the GOOGLE_CLIENT_SECRET secret to the worker.',
  offline_access_missing: 'Google did not grant persistent access. Please reconnect Google Drive and approve offline access.',
  upstream_unavailable: 'Google could not be reached or is temporarily unavailable. Please try again.',
  service_error: 'The Google Drive authentication service encountered an error. Please try again.',
};

class AuthError extends Error {
  constructor(code, message, status = 400) {
    super(message || MESSAGES[code] || MESSAGES.service_error);
    this.code = code;
    this.status = status;
  }
}

function encode64(bytes) {
  let binary = '';
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < array.length; i += 8192) {
    binary += String.fromCharCode(...array.subarray(i, i + 8192));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode64(value) {
  if (typeof value !== 'string' || !value || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Invalid encoding.');
  }
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (encode64(bytes) !== value) throw new Error('Invalid encoding.');
  return bytes;
}

function randomToken() {
  return encode64(crypto.getRandomValues(new Uint8Array(32)));
}

async function challengeFor(verifier) {
  return encode64(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)));
}

function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    difference |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return difference === 0;
}

function isToken(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43,128}$/.test(value);
}

function clientId(env) {
  return env.GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;
}

function allowedOrigins(env) {
  const origins = new Set(DEFAULT_ORIGINS);
  for (const entry of String(env.ALLOWED_ORIGINS || '').split(',')) {
    const value = entry.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      if ((url.protocol === 'https:' || url.protocol === 'http:') &&
          !url.username && !url.password &&
          (value === url.origin || value === `${url.origin}/`)) {
        origins.add(url.origin);
      }
    } catch {
      // Ignore invalid configuration entries.
    }
  }
  return origins;
}

function validateReturnUrl(value, env) {
  const invalid = () => new AuthError('invalid_return_url', 'The return address is not allowed.');
  if (typeof value !== 'string' || !value || value.length > 4096 ||
      /[\u0000-\u0020\u007f\\]/.test(value) || !/^https?:\/\//i.test(value)) {
    throw invalid();
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw invalid();
  }
  if (url.username || url.password || !allowedOrigins(env).has(url.origin)) throw invalid();

  // Inspect the original path as well as the normalized path to reject traversal.
  const rawPath = value.match(/^https?:\/\/[^/?#]*([^?#]*)/i)?.[1] || '';
  let path = rawPath;
  try {
    for (let i = 0; i < 5; i++) {
      const decoded = decodeURIComponent(path);
      if (decoded === path) break;
      path = decoded;
      if (i === 4) throw invalid();
    }
  } catch {
    throw invalid();
  }
  if (!rawPath.startsWith('/Learnium-2/') || !url.pathname.startsWith('/Learnium-2/') ||
      !path.startsWith('/Learnium-2/') || /[\\\u0000-\u001f\u007f]/.test(path) ||
      path.split('/').some((segment) => segment === '.' || segment === '..')) {
    throw invalid();
  }
  url.hash = '';
  return url.href;
}

async function encryptionKey(env) {
  if (!env.GOOGLE_CLIENT_SECRET) throw new AuthError('not_configured', MESSAGES.not_configured, 503);
  const separate = Boolean(env.ENCRYPTION_KEY);
  const secret = separate ? env.ENCRYPTION_KEY : env.GOOGLE_CLIENT_SECRET;
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('learnium-2-google-drive-auth-v1'),
      info: encoder.encode(separate
        ? 'learnium-2-google-drive-auth:encryption-key:aes-256-gcm:v1'
        : 'learnium-2-google-drive-auth:client-secret:aes-256-gcm:v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function additionalData(type, env) {
  return encoder.encode(JSON.stringify(['learnium-2-google-drive-auth', 1, type, clientId(env)]));
}

async function seal(type, payload, env) {
  const key = await encryptionKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(type, env) },
    key,
    encoder.encode(JSON.stringify(payload)),
  );
  return `v1.${encode64(iv)}.${encode64(ciphertext)}`;
}

async function unseal(type, value, env) {
  const key = await encryptionKey(env);
  try {
    if (typeof value !== 'string' || value.length > 16384) throw new Error('Invalid package.');
    const parts = value.split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') throw new Error('Invalid package.');
    const iv = decode64(parts[1]);
    if (iv.length !== 12) throw new Error('Invalid package.');
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: additionalData(type, env) },
      key,
      decode64(parts[2]),
    );
    const payload = JSON.parse(decoder.decode(plaintext));
    if (!payload || typeof payload !== 'object') throw new Error('Invalid package.');
    if (type !== 'connection' && (!Number.isFinite(payload.expiresAt) || payload.expiresAt <= Date.now())) {
      throw new Error('Expired package.');
    }
    return payload;
  } catch {
    if (type === 'connection') {
      throw new AuthError('reconnect_required', 'The saved Google Drive connection could not be read. Please reconnect Google Drive.', 401);
    }
    throw new AuthError('invalid_flow');
  }
}

async function googleJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const response = await fetch(url, { ...options, redirect: 'manual', signal: controller.signal });
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new AuthError('upstream_unavailable', MESSAGES.upstream_unavailable, 502);
    }
    if (!data || typeof data !== 'object') {
      throw new AuthError('upstream_unavailable', MESSAGES.upstream_unavailable, 502);
    }
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError('upstream_unavailable', MESSAGES.upstream_unavailable, 502);
  } finally {
    clearTimeout(timer);
  }
}

async function requestGoogleToken(params, env, refreshing = false, identity = false) {
  const result = await googleJson(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      ...params,
      client_id: clientId(env),
      client_secret: env.GOOGLE_CLIENT_SECRET,
    }).toString(),
  });
  if (!result.ok) {
    if (result.status >= 500 || result.status === 429) {
      throw new AuthError('upstream_unavailable', MESSAGES.upstream_unavailable, 502);
    }
    if (result.data.error === 'invalid_grant') {
      if (refreshing) throw new AuthError('reconnect_required', MESSAGES.reconnect_required, 401);
      throw new AuthError('invalid_flow', 'Google could not complete sign-in because the authorization expired or was already used. Please connect again.');
    }
    if (result.data.error === 'invalid_client' || result.data.error === 'unauthorized_client') {
      throw new AuthError('service_configuration', 'Google rejected the authentication service configuration. Check the worker OAuth client ID and client secret.', 502);
    }
    throw new AuthError('upstream_unavailable', MESSAGES.upstream_unavailable, 502);
  }
  const data = result.data;
  if (typeof data.access_token !== 'string' || !data.access_token ||
      !Number.isFinite(Number(data.expires_in)) || Number(data.expires_in) <= 0 ||
      (data.token_type && String(data.token_type).toLowerCase() !== 'bearer')) {
    throw new AuthError('upstream_unavailable', MESSAGES.upstream_unavailable, 502);
  }
  // RFC 6749 allows omitting scope when it is identical to the requested scope.
  if (identity) {
    if (data.scope !== undefined && (typeof data.scope !== 'string' ||
        !data.scope.split(/\s+/).some((s) => s === 'openid' || s === 'email' || s === 'https://www.googleapis.com/auth/userinfo.email'))) {
      throw new AuthError('insufficient_scope', 'Google sign-in permission was not granted. Please try again.', 403);
    }
    return data;
  }
  if (data.scope !== undefined &&
      (typeof data.scope !== 'string' || !data.scope.split(/\s+/).includes(SCOPE))) {
    if (refreshing) throw new AuthError('reconnect_required', MESSAGES.insufficient_scope, 401);
    throw new AuthError('insufficient_scope', MESSAGES.insufficient_scope, 403);
  }
  return data;
}

function accessTokenResponse(data) {
  return {
    accessToken: data.access_token,
    expiresIn: Number(data.expires_in),
    ...(typeof data.scope === 'string' ? { scope: data.scope } : {}),
  };
}

async function readJson(request) {
  const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new AuthError('invalid_request', 'Expected a JSON request.', 415);
  }
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY) {
    throw new AuthError('invalid_request', 'The request is too large.', 413);
  }
  let text = '';
  try {
    if (request.body) {
      const reader = request.body.getReader();
      const chunks = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY) {
          await reader.cancel();
          throw new AuthError('invalid_request', 'The request is too large.', 413);
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      text = decoder.decode(bytes);
    }
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid body.');
    return data;
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError('invalid_request', 'The request body is not valid JSON.');
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location } });
}

function cookieName(flowId) {
  return `learnium_drive_${flowId}`;
}

function cookie(name, value, url, maxAge) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index !== -1 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

function singleParam(url, name) {
  const values = url.searchParams.getAll(name);
  if (values.length > 1) throw new AuthError('invalid_flow');
  return values[0] || '';
}

function appRedirect(returnTo, state, params, env) {
  const target = new URL(validateReturnUrl(returnTo, env));
  target.hash = new URLSearchParams({ learnium_drive_auth: '1', state, ...params }).toString();
  return redirect(target.href);
}

function withCookie(response, value) {
  response.headers.append('Set-Cookie', value);
  return response;
}

async function start(request, url, env) {
  const returnTo = validateReturnUrl(singleParam(url, 'return_to'), env);
  const state = singleParam(url, 'state');
  const challenge = singleParam(url, 'code_challenge');
  const publishing = singleParam(url, 'publishing') === '1';
  const mode = singleParam(url, 'mode');
  if (mode && mode !== 'identity' && mode !== 'drive') throw new AuthError('invalid_flow');
  const loginHint = singleParam(url, 'login_hint');
  if (loginHint.length > 320 || /[\u0000-\u001f]/.test(loginHint)) throw new AuthError('invalid_flow');
  if (!isToken(state) || !/^[A-Za-z0-9_-]{43}$/.test(challenge) ||
      singleParam(url, 'code_challenge_method') !== 'S256') {
    throw new AuthError('invalid_flow');
  }
  if (!env.GOOGLE_CLIENT_SECRET) {
    return appRedirect(returnTo, state, { error: 'not_configured' }, env);
  }

  const flowId = randomToken();
  const browserSecret = randomToken();
  const callback = `${url.origin}/auth/callback`;
  const googleState = await seal('state', {
    returnTo,
    state,
    challenge,
    flowId,
    browserHash: await challengeFor(browserSecret),
    callback,
    ...(publishing ? { publishing: true } : {}),
    ...(mode ? { mode } : {}),
    expiresAt: Date.now() + FLOW_TTL,
  }, env);

  const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  google.search = new URLSearchParams({
    client_id: clientId(env),
    redirect_uri: callback,
    response_type: 'code',
    scope: mode === 'identity' ? 'openid email profile' : publishing ? `${SCOPE} ${PUBLISH_SCOPE}` : SCOPE,
    access_type: mode === 'identity' ? 'online' : 'offline',
    prompt: mode === 'identity' ? 'select_account' : mode === 'drive' && !loginHint ? 'select_account consent' : 'consent',
    ...(loginHint ? { login_hint: loginHint } : {}),
    include_granted_scopes: 'false',
    state: googleState,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString();

  return withCookie(
    redirect(google.href),
    cookie(cookieName(flowId), browserSecret, url, FLOW_TTL / 1000),
  );
}

async function callback(request, url, env) {
  const flow = await unseal('state', singleParam(url, 'state'), env);
  validateReturnUrl(flow.returnTo, env);
  const browserSecret = readCookie(request, cookieName(flow.flowId));
  if (!browserSecret || !equal(await challengeFor(browserSecret), flow.browserHash) ||
      flow.callback !== `${url.origin}/auth/callback`) {
    throw new AuthError('invalid_flow', 'This sign-in was not started in this browser or has expired. Please connect Google Drive again.');
  }

  let response;
  try {
    const error = singleParam(url, 'error');
    if (error) {
      throw new AuthError(error === 'access_denied' ? 'access_denied' : 'invalid_flow');
    }
    const code = singleParam(url, 'code');
    if (!code || code.length > 4096) throw new AuthError('invalid_flow');

    // Defer exchanging the code until the initiating app proves possession of its verifier.
    // The browser receives only a short-lived encrypted authorization code at this stage.
    const packageValue = await seal('package', {
      code,
      state: flow.state,
      challenge: flow.challenge,
      origin: new URL(flow.returnTo).origin,
      callback: flow.callback,
      ...(flow.publishing ? { publishing: true } : {}),
      ...(flow.mode ? { mode: flow.mode } : {}),
      expiresAt: Math.min(flow.expiresAt, Date.now() + 5 * 60 * 1000),
    }, env);
    response = appRedirect(flow.returnTo, flow.state, { package: packageValue }, env);
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    response = appRedirect(flow.returnTo, flow.state, { error: error.code }, env);
  }
  return withCookie(response, cookie(cookieName(flow.flowId), '', url, 0));
}

async function complete(request, env) {
  const body = await readJson(request);
  const pack = await unseal('package', body.package, env);
  const origin = request.headers.get('Origin');
  if (!isToken(body.verifier) || !equal(body.state, pack.state) || origin !== pack.origin ||
      !equal(await challengeFor(body.verifier), pack.challenge)) {
    throw new AuthError('invalid_flow', 'This Google Drive sign-in does not belong to this browser session. Please connect again.', 403);
  }

  const tokens = await requestGoogleToken({
    grant_type: 'authorization_code',
    code: pack.code,
    redirect_uri: pack.callback,
    code_verifier: body.verifier,
  }, env, false, pack.mode === 'identity');

  if (pack.mode === 'identity') {
    const response = await googleJson('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const user = response.data;
    if (!response.ok || typeof user.sub !== 'string' || !user.sub ||
        typeof user.email !== 'string' || !user.email ||
        !(user.email_verified === true || user.email_verified === 'true')) {
      throw new AuthError('upstream_unavailable', 'Google could not verify your account. Please sign in again.', 502);
    }
    const identity = await seal('identity', {
      sub: user.sub,
      email: user.email,
      name: typeof user.name === 'string' ? user.name : '',
      picture: typeof user.picture === 'string' ? user.picture : '',
      origin,
      expiresAt: Date.now() + 5 * 60 * 1000,
    }, env);
    return json({ identity });
  }

  if (pack.publishing && (typeof tokens.scope !== 'string' || !tokens.scope.split(/\s+/).includes(PUBLISH_SCOPE))) {
    throw new AuthError('insufficient_scope', 'Permission to publish challenges was not granted. Your existing Google Drive connection is unchanged.', 403);
  }

  if (typeof tokens.refresh_token !== 'string' || !tokens.refresh_token) {
    throw new AuthError('offline_access_missing', MESSAGES.offline_access_missing, 502);
  }

  const about = await googleJson(ABOUT_URL, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!about.ok) {
    if (about.status === 403) {
      throw new AuthError('drive_unavailable', 'Google Drive could not identify your account. Check that the Google Drive API is enabled and that you granted Drive permission.', 502);
    }
    throw new AuthError('upstream_unavailable', MESSAGES.upstream_unavailable, 502);
  }
  const user = about.data.user;
  if (!user || typeof user.permissionId !== 'string' || !user.permissionId) {
    throw new AuthError('upstream_unavailable', 'Google Drive did not return account information. Please try again.', 502);
  }
  const account = {
    id: user.permissionId,
    email: typeof user.emailAddress === 'string' ? user.emailAddress : '',
    name: typeof user.displayName === 'string' ? user.displayName : '',
  };
  const credential = await seal('connection', {
    refreshToken: tokens.refresh_token,
    account,
    origin,
    id: randomToken(),
  }, env);
  return json({ credential, account, ...accessTokenResponse(tokens) });
}

async function loadConnection(request, body, env) {
  const connection = await unseal('connection', body.credential, env);
  if (connection.origin !== request.headers.get('Origin')) {
    throw new AuthError('invalid_origin', 'This Google Drive connection belongs to a different website.', 403);
  }
  return connection;
}

async function refresh(request, env) {
  const body = await readJson(request);
  const connection = await loadConnection(request, body, env);
  if (connection.managedAccount) {
    throw new AuthError('reconnect_required', 'Sign in to Learnium to use this Google Drive connection.', 401);
  }
  const tokens = await requestGoogleToken({
    grant_type: 'refresh_token',
    refresh_token: connection.refreshToken,
  }, env, true);

  let credential = body.credential;
  if (typeof tokens.refresh_token === 'string' && tokens.refresh_token &&
      tokens.refresh_token !== connection.refreshToken) {
    credential = await seal('connection', { ...connection, refreshToken: tokens.refresh_token }, env);
  }
  return json({ credential, ...accessTokenResponse(tokens) });
}

async function disconnect(request, env) {
  const body = await readJson(request);
  await loadConnection(request, body, env);
  // The worker stores no credentials. Revoking the Google grant would also disconnect
  // other devices and applications using the same OAuth client.
  return json({ ok: true });
}

async function route(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const originAllowed = origin !== null && allowedOrigins(env).has(origin);

  if (request.method === 'OPTIONS') {
    if (!originAllowed) throw new AuthError('invalid_origin', 'This website is not allowed to use the authentication service.', 403);
    const method = request.headers.get('Access-Control-Request-Method');
    if (method && method !== 'GET' && method !== 'POST') {
      throw new AuthError('method_not_allowed', 'Method not allowed.', 405);
    }
    const requestedHeaders = (request.headers.get('Access-Control-Request-Headers') || '')
      .split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (requestedHeaders.some((value) => value !== 'content-type')) {
      throw new AuthError('invalid_request', 'Request headers are not allowed.', 403);
    }
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
      },
    });
  }

  const routes = {
    '/health': ['GET', async () => {
      let configured = false;
      try {
        await encryptionKey(env);
        configured = Boolean(clientId(env));
      } catch {
        configured = false;
      }
      return json({ ok: true, configured });
    }],
    '/auth/start': ['GET', () => start(request, url, env)],
    '/auth/callback': ['GET', () => callback(request, url, env)],
    '/auth/complete': ['POST', () => complete(request, env)],
    '/auth/refresh': ['POST', () => refresh(request, env)],
    '/auth/disconnect': ['POST', () => disconnect(request, env)],
  };

  if (!Object.hasOwn(routes, url.pathname)) {
    throw new AuthError('not_found', 'Not found.', 404);
  }
  const [method, handler] = routes[url.pathname];
  if (request.method !== method) {
    const response = json({ error: 'method_not_allowed', message: 'Method not allowed.' }, 405);
    response.headers.set('Allow', `${method}, OPTIONS`);
    return response;
  }
  if ((origin !== null && !originAllowed) || (method === 'POST' && !originAllowed)) {
    throw new AuthError('invalid_origin', 'This website is not allowed to use the authentication service.', 403);
  }
  return handler();
}

// Used only by the combined Worker. The standalone authentication Worker remains self-contained.
export const authInternals = {
  seal, unseal, loadConnection, requestGoogleToken, googleJson, randomToken,
  allowedOrigins, AuthError, ABOUT_URL,
};

export default {
  async fetch(request, env = {}) {
    let response;
    try {
      response = await route(request, env || {});
    } catch (error) {
      if (error instanceof AuthError) {
        response = json({ error: error.code, message: error.message }, error.status);
      } else {
        response = json({ error: 'service_error', message: MESSAGES.service_error }, 500);
      }
    }
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    response.headers.set('Vary', 'Origin');
    const origin = request.headers.get('Origin');
    if (origin && allowedOrigins(env || {}).has(origin)) {
      response.headers.set('Access-Control-Allow-Origin', origin);
    }
    return response;
  },
};
