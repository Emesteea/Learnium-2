import { createWorkspace, deleteTopic, removeItem, setCompletion, topicIds, topicPath } from '../data/storage.js';
import { COMPETENCIES, getCompetency } from '../dashboard.js';
import { badge, blocksEditor, button, codeBlock, empty, openForm, options, topicOptions } from '../components/ui.js';
import { clone, dateNow, esc, safeUrl, stamp, uid } from '../utils/index.js';

export function relatedLibrary(app, collection, id) {
  const items = app.data.library.filter((item) => (item.links || []).includes(`${collection}:${id}`) || item.source?.type === collection && item.source.id === id);
  return `<section class="wd-section"><div class="wd-row wd-between"><h2>Related library items</h2></div>
    ${items.length ? `<div class="wd-list">${items.map((item) => `<div class="wd-list-item"><div>${badge(libraryLabel(item.type))} <strong>${esc(item.title)}</strong></div>${button('Open', 'go', item.id, 'quiet', 'data-page="libraryItem"')}</div>`).join('')}</div>` : '<p class="small-muted">No linked notes or snippets yet.</p>'}
  </section>`;
}

export function libraryLabel(type) {
  return ({ snippet: 'Code snippet', note: 'Note', glossary: 'Glossary', bookmark: 'Bookmark' })[type] || 'Item';
}

function topicTree(data) {
  const result = [];
  function visit(parent, depth) {
    for (const topic of data.topics.filter((item) => (item.parentId || '') === parent)) {
      result.push({ topic, depth });
      visit(topic.id, depth + 1);
    }
  }
  visit('', 0);
  return result;
}

