import Badge from "@/components/Base/Badge";
import Button from "@/components/Base/Button";
import CampoRicerca from "@/components/Base/CampoRicerca";
import { FormInput } from "@/components/Base/Form";
import { Slideover } from "@/components/Base/Headless";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import TestoTroncato from "@/components/Base/TestoTroncato";
import { Legenda, type VoceLegenda } from "@/components/Grafici";
import { Palco, useDoppiaPagina, type Lato } from "@/components/Sfogliabile/Palco";
import type { FlyerInsightsConfig } from "@/types/flyerInsights";
import { formatNumero } from "@/utils/format";
import { urlPaginaDaLeggere, urlPaginaMateriale } from "@/utils/materiali";
import { twMerge } from "@/utils/twMerge";
import { Dialog as DialogHeadless, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { BoxInsight, PdfVolantino } from "../../../../lib/insightVolantino/tipi";
import { AnalisiPagina } from "./AnalisiPagina";
import { cercaBox, ordineLettura, risultatoVicino } from "./analisiPagina";
import { trovaBoxIniziale } from "./box";
import {
  coloriReparti,
  gruppoBox,
  legendaModo,
  OPZIONI_COLORE,
  stileBox,
  TITOLI_LEGENDA,
  type GruppoBox,
  type ModoColore,
  type StileRiquadro,
} from "./colori";
import {
  altezzaAdattata,
  aperturaDi,
  aperturaVicina,
  aperture,
  boxPerPagina,
  paginaRichiesta,
  pagineDaPreparare,
  pagineDaSfogliare,
  proporzioneApertura,
  proporzioneDelVolantino,
  proporzioneDellaPagina,
  riquadroBox,
  sogliaLetturaAlta,
  testoApertura,
  ZOOM_ADATTA,
  ZOOM_MINIMO,
  zoomLimitato,
  zoomMassimo,
  zoomVicino,
  type Apertura,
} from "./geometria";
import { IndicePagine, misuraMiniatura, type VoceIndice } from "./IndicePagine";
import { InterrogaVolantino } from "./InterrogaVolantino";
import { condizioniAttive, INTERROGAZIONE_VUOTA, interroga, type Interrogazione } from "./interrogazione";
import { PaginaConImmagine } from "./PaginaConImmagine";
import { SchedaBox } from "./SchedaBox";
import { ViaggioProdotto } from "./ViaggioProdotto";

/**
 * L'attributo della barra dei comandi del lettore, subito sopra le pagine: chi porta in vista il
 * volantino (menabò, distribuzione, tabella delle referenze) scorre fin qui, così le pagine si vedono
 * anche su uno schermo stretto.
 */
export const ATTRIBUTO_LETTORE = "data-lettore-volantino";

export interface VolantinoSfogliabileProps {
  idKit: string;
  pdf: PdfVolantino | null;
  box: BoxInsight[];
  totalePagine: number;
  configurazione?: FlyerInsightsConfig;
  /** Pagina controllata (opzionale): la decide la pagina, per esempio dalla distribuzione nelle pagine. */
  pagina?: number;
  onCambiaPagina?: (pagina: number) => void;
  /** Box da evidenziare e scheda aperta all'avvio, es. da ?referenza=. Si apre una volta sola. */
  idBoxIniziale?: string | null;
  /**
   * Box da aprire da fuori, per esempio dall'elenco delle referenze: a ogni nuovo `volta` si va alla
   * sua pagina e si apre la sua scheda, anche se è lo stesso box di prima.
   */
  apriBox?: { id: string; volta: number } | null;
  titolo?: string;
}

/**
 * Altezza del palco delle pagine nella pagina: due terzi dello schermo, perché sopra restino i
 * comandi e sotto l'indice senza scorrere. Senza tetto in rem: sugli schermi alti le pagine
 * crescono con lo schermo. Per leggere in grande c'è la lettura a schermo pieno.
 */
const ALTEZZA_LETTORE = "h-[66vh] min-h-[24rem]";
/** Nella lettura a schermo pieno il palco prende tutto lo spazio sotto la barra dei comandi. */
const ALTEZZA_SCHERMO_INTERO = "h-full min-h-0";
/** Le frecce ai lati del palco. */
const ICONE_PALCO = {
  indietro: <Lucide icon="ChevronLeft" className="h-5 w-5" />,
  avanti: <Lucide icon="ChevronRight" className="h-5 w-5" />,
};
/** Dove il browser ricorda se il pannello a fianco delle pagine è chiuso. */
const CHIAVE_PANNELLO = "fidelity.volantino-pannello";
/** Smesso di scrivere nella ricerca, dopo questi ms il volantino va da solo al primo box trovato. */
export const ATTESA_RICERCA = 500;
/** In "Solo volantino" a schermo pieno la barra in alto si nasconde dopo questi ms senza movimenti. */
export const DURATA_BARRA_SOLO = 3000;
/** Una pagina senza box: lo stesso array per tutte, perché le pagine non si ridisegnino per nulla. */
const NESSUN_BOX: readonly BoxInsight[] = [];

/* ---------- Comandi ---------- */

interface NavigazioneProps {
  aperta: Apertura;
  totale: number;
  indietro: boolean;
  avanti: boolean;
  onGira: (passo: 1 | -1) => void;
  onVai: (pagina: number) => void;
}

/** Gira indietro, le pagine aperte sul totale, "Vai a" e gira avanti. */
function Navigazione({ aperta, totale, indietro, avanti, onGira, onVai }: NavigazioneProps) {
  const [testo, setTesto] = useState("");
  const conferma = () => {
    const numero = paginaRichiesta(testo, totale);
    setTesto("");
    if (numero !== null) onVai(numero);
  };
  const tasto = (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === "Enter") conferma();
    if (evento.key === "Escape") setTesto("");
  };

  return (
    <div className="flex items-center gap-1.5">
      <IconButton icona="ChevronLeft" etichetta="Gira indietro" variante="outline" disabled={!indietro} onClick={() => onGira(-1)} />
      <span data-testid="pagine-aperte" className="min-w-24 text-center text-xs font-semibold tabular-nums text-slate-700">
        {testoApertura(aperta.pagine)} <span className="font-normal text-slate-500">di {formatNumero(totale)}</span>
      </span>
      <IconButton icona="ChevronRight" etichetta="Gira avanti" variante="outline" disabled={!avanti} onClick={() => onGira(1)} />
      <FormInput
        type="text"
        inputMode="numeric"
        formInputSize="sm"
        aria-label="Vai alla pagina"
        placeholder="Vai a..."
        value={testo}
        onChange={evento => setTesto(evento.target.value)}
        onBlur={() => testo && conferma()}
        onKeyDown={tasto}
        className="h-8 w-16 text-center tabular-nums"
      />
    </div>
  );
}

