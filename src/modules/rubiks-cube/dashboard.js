import { renderModuleDashboard } from "../../core/module-dashboard.js";
import {
  getDashboardData as sharedDashboard,
  getLearningProgress,
} from "../../core/syllabus/dashboard.js";
import { DEFAULT_PUZZLE, getPuzzle, puzzleId } from "./puzzles/index.js";
import { average, best, formatTime, solvesFor } from "./data/stats.js";

export { getLearningProgress };

export function dashboardPanel(entries, title, sessions = []) {
  const rows = entries.filter((entry) => !entry.deletedAt);
  const ids = new Set(rows.map((entry) => entry.id));
  const own = sessions.filter((session) => ids.has(session.entryId));
  const data = sharedDashboard(rows, own, title);
  const metric = (id, label, icon) => ({
    id,
    label,
    icon,
    ...getLearningProgress(rows.filter((entry) => entry.type === id)),
  });
  const algorithms = rows.filter((entry) => entry.type === "cube-algorithm");
  const allSolves = solvesFor(rows, own);
  const fullSolves = allSolves.filter((s) => s.scrambleMode !== "fixed");
  const puzzles = [
    ...new Set([DEFAULT_PUZZLE, ...allSolves.map((s) => puzzleId(s.puzzle))]),
  ];

  data.metrics = [
    metric("lesson", "Lessons", "▤"),
    {
      id: "algorithms",
      label: "Algorithms learned",
      icon: "↻",
      completed: algorithms.filter((e) => e.cube?.familiarity === "learned")
        .length,
      total: algorithms.length,
    },
    metric("cube-exercise", "Cube Exercises", "▶"),
  ];

  for (const id of puzzles) {
    const solves = fullSolves.filter((s) => puzzleId(s.puzzle) === id);
    if (!solves.length) continue;
    let name = id;
    try {
      name = getPuzzle(id).name;
    } catch {
      // Keep the stored identifier for an unavailable puzzle.
    }
    data.metrics.push(
      {
        id: `best-${id}`,
        label: `Best ${name} solve`,
        value: formatTime(best(solves)),
      },
      {
        id: `average-${id}`,
        label: `${name} average of 12`,
        value: solves.length >= 12 ? formatTime(average(solves, 12)) : "—",
        description:
          solves.length < 12 ? "Record 12 solves to see this average" : "",
      },
    );
  }

  const exercises = own.filter((s) => s.kind === "cube-exercise");
  data.insights[0] = {
    title: "Practice results",
    items: [
      { label: "Recorded solves", value: allSolves.length },
      {
        label: "Cube exercise accuracy",
        value: exercises.length
          ? `${Math.round((exercises.filter((s) => s.correct).length / exercises.length) * 100)}%`
          : "—",
      },
      ...data.insights[0].items.filter(
        (item) => item.label !== "Exercise sessions",
      ),
    ],
  };
  const review = algorithms.filter((e) => e.cube?.familiarity === "review");
  if (review.length) {
    data.insights.push({
      title: "Algorithms to review",
      items: review
        .slice(0, 5)
        .map((e) => ({ label: e.title, value: e.cube.moves })),
    });
  }
  const recent = data.insights.find(
    (section) => section.title === "Recent activity",
  );
  if (recent) {
    const sorted = [...own]
      .sort((a, b) =>
        String(b.completedAt || "").localeCompare(String(a.completedAt || "")),
      )
      .slice(0, 3);
    recent.items.forEach((item, i) => {
      if (sorted[i]?.kind === "cube-solve") item.label = "Timed solve";
      if (sorted[i]?.kind === "cube-exercise") item.label = "Cube exercise";
    });
  }
  data.details.push(
    metric("interactive-cube", "Interactive Cubes", "◈"),
    metric("cube-timer", "Solve Timers", "◷"),
    metric("note", "Notes", "✎"),
  );
  return renderModuleDashboard(data);
}
