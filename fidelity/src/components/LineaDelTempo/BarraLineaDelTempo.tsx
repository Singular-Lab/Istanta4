import BarraFiltri from "@/components/Base/BarraFiltri";
import Button from "@/components/Base/Button";
import CampoRicerca from "@/components/Base/CampoRicerca";
import { CampoData } from "@/components/Base/Data";
import { FormSelect, FormSwitch } from "@/components/Base/Form";
import Segmenti from "@/components/Base/Segmenti";
import Lucide from "@/components/Base/Lucide";
import { isoData, msOggi } from "@/components/Grafici";
import { useParametriUrl, type ModificheParametri } from "@/hooks/useParametriUrl";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { PeriodoCalendario } from "../../../lib/consultazione/calendarioPromo";
import {
  conFiltri,
  ETICHETTA_TIPO_MATERIALE,
  statoDaParametri,
  type OpzioneFiltro,
  type StatoLineaDelTempo,
  type TipoMateriale,
} from "../../../lib/pianificazione/filtri";
import {
  alleggerisci,
  anniTra,
  inquadraturaDaParametri,
  inquadraturaIniziale,
  inquadraturaSu,
  interpolaInquadratura,
  limitaZoom,
  LIVELLI_ZOOM,
  livelloDelZoom,
  parametriDaInquadratura,
  periodoVisibile,
  zoomAttorno,
  type Inquadratura,
  type LivelloZoom,
} from "../../../lib/pianificazione/vistaContinua";
import { DURATA_MOVIMENTO_MS, movimentoRidotto } from "./movimento";

export interface StatoPaginaLineaDelTempo extends StatoLineaDelTempo {
  oggi: string;
  aggiorna: (modifiche: ModificheParametri) => void;
}

/** Filtri, ricorrenze e note della pagina, letti e scritti nell'indirizzo. */
export function useStatoLineaDelTempo(): StatoPaginaLineaDelTempo {
  const [parametri, aggiorna] = useParametriUrl();
  const oggi = isoData(msOggi());
  return { ...statoDaParametri(parametri), oggi, aggiorna };
}

/** Larghezza della traccia prima di misurarla: quella di uno schermo comune, per non caricare due volte. */
const LARGHEZZA_PRIMA_DELLA_MISURA = 960;
/** Attesa prima di scrivere posizione e zoom nell'indirizzo, per non riscriverlo a ogni pixel. */
const ATTESA_INDIRIZZO_MS = 300;

/** Un cambio d'inquadratura: quella nuova, o come calcolarla da quella attuale (o da dove sta andando). */
export type CambioInquadratura = Inquadratura | ((attuale: Inquadratura) => Inquadratura);

export interface InquadraturaPagina {
  inquadratura: Inquadratura;
  /**
   * Con `animata` ci arriva con un movimento breve; senza, subito (rotella, trascinamento). Con
   * `segui` è un salto (Oggi, Vai al giorno, il navigatore): l'elenco si porta poi sulla prima riga in vista.
   */
  cambia: (cambio: CambioInquadratura, animata?: boolean, segui?: boolean) => void;
  /** Da passare alla linea del tempo: la larghezza misurata della traccia. */
  misura: (larghezza: number) => void;
  larghezza: number;
  /** I giorni almeno in parte visibili. */
  visibile: PeriodoCalendario;
  /**
   * Gli anni interi toccati dal visibile (uno o due, quelli scritti dal navigatore): le righe sono le
   * promozioni di questi anni, chieste un anno per volta.
   */
  anni: PeriodoCalendario[];
  /** Dal primo giorno del primo anno all'ultimo giorno dell'ultimo. */
  caricato: PeriodoCalendario;
  /** Quanti salti ci sono stati: a ogni nuovo salto l'elenco si porta sulla prima riga in vista. */
  segui: number;
  vaiA: (giorno: string) => void;
  zoomA: (pixelGiorno: number) => void;
  livello: LivelloZoom | null;
}

/**
 * Posizione e zoom della linea del tempo: dall'indirizzo all'apertura (o oggi a un quinto della
 * larghezza, alla scala Mesi), poi nello stato della pagina, e di nuovo nell'indirizzo poco dopo
 * ogni cambio. Oggi, i livelli di zoom, le frecce e il navigatore ci arrivano con un movimento breve
 * (subito, se il sistema chiede meno movimento). Il periodo da caricare è l'anno al centro del
 * visibile, durante un movimento di quello d'arrivo: le righe cambiano solo cambiando anno.
 */
