import { createWorkspace, removeItem, setCompletion, topicPath } from '../data/storage.js';
import { badge, button, empty, openForm } from '../components/ui.js';
import { dateNow, esc, files, safeUrl, stamp, uid } from '../utils/index.js';
import { relatedLibrary } from './learning.js';

export const projects = {
  list(app) {
    return `<div class="wd-toolbar"><div><h2>Projects</h2><p class="small-muted">Build a website in Studio or track an application developed on your computer.</p></div>
      ${button('＋ New project', 'project-add', '', 'primary')}</div>
      ${app.data.projects.length ? `<div class="wd-grid wd-grid-two">${app.data.projects.map((project) => {
        const done = project.tasks.filter((task) => task.completed).length;
        return `<article class="wd-panel wd-card"><div class="wd-row">${badge(project.kind === 'external' ? 'External project' : 'Studio project')}${project.completed ? badge('Completed', 'success') : ''}</div>
          <h3>${esc(project.title)}</h3><p class="wd-prose wd-clamp">${esc(project.description || '')}</p>
          <p class="small-muted">${done} of ${project.tasks.length} tasks complete${project.topicId ? ` · ${esc(topicPath(app.data, project.topicId))}` : ''}</p>
          <div class="wd-card-actions">${button('Open project', 'go', project.id, 'primary', 'data-page="project"')}</div></article>`;
      }).join('')}</div>` : empty('No projects yet', 'Create a project to apply what you have learned.', button('＋ New project', 'project-add', '', 'primary'))}`;
  },

  detail(app) {
    const project = app.find('projects', app.view.id);
    const groups = [...new Set(project.tasks.map((task) => task.milestone || ''))];
    return `<div class="wd-toolbar">${button('← Back', 'back', '', 'quiet')}
      <div class="wd-row">${button('Edit project', 'project-edit', project.id)}${button('Delete', 'project-delete', project.id, 'quiet')}
      ${button(project.completed ? '✓ Completed' : 'Mark project complete', 'project-complete', project.id, project.completed ? 'complete' : 'secondary')}
      ${project.kind !== 'external' ? button('Open in Studio', 'project-studio', project.id, 'primary') : ''}</div></div>
      <article class="wd-panel">
        <div class="wd-row">${badge(project.kind === 'external' ? 'External project' : 'Studio project')}${project.topicId ? `<span class="small-muted">${esc(topicPath(app.data, project.topicId))}</span>` : ''}</div>
        <h2 class="wd-detail-title">${esc(project.title)}</h2>
        <div class="wd-prose">${esc(project.description || '')}</div>
        <div class="wd-row wd-section-small">
          ${project.repositoryUrl ? `<a href="${esc(safeUrl(project.repositoryUrl))}" target="_blank" rel="noopener noreferrer">Repository ↗</a>` : ''}
          ${project.deploymentUrl ? `<a href="${esc(safeUrl(project.deploymentUrl))}" target="_blank" rel="noopener noreferrer">Deployed website ↗</a>` : ''}
        </div>
      </article>
      <section class="wd-panel wd-section"><div class="wd-row wd-between"><h2>Tasks and milestones</h2>${button('＋ Add task', 'task-add', project.id)}</div>
        ${project.tasks.length ? groups.map((group) => `<div class="wd-section-small"><h3>${esc(group || 'Tasks')}</h3>
          <div class="wd-list">${project.tasks.filter((task) => (task.milestone || '') === group).map((task) => `<div class="wd-list-item">
            <label class="checkbox-field wd-task"><input type="checkbox" data-action="task-toggle" data-id="${esc(task.id)}" ${task.completed ? 'checked' : ''}><span class="${task.completed ? 'wd-done' : ''}">${esc(task.title)}</span></label>
            <div class="wd-row">${button('Edit', 'task-edit', task.id, 'quiet')}${button('Delete', 'task-delete', task.id, 'quiet')}</div>
          </div>`).join('')}</div></div>`).join('') : '<p class="small-muted">Break the project into small tasks. Give related tasks the same milestone name to group them.</p>'}
      </section>
      <section class="wd-panel wd-section"><div class="wd-row wd-between"><h2>Project documentation</h2>${button('Edit documentation', 'project-docs', project.id)}</div>
        ${project.documentation ? `<div class="wd-prose">${esc(project.documentation)}</div>` : '<p class="small-muted">Record decisions, instructions, and what you learned while building this project.</p>'}
      </section>
      ${relatedLibrary(app, 'projects', project.id)}`;
  },

  register(app) {
    const { actions, ui } = app;
    function form(project = null) {
      openForm(ui, {
        title: project ? 'Edit project' : 'New project',
        wide: true,
        values: project || { kind: 'internal', topicId: app.filters.topic || '' },
        fields: [
          { name: 'title', label: 'Project title', required: true, full: true },
          { name: 'kind', label: 'Project type', type: 'select', options: [['internal', 'Build in Coding Studio'], ['external', 'Track an external project']] },
          { name: 'topicId', label: 'Related topic', type: 'select', options: [['', 'No topic'], ...app.data.topics.map((topic) => [topic.id, topicPath(app.data, topic.id)])] },
          { name: 'description', label: 'Goal and description', type: 'textarea', rows: 4 },
          { name: 'repositoryUrl', label: 'Repository link (optional)', type: 'url', placeholder: 'https://github.com/…' },
          { name: 'deploymentUrl', label: 'Deployed website (optional)', type: 'url', placeholder: 'https://…' },
        ],
        onSubmit: async (values) => {
          for (const key of ['repositoryUrl', 'deploymentUrl']) {
            if (values[key] && !safeUrl(values[key])) throw new Error('Project links must use http or https.');
          }
          const id = project?.id || uid();
          await app.commit((next) => {
            const fields = {
              title: values.title, kind: values.kind, topicId: values.topicId,
              description: values.description, repositoryUrl: safeUrl(values.repositoryUrl),
              deploymentUrl: safeUrl(values.deploymentUrl),
            };
            if (project) Object.assign(next.projects.find((item) => item.id === id), fields, { updatedAt: dateNow() });
            else next.projects.push(stamp({ id, ...fields, tasks: [], documentation: '', workspaceId: '', completed: false }));
          }, { render: false, message: 'Project saved.' });
          if (project) app.render();
          else await app.navigate('project', id);
        },
      });
    }

    function taskForm(task = null) {
      const project = app.find('projects', app.view.id);
      openForm(ui, {
        title: task ? 'Edit task' : 'Add task',
        values: task || {},
        fields: [
          { name: 'title', label: 'Task', required: true, full: true },
          { name: 'milestone', label: 'Milestone (optional)', full: true, placeholder: 'For example, First version' },
        ],
        onSubmit: (values) => app.commit((next) => {
          const target = next.projects.find((item) => item.id === project.id);
          if (task) Object.assign(target.tasks.find((item) => item.id === task.id), { title: values.title, milestone: values.milestone });
          else target.tasks.push({ id: uid(), title: values.title, milestone: values.milestone, completed: false });
          target.updatedAt = dateNow();
        }),
      });
    }

    Object.assign(actions, {
      'project-add': () => form(),
      'project-edit': (id) => form(app.find('projects', id)),
      'project-delete': async (id) => {
        const project = app.find('projects', id);
        if (!await ui.confirmAction({ title: 'Delete this project?', message: `“${project.title}” and its tasks will be deleted. Its code workspace will remain in Studio.` })) return;
        if (await app.change((next) => removeItem(next, 'projects', id), { render: false })) app.navigate('projects');
      },
      'project-complete': (id) => app.change((next) => {
        const project = next.projects.find((item) => item.id === id);
        setCompletion(next, project, !project.completed, 'project');
      }),
      'project-studio': async (id) => {
        const project = app.find('projects', id);
        if (app.find('workspaces', project.workspaceId)) {
          await app.navigate('workspace', project.workspaceId);
          return;
        }
        const ws = createWorkspace({
          title: project.title, mode: 'project',
          files: files('index.html', '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>My project</title>\n</head>\n<body>\n  <h1>My project</h1>\n</body>\n</html>\n', 'style.css', '', 'script.js', ''),
          source: { type: 'projects', id }, topicId: project.topicId || '',
        });
        if (await app.change((next) => {
          next.workspaces.push(ws);
          next.projects.find((item) => item.id === id).workspaceId = ws.id;
        }, { render: false })) await app.navigate('workspace', ws.id);
      },
      'project-docs': (id) => {
        const project = app.find('projects', id);
        openForm(ui, {
          title: 'Project documentation', wide: true, values: project,
          fields: [{ name: 'documentation', label: 'Documentation', type: 'textarea', rows: 12 }],
          onSubmit: (values) => app.commit((next) => {
            Object.assign(next.projects.find((item) => item.id === id), { documentation: values.documentation, updatedAt: dateNow() });
          }, { message: 'Documentation saved.' }),
        });
      },
      'task-add': () => taskForm(),
      'task-edit': (id) => taskForm(app.find('projects', app.view.id).tasks.find((task) => task.id === id)),
      'task-toggle': (id, target) => {
        const projectId = app.view.id;
        const completed = target.checked;
        return app.change((next) => {
          const project = next.projects.find((item) => item.id === projectId);
          project.tasks.find((task) => task.id === id).completed = completed;
          project.updatedAt = dateNow();
        });
      },
      'task-delete': async (id) => {
        const projectId = app.view.id;
        if (!await ui.confirmAction({ title: 'Delete this task?', message: 'This task will be removed from the project.' })) return;
        await app.change((next) => {
          const project = next.projects.find((item) => item.id === projectId);
          project.tasks = project.tasks.filter((task) => task.id !== id);
        });
      },
    });
  },
};
