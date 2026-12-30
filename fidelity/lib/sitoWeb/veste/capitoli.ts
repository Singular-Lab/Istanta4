import { altezza, graficaDi, inPunti, isDisegno, larghezza, pezziDi, raggruppa, segniDi, sovrapposizione, superficie, type Gruppo, type Pezzo } from './area';
import { coloreDellaPagina, coloreDi, colorePrevalente, isQuasiBianco, isTonoSuTono, stratoDietro } from './colori';
import { insegneInCopertina, isRiconoscibile, PEZZI_DI_UNA_SCRITTA, senzaInsegna } from './insegna';
import { bastano, sagomeDi, segniInComune, stessiSegni } from './riconosci';
import { QUOTA_RICONOSCIMENTO, type CapitoloLetto, type ElementiPagina, type LeggiCapitoli, type PaginaDaLeggere } from './tipi';

type Testata = NonNullable<CapitoloLetto['testata']>;

/** Una testata con i segni delle sue sole forme: di queste non si sa se sono cifre. */
interface TestataLetta {
  testata: Testata;
  forme: string[];
}

/** La testata comincia in cima, sopra le offerte, e può finire un po' più in basso. */
const FASCIA = 0.16;
const FONDO_TESTATA = 0.24;

/** Una testata non è un testo: qui contano le righe, che possono essere disegnate in un pezzo solo, in altezze di lettera. */
const LUNGHEZZA_DI_UNA_SCRITTA = 100;

const isUnaScritta = (pezzi: readonly Pezzo[]): boolean => pezzi.length <= PEZZI_DI_UNA_SCRITTA
  && pezzi.reduce((somma, { area }) => somma + Math.max(1, larghezza(area) / altezza(area)), 0) <= LUNGHEZZA_DI_UNA_SCRITTA
  // Una riga con una data o un prezzo non è un nome: tolte le sole cifre, resterebbe una scritta con i buchi
  && !pezzi.some(({ elemento }) => elemento.cifre);

/** I disegni e le scritte fuori dai box: quelli in cima, dove si cerca la testata, e quelli sotto, che possono finirla. */
const pezziInCima = ({ elementi: pagina, box }: PaginaDaLeggere): { fascia: Pezzo[]; sotto: Pezzo[] } => {
  const offerte = box.map(riquadro => inPunti(riquadro, pagina));
  const pezzi = pezziDi(pagina).filter(pezzo => isDisegno(pezzo, pagina)
    && pezzo.area.y1 < pagina.altezza * FONDO_TESTATA && !offerte.some(offerta => sovrapposizione(pezzo.area, offerta) > 2));
  const isInCima = ({ area }: Pezzo): boolean => area.y1 < pagina.altezza * FASCIA;
  return { fascia: pezzi.filter(isInCima), sotto: pezzi.filter(pezzo => !isInCima(pezzo)) };
};

const raggruppaScritte = (pezzi: readonly Pezzo[], pagina: ElementiPagina): Gruppo[] => raggruppa(pezzi, pagina.larghezza * 0.018, 4);

/**
 * La testata con le righe che la fascia ha tagliato: dello stesso colore, più in basso di dove lei comincia, attaccate a
 * lei e disegnate di seguito. Un blocco con una data o con molto testo non è suo.
 */
const conLeRigheSotto = (testata: Gruppo, colore: string | null, sotto: readonly Pezzo[], pagina: ElementiPagina): Pezzo[] => {
  const righe = raggruppaScritte(sotto.filter(({ elemento, area }) => coloreDi(elemento) === colore && area.y0 > testata.area.y0), pagina)
    .filter(({ pezzi }) => isUnaScritta(pezzi))
    .reduce<Pezzo[]>((tutti, { pezzi }) => tutti.concat(pezzi), testata.pezzi)
    .sort((a, b) => a.posto - b.posto);
  const intera = raggruppaScritte(righe, pagina).find(({ pezzi }) => pezzi.indexOf(testata.pezzi[0]) !== -1);
  return intera && isUnaScritta(intera.pezzi) ? intera.pezzi : testata.pezzi;
};

/**
 * Il nome del reparto, fra le scritte grandi della fascia: è di un colore, mentre un bollino ne ha molti, e
 * sta vicino a un lato, mentre in mezzo stanno gli inviti e gli slogan. Null se non ce n'è una che si legge e che
 * si potrebbe riconoscere altrove.
 */
