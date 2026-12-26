import { puzzleId } from "../puzzles/index.js";

export function effectiveTime(session) {
  if (session.penalty === "DNF") return Infinity;
  return session.durationMs + (session.penalty === "+2" ? 2000 : 0);
}

export function formatTime(ms) {
  if (ms == null) return "—";
  if (ms === Infinity) return "DNF";
  const total = Math.max(0, Math.floor(ms / 10));
  const minutes = Math.floor(total / 6000);
  const seconds = Math.floor((total % 6000) / 100);
  const hundredths = String(total % 100).padStart(2, "0");
  return minutes
    ? `${minutes}:${String(seconds).padStart(2, "0")}.${hundredths}`
    : `${seconds}.${hundredths}`;
}

export function parseTime(value) {
  const text = String(value || "").trim();
  let seconds;
  if (/^\d+(?:\.\d{1,3})?$/.test(text)) seconds = Number(text);
  else {
    const match = /^(\d+):([0-5]?\d(?:\.\d{1,3})?)$/.exec(text);
    if (!match)
      throw new Error(
        "Enter a time in seconds, such as 24.53, or as minutes and seconds, such as 1:24.53.",
      );
    seconds = Number(match[1]) * 60 + Number(match[2]);
  }
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 86400)
    throw new Error(
      "Enter a time greater than zero and no longer than 24 hours.",
    );
  return Math.round(seconds * 1000);
}

export function average(sessions, count) {
  if (sessions.length < count) return null;
  const values = sessions
    .slice(-count)
    .map(effectiveTime)
    .sort((a, b) => a - b);
  const trim = count <= 3 ? 0 : Math.ceil(count * 0.05);
  const kept = values.slice(trim, values.length - trim);
  if (kept.some((v) => v === Infinity)) return Infinity;
  return kept.reduce((sum, v) => sum + v, 0) / kept.length;
}

export function mean(sessions) {
  if (!sessions.length) return null;
  const values = sessions.map(effectiveTime);
  if (values.some((v) => v === Infinity)) return Infinity;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export function best(sessions) {
  if (!sessions.length) return null;
  return sessions.reduce(
    (result, s) => Math.min(result, effectiveTime(s)),
    Infinity,
  );
}

export function solvesFor(entries, sessions, puzzle = null) {
  const ids = new Set(entries.filter((e) => !e.deletedAt).map((e) => e.id));
  return sessions
    .filter(
      (s) =>
        s.kind === "cube-solve" &&
        ids.has(s.entryId) &&
        (!puzzle || puzzleId(s.puzzle) === puzzle),
    )
    .sort((a, b) =>
      String(a.completedAt || "").localeCompare(String(b.completedAt || "")),
    );
}
