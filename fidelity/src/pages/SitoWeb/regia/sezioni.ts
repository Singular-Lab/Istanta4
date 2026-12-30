import { v4 as uuidv4 } from "uuid";
import {
  ETICHETTA_BLOCCO,
  VISIBILE_A_TUTTI,
  type AnteprimaRegia,
  type AreaDellaRegia,
  type Blocco,
  type CapitoloDelVolantino,
  type ContenutoRegia,
  type OrfanoRegia,
  type RegiaAperta,
  type SceltaCapitolo,
  type TipoBlocco,
  type VoceRegia,
} from "../../../../lib/sitoWeb/regia/tipi";
import type { ImmagineCaricata } from "../../../../lib/sitoWeb/tipi";
import { problemaBlocco, problemaVisibilita } from "../../../../lib/sitoWeb/regia/validatori";
import { BIANCO, contrasto, CONTRASTO_PREZZO, QUASI_NERO } from "../../../../lib/sitoWeb/veste/contrasto";
import { isSenzaScelte, ordineDi, sceltaDi, trovaBlocco, type BloccoTrovato } from "./contenuto";
import { testoRegola } from "./frasi";

/** Una riga del pannello: un capitolo del volantino o un blocco della GDO. */
export type SezioneRegia = {
  id: string;
  nome: string;
  dettaglio: string;
  /** Perché in questo giorno e in quest'area non si vede; null se si vede. */
  nonSiVede: VoceRegia["nonSiVede"];
  /** Che cosa manca perché si possa salvare. */
  problema: string | null;
  /** Le offerte che la scelta su un'altra sezione, nascosta o riservata, tiene fuori da questa. */
  trattenute: string[];
  /** Il testo della scritta disegnata, finché sul sito non è confermato: da scrivere o già scritto qui. */
  scritta: "da-confermare" | "confermata" | null;
} & ({ capitolo: CapitoloDelVolantino; trovato?: never } | { capitolo?: never; trovato: BloccoTrovato });

/** "pagina 3", "pagine 3-5", "pagine 3, 7". */
export function testoPagine(pagine: readonly number[]): string {
  if (pagine.length === 0) return "";
  if (pagine.length === 1) return `pagina ${pagine[0]}`;
  const diFila = pagine.every((pagina, i) => i === 0 || pagina === pagine[i - 1] + 1);
  return `pagine ${diFila ? `${pagine[0]}-${pagine[pagine.length - 1]}` : pagine.join(", ")}`;
}

const quante = (offerte: number): string => (offerte === 1 ? "1 offerta" : `${offerte} offerte`);

/** Le offerte che la scelta su un'altra sezione tiene fuori da questa. */
export const testoTrattenute = ({ length }: readonly string[]): string => `${quante(length)} ${length === 1 ? "resta" : "restano"} fuori`;

const inBreve = (testo: string): string => (testo.length > 60 ? `${testo.slice(0, 57).trimEnd()}...` : testo);

function dettaglioBlocco(blocco: Blocco): string {
  switch (blocco.tipo) {
    case "offerte":
      return `Fino a ${blocco.quantita} offerte ${testoRegola(blocco.regola)}`.trim();
    case "testo":
      return inBreve(blocco.testo);
    case "immagine":
      return inBreve(blocco.descrizione);
    case "buono":
      return inBreve([blocco.valore, blocco.condizione].filter(Boolean).join(", "));
    default:
      return "";
  }
}

export const nomeBlocco = ({ titolo, tipo }: Blocco): string => titolo.trim() || ETICHETTA_BLOCCO[tipo];

/** La scritta disegnata che sul sito non si usa ancora, perché nessuno ha detto che cosa c'è scritto. */
export const isScrittaIncerta = ({ testata, nomeDaConfermare }: CapitoloDelVolantino, { senzaTestata }: SceltaCapitolo): boolean =>
  testata !== null && nomeDaConfermare && !senzaTestata;

/** Il colore della sezione o, quando la scritta del volantino lì sopra non si legge, il bianco o il nero: chi la conferma deve vederla. */
export function fondoCapitolo({ tinta, testata }: CapitoloDelVolantino): string | undefined {
  if (!testata) return tinta ?? undefined;
  const { colore } = testata;
  return [tinta ?? BIANCO, BIANCO].find(fondo => !colore || contrasto(colore, fondo) >= CONTRASTO_PREZZO) ?? QUASI_NERO;
}

function sezioneCapitolo(capitolo: CapitoloDelVolantino, { regia }: ContenutoRegia, voce: VoceRegia | undefined): SezioneRegia {
  const { id } = capitolo;
  const scelta = sceltaDi(regia, id);
  const nome = scelta.nome?.trim();
  const tenuteFuori = voce?.trattenute ?? [];
  // Una scelta di adesso vale già, anche se il server non ha ancora risposto
  const superato = voce?.nonSiVede === "nascosto" || (voce?.nonSiVede === "da-decidere" && id in regia.capitoli);
  // Senza offerte perché sono trattenute: non dipende dal giorno
  const svuotato = voce?.nonSiVede === "vuoto" && tenuteFuori.length > 0;
  return {
    id,
    capitolo,
    nome: nome || capitolo.nome,
    dettaglio: [testoPagine(capitolo.pagine), quante(capitolo.offerte.length)].filter(Boolean).join(", "),
    nonSiVede: scelta.nascosto ? "nascosto" : superato || svuotato ? null : (voce?.nonSiVede ?? null),
    problema: problemaVisibilita(scelta.visibilita),
    trattenute: tenuteFuori.filter(offerta => !scelta.mostrate?.includes(offerta)),
    scritta: scelta.nascosto || !isScrittaIncerta(capitolo, scelta) ? null : nome ? "confermata" : "da-confermare",
  };
}

