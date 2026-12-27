import { cleanHtml, esc } from '../utils/index.js';
import { WEEKDAYS } from '../components/common-forms.js';

const dayLabel = (id) => WEEKDAYS.find(([key]) => key === id)?.[1] || id;

export function commonActivityView(entry) {
  if (entry.type === 'link') {
    const links = entry.links || [];
    return `<section class="common-tool-view link-collection">
      <div class="contents-toolbar"><label class="field"><span>Filter links</span><input data-link-filter placeholder="Title, tag, or description"></label></div>
      ${links.length ? `<ul class="common-link-list">${links.map((link, index) => `<li data-link-item data-text="${esc(`${link.title} ${link.description || ''} ${(link.tags || []).join(' ')}`.toLowerCase())}">
        <a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.title)}</a>
        ${link.description ? `<p>${esc(link.description)}</p>` : ''}
        ${link.tags?.length ? `<p class="small-muted">${esc(link.tags.join(', '))}</p>` : ''}
        <small>${esc(link.url)}</small>
      </li>`).join('')}</ul>` : '<p class="small-muted">No links yet.</p>'}
    </section>`;
  }
  if (entry.type === 'task') {
    const tasks = entry.tasks || [];
    return `<section class="common-tool-view task-list">
      <div class="contents-toolbar"><label class="field"><span>Show</span><select data-task-filter>
        <option value="all">All tasks</option><option value="open">Open</option><option value="upcoming">Upcoming</option><option value="done">Completed</option><option value="overdue">Overdue</option>
      </select></label></div>
      ${tasks.length ? `<ul class="common-task-list">${tasks.map((task, index) => {
        const overdue = task.dueDate && !task.done && task.dueDate < new Date().toISOString().slice(0, 10);
        const upcoming = !task.done && task.dueDate && task.dueDate >= new Date().toISOString().slice(0, 10);
        return `<li data-task-item data-done="${task.done ? '1' : '0'}" data-overdue="${overdue ? '1' : '0'}" data-upcoming="${upcoming ? '1' : '0'}">
          <label class="checkbox-field"><input type="checkbox" data-task-toggle="${index}" ${task.done ? 'checked' : ''}><span><strong>${esc(task.title)}</strong></span></label>
          ${task.description ? `<p>${esc(task.description)}</p>` : ''}
          <p class="small-muted">${[task.startDate && `Starts ${task.startDate}`, task.dueDate && `Due ${task.dueDate}`, overdue ? 'Overdue' : ''].filter(Boolean).join(' · ')}</p>
        </li>`;
      }).join('')}</ul>` : '<p class="small-muted">No tasks yet.</p>'}
    </section>`;
  }
  if (entry.type === 'milestone') {
    const view = entry.timelineView || 'connected';
    const items = entry.milestones || [];
    return `<section class="common-tool-view milestone-timeline is-${esc(view)}">
      ${items.length ? `<ol>${items.map((item) => `<li>
        <strong>${esc(item.title)}</strong>
        <span class="small-muted">${esc([item.date, item.status].filter(Boolean).join(' · '))}</span>
        ${item.description ? `<p>${esc(item.description)}</p>` : ''}
        ${item.relatedTasks?.length ? `<p class="small-muted">Related: ${esc(item.relatedTasks.join(', '))}</p>` : ''}
      </li>`).join('')}</ol>` : '<p class="small-muted">No milestones yet.</p>'}
    </section>`;
  }
  if (entry.type === 'timetable') {
    const slots = entry.slots || [];
    const byDay = Object.fromEntries(WEEKDAYS.map(([id]) => [id, slots.filter((slot) => slot.day === id)]));
    return `<section class="common-tool-view timetable-view">
      ${entry.notes ? `<p>${esc(entry.notes)}</p>` : ''}
      <div class="timetable-grid">${WEEKDAYS.map(([id, label]) => `<section class="timetable-day"><h3>${label}</h3>${
        byDay[id].length
          ? byDay[id].map((slot) => `<article><strong>${esc(slot.start)}–${esc(slot.end)}</strong><p>${esc(slot.activity)}</p></article>`).join('')
          : '<p class="small-muted">No activities</p>'
      }</section>`).join('')}</div>
    </section>`;
  }
  if (entry.type === 'drawing') {
    return `<section class="common-tool-view drawing-view">
      ${entry.description ? `<p>${esc(entry.description)}</p>` : ''}
      <div class="drawing-toolbar">
        <button type="button" class="button button-secondary button-small" data-draw-tool="pen">Pen</button>
        <button type="button" class="button button-quiet button-small" data-draw-tool="line">Line</button>
        <button type="button" class="button button-quiet button-small" data-draw-tool="rect">Rectangle</button>
        <button type="button" class="button button-quiet button-small" data-draw-tool="arrow">Arrow</button>
        <button type="button" class="button button-quiet button-small" data-draw-tool="ellipse">Ellipse</button>
        <button type="button" class="button button-quiet button-small" data-draw-tool="highlight">Highlight</button>
        <button type="button" class="button button-quiet button-small" data-draw-tool="text">Text</button>
        <label class="small-muted">Colour <input type="color" data-draw-color value="#1d3558"></label>
        <button type="button" class="button button-quiet button-small" data-draw-undo>Undo</button>
        <button type="button" class="button button-quiet button-small" data-draw-redo>Redo</button>
        <button type="button" class="button button-secondary button-small" data-draw-save>Save drawing</button>
        <button type="button" class="button button-quiet button-small" data-draw-export>Export PNG</button>
      </div>
      <canvas class="drawing-canvas" data-drawing-canvas width="960" height="540" aria-label="Drawing canvas"></canvas>
    </section>`;
  }
  if (['lesson', 'note'].includes(entry.type)) {
    return `<article class="note-reading ${entry.type === 'note' ? 'is-quick-note' : 'is-lesson'}"><div class="rich-content">${cleanHtml(entry.content || '')}</div></article>`;
  }
  return '';
}

