import { isGiornoIso } from '../../consultazione/calendarioPromo';
import { isIdOfferta, isUuid } from '../percorsi';
import { assente, type Campi, campi, ELEMENTI_MASSIMI, interoFra, isColore, isImmagine, primoProblema, problemaTesto, uno, vuoto } from '../validatori';
import { FORME_PAGINA } from '../veste/tipi';
import { FORME_CAPITOLO, MECCANICHE_REGOLA, ORDINI_OFFERTE, POSIZIONI_BLOCCO, type TipoBlocco } from './tipi';

/**
 * Validatori dei corpi di apiRegia: dicono perché il corpo non va bene, o null. Un corpo accettato ha la
 * forma del suo tipo; i campi in più non si salvano (`soloRegia` e `soloFissi` in regia.ts).
 */

export const LUNGHEZZE_REGIA = {
  titolo: 80,
  testo: 2000,
  testoCapitolo: 400,
  descrizione: 200,
  reparto: 200,
  valore: 12,
  condizione: 160,
  collegamento: 500,
  id: 80,
} as const;

export const QUANTITA_MASSIMA_OFFERTE = 60;
export const BLOCCHI_MASSIMI = 30;
export const CAPITOLI_MASSIMI = 120;
/** Quante offerte ricorda un capitolo nascosto o limitato, fra tutte le aree, e quante se ne possono rimettere. */
export const OFFERTE_RICORDATE_MASSIME = 2000;

// ─── Regola e visibilità ────────────────────────────────────────────

const problemaRegola = (valore: unknown): string | null => {
  const regola = campi(valore);
  if (!regola) return 'scegli quali offerte mostrare.';
  const { reparto, meccanica, scontoMinimo, prezzoMassimo } = regola;
  if (reparto !== null && (vuoto(reparto) || problemaTesto(reparto, 'reparto', LUNGHEZZE_REGIA.reparto))) return 'il reparto non è valido.';
  if (meccanica !== null && !uno(MECCANICHE_REGOLA, meccanica)) return 'la meccanica non è valida.';
  if (scontoMinimo !== null && !interoFra(scontoMinimo, 1, 100)) return 'lo sconto minimo va da 1 a 100.';
  const prezzoValido = typeof prezzoMassimo === 'number' && prezzoMassimo > 0 && prezzoMassimo < 100_000;
  return prezzoMassimo === null || prezzoValido ? null : 'il prezzo massimo deve essere maggiore di zero.';
};

/** MM-GG: il 29 febbraio esiste. */
const isGiornoAnno = (valore: unknown): boolean => typeof valore === 'string' && isGiornoIso(`2028-${valore}`);

const giorniDistinti = (valore: unknown, massimo: number): boolean =>
  Array.isArray(valore) && valore.length > 0 && valore.every((giorno, i) => interoFra(giorno, 1, massimo) && valore.indexOf(giorno) === i);

const problemaRicorrenza = (valore: unknown): string | null => {
  if (valore === null) return null;
  const ricorrenza = campi(valore);
  switch (ricorrenza?.tipo) {
    case 'settimana':
      return giorniDistinti(ricorrenza.giorni, 7) ? null : 'scegli almeno un giorno della settimana.';
    case 'mese':
      return giorniDistinti(ricorrenza.giorni, 31) ? null : 'scegli almeno un giorno del mese.';
    case 'anno':
      return isGiornoAnno(ricorrenza.dal) && isGiornoAnno(ricorrenza.al) ? null : 'il periodo di ogni anno non è valido.';
    default:
      return 'la ricorrenza non è valida.';
  }
};

