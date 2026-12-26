/* Turns a disease model into English text for each student reading level. */
import { cap, joinList, lc, plural, sentences, truncate } from '../lib/text.js';

const INHERITANCE_GLOSS = [
  [/autosomal dominant/i, 'In this pattern, one changed copy of the gene is enough to cause the condition.'],
  [/autosomal recessive/i, 'In this pattern, a person usually needs a changed copy of the gene from each parent.'],
  [/x-linked recessive/i, 'The gene is on the X chromosome, and the condition is seen more often in males.'],
  [/x-linked/i, 'The gene is on the X chromosome.'],
  [/mitochondrial/i, 'The gene is in the mitochondria, which are passed down from mothers.']
];
function inheritanceGloss(inh) {
  if (!inh) return '';
  for (let i = 0; i < INHERITANCE_GLOSS.length; i++) if (INHERITANCE_GLOSS[i][0].test(inh)) return INHERITANCE_GLOSS[i][1];
  return '';
}
const TYPE_PLAIN = {
  'small molecule': 'small-molecule drugs, which are chemical compounds',
  'protein': 'protein drugs',
  'antibody': 'antibodies made as medicines',
  'enzyme': 'enzyme drugs',
  'oligonucleotide': 'oligonucleotide drugs, which are short pieces of genetic material',
  'gene': 'gene therapies, which deliver genetic instructions',
  'cell': 'cell therapies, which use living cells',
  'oligosaccharide': 'sugar-based drugs'
};
export function genOverview(d) {
  const name = d.name;
  const alias = d.aliases.length ? `, also called ${  joinList(d.aliases.slice(0, 2))}` : '';
  const gloss = inheritanceGloss(d.inheritance);
  const syms = d.genes.map((g) => { return g.symbol; });
  const defs = sentences(d.definition);
  const areas = d.areas;

  const ms = [`${cap(name)  } is a health condition${  alias  }.`];
  if (areas.length) ms.push(`Medical databases file it under: ${  areas.slice(0, 2).join('; ')  }.`);
  if (d.inheritance) ms.push(`It is passed down in families in a pattern called ${  lc(d.inheritance)  }.${  gloss ? ` ${  gloss}` : ''}`);
  if (syms.length) ms.push(`Scientists have linked it to ${  syms.length === 1 ? `the ${  syms[0]  } gene` : `genes such as ${  joinList(syms.slice(0, 3))}`  }. A gene is a set of instructions in your cells.`);

  const hs = [`${cap(name)  } is a medical condition${  alias  }.`];
  if (defs[0]) hs.push(defs[0]);
  if (areas.length) hs.push(`It is classed as ${  joinList(areas.slice(0, 2))  }.`);
  if (d.inheritance) hs.push(`Its inheritance pattern is listed as ${  lc(d.inheritance)  }.${  gloss ? ` ${  gloss}` : ''}`);
  if (syms.length) hs.push(`Genes with the strongest evidence in Open Targets include ${  joinList(syms.slice(0, 3))  }.`);

  const ug = [`${cap(name) + alias  }.`];
  if (defs.length) ug.push(defs.slice(0, 2).join(' '));
  if (areas.length) ug.push(`Therapeutic areas: ${  areas.join('; ')  }.`);
  if (d.inheritance) ug.push(`Mode of inheritance: ${  lc(d.inheritance)  }.`);
  if (syms.length) ug.push(`Top associated genes in Open Targets: ${  joinList(syms.slice(0, 5))  }.`);

  const gm = [`${cap(name)  } (${  d.id  })${  alias  }.`];
  if (d.definition) gm.push(String(d.definition).replace(/\s+/g, ' ').trim());
  if (areas.length) gm.push(`Open Targets therapeutic areas: ${  areas.join('; ')  }.`);
  if (d.inheritance) gm.push(`Mode of inheritance annotated in HPO: ${  lc(d.inheritance)  }.`);
  if (d.genes.length) gm.push(`Top associated targets by Open Targets score (0 to 1): ${  d.genes.slice(0, 5).map((g) => { return `${g.symbol  } ${  g.score.toFixed(2)}`; }).join(', ')  }.`);

  return { middle_school: ms.join(' '), high_school: hs.join(' '), undergraduate: ug.join(' '), grad_med: gm.join(' ') };
}

export function genSymptoms(d) {
  if (d.errors.symptoms) return allTiers('Symptom data could not be loaded from the Human Phenotype Ontology right now.');
  if (!d.symptoms.length) return allTiers(`No symptom annotations are listed for ${  d.name  } in the Human Phenotype Ontology.`);
  const names = d.symptoms.map((s) => { return lc(s.text); });
  const total = d.symptomTotal;
  return {
    middle_school: `People with ${  d.name  } may have: ${  joinList(names.slice(0, 4))  }. Not everyone has every symptom. Doctors use medical words for these signs.`,
    high_school: `Symptoms listed for ${  d.name  } include ${  joinList(names.slice(0, 6))  }. Where the database says how often a symptom occurs, that is shown next to it.`,
    undergraduate: `The Human Phenotype Ontology (HPO) annotates ${  d.name  } with features such as ${  joinList(names.slice(0, 8))  }. Frequency terms appear where curators recorded them.`,
    grad_med: `HPO annotates ${  plural(total, 'phenotypic feature')  } for ${  d.name  } (${  d.id  })${  d.symptomsMore ? `, and the ${  d.symptoms.length  } with the highest annotated frequency are listed below` : ''  }. Frequency qualifiers are HPO terms.`
  };
}