/** La scritta di un comando accanto alla sua icona: sugli schermi larghi, dove c'è posto. */
function Scritta({ children }: { children: ReactNode }) {
  return <span className="ml-1.5 hidden lg:inline">{children}</span>;
}

interface ControlliZoomProps {
  zoom: number;
  /** Lo zoom massimo: la risoluzione reale dell'immagine, almeno il 200%. */
  massimo: number;
  onZoom: (valore: number) => void;
}

/**
 * Adatta allo spazio, riduci e ingrandisci, con la percentuale. Ingrandisci si ferma alla
 * risoluzione reale dell'immagine della pagina: oltre sgranerebbe.
 */
function ControlliZoom({ zoom, massimo, onZoom }: ControlliZoomProps) {
  const alMassimo = zoom >= massimo - 0.001;
  return (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline-secondary"
        size="sm"
        aria-label="Adatta allo spazio"
        title="Adatta le pagine allo spazio (100%)"
        aria-pressed={zoom === ZOOM_ADATTA}
        onClick={() => onZoom(ZOOM_ADATTA)}
      >
        <Lucide icon="Expand" aria-hidden="true" className="h-4 w-4" />
        <Scritta>Adatta</Scritta>
      </Button>
      <Button
        type="button"
        variant="outline-secondary"
        size="sm"
        aria-label="Riduci"
        title="Riduci (Ctrl + rotella)"
        disabled={zoom <= ZOOM_MINIMO}
        onClick={() => onZoom(zoomVicino(zoom, -1, massimo))}
      >
        <Lucide icon="Minus" aria-hidden="true" className="h-4 w-4" />
      </Button>
      <span aria-live="polite" data-testid="zoom" className="min-w-11 text-center text-xs tabular-nums text-slate-600">
        {formatNumero(Math.round(zoom * 100))}%
      </span>
      <Button
        type="button"
        variant="outline-secondary"
        size="sm"
        aria-label="Ingrandisci"
        title={alMassimo ? "Risoluzione massima dell'immagine" : "Ingrandisci (Ctrl + rotella)"}
        disabled={alMassimo}
        onClick={() => onZoom(zoomVicino(zoom, 1, massimo))}
      >
        <Lucide icon="Plus" aria-hidden="true" className="h-4 w-4" />
      </Button>
    </div>
  );
}

interface RicercaNelVolantinoProps {
  testo: string;
  onTesto: (testo: string) => void;
  /** I box trovati da ricerca e condizioni, in ordine di lettura; null: nessuna ricerca né condizione. */
  risultati: readonly BoxInsight[] | null;
  /** Il risultato a cui si è arrivati con precedente e successivo; -1 nessuno. */
  attuale: number;
  onPassa: (passo: 1 | -1) => void;
}

/**
 * "Cerca prodotto, marca, EAN o codice": quanti box e in quante pagine (anche con le condizioni
 * dell'interrogazione), e i comandi per passare da un box trovato all'altro. Invio porta al
 * successivo, Maiusc+Invio al precedente, Esc cancella la ricerca.
 */
function RicercaNelVolantino({ testo, onTesto, risultati, attuale, onPassa }: RicercaNelVolantinoProps) {
  const quanti = risultati?.length ?? 0;
  const pagine = risultati ? new Set(risultati.map(voce => voce.pagina)).size : 0;
  const tasto = (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === "Enter" && quanti > 0) {
      evento.preventDefault();
      onPassa(evento.shiftKey ? -1 : 1);
    }
    if (evento.key === "Escape" && testo) {
      evento.preventDefault();
      onTesto("");
    }
  };
  const trovato = attuale >= 0 ? risultati?.[attuale] : undefined;
  const cercato = testo.trim();
  const stato =
    risultati === null
      ? ""
      : quanti === 0
        ? cercato
          ? `Nessun box per "${cercato}"`
          : "Nessun box corrisponde"
        : trovato
          ? `${formatNumero(attuale + 1)} di ${formatNumero(quanti)}, pagina ${formatNumero(trovato.pagina ?? 0)}`
          : `${quanti === 1 ? "1 box" : `${formatNumero(quanti)} box`} in ${pagine === 1 ? "1 pagina" : `${formatNumero(pagine)} pagine`}`;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <CampoRicerca
        etichetta="Cerca prodotto, marca, EAN o codice"
        placeholder="Prodotto, marca, EAN o codice..."
        value={testo}
        onChange={onTesto}
        onKeyDown={tasto}
        className="w-full sm:w-64"
      />
      {quanti > 0 && (
        <>
          <IconButton icona="ArrowLeft" etichetta="Box trovato precedente" variante="outline" onClick={() => onPassa(-1)} />
          <IconButton icona="ArrowRight" etichetta="Box trovato successivo" variante="outline" onClick={() => onPassa(1)} />
        </>
      )}
      <span role="status" aria-live="polite" data-testid="esito-ricerca" className="text-xs tabular-nums text-slate-500">
        {stato}
      </span>
    </div>
  );
}

/* ---------- Il volantino ---------- */

/**
 * Il volantino negli insight, da sfogliare come quello stampato: le pagine aperte (la copertina da
 * sola, poi a due a due; una alla volta sugli schermi stretti) con le immagini di Olimpo e sopra i
 * riquadri dei box, sempre nascosti e senza bordi (la pagina resta come stampata): un box si vela
 * del colore del reparto, della meccanica o dello sconto solo al passaggio, aperto nella scheda o
 * trovato dalla ricerca o dall'interrogazione. Sotto l'indice delle pagine; a fianco, richiudibile,
 * l'analisi delle pagine aperte e l'interrogazione dei box; sopra le pagine aperte, "Vai a", la
 * ricerca, lo zoom fino alla risoluzione reale dell'immagine e la lettura a schermo pieno. Un clic
 * (o Invio) su un riquadro apre la scheda del box, e da lì il viaggio del prodotto. Senza PDF le
 * pagine sono bianche.
 */
