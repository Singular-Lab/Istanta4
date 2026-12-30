import { CONFRONTO_OFFERTE, rispettaRegola, validitaOfferta } from '../offerte';
import type { FondoPagina, ImmagineCaricata, OffertaRitoccata, SezionePagina } from '../tipi';
import { BIANCO, CONTRASTO_PREZZO, contrasto, fondoLeggibile, testoSu } from '../veste/contrasto';
import { soloBlocco, soloVisibilita } from './blocchi';
import { OFFERTE_IN_VETRINA } from './capitoli';
import {
  CAPITOLO_SENZA_SCELTE,
  FORME_CON_TESTO,
  type BlocchiFissi,
  type BlocchiSpostati,
  type Blocco,
  type CapitoloDelVolantino,
  type ComponiPagina,
  type ContenutoRegia,
  type ImmaginiVisibili,
  type MostraOfferte,
  type OfferteDellaPagina,
  type OfferteInApertura,
  type OrfanoRegia,
  type Regia,
  type RegiaDellArea,
  type RicordaOfferte,
  type SceltaCapitolo,
  type VesteScelta,
  type Visibilita,
  type VoceRegia,
} from './tipi';
import { OFFERTE_RICORDATE_MASSIME } from './validatori';
import { isVisibile } from './visibilita';

/**
 * La regia applicata a un volantino. Chi non deve vedere un contenuto non lo riceve: le sezioni che escono di
 * qui sono già quelle giuste, e le offerte di un capitolo che non si vede non escono da nessuna altra parte.
 */

type Ingresso = Parameters<ComponiPagina>[0];
type Motivo = VoceRegia['nonSiVede'];

const valide = (offerte: readonly OffertaRitoccata[], giorno: string): OffertaRitoccata[] =>
  offerte.filter(offerta => validitaOfferta(offerta, giorno) === 'valida');

// ─── Scelte per area ────────────────────────────────────────────────

export const regiaDellArea: RegiaDellArea = ({ titolo, fondo, forma, aree }, idArea) => {
  const area: VesteScelta | undefined = aree[idArea];
  return { titolo: area?.titolo ?? titolo, fondo: area?.fondo ?? fondo, forma: area?.forma ?? forma };
};

// ─── Chi vede i capitoli ────────────────────────────────────────────

const sceltaDi = ({ capitoli }: Pick<Regia, 'capitoli'>, id: string): SceltaCapitolo | null =>
  (Object.prototype.hasOwnProperty.call(capitoli, id) ? capitoli[id] : null);

interface SceltaSuCapitolo {
  scelta: SceltaCapitolo;
  /** Null: la scelta è orfana. */
  capitolo: CapitoloDelVolantino | null;
  orfano: OrfanoRegia;
}

/**
 * I capitoli esclusi, con il motivo, e le offerte che questo visitatore non deve vedere. Una scelta che lo esclude
 * segue le offerte che il suo capitolo aveva: restano fuori anche dove sono passate, tranne dove qualcuno le ha
 * rimesse. Se il suo capitolo non c'è più, quello senza scelte che ne ha la maggior parte è lui con un altro id, e
 * resta fuori intero.
 */
