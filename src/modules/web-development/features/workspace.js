import { renderModuleDashboard } from '../../../core/module-dashboard.js';
import { getLearningProgress, getDashboardData } from '../dashboard.js';
import { emptyData, validateData } from '../data/storage.js';
import { starterData } from '../data/starter-content.js';
import { clone, dateNow, esc, uid } from '../utils/index.js';
import { badge, button, empty, enhanceCode } from '../components/ui.js';
import { learning } from './learning.js';
import { studio } from './studio.js';
import { library } from './library.js';
import { practice } from './practice.js';
import { projects } from './projects.js';
import { openUtilities } from './utilities.js';
import { getSetting } from '../../../core/db.js';

let current = null;

export async function open(context) {
  close();
  const session = createSession(context);
  current = session;
  await session.start();
}

export function renderCurrent() {
  current?.render();
}

export function close() {
  if (current) current.close();
  current = null;
}

function createSession(context) {
  const { root, ui, challenge } = context;
  let data = null;
  let closed = false;
  let view = { page: 'overview' };
  let history = [];
  let chain = Promise.resolve();
  let saveTimer = null;
  let editVersion = 0;
  let savedVersion = 0;
  let knownWrite = null;
  let saveError = '';
  let journal = [];
  let journalSeq = 0;
  let container = null;
  const actions = {};
  const filters = {};

  const app = {
    context, root, ui, challenge, filters, actions,
    get data() { return data; },
    get view() { return view; },
    get closed() { return closed; },
    find(collection, id) {
      return data?.[collection]?.find((item) => item.id === id);
    },
  };

  function enqueue(task) {
    const result = chain.then(task, task);
    chain = result.catch(() => {});
    return result;
  }

  function statusText() {
    if (saveError) return 'Save failed';
    if (editVersion !== savedVersion) return 'Saving…';
    return 'Saved';
  }

  function updateStatus() {
    if (closed) return;
    root.querySelectorAll('[data-save-status]').forEach((node) => {
      node.textContent = statusText();
      node.classList.toggle('wd-error-text', Boolean(saveError));
    });
    const banner = root.querySelector('[data-save-error]');
    if (banner) {
      banner.hidden = !saveError;
      banner.querySelector('[data-save-message]').textContent = saveError;
    }
  }

  async function persist(next) {
    validateData(next);
    const stored = await context.storage.load();
    if ((stored?.writeId || null) !== knownWrite) {
      throw new Error('This challenge was changed in another tab or restored from a backup. Your current changes have not overwritten it. Copy any unsaved code, then reopen the challenge.');
    }
    const writeId = uid();
    const value = { ...next, revision: (Number(stored?.revision) || 0) + 1, writeId };
    await context.storage.save(value);
    knownWrite = writeId;
    return value;
  }

  function applyJournal(target, since) {
    for (const edit of journal) {
      if (edit.seq <= since) continue;
      if (edit.kind === 'file') {
        const workspace = target.workspaces.find((item) => item.id === edit.workspaceId);
        const file = workspace?.files.find((item) => item.id === edit.fileId);
        if (file) {
          file.content = edit.value;
          workspace.updatedAt = edit.time;
        }
      } else if (edit.kind === 'workspace') {
        const workspace = target.workspaces.find((item) => item.id === edit.workspaceId);
        if (workspace) workspace[edit.field] = edit.value;
      } else if (edit.kind === 'preference') {
        target.preferences = { ...target.preferences, [edit.field]: edit.value };
      } else if (edit.kind === 'view') {
        target.lastView = edit.value;
      }
    }
  }

  function recordEdit(edit) {
    // Keep only the latest edit for each field.
    const key = [edit.kind, edit.workspaceId || '', edit.fileId || '', edit.field || ''].join(':');
    journal = journal.filter((item) => item.key !== key);
    journal.push({ ...edit, key, seq: ++journalSeq });
    editVersion++;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { app.flush(); }, 650);
    updateStatus();
  }

  app.edit = recordEdit;

  app.flush = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    return enqueue(async () => {
      if (!data || editVersion === savedVersion) return true;
      const version = editVersion;
      const seq = journalSeq;
      try {
        const snapshot = clone(data);
        const saved = await persist(snapshot);
        // Preserve object references used by the active editor.
        data.revision = saved.revision;
        data.writeId = saved.writeId;
        savedVersion = version;
        journal = journal.filter((item) => item.seq > seq);
        saveError = '';
        updateStatus();
        return true;
      } catch (error) {
        saveError = error.message || 'Could not save changes.';
        updateStatus();
        ui.showToast(saveError, 'error');
        return false;
      }
    });
  };

  app.change = async (mutator, { render = true, message = '' } = {}) => {
    clearTimeout(saveTimer);
    const ok = await enqueue(async () => {
      if (!data) return false;
      const seq = journalSeq;
      const version = editVersion;
      try {
        const next = clone(data);
        await mutator(next);
        const saved = await persist(next);
        applyJournal(saved, seq);
        data = saved;
        savedVersion = version;
        journal = journal.filter((item) => item.seq > seq);
        saveError = '';
        return true;
      } catch (error) {
        throw error;
      }
    }).catch((error) => {
      ui.showToast(error.message || 'Could not save changes.', 'error');
      app.lastError = error;
      return false;
    });
    if (ok) {
      app.lastError = null;
      if (editVersion !== savedVersion) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => app.flush(), 650);
      }
      if (!closed && render) app.render();
      else updateStatus();
      if (message) ui.showToast(message);
    }
    return ok;
  };

  // Forms need the actual error so they can display it beside the form.
  app.commit = async (mutator, options) => {
    const ok = await app.change(mutator, options);
    if (!ok) throw app.lastError || new Error('Could not save changes.');
    return true;
  };

  function validView(target) {
    if (!target) return false;
    const collections = { lesson: 'lessons', workspace: 'workspaces', exercise: 'exercises', project: 'projects', libraryItem: 'library' };
    if (collections[target.page]) return Boolean(app.find(collections[target.page], target.id));
    return ['overview', 'learn', 'studio', 'practice', 'library', 'projects'].includes(target.page);
  }

  app.navigate = async (page, id = '', { replace = false, autoRun = false } = {}) => {
    const target = { page, id };
    if (!validView(target)) {
      ui.showToast('This item is no longer available.', 'error');
      return;
    }
    if (editVersion !== savedVersion) {
      const saved = await app.flush();
      if (!saved) return;
    }
    if (closed) return;
    if (!replace && (view.page !== page || view.id !== id)) {
      history.push({ ...view });
      history = history.slice(-30);
    }
    view = target;
    app.autoRun = autoRun;
    if (['lesson', 'workspace', 'exercise', 'project'].includes(page)) {
      recordEdit({ kind: 'view', value: { page, id } });
    }
    app.render();
    window.scrollTo({ top: 0 });
  };

  app.back = () => {
    while (history.length) {
      const previous = history.pop();
      if (validView(previous)) {
        app.navigate(previous.page, previous.id, { replace: true });
        return;
      }
    }
    app.navigate(parentPage(view.page));
  };

  function parentPage(page) {
    return ({ lesson: 'learn', workspace: 'studio', exercise: 'practice', project: 'projects', libraryItem: 'library' })[page] || page;
  }

  app.cleanup = () => {
    studio.cleanup(app);
    library.cleanup(app);
  };

  app.render = () => {
    if (closed) return;
    app.cleanup();
    if (!data) {
      renderWelcome();
      return;
    }
    if (!validView(view)) view = { page: parentPage(view.page) };
    if (!validView(view)) view = { page: 'overview' };

    const active = parentPage(view.page);
    const tabs = [
      ['overview', 'Overview'], ['learn', 'Learn'], ['studio', 'Studio'],
      ['practice', 'Practice'], ['projects', 'Projects'], ['library', 'Library'],
    ];
    let content = '';
    switch (view.page) {
      case 'overview': content = overview(); break;
      case 'learn': content = learning.list(app); break;
      case 'lesson': content = learning.detail(app); break;
      case 'studio': content = studio.list(app); break;
      case 'workspace': content = studio.detail(app); break;
      case 'practice': content = practice.list(app); break;
      case 'exercise': content = practice.detail(app); break;
      case 'projects': content = projects.list(app); break;
      case 'project': content = projects.detail(app); break;
      case 'library': content = library.list(app); break;
      case 'libraryItem': content = library.detail(app); break;
    }

    const inStudio = view.page === 'workspace';
    ui.setAppContent(`<section class="contents-page web-development ${inStudio ? 'wd-studio-page' : ''}">
      <div class="contents-navigation">
        <button type="button" class="back-link back-link-strong" data-action="home">← All challenges</button>
        <div class="breadcrumbs"><button type="button" class="crumb" data-action="home">Challenges</button><span>›</span><span>${esc(challenge.title)}</span></div>
      </div>
      <div class="page-heading-row challenge-heading">
        <div><div class="eyebrow">Web Development</div><h1>${esc(challenge.title)}</h1>
        ${inStudio ? '' : `<p class="page-lede">${esc(challenge.description || challenge.objective || 'Learn web development by experimenting, practising, and building projects.')}</p>`}</div>
        <div class="heading-actions">
          <button class="button button-secondary" type="button" data-action="settings">⚙ Challenge settings</button>
          <button class="button ${challenge.completed ? 'button-complete' : 'button-quiet'}" type="button" data-action="complete-challenge">${challenge.completed ? '✓ Completed' : 'Mark complete'}</button>
          ${inStudio ? '' : '<button class="button button-primary" type="button" data-action="quick-new">＋ Quick experiment</button>'}
        </div>
      </div>
      <div class="wd-save-error" data-save-error role="alert" ${saveError ? '' : 'hidden'}>
        <span data-save-message>${esc(saveError)}</span>${button('Retry saving', 'retry-save')}
      </div>
      <div class="wd-navigation">
        <div class="challenge-tabs" role="tablist" aria-label="Web Development">
          ${tabs.map(([key, label]) => `<button type="button" role="tab" class="challenge-tab ${active === key ? 'is-active' : ''}" aria-selected="${active === key}" data-action="go" data-page="${key}">${label}</button>`).join('')}
        </div>
        <div class="wd-row"><span class="small-muted" data-save-status role="status">${statusText()}</span>${button('Utilities', 'utilities')}</div>
      </div>
      ${content}
    </section>`);
    container = root.firstElementChild;
    container.addEventListener('click', onClick);
    if (inStudio) studio.mount(app);
    enhanceCode(container, ui);
  };

  function renderWelcome() {
    ui.setAppContent(`<section class="contents-page web-development">
      <div class="contents-navigation"><button type="button" class="back-link back-link-strong" data-action="home">← All challenges</button></div>
      <div class="page-heading-row"><div><div class="eyebrow">Web Development</div><h1>${esc(challenge.title)}</h1>
      <p class="page-lede">Choose how you want to start this challenge.</p></div></div>
      <div class="wd-grid wd-grid-two">
        <article class="wd-panel"><div class="eyebrow">Recommended</div><h2>Start with guided lessons</h2>
        <p>Learn HTML, CSS, and JavaScript through interactive examples and exercises. The starter pathway also introduces the topics involved in full-stack development.</p>
        ${button('Use starter pathway', 'start-starter', '', 'primary')}</article>
        <article class="wd-panel"><div class="eyebrow">Your own curriculum</div><h2>Start with an empty challenge</h2>
        <p>Create your own topics, lessons, exercises, and projects for any web technology.</p>
        ${button('Start empty', 'start-empty')}</article>
      </div>
    </section>`);
    container = root.firstElementChild;
    container.addEventListener('click', onClick);
  }

  function overview() {
    const last = data.lastView;
    let resume = '';
    if (last && validView(last)) {
      const collection = { lesson: 'lessons', workspace: 'workspaces', exercise: 'exercises', project: 'projects' }[last.page];
      const item = app.find(collection, last.id);
      if (item) resume = `<article class="wd-panel wd-continue"><div><div class="eyebrow">Continue learning</div><h2>${esc(item.title)}</h2></div>${button('Continue →', 'go', item.id, 'primary', `data-page="${esc(last.page)}"`)}</article>`;
    } else {
      const next = data.lessons.find((item) => !item.completed);
      if (next) resume = `<article class="wd-panel wd-continue"><div><div class="eyebrow">Start learning</div><h2>${esc(next.title)}</h2></div>${button('Open lesson →', 'go', next.id, 'primary', 'data-page="lesson"')}</article>`;
    }
    return `${renderModuleDashboard(getDashboardData(data))}
      ${resume}
      <div class="wd-grid wd-grid-three wd-section">
        <article class="wd-panel"><h2>Learn and experiment</h2><p>Read a lesson and try its code examples in Coding Studio.</p>${button('Browse lessons', 'go', '', 'secondary', 'data-page="learn"')}</article>
        <article class="wd-panel"><h2>Practise coding</h2><p>Solve exercises and check your solutions with automated tests.</p>${button('View exercises', 'go', '', 'secondary', 'data-page="practice"')}</article>
        <article class="wd-panel"><h2>Build a project</h2><p>Plan a small website or track an application developed on your computer.</p>${button('View projects', 'go', '', 'secondary', 'data-page="projects"')}</article>
      </div>
      <details class="wd-panel wd-section"><summary>Manage this module’s progress</summary>
        <p class="small-muted">These controls affect only the Web Development content in this challenge. Learnium’s central backup includes all of this content.</p>
        <div class="wd-row">${button('Reset completion marks', 'reset-progress')}${button('Clear practice history', 'clear-history')}</div>
      </details>`;
  }

  async function onClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target || !container?.contains(target) || target.disabled) return;
    const action = target.dataset.action;
    try {
      if (actions[action]) await actions[action](target.dataset.id || '', target, event);
    } catch (error) {
      ui.showToast(error.message || 'Something went wrong.', 'error');
    }
  }

  Object.assign(actions, {
    home: async () => {
      if (await app.flush()) context.goHome();
    },
    settings: async () => {
      if (await app.flush()) context.showChallengeSettings();
    },
    'complete-challenge': async () => {
      await context.toggleChallengeComplete();
      app.render();
    },
    go: (id, target) => app.navigate(target.dataset.page, id),
    back: () => app.back(),
    utilities: () => openUtilities(app),
    'retry-save': () => app.flush(),
    'reset-progress': async () => {
      if (!await ui.confirmAction({ title: 'Reset completion marks?', message: 'All lessons, exercises, projects, and competency assessments in this challenge will be reset. Your content will be kept.', confirmText: 'Reset completion' })) return;
      await app.change((next) => {
        for (const name of ['lessons', 'exercises', 'projects']) {
          for (const item of next[name]) { item.completed = false; item.completedAt = null; }
        }
        for (const topic of next.topics) topic.competency = { status: 'auto', note: '' };
      }, { message: 'Completion marks reset.' });
    },
    'clear-history': async () => {
      if (!await ui.confirmAction({ title: 'Clear practice history?', message: 'This removes saved exercise attempts and learning activity in this challenge. Completion marks will be kept.', confirmText: 'Clear history' })) return;
      await app.change((next) => { next.attempts = []; next.activity = []; }, { message: 'Practice history cleared.' });
    },
  });

  async function initialize(starter) {
    const initial = starter ? starterData() : emptyData();
    await enqueue(async () => {
      const saved = await persist(initial);
      data = saved;
    });
    app.render();
  }
  actions['start-starter'] = () => initialize(true);
  actions['start-empty'] = () => initialize(false);

  learning.register(app);
  studio.register(app);
  library.register(app);
  practice.register(app);
  projects.register(app);

  function beforeUnload(event) {
    if (data && editVersion !== savedVersion) {
      app.flush();
      event.preventDefault();
      event.returnValue = '';
    }
  }

  function globalClick(event) {
    if (event.target.closest?.('#settings-button, #home-button')) app.flush();
  }

  function visibility() {
    if (document.visibilityState === 'hidden') app.flush();
  }

  app.start = async () => {
    ui.setAppContent('<section class="contents-page"><div class="loading-state" role="status">Loading…</div></section>');
    const loading = root.firstElementChild;
    try {
      const loaded = await context.storage.load();
      if (closed || root.firstElementChild !== loading) return;
      if (loaded) {
        validateData(loaded);
        data = clone(loaded);
        knownWrite = loaded.writeId || null;
      }
    } catch (error) {
      if (closed || root.firstElementChild !== loading) return;
      ui.setAppContent(`<section class="contents-page"><div class="empty-state"><h2>Unable to load this workspace</h2><p>${esc(error.message)}</p><button type="button" class="button button-primary" data-home>Back to challenges</button></div></section>`);
      root.querySelector('[data-home]').addEventListener('click', context.goHome);
      return;
    }
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', globalClick, true);
    document.addEventListener('visibilitychange', visibility);
    app.render();
  };

  app.close = () => {
    app.cleanup();
    if (data && editVersion !== savedVersion) app.flush();
    closed = true;
    app.removeLibraryListeners?.();
    clearTimeout(saveTimer);
    window.removeEventListener('beforeunload', beforeUnload);
    document.removeEventListener('click', globalClick, true);
    document.removeEventListener('visibilitychange', visibility);
  };

  return app;
}

export async function otherChallenges(context) {
  const { getAll } = await import('../../../core/db.js');
  const challenges = await getAll('challenges');
  const result = [];
  for (const challenge of challenges) {
    if (challenge.deletedAt || challenge.moduleId !== 'web-development' || challenge.id === context.challenge.id) continue;
    const data = await getSetting(`module:web-development:${challenge.id}`);
    if (data) result.push({ challenge, data });
  }
  return result;
}

export { badge, empty, dateNow, getLearningProgress };
