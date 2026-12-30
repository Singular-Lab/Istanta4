import type { ApplicaRitocchi, OffertaPubblica, Ritocco, TipoRitocco } from './tipi';

/**
 * I ritocchi sulle offerte di un volantino. Ogni ritocco vale per tutte le offerte con quella chiave
 * principale. Dopo una riesportazione il prodotto può non essere più il principale del suo box: il ritocco
 * lo segue se il box è uno solo, altrimenti è orfano e lo guarda una persona.
 */
export const applicaRitocchi: ApplicaRitocchi = (offerte, chiavi, ritocchi) => {
  const chiaviDi = (offerta: OffertaPubblica): string[] => chiavi[offerta.id] ?? [];
  const conPrincipale = (chiave: string): OffertaPubblica[] => offerte.filter(offerta => chiaviDi(offerta)[0] === chiave);

  const orfani: Ritocco[] = [];
  const perOfferta = new Map<string, Partial<Record<TipoRitocco, string | null>>>();
  const segna = (destinatarie: readonly OffertaPubblica[], { tipo, valore }: Ritocco): void => {
    destinatarie.forEach(({ id }) => perOfferta.set(id, { [tipo]: valore, ...perOfferta.get(id) }));
  };

  // Prima i ritocchi sulla chiave principale: uno arrivato da un altro prodotto del box non li sostituisce
  const spostati = ritocchi.filter(ritocco => {
    const destinatarie = conPrincipale(ritocco.chiave);
    segna(destinatarie, ritocco);
    return destinatarie.length === 0;
  });
  spostati.forEach(ritocco => {
    const destinatarie = offerte.filter(offerta => chiaviDi(offerta).indexOf(ritocco.chiave) !== -1);
    if (destinatarie.length === 1) segna(destinatarie, ritocco);
    else orfani.push(ritocco);
  });

  return {
    offerte: offerte
      .filter(({ id }) => perOfferta.get(id)?.nascondi === undefined)
      .map(offerta => {
        const { nota, evidenza } = perOfferta.get(offerta.id) ?? {};
        return { ...offerta, nota: nota ?? null, evidenza: evidenza ? Number(evidenza) : null };
      }),
    orfani,
  };
};
