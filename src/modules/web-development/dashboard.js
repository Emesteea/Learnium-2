import { topicIds } from './data/storage.js';

export const COMPETENCIES = [
  ['not-started', 'Not started'],
  ['learning', 'Learning'],
  ['practised', 'Practised'],
  ['demonstrated', 'Demonstrated'],
];

function count(items = []) {
  return { completed: items.filter((item) => item.completed).length, total: items.length };
}

export function getLearningProgress(data = {}) {
  return count([...(data?.lessons || []), ...(data?.exercises || []), ...(data?.projects || [])]);
}

export function getCompetency(data, topic) {
  const ids = topicIds(data, topic.id);
  const lessons = (data.lessons || []).filter((item) => ids.has(item.topicId));
  const exercises = (data.exercises || []).filter((item) => ids.has(item.topicId));
  const projects = (data.projects || []).filter((item) => ids.has(item.topicId));
  const all = [...lessons, ...exercises, ...projects];
  const completed = all.filter((item) => item.completed).length;
  const independent = exercises.filter((exercise) => exercise.completed && (data.attempts || []).some(
    (attempt) => attempt.exerciseId === exercise.id && attempt.passed && !attempt.manual && !attempt.usedSolution,
  ));
  let suggested = 'not-started';
  if (completed) suggested = 'learning';
  if (exercises.some((item) => item.completed) || projects.some((item) => item.completed)) suggested = 'practised';
  if (all.length && completed === all.length && (independent.length || projects.some((item) => item.completed))) suggested = 'demonstrated';
  const override = topic.competency?.status;
  const status = COMPETENCIES.some(([key]) => key === override) ? override : suggested;
  return {
    status,
    suggested,
    overridden: Boolean(override && override !== 'auto'),
    label: COMPETENCIES.find(([key]) => key === status)[1],
    evidence: `${count(lessons).completed}/${lessons.length} lessons · ${count(exercises).completed}/${exercises.length} exercises · ${count(projects).completed}/${projects.length} projects`,
    independent: independent.length,
  };
}

export function getDashboardData(data) {
  const topics = data.topics || [];
  const completedTopics = topics.filter((topic) => {
    const ids = topicIds(data, topic.id);
    const items = [...data.lessons, ...data.exercises, ...data.projects].filter((item) => ids.has(item.topicId));
    return items.length > 0 && items.every((item) => item.completed);
  });
  const topicsWithContent = topics.filter((topic) => {
    const ids = topicIds(data, topic.id);
    return [...data.lessons, ...data.exercises, ...data.projects].some((item) => ids.has(item.topicId));
  }).length;
  const technologies = new Set();
  for (const item of [...data.lessons, ...data.exercises, ...data.projects]) {
    if (!item.completed) continue;
    const topic = topics.find((row) => row.id === item.topicId);
    if (topic?.technology) {
      topic.technology.split(',').map((value) => value.trim()).filter(Boolean).forEach((value) => technologies.add(value));
    }
  }
  const competencies = topics.map((topic) => ({ topic, ...getCompetency(data, topic) }));
  const demonstrated = competencies.filter((item) => item.status === 'demonstrated').length;
  const attempts = data.attempts || [];
  return {
    title: 'Your web development progress',
    progress: { ...getLearningProgress(data), unit: 'lessons, exercises, and projects' },
    activity: [
      { value: attempts.length, label: attempts.length === 1 ? 'saved practice attempt' : 'saved practice attempts' },
    ],
    metrics: [
      { id: 'lessons', label: 'Lessons completed', ...count(data.lessons) },
      { id: 'exercises', label: 'Exercises completed', ...count(data.exercises) },
      { id: 'projects', label: 'Projects completed', ...count(data.projects) },
      { id: 'topics', label: 'Topics completed', completed: completedTopics.length, total: topicsWithContent },
      { id: 'competency', label: 'Demonstrated competencies', value: demonstrated },
    ],
    insights: [
      {
        title: 'Recent learning activity',
        items: (data.activity || []).slice(0, 5).map((item) => ({
          label: item.label,
          value: item.title,
          description: item.createdAt ? new Date(item.createdAt).toLocaleString() : '',
        })),
        emptyMessage: 'Complete a lesson, exercise, or project to record your progress.',
      },
    ],
    details: [
      { id: 'technologies', label: 'Technologies studied', value: technologies.size, description: [...technologies].join(', ') },
      ...competencies.filter((item) => item.status !== 'not-started').map((item) => ({
        id: `competency-${item.topic.id}`,
        label: item.topic.title,
        value: item.label,
        description: item.evidence,
      })),
    ],
  };
}