export function commonActivityPreview(entry) {
  if (entry.type === 'link') return `${entry.links?.length || 0} links`;
  if (entry.type === 'task') {
    const tasks = entry.tasks || [];
    return `${tasks.filter((task) => task.done).length}/${tasks.length} tasks complete`;
  }
  if (entry.type === 'milestone') return `${entry.milestones?.length || 0} milestones`;
  if (entry.type === 'timetable') return `${entry.slots?.length || 0} time sections`;
  if (entry.type === 'drawing') return entry.description || 'Drawing';
  if (entry.type === 'material') return `${entry.fileName || 'Attached reference'} · ${entry.mimeType || 'File'}`;
  return '';
}

function drawItems(ctx, items) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const item of items) {
    ctx.strokeStyle = item.color || '#1d3558';
    ctx.fillStyle = item.color || '#1d3558';
    ctx.lineWidth = item.width || 2;
    if (item.tool === 'pen' && item.points?.length) {
      ctx.beginPath();
      ctx.moveTo(item.points[0].x, item.points[0].y);
      for (const point of item.points.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    } else if (item.tool === 'line' || item.tool === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
      ctx.stroke();
      if (item.tool === 'arrow') {
        const angle = Math.atan2(item.y2 - item.y1, item.x2 - item.x1);
        ctx.beginPath();
        ctx.moveTo(item.x2, item.y2);
        ctx.lineTo(item.x2 - 12 * Math.cos(angle - 0.4), item.y2 - 12 * Math.sin(angle - 0.4));
        ctx.lineTo(item.x2 - 12 * Math.cos(angle + 0.4), item.y2 - 12 * Math.sin(angle + 0.4));
        ctx.closePath();
        ctx.fill();
      }
    } else if (item.tool === 'rect' || item.tool === 'highlight') {
      if (item.tool === 'highlight') {
        ctx.globalAlpha = 0.28;
        ctx.fillRect(item.x, item.y, item.w, item.h);
        ctx.globalAlpha = 1;
      }
      ctx.strokeRect(item.x, item.y, item.w, item.h);
    } else if (item.tool === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(item.x + item.w / 2, item.y + item.h / 2, Math.abs(item.w / 2) || 1, Math.abs(item.h / 2) || 1, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.tool === 'text') {
      ctx.font = '20px Segoe UI, sans-serif';
      ctx.fillText(item.text || '', item.x, item.y);
    }
  }
}

export function bindCommonActivity(root, entry, { onSave } = {}) {
  root.querySelector('[data-link-filter]')?.addEventListener('input', (event) => {
    const query = event.target.value.trim().toLowerCase();
    root.querySelectorAll('[data-link-item]').forEach((item) => {
      item.hidden = Boolean(query) && !item.dataset.text.includes(query);
    });
  });
  root.querySelector('[data-task-filter]')?.addEventListener('change', (event) => {
    const value = event.target.value;
    root.querySelectorAll('[data-task-item]').forEach((item) => {
      item.hidden = (value === 'open' && item.dataset.done === '1')
        || (value === 'done' && item.dataset.done !== '1')
        || (value === 'overdue' && item.dataset.overdue !== '1')
        || (value === 'upcoming' && item.dataset.upcoming !== '1');
    });
  });
  root.querySelectorAll('[data-task-toggle]').forEach((input) => {
    input.addEventListener('change', async () => {
      const tasks = (entry.tasks || []).map((task, index) =>
        index === Number(input.dataset.taskToggle) ? { ...task, done: input.checked } : task,
      );
      await onSave?.({ ...entry, tasks, updatedAt: new Date().toISOString() });
    });
  });

  const canvas = root.querySelector('[data-drawing-canvas]');
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  let items = Array.isArray(entry.drawing?.items) ? [...entry.drawing.items] : [];
  let redo = [];
  let tool = 'pen';
  let color = '#1d3558';
  let draft = null;
  drawItems(ctx, items);

  const point = (event) => {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * canvas.width,
      y: ((event.clientY - bounds.top) / bounds.height) * canvas.height,
    };
  };

  const onDown = (event) => {
    const start = point(event);
    if (tool === 'text') {
      const text = window.prompt('Drawing text');
      if (text) {
        items.push({ tool: 'text', color, x: start.x, y: start.y, text });
        redo = [];
        drawItems(ctx, items);
      }
      return;
    }
    draft = tool === 'pen'
      ? { tool, color, width: 2, points: [start] }
      : ['rect', 'ellipse', 'highlight'].includes(tool)
        ? { tool, color, width: 2, x: start.x, y: start.y, w: 0, h: 0, start }
        : { tool, color, width: 2, x1: start.x, y1: start.y, x2: start.x, y2: start.y };
    canvas.setPointerCapture?.(event.pointerId);
  };
  const onMove = (event) => {
    if (!draft) return;
    const current = point(event);
    if (draft.tool === 'pen') draft.points.push(current);
    else if (['rect', 'ellipse', 'highlight'].includes(draft.tool)) {
      draft.w = current.x - draft.start.x;
      draft.h = current.y - draft.start.y;
    } else {
      draft.x2 = current.x;
      draft.y2 = current.y;
    }
    drawItems(ctx, [...items, ['rect', 'ellipse', 'highlight'].includes(draft.tool) ? { ...draft, x: Math.min(draft.start.x, draft.start.x + draft.w), y: Math.min(draft.start.y, draft.start.y + draft.h), w: Math.abs(draft.w), h: Math.abs(draft.h) } : draft]);
  };
  const onUp = () => {
    if (!draft) return;
    if (['rect', 'ellipse', 'highlight'].includes(draft.tool)) {
      draft = { tool: draft.tool, color: draft.color, width: draft.width, x: Math.min(draft.start.x, draft.start.x + draft.w), y: Math.min(draft.start.y, draft.start.y + draft.h), w: Math.abs(draft.w), h: Math.abs(draft.h) };
    }
    items.push(draft);
    redo = [];
    draft = null;
    drawItems(ctx, items);
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  root.querySelectorAll('[data-draw-tool]').forEach((button) => {
    button.addEventListener('click', () => {
      tool = button.dataset.drawTool;
    });
  });
  root.querySelector('[data-draw-color]')?.addEventListener('input', (event) => {
    color = event.target.value;
  });
  root.querySelector('[data-draw-undo]')?.addEventListener('click', () => {
    if (!items.length) return;
    redo.push(items.pop());
    drawItems(ctx, items);
  });
  root.querySelector('[data-draw-redo]')?.addEventListener('click', () => {
    if (!redo.length) return;
    items.push(redo.pop());
    drawItems(ctx, items);
  });
  root.querySelector('[data-draw-save]')?.addEventListener('click', async () => {
    await onSave?.({
      ...entry,
      drawing: { version: 1, width: canvas.width, height: canvas.height, items },
      updatedAt: new Date().toISOString(),
    });
  });
  root.querySelector('[data-draw-export]')?.addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `${entry.title || 'drawing'}.png`;
    link.click();
  });

  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
  };
}

