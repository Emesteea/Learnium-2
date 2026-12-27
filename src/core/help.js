import { escapeHtml } from './utils.js';

export const HELP_TOPICS = [
  {
    id: 'start',
    title: 'Getting started',
    keywords: 'challenge guest sign in profile',
    body: 'Create a challenge, choose a discipline, then use Add or Import to build a syllabus. Study and practise content, and mark entries complete as you go.',
  },
  {
    id: 'tools',
    title: 'Common Tools',
    keywords: 'note lesson reference link task milestone timetable drawing quiz flashcard',
    body: 'Every module includes Items, Notes, Lessons, References, Links, Tasks, Milestones, Timetable, and Drawing, plus quizzes, flashcards, and exercises. Specialised Materials stay with each discipline.',
  },
  {
    id: 'notes',
    title: 'Notes, Lessons, and images',
    keywords: 'image attachment caption convert autosave',
    body: 'Notes autosave while you edit an existing note. Convert a Note into a Lesson when it becomes structured study material. New images are compressed and stored as attachments. Click an image to open the viewer.',
  },
  {
    id: 'packages',
    title: 'Challenge packages',
    keywords: 'export import copy backup',
    body: 'Export a challenge from its menu or Challenge settings. Import Challenge on the homepage or in an Import menu creates a new copy. This is separate from backup restore.',
  },
  {
    id: 'profiles',
    title: 'Profiles',
    keywords: 'create rename switch profile menu',
    body: 'Use the profile menu in the top bar to switch profiles, create a profile, or manage profiles. Each profile has its own challenges and progress.',
  },
  {
    id: 'sync',
    title: 'Google Drive synchronisation',
    keywords: 'drive sync offline device',
    body: 'Sign in, then open Settings → Google Drive and synchronisation. Changes save locally first and upload when Drive is connected. If another device cannot see your data, confirm both devices use the same Learnium account and Drive connection.',
  },
  {
    id: 'backup',
    title: 'Backups and restore',
    keywords: 'download restore folder chess notebook',
    body: 'Download a full backup from Settings → Storage and backup. Restoring replaces the chosen profile after a recovery copy is downloaded. Chess Notebook backups can still be restored.',
  },
  {
    id: 'community',
    title: 'Community and Announcements',
    keywords: 'publish favourite announcement',
    body: 'Community lists official and learner challenges. Announcements show Learnium news. Publishing a challenge needs a signed-in account and Google Drive.',
  },
  {
    id: 'appearance',
    title: 'Appearance and statistics',
    keywords: 'theme dark light statistics privacy',
    body: 'Choose Light, Dark, or the device setting in Settings → Appearance. Turn usage statistics off in Settings → Privacy preferences.',
  },
  {
    id: 'chess',
    title: 'Chess practice and analysis',
    keywords: 'chess puzzle line diagram game analyse analysis sound resume fen pgn marks',
    body: 'Chess challenges include Puzzles, Lines, Diagrams, and Games. Analyse mode supports typed comments, board marks, and validated FEN or PGN export. Quiet move sounds can be turned off or adjusted. A Chess challenge can resume the last opened activity and list puzzles that previously had mistakes.',
  },
  {
    id: 'web',
    title: 'Web Development snippets and editors',
    keywords: 'snippet workspace expand restore preview html css javascript console',
    body: 'Coding Workspaces and Code Snippets run in a sandboxed preview. A Code Snippet keeps HTML, CSS, and JavaScript beside the live output. Expand opens the editor full window, and Restore returns to the challenge layout without replacing the current editor.',
  },
];

export function filterHelpTopics(query = '') {
  const needle = String(query).trim().toLowerCase();
  if (!needle) return HELP_TOPICS;
  return HELP_TOPICS.filter((topic) => `${topic.title} ${topic.keywords} ${topic.body}`.toLowerCase().includes(needle));
}

export function helpPageMarkup({ query = '', signedIn = false, baseUrl = './' } = {}) {
  const topics = filterHelpTopics(query);
  return `<section class="home-page help-page">
    <div class="page-heading-row"><div><div class="eyebrow">Support</div><h1>Help and Feedback</h1><p class="page-lede">Search guidance, fix common problems, or send feedback to the Learnium team.</p></div></div>
    <label class="field help-search"><span>Search help</span><input type="search" data-help-search value="${escapeHtml(query)}" placeholder="Search topics, backups, or Common Tools"></label>
    <div class="help-topic-list">${topics.length ? topics.map((topic) => `<article class="help-topic" id="help-${escapeHtml(topic.id)}"><h2>${escapeHtml(topic.title)}</h2><p>${escapeHtml(topic.body)}</p></article>`).join('') : '<div class="empty-state compact-empty"><h2>No matching help topics</h2><p>Try another search, or send feedback if you still need help.</p></div>'}</div>
    <section class="dashboard-panel"><h2>Feedback</h2><p>${signedIn ? 'Send a suggestion, report a problem, or ask a question. You can read replies from the Learnium team.' : 'Sign in with Google to send feedback. Guest learning data stays in this browser.'}</p><button type="button" class="button button-primary" data-help-feedback>${signedIn ? 'Send feedback' : 'Sign in to send feedback'}</button></section>
    <footer class="site-footer"><nav aria-label="About and policies"><a href="#/about">About</a><a href="${escapeHtml(baseUrl)}privacy.html" target="_blank" rel="noopener">Privacy Policy</a><a href="${escapeHtml(baseUrl)}terms.html" target="_blank" rel="noopener">Terms of Service</a></nav></footer>
  </section>`;
}

export function aboutPageMarkup(baseUrl = './') {
  return `<section class="home-page about-page">
    <div class="page-heading-row"><div><div class="eyebrow">Learnium 2</div><h1>About</h1><p class="page-lede">A free, local-first learning platform for organising study material and tracking progress.</p></div></div>
    <article class="help-topic"><h2>What Learnium 2 does</h2><p>Learnium 2 helps you create challenges, build nested syllabi, practise with discipline tools, and keep progress in this browser. Optional Google Drive synchronisation and downloadable backups are available.</p></article>
    <article class="help-topic"><h2>Policies</h2><p>Read the public pages for more detail.</p><p><a href="${escapeHtml(baseUrl)}about.html" target="_blank" rel="noopener">About Learnium 2</a> · <a href="${escapeHtml(baseUrl)}privacy.html" target="_blank" rel="noopener">Privacy Policy</a> · <a href="${escapeHtml(baseUrl)}terms.html" target="_blank" rel="noopener">Terms of Service</a></p></article>
    <footer class="site-footer"><nav aria-label="About and policies"><a href="#/help">Help and Feedback</a><a href="${escapeHtml(baseUrl)}privacy.html" target="_blank" rel="noopener">Privacy Policy</a><a href="${escapeHtml(baseUrl)}terms.html" target="_blank" rel="noopener">Terms of Service</a></nav></footer>
  </section>`;
}