const testataDi = ({ pagina, elementi }: PaginaDaLeggere, fascia: readonly Pezzo[], sotto: readonly Pezzo[]): TestataLetta | null => {
  const tutti = pezziDi(elementi);
  const scritte = raggruppaScritte(fascia, elementi)
    .filter(({ pezzi }) => isUnaScritta(pezzi) && isRiconoscibile(pezzi))
    .map((gruppo) => {
      const prevalente = colorePrevalente(gruppo.pezzi);
      return {
        gruppo, peso: superficie(gruppo.area), dalLato: Math.min(gruppo.area.x0, elementi.larghezza - gruppo.area.x1),
        colore: prevalente && prevalente.quota > 0.6 ? prevalente.colore : null,
      };
    })
    .sort((a, b) => b.peso - a.peso);
  const siLegge = ({ gruppo, colore }: (typeof scritte)[number]): boolean => colore === null || !isTonoSuTono(tutti, gruppo, colore);
  const massimo = scritte.find(siLegge)?.peso ?? 0;
  const scelta = scritte.filter(({ peso }) => peso > massimo * 0.25)
    .sort((a, b) => Number(a.colore === null) - Number(b.colore === null) || a.dalLato - b.dalLato)
    .find(siLegge);
  if (!scelta) return null;
  const pezzi = conLeRigheSotto(scelta.gruppo, scelta.colore, sotto, elementi).slice().sort((a, b) => a.posto - b.posto);
  const grafica = graficaDi(pezzi, elementi);
  return grafica && { testata: { ...grafica, pagina, colore: scelta.colore }, forme: segniDi(pezzi.filter(({ elemento }) => elemento.tipo === 'forma')) };
};

/**
 * La stessa testata in due pagine: quasi tutte le sagome in comune, e le forme tutte uguali. Di un testo si sa che
 * non ha cifre; una forma può essere un numero, e il 40% di una pagina non deve finire sopra le offerte al 50%.
 */
const stessaTestata = (a: TestataLetta, b: TestataLetta): boolean => {
  const [sagome, altre] = [sagomeDi(a.testata.segni), sagomeDi(b.testata.segni)];
  const comuni = segniInComune(sagome, new Set(altre));
  return stessiSegni(a.forme, b.forme) && bastano(comuni) && comuni.length >= Math.min(sagome.length, altre.length) * QUOTA_RICONOSCIMENTO;
};

/**
 * Il colore del capitolo: quello dietro la testata o, se lì è bianco, quello delle sue pagine. Di una testata
 * di cui non si sa il colore non si può dire se si legge altrove: resta il bianco che ha dietro.
 */
const tintaDi = (testata: Testata | null, pagine: readonly PaginaDaLeggere[]): string | null => {
  const sua = testata && pagine.find(({ pagina }) => pagina === testata.pagina);
  if (testata && sua) {
    const strato = stratoDietro(pezziDi(sua.elementi), { area: inPunti(testata.riquadro, sua.elementi), elementi: testata.elementi, colore: testata.colore ?? null });
    const dietro = strato && coloreDi(strato.elemento);
    if (dietro && !isQuasiBianco(dietro)) return dietro;
    if (!testata.colore) return null;
  }
  return pagine
    .map(({ elementi }) => coloreDellaPagina(pezziDi(elementi), elementi.larghezza * elementi.altezza))
    .find(colore => colore !== null) ?? null;
};

export const leggiCapitoli: LeggiCapitoli = (pagine, copertina) => {
  const conOfferte = pagine.filter(({ box }) => box.length > 0).sort((a, b) => a.pagina - b.pagina);
  const inCima = conOfferte.map(pezziInCima);
  const fasce = senzaInsegna(inCima.map(({ fascia }) => fascia), copertina ? insegneInCopertina(copertina) : [], conOfferte[0]?.elementi.larghezza ?? 0);
  const capitoli: Array<{ letta: TestataLetta | null; pagine: PaginaDaLeggere[] }> = [];
  let corrente: (typeof capitoli)[number] | undefined;
  conOfferte.forEach((pagina, i) => {
    const letta = testataDi(pagina, fasce[i], inCima[i].sotto);
    // Una pagina senza testata continua il capitolo di prima
    if (letta) corrente = capitoli.find(capitolo => capitolo.letta && stessaTestata(capitolo.letta, letta));
    if (!corrente) {
      corrente = { letta, pagine: [] };
      capitoli.push(corrente);
    }
    corrente.pagine.push(pagina);
  });
  return capitoli.map(({ letta, pagine: sue }) => {
    const testata = letta && letta.testata;
    return { pagine: sue.map(({ pagina }) => pagina), testata, tinta: tintaDi(testata, sue) };
  });
};