export function commonImportRow(type, row) {
  if (type === 'link') {
    return {
      links: [{
        title: row.Title || row['Link Title'] || '',
        url: row.URL || row.Url || '',
        description: row.Description || '',
        tags: String(row.Tags || '').split(',').map((tag) => tag.trim()).filter(Boolean),
      }],
      detail: row.URL || '',
    };
  }
  if (type === 'task') {
    return {
      tasks: [{
        title: row.Title || '',
        description: row.Description || '',
        startDate: row['Start Date'] || '',
        dueDate: row['Due Date'] || '',
        done: String(row.Completed || '').toLowerCase() === 'true',
      }],
      detail: row.Title || '',
    };
  }
  if (type === 'milestone') {
    return {
      timelineView: 'connected',
      milestones: [{
        title: row.Title || '',
        date: row.Date || '',
        status: row.Status || 'planned',
        description: row.Description || '',
        relatedTasks: String(row['Related Tasks'] || '').split(',').map((item) => item.trim()).filter(Boolean),
      }],
      detail: row.Title || '',
    };
  }
  if (type === 'timetable') {
    return {
      slots: [{
        day: String(row.Day || 'mon').slice(0, 3).toLowerCase(),
        start: row.Start || '09:00',
        end: row.End || '10:00',
        activity: row.Activity || row.Title || '',
      }],
      detail: row.Activity || '',
    };
  }
  if (type === 'drawing') {
    return { description: row.Description || '', drawing: { version: 1, width: 960, height: 540, items: [] }, detail: 'Drawing' };
  }
  return null;
}
