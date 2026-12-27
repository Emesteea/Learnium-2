let lastChessEntryId = null;

export function rememberChessEntry(id) {
  lastChessEntryId = id || null;
}

export function lastRememberedChessEntry() {
  return lastChessEntryId;
}