function capitoliVisibili({ capitoli, regia, offerte, contesto }: Parameters<OfferteDellaPagina>[0]) {
  const motivi = new Map<string, Motivo>();
  const riservate = new Set<string>();
  /** Per id del capitolo in cui stanno. */
  const trattenute = new Map<string, Set<string>>();
  const escludi = (capitolo: CapitoloDelVolantino, motivo: Motivo): void => {
    motivi.set(capitolo.id, motivo);
    capitolo.offerte.forEach(id => riservate.add(id));
  };

  const nelVolantino = new Set(offerte.map(({ id }) => id));
  const trattieni = ({ scelta, capitolo: suo, orfano }: SceltaSuCapitolo): void => {
    const ritrovate = new Set(scelta.offerte.filter(id => nelVolantino.has(id)));
    capitoli.forEach((capitolo) => {
      if (capitolo === suo) return;
      const propria = sceltaDi(regia, capitolo.id);
      const mostrate = new Set(propria?.mostrate ?? []);
      const sue = capitolo.offerte.filter(id => ritrovate.has(id) && !mostrate.has(id));
      if (sue.length === 0) return;

      orfano.blocca = true;
      const fuori = trattenute.get(capitolo.id) ?? new Set<string>();
      trattenute.set(capitolo.id, fuori);
      sue.forEach((id) => {
        fuori.add(id);
        riservate.add(id);
      });
      const laMaggiorParte = (sue.length > 1 && sue.length * 2 >= ritrovate.size) || sue.length * 2 >= capitolo.offerte.length;
      if (suo === null && propria === null && laMaggiorParte) escludi(capitolo, 'da-decidere');
    });
  };

  const scelte = Object.keys(regia.capitoli).map((idCapitolo): SceltaSuCapitolo => {
    const scelta = regia.capitoli[idCapitolo];
    return { scelta, capitolo: capitoli.find(({ id }) => id === idCapitolo) ?? null, orfano: { idCapitolo, scelta, blocca: false } };
  });
  /** Esclude chi non si può vedere e restituisce gli altri. */
  const applica = (voci: readonly SceltaSuCapitolo[], siVede: (visibilita: Visibilita) => boolean): SceltaSuCapitolo[] =>
    voci.filter((voce) => {
      const { scelta, capitolo } = voce;
      if (!scelta.nascosto && siVede(scelta.visibilita)) return true;
      if (capitolo) escludi(capitolo, scelta.nascosto ? 'nascosto' : 'visibilita');
      trattieni(voce);
      return false;
    });
  const restano = (): OffertaRitoccata[] => offerte.filter(({ id }) => !riservate.has(id));

  // "Solo se c'è un'offerta di..." si guarda dopo, sulle offerte rimaste: una riservata non fa comparire niente
  const inDubbio = applica(scelte, visibilita => isVisibile({ ...visibilita, seOfferte: null }, contesto, offerte));
  const rimaste = restano();
  applica(inDubbio, visibilita => isVisibile(visibilita, contesto, rimaste));

  return { orfani: scelte.filter(({ capitolo }) => capitolo === null).map(({ orfano }) => orfano), motivi, trattenute, riservate, visibili: restano() };
}

export const offerteDellaPagina: OfferteDellaPagina = ingresso => capitoliVisibili(ingresso).visibili;

// ─── Capitoli e blocchi in sezioni ──────────────────────────────────

const fondoCapitolo = (tinta: string): Pick<FondoPagina, 'tinta' | 'testo'> => {
  const testo = testoSu(tinta);
  return { tinta: fondoLeggibile(tinta, testo), testo };
};

type SezioneCapitolo = Extract<SezionePagina, { tipo: 'capitolo' }>;

/**
 * La testata disegnata, se qualcuno ne ha confermato il testo e se si legge: sulla tinta del capitolo o in una
 * fascia bianca. Altrimenti si scrive il titolo. Quella non confermata può essere un pezzo di frase o una nota.
 * `srcVeste` si chiama solo per ciò che si disegna: chi ne raccoglie gli indirizzi sa quali immagini servire.
 */
function testataDaDisegnare({ testata, nomeDaConfermare }: CapitoloDelVolantino, tinta: string | null, srcVeste: Ingresso['srcVeste']): SezioneCapitolo['testata'] {
  if (!testata || nomeDaConfermare) return null;
  const { colore, larghezza, altezza } = testata;
  const siLegge = (fondo: string): boolean => !colore || contrasto(colore, fondo) >= CONTRASTO_PREZZO;
  const sullaTinta = siLegge(tinta ?? BIANCO);
  if (!sullaTinta && !siLegge(BIANCO)) return null;
  return { src: srcVeste(testata), larghezza, altezza, ...(!sullaTinta && { suBianco: true }) };
}

function sezioneCapitolo(capitolo: CapitoloDelVolantino, scelta: SceltaCapitolo | null, offerte: string[], srcVeste: Ingresso['srcVeste']): SezionePagina {
  const testo = scelta?.testo?.trim() || null;
  const formaScelta = scelta?.forma ?? capitolo.forma;
  const vuoleTesto = FORME_CON_TESTO.indexOf(formaScelta) !== -1;
  const fondo = capitolo.tinta === null ? null : fondoCapitolo(capitolo.tinta);
  return {
    id: capitolo.id,
    titolo: scelta?.nome?.trim() || capitolo.nome,
    tipo: 'capitolo',
    forma: vuoleTesto && testo === null ? capitolo.forma : formaScelta,
    testata: scelta?.senzaTestata ? null : testataDaDisegnare(capitolo, fondo?.tinta ?? null, srcVeste),
    fondo,
    testo: vuoleTesto ? testo : null,
    offerte,
  };
}

/** Ha solo il nome del suo reparto: nessuno gli ha dato un nome, una forma o un testo. */
const isProvvisorio = ({ nomeDaConfermare }: CapitoloDelVolantino, scelta: SceltaCapitolo | null): boolean =>
  nomeDaConfermare && !scelta?.nome?.trim() && !scelta?.forma && !scelta?.testo?.trim();