export function genTherapy(d) {
  const items = [];
  const st = d.drugStats;
  if (d.errors.drugs) {
    items.push({ domain: 'Therapeutic design', title: 'Types of treatment in the database', label: 'Open Targets', body: allTiers('Treatment data could not be loaded from Open Targets right now.') });
    return items;
  }
  if (!st || st.total === 0) {
    items.push({ domain: 'Therapeutic design', title: 'Types of treatment in the database', label: 'Open Targets', body: allTiers(`No medicines or drug candidates are listed for ${  d.name  } in Open Targets.`) });
    return items;
  }
  const typeKeys = Object.keys(st.byType).sort((a, b) => { return st.byType[b] - st.byType[a]; });
  const plainTypes = typeKeys.map((k) => { return TYPE_PLAIN[k] || `${k  } drugs`; });
  const countedTypes = typeKeys.map((k) => { return `${st.byType[k]  } ${  k}`; });
  const stageKeys = Object.keys(st.byStage).sort((a, b) => { return st.byStage[b].rank - st.byStage[a].rank; });
  const stageText = stageKeys.map((k) => { return `${st.byStage[k].n  } ${  k.toLowerCase()}`; });
  items.push({
    domain: 'Therapeutic design', title: 'Types of treatment in the database', label: 'Open Targets',
    body: {
      middle_school: `The database lists ${  plural(st.total, 'medicine')  } or drug ${  st.total === 1 ? 'candidate' : 'candidates'  } for ${  d.name  }, and ${  st.approvedN  }${st.approvedN === 1 ? ' is' : ' are'  } approved. They come in these forms: ${  joinList(plainTypes.slice(0, 4))  }.`,
      high_school: `Open Targets lists ${  st.total  } medicines or drug candidates for ${  d.name  }, and ${  st.approvedN  } of them ${  st.approvedN === 1 ? 'is' : 'are'  } approved. By type: ${  joinList(countedTypes.slice(0, 5))  }.`,
      undergraduate: `Of ${  st.total  } listed drugs and clinical candidates, ${  st.approvedN  } ${  st.approvedN === 1 ? 'is' : 'are'  } approved and ${  st.trialN  } ${  st.trialN === 1 ? 'is' : 'are'  } in clinical development. By modality: ${  joinList(countedTypes.slice(0, 6))  }.`,
      grad_med: `Clinical stage counts for ${  d.name  }: ${  joinList(stageText.slice(0, 8))  }. By modality: ${  joinList(countedTypes.slice(0, 8))  }.`
    }
  });
  const targets = {}, mechs = {}, actions = {};
  (d.mechRows || []).forEach((m) => {
    if (m.targetName) targets[m.targetName] = (targets[m.targetName] || 0) + 1;
    if (m.mechanismOfAction) mechs[m.mechanismOfAction] = (mechs[m.mechanismOfAction] || 0) + 1;
    if (m.actionType) actions[String(m.actionType).toLowerCase()] = 1;
  });
  const tNames = Object.keys(targets).sort((a, b) => { return targets[b] - targets[a]; });
  const mNames = Object.keys(mechs).sort((a, b) => { return mechs[b] - mechs[a]; });
  const aNames = Object.keys(actions);
  if (tNames.length || mNames.length) {
    items.push({
      domain: 'Therapeutic design', title: 'What the treatments act on', label: 'Open Targets',
      body: {
        middle_school: `The medicines shown below act on: ${  joinList((tNames.length ? tNames : mNames).slice(0, 4))  }.`,
        high_school: `The medicines shown below act on: ${  joinList((tNames.length ? tNames : mNames).slice(0, 4))  }${aNames.length ? `. Types of action listed include ${  joinList(aNames.slice(0, 4))}` : ''  }.`,
        undergraduate: `Mechanisms listed for the medicines shown below include: ${  joinList(mNames.slice(0, 4))  }.`,
        grad_med: `Mechanisms of action listed for the medicines shown below: ${  joinList(mNames.slice(0, 6))  }.`
      }
    });
  }
  return items;
}

export function genTimelineEvents(d, papers) {
  const seen = {}, list = [];
  function add(p, earliest) {
    if (!p || !p.title) return;
    const key = p.pmid || p.id || p.title;
    if (seen[key]) { if (earliest) seen[key].earliest = true; return; }
    const ev = { p, earliest: !!earliest };
    seen[key] = ev; list.push(ev);
  }
  add(papers.earliest, true);
  (papers.cited || []).slice(0, 5).forEach((p) => { add(p, false); });
  list.sort((a, b) => { return String(a.p.pubYear).localeCompare(String(b.p.pubYear)); });
  return list.map((ev) => {
    const p = ev.p, n = p.citedByCount || 0, j = p.journalTitle || 'a journal', y = p.pubYear || 'year not listed';
    const tail = ev.earliest ? ' This is the earliest match found in this search.' : '';
    return {
      year: String(y),
      title: String(p.title).replace(/\.\s*$/, ''),
      sig: 'incremental',
      url: p.pmid ? `https://europepmc.org/article/MED/${  encodeURIComponent(p.pmid)}` : null,
      summary: {
        middle_school: `A scientific paper about ${  d.name  } was published in ${  y  }.${  tail}`,
        high_school: `Published in ${  j  } in ${  y  }.${  n ? ` Later papers cited it ${  n  } times.` : ''  }${tail}`,
        undergraduate: `${p.authorString ? `${truncate(p.authorString, 70)  } ` : ''  }(${  y  }), ${  j  }. Cited by ${  n  } papers in Europe PMC.${  tail}`,
        grad_med: `${(p.authorString ? `${truncate(p.authorString, 90)  } ` : '') + j  } ${  y  }${p.pmid ? `; PMID ${  p.pmid}` : ''  }. Cited by ${  n  }.${  tail}`
      }
    };
  });
}

export function allTiers(text) { return { middle_school: text, high_school: text, undergraduate: text, grad_med: text }; }
