/*
 * Senza dipendenze: lo usano le query di tutte le pagine (src/query), e così non si portano dietro
 * le date della linea del tempo.
 */

/**
 * Le righe di più anni in un elenco solo: ogni voce una volta (quelle a cavallo di Capodanno arrivano
 * con entrambi gli anni), nell'ordine del confronto; a parità resta l'ordine in cui sono arrivate,
 * cioè quello del server.
 */
export function righeDiPiuAnni<T extends { id: string }>(liste: ReadonlyArray<ReadonlyArray<T>>, confronto: (a: T, b: T) => number): T[] {
  const viste = new Set<string>();
  const unite: T[] = [];
  for (const lista of liste) {
    for (const voce of lista) {
      if (viste.has(voce.id)) continue;
      viste.add(voce.id);
      unite.push(voce);
    }
  }
  return unite.sort(confronto);
}
