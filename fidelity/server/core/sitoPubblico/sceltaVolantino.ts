import type { CandidatoVolantino, ScegliVolantino } from '../interfaces/ISitoWebService';

type Confronto = (a: CandidatoVolantino, b: CandidatoVolantino) => number;

const crescente = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const perPreferenza: Confronto = (a, b) =>
  Number(b.inEvidenza) - Number(a.inEvidenza) || b.offerte - a.offerte || crescente(b.dal, a.dal) || crescente(a.idKit, b.idKit);

/** I volantini di un indirizzo: quale si apre, quali altri si vedono e, se nessuno, quando arriva il prossimo. */
export const scegliVolantino: ScegliVolantino = (candidati, oggi) => {
  const nonFiniti = candidati.filter(({ al }) => oggi <= al);
  const inCorso = nonFiniti.filter(({ dal }) => dal <= oggi).sort(perPreferenza);
  const inAnticipo = nonFiniti
    .filter(({ dal, visibileDal }) => visibileDal <= oggi && oggi < dal)
    .sort((a, b) => crescente(a.dal, b.dal) || perPreferenza(a, b));
  const [principale, ...altri] = [...inCorso, ...inAnticipo].map(({ idKit }) => idKit);
  if (principale !== undefined) return { principale, altri, prossimoDal: null };
  return { principale: null, altri: [], prossimoDal: nonFiniti.map(({ dal }) => dal).sort()[0] ?? null };
};
