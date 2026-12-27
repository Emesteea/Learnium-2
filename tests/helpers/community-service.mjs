import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

export const CLIENT_ID = '376239237944-9iru463jsmsbsek7h8ln08v1s8ipicg0.apps.googleusercontent.com';

export function createDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  function prepare(sql) {
    let args = [];
    const execute = () => {
      const statement = sqlite.prepare(sql);
      if (/^\s*(SELECT|WITH)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) {
        return { results: statement.all(...args).map((row) => ({ ...row })), meta: { changes: 0 }, success: true };
      }
      const result = statement.run(...args);
      return { results: [], meta: { changes: Number(result.changes) }, success: true };
    };
    const api = {
      bind(...values) {
        args = values.map((value) => {
          if (value === undefined) throw new Error('D1 does not accept undefined bindings.');
          return value;
        });
        return api;
      },
      async first(column) {
        const row = execute().results[0] || null;
        return column && row ? row[column] : row;
      },
      async all() { return execute(); },
      async run() { return execute(); },
      execute,
    };
    return api;
  }
  return {
    sqlite,
    prepare,
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export function createGoogle() {
  const users = new Map();
  const files = new Map();
  let sequence = 0;

  function addUser(name, email = `${name}@example.com`) {
    users.set(`token-${name}`, { id: `google-${name}`, email, name });
    return `token-${name}`;
  }
  addUser('owner');
  addUser('alice');
  addUser('bob');
  addUser('moderator');

  const json = (data, status = 200) => Response.json(data, { status });

  async function handle(input, options = {}) {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input));
    const method = options.method || request?.method || 'GET';
    const headers = new Headers(options.headers || request?.headers || {});
    const body = options.body !== undefined ? options.body : request && !['GET', 'HEAD'].includes(method) ? await request.text() : undefined;
    const token = (headers.get('authorization') || '').replace(/^Bearer /, '');
    const user = users.get(token);

    if (url.href === 'https://openidconnect.googleapis.com/v1/userinfo') {
      if (!user) return json({}, 401);
      return json({ sub: `sub-${user.id}`, email: user.email, email_verified: true, name: user.name });
    }
    if (url.href === 'https://oauth2.googleapis.com/tokeninfo') {
      const access = new URLSearchParams(String(body || '')).get('access_token');
      if (!users.has(access)) return json({ error: 'invalid_token' }, 400);
      return json({ aud: CLIENT_ID, azp: CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file', expires_in: '3600' });
    }
    if (url.hostname === 'drive.usercontent.google.com' || url.hostname === 'drive.google.com') {
      const file = files.get(url.searchParams.get('id'));
      if (!file || file.trashed || !file.permissions.some((p) => p.type === 'anyone')) return new Response('Not found', { status: 404 });
      return new Response(file.content, { headers: { 'Content-Type': 'application/json' } });
    }
    if (url.hostname !== 'www.googleapis.com') return null;
    if (url.pathname === '/drive/v3/about') {
      if (!user) return json({}, 401);
      return json({ user: { permissionId: user.id, emailAddress: user.email, displayName: user.name } });
    }

    const metadata = (file) => {
      const { content, owner, ...rest } = file;
      return { ...rest, ownedByMe: owner === user?.id, size: String(Buffer.byteLength(content || '')) };
    };
    const create = (meta, content = '') => {
      const file = {
        ...meta, id: `drive-file-${String(++sequence).padStart(8, '0')}`,
        content, owner: user.id, trashed: false,
        permissions: [{ id: 'owner', type: 'user', role: 'owner' }],
      };
      files.set(file.id, file);
      return file;
    };

    if (url.pathname === '/drive/v3/changes/startPageToken') return json({ startPageToken: '1' });
    if (url.pathname === '/drive/v3/changes') return json({ changes: [], newStartPageToken: '1' });
    if (url.pathname === '/drive/v3/files/generateIds') return json({ ids: [`generated-file-${++sequence}`] });

    if (url.pathname === '/drive/v3/files') {
      if (!user) return json({}, 401);
      if (method === 'GET') {
        const q = url.searchParams.get('q') || '';
        const app = q.match(/value='([^']+)'/)?.[1];
        const folder = q.includes("mimeType = 'application/vnd.google-apps.folder'");
        return json({ files: [...files.values()].filter((f) => f.owner === user.id && !f.trashed &&
          (!app || f.appProperties?.learniumApp === app) &&
          (!folder || f.mimeType === 'application/vnd.google-apps.folder')).map(metadata) });
      }
      if (method === 'POST') return json(metadata(create(JSON.parse(body))));
    }
    if (url.pathname === '/upload/drive/v3/files' && method === 'POST') {
      if (!user) return json({}, 401);
      if (url.searchParams.get('uploadType') === 'resumable') {
        const file = create(JSON.parse(body));
        return new Response('', { status: 200, headers: { Location: `https://www.googleapis.com/upload/session/${file.id}` } });
      }
      if (body instanceof Uint8Array || body instanceof ArrayBuffer) {
        const buffer = Buffer.from(body instanceof ArrayBuffer ? new Uint8Array(body) : body);
        const boundary = (headers.get('content-type') || '').split('boundary=')[1];
        const firstEnd = buffer.indexOf('\r\n\r\n');
        const separator = Buffer.from(`\r\n--${boundary}`);
        const firstBoundaryEnd = buffer.indexOf(separator, firstEnd);
        const meta = JSON.parse(buffer.subarray(firstEnd + 4, firstBoundaryEnd).toString('utf8'));
        const secondStart = buffer.indexOf('\r\n\r\n', firstBoundaryEnd + 2) + 4;
        const end = buffer.lastIndexOf(Buffer.from(`\r\n--${boundary}--`));
        return json(metadata(create(meta, buffer.subarray(secondStart, end))));
      }
      const text = String(body);
      const boundary = (headers.get('content-type') || '').split('boundary=')[1];
      const parts = text.split(`--${boundary}`);
      const extract = (part) => part.slice(part.indexOf('\r\n\r\n') + 4, -2);
      const meta = JSON.parse(extract(parts[1]));
      const file = create(meta, extract(parts[2]));
      if (meta.id) {
        files.delete(file.id);
        file.id = meta.id;
        files.set(file.id, file);
      }
      return json(metadata(file));
    }
    if (url.pathname.startsWith('/upload/session/')) {
      const file = files.get(url.pathname.split('/').pop());
      if (!file || !user || file.owner !== user.id) return json({}, 404);
      file.content = body instanceof Uint8Array ? Buffer.from(body) : body instanceof ArrayBuffer ? Buffer.from(body) : String(body);
      return json(metadata(file));
    }
    const match = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)(?:\/permissions(?:\/([^/]+))?)?$/);
    if (match) {
      if (!user) return json({}, 401);
      const file = files.get(decodeURIComponent(match[1]));
      if (!file || file.owner !== user.id) return json({}, 404);
      if (url.pathname.includes('/permissions')) {
        if (method === 'POST') {
          const permission = { id: 'anyoneWithLink', ...JSON.parse(body) };
          file.permissions.push(permission);
          return json(permission);
        }
        if (method === 'DELETE') {
          file.permissions = file.permissions.filter((p) => p.id !== decodeURIComponent(match[2]));
          return new Response(null, { status: 204 });
        }
      }
      if (method === 'DELETE') {
        files.delete(file.id);
        return new Response(null, { status: 204 });
      }
      if (url.searchParams.get('alt') === 'media') return new Response(file.content, { headers: { 'Content-Type': 'application/json' } });
      return json(metadata(file));
    }
    return json({ error: { message: `Unhandled mock request: ${method} ${url.pathname}` } }, 404);
  }

  function addPublication(userName, pack) {
    const content = JSON.stringify(pack);
    const file = {
      id: `drive-file-${String(++sequence).padStart(8, '0')}`,
      name: 'challenge.json', mimeType: 'application/json', content,
      owner: `google-${userName}`, trashed: false,
      appProperties: { learniumApp: 'learnium-2-community', kind: 'challenge', sha256: createHash('sha256').update(content).digest('hex') },
      permissions: [{ id: 'owner', type: 'user', role: 'owner' }, { id: 'anyoneWithLink', type: 'anyone', role: 'reader' }],
    };
    files.set(file.id, file);
    return file.id;
  }

  return { users, files, handle, addUser, addPublication };
}

export function samplePackage(title = 'Chess fundamentals', moduleId = 'chess') {
  return {
    format: 'learnium-community-challenge', formatVersion: 1, moduleId,
    challenge: { title, description: 'Learn the basics.', objective: '' },
    entries: [{ id: 'entry-1', parentId: null, type: 'item', title: 'Getting started', sortOrder: 0 }],
    assets: [], annotations: [], attribution: null,
  };
}