export const learning = {
  list(app) {
    const data = app.data;
    const selected = app.filters.topic && app.find('topics', app.filters.topic) ? app.filters.topic : '';
    const topic = app.find('topics', selected);
    const ids = selected ? topicIds(data, selected) : null;
    const lessons = data.lessons.filter((item) => !ids || ids.has(item.topicId));
    const pathways = [...new Set(data.topics.map((item) => item.pathway || 'Other topics'))];

    let tree = '';
    for (const pathway of pathways) {
      const roots = data.topics.filter((item) => !item.parentId && (item.pathway || 'Other topics') === pathway);
      const included = new Set();
      roots.forEach((item) => topicIds(data, item.id).forEach((id) => included.add(id)));
      tree += `<div class="wd-tree-group"><div class="wd-tree-label">${esc(pathway)}</div>
        ${topicTree(data).filter(({ topic: item }) => included.has(item.id)).map(({ topic: item, depth }) =>
          `<button type="button" class="wd-tree-item ${selected === item.id ? 'active' : ''}" style="--depth:${Math.min(depth, 5)}" data-action="topic-select" data-id="${esc(item.id)}">${esc(item.title)}</button>`).join('')}
      </div>`;
    }

    const competency = topic ? getCompetency(data, topic) : null;
    return `<div class="wd-toolbar"><div><h2>Learning pathway</h2><p class="small-muted">Organise lessons into topics and subtopics.</p></div>
      <div class="wd-row">${button('＋ Add topic', 'topic-add')}${button('＋ Add lesson', 'lesson-add', '', 'primary')}</div></div>
      <div class="wd-learning-layout">
        <aside class="wd-panel wd-topics" aria-label="Topics">
          <button type="button" class="wd-tree-item ${!selected ? 'active' : ''}" data-action="topic-select" data-id="">All topics</button>
          ${tree || '<p class="small-muted">Add a topic to organise your lessons.</p>'}
        </aside>
        <div class="wd-stack">
          ${topic ? `<article class="wd-panel">
            <div class="wd-row wd-between"><div><div class="eyebrow">${esc(topic.pathway || 'Topic')}</div><h2>${esc(topicPath(data, topic.id))}</h2></div>
            <div class="wd-row">${button('Edit topic', 'topic-edit', topic.id)}${button('＋ Subtopic', 'topic-add', topic.id)}${button('Delete', 'topic-delete', topic.id, 'quiet')}</div></div>
            ${topic.description ? `<p class="wd-prose">${esc(topic.description)}</p>` : ''}
            <div class="wd-competency"><div>${badge(competency.label, competency.status === 'demonstrated' ? 'success' : '')}
              <span class="small-muted">${esc(competency.evidence)}</span></div>${button('Update competency', 'competency', topic.id)}</div>
            ${topic.competency?.note ? `<p class="wd-prose small-muted">${esc(topic.competency.note)}</p>` : ''}
          </article>` : ''}
          <section>
            <div class="wd-row wd-between wd-section-head"><h2>${topic ? 'Lessons' : 'All lessons'}</h2><span class="small-muted">${lessons.length} ${lessons.length === 1 ? 'lesson' : 'lessons'}</span></div>
            ${lessons.length ? `<div class="wd-list">${lessons.map((lesson, index) => `<article class="wd-list-item">
              <div class="wd-list-main"><span class="wd-number">${lesson.completed ? '✓' : index + 1}</span><div>
              <button type="button" class="wd-title-button" data-action="go" data-page="lesson" data-id="${esc(lesson.id)}">${esc(lesson.title)}</button>
              <div class="small-muted">${esc(topicPath(data, lesson.topicId) || 'No topic')}</div></div></div>
              <div class="wd-row">${lesson.completed ? badge('Completed', 'success') : ''}${button('Open', 'go', lesson.id, 'secondary', 'data-page="lesson"')}</div>
            </article>`).join('')}</div>` : empty('No lessons here yet', 'Add a lesson with explanations, code examples, and resources.', button('＋ Add lesson', 'lesson-add', '', 'primary'))}
          </section>
          ${topic ? topicConnections(app, topic) : ''}
        </div>
      </div>`;
  },

  detail(app) {
    const data = app.data;
    const lesson = app.find('lessons', app.view.id);
    const index = data.lessons.findIndex((item) => item.id === lesson.id);
    const previous = data.lessons[index - 1];
    const next = data.lessons[index + 1];
    const exercises = data.exercises.filter((item) => item.lessonId === lesson.id);
    return `<div class="wd-toolbar">${button('← Back', 'back', '', 'quiet')}
      <div class="wd-row">${button('Edit lesson', 'lesson-edit', lesson.id)}${button('Delete', 'lesson-delete', lesson.id, 'quiet')}
      ${button(lesson.completed ? '✓ Completed' : 'Mark lesson complete', 'lesson-complete', lesson.id, lesson.completed ? 'complete' : 'primary')}</div></div>
      <article class="wd-panel wd-reading">
        <div class="eyebrow">${esc(topicPath(data, lesson.topicId) || 'Lesson')}</div>
        <h2 class="wd-detail-title">${esc(lesson.title)}</h2>
        ${lesson.blocks.map((block) => {
          if (block.type === 'text') return `<section class="wd-lesson-block">${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<div class="wd-prose">${esc(block.content || '')}</div></section>`;
          if (block.type === 'link') return `<section class="wd-lesson-block"><a href="${esc(safeUrl(block.url))}" target="_blank" rel="noopener noreferrer">${esc(block.title || block.url)} ↗</a></section>`;
          const runnable = block.files.some((file) => /\.(html?|css|m?js)$/i.test(file.path));
          return `<section class="wd-lesson-block"><div class="wd-row wd-between"><h3>${esc(block.title || 'Code example')}</h3>
            ${runnable ? button('Try this example →', 'lesson-try', `${lesson.id}|${block.id}`, 'primary') : ''}</div>
            ${block.files.map((file) => codeBlock(file, { theme: data.preferences?.codeTheme || 'dark' })).join('')}</section>`;
        }).join('')}
        ${lesson.prediction ? `<section class="wd-callout"><h3>Predict before running</h3><p class="wd-prose">${esc(lesson.prediction)}</p></section>` : ''}
      </article>
      <section class="wd-panel wd-section"><div class="wd-row wd-between"><h2>Personal notes</h2>${button(lesson.notes ? 'Edit notes' : 'Add notes', 'lesson-notes', lesson.id)}</div>
        ${lesson.notes ? `<div class="wd-prose">${esc(lesson.notes)}</div>` : '<p class="small-muted">Record questions or observations about this lesson.</p>'}</section>
      ${exercises.length ? `<section class="wd-section"><h2>Practice</h2><div class="wd-list">${exercises.map((exercise) => `<div class="wd-list-item"><div><strong>${esc(exercise.title)}</strong> ${exercise.completed ? badge('Completed', 'success') : ''}</div>${button('Open exercise', 'go', exercise.id, 'secondary', 'data-page="exercise"')}</div>`).join('')}</div></section>` : ''}
      ${relatedLibrary(app, 'lessons', lesson.id)}
      <div class="wd-row wd-between wd-section">
        <div>${previous ? button(`← ${esc(previous.title)}`, 'go', previous.id, 'secondary', 'data-page="lesson"') : ''}</div>
        <div>${next ? button(`${esc(next.title)} →`, 'go', next.id, 'secondary', 'data-page="lesson"') : ''}</div>
      </div>`;
  },

  register(app) {
    const { actions, ui } = app;

    function topicForm(topic = null, parentId = '') {
      const data = app.data;
      const excluded = topic ? topicIds(data, topic.id) : new Set();
      openForm(ui, {
        title: topic ? 'Edit topic' : 'Add topic',
        values: topic || { parentId, pathway: app.find('topics', parentId)?.pathway || '' },
        fields: [
          { name: 'title', label: 'Topic name', required: true, full: true },
          { name: 'parentId', label: 'Parent topic', type: 'select', options: [['', 'None — top-level topic'], ...data.topics.filter((item) => !excluded.has(item.id)).map((item) => [item.id, topicPath(data, item.id)])] },
          { name: 'technology', label: 'Technology', placeholder: 'HTML, CSS, React…', hint: 'Separate multiple technologies with commas.' },
          { name: 'pathway', label: 'Learning pathway', placeholder: 'Full-stack web development', full: true, hint: 'Group top-level topics into a learning pathway.' },
          { name: 'description', label: 'Description', type: 'textarea', rows: 3 },
        ],
        onSubmit: (values) => app.commit((next) => {
          if (topic) Object.assign(next.topics.find((item) => item.id === topic.id), pick(values, ['title', 'parentId', 'technology', 'pathway', 'description']), { updatedAt: dateNow() });
          else next.topics.push(stamp({ ...pick(values, ['title', 'parentId', 'technology', 'pathway', 'description']), competency: { status: 'auto', note: '' } }));
        }, { message: 'Topic saved.' }),
      });
    }

    function lessonForm(lesson = null) {
      const data = app.data;
      openForm(ui, {
        title: lesson ? 'Edit lesson' : 'Add lesson',
        wide: true,
        values: lesson || { topicId: app.filters.topic || '' },
        fields: [
          { name: 'title', label: 'Lesson title', required: true },
          { name: 'topicId', label: 'Topic', type: 'select', options: [['', 'No topic'], ...data.topics.map((topic) => [topic.id, topicPath(data, topic.id)])] },
          { name: 'prediction', label: 'Prediction question (optional)', type: 'textarea', rows: 2, hint: 'Ask yourself what the example will do before running it.' },
        ],
        extra: blocksEditor(lesson?.blocks || [{ id: uid(), type: 'text', title: '', content: '' }]),
        onSubmit: async (values) => {
          const id = lesson?.id || uid();
          await app.commit((next) => {
            const fields = { title: values.title, topicId: values.topicId, prediction: values.prediction, blocks: values.blocks };
            for (const block of fields.blocks) {
              if (block.type === 'link' && !safeUrl(block.url)) throw new Error('Resource links must use http or https.');
            }
            if (lesson) Object.assign(next.lessons.find((item) => item.id === id), fields, { updatedAt: dateNow() });
            else next.lessons.push(stamp({ id, ...fields, notes: '', completed: false }));
          }, { render: false, message: 'Lesson saved.' });
          if (lesson) app.render();
          else await app.navigate('lesson', id);
        },
      });
    }

    Object.assign(actions, {
      'topic-select': (id) => { app.filters.topic = id; app.render(); },
      'topic-add': (id) => topicForm(null, id),
      'topic-edit': (id) => topicForm(app.find('topics', id)),
      'topic-delete': async (id) => {
        const topic = app.find('topics', id);
        if (!await ui.confirmAction({ title: 'Delete this topic?', message: `“${topic.title}” will be deleted. Its lessons and other content will be kept, and its subtopics will move up one level.` })) return;
        await app.change((next) => deleteTopic(next, id), { message: 'Topic deleted.' });
      },
      competency: (id) => {
        const topic = app.find('topics', id);
        const current = getCompetency(app.data, topic);
        openForm(ui, {
          title: `Competency: ${topic.title}`,
          values: { status: topic.competency?.status || 'auto', note: topic.competency?.note || '' },
          fields: [
            { name: 'status', label: 'Competency', type: 'select', full: true, options: [['auto', `Suggested from progress (${COMPETENCIES.find(([key]) => key === current.suggested)[1]})`], ...COMPETENCIES] },
            { name: 'note', label: 'Evidence or reflection', type: 'textarea', rows: 4 },
          ],
          extra: `<p class="small-muted full-width">${esc(current.evidence)} · ${current.independent} exercises passed independently with automated tests.</p>`,
          onSubmit: (values) => app.commit((next) => {
            next.topics.find((item) => item.id === id).competency = { status: values.status, note: values.note };
          }, { message: 'Competency saved.' }),
        });
      },
      'lesson-add': () => lessonForm(),
      'lesson-edit': (id) => lessonForm(app.find('lessons', id)),
      'lesson-delete': async (id) => {
        const lesson = app.find('lessons', id);
        if (!await ui.confirmAction({ title: 'Delete this lesson?', message: `“${lesson.title}” will be deleted. Experiments and snippets created from it will be kept.` })) return;
        const ok = await app.change((next) => removeItem(next, 'lessons', id), { render: false });
        if (ok) app.navigate('learn');
      },
      'lesson-complete': (id) => app.change((next) => {
        const lesson = next.lessons.find((item) => item.id === id);
        setCompletion(next, lesson, !lesson.completed, 'lesson');
      }),
      'lesson-notes': (id) => {
        const lesson = app.find('lessons', id);
        openForm(ui, {
          title: 'Lesson notes', values: lesson,
          fields: [{ name: 'notes', label: 'Personal notes', type: 'textarea', rows: 8 }],
          onSubmit: (values) => app.commit((next) => {
            Object.assign(next.lessons.find((item) => item.id === id), { notes: values.notes, updatedAt: dateNow() });
          }, { message: 'Notes saved.' }),
        });
      },
      'lesson-try': async (key) => {
        const [lessonId, blockId] = key.split('|');
        const lesson = app.find('lessons', lessonId);
        const block = lesson.blocks.find((item) => item.id === blockId);
        const existing = app.data.workspaces.find((item) => item.source?.type === 'lessons' && item.source.id === lessonId && item.source.blockId === blockId);
        if (existing) {
          await app.navigate('workspace', existing.id, { autoRun: true });
          return;
        }
        const workspace = createWorkspace({
          title: block.title || lesson.title,
          mode: block.files.length > 1 ? 'project' : 'quick',
          files: clone(block.files),
          source: { type: 'lessons', id: lessonId, blockId },
          topicId: lesson.topicId || '',
        });
        if (await app.change((next) => { next.workspaces.push(workspace); }, { render: false })) {
          await app.navigate('workspace', workspace.id, { autoRun: true });
        }
      },
    });
  },
};

function topicConnections(app, topic) {
  const ids = topicIds(app.data, topic.id);
  const groups = [
    ['exercises', 'exercise', 'Exercises'],
    ['projects', 'project', 'Projects'],
    ['library', 'libraryItem', 'Library'],
  ];
  return groups.map(([collection, page, title]) => {
    const items = app.data[collection].filter((item) => ids.has(item.topicId));
    if (!items.length) return '';
    return `<section><h2>${title}</h2><div class="wd-list">${items.map((item) => `<div class="wd-list-item"><strong>${esc(item.title)}</strong>${button('Open', 'go', item.id, 'quiet', `data-page="${page}"`)}</div>`).join('')}</div></section>`;
  }).join('');
}

export function pick(object, keys) {
  return Object.fromEntries(keys.map((key) => [key, object[key]]));
}

export { options, stamp, topicOptions };