/**
 * Le sezioni provvisorie con lo stesso titolo diventano una sola, al posto della prima nella pagina: le offerte
 * delle altre in coda, come sono stampate. `provvisori`: i loro id nell'ordine del volantino.
 */
function unisciProvvisorie(sezioni: readonly SezionePagina[], provvisori: readonly string[]): SezionePagina[] {
  const posto = ({ id }: SezionePagina): number => provvisori.indexOf(id);
  const unite: SezionePagina[] = [];
  sezioni.forEach((sezione) => {
    if (sezione.tipo !== 'capitolo' || posto(sezione) === -1) {
      unite.push(sezione);
      return;
    }
    const [prima, ...altre] = sezioni.filter((altra): altra is SezioneCapitolo => altra.tipo === 'capitolo' && altra.titolo === sezione.titolo && posto(altra) !== -1);
    if (sezione !== prima) return;
    const offerte = [...prima.offerte];
    altre.sort((a, b) => posto(a) - posto(b)).forEach(altra => offerte.push(...altra.offerte));
    // La vetrina era per le poche offerte: qui nessuno ha scelto una forma
    unite.push({ ...prima, offerte, forma: prima.forma === 'vetrina' && offerte.length > OFFERTE_IN_VETRINA ? 'reparto' : prima.forma });
  });
  return unite;
}

/** Null: una regola che oggi non trova offerte. */
function sezioneBlocco(blocco: Blocco, offerte: readonly OffertaRitoccata[], srcImmagine: Ingresso['srcImmagine']): SezionePagina | null {
  const { id, titolo } = blocco;
  switch (blocco.tipo) {
    case 'offerte': {
      const scelte = offerte
        .filter(offerta => rispettaRegola(offerta, blocco.regola))
        .sort(CONFRONTO_OFFERTE[blocco.ordine])
        .slice(0, blocco.quantita);
      return scelte.length > 0 ? { id, titolo, tipo: 'offerte', offerte: scelte.map(offerta => offerta.id) } : null;
    }
    case 'testo':
      return { id, titolo, tipo: 'testo', testo: blocco.testo };
    case 'immagine': {
      const { immagine, proporzione, descrizione, collegamento } = blocco;
      return { id, titolo, tipo: 'immagine', src: srcImmagine(immagine), ...(proporzione !== undefined && { proporzione }), descrizione, collegamento };
    }
    case 'buono':
      return { id, titolo, tipo: 'buono', valore: blocco.valore, testo: blocco.testo, condizione: blocco.condizione };
    default:
      return { id, titolo, tipo: blocco.tipo };
  }
}

// ─── Ordine ─────────────────────────────────────────────────────────

/**
 * Prima l'ordine scelto, poi ognuno degli altri dove starebbe da solo: un capitolo dopo quello che lo precede
 * nel volantino, un blocco della promozione dopo i capitoli, un blocco fisso all'inizio, a metà dei capitoli o
 * alla fine. Gli id che oggi non ci sono si ignorano: possono essere di un'altra area.
 */
function inOrdine(capitoli: readonly string[], blocchi: readonly string[], fissi: BlocchiFissi['blocchi'], scelto: readonly string[]): string[] {
  const conosciuti = [...capitoli, ...blocchi, ...fissi.map(({ blocco }) => blocco.id)];
  const ordine = scelto.filter((id, indice) => conosciuti.indexOf(id) !== -1 && scelto.indexOf(id) === indice);
  const scelti = new Set(ordine);
  const daMettere = (id: string): boolean => !scelti.has(id);
  const posizioni = (): number[] => ordine.map((id, indice) => (capitoli.indexOf(id) === -1 ? -1 : indice)).filter(indice => indice !== -1);

  capitoli.forEach((id, indice) => {
    if (!daMettere(id)) return;
    // Il primo del volantino non ha nessuno prima: sta sopra gli altri capitoli
    ordine.splice(indice === 0 ? posizioni()[0] ?? ordine.length : ordine.indexOf(capitoli[indice - 1]) + 1, 0, id);
  });
  const dopoICapitoli = (quanti: number): number => (quanti === 0 ? 0 : posizioni()[quanti - 1] + 1);
  ordine.splice(dopoICapitoli(capitoli.length), 0, ...blocchi.filter(daMettere));

  const fissiIn = (cercata: string): string[] =>
    fissi.filter(({ blocco, posizione }) => posizione === cercata && daMettere(blocco.id)).map(({ blocco }) => blocco.id);
  ordine.splice(dopoICapitoli(Math.ceil(capitoli.length / 2)), 0, ...fissiIn('meta'));
  return [...fissiIn('inizio'), ...ordine, ...fissiIn('fine')];
}