export const problemaVisibilita = (valore: unknown): string | null => {
  const visibilita = campi(valore);
  if (!visibilita) return 'indica chi vede il contenuto.';
  const { dal, al, ricorrenza, insegne, aree, puntiVendita, seOfferte } = visibilita;
  if ((dal !== null && !isGiornoIso(dal)) || (al !== null && !isGiornoIso(al))) return 'una data non è valida (AAAA-MM-GG).';
  if (isGiornoIso(dal) && isGiornoIso(al) && dal > al) return 'la data di inizio viene dopo la data di fine.';
  const elenchi = [insegne, aree, puntiVendita];
  if (!elenchi.every(elenco => Array.isArray(elenco) && elenco.length <= ELEMENTI_MASSIMI && elenco.every(isUuid))) {
    return "un'insegna, un'area o un punto vendita non è valido.";
  }
  return problemaRicorrenza(ricorrenza) ?? (seOfferte === null ? null : problemaRegola(seOfferte));
};

// ─── Blocchi ────────────────────────────────────────────────────────

/** Oltre, un'immagine è una striscia: la pagina le tiene il posto come a una senza misure. */
export const PROPORZIONI_IMMAGINE = { minima: 0.2, massima: 20 } as const;

/** Un collegamento scritto a mano: solo https, così non può eseguire niente nella pagina. */
const problemaCollegamento = (valore: unknown): string | null => {
  const problema = 'il collegamento comincia con https://';
  if (valore === null) return null;
  if (typeof valore !== 'string' || valore.length > LUNGHEZZE_REGIA.collegamento) return problema;
  try {
    return new URL(valore).protocol === 'https:' ? null : problema;
  } catch {
    return problema;
  }
};

/** Record e non un controllo sul tipo: un blocco nuovo non compila finché non ha qui le sue regole. */
const isProporzione = (valore: unknown): boolean =>
  valore === undefined || (typeof valore === 'number' && valore >= PROPORZIONI_IMMAGINE.minima && valore <= PROPORZIONI_IMMAGINE.massima);

const PROBLEMA_BLOCCO: Readonly<Record<TipoBlocco, (blocco: Campi) => string | null>> = {
  'punti-vendita': () => null,
  sfogliabile: () => null,
  offerte: ({ regola, ordine, quantita }) => {
    if (!uno(ORDINI_OFFERTE, ordine)) return "scegli l'ordine delle offerte.";
    if (!interoFra(quantita, 1, QUANTITA_MASSIMA_OFFERTE)) return `mostra da 1 a ${QUANTITA_MASSIMA_OFFERTE} offerte.`;
    return problemaRegola(regola);
  },
  testo: ({ testo }) => (vuoto(testo) ? 'scrivi il testo.' : problemaTesto(testo, 'testo', LUNGHEZZE_REGIA.testo)),
  immagine: ({ descrizione, immagine, proporzione, collegamento }) => {
    if (vuoto(descrizione)) return "descrivi l'immagine per chi non la vede.";
    return problemaTesto(descrizione, 'descrizione', LUNGHEZZE_REGIA.descrizione)
      ?? (isImmagine(immagine) && isProporzione(proporzione) ? null : "carica di nuovo l'immagine.")
      ?? problemaCollegamento(collegamento);
  },
  buono: ({ valore, testo, condizione }) => {
    if (vuoto(valore)) return 'scrivi il valore del buono, per esempio "10 €".';
    return problemaTesto(valore, 'valore', LUNGHEZZE_REGIA.valore)
      ?? problemaTesto(testo, 'testo', LUNGHEZZE_REGIA.testoCapitolo)
      ?? problemaTesto(condizione, 'condizione', LUNGHEZZE_REGIA.condizione);
  },
};

const isTipoBlocco = (valore: unknown): valore is TipoBlocco =>
  typeof valore === 'string' && Object.prototype.hasOwnProperty.call(PROBLEMA_BLOCCO, valore);

const ID_BLOCCO = /^b-[a-z0-9-]{1,64}$/;

/** Un blocco solo, per spiegare il problema accanto ai suoi campi. */
export function problemaBlocco(valore: unknown): string | null {
  const blocco = campi(valore);
  if (!blocco || typeof blocco.id !== 'string' || !ID_BLOCCO.test(blocco.id) || !isTipoBlocco(blocco.tipo)) {
    return 'il blocco non è valido: eliminalo e aggiungilo di nuovo.';
  }
  return problemaTesto(blocco.titolo, 'titolo', LUNGHEZZE_REGIA.titolo)
    ?? PROBLEMA_BLOCCO[blocco.tipo](blocco)
    ?? problemaVisibilita(blocco.visibilita);
}

