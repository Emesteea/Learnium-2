import { cleanHtml, esc } from '../utils/index.js';

const WEEKDAYS = [
  ['mon', 'Monday'],
  ['tue', 'Tuesday'],
  ['wed', 'Wednesday'],
  ['thu', 'Thursday'],
  ['fri', 'Friday'],
  ['sat', 'Saturday'],
  ['sun', 'Sunday'],
];

function field(label, name, value = '', required = false, placeholder = '') {
  return `<label class="field"><span>${esc(label)}${required ? ' *' : ''}</span><input name="${name}" value="${esc(value)}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}"></label>`;
}
function area(label, name, value = '', required = false, rows = 4) {
  return `<label class="field full-width"><span>${esc(label)}${required ? ' *' : ''}</span><textarea name="${name}" rows="${rows}" ${required ? 'required' : ''}>${esc(value)}</textarea></label>`;
}

function linkRow(link = {}) {
  return `<article class="builder-card" data-link-row>
    <div class="builder-card-head"><strong>Link</strong><div>
      <button class="icon-button" type="button" data-move-row="up" aria-label="Move link up">↑</button>
      <button class="icon-button" type="button" data-move-row="down" aria-label="Move link down">↓</button>
      <button class="icon-button" type="button" data-remove-row aria-label="Remove link">×</button>
    </div></div>
    ${field('Title', 'linkTitle', link.title || '', true)}
    ${field('URL', 'linkUrl', link.url || '', true, 'https://')}
    ${area('Description', 'linkDescription', link.description || '', false, 2)}
    ${field('Tags', 'linkTags', Array.isArray(link.tags) ? link.tags.join(', ') : link.tags || '')}
  </article>`;
}

function taskRow(task = {}) {
  return `<article class="builder-card" data-task-row>
    <div class="builder-card-head"><strong>Task</strong><div>
      <button class="icon-button" type="button" data-move-row="up" aria-label="Move task up">↑</button>
      <button class="icon-button" type="button" data-move-row="down" aria-label="Move task down">↓</button>
      <button class="icon-button" type="button" data-remove-row aria-label="Remove task">×</button>
    </div></div>
    ${field('Title', 'taskTitle', task.title || '', true)}
    ${area('Description', 'taskDescription', task.description || '', false, 2)}
    <label class="field"><span>Start date</span><input name="taskStart" type="date" value="${esc(task.startDate || '')}"></label>
    <label class="field"><span>Due date</span><input name="taskDue" type="date" value="${esc(task.dueDate || '')}"></label>
    <label class="checkbox-field"><input name="taskDone" type="checkbox" ${task.done ? 'checked' : ''}><span>Completed</span></label>
  </article>`;
}

function milestoneRow(item = {}) {
  return `<article class="builder-card" data-milestone-row>
    <div class="builder-card-head"><strong>Milestone</strong><div>
      <button class="icon-button" type="button" data-move-row="up" aria-label="Move milestone up">↑</button>
      <button class="icon-button" type="button" data-move-row="down" aria-label="Move milestone down">↓</button>
      <button class="icon-button" type="button" data-remove-row aria-label="Remove milestone">×</button>
    </div></div>
    ${field('Title', 'milestoneTitle', item.title || '', true)}
    <label class="field"><span>Date</span><input name="milestoneDate" type="date" value="${esc(item.date || '')}"></label>
    <label class="field"><span>Status</span><select name="milestoneStatus">
      ${['planned', 'in-progress', 'done'].map((status) => `<option value="${status}" ${item.status === status ? 'selected' : ''}>${status.replace('-', ' ')}</option>`).join('')}
    </select></label>
    ${area('Description', 'milestoneDescription', item.description || '', false, 2)}
    ${field('Related tasks', 'milestoneTasks', Array.isArray(item.relatedTasks) ? item.relatedTasks.join(', ') : item.relatedTasks || '')}
  </article>`;
}

