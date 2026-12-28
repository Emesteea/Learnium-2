import { esc, enc, size } from '../community/shared.js';
import { formattedHtml } from './format.js';
import { publicAnnouncementRequest } from './notifications.js';

export const BASE = '/announcement-feed';
export const announcementLink = (id) => `#/announcements/view/${enc(id)}`;
export const ADMIN_ANNOUNCEMENTS = '#/admin/announcements';
export const adminAnnouncementLink = (page = '', id = '') =>
  `${ADMIN_ANNOUNCEMENTS}${page ? `/${page}` : ''}${id ? `/${enc(id)}` : ''}`;
export const KINDS = [['info', 'News and updates'], ['warning', 'Important'], ['maintenance', 'Maintenance']];
export const STATUSES = {
  draft: 'Draft', pending: 'Awaiting approval', published: 'Published', scheduled: 'Scheduled',
  expired: 'Expired', unpublished: 'Unpublished', archived: 'Archived',
};
export const BLOCKS = {
  text: 'Text', image: 'Image', video: 'Video', poll: 'Poll', qa: 'Questions and answers',
  file: 'Downloadable file', link: 'External link', callout: 'Important note',
};
export const REACTIONS = [['like', '👍', 'Like'], ['celebrate', '🎉', 'Celebrate'], ['helpful', '💡', 'Helpful']];

