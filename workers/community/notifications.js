// Personal notifications and the administration inbox.
// Personal notifications store references. Names and text are read when shown, so anonymous
// authors stay anonymous and removed or hidden content disappears.

const ANNOUNCEMENT_TITLE = "COALESCE(NULLIF(a.title, ''), NULLIF(substr(a.body, 1, 80), ''), 'Untitled announcement')";
const DAY = 86400000;
const PAGE = 20;
const excerpt = (text, max = 160) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
};

export function notificationCleanup(userId) {
  return [
    ['DELETE FROM community_notifications WHERE user_id=? OR target_id IN (SELECT id FROM community_listings WHERE owner_id=?)', userId, userId],
    ["DELETE FROM community_notifications WHERE actor_id=? AND kind IN ('like','comment','reply')", userId],
    ["UPDATE community_notifications SET actor_id='' WHERE actor_id=?", userId],
    ['DELETE FROM admin_inbox_seen WHERE user_id=?', userId],
  ];
}

export function createNotificationService(h) {
  const { fail, bad, now, id, json, str, bodyOf, pageOf, authorSql, isOwner, isAdmin, canModerate, isStaff } = h;
  let cleanedOn = '';
  const expiry = () => new Date(Date.now() - 90 * DAY).toISOString();

  // Returns statements, so callers can spread the result into a batch.
  function notify(userId, actorId, kind, { target = '', ref = '', detail = '' } = {}) {
    if (!userId || userId === actorId) return [];
    return [[`INSERT OR IGNORE INTO community_notifications (id, user_id, actor_id, kind, target_id, ref_id, detail, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id(), userId, actorId, kind, target, ref, detail, now()]];
  }

  // Each person notifies the creator about a like only once, however often they toggle it.
  function notifyLike(row, actor) {
    if (row.owner_id === actor.id) return [];
    return [[`INSERT INTO community_notifications (id, user_id, actor_id, kind, target_id, ref_id, detail, created_at)
      SELECT ?, ?, ?, 'like', ?, '', '', ? WHERE NOT EXISTS (SELECT 1 FROM community_notifications
        WHERE user_id=? AND kind='like' AND target_id=? AND actor_id=?)`,
      id(), row.owner_id, actor.id, row.id, now(), row.owner_id, row.id, actor.id]];
  }

  function listingDecision(row, actor, action, reason = '') {
    const update = row.pending_content && row.status === 'published';
    const kinds = {
      approve: update ? 'update-approved' : 'approved',
      reject: update ? 'update-rejected' : row.status === 'rejected' ? '' : 'rejected',
      hide: row.status === 'hidden' ? '' : 'hidden',
      restore: 'restored',
      feature: row.featured ? '' : 'featured',
    };
    return kinds[action] ? notify(row.owner_id, actor.id, kinds[action], { target: row.id, detail: reason }) : [];
  }

  // Every visible notification for one user. Likes on one challenge are combined until read.
  // Feedback replies share their read state with the feedback page.
  function personalSource(user, unreadOnly = false) {
    const time = now();
    const readAt = "CASE WHEN n.kind='feedback' THEN fr.read_at ELSE n.read_at END";
    return {
      sql: `SELECT MIN(n.id) AS id, n.kind, n.target_id, n.detail, MAX(n.created_at) AS created_at,
        (${readAt}) IS NOT NULL AS is_read, COUNT(*) AS total,
        COALESCE(l.title, f.topic, CASE WHEN a.id IS NOT NULL THEN ${ANNOUNCEMENT_TITLE} END, '') AS title,
        CASE WHEN c.id IS NULL THEN '' ELSE ${authorSql('comment', 'c', 'cu')} END AS actor,
        COALESCE(c.body, q.answer, fr.body, '') AS body
      FROM community_notifications n
      LEFT JOIN community_listings l ON l.id=n.target_id AND n.kind NOT IN ('answer','feedback','suspended','unsuspended','role')
      LEFT JOIN community_users lo ON lo.id=l.owner_id
      LEFT JOIN community_reactions r ON n.kind='like' AND r.listing_id=n.target_id AND r.user_id=n.actor_id AND r.kind='like'
      LEFT JOIN community_comments c ON n.kind IN ('comment','reply') AND c.id=n.ref_id
      LEFT JOIN community_users cu ON cu.id=c.user_id
      LEFT JOIN community_comments parent ON parent.id=c.parent_id
      LEFT JOIN announcement_comments q ON n.kind='answer' AND q.id=n.ref_id
      LEFT JOIN community_announcements a ON a.id=q.announcement_id
      LEFT JOIN community_feedback_replies fr ON n.kind='feedback' AND fr.id=n.ref_id
      LEFT JOIN community_feedback f ON f.id=fr.feedback_id
      WHERE n.user_id=? AND n.created_at>=? ${unreadOnly ? `AND (${readAt}) IS NULL` : ''} AND CASE
        WHEN n.kind IN ('suspended','unsuspended','role') THEN 1
        WHEN n.kind='feedback' THEN f.id IS NOT NULL
        WHEN n.kind='answer' THEN q.deleted=0 AND q.answer!='' AND a.enabled=1 AND a.starts_at<=? AND (a.ends_at IS NULL OR a.ends_at>?)
          AND a.audience IN ('all','signed-in')
        WHEN n.kind='like' THEN r.user_id IS NOT NULL AND l.status='published'
        WHEN n.kind IN ('comment','reply') THEN c.deleted=0 AND cu.suspended=0 AND l.status='published' AND lo.suspended=0
          AND (c.parent_id IS NULL OR parent.deleted=0)
        ELSE l.status!='deleted' END
      GROUP BY CASE WHEN n.kind='like' THEN n.target_id || ':' || COALESCE(n.read_at, '') ELSE n.id END`,
      args: [user.id, expiry(), time, time],
    };
  }

  async function unreadCount(db, user) {
    const { sql, args } = personalSource(user, true);
    const row = await db.first(`SELECT COUNT(*) AS n FROM (${sql})`, ...args);
    return Number(row.n);
  }

  async function personalRoute({ db, user, method, request, url }, parts) {
    if (parts.length === 1 && method === 'GET') {
      const today = now().slice(0, 10);
      if (cleanedOn !== today) {
        cleanedOn = today;
        await db.run('DELETE FROM community_notifications WHERE created_at < ?', expiry());
      }
      const page = pageOf(url);
      const { sql, args } = personalSource(user);
      const rows = await db.all(`SELECT * FROM (${sql}) ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
        ...args, PAGE + 1, (page - 1) * PAGE);
      return json({
        items: rows.slice(0, PAGE).map((r) => ({
          id: r.id, kind: r.kind, targetId: r.target_id, title: r.title || '', actor: r.actor || '',
          body: excerpt(r.body), detail: r.detail, count: Number(r.total), read: Boolean(r.is_read), createdAt: r.created_at,
        })),
        unread: await unreadCount(db, user), page, hasMore: rows.length > PAGE,
      });
    }
    if (parts.length === 2 && parts[1] === 'count' && method === 'GET') {
      // The account state lets an open page notice a new role or suspension.
      const feedback = await db.first(`SELECT COUNT(*) AS n FROM community_feedback_replies r JOIN community_feedback f ON f.id=r.feedback_id
        WHERE f.user_id=? AND r.read_at IS NULL`, user.id);
      return json({ ...await counts(db, user), role: user.role, suspended: Boolean(user.suspended), unreadFeedback: Number(feedback.n) });
    }
    if (parts.length === 2 && parts[1] === 'read' && method === 'POST') {
      const body = await bodyOf(request);
      const time = now();
      const feedback = `UPDATE community_feedback_replies SET read_at=? WHERE read_at IS NULL
        AND feedback_id IN (SELECT id FROM community_feedback WHERE user_id=?)
        AND id IN (SELECT ref_id FROM community_notifications WHERE user_id=? AND kind='feedback')`;
      if (body.all === true) {
        await db.batch([
          ['UPDATE community_notifications SET read_at=? WHERE user_id=? AND read_at IS NULL', time, user.id],
          [feedback, time, user.id, user.id],
        ]);
      } else {
        const target = str(body.id, 'Notification', 100, { required: true });
        const row = await db.first('SELECT * FROM community_notifications WHERE id=? AND user_id=?', target, user.id);
        if (row?.kind === 'feedback') await db.run(`${feedback} AND id=?`, time, user.id, user.id, row.ref_id);
        else if (row?.kind === 'like' && !row.read_at) {
          await db.run("UPDATE community_notifications SET read_at=? WHERE user_id=? AND kind='like' AND target_id=? AND read_at IS NULL", time, user.id, row.target_id);
        } else if (row && !row.read_at) await db.run('UPDATE community_notifications SET read_at=? WHERE id=?', time, row.id);
      }
      return json({ unread: await unreadCount(db, user) });
    }
    fail(404, 'not_found', 'Unknown notification action.');
  }

  // Work waiting for this team member. Each source returns id, title, body, target, created_at.
  function inboxSources(user) {
    const time = now();
    const live = 'a.enabled=1 AND a.starts_at<=? AND (a.ends_at IS NULL OR a.ends_at>?)';
    const sources = [];
    const add = (group, kind, sql, ...args) => sources.push({ group, kind, sql, args });
    if (canModerate(user)) {
      add('action', 'review', `SELECT l.id, l.title, CASE WHEN l.pending_content IS NOT NULL THEN 'update' ELSE '' END AS body, l.id AS target, l.updated_at AS created_at
        FROM community_listings l WHERE l.status!='deleted' AND (l.status='pending' OR l.pending_content IS NOT NULL)`);
    }
    if (isAdmin(user)) {
      add('action', 'draft', `SELECT a.id, ${ANNOUNCEMENT_TITLE} AS title, '' AS body, a.id AS target, a.updated_at AS created_at
        FROM community_announcements a JOIN announcement_details d ON d.announcement_id=a.id WHERE a.enabled=0 AND d.state='pending'`);
    } else {
      add('action', 'returned', `SELECT a.id, ${ANNOUNCEMENT_TITLE} AS title, d.review_note AS body, a.id AS target, a.updated_at AS created_at
        FROM community_announcements a JOIN announcement_details d ON d.announcement_id=a.id
        WHERE a.enabled=0 AND d.state='draft' AND d.review_note!='' AND d.author_id=?`, user.id);
    }
    if (canModerate(user)) {
      add('action', 'report', `SELECT r.id, COALESCE(l.title, '') AS title, r.reason AS body, r.listing_id AS target, r.created_at
        FROM community_reports r LEFT JOIN community_listings l ON l.id=r.listing_id WHERE r.status='open'`);
      add('action', 'announcement-report', `SELECT r.id, ${ANNOUNCEMENT_TITLE} AS title, r.reason AS body, a.id AS target, r.created_at
        FROM announcement_reports r JOIN community_announcements a ON a.id=r.announcement_id WHERE r.status='open'`);
    }
    if (isOwner(user)) {
      add('action', 'feedback', "SELECT f.id, f.topic AS title, f.body, f.id AS target, f.created_at FROM community_feedback f WHERE f.status='new'");
    }
    add('action', 'question', `SELECT c.id, ${ANNOUNCEMENT_TITLE} AS title, c.body, a.id AS target, c.created_at
      FROM announcement_comments c JOIN community_announcements a ON a.id=c.announcement_id JOIN community_users u ON u.id=c.user_id
      WHERE c.kind='question' AND c.answer='' AND c.deleted=0 AND u.suspended=0 AND ${live}`, time, time);
    if (isOwner(user)) {
      add('service', 'file', `SELECT l.id, l.title, f.status AS body, l.id AS target, f.checked_at AS created_at
        FROM community_file_checks f JOIN community_listings l ON l.id=f.listing_id
        WHERE f.file_id=l.file_id AND l.status IN ('published','pending') AND f.status IN ('unavailable','unknown')`);
    }
    return sources;
  }

  function activitySources(user, since) {
    const scope = user.role === 'developer' ? "AND l.source='official'" : '';
    return [
      { kind: 'publication', sql: `SELECT l.id, l.title, '' AS body, l.id AS target, l.created_at FROM community_listings l
        WHERE l.status='published' AND l.owner_id!=? AND l.created_at>? ${scope}`, args: [user.id, since] },
      { kind: 'comment', sql: `SELECT c.id, l.title, c.body, l.id AS target, c.created_at FROM community_comments c
        JOIN community_listings l ON l.id=c.listing_id AND l.status!='deleted' JOIN community_users u ON u.id=c.user_id
        WHERE c.deleted=0 AND u.suspended=0 AND c.user_id!=? AND c.created_at>? ${scope}`, args: [user.id, since] },
      ...(canModerate(user) ? [{ kind: 'announcement-comment', sql: `SELECT c.id, ${ANNOUNCEMENT_TITLE} AS title, c.body, a.id AS target, c.created_at
        FROM announcement_comments c JOIN community_announcements a ON a.id=c.announcement_id JOIN community_users u ON u.id=c.user_id
        WHERE c.kind='comment' AND c.deleted=0 AND u.suspended=0 AND c.user_id!=? AND c.created_at>? ${isAdmin(user) ? '' : "AND a.enabled=1 AND a.starts_at<=? AND (a.ends_at IS NULL OR a.ends_at>?)"}`,
        args: [user.id, since, ...(isAdmin(user) ? [] : [now(), now()])] }] : []),
      { kind: 'addition', sql: `SELECT r.rowid AS id, l.title, '' AS body, l.id AS target, r.created_at FROM community_reactions r
        JOIN community_listings l ON l.id=r.listing_id AND l.status!='deleted'
        WHERE r.kind='added' AND r.user_id!=? AND r.created_at>? ${scope}`, args: [user.id, since] },
    ];
  }

  async function seenAt(db, user) {
    return (await db.first('SELECT seen_at FROM admin_inbox_seen WHERE user_id=?', user.id))?.seen_at || '';
  }

  async function tally(db, sources, seen) {
    // One query keeps the frequent count check cheap.
    const columns = sources.map((s, i) => `(SELECT COUNT(*) || ':' || COALESCE(SUM(created_at > ?), 0) FROM (${s.sql})) AS s${i}`).join(', ');
    const row = await db.first(`SELECT ${columns}`, ...sources.flatMap((s) => [seen, ...s.args]));
    return sources.map((s, i) => {
      const [total, fresh] = String(row[`s${i}`]).split(':').map(Number);
      return { ...s, total, fresh };
    });
  }

  async function counts(db, user) {
    const result = { unread: await unreadCount(db, user) };
    if (!user.suspended && isStaff(user)) {
      const tallies = await tally(db, inboxSources(user), await seenAt(db, user));
      result.adminNew = tallies.reduce((sum, t) => sum + t.fresh, 0);
      result.adminOpen = tallies.reduce((sum, t) => sum + t.total, 0);
    }
    return result;
  }

  async function adminRoute({ db, user, method, request }, parts) {
    if (parts[1] !== 'notifications') return null;
    if (parts.length === 2 && method === 'GET') {
      const seen = await seenAt(db, user);
      const week = new Date(Date.now() - 7 * DAY).toISOString();
      const since = seen > week ? seen : week;
      const sources = await tally(db, [...inboxSources(user), ...activitySources(user, since).map((s) => ({ ...s, group: 'activity' }))], seen);
      const sections = await Promise.all(sources.filter((s) => s.total).map(async (s) => {
        const rows = await db.all(`SELECT * FROM (${s.sql}) ORDER BY created_at DESC, id LIMIT 5`, ...s.args);
        return {
          group: s.group, kind: s.kind, total: s.total, fresh: s.fresh,
          items: rows.map((r) => ({ id: String(r.id), title: r.title, body: excerpt(r.body, 120), targetId: r.target, createdAt: r.created_at, isNew: r.created_at > seen })),
        };
      }));
      return json({ sections, checkedAt: now() });
    }
    if (parts.length === 3 && parts[2] === 'seen' && method === 'POST') {
      const body = await bodyOf(request);
      const at = Date.parse(body.at || '');
      if (Number.isNaN(at)) bad('The time is invalid.');
      const value = new Date(Math.min(at, Date.now())).toISOString();
      await db.run(`INSERT INTO admin_inbox_seen (user_id, seen_at) VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET seen_at=MAX(admin_inbox_seen.seen_at, excluded.seen_at)`, user.id, value);
      return json(await counts(db, user));
    }
    fail(404, 'not_found', 'Unknown notification action.');
  }

  return { notify, notifyLike, listingDecision, counts, personalRoute, adminRoute };
}
