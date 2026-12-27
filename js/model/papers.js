/* Chooses the papers for the timeline: the earliest match and the five most cited. */
export function paperEvents({ earliest, cited }) {
  const chosen = new Map();
  [earliest, ...(cited || []).slice(0, 5)].forEach((p) => {
    if (!p?.title) return;
    const key = p.pmid || p.id || p.title;
    if (!chosen.has(key)) chosen.set(key, p);
  });
  return [...chosen.values()]
    .sort((a, b) => String(a.pubYear).localeCompare(String(b.pubYear)))
    .map((p) => ({
      year: String(p.pubYear || ''),
      title: p.title.replace(/\.\s*$/, ''),
      url: p.pmid ? `https://europepmc.org/article/MED/${encodeURIComponent(p.pmid)}` : null,
      journal: p.journalTitle || '',
      authors: p.authorString || '',
      pmid: p.pmid || null,
      citations: p.citedByCount || 0,
      earliest: p === earliest
    }));
}