export function dateTime(value) {
  const d = new Date(value);
  return value && !Number.isNaN(d.valueOf())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(d)
    : '';
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

export function badges(a, { unread = false, manage = false } = {}) {
  return `<div class="community-badges">
    <span class="community-badge official">✓ Official · Learnium team</span>
    ${a.pinned ? '<span class="community-badge">Pinned</span>' : ''}
    ${a.kind && a.kind !== 'info' ? `<span class="community-badge announcement-kind-${esc(a.kind)}">${a.kind === 'maintenance' ? 'Maintenance' : 'Important'}</span>` : ''}
    ${unread ? '<span class="community-badge announcement-new">New</span>' : ''}
    ${manage ? `<span class="community-badge status-${esc(a.status)}">${esc(STATUSES[a.status] || a.status)}</span>` : ''}
    ${manage && a.audience !== 'all' ? `<span class="community-badge">${a.audience === 'signed-in' ? 'Signed-in users' : 'Guests'}</span>` : ''}
  </div>`;
}

export function pollHtml(b, interactive = false) {
  const total = Number(b.totalVotes || 0);
  return `<section class="announcement-block announcement-poll" data-poll="${esc(b.id)}">
    <div class="eyebrow">Poll</div><h3>${esc(b.question || 'Poll question')}</h3>
    <div class="announcement-poll-options">${(b.options || []).map((o) => {
      const votes = Number(o.votes || 0);
      const percent = total ? Math.round(votes / total * 100) : 0;
      const mine = b.myVote === o.id;
      return `<button type="button" class="announcement-poll-option ${mine ? 'is-selected' : ''}" data-vote-block="${esc(b.id)}" data-vote-option="${esc(o.id)}" aria-pressed="${mine}" ${b.closed || !interactive ? 'disabled' : ''}>
        <span class="announcement-poll-fill" style="width:${percent}%" aria-hidden="true"></span>
        <span class="announcement-poll-label">${mine ? '✓ ' : ''}${esc(o.label)}</span>
        <span class="announcement-poll-result">${percent}% · ${votes}</span>
      </button>`;
    }).join('')}</div>
    <p class="small-muted">${total} ${total === 1 ? 'vote' : 'votes'}${b.closed ? ' · Poll closed' : b.myVote ? ' · You can change your vote' : ''}</p>
  </section>`;
}

export function mediaHtml(m, caption = '', captionFormatting = null) {
  if (!m) return '<div class="community-notice">This file is no longer available.</div>';
  if (m.type === 'file') {
    return `<div class="announcement-attachment"><div><strong>${esc(m.name)}</strong><small>${esc(size(m.size))}</small>${caption ? `<p class="community-text">${formattedHtml(captionFormatting, caption)}</p>` : ''}</div>
      <div class="community-actions">${m.mimeType === 'application/pdf' ? `<button type="button" class="button button-quiet" data-open-media="${esc(m.id)}">Open PDF</button>` : ''}<button type="button" class="button button-secondary" data-download-media="${esc(m.id)}">Download</button></div></div>`;
  }
  const vertical = m.type === 'video' && m.orientation === 'vertical';
  return `<figure class="announcement-media ${vertical ? 'is-vertical' : m.type === 'video' ? 'is-landscape' : ''}">
    <div class="announcement-media-frame" data-media="${esc(m.id)}" data-media-type="${esc(m.type)}">
      ${m.type === 'video'
        ? `<button type="button" class="button button-secondary" data-load-media="${esc(m.id)}">▶ Load video${m.duration ? ` (${Math.round(m.duration)} s)` : ''}</button>`
        : '<span class="small-muted">Loading image…</span>'}
    </div>
    ${caption ? `<figcaption class="community-text">${formattedHtml(captionFormatting, caption)}</figcaption>` : ''}
  </figure>`;
}

export function blockHtml(b, { interactive = false, preview = false } = {}) {
  switch (b.type) {
    case 'text': return `<div class="announcement-block community-text">${formattedHtml(b.formatting, b.text)}</div>`;
    case 'callout': return `<aside class="announcement-block announcement-callout community-text">${formattedHtml(b.formatting, b.text)}</aside>`;
    case 'image': case 'video': case 'file': return `<div class="announcement-block">${mediaHtml(b.media, b.caption, b.captionFormatting)}</div>`;
    case 'link': {
      const url = safeUrl(b.url);
      if (!url) return '';
      return `<a class="announcement-block announcement-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow">
        <strong>${esc(b.label || new URL(url).hostname)} ↗</strong>
        ${b.description ? `<span>${formattedHtml(b.descriptionFormatting, b.description)}</span>` : ''}
        <small>${esc(new URL(url).hostname)} · Opens in a new tab</small></a>`;
    }
    case 'poll': return pollHtml(b, interactive);
    case 'qa': return `<section class="announcement-block announcement-qa" data-qa="${esc(b.id)}">
      <div class="eyebrow">Questions and answers</div><h3>${esc(b.prompt || 'Questions and answers')}</h3>
      ${(b.entries || []).map((e) => `<details class="announcement-answer" open><summary>${esc(e.question)}</summary><p class="community-text">${formattedHtml(e.formatting, e.answer)}</p></details>`).join('')}
      ${preview ? '' : `<div data-thread="question" data-block="${esc(b.id)}" data-enabled="${b.allowQuestions ? '1' : '0'}"></div>`}
    </section>`;
    default: return '';
  }
}

export function reactionsHtml(a, interactive = false) {
  return `<div class="announcement-reactions" role="group" aria-label="Reactions">${REACTIONS.map(([key, icon, label]) => {
    const selected = a.myReaction === key;
    return `<button type="button" class="announcement-reaction ${selected ? 'is-selected' : ''}" data-reaction="${key}" data-reaction-announcement="${esc(a.id)}" data-selected="${selected ? '1' : '0'}" aria-pressed="${selected}" aria-label="${label}: ${Number(a.reactions?.[key] || 0)}" ${interactive ? '' : 'disabled'}><span aria-hidden="true">${icon}</span><span>${label}</span><strong>${Number(a.reactions?.[key] || 0)}</strong></button>`;
  }).join('')}</div>`;
}

export function createMediaLoader({ anonymous = false } = {}) {
  const urls = new Map();
  const pending = new Map();
  let disposed = false;
  let observer = null;

  async function get(m, type = m.type === 'file' ? 'application/octet-stream' : m.mimeType) {
    const key = `${m.id}:${type}`;
    if (urls.has(key)) return urls.get(key);
    if (pending.has(key)) return pending.get(key);
    const task = (async () => {
      const response = await publicAnnouncementRequest(`${BASE}/media/${enc(m.id)}`, { raw: true, anonymous });
      const blob = await response.blob();
      if (disposed) throw new Error('The announcement was closed.');
      const url = URL.createObjectURL(new Blob([blob], { type }));
      urls.set(key, url);
      return url;
    })();
    pending.set(key, task);
    try { return await task; }
    finally { pending.delete(key); }
  }

  function mount(container, media, { autoplay = false } = {}) {
    const byId = new Map(media.filter(Boolean).map((m) => [m.id, m]));
    const load = async (frame, play = false) => {
      if (frame.dataset.loading || disposed) return;
      const m = byId.get(frame.dataset.media);
      if (!m) return;
      frame.dataset.loading = '1';
      frame.innerHTML = '<span class="small-muted" role="status">Loading…</span>';
      try {
        const url = await get(m);
        if (disposed || !frame.isConnected) return;
        if (m.type === 'image') {
          const img = document.createElement('img');
          img.src = url;
          img.alt = frame.parentElement.querySelector('figcaption')?.textContent || m.name;
          frame.replaceChildren(img);
        } else {
          const video = document.createElement('video');
          video.src = url;
          video.controls = true;
          video.playsInline = true;
          video.preload = 'metadata';
          video.setAttribute('aria-label', frame.parentElement.querySelector('figcaption')?.textContent || m.name);
          frame.replaceChildren(video);
          if (play || autoplay) video.play().catch(() => {});
        }
      } catch (error) {
        if (disposed || !frame.isConnected) return;
        delete frame.dataset.loading;
        frame.innerHTML = `<div><p class="small-muted">${esc(error.message || 'Could not load this file.')}</p><button type="button" class="button button-secondary button-small" data-load-media="${esc(m.id)}">Try again</button></div>`;
        frame.querySelector('button').onclick = () => load(frame, m.type === 'video');
      }
    };
    if ('IntersectionObserver' in window && !observer) {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            observer.unobserve(entry.target);
            entry.target._loadAnnouncementMedia?.();
          }
        }
      }, { rootMargin: '200px' });
    }
    container.querySelectorAll('[data-media]').forEach((frame) => {
      const button = frame.querySelector('[data-load-media]');
      if (button) button.onclick = () => load(frame, true);
      if (frame.dataset.mediaType === 'image') {
        if (observer) {
          frame._loadAnnouncementMedia = () => load(frame);
          observer.observe(frame);
        } else void load(frame);
      }
    });
    container.querySelectorAll('[data-download-media]').forEach((button) => {
      button.onclick = async () => {
        const m = byId.get(button.dataset.downloadMedia);
        if (!m) return;
        button.disabled = true;
        button.textContent = 'Downloading…';
        try {
          const url = await get(m);
          const a = document.createElement('a');
          a.href = url;
          a.download = m.name;
          document.body.append(a);
          a.click();
          a.remove();
        } catch (error) {
          const { toastError } = await import('../community/shared.js');
          toastError(error);
        } finally {
          if (button.isConnected) { button.disabled = false; button.textContent = 'Download'; }
        }
      };
    });
    container.querySelectorAll('[data-open-media]').forEach((button) => {
      button.onclick = async () => {
        const m = byId.get(button.dataset.openMedia);
        if (!m) return;
        // Open the tab during the click so the browser does not block it.
        const tab = window.open('', '_blank');
        button.disabled = true;
        try {
          const url = await get(m, 'application/pdf');
          if (!tab) throw new Error('Allow pop-ups to open this PDF, or use Download.');
          tab.opener = null;
          tab.location.href = url;
        } catch (error) {
          tab?.close();
          const { toastError } = await import('../community/shared.js');
          toastError(error);
        } finally {
          if (button.isConnected) button.disabled = false;
        }
      };
    });
  }

  return {
    mount,
    dispose() {
      disposed = true;
      observer?.disconnect();
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    },
  };
}
