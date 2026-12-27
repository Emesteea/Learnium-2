// General stays first in discipline lists. Every other discipline, including a
// newly registered module, follows in alphabetical order by display name.
export function orderDisciplines(disciplines) {
  const general = disciplines.filter((discipline) => discipline.id === 'general-learning');
  const rest = disciplines
    .filter((discipline) => discipline.id !== 'general-learning')
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return [...general, ...rest];
}