export function useInquadratura(oggi: string): InquadraturaPagina {
  const [parametri, aggiorna] = useParametriUrl();
  const [scritta] = useState(() => inquadraturaDaParametri(parametri));
  const [larghezza, setLarghezza] = useState(LARGHEZZA_PRIMA_DELLA_MISURA);
  const [inquadratura, setInquadratura] = useState(() => inquadraturaIniziale(scritta, oggi, LARGHEZZA_PRIMA_DELLA_MISURA));
  // Dove sta andando il movimento in corso; null da fermi
  const [destinazione, setDestinazione] = useState<Inquadratura | null>(null);
  const [segui, setSegui] = useState(0);
  // Finché l'utente non la tocca (e l'indirizzo non la dice), la prima misura rimette oggi al suo posto
  const toccata = useRef(Boolean(scritta.inizio));
  const attuale = useRef({ inquadratura, destinazione, larghezza });
  attuale.current = { inquadratura, destinazione, larghezza };
  const fotogramma = useRef<number | null>(null);

  const fermaMovimento = useCallback(() => {
    if (fotogramma.current !== null) cancelAnimationFrame(fotogramma.current);
    fotogramma.current = null;
  }, []);
  useEffect(() => fermaMovimento, [fermaMovimento]);

  const misura = useCallback(
    (nuova: number) => {
      setLarghezza(nuova);
      if (!toccata.current) setInquadratura(inquadraturaIniziale(scritta, oggi, nuova));
      else setInquadratura(corrente => ({ ...corrente, pixelGiorno: limitaZoom(corrente.pixelGiorno, nuova) }));
    },
    [scritta, oggi]
  );

  const cambia = useCallback(
    (cambio: CambioInquadratura, animata = false, salto = false) => {
      toccata.current = true;
      if (salto) setSegui(numero => numero + 1);
      const { inquadratura: mostrata, destinazione: verso, larghezza: largo } = attuale.current;
      fermaMovimento();
      // Un movimento animato parte da dove stava andando il precedente: premere due volte una freccia fa due passi
      const nuova = typeof cambio === "function" ? cambio(animata ? (verso ?? mostrata) : mostrata) : cambio;
      if (!animata || movimentoRidotto()) {
        setDestinazione(null);
        setInquadratura(nuova);
        return;
      }
      const partenza = performance.now();
      setDestinazione(nuova);
      const passo = (ora: number) => {
        const t = Math.min(1, (ora - partenza) / DURATA_MOVIMENTO_MS);
        setInquadratura(interpolaInquadratura(mostrata, nuova, alleggerisci(t), largo));
        if (t < 1) fotogramma.current = requestAnimationFrame(passo);
        else {
          fotogramma.current = null;
          setDestinazione(null);
        }
      };
      fotogramma.current = requestAnimationFrame(passo);
    },
    [fermaMovimento]
  );

  useEffect(() => {
    if (!toccata.current || destinazione) return;
    const attesa = setTimeout(() => aggiorna(parametriDaInquadratura(inquadratura)), ATTESA_INDIRIZZO_MS);
    return () => clearTimeout(attesa);
  }, [inquadratura, destinazione, aggiorna]);

  const visibile = periodoVisibile(inquadratura, larghezza);
  const daMostrare = destinazione ? periodoVisibile(destinazione, larghezza) : visibile;
  const primoAnno = Number(daMostrare.dal.slice(0, 4));
  const ultimoAnno = Number(daMostrare.al.slice(0, 4));
  const anni = useMemo(() => anniTra(primoAnno, ultimoAnno), [primoAnno, ultimoAnno]);
  const caricato = useMemo(() => ({ dal: `${primoAnno}-01-01`, al: `${ultimoAnno}-12-31` }), [primoAnno, ultimoAnno]);

  return {
    inquadratura,
    cambia,
    misura,
    larghezza,
    visibile,
    anni,
    caricato,
    segui,
    vaiA: giorno => cambia(corrente => inquadraturaSu(giorno, larghezza, corrente.pixelGiorno), true, true),
    zoomA: pixelGiorno => cambia(corrente => zoomAttorno(corrente, pixelGiorno, larghezza / 2, larghezza), true),
    livello: livelloDelZoom((destinazione ?? inquadratura).pixelGiorno),
  };
}

interface ComandiProps {
  oggi: string;
  vista: InquadraturaPagina;
}

/**
 * I comandi della linea del tempo, per le azioni della pagina: Oggi, i livelli di zoom pronti e un
 * giorno da raggiungere col calendario di Fidelity.
 */
