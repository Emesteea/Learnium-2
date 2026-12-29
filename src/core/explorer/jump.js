// Ctrl+Left / Right move between neighbours. Ctrl+Shift+Left / Right move up or down a level.
// Challenges are the top level, so the same keys work from the homepage to the deepest entry.

export function jumpDirection(event, mac = false) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return null;
  // macOS uses Ctrl+Left / Right to switch desktops, so Option works there too.
  const control = event.ctrlKey && !event.altKey;
  const option = mac && event.altKey && !event.ctrlKey;
  if (event.metaKey || (!control && !option)) return null;
  const forward = event.key === 'ArrowRight';
  if (event.shiftKey) return forward ? 'down' : 'up';
  return forward ? 'next' : 'previous';
}

function neighbour(rows, id, direction) {
  if (rows.length < 2) return undefined;
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return direction === 'next' ? rows[0] : rows[rows.length - 1];
  // The last entry continues at the first, and the first continues at the last.
  return rows[(index + (direction === 'next' ? 1 : -1) + rows.length) % rows.length];
}

// `location` is the open page, or null outside a challenge. `highlighted` is the marked challenge there.
export function jumpTarget({ direction, location, highlighted, challenges, childrenOf, lastVisited }) {
  if (!location) {
    if (direction === 'up') return null;
    const marked = challenges.find((row) => row.id === highlighted);
    if (direction === 'down' && marked) return { open: marked.id, entryId: null };
    const row = direction === 'down' ? challenges[0] : neighbour(challenges, marked?.id, direction);
    return row ? { highlight: row.id } : null;
  }

  const { challengeId, entry } = location;
  if (direction === 'down') {
    if (entry && entry.type !== 'item') return null;
    const rows = childrenOf(challengeId, entry?.id || null);
    const row = rows.find((item) => item.id === lastVisited.get(entry?.id || challengeId)) || rows[0];
    return row ? { open: challengeId, entryId: row.id } : null;
  }
  if (direction === 'up') {
    if (entry) return { open: challengeId, entryId: entry.parentId || null };
    const row = challenges.find((item) => item.id === challengeId) || challenges[0];
    return { home: true, highlight: row?.id || null };
  }
  const row = entry
    ? neighbour(childrenOf(challengeId, entry.parentId || null), entry.id, direction)
    : neighbour(challenges, challengeId, direction);
  if (!row) return null;
  return entry ? { open: challengeId, entryId: row.id } : { open: row.id, entryId: null };
}