function slotRow(slot = {}) {
  return `<article class="builder-card" data-slot-row>
    <div class="builder-card-head"><strong>Time section</strong><div>
      <button class="icon-button" type="button" data-remove-row aria-label="Remove time section">×</button>
    </div></div>
    <label class="field"><span>Day</span><select name="slotDay">${WEEKDAYS.map(([id, label]) => `<option value="${id}" ${slot.day === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    ${field('Start', 'slotStart', slot.start || '09:00')}
    ${field('End', 'slotEnd', slot.end || '10:00')}
    ${field('Activity', 'slotActivity', slot.activity || '', true)}
  </article>`;
}

export function commonFormMarkup(type, entry = {}) {
  if (type === 'link') {
    const links = entry.links?.length ? entry.links : [{}];
    return `${field('Collection title', 'title', entry.title || '', true)}
      <div class="builder-actions full-width"><strong>Links</strong><button type="button" class="button button-secondary" data-add-link>＋ Add link</button></div>
      <div class="full-width" data-link-list>${links.map(linkRow).join('')}</div>`;
  }
  if (type === 'task') {
    const tasks = entry.tasks?.length ? entry.tasks : [{}];
    return `${field('Task list title', 'title', entry.title || '', true)}
      <div class="builder-actions full-width"><strong>Tasks</strong><button type="button" class="button button-secondary" data-add-task>＋ Add task</button></div>
      <div class="full-width" data-task-list>${tasks.map(taskRow).join('')}</div>`;
  }
  if (type === 'milestone') {
    const items = entry.milestones?.length ? entry.milestones : [{}];
    return `${field('Timeline title', 'title', entry.title || '', true)}
      <label class="field"><span>Timeline view</span><select name="timelineView">
        ${[['connected', 'Connected timeline'], ['horizontal', 'Horizontal timeline'], ['vertical', 'Vertical timeline']].map(([id, label]) => `<option value="${id}" ${entry.timelineView === id ? 'selected' : ''}>${label}</option>`).join('')}
      </select></label>
      <div class="builder-actions full-width"><strong>Milestones</strong><button type="button" class="button button-secondary" data-add-milestone>＋ Add milestone</button></div>
      <div class="full-width" data-milestone-list>${items.map(milestoneRow).join('')}</div>`;
  }
  if (type === 'timetable') {
    const slots = entry.slots?.length ? entry.slots : [{}];
    return `${field('Timetable title', 'title', entry.title || '', true)}
      ${area('Notes', 'timetableNotes', entry.notes || '', false, 2)}
      <div class="builder-actions full-width"><strong>Presets</strong>
        <button type="button" class="button button-secondary" data-preset-weekdays>Weekdays</button>
        <button type="button" class="button button-quiet" data-preset-weekend>Weekend</button>
      </div>
      <div class="builder-actions full-width"><strong>Time sections</strong><button type="button" class="button button-secondary" data-add-slot>＋ Add time section</button></div>
      <div class="full-width" data-slot-list>${slots.map(slotRow).join('')}</div>`;
  }
  if (type === 'drawing') {
    return `${field('Drawing title', 'title', entry.title || '', true)}
      ${area('Description', 'description', entry.description || '', false, 2)}
      <p class="small-muted">Create and edit the drawing after saving. Existing drawings keep their current marks.</p>`;
  }
  return '';
}

export function bindCommonForm(body, type) {
  const add = (selector, list, markup) => {
    body.querySelector(selector)?.addEventListener('click', () => {
      body.querySelector(list)?.insertAdjacentHTML('beforeend', markup());
    });
  };
  add('[data-add-link]', '[data-link-list]', () => linkRow());
  add('[data-add-task]', '[data-task-list]', () => taskRow());
  add('[data-add-milestone]', '[data-milestone-list]', () => milestoneRow());
  add('[data-add-slot]', '[data-slot-list]', () => slotRow());
  const fillPreset = (days) => {
    const list = body.querySelector('[data-slot-list]');
    if (!list) return;
    list.innerHTML = days.map((day) => slotRow({ day, start: '09:00', end: '10:00', activity: 'Study' })).join('');
  };
  body.querySelector('[data-preset-weekdays]')?.addEventListener('click', () => fillPreset(['mon', 'tue', 'wed', 'thu', 'fri']));
  body.querySelector('[data-preset-weekend]')?.addEventListener('click', () => fillPreset(['sat', 'sun']));
}

function text(row, name) {
  return String(row.querySelector(`[name="${name}"]`)?.value || '').trim();
}

export function readCommonForm(body, type) {
  if (type === 'link') {
    const links = [...body.querySelectorAll('[data-link-row]')].map((row) => ({
      title: text(row, 'linkTitle'),
      url: text(row, 'linkUrl'),
      description: text(row, 'linkDescription'),
      tags: text(row, 'linkTags').split(',').map((tag) => tag.trim()).filter(Boolean),
    }));
    if (!links.length || links.some((link) => !link.title || !link.url)) {
      throw new Error('Each link needs a title and a URL.');
    }
    for (const link of links) {
      if (!/^(https?:|mailto:)/i.test(link.url)) throw new Error('Links must start with https://, http://, or mailto:.');
    }
    return { links };
  }
  if (type === 'task') {
    const tasks = [...body.querySelectorAll('[data-task-row]')].map((row) => ({
      title: text(row, 'taskTitle'),
      description: text(row, 'taskDescription'),
      startDate: text(row, 'taskStart'),
      dueDate: text(row, 'taskDue'),
      done: Boolean(row.querySelector('[name="taskDone"]')?.checked),
    }));
    if (!tasks.length || tasks.some((task) => !task.title)) throw new Error('Each task needs a title.');
    return { tasks };
  }
  if (type === 'milestone') {
    const milestones = [...body.querySelectorAll('[data-milestone-row]')].map((row) => ({
      title: text(row, 'milestoneTitle'),
      date: text(row, 'milestoneDate'),
      status: row.querySelector('[name="milestoneStatus"]')?.value || 'planned',
      description: text(row, 'milestoneDescription'),
      relatedTasks: text(row, 'milestoneTasks').split(',').map((item) => item.trim()).filter(Boolean),
    }));
    if (!milestones.length || milestones.some((item) => !item.title)) throw new Error('Each milestone needs a title.');
    return {
      timelineView: body.querySelector('[name="timelineView"]')?.value || 'connected',
      milestones,
    };
  }
  if (type === 'timetable') {
    const slots = [...body.querySelectorAll('[data-slot-row]')].map((row) => ({
      day: row.querySelector('[name="slotDay"]')?.value || 'mon',
      start: text(row, 'slotStart') || '09:00',
      end: text(row, 'slotEnd') || '10:00',
      activity: text(row, 'slotActivity'),
    }));
    if (!slots.length || slots.some((slot) => !slot.activity)) throw new Error('Each time section needs an activity.');
    for (const day of WEEKDAYS.map(([id]) => id)) {
      const daySlots = slots.filter((slot) => slot.day === day).sort((a, b) => a.start.localeCompare(b.start));
      for (let i = 1; i < daySlots.length; i++) {
        if (daySlots[i].start < daySlots[i - 1].end) {
          throw new Error(`Time sections overlap on ${WEEKDAYS.find(([id]) => id === day)[1]}.`);
        }
      }
    }
    return { slots, notes: String(body.querySelector('[name="timetableNotes"]')?.value || '').trim() };
  }
  if (type === 'drawing') {
    return {
      description: String(body.querySelector('[name="description"]')?.value || '').trim(),
      drawing: body.dataset.existingDrawing ? JSON.parse(body.dataset.existingDrawing) : { version: 1, width: 960, height: 540, items: [] },
    };
  }
  return {};
}

export function drawingPayload(entry) {
  return JSON.stringify(entry?.drawing || { version: 1, width: 960, height: 540, items: [] });
}

export { WEEKDAYS, cleanHtml };