const nomeBlocco = (valore: unknown, indice: number): string => {
  const titolo = campi(valore)?.titolo;
  return vuoto(titolo) ? `Blocco ${indice + 1}` : `Blocco "${titolo as string}"`;
};

function problemaBlocchi(blocchi: readonly unknown[], visti: Set<unknown>): string | null {
  if (blocchi.length > BLOCCHI_MASSIMI) return `Al massimo ${BLOCCHI_MASSIMI} blocchi.`;
  for (let indice = 0; indice < blocchi.length; indice += 1) {
    const id = campi(blocchi[indice])?.id;
    const problema = visti.has(id) ? 'c\'è due volte: elimina una delle due copie.' : problemaBlocco(blocchi[indice]);
    if (problema) return `${nomeBlocco(blocchi[indice], indice)}: ${problema}`;
    visti.add(id);
  }
  return null;
}

// ─── Regia ──────────────────────────────────────────────────────────

const ID_CAPITOLO = /^(?:g-[0-9a-f-]{1,40}|r-[a-z0-9-]{1,76})$/;

const problemaVesteScelta = ({ titolo, fondo, forma }: Campi): string | null => {
  const scelto = campi(titolo);
  const titoloValido = titolo === null || scelto?.tipo === 'copertina' || (scelto?.tipo === 'grafica' && isUuid(scelto.grafica));
  if (!titoloValido) return 'Il titolo scelto non è valido: sceglilo di nuovo.';
  if (fondo !== null && !isColore(fondo)) return 'Scrivi il colore del fondo come #rrggbb.';
  return forma === null || uno(FORME_PAGINA, forma) ? null : 'La forma della pagina non è valida.';
};

const isElencoOfferte = (valore: unknown): boolean =>
  Array.isArray(valore) && valore.length <= OFFERTE_RICORDATE_MASSIME && valore.every(isIdOfferta);

const problemaCapitolo = (id: string, valore: unknown): string | null => {
  const scelta = campi(valore);
  if (!ID_CAPITOLO.test(id) || !scelta) return 'Una scelta su un capitolo non è valida: ricarica la pagina.';
  const { nome, forma, nascosto, senzaTestata, testo, visibilita, offerte, mostrate = [] } = scelta;
  if (typeof nascosto !== 'boolean' || typeof senzaTestata !== 'boolean' || ![offerte, mostrate].every(isElencoOfferte)) return 'Una scelta su un capitolo non è valida: ricarica la pagina.';
  if (forma !== null && !uno(FORME_CAPITOLO, forma)) return 'La forma di un capitolo non è valida.';
  const problema = (nome === null ? null : problemaTesto(nome, 'nome', LUNGHEZZE_REGIA.titolo))
    ?? (testo === null ? null : problemaTesto(testo, 'testo', LUNGHEZZE_REGIA.testoCapitolo))
    ?? problemaVisibilita(visibilita);
  return problema && `Capitolo${vuoto(nome) ? '' : ` "${nome as string}"`}: ${problema}`;
};

