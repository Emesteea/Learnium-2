export function treeEntries(entries, challengeId, parentId = null) {
  return entries.filter((entry) => entry.challengeId === challengeId && (entry.parentId || null) === (parentId || null) && !entry.deletedAt);
}

export function treePathIds(entries, id) {
  const ids = [];
  let current = entries.find((entry) => entry.id === id && !entry.deletedAt);
  while (current) {
    ids.unshift(current.id);
    current = current.parentId ? entries.find((entry) => entry.id === current.parentId && !entry.deletedAt) : null;
  }
  return ids;
}

export function syllabusTreeMarkup({
  challenge, entries, currentId, expanded, sortRows, sortMode, esc, meta,
}) {
  const renderLevel = (parentId, depth) => {
    const mode = typeof sortMode === 'function' ? sortMode(parentId) : sortMode;
    const rows = sortRows(treeEntries(entries, challenge.id, parentId), mode);
    if (!rows.length) return '';
    return `<ul class="syllabus-tree-list" role="group">${rows.map((entry) => {
      const item = entry.type === 'item';
      const open = item && expanded.has(entry.id);
      const current = entry.id === currentId;
      const children = item && open ? renderLevel(entry.id, depth + 1) : '';
      return `<li class="syllabus-tree-node" role="none">
        <div class="syllabus-tree-row ${current ? 'is-current' : ''}" style="--tree-depth:${depth}">
          ${item ? `<button type="button" class="syllabus-tree-expand ${open ? 'is-expanded' : ''}" data-tree-expand="${esc(entry.id)}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(entry.title)}" aria-expanded="${open}">›</button>` : '<span class="syllabus-tree-spacer"></span>'}
          <button type="button" class="syllabus-tree-item" data-tree-open="${esc(entry.id)}" ${current ? 'aria-current="page"' : ''}>
            <span class="syllabus-tree-icon" aria-hidden="true">${esc(meta(entry.type).icon)}</span>
            <span>${esc(entry.title)}</span>
          </button>
        </div>
        ${children}
      </li>`;
    }).join('')}</ul>`;
  };

  const rootCurrent = currentId === 'root';
  return `<aside class="syllabus-tree" aria-label="Challenge contents">
    <div class="syllabus-tree-heading">
      <strong>Contents</strong>
      <button type="button" class="button button-quiet button-small" data-tree-toggle aria-expanded="true">Hide</button>
    </div>
    <button type="button" class="syllabus-tree-root ${rootCurrent ? 'is-current' : ''}" data-tree-open="root" ${rootCurrent ? 'aria-current="page"' : ''}>${esc(challenge.title)}</button>
    ${renderLevel(null, 0) || '<p class="syllabus-tree-empty">No entries yet.</p>'}
    <p class="syllabus-tree-hint">Ctrl + Left/Right: neighbouring entries. Ctrl + Shift + Left/Right: up or down a level.</p>
  </aside>`;
}
