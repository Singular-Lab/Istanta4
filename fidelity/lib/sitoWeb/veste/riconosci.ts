import { QUOTA_RICONOSCIMENTO, SEGNI_MINIMI, TRATTI_MINIMI, type GraficaConosciuta, type Riconosci } from './tipi';

/** Davanti al segno di tutta la riga, che graficaDi mette dopo quelli delle sagome. */
export const RIGA = 'riga.';

/** I segni delle sagome, senza quello di tutta la riga. */
export const sagomeDi = (segni: readonly string[]): string[] => segni.filter(segno => !segno.startsWith(RIGA));

export const segniInComune = (a: readonly string[], b: ReadonlySet<string>): string[] => a.filter(segno => b.has(segno));

/** Abbastanza per riconoscere una grafica: una forma complessa vale quanto tante lettere; i tratti stanno davanti al punto. */
export const bastano = (sagome: readonly string[]): boolean =>
  sagome.length >= SEGNI_MINIMI || sagome.reduce((somma, segno) => somma + parseInt(segno, 10), 0) >= TRATTI_MINIMI;

/** La stessa grafica, pezzo per pezzo e nello stesso ordine: "10%" e "100%" hanno le stesse sagome, ma un'altra riga. */
export const stessiSegni = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((segno, i) => segno === b[i]);

/**
 * Di una grafica che contiene un numero, o di cui nessuno ha scritto che cosa dice, conta ogni sagoma: "Sconti
 * fino al 40%" e "Sconti fino al 50%" ne hanno una diversa su dieci.
 */
const isDaRitrovareUguale = ({ testo }: GraficaConosciuta): boolean => testo === null || /\d/.test(testo);

export const riconosci: Riconosci = (segni, grafiche, ruolo) => {
  const lette = new Set(sagomeDi(segni));
  let trovata: GraficaConosciuta | null = null;
  let quante = 0;
  for (const grafica of grafiche) {
    if (grafica.ruolo !== ruolo || grafica.segni.length === 0) continue;
    if (stessiSegni(grafica.segni, segni)) return grafica;
    if (isDaRitrovareUguale(grafica)) continue;
    // Nei due sensi: le lettere sciolte di "la Dispensa" stanno quasi tutte in una frase lunga dello stesso carattere
    const sagome = sagomeDi(grafica.segni);
    const comuni = segniInComune(sagome, lette);
    if (comuni.length <= quante || comuni.length < Math.max(sagome.length, lette.size) * QUOTA_RICONOSCIMENTO || !bastano(comuni)) continue;
    trovata = grafica;
    quante = comuni.length;
  }
  return trovata;
};