export function ComandiLineaDelTempo({ oggi, vista }: ComandiProps) {
  const idVaiA = useId();
  const [giorno, setGiorno] = useState("");
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button type="button" variant="outline-secondary" size="sm" onClick={() => vista.vaiA(oggi)}>
        Oggi
      </Button>
      <Segmenti
        etichetta="Zoom"
        opzioni={LIVELLI_ZOOM.map(({ valore, etichetta }) => ({ valore, etichetta }))}
        valore={vista.livello ?? ""}
        onChange={scelto => {
          const livello = LIVELLI_ZOOM.find(voce => voce.valore === scelto);
          if (livello) vista.zoomA(livello.pixelGiorno);
        }}
        className="text-xs"
      />
      <label htmlFor={idVaiA} className="sr-only">
        Vai al giorno
      </label>
      <CampoData
        id={idVaiA}
        formInputSize="sm"
        className="w-40"
        placeholder="Vai al giorno"
        value={giorno}
        onChange={scelto => {
          setGiorno(scelto);
          if (scelto) vista.vaiA(scelto);
        }}
      />
    </div>
  );
}

interface FiltriProps {
  stato: StatoPaginaLineaDelTempo;
  opzioni: { canali: OpzioneFiltro[]; aree: OpzioneFiltro[]; tipi: TipoMateriale[] };
  /** Cosa cerca la ricerca, per il segnaposto: "Cerca una promozione...". */
  segnapostoRicerca: string;
}

/** Un valore scelto che il periodo non offre più resta nella tendina, per poterlo vedere e togliere. */
const conScelto = (opzioni: OpzioneFiltro[], scelto: string, nome: string): OpzioneFiltro[] =>
  scelto && !opzioni.some(opzione => opzione.id === scelto) ? [{ id: scelto, nome }, ...opzioni] : opzioni;

/** La riga dei filtri sopra la linea del tempo: ricerca per nome, canale, area, tipo, ricorrenze e note. */
export function FiltriLineaDelTempo({ stato, opzioni, segnapostoRicerca }: FiltriProps) {
  const { filtri, ricorrenze, note, aggiorna } = stato;
  const idRicorrenze = useId();
  const idNote = useId();
  const canali = useMemo(() => conScelto(opzioni.canali, filtri.canale, "Canale non presente nel periodo"), [opzioni.canali, filtri.canale]);
  const aree = useMemo(() => conScelto(opzioni.aree, filtri.area, "Area non presente nel periodo"), [opzioni.aree, filtri.area]);
  const tipi = filtri.tipo && !opzioni.tipi.includes(filtri.tipo) ? [filtri.tipo, ...opzioni.tipi] : opzioni.tipi;

  return (
    <BarraFiltri
      destra={
        <>
          <FormSwitch className="mr-1">
            <FormSwitch.Input id={idRicorrenze} type="checkbox" checked={ricorrenze} onChange={evento => aggiorna({ ricorrenze: evento.target.checked ? null : "no" })} />
            <FormSwitch.Label htmlFor={idRicorrenze} className="text-sm">
              Ricorrenze
            </FormSwitch.Label>
          </FormSwitch>
          <FormSwitch className="mr-1">
            <FormSwitch.Input id={idNote} type="checkbox" checked={note} onChange={evento => aggiorna({ note: evento.target.checked ? null : "no" })} />
            <FormSwitch.Label htmlFor={idNote} className="text-sm">
              Note
            </FormSwitch.Label>
          </FormSwitch>
          {conFiltri(filtri) && (
            <Button type="button" variant="outline-secondary" size="sm" onClick={() => aggiorna({ canale: null, area: null, tipo: null, cerca: null })}>
              <Lucide icon="X" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Azzera filtri
            </Button>
          )}
        </>
      }
    >
      <CampoRicerca etichetta={segnapostoRicerca} placeholder={segnapostoRicerca} value={filtri.cerca} onChange={valore => aggiorna({ cerca: valore })} className="sm:w-56" />
      <FormSelect formSelectSize="sm" aria-label="Canale" value={filtri.canale} onChange={evento => aggiorna({ canale: evento.target.value })} className="sm:w-44">
        <option value="">Tutti i canali</option>
        {canali.map(canale => (
          <option key={canale.id} value={canale.id}>
            {canale.nome}
          </option>
        ))}
      </FormSelect>
      <FormSelect formSelectSize="sm" aria-label="Area" value={filtri.area} onChange={evento => aggiorna({ area: evento.target.value })} className="sm:w-44">
        <option value="">Tutte le aree</option>
        {aree.map(area => (
          <option key={area.id} value={area.id}>
            {area.nome}
          </option>
        ))}
      </FormSelect>
      <FormSelect formSelectSize="sm" aria-label="Tipo di materiale" value={filtri.tipo} onChange={evento => aggiorna({ tipo: evento.target.value })} className="sm:w-40">
        <option value="">Volantini e POP</option>
        {tipi.map(tipo => (
          <option key={tipo} value={tipo}>
            {ETICHETTA_TIPO_MATERIALE[tipo]}
          </option>
        ))}
      </FormSelect>
    </BarraFiltri>
  );
}
