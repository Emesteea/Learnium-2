// Shared user activity and comment moderation for the administration panel.
// Activity is read from the existing Community and announcement records.

export const HIDDEN_COMMENT = 2;
const PAGE = 20;
const CATEGORIES = ['comments', 'reactions', 'publications', 'additions', 'reports', 'polls', 'reads', 'feedback'];
const SOURCES = ['community', 'official', 'announcements', 'feedback'];

const COMMENT_SOURCES = {
  community: {
    table: 'community_comments',
    resolve: "UPDATE community_reports SET status='resolved' WHERE target_type='comment' AND target_id=? AND status='open'",
    clear: "UPDATE community_comments SET deleted=1, body='', updated_at=? WHERE id=?",
  },
  announcements: {
    table: 'announcement_comments',
    resolve: "UPDATE announcement_reports SET status='resolved' WHERE comment_id=? AND status='open'",
    clear: "UPDATE announcement_comments SET deleted=1, body='', answer='', updated_at=? WHERE id=?",
  },
};

const commentStatus = (deleted) => (Number(deleted) === HIDDEN_COMMENT ? 'hidden' : Number(deleted) ? 'removed' : 'visible');

export function createActivityService(h) {
  const {
    fail, bad, now, json, str, bodyOf, audit, pageOf, requireRole, canModerate, isOwner,
    authorSql, anonymousSql, actualNameSql, listingSelect, present, validDay, dayOffset, splitList,
  } = h;

  const communityAnonymous = anonymousSql('comment', 'c');
  // Older announcement deletions discarded the author record, so treat those as anonymous.
  const announcementAnonymous = `COALESCE((SELECT a.anonymous FROM community_authors a WHERE a.target_type='announcement-comment' AND a.target_id=c.id), CASE WHEN c.deleted=1 THEN 1 ELSE 0 END)`;
  const anonymousFor = (key) => (key === 'announcements' ? announcementAnonymous : communityAnonymous);

  function commentSelect(key) {
    if (key === 'community') {
      return `SELECT c.id, c.user_id, c.listing_id AS target_id, c.body, c.deleted, c.created_at, c.updated_at,
        CASE WHEN c.parent_id IS NULL THEN 'comment' ELSE 'reply' END AS kind, '' AS answer,
        COALESCE(l.source, 'community') AS source, COALESCE(NULLIF(l.title, ''), 'Deleted challenge') AS title,
        COALESCE(l.status, 'deleted') AS target_status,
        ${authorSql('comment', 'c')} AS shown_name, ${communityAnonymous} AS anonymous,
        (SELECT COUNT(*) FROM community_reports r WHERE r.target_type='comment' AND r.target_id=c.id AND r.status='open') AS open_reports
        FROM community_comments c JOIN community_users u ON u.id=c.user_id
        LEFT JOIN community_listings l ON l.id=c.listing_id`;
    }
    return `SELECT c.id, c.user_id, c.announcement_id AS target_id, c.body, c.deleted, c.created_at, c.updated_at,
      c.kind, c.answer, 'announcements' AS source, COALESCE(a.title, 'Deleted announcement') AS title,
      CASE WHEN a.id IS NULL THEN 'deleted' WHEN a.enabled=1 THEN 'published' ELSE 'unpublished' END AS target_status,
      ${authorSql('announcement-comment', 'c')} AS shown_name, ${announcementAnonymous} AS anonymous,
      (SELECT COUNT(*) FROM announcement_reports r WHERE r.comment_id=c.id AND r.status='open') AS open_reports
      FROM announcement_comments c JOIN community_users u ON u.id=c.user_id
      LEFT JOIN community_announcements a ON a.id=c.announcement_id`;
  }

  function spamSql(user) {
    // Only compare records the viewer may link to the same account.
    const visible = (alias, type) => (isOwner(user) ? '' : ` AND NOT EXISTS (SELECT 1 FROM community_authors x WHERE x.target_type='${type}' AND x.target_id=${alias}.id AND x.anonymous=1)`);
    const count = (condition) => `(
      (SELECT COUNT(*) FROM community_comments o WHERE o.user_id=s.user_id AND o.deleted!=1${visible('o', 'comment')} AND ${condition}) +
      (SELECT COUNT(*) FROM announcement_comments o WHERE o.user_id=s.user_id AND o.deleted!=1${visible('o', 'announcement-comment')} AND ${condition}))`;
    const allowed = isOwner(user) ? 's.deleted!=1' : 's.deleted!=1 AND s.anonymous=0';
    return {
      repeated: `(CASE WHEN ${allowed} AND length(trim(s.body))>0 THEN ${count('lower(trim(o.body))=lower(trim(s.body))')} ELSE 0 END)`,
      burst: `(CASE WHEN ${allowed} THEN ${count("abs(julianday(o.created_at)-julianday(s.created_at)) <= 10.0/1440")} ELSE 0 END)`,
    };
  }

  function filters(url) {
    const get = (key, max = 200) => str(url.searchParams.get(key), 'Filter', max);
    const from = get('from', 10);
    const to = get('to', 10);
    if ((from && !validDay(from)) || (to && !validDay(to)) || (from && to && from > to)) bad('Choose a valid date range.');
    const source = get('source', 30);
    if (source && !SOURCES.includes(source)) bad('Choose a valid source.');
    return {
      q: get('q').toLowerCase(),
      user: get('user', 100),
      userId: get('userId', 100),
      source, from, to,
      page: pageOf(url),
    };
  }

  function where(f, user) {
    const conditions = [];
    const args = [];
    const masked = isOwner(user) ? '0' : 's.anonymous=1';
    const shown = `CASE WHEN ${masked} THEN COALESCE(s.shown_name, '') ELSE ${actualNameSql('u')} END`;
    if (f.q) {
      conditions.push(`instr(lower(COALESCE(s.body,'') || ' ' || COALESCE(s.title,'') || ' ' || COALESCE(s.shown_name,'') || ' ' || ${shown}), ?) > 0`);
      args.push(f.q);
    }
    if (f.user) {
      const value = f.user.toLowerCase();
      conditions.push(`(instr(lower(COALESCE(s.shown_name,'')), ?) > 0 OR (NOT (${masked}) AND (lower(u.id)=? OR instr(lower(u.display_name), ?) > 0
        OR EXISTS (SELECT 1 FROM community_profiles p WHERE p.user_id=u.id AND instr(lower(p.name), ?) > 0))))`);
      args.push(value, value, value, value);
    }
    if (f.userId) {
      conditions.push(`u.id=? AND NOT (${masked})`);
      args.push(f.userId);
    }
    if (f.source) { conditions.push('s.source=?'); args.push(f.source); }
    if (f.from) { conditions.push('s.created_at >= ?'); args.push(`${f.from}T00:00:00.000Z`); }
    if (f.to) { conditions.push('s.created_at < ?'); args.push(`${dayOffset(f.to, 1)}T00:00:00.000Z`); }
    return { conditions, args };
  }

  function actor(row, user, env) {
    const masked = Boolean(row.anonymous) && !isOwner(user);
    if (masked) return { id: '', name: row.shown_name || 'Anonymous learner', role: '', suspended: false, masked: true };
    const role = splitList(env.COMMUNITY_OWNER_IDS).includes(String(row.google_id || '').toLowerCase()) ? 'owner' : row.role;
    return {
      id: row.user_id, name: row.account_name || row.shown_name || 'Deleted user', role,
      suspended: Boolean(row.suspended), masked: false,
      shownAs: row.shown_name && row.shown_name !== row.account_name ? row.shown_name : '',
    };
  }

  const userColumns = `u.role, u.suspended, u.google_id, ${actualNameSql('u')} AS account_name`;

  async function collect(db, queries, page) {
    const limit = page * PAGE + 1;
    const results = await Promise.all(queries.map(async ({ sql, args, tag }) => {
      const rows = await db.all(`${sql} ORDER BY s.created_at DESC, s.id DESC LIMIT ?`, ...args, limit);
      return rows.map((row) => ({ ...row, tag }));
    }));
    const merged = results.flat().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(b.id).localeCompare(String(a.id)));
    return { rows: merged.slice((page - 1) * PAGE, page * PAGE), hasMore: merged.length > page * PAGE };
  }

  function commentView(row, user, env) {
    const flags = [];
    if (Number(row.repeated) >= 2) flags.push('repeated');
    if (Number(row.burst) >= 5) flags.push('frequent');
    return {
      id: row.id,
      key: `${row.tag}:${row.id}`,
      commentSource: row.tag,
      source: row.source,
      kind: row.kind,
      body: row.body,
      answer: row.answer || '',
      status: commentStatus(row.deleted),
      anonymous: Boolean(row.anonymous),
      author: actor(row, user, env),
      target: { id: row.target_id, title: row.title, status: row.target_status },
      openReports: Number(row.open_reports || 0),
      flags,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async function listComments(ctx) {
    const { db, user, url, env } = ctx;
    const f = filters(url);
    const status = url.searchParams.get('status') || '';
    const kind = url.searchParams.get('kind') || '';
    if (status && !['visible', 'hidden', 'removed', 'reported', 'spam'].includes(status)) bad('Choose a valid comment status.');
    if (kind && !['comment', 'reply', 'question'].includes(kind)) bad('Choose a valid comment type.');
    const spam = spamSql(user);
    const keys = Object.keys(COMMENT_SOURCES).filter((key) => !f.source || (f.source === 'announcements') === (key === 'announcements'));
    const queries = f.source === 'feedback' ? [] : keys.map((key) => {
      const { conditions, args } = where(f, user);
      if (status === 'visible') conditions.push('s.deleted=0');
      if (status === 'hidden') conditions.push(`s.deleted=${HIDDEN_COMMENT}`);
      if (status === 'removed') conditions.push('s.deleted=1');
      if (status === 'reported') conditions.push('s.open_reports>0');
      if (status === 'spam') conditions.push(`(${spam.repeated} >= 2 OR ${spam.burst} >= 5)`);
      if (kind) { conditions.push('s.kind=?'); args.push(kind); }
      return {
        tag: key, args,
        sql: `SELECT s.*, ${userColumns}, ${spam.repeated} AS repeated, ${spam.burst} AS burst
          FROM (${commentSelect(key)}) s JOIN community_users u ON u.id=s.user_id
          ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}`,
      };
    });
    const { rows, hasMore } = await collect(db, queries, f.page);
    return json({ items: rows.map((row) => commentView(row, user, env)), page: f.page, hasMore });
  }

  function activitySources(user) {
    const listing = (alias) => `JOIN community_listings l ON l.id=${alias}.listing_id AND l.status!='deleted'`;
    const announcement = (alias) => `JOIN community_announcements a ON a.id=${alias}.announcement_id`;
    const sources = [
      ['comments', 'community', commentSelect('community')],
      ['comments', 'announcements', commentSelect('announcements')],
      ['reactions', 'community', `SELECT r.listing_id || ':' || r.user_id AS id, r.user_id, r.listing_id AS target_id, 'like' AS kind, '' AS body,
        l.source, l.title, l.status AS target_status, r.created_at, NULL AS shown_name, 0 AS anonymous
        FROM community_reactions r ${listing('r')} WHERE r.kind='like'`],
      ['reactions', 'announcements', `SELECT r.announcement_id || ':' || r.user_id AS id, r.user_id, r.announcement_id AS target_id, r.reaction AS kind, '' AS body,
        'announcements' AS source, a.title, 'published' AS target_status, r.created_at, NULL AS shown_name, 0 AS anonymous
        FROM announcement_reactions r ${announcement('r')}`],
      ['additions', 'community', `SELECT r.listing_id || ':' || r.user_id AS id, r.user_id, r.listing_id AS target_id, 'added' AS kind, '' AS body,
        l.source, l.title, l.status AS target_status, r.created_at, NULL AS shown_name, 0 AS anonymous
        FROM community_reactions r ${listing('r')} WHERE r.kind='added'`],
      ['publications', 'community', `SELECT l.id, l.owner_id AS user_id, l.id AS target_id, 'publication' AS kind, l.description AS body,
        l.source, l.title, l.status AS target_status, l.created_at, ${authorSql('listing', 'l')} AS shown_name, ${anonymousSql('listing', 'l')} AS anonymous
        FROM community_listings l JOIN community_users u ON u.id=l.owner_id WHERE l.status!='deleted'`],
      ['reports', 'community', `SELECT r.id, r.reporter_id AS user_id, r.listing_id AS target_id, r.target_type AS kind,
        r.reason || CASE WHEN r.details!='' THEN ': ' || r.details ELSE '' END AS body,
        COALESCE(l.source, 'community') AS source, COALESCE(NULLIF(l.title, ''), 'Deleted challenge') AS title, r.status AS target_status,
        r.created_at, NULL AS shown_name, 0 AS anonymous
        FROM community_reports r LEFT JOIN community_listings l ON l.id=r.listing_id`],
      ['reports', 'announcements', `SELECT r.id, r.reporter_id AS user_id, r.announcement_id AS target_id, 'comment' AS kind,
        r.reason || CASE WHEN r.details!='' THEN ': ' || r.details ELSE '' END AS body,
        'announcements' AS source, a.title, r.status AS target_status, r.created_at, NULL AS shown_name, 0 AS anonymous
        FROM announcement_reports r ${announcement('r')}`],
      ['polls', 'announcements', `SELECT v.announcement_id || ':' || v.block_id || ':' || v.user_id AS id, v.user_id, v.announcement_id AS target_id,
        'vote' AS kind, '' AS body, 'announcements' AS source, a.title, 'published' AS target_status, v.created_at,
        NULL AS shown_name, 0 AS anonymous, v.block_id
        FROM announcement_votes v ${announcement('v')}`],
      ['reads', 'announcements', `SELECT r.announcement_id || ':' || r.user_id AS id, r.user_id, r.announcement_id AS target_id,
        'read' AS kind, '' AS body, 'announcements' AS source, a.title, 'published' AS target_status, r.read_at AS created_at,
        NULL AS shown_name, 0 AS anonymous
        FROM announcement_reads r ${announcement('r')}`],
    ];
    if (isOwner(user)) {
      sources.push(['feedback', 'feedback', `SELECT f.id, f.user_id, f.id AS target_id, 'feedback' AS kind, f.body,
        'feedback' AS source, f.topic AS title, f.status AS target_status, f.created_at,
        ${authorSql('feedback', 'f')} AS shown_name, ${anonymousSql('feedback', 'f')} AS anonymous
        FROM community_feedback f JOIN community_users u ON u.id=f.user_id`]);
    }
    return sources;
  }

  async function listActivity(ctx) {
    const { db, user, url, env } = ctx;
    const f = filters(url);
    const category = url.searchParams.get('category') || '';
    if (category && !CATEGORIES.includes(category)) bad('Choose a valid activity type.');
    if (category === 'feedback') requireRole(user, isOwner);
    const spam = spamSql(user);
    const queries = activitySources(user)
      .filter(([name, key]) => (category ? name === category : name !== 'reads') &&
        (!f.source || (['community', 'official'].includes(f.source) ? key === 'community' : key === f.source)))
      .map(([name, key, select]) => {
        const { conditions, args } = where(f, user);
        const extra = name === 'comments' ? `, ${spam.repeated} AS repeated, ${spam.burst} AS burst` : '';
        return {
          tag: `${name}|${key}`, args,
          sql: `SELECT s.*, ${userColumns}${extra} FROM (${select}) s JOIN community_users u ON u.id=s.user_id
            ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}`,
        };
      });
    const { rows, hasMore } = await collect(db, queries, f.page);
    const publicationIds = rows.filter((row) => row.tag.startsWith('publications|')).map((row) => row.id);
    const listings = new Map();
    if (publicationIds.length) {
      const select = listingSelect(user);
      const found = await db.all(`${select.sql} WHERE l.id IN (SELECT value FROM json_each(?))`, ...select.args, JSON.stringify(publicationIds));
      for (const row of found) listings.set(row.id, present(row, user));
    }
    const items = rows.map((row) => {
      const [name, key] = row.tag.split('|');
      const item = {
        id: `${name}:${key}:${row.id}`,
        category: name,
        area: key,
        source: row.source,
        kind: row.kind,
        recordId: row.id,
        body: row.body || '',
        actor: actor(row, user, env),
        anonymous: Boolean(row.anonymous),
        target: { id: row.target_id, title: row.title, status: row.target_status },
        createdAt: row.created_at,
      };
      if (name === 'comments') item.comment = commentView({ ...row, tag: key }, user, env);
      if (name === 'publications') item.listing = listings.get(row.id) || null;
      if (name === 'polls') item.blockId = row.block_id;
      return item;
    });
    return json({ items, page: f.page, hasMore });
  }

  async function commentHistory(ctx, key, commentId) {
    const { db, user, env } = ctx;
    if (!Object.hasOwn(COMMENT_SOURCES, key)) fail(404, 'not_found', 'This comment no longer exists.');
    const spam = spamSql(user);
    const row = await db.first(`SELECT s.*, ${userColumns}, ${spam.repeated} AS repeated, ${spam.burst} AS burst
      FROM (${commentSelect(key)}) s JOIN community_users u ON u.id=s.user_id WHERE s.id=?`, commentId);
    if (!row) fail(404, 'not_found', 'This comment no longer exists.');
    const reports = await db.all(`SELECT r.id, r.reason, r.details, r.status, r.created_at, ${actualNameSql('u')} AS reporter
      FROM ${key === 'community' ? 'community_reports r LEFT JOIN community_users u ON u.id=r.reporter_id WHERE r.target_type=\'comment\' AND r.target_id=?'
        : 'announcement_reports r LEFT JOIN community_users u ON u.id=r.reporter_id WHERE r.comment_id=?'}
      ORDER BY r.created_at DESC LIMIT 50`, commentId);
    const history = await db.all(`SELECT a.*, ${actualNameSql('u')} AS actor FROM community_audit a
      LEFT JOIN community_users u ON u.id=a.actor_id WHERE a.target_type='comment' AND a.target_id=?
      ORDER BY a.created_at DESC LIMIT 50`, commentId);
    return json({
      comment: commentView({ ...row, tag: key }, user, env),
      reports: reports.map((r) => ({ id: r.id, reason: r.reason, details: r.details, status: r.status, createdAt: r.created_at, reporter: r.reporter || 'Deleted user' })),
      history: history.map((a) => ({ id: a.id, action: a.action, actor: a.actor || 'Deleted user', reason: a.reason, createdAt: a.created_at })),
    });
  }

  function applies(action, deleted) {
    const status = commentStatus(deleted);
    if (action === 'hide') return status === 'visible';
    if (action === 'restore') return status === 'hidden';
    return status !== 'removed';
  }

  function commentStatements(user, key, commentId, action, reason) {
    const source = COMMENT_SOURCES[key];
    const statements = [];
    if (action === 'hide') statements.push([`UPDATE ${source.table} SET deleted=${HIDDEN_COMMENT} WHERE id=? AND deleted=0`, commentId]);
    else if (action === 'restore') statements.push([`UPDATE ${source.table} SET deleted=0 WHERE id=? AND deleted=${HIDDEN_COMMENT}`, commentId]);
    else statements.push([source.clear, now(), commentId]);
    if (action !== 'restore') statements.push([source.resolve, commentId]);
    statements.push(audit(user, `${action}-comment`, 'comment', commentId, reason));
    return statements;
  }

  async function moderateComments(ctx) {
    const { db, user, request } = ctx;
    const body = await bodyOf(request);
    const action = body.action;
    if (!['hide', 'restore', 'remove'].includes(action)) bad('Choose a valid comment action.');
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > PAGE) bad(`Select between 1 and ${PAGE} comments.`);
    const reason = str(body.reason, 'Reason', 1000);
    const seen = new Set();
    const statements = [];
    for (const item of body.items) {
      const key = item?.source;
      if (!Object.hasOwn(COMMENT_SOURCES, key || '')) bad('Choose a valid comment source.');
      const commentId = str(item.id, 'Comment', 100, { required: true });
      if (seen.has(`${key}:${commentId}`)) continue;
      seen.add(`${key}:${commentId}`);
      const row = await db.first(`SELECT deleted FROM ${COMMENT_SOURCES[key].table} WHERE id=?`, commentId);
      if (!row) fail(404, 'not_found', 'This comment no longer exists.');
      if (!applies(action, row.deleted)) fail(409, 'invalid_status', 'This action does not apply to the current state of a selected comment.');
      statements.push(...commentStatements(user, key, commentId, action, reason));
    }
    await db.batch(statements);
    return json({ ok: true, count: seen.size });
  }

  async function moderateUserComments(ctx) {
    const { db, user, request, env } = ctx;
    const body = await bodyOf(request);
    const action = body.action;
    if (!['hide', 'remove'].includes(action)) bad('Choose a valid comment action.');
    const userId = str(body.userId, 'User', 100, { required: true });
    const reason = str(body.reason, 'Reason', 1000, { required: true });
    const other = await db.first('SELECT * FROM community_users WHERE id=?', userId);
    if (!other) fail(404, 'not_found', 'This user no longer exists.');
    const otherOwner = other.role === 'owner' || splitList(env.COMMUNITY_OWNER_IDS).includes(other.google_id.toLowerCase());
    if (otherOwner || other.id === user.id) fail(403, 'forbidden', 'This account cannot be changed here.');
    if (!isOwner(user) && other.role !== 'user') fail(403, 'forbidden', 'Only the owner can moderate all comments from a team member.');
    const statements = [];
    let count = 0;
    for (const [key, source] of Object.entries(COMMENT_SOURCES)) {
      const rows = await db.all(`SELECT c.id FROM ${source.table} c WHERE c.user_id=? AND c.deleted IN (${action === 'hide' ? '0' : `0,${HIDDEN_COMMENT}`})
        ${isOwner(user) ? '' : `AND ${anonymousFor(key)}=0`} ORDER BY c.created_at DESC LIMIT 200`, userId);
      for (const row of rows) {
        statements.push(...commentStatements(user, key, row.id, action, reason));
        count += 1;
      }
    }
    if (!count) fail(409, 'invalid_status', 'This user has no comments that can be changed.');
    statements.push(audit(user, `${action}-user-comments`, 'user', userId, reason));
    await db.batch(statements);
    return json({ ok: true, count });
  }

  async function removeActivity(ctx) {
    const { db, user, request } = ctx;
    const body = await bodyOf(request);
    const targetId = str(body.targetId, 'Content', 100, { required: true });
    const userId = str(body.userId, 'User', 100, { required: true });
    const reason = str(body.reason, 'Reason', 1000);
    let sql;
    let args;
    let type;
    let action;
    if (body.category === 'reactions' && body.area === 'community') {
      sql = "DELETE FROM community_reactions WHERE listing_id=? AND user_id=? AND kind='like'";
      args = [targetId, userId]; type = 'listing'; action = 'remove-like';
    } else if (body.category === 'reactions' && body.area === 'announcements') {
      sql = 'DELETE FROM announcement_reactions WHERE announcement_id=? AND user_id=?';
      args = [targetId, userId]; type = 'announcement'; action = 'remove-reaction';
    } else if (body.category === 'polls' && body.area === 'announcements') {
      sql = 'DELETE FROM announcement_votes WHERE announcement_id=? AND block_id=? AND user_id=?';
      args = [targetId, str(body.blockId, 'Poll', 100, { required: true }), userId]; type = 'announcement'; action = 'remove-vote';
    } else bad('This activity cannot be removed.');
    const [result] = await db.batch([[sql, ...args]]);
    const changes = result?.meta?.changes ?? 1;
    if (!changes) fail(404, 'not_found', 'This activity no longer exists.');
    const [auditSql, ...auditArgs] = audit(user, action, type, targetId, reason ? `${reason} (user ${userId})` : `User ${userId}`);
    await db.run(auditSql, ...auditArgs);
    return json({ ok: true });
  }

  return async function activityRoute(ctx, parts) {
    const section = parts[1];
    if (section !== 'activity' && section !== 'comments') return null;
    requireRole(ctx.user, canModerate);
    const { method } = ctx;
    if (section === 'activity') {
      if (method === 'GET' && parts.length === 2) return listActivity(ctx);
      if (method === 'POST' && parts[2] === 'remove' && parts.length === 3) return removeActivity(ctx);
    } else {
      if (method === 'GET' && parts.length === 2) return listComments(ctx);
      if (method === 'POST' && parts.length === 2) return moderateComments(ctx);
      if (method === 'POST' && parts[2] === 'user' && parts.length === 3) return moderateUserComments(ctx);
      if (method === 'GET' && parts.length === 4) return commentHistory(ctx, parts[2], parts[3]);
    }
    fail(404, 'not_found', 'Unknown administration action.');
  };
}
