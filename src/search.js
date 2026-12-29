function normalize(text) {
  return text.toLowerCase().replaceAll('ß', 'ss').normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, '');
}

export function matchesSearch(text, query) {
  const haystack = normalize(text);
  return query.trim().split(/\s+/).every((word) => haystack.includes(normalize(word)));
}

export function matchesDiscipline({ id, name }, query) {
  const alias = id.startsWith('gk-') || id === 'uhr' ? ' Ordonnanz' : '';
  return matchesSearch(`${name} ${id}${alias}`, query);
}