// ─── La pagina ──────────────────────────────────────────────────────

export const componiPagina: ComponiPagina = ({ capitoli, regia, fissi, offerte, contesto, srcImmagine, srcVeste }) => {
  const { orfani, motivi, trattenute, riservate, visibili } = capitoliVisibili({ capitoli, regia, offerte, contesto });
  const diOggi = valide(visibili, contesto.giorno);
  const idDiOggi = new Set(diOggi.map(({ id }) => id));

  const voci = new Map<string, { voce: VoceRegia; sezione: SezionePagina | null }>();
  const provvisori: string[] = [];
  capitoli.forEach((capitolo) => {
    const scelta = sceltaDi(regia, capitolo.id);
    if (isProvvisorio(capitolo, scelta)) provvisori.push(capitolo.id);
    const motivo = motivi.get(capitolo.id) ?? null;
    const sue = motivo === null ? capitolo.offerte.filter(id => idDiOggi.has(id)) : [];
    const fuori = trattenute.get(capitolo.id);
    voci.set(capitolo.id, {
      voce: { id: capitolo.id, tipo: 'capitolo', nonSiVede: motivo ?? (sue.length > 0 ? null : 'vuoto'), ...(fuori && { trattenute: Array.from(fuori) }) },
      sezione: sue.length > 0 ? sezioneCapitolo(capitolo, scelta, sue, srcVeste) : null,
    });
  });
  const aggiungi = (blocco: Blocco, tipo: VoceRegia['tipo']): void => {
    const siVede = isVisibile(blocco.visibilita, contesto, visibili);
    const sezione = siVede ? sezioneBlocco(blocco, diOggi, srcImmagine) : null;
    voci.set(blocco.id, { voce: { id: blocco.id, tipo, nonSiVede: !siVede ? 'visibilita' : sezione ? null : 'vuoto' }, sezione });
  };
  regia.blocchi.forEach(blocco => aggiungi(blocco, 'blocco'));
  fissi.blocchi.forEach(({ blocco }) => aggiungi(blocco, 'blocco-fisso'));

  const sezioni: SezionePagina[] = [];
  const elenco: VoceRegia[] = [];
  inOrdine(capitoli.map(({ id }) => id), regia.blocchi.map(({ id }) => id), fissi.blocchi, regia.ordine).forEach((id) => {
    const trovata = voci.get(id);
    if (!trovata) return;
    elenco.push(trovata.voce);
    if (trovata.sezione) sezioni.push(trovata.sezione);
  });
  return { sezioni: unisciProvvisorie(sezioni, provvisori), voci: elenco, orfani, riservate: Array.from(riservate) };
};

/** Al massimo quattro: di più non stanno nell'apertura. */
const OFFERTE_IN_APERTURA = 4;

export const offerteInApertura: OfferteInApertura = (offerte, giorno) => {
  const diOggi = valide(offerte, giorno);
  const inEvidenza = diOggi.filter(({ evidenza }) => evidenza !== null).sort((a, b) => (a.evidenza ?? 0) - (b.evidenza ?? 0));
  const inCopertina = diOggi.filter(({ evidenza, posizioni }) => evidenza === null && posizioni.some(({ pagina }) => pagina === 1));
  return [...inEvidenza, ...inCopertina].slice(0, OFFERTE_IN_APERTURA).map(({ id }) => id);
};

export const immaginiVisibili: ImmaginiVisibili = ({ capitoli, regia, fissi, offerte, contesto }) => {
  const visibili = offerteDellaPagina({ capitoli, regia, offerte, contesto });
  const immagini: ImmagineCaricata[] = [];
  [...regia.blocchi, ...fissi.blocchi.map(({ blocco }) => blocco)].forEach((blocco) => {
    if (blocco.tipo === 'immagine' && isVisibile(blocco.visibilita, contesto, visibili)) immagini.push(blocco.immagine);
  });
  return immagini;
};

// ─── Blocchi spostati ───────────────────────────────────────────────

const blocchiDiTutte = ({ fissi }: ContenutoRegia): Blocco[] => fissi.blocchi.map(({ blocco }) => blocco);

export const blocchiSpostati: BlocchiSpostati = (pubblicata, bozza) => {
  const passati = (da: readonly Blocco[], a: readonly Blocco[]): Blocco[] => a.filter(({ id }) => da.some(blocco => blocco.id === id));
  return [...passati(pubblicata.regia.blocchi, blocchiDiTutte(bozza)), ...passati(blocchiDiTutte(pubblicata), bozza.regia.blocchi)];
};