/** La regia e i blocchi di tutte le promozioni: corpo di apiRegia.bozza e di apiRegia.prova. */
export function problemaContenutoRegia(corpo: unknown): string | null {
  const regia = campi(campi(corpo)?.regia);
  const fissi = campi(campi(corpo)?.fissi);
  const capitoli = campi(regia?.capitoli);
  const aree = campi(regia?.aree);
  if (!regia || regia.formato !== 1 || !capitoli || !aree || !Array.isArray(regia.blocchi) || !Array.isArray(regia.ordine)) return 'La regia non è valida: ricarica la pagina.';
  if (!fissi || fissi.formato !== 2 || !Array.isArray(fissi.blocchi)) return 'I blocchi di tutte le promozioni non sono validi: ricarica la pagina.';
  if (Object.keys(capitoli).length > CAPITOLI_MASSIMI || Object.keys(aree).length > ELEMENTI_MASSIMI) return 'La regia ha troppe scelte.';
  if (regia.ordine.length > CAPITOLI_MASSIMI + 2 * BLOCCHI_MASSIMI || !regia.ordine.every(id => typeof id === 'string' && id.length <= LUNGHEZZE_REGIA.id)) {
    return "L'ordine della pagina non è valido: ricarica la pagina.";
  }

  const visti = new Set<unknown>();
  return problemaVesteScelta(regia)
    ?? primoProblema(Object.keys(aree), id => (isUuid(id) && campi(aree[id as string]) ? problemaVesteScelta(campi(aree[id as string])!) : "Una scelta per area non è valida: ricarica la pagina."))
    ?? primoProblema(Object.keys(capitoli), id => problemaCapitolo(id as string, capitoli[id as string]))
    ?? problemaBlocchi(regia.blocchi, visti)
    ?? primoProblema(fissi.blocchi, voce => (uno(POSIZIONI_BLOCCO, campi(voce)?.posizione) ? null : 'Scegli dove sta il blocco di tutte le promozioni.'))
    ?? problemaBlocchi(fissi.blocchi.map(voce => campi(voce)?.blocco), visti);
}

export function problemaVersioni(corpo: unknown): string | null {
  const versioni = campi(campi(corpo)?.versioni);
  return [versioni?.regia, versioni?.sito].every(versione => interoFra(versione, 0, Number.MAX_SAFE_INTEGER))
    ? null
    : 'Manca la versione dei dati: ricarica la pagina.';
}

/** Corpo di apiRegia.pubblica e di apiRegia.ripristina. */
export const problemaVersioniDaPubblicare = (corpo: unknown): string | null =>
  problemaVersioni(corpo) ?? (typeof campi(corpo)?.fissi === 'boolean' ? null : 'Manca la scelta sui blocchi di tutte le promozioni: ricarica la pagina.');

/** Corpo di apiRegia.bozza. */
export const problemaRegiaDaSalvare = (corpo: unknown): string | null => problemaVersioni(corpo) ?? problemaContenutoRegia(corpo);

/** Corpo di apiRegia.prova. */
export function problemaAnteprimaRegia(corpo: unknown): string | null {
  const { giorno, idPuntoVendita } = campi(corpo) ?? {};
  if (!isGiornoIso(giorno)) return 'Il giorno non è valido (AAAA-MM-GG).';
  if (!assente(idPuntoVendita) && !isUuid(idPuntoVendita)) return 'Il punto vendita non è valido.';
  return problemaContenutoRegia(corpo);
}

const frazione = (valore: unknown): valore is number => typeof valore === 'number' && valore >= 0 && valore <= 1;

/** Corpo di apiRegia.grafica. */
export function problemaGrafica(corpo: unknown): string | null {
  const { ruolo, scelta, testo } = campi(corpo) ?? {};
  if (ruolo !== 'titolo' && ruolo !== 'servizio') return 'La grafica non è valida.';
  if (ruolo === 'titolo' && vuoto(testo)) return 'Scrivi che cosa dice il titolo: lo legge chi non lo vede.';
  const lungo = problemaTesto(testo, 'Testo del titolo', LUNGHEZZE_REGIA.titolo);
  if (lungo) return lungo;

  const voce = campi(scelta);
  if (voce?.tipo === 'elementi') {
    const { elementi } = voce;
    return Array.isArray(elementi) && elementi.length > 0 && elementi.length <= 5000 && elementi.every(n => interoFra(n, 0, 1_000_000))
      ? null
      : 'Tocca almeno un pezzo della copertina.';
  }
  const riquadro = campi(voce?.riquadro);
  const { x, y, w, h } = riquadro ?? {};
  const valido = voce?.tipo === 'riquadro' && frazione(x) && frazione(y) && frazione(w) && frazione(h)
    && w >= 0.01 && h >= 0.01 && x + w <= 1.001 && y + h <= 1.001;
  return valido ? null : 'Disegna un riquadro intorno al titolo.';
}
