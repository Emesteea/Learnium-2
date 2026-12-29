CREATE TABLE IF NOT EXISTS community_users (
  id TEXT PRIMARY KEY,
  google_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_listings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  module_id TEXT NOT NULL,
  category TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  language TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL DEFAULT 'community',
  status TEXT NOT NULL,
  featured INTEGER NOT NULL DEFAULT 0,
  comments_enabled INTEGER NOT NULL DEFAULT 1,
  allow_republish INTEGER NOT NULL DEFAULT 0,
  file_id TEXT NOT NULL,
  checksum TEXT NOT NULL,
  size INTEGER NOT NULL,
  entry_count INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  pending_content TEXT,
  attribution TEXT,
  moderation_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS community_listings_status ON community_listings(status, published_at);
CREATE INDEX IF NOT EXISTS community_listings_owner ON community_listings(owner_id);
CREATE TABLE IF NOT EXISTS community_files (
  file_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_files_listing ON community_files(listing_id);
CREATE TABLE IF NOT EXISTS community_reactions (
  listing_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (listing_id, user_id, kind)
);
CREATE INDEX IF NOT EXISTS community_reactions_user ON community_reactions(user_id, kind);
CREATE TABLE IF NOT EXISTS community_comments (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  parent_id TEXT,
  body TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_comments_listing ON community_comments(listing_id, created_at);
CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS community_reports_open ON community_reports(reporter_id, target_type, target_id) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS community_audit (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_limits (
  key TEXT PRIMARY KEY,
  window INTEGER NOT NULL,
  count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS community_profiles (
  user_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  name TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, profile_id)
);
CREATE TABLE IF NOT EXISTS community_authors (
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  profile_id TEXT,
  name TEXT NOT NULL,
  anonymous INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (target_type, target_id)
);
CREATE INDEX IF NOT EXISTS community_authors_user ON community_authors(user_id);
CREATE TABLE IF NOT EXISTS community_feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_feedback_user ON community_feedback(user_id, created_at);
CREATE INDEX IF NOT EXISTS community_feedback_created ON community_feedback(created_at);
CREATE TABLE IF NOT EXISTS community_feedback_replies (
  id TEXT PRIMARY KEY,
  feedback_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS community_feedback_replies_feedback ON community_feedback_replies(feedback_id, created_at);
CREATE TABLE IF NOT EXISTS community_announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info',
  audience TEXT NOT NULL DEFAULT 'all',
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_activity (
  user_id TEXT PRIMARY KEY,
  last_seen TEXT NOT NULL,
  sign_ins INTEGER NOT NULL DEFAULT 0,
  last_sign_in TEXT
);
CREATE TABLE IF NOT EXISTS app_visitors (
  id TEXT PRIMARY KEY,
  first_day TEXT NOT NULL,
  last_day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS app_visitors_last ON app_visitors(last_day);
CREATE TABLE IF NOT EXISTS app_daily_visitors (
  day TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  PRIMARY KEY (day, visitor_id)
);
CREATE TABLE IF NOT EXISTS app_daily_users (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX IF NOT EXISTS app_daily_users_user ON app_daily_users(user_id);
CREATE TABLE IF NOT EXISTS app_metrics (
  day TEXT NOT NULL,
  metric TEXT NOT NULL,
  dimension TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric, dimension)
);
CREATE TABLE IF NOT EXISTS community_file_checks (
  listing_id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  status TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS announcement_details (
  announcement_id TEXT PRIMARY KEY,
  author_id TEXT,
  state TEXT NOT NULL,
  blocks TEXT NOT NULL DEFAULT '[]',
  banner INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  comments_enabled INTEGER NOT NULL DEFAULT 1,
  review_note TEXT NOT NULL DEFAULT '',
  scheduled INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  write_token TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS announcement_media (
  id TEXT PRIMARY KEY,
  drive_file_id TEXT NOT NULL UNIQUE,
  uploader_id TEXT NOT NULL,
  storage_account_id TEXT,
  storage TEXT NOT NULL,
  announcement_id TEXT,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  checksum TEXT NOT NULL,
  duration REAL,
  orientation TEXT NOT NULL DEFAULT '',
  shared INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS announcement_media_announcement ON announcement_media(announcement_id);
CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  read_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_reads_user ON announcement_reads(user_id);
CREATE TABLE IF NOT EXISTS announcement_reactions (
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reaction TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_reactions_user ON announcement_reactions(user_id);
CREATE TABLE IF NOT EXISTS announcement_votes (
  announcement_id TEXT NOT NULL,
  block_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  option_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, block_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_votes_user ON announcement_votes(user_id);
CREATE TABLE IF NOT EXISTS announcement_comments (
  id TEXT PRIMARY KEY,
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'comment',
  block_id TEXT,
  body TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  answered_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS announcement_comments_announcement ON announcement_comments(announcement_id, created_at);
CREATE INDEX IF NOT EXISTS announcement_comments_user ON announcement_comments(user_id);
CREATE TABLE IF NOT EXISTS announcement_reports (
  id TEXT PRIMARY KEY,
  announcement_id TEXT NOT NULL,
  comment_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS announcement_reports_open ON announcement_reports(reporter_id, comment_id) WHERE status='open';
CREATE INDEX IF NOT EXISTS community_comments_user ON community_comments(user_id, created_at);
CREATE INDEX IF NOT EXISTS community_comments_created ON community_comments(created_at);
CREATE INDEX IF NOT EXISTS announcement_comments_created ON announcement_comments(created_at);
CREATE INDEX IF NOT EXISTS community_reports_target ON community_reports(target_type, target_id, status);
CREATE INDEX IF NOT EXISTS announcement_reports_comment ON announcement_reports(comment_id, status);
CREATE INDEX IF NOT EXISTS community_audit_target ON community_audit(target_type, target_id);
CREATE TABLE IF NOT EXISTS announcement_formats (
  announcement_id TEXT PRIMARY KEY,
  format TEXT NOT NULL,
  dismissible INTEGER NOT NULL DEFAULT 1,
  formatting TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS announcement_placements (
  announcement_id TEXT PRIMARY KEY,
  placement TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS announcement_notifications (
  announcement_id TEXT PRIMARY KEY,
  notified_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS announcement_dismissals (
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  version TEXT NOT NULL,
  dismissed_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_dismissals_user ON announcement_dismissals(user_id);
CREATE TABLE IF NOT EXISTS community_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  ref_id TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS community_notifications_user ON community_notifications(user_id, read_at, created_at);
CREATE INDEX IF NOT EXISTS community_notifications_actor ON community_notifications(actor_id);
CREATE INDEX IF NOT EXISTS community_notifications_created ON community_notifications(created_at);
CREATE TABLE IF NOT EXISTS admin_inbox_seen (
  user_id TEXT PRIMARY KEY,
  seen_at TEXT NOT NULL
);