/** Le sezioni nell'ordine della pagina, con le modifiche di adesso sopra l'ultima risposta del server. */
export function sezioniDi(contenuto: ContenutoRegia, capitoli: readonly CapitoloDelVolantino[], prova: AnteprimaRegia | null): SezioneRegia[] {
  const voci = prova?.voci ?? [];
  const ordine = ordineDi(contenuto, capitoli.map(({ id }) => id), voci.map(({ id }) => id));

  return ordine.flatMap((id): SezioneRegia[] => {
    const voce = voci.find(altra => altra.id === id);
    const capitolo = capitoli.find(altro => altro.id === id);
    if (capitolo) return [sezioneCapitolo(capitolo, contenuto, voce)];
    const trovato = trovaBlocco(contenuto, id);
    if (!trovato) return [];
    const problema = problemaBlocco(trovato.blocco);
    return [
      {
        id,
        trovato,
        nome: nomeBlocco(trovato.blocco),
        dettaglio: dettaglioBlocco(trovato.blocco),
        nonSiVede: problema ? null : (voce?.nonSiVede ?? null),
        problema,
        trattenute: [],
        scritta: null,
      },
    ];
  });
}

/* ---------- Blocchi nuovi ---------- */

/** Un'immagine nasce quando il file è caricato: `nuovaImmagine`. */
export type TipoNuovo = Exclude<TipoBlocco, "immagine">;

const comune = () => ({ id: `b-${uuidv4()}`, titolo: "", visibilita: VISIBILE_A_TUTTI });

export function nuovoBlocco(tipo: TipoNuovo): Blocco {
  switch (tipo) {
    case "offerte":
      return { ...comune(), tipo, regola: { reparto: null, meccanica: null, scontoMinimo: null, prezzoMassimo: null }, ordine: "sconto", quantita: 8 };
    case "testo":
      return { ...comune(), tipo, testo: "" };
    case "buono":
      return { ...comune(), tipo, valore: "", testo: "", condizione: "" };
    case "punti-vendita":
      return { ...comune(), tipo, titolo: "Punti vendita" };
    default:
      return { ...comune(), tipo, titolo: "Sfoglia il volantino" };
  }
}

export const nuovaImmagine = (immagine: ImmagineCaricata, proporzione?: number): Blocco =>
  ({ ...comune(), tipo: "immagine", immagine, proporzione, descrizione: "", collegamento: null });

/** Questi mostrano sempre la stessa cosa: due volte nella pagina non servono. */
export const isUnico = (tipo: TipoBlocco): boolean => tipo === "punti-vendita" || tipo === "sfogliabile";

/* ---------- Scelte rimaste senza sezione ---------- */

/** Le altre aree della promozione in cui la sezione c'è ancora, o in cui non si sa; per nome. */
export interface Altrove {
  presente: string[];
  incerto: string[];
}

/**
 * Dove sta ancora una sezione che in quest'area manca: togliere la sua scelta cambia la pagina anche lì. Il server lo
 * sa per le scelte salvate; per le altre si guarda nei volantini già aperti (`lette`), e il resto non si sa.
 */
export function altroveDi(idCapitolo: string, { idKit, altrove }: RegiaAperta, aree: readonly AreaDellaRegia[], lette: readonly RegiaAperta[]): Altrove {
  const detto = altrove.find(voce => voce.idCapitolo === idCapitolo);
  const dove = (altra: AreaDellaRegia): keyof Altrove | null => {
    if (detto) return detto.presente.includes(altra.area.id) ? "presente" : detto.incerto.includes(altra.area.id) ? "incerto" : null;
    const letta = lette.find(regia => regia.idKit === altra.idKit);
    if (!letta) return "incerto";
    return letta.capitoli.some(({ id }) => id === idCapitolo) ? "presente" : null;
  };
  const altre = aree.filter(altra => altra.idKit !== idKit);
  const nomi = (cercato: keyof Altrove) => altre.filter(altra => dove(altra) === cercato).map(({ area }) => area.nome);
  return { presente: nomi("presente"), incerto: nomi("incerto") };
}

/** Quelle ancora da sistemare; una scelta uguale a quella di partenza non ha niente da perdere. */
export const orfaniDaSistemare = (prova: AnteprimaRegia | null, { regia }: ContenutoRegia): OrfanoRegia[] =>
  (prova?.orfani ?? []).filter(({ idCapitolo }) => regia.capitoli[idCapitolo] && !isSenzaScelte(regia.capitoli[idCapitolo]));
