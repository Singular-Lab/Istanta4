import type { Regia } from '../../../../lib/sitoWeb/regia/tipi';
import type { GraficaConosciuta } from '../../../../lib/sitoWeb/veste/tipi';

/**
 * Le testate disegnate dei capitoli: sul sito si vedono solo con un testo confermato. Lo scrive chi da' il nome
 * al capitolo nella regia, e si conferma solo pubblicando: una testata e' di tutta la GDO, e confermarla da una
 * bozza cambierebbe le altre promozioni online.
 */

/** L'id di un capitolo con una testata e' questo prefisso e l'id della sua grafica. */
export const PREFISSO_TESTATA = 'g-';

/** Gli id delle testate dei capitoli scelti nella regia. */
export const testateScelte = ({ capitoli }: Regia): string[] =>
  Object.keys(capitoli).filter(id => id.startsWith(PREFISSO_TESTATA)).map(id => id.slice(PREFISSO_TESTATA.length));

/** Per id, il testo delle testate che non ne hanno ancora uno confermato. Un nome scritto al posto della testata non dice che cosa c'e' disegnato. */
export const testiDaConfermare = (grafiche: readonly GraficaConosciuta[], { capitoli }: Regia): Map<string, string> =>
  new Map(grafiche.filter(({ ruolo, testo, confermata }) => ruolo === 'testata' && !(confermata && testo)).flatMap(({ id }) => {
    const scelta = capitoli[`${PREFISSO_TESTATA}${id}`];
    const testo = scelta?.senzaTestata ? null : scelta?.nome?.trim();
    return testo ? [[id, testo] as const] : [];
  }));

/** Per la prova: le grafiche come saranno dopo Pubblica, cosi' la testata si vede appena se ne scrive il testo. */
export function comeDopoPubblica(grafiche: readonly GraficaConosciuta[], regia: Regia): GraficaConosciuta[] {
  const testi = testiDaConfermare(grafiche, regia);
  return grafiche.map(grafica => (testi.has(grafica.id) ? { ...grafica, testo: testi.get(grafica.id) ?? null, confermata: true } : grafica));
}