export function VolantinoSfogliabile(props: VolantinoSfogliabileProps) {
  // Un altro volantino riparte da capo: pagina, box scelto, scheda, zoom e interrogazione
  return <Sfogliabile key={props.idKit} {...props} />;
}

type Pannello = "pagine" | "interroga";

/** Il pannello a fianco delle pagine è aperto, salvo che l'utente l'abbia chiuso (lo ricorda il browser). */
const leggiPannelloAperto = (): boolean => {
  try {
    return localStorage.getItem(CHIAVE_PANNELLO) !== "chiuso";
  } catch {
    return true;
  }
};

const scriviPannelloAperto = (aperto: boolean) => {
  try {
    localStorage.setItem(CHIAVE_PANNELLO, aperto ? "aperto" : "chiuso");
  } catch {
    // Senza storage la scelta vale finché si resta sulla pagina
  }
};

/** Quanti px vale un rem: serve al calcolo dello zoom massimo, come i margini in rem del palco. */
const pixelPerRem = (): number => {
  if (typeof window === "undefined" || typeof getComputedStyle !== "function") return 16;
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
};

const densitaSchermo = (): number => (typeof window !== "undefined" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);

function Sfogliabile({
  idKit,
  pdf,
  box,
  totalePagine,
  configurazione,
  pagina,
  onCambiaPagina,
  idBoxIniziale,
  apriBox: daAprire,
  titolo = "Il volantino",
}: VolantinoSfogliabileProps) {
  const [paginaInterna, setPaginaInterna] = useState(1);
  const [modo, setModo] = useState<ModoColore>("reparto");
  const [selezionato, setSelezionato] = useState<string | null>(null);
  const [schedaAperta, setSchedaAperta] = useState(false);
  const [viaggioAperto, setViaggioAperto] = useState(false);
  const [zoomScelto, setZoomScelto] = useState(ZOOM_ADATTA);
  const [schermoIntero, setSchermoIntero] = useState(false);
  /** Nella lettura a schermo pieno indice e pannello si aprono a richiesta, sopra le pagine. */
  const [indiceInGrande, setIndiceInGrande] = useState(false);
  const [pannelloInGrande, setPannelloInGrande] = useState(false);
  /**
   * Solo il volantino: le pagine stampate senza riquadri, senza ciò che riguarda i box (colori,
   * ricerca, legenda, pannello, scheda). Nella lettura a schermo pieno anche senza barra dei comandi.
   */
  const [soloVolantino, setSoloVolantino] = useState(false);
  const [pannelloAperto, setPannelloAperto] = useState(leggiPannelloAperto);
  const [ricerca, setRicerca] = useState("");
  const [interrogazione, setInterrogazione] = useState<Interrogazione>(INTERROGAZIONE_VUOTA);
  const [pannello, setPannello] = useState<Pannello>("pagine");
  /** Il risultato a cui si è arrivati, per la ricerca e le condizioni di quel momento. */
  const [passaggio, setPassaggio] = useState<{ firma: string; indice: number }>({ firma: "", indice: -1 });
  /** Il box su cui si passa negli elenchi del pannello. */
  const [rilievoElenco, setRilievoElenco] = useState<string | null>(null);
  /**
   * Altezza della pagina rifilata nelle immagini di Olimpo, in pixel: la più bassa vista. Le pagine si aprono
   * a 150 dpi; quando l'utente supera la metà del massimo zoom di quelle (`letturaAlta`, sogliaLetturaAlta)
   * le aperte passano a 300 dpi e, arrivate davvero a 300, il massimo raddoppia: al massimo delle 150 lo zoom
   * prosegue senza fermarsi. Le immagini a 300 dpi pesano circa 35 MB l'una una volta decodificate: non si
   * chiedono finché non servono.
   */
  const [risoluzione, setRisoluzione] = useState<{ pixel: number; alta: boolean } | null>(null);
  const [letturaAlta, setLetturaAlta] = useState(false);
  const [misuraPalco, setMisuraPalco] = useState({ larghezza: 0, altezza: 0 });
  const idPannello = useId();

  const doppia = useDoppiaPagina();
  const controllata = pagina !== undefined;
  const totale = pagineDaSfogliare(totalePagine, box);
  const limita = useCallback((numero: number) => Math.min(totale, Math.max(1, Math.floor(numero) || 1)), [totale]);
  const corrente = limita(controllata ? pagina : paginaInterna);
  const aperta = aperturaDi(corrente, totale, doppia);
  const elencoAperture = useMemo(() => aperture(totale, doppia), [totale, doppia]);
  const precedente = aperturaVicina(corrente, totale, doppia, -1);
  const successiva = aperturaVicina(corrente, totale, doppia, 1);

  const vaiAllaPagina = useCallback(
    (nuova: number) => {
      const numero = limita(nuova);
      if (!controllata) setPaginaInterna(numero);
      onCambiaPagina?.(numero);
    },
    [controllata, limita, onCambiaPagina]
  );
  const gira = (passo: 1 | -1) => {
    const vicina = passo === 1 ? successiva : precedente;
    if (vicina) vaiAllaPagina(vicina.pagine[0]);
  };

  const apriBox = useCallback((voce: BoxInsight) => {
    setSelezionato(voce.id);
    setSchedaAperta(true);
    setViaggioAperto(false);
    // Un box chiesto da fuori (indirizzo, elenco delle referenze) riporta i riquadri
    setSoloVolantino(false);
  }, []);

  // Il box indicato dall'indirizzo: si apre la sua scheda e si va alla sua pagina, una volta sola
  const inizialeAperto = useRef<string | null>(null);
  useEffect(() => {
    if (!idBoxIniziale || inizialeAperto.current === idBoxIniziale) return;
    const trovato = trovaBoxIniziale(box, idBoxIniziale);
    if (!trovato) return;
    inizialeAperto.current = idBoxIniziale;
    apriBox(trovato);
    if (trovato.pagina !== null) vaiAllaPagina(trovato.pagina);
  }, [idBoxIniziale, box, apriBox, vaiAllaPagina]);

  // Il box chiesto da fuori (l'elenco delle referenze): a ogni richiesta, anche dello stesso box
  const voltaAperta = useRef<number | null>(null);
  const idDaAprire = daAprire?.id;
  const voltaDaAprire = daAprire?.volta;
  useEffect(() => {
    if (idDaAprire === undefined || voltaDaAprire === undefined || voltaAperta.current === voltaDaAprire) return;
    voltaAperta.current = voltaDaAprire;
    const trovato = box.find(voce => voce.id === idDaAprire);
    if (!trovato) return;
    apriBox(trovato);
    if (trovato.pagina !== null) vaiAllaPagina(trovato.pagina);
  }, [idDaAprire, voltaDaAprire, box, apriBox, vaiAllaPagina]);

  const perPagina = useMemo(() => boxPerPagina(box), [box]);
  const proporzioneBase = useMemo(() => proporzioneDelVolantino(box), [box]);
  const proporzione = useCallback((numero: number) => proporzioneDellaPagina(box, numero, proporzioneBase), [box, proporzioneBase]);
  const reparti = useMemo(() => coloriReparti(box, configurazione), [box, configurazione]);
  const senzaPosizione = useMemo(() => box.filter(voce => voce.pagina === null || !riquadroBox(voce.geometria)).length, [box]);

  // Lo zoom arriva fino alla risoluzione reale dell'immagine delle pagine aperte, mai sotto il 200%
  const rem = useMemo(pixelPerRem, []);
  const altezzaPagina = altezzaAdattata(misuraPalco.larghezza, misuraPalco.altezza, proporzioneApertura(aperta, proporzione).totale, rem);
  const massimo = zoomMassimo(risoluzione?.pixel ?? null, altezzaPagina, densitaSchermo());
  const zoom = zoomLimitato(zoomScelto, massimo);
  const cambiaZoom = useCallback((valore: number) => setZoomScelto(zoomLimitato(valore, massimo)), [massimo]);
  // Un altro volantino riparte dalle pagine a 150 dpi
  useEffect(() => {
    setLetturaAlta(false);
    setRisoluzione(null);
  }, [pdf?.idOlimpoCloud]);
  // Oltre la metà del massimo zoom delle pagine a 150 dpi, quelle aperte passano a 300 dpi: arrivano prima
  // che servano, e al massimo delle 150 lo zoom prosegue. Finché non sono a 300 il massimo è quello delle 150
  useEffect(() => {
    if (!letturaAlta && risoluzione !== null && zoom > sogliaLetturaAlta(massimo) + 0.001) setLetturaAlta(true);
  }, [letturaAlta, risoluzione, zoom, massimo]);
  const misuraIlPalco = useCallback(
    (larghezza: number, altezza: number) =>
      setMisuraPalco(attuale => (attuale.larghezza === larghezza && attuale.altezza === altezza ? attuale : { larghezza, altezza })),
    []
  );
  const segnaRisoluzione = useCallback(
    (pixel: number, alta: boolean) =>
      setRisoluzione(attuale => {
        if (attuale === null) return { pixel, alta };
        // Arrivata la pagina a 300 dpi il massimo ripartisce da lì; quelle a 150 dpi non lo abbassano più
        if (alta !== attuale.alta) return alta ? { pixel, alta } : attuale;
        return pixel < attuale.pixel ? { pixel, alta } : attuale;
      }),
    []
  );

  const stile = useCallback((voce: BoxInsight): StileRiquadro => stileBox(voce, modo, reparti), [modo, reparti]);
  const voci = useMemo<VoceLegenda[]>(() => legendaModo(modo, box, reparti), [box, modo, reparti]);
  const gruppo = useCallback((voce: BoxInsight): GruppoBox => gruppoBox(voce, modo, reparti), [modo, reparti]);
  const perReparto = useCallback((voce: BoxInsight): GruppoBox => gruppoBox(voce, "reparto", reparti), [reparti]);
  const perMeccanica = useCallback((voce: BoxInsight): GruppoBox => gruppoBox(voce, "meccanica", reparti), [reparti]);

  // Ricerca e interrogazione insieme: i box trovati restano in evidenza e gli altri si attenuano;
  // senza risultati, o senza ricerca né condizioni, i riquadri restano come sono
  const testoCercato = useDeferredValue(ricerca);
  const domanda = useDeferredValue(interrogazione);
  const daTesto = useMemo(() => cercaBox(box, testoCercato), [box, testoCercato]);
  const daDomanda = useMemo(() => interroga(box, domanda), [box, domanda]);
  const risultati = useMemo(() => {
    if (daTesto === null) return daDomanda;
    if (daDomanda === null) return daTesto;
    const risposte = new Set(daDomanda.map(voce => voce.id));
    return daTesto.filter(voce => risposte.has(voce.id)).sort(ordineLettura);
  }, [daTesto, daDomanda]);
  const trovati = useMemo(() => (risultati && risultati.length > 0 ? new Set(risultati.map(voce => voce.id)) : null), [risultati]);
  const trovatiPerPagina = useMemo(() => {
    const conti = new Map<number, number>();
    for (const voce of risultati ?? []) {
      if (voce.pagina !== null) conti.set(voce.pagina, (conti.get(voce.pagina) ?? 0) + 1);
    }
    return conti;
  }, [risultati]);
  const firma = `${testoCercato}\u0000${JSON.stringify(domanda)}`;
  const attuale = risultati && passaggio.firma === firma && passaggio.indice < risultati.length ? passaggio.indice : -1;
  /** La ricerca per cui il volantino è già andato al primo box trovato, da solo o con i comandi. */
  const ricercaPortata = useRef("");
  const passaAlRisultato = (passo: 1 | -1) => {
    if (!risultati || risultati.length === 0) return;
    // Chi passa da un box all'altro con i comandi non viene poi spostato dalla ricerca
    ricercaPortata.current = firma;
    const indice = risultatoVicino(risultati, attuale, passo, corrente);
    setPassaggio({ firma, indice });
    const voce = risultati[indice];
    if (voce.pagina !== null) vaiAllaPagina(voce.pagina);
  };

  // Smesso di scrivere, il volantino va da solo al primo box trovato dalle pagine guardate in
  // avanti e lo mette in rilievo, senza dover premere Invio. Una volta sola per ogni ricerca: poi si
  // passa da un box all'altro con i comandi. Le condizioni dell'interrogazione non spostano le pagine
  const primaPagina = aperta.pagine[0];
  useEffect(() => {
    if (!testoCercato.trim() || !daTesto || !risultati || risultati.length === 0 || ricercaPortata.current === firma) return;
    const attesa = setTimeout(() => {
      ricercaPortata.current = firma;
      const indice = risultatoVicino(risultati, -1, 1, primaPagina);
      setPassaggio({ firma, indice });
      const voce = risultati[indice];
      if (voce.pagina !== null) vaiAllaPagina(voce.pagina);
    }, ATTESA_RICERCA);
    return () => clearTimeout(attesa);
  }, [testoCercato, daTesto, risultati, firma, primaPagina, vaiAllaPagina]);

  // In rilievo il box su cui si passa negli elenchi, altrimenti il risultato raggiunto
  const rilievo = rilievoElenco ?? (attuale >= 0 && risultati ? risultati[attuale].id : null);
  const paginaDelBox = useMemo(() => new Map(box.map(voce => [voce.id, voce.pagina])), [box]);
  // Ogni pagina riceve solo ciò che la riguarda: le altre non si ridisegnano
  const diQuestaPagina = (id: string | null, numero: number): string | null => (id !== null && paginaDelBox.get(id) === numero ? id : null);

  // Le pagine oltre quelle del PDF restano bianche; pagine 0 vuol dire che Olimpo non le ha contate
  const conImmagine = (numero: number): string | null =>
    pdf && pdf.idOlimpoCloud && (pdf.pagine <= 0 || numero <= pdf.pagine) ? pdf.idOlimpoCloud : null;
  const immagineDellaPagina = (numero: number | null): string | null => {
    if (numero === null) return null;
    const idOlimpo = conImmagine(numero);
    // Di base a 150 dpi, come le pagine vicine da preparare; a 300 solo quando serve (immagineAltaDellaPagina)
    return idOlimpo ? urlPaginaMateriale(idOlimpo, numero) : null;
  };
  /** La pagina a 300 dpi, per leggere le scritte dei prodotti: la scheda del box la ritaglia da qui. */
  const immagineDaLeggere = (numero: number | null): string | null => {
    if (numero === null) return null;
    const idOlimpo = conImmagine(numero);
    return idOlimpo ? urlPaginaDaLeggere(idOlimpo, numero) : null;
  };
  /** La pagina aperta a 300 dpi sopra quella di base, solo oltre la soglia di zoom (sogliaLetturaAlta). */
  const immagineAltaDellaPagina = (numero: number): string | null =>
    letturaAlta && aperta.pagine.includes(numero) ? immagineDaLeggere(numero) : null;

  const boxScelto = selezionato ? (box.find(voce => voce.id === selezionato) ?? null) : null;
  /** Il box la cui scheda è aperta: chiusa la scheda, il box torna come gli altri (nascosto). */
  const boxAperto = schedaAperta ? selezionato : null;

  const paginaDisegnata = (numero: number, lato: Lato) => (
    <PaginaConImmagine
      numero={numero}
      lato={lato}
      proporzione={proporzione(numero)}
      immagine={immagineDellaPagina(numero)}
      immagineAlta={immagineAltaDellaPagina(numero)}
      box={perPagina.get(numero) ?? NESSUN_BOX}
      stile={stile}
      selezionato={diQuestaPagina(boxAperto, numero)}
      onSeleziona={apriBox}
      trovati={trovati}
      rilievo={diQuestaPagina(rilievo, numero)}
      senzaRiquadri={soloVolantino}
      onRisoluzione={segnaRisoluzione}
    />
  );

  const daPreparare = pagineDaPreparare(corrente, totale, doppia).flatMap(numero => {
    const url = immagineDellaPagina(numero);
    return url ? [url] : [];
  });

  // Le miniature dell'indice si chiedono a Olimpo già ridotte: pochi KB l'una
  const indice: VoceIndice[] = Array.from({ length: totale }, (_, posto) => {
    const numero = posto + 1;
    const suaProporzione = proporzione(numero);
    const idOlimpo = conImmagine(numero);
    return {
      numero,
      proporzione: suaProporzione,
      box: (perPagina.get(numero) ?? NESSUN_BOX).filter(voce => riquadroBox(voce.geometria)).length,
      immagine: idOlimpo ? urlPaginaMateriale(idOlimpo, numero, misuraMiniatura(suaProporzione)) : null,
      trovati: trovati && !soloVolantino ? (trovatiPerPagina.get(numero) ?? 0) : null,
    };
  });

  const boxAperti = useMemo(() => aperta.pagine.flatMap(numero => perPagina.get(numero) ?? NESSUN_BOX), [aperta.pagine, perPagina]);

  const apriDalPannello = (voce: BoxInsight) => {
    apriBox(voce);
    if (voce.pagina !== null) vaiAllaPagina(voce.pagina);
  };

  const cambiaSoloVolantino = (solo: boolean) => {
    setSoloVolantino(solo);
    // Senza riquadri non c'è un box da mostrare
    if (solo) {
      setSchedaAperta(false);
      setViaggioAperto(false);
    }
  };

  const cambiaPannelloAperto = () => {
    setPannelloAperto(aperto => {
      scriviPannelloAperto(!aperto);
      return !aperto;
    });
  };

  // La lettura a schermo pieno chiede al browser lo schermo pieno dell'intera pagina (come l'icona
  // nell'intestazione), così i tooltip dei box, che si aprono sopra, restano visibili.
  // Se il browser non lo permette la lettura prende tutta la finestra. Uscendo dallo schermo pieno
  // del browser (Esc) si esce anche dalla lettura
  const schermoChiesto = useRef(false);
  const apriSchermoIntero = () => {
    setSchermoIntero(true);
    setIndiceInGrande(false);
    setPannelloInGrande(false);
    const radice = document.documentElement;
    if (document.fullscreenElement || typeof radice.requestFullscreen !== "function") return;
    schermoChiesto.current = true;
    try {
      radice.requestFullscreen().catch(() => {
        schermoChiesto.current = false;
      });
    } catch {
      schermoChiesto.current = false;
    }
  };
  const esciDalloSchermoIntero = useCallback(() => {
    setSchermoIntero(false);
    if (!schermoChiesto.current) return;
    schermoChiesto.current = false;
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") document.exitFullscreen().catch(() => {});
  }, []);
  useEffect(() => {
    if (!schermoIntero) return;
    const cambiato = () => {
      if (document.fullscreenElement || !schermoChiesto.current) return;
      schermoChiesto.current = false;
      setSchermoIntero(false);
    };
    document.addEventListener("fullscreenchange", cambiato);
    return () => document.removeEventListener("fullscreenchange", cambiato);
  }, [schermoIntero]);
  // Lasciando il volantino (un'altra pagina dell'app) si lascia anche lo schermo pieno chiesto qui
  useEffect(
    () => () => {
      if (schermoChiesto.current && document.fullscreenElement && typeof document.exitFullscreen === "function") document.exitFullscreen().catch(() => {});
    },
    []
  );

  const condizioni = condizioniAttive(interrogazione);
  const schede: Array<{ valore: Pannello; etichetta: string }> = [
    { valore: "pagine", etichetta: "Pagine aperte" },
    { valore: "interroga", etichetta: "Interroga" },
  ];

  const laterale = (
    <div className="flex flex-col gap-2">
      <div role="tablist" aria-label="Pannello del volantino" className="flex gap-1 rounded-control bg-slate-100 p-1">
        {schede.map(scheda => {
          const scelta = scheda.valore === pannello;
          return (
            // eslint-disable-next-line no-restricted-syntax -- scheda (role=tab) del pannello laterale con aria-controls: Segmenti è un radiogroup e Tab di Base cambierebbe la struttura del pannello
            <button
              key={scheda.valore}
              type="button"
              role="tab"
              id={`${idPannello}-${scheda.valore}`}
              aria-selected={scelta}
              aria-controls={`${idPannello}-pannello`}
              onClick={() => setPannello(scheda.valore)}
              className={twMerge(
                "flex flex-1 items-center justify-center gap-1.5 rounded-control px-2 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                scelta ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-800"
              )}
            >
              {scheda.etichetta}
              {scheda.valore === "interroga" && condizioni > 0 && (
                <Badge variant="primary" size="sm" className="tabular-nums">
                  {formatNumero(condizioni)}
                </Badge>
              )}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${idPannello}-pannello`} aria-labelledby={`${idPannello}-${pannello}`}>
        {pannello === "pagine" ? (
          <AnalisiPagina
            pagine={aperta.pagine}
            totale={totale}
            box={boxAperti}
            gruppo={gruppo}
            titoloRipartizione={TITOLI_LEGENDA[modo]}
            selezionato={boxAperto}
            trovati={trovati}
            onRilievo={setRilievoElenco}
            onApri={apriBox}
          />
        ) : (
          <div className="rounded-control border border-slate-200 bg-white p-4">
            <InterrogaVolantino
              box={box}
              base={daTesto ?? box}
              interrogazione={interrogazione}
              onCambia={setInterrogazione}
              risultati={risultati}
              perReparto={perReparto}
              perMeccanica={perMeccanica}
              gruppo={gruppo}
              selezionato={boxAperto}
              onRilievo={setRilievoElenco}
              onApri={apriDalPannello}
            />
          </div>
        )}
      </div>
    </div>
  );

  const palco = (inGrande: boolean) => (
    <Palco
      aperta={aperta}
      doppia={doppia}
      totale={totale}
      proporzione={proporzione}
      precedente={precedente}
      successiva={successiva}
      onGira={gira}
      onVai={vaiAllaPagina}
      zoom={zoom}
      massimo={massimo}
      onZoom={cambiaZoom}
      onMisura={misuraIlPalco}
      altezza={inGrande ? ALTEZZA_SCHERMO_INTERO : ALTEZZA_LETTORE}
      icone={ICONE_PALCO}
      pagina={paginaDisegnata}
      daPreparare={daPreparare}
      autoFocus={inGrande}
    />
  );

  const indiceDellePagine = <IndicePagine voci={indice} aperture={elencoAperture} aperta={aperta} onVai={vaiAllaPagina} />;

  const legenda = <Legenda voci={voci} titolo={TITOLI_LEGENDA[modo]} />;

  const lettore = (
    <div className="flex min-w-0 flex-col gap-3 xl:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {palco(false)}
        {/* La legenda subito sotto le pagine, dove si guarda: sotto l'indice restava fuori vista */}
        {!soloVolantino && legenda}
        {indiceDellePagine}
      </div>
      {/* Sugli schermi larghi il pannello è alto quanto palco e indice e scorre da solo; sotto, segue.
          Chiuso, le pagine prendono anche il suo spazio */}
      {pannelloAperto && !soloVolantino && (
        <div id={`${idPannello}-laterale`} className="relative min-w-0 xl:w-96 xl:flex-none">
          <div className="max-h-[36rem] overflow-y-auto overscroll-contain xl:absolute xl:inset-0 xl:max-h-none">{laterale}</div>
        </div>
      )}
    </div>
  );

  const chiudiScheda = () => {
    setSchedaAperta(false);
    setViaggioAperto(false);
  };
  const conScheda = schedaAperta && boxScelto !== null;

  /**
   * Nome del box (o "Viaggio del prodotto") con la pagina sotto, e il comando per chiudere. Marca e
   * formato stanno nella descrizione completa, accanto al prezzo: qui non si ripetono.
   */
  const titoloScheda = (classeTitolo: string) =>
    boxScelto && (
      <div className="flex w-full items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className={twMerge(classeTitolo, "[overflow-wrap:anywhere]")}>{viaggioAperto ? "Viaggio del prodotto" : boxScelto.nome || "Box senza nome"}</h2>
          <p className="text-xs text-slate-500">
            {viaggioAperto ? boxScelto.nome : boxScelto.pagina !== null ? `pagina ${formatNumero(boxScelto.pagina)}` : ""}
          </p>
        </div>
        <IconButton icona="X" etichetta="Chiudi la scheda" variante="outline" onClick={chiudiScheda} />
      </div>
    );

  /**
   * La scheda del box, o il viaggio del prodotto: la stessa nella finestra laterale e nella lettura.
   * Compatta nella colonna stretta della lettura: i dati in una colonna sola, senza parole spezzate.
   */
  const corpoScheda = (compatta: boolean) =>
    boxScelto &&
    (viaggioAperto ? (
      <ViaggioProdotto idKit={idKit} chiave={boxScelto.chiave} onIndietro={() => setViaggioAperto(false)} />
    ) : (
      <SchedaBox
        box={boxScelto}
        totalePagine={totale}
        immaginePagina={immagineDaLeggere(boxScelto.pagina)}
        proporzionePagina={boxScelto.pagina !== null ? proporzione(boxScelto.pagina) : proporzioneBase}
        compatta={compatta}
        datiProdotto={configurazione?.volantino?.scheda?.datiProdotto}
        dettagliTecnici={configurazione?.volantino?.scheda?.dettagliTecnici}
        onViaggio={() => setViaggioAperto(true)}
      />
    ));

  // Nella pagina la scheda si apre in una finestra laterale; nella lettura a schermo pieno sta nella
  // colonna a fianco delle pagine
  const scheda = (
    <Slideover open={conScheda} onClose={chiudiScheda} size="xl">
      <Slideover.Panel>
        {boxScelto && (
          <>
            <Slideover.Title className="py-4">{titoloScheda("title-section")}</Slideover.Title>
            <div className="flex-1 overflow-y-auto p-5">{corpoScheda(false)}</div>
          </>
        )}
      </Slideover.Panel>
    </Slideover>
  );

  const sceltaColore = (
    <div className="flex items-center gap-2">
      <span aria-hidden="true" className="text-xs text-slate-500">
        Colora per
      </span>
      <Segmenti<ModoColore> etichetta="Colora per" opzioni={OPZIONI_COLORE} valore={modo} onChange={setModo} />
    </div>
  );

  // I comandi con la scritta, nello stesso ordine della lettura a schermo pieno: zoom, pannello,
  // solo volantino, schermo intero
  const comandoSoloVolantino = (
    <Button
      type="button"
      variant={soloVolantino ? "secondary" : "outline-secondary"}
      size="sm"
      aria-label="Solo volantino"
      aria-pressed={soloVolantino}
      title={soloVolantino ? "Torna ai riquadri dei box e ai loro comandi" : "Solo le pagine stampate, senza riquadri né comandi dei box"}
      onClick={() => cambiaSoloVolantino(!soloVolantino)}
    >
      <Lucide icon="BookOpen" aria-hidden="true" className="h-4 w-4" />
      <Scritta>Solo volantino</Scritta>
    </Button>
  );

  const barra = (
    <div
      role="toolbar"
      aria-label="Comandi del lettore"
      {...{ [ATTRIBUTO_LETTORE]: "" }}
      className="flex scroll-mt-4 flex-wrap items-center justify-between gap-2 rounded-control border border-slate-200 bg-white px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Navigazione aperta={aperta} totale={totale} indietro={precedente !== null} avanti={successiva !== null} onGira={gira} onVai={vaiAllaPagina} />
        {!soloVolantino && <RicercaNelVolantino testo={ricerca} onTesto={setRicerca} risultati={risultati} attuale={attuale} onPassa={passaAlRisultato} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ControlliZoom zoom={zoom} massimo={massimo} onZoom={cambiaZoom} />
        {!soloVolantino && (
          <Button
            type="button"
            variant="outline-secondary"
            size="sm"
            aria-label="Pannello"
            aria-expanded={pannelloAperto}
            aria-controls={pannelloAperto ? `${idPannello}-laterale` : undefined}
            title={pannelloAperto ? "Chiudi il pannello: le pagine prendono il suo spazio" : "Apri il pannello delle pagine aperte e dell'interrogazione"}
            onClick={cambiaPannelloAperto}
          >
            <Lucide icon={pannelloAperto ? "PanelRightClose" : "PanelRightOpen"} aria-hidden="true" className="h-4 w-4" />
            <Scritta>Pannello</Scritta>
          </Button>
        )}
        {comandoSoloVolantino}
        <Button type="button" variant="outline-secondary" size="sm" aria-label="Schermo intero" title="Leggi a schermo pieno" onClick={apriSchermoIntero}>
          <Lucide icon="Maximize2" aria-hidden="true" className="h-4 w-4" />
          <Scritta>Schermo intero</Scritta>
        </Button>
      </div>
    </div>
  );

  // Nella lettura ogni contenuto ha il suo spazio e niente si accavalla: le pagine al centro, sotto
  // la striscia dell'indice quando è aperta, a destra una colonna con la scheda del box (scegliendo
  // un box) oppure il pannello. Le pagine si adattano allo spazio che resta
  const colonna: "scheda" | "pannello" | null = soloVolantino ? null : conScheda ? "scheda" : pannelloInGrande ? "pannello" : null;
  // In "Solo volantino" a schermo pieno una barra in alto dice dove si è e come tornare ai comandi:
  // compare all'inizio e a ogni movimento del mouse (o tocco), si nasconde dopo qualche secondo
  // fermi, ma non finché il puntatore o il fuoco ci sono sopra
  const [barraSolo, setBarraSolo] = useState(false);
  const attesaBarraSolo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barraSoloTrattenuta = useRef(false);
  const mostraBarraSolo = useCallback(() => {
    setBarraSolo(true);
    if (attesaBarraSolo.current) clearTimeout(attesaBarraSolo.current);
    attesaBarraSolo.current = setTimeout(() => {
      if (!barraSoloTrattenuta.current) setBarraSolo(false);
    }, DURATA_BARRA_SOLO);
  }, []);
  const trattieniBarraSolo = (trattenuta: boolean) => {
    barraSoloTrattenuta.current = trattenuta;
    if (!trattenuta) mostraBarraSolo();
  };
  const leggiSoloVolantino = schermoIntero && soloVolantino;
  useEffect(() => {
    if (leggiSoloVolantino) mostraBarraSolo();
  }, [leggiSoloVolantino, mostraBarraSolo]);
  useEffect(
    () => () => {
      if (attesaBarraSolo.current) clearTimeout(attesaBarraSolo.current);
    },
    []
  );

  const chiudiLettura = () => {
    // Esc nella lettura (quando il browser non ha lo schermo pieno, che Esc chiude da sé) torna
    // prima ai comandi e chiude la scheda, poi esce
    if (soloVolantino) cambiaSoloVolantino(false);
    else if (conScheda) chiudiScheda();
    else esciDalloSchermoIntero();
  };

  const lettura = (
    <DialogHeadless open={schermoIntero} onClose={chiudiLettura} aria-label={titolo} className="relative z-50">
      <DialogPanel
        data-testid="volantino-schermo-intero"
        onPointerMove={soloVolantino ? mostraBarraSolo : undefined}
        onPointerDown={soloVolantino ? mostraBarraSolo : undefined}
        className="fixed inset-0 flex flex-col bg-slate-200"
      >
        {!soloVolantino && (
          <div
            role="toolbar"
            aria-label="Comandi della lettura"
            className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-200 bg-white px-3 py-1.5"
          >
            <DialogTitle className="max-w-[14rem] text-sm font-semibold text-slate-800">
              <TestoTroncato testo={titolo} />
            </DialogTitle>
            <Navigazione aperta={aperta} totale={totale} indietro={precedente !== null} avanti={successiva !== null} onGira={gira} onVai={vaiAllaPagina} />
            <RicercaNelVolantino testo={ricerca} onTesto={setRicerca} risultati={risultati} attuale={attuale} onPassa={passaAlRisultato} />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <ControlliZoom zoom={zoom} massimo={massimo} onZoom={cambiaZoom} />
              <Button
                type="button"
                variant={indiceInGrande ? "secondary" : "outline-secondary"}
                size="sm"
                aria-label="Indice"
                aria-expanded={indiceInGrande}
                title="Indice delle pagine"
                onClick={() => setIndiceInGrande(aperto => !aperto)}
              >
                <Lucide icon="GalleryHorizontal" aria-hidden="true" className="h-4 w-4" />
                <Scritta>Indice</Scritta>
              </Button>
              <Button
                type="button"
                variant={pannelloInGrande ? "secondary" : "outline-secondary"}
                size="sm"
                aria-label="Pannello"
                aria-expanded={pannelloInGrande}
                title="Colori, pagine aperte e interrogazione"
                onClick={() => setPannelloInGrande(aperto => !aperto)}
              >
                <Lucide icon={pannelloInGrande ? "PanelRightClose" : "PanelRightOpen"} aria-hidden="true" className="h-4 w-4" />
                <Scritta>Pannello</Scritta>
              </Button>
              {comandoSoloVolantino}
              <Button type="button" variant="outline-secondary" size="sm" aria-label="Esci dallo schermo intero" title="Esci (Esc)" onClick={esciDalloSchermoIntero}>
                <Lucide icon="Minimize2" aria-hidden="true" className="mr-1.5 h-4 w-4" />
                Esci
              </Button>
            </div>
          </div>
        )}
        <div className="flex min-h-0 flex-1">
          <div data-testid="lettura-pagine" className={twMerge("relative flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-2", soloVolantino && "p-0")}>
            <div className="min-h-0 flex-1">{schermoIntero && palco(true)}</div>
            {/* Solo volantino: una barra in alto con le pagine aperte, le frecce e i comandi con la
                scritta per tornare ai comandi o uscire. Nascosta resta raggiungibile con Tab */}
            {soloVolantino && (
              <div
                role="toolbar"
                aria-label="Solo volantino"
                data-testid="barra-solo-volantino"
                data-visibile={barraSolo ? "si" : "no"}
                onMouseEnter={() => trattieniBarraSolo(true)}
                onMouseLeave={() => trattieniBarraSolo(false)}
                onFocus={() => {
                  barraSoloTrattenuta.current = true;
                  setBarraSolo(true);
                }}
                onBlur={() => trattieniBarraSolo(false)}
                className={twMerge(
                  "absolute left-1/2 top-3 z-20 flex -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-control border border-slate-200 bg-white/95 px-3 py-2 shadow-lg transition-opacity duration-300",
                  barraSolo ? "opacity-100" : "pointer-events-none opacity-0"
                )}
              >
                <IconButton icona="ChevronLeft" etichetta="Gira indietro" variante="outline" disabled={precedente === null} onClick={() => gira(-1)} />
                <span className="min-w-24 text-center text-sm font-semibold tabular-nums text-slate-700">
                  {testoApertura(aperta.pagine)} <span className="font-normal text-slate-500">di {formatNumero(totale)}</span>
                </span>
                <IconButton icona="ChevronRight" etichetta="Gira avanti" variante="outline" disabled={successiva === null} onClick={() => gira(1)} />
                <Button type="button" variant="primary" size="sm" title="Mostra i comandi (Esc)" onClick={() => cambiaSoloVolantino(false)}>
                  <Lucide icon="SlidersHorizontal" aria-hidden="true" className="mr-1.5 h-4 w-4" />
                  Mostra i comandi
                </Button>
                <Button type="button" variant="outline-secondary" size="sm" title="Esci dallo schermo intero" onClick={esciDalloSchermoIntero}>
                  <Lucide icon="Minimize2" aria-hidden="true" className="mr-1.5 h-4 w-4" />
                  Esci dallo schermo intero
                </Button>
              </div>
            )}
            {indiceInGrande && !soloVolantino && (
              <div className="flex-none rounded-control border border-slate-200 bg-white px-2 pt-1">{indiceDellePagine}</div>
            )}
          </div>
          {colonna && (
            <aside
              data-testid="lettura-colonna"
              aria-label={colonna === "scheda" ? "Scheda del box" : "Pannello della lettura"}
              className="flex w-[28rem] max-w-[45%] flex-none flex-col border-l border-slate-200 bg-white"
            >
              {colonna === "scheda" ? (
                <>
                  <div className="flex-none border-b border-slate-200 px-4 py-3">{titoloScheda("text-base font-semibold text-slate-800")}</div>
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{corpoScheda(true)}</div>
                </>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3">
                  {sceltaColore}
                  {legenda}
                  {laterale}
                </div>
              )}
            </aside>
          )}
        </div>
      </DialogPanel>
    </DialogHeadless>
  );

  return (
    <section aria-label={titolo} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="title-card">{titolo}</h3>
          <p className="text-xs text-slate-500">
            {formatNumero(totale)} {totale === 1 ? "pagina" : "pagine"}
          </p>
        </div>
        {!schermoIntero && !soloVolantino && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{sceltaColore}</div>
        )}
      </div>

      {!schermoIntero && (
        <>
          {barra}
          {lettore}
        </>
      )}

      {(!pdf || (senzaPosizione > 0 && !soloVolantino)) && (
        <p className="text-xs text-slate-500">
          {!pdf && "Il PDF del volantino non è disponibile: i box sono disegnati su pagine bianche. "}
          {senzaPosizione > 0 &&
            !soloVolantino &&
            (senzaPosizione === 1 ? "1 box non ha la posizione nella pagina e non è disegnato." : `${formatNumero(senzaPosizione)} box non hanno la posizione nella pagina e non sono disegnati.`)}
        </p>
      )}

      {!schermoIntero && scheda}

      {lettura}
    </section>
  );
}

export default VolantinoSfogliabile;