// ─── Da salvare: solo i campi del tipo ──────────────────────────────

const soloVeste = ({ titolo, fondo, forma }: VesteScelta): VesteScelta => ({
  titolo: titolo && (titolo.tipo === 'grafica' ? { tipo: 'grafica', grafica: titolo.grafica } : { tipo: 'copertina' }),
  fondo,
  forma,
});

const soloCapitolo = ({ nome, forma, nascosto, senzaTestata, testo, visibilita, offerte, mostrate = [] }: SceltaCapitolo): SceltaCapitolo => ({
  nome, forma, nascosto, senzaTestata, testo, visibilita: soloVisibilita(visibilita), offerte: [...offerte], mostrate: [...mostrate],
});

const perVoce = <T>(voci: Record<string, T>, solo: (voce: T) => T): Record<string, T> => {
  const pulite: Record<string, T> = {};
  Object.keys(voci).forEach((id) => { pulite[id] = solo(voci[id]); });
  return pulite;
};

/**
 * Una regia già accettata da problemaContenutoRegia. Una scelta uguale a CAPITOLO_SENZA_SCELTE resta: dice che
 * qualcuno ha guardato quel capitolo e non è quello di una scelta orfana.
 */
export const soloRegia = (regia: Regia): Regia => ({
  formato: 1,
  ...soloVeste(regia),
  capitoli: perVoce(regia.capitoli, soloCapitolo),
  blocchi: regia.blocchi.map(soloBlocco),
  ordine: [...regia.ordine],
  aree: perVoce(regia.aree, soloVeste),
});

export const soloFissi = ({ blocchi }: BlocchiFissi): BlocchiFissi => ({
  formato: 2,
  blocchi: blocchi.map(({ blocco, posizione }) => ({ blocco: soloBlocco(blocco), posizione })),
});

/** Vero se la scelta nasconde il capitolo o lo mostra solo a qualcuno. */
export const limita = ({ nascosto, visibilita: { dal, al, ricorrenza, insegne, aree, puntiVendita, seOfferte } }: SceltaCapitolo): boolean =>
  nascosto || [dal, al, ricorrenza, seOfferte].some(condizione => condizione !== null) || [insegne, aree, puntiVendita].some(elenco => elenco.length > 0);

/** Prima quelle nuove: oltre il massimo si perdono le più vecchie. */
const conNuove = (nuove: readonly string[], altre: readonly string[]): string[] => [...nuove, ...altre].slice(0, OFFERTE_RICORDATE_MASSIME);

/** Senza novità gli elenchi restano uguali, ordine compreso, e la regia non risulta modificata. */
export const ricordaOfferte: RicordaOfferte = (regia, capitoli) => {
  /** Per id dell'offerta, il capitolo che la ricorda da adesso. */
  const daAdesso = new Map<string, string>();
  const ricordate = (idCapitolo: string): string[] => {
    const scelta = regia.capitoli[idCapitolo];
    if (!limita(scelta)) return [];
    const note = new Set(scelta.offerte);
    const nuove = (capitoli.find(({ id }) => id === idCapitolo)?.offerte ?? []).filter(id => !note.has(id));
    nuove.forEach(id => daAdesso.set(id, idCapitolo));
    return conNuove(nuove, scelta.offerte);
  };
  const conOfferte = Object.keys(regia.capitoli).map(idCapitolo => ({ idCapitolo, offerte: ricordate(idCapitolo) }));

  const scelte: Regia['capitoli'] = {};
  conOfferte.forEach(({ idCapitolo, offerte }) => {
    const scelta = regia.capitoli[idCapitolo];
    // Rimesse qui quando a limitarle era un'altra scelta: quella nuova viene dopo, e vale
    const mostrate = (scelta.mostrate ?? []).filter(id => (daAdesso.get(id) ?? idCapitolo) === idCapitolo);
    scelte[idCapitolo] = { ...scelta, offerte, mostrate };
  });
  return { ...regia, capitoli: scelte };
};

export const mostraOfferte: MostraOfferte = (regia, idCapitolo, offerte) => {
  const scelta = sceltaDi(regia, idCapitolo) ?? CAPITOLO_SENZA_SCELTE;
  const mostrate = scelta.mostrate ?? [];
  const nuove = offerte.filter((id, indice) => mostrate.indexOf(id) === -1 && offerte.indexOf(id) === indice);
  return { ...regia, capitoli: { ...regia.capitoli, [idCapitolo]: { ...scelta, mostrate: conNuove(nuove, mostrate) } } };
};
