import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  altezzaAdattata,
  aperturaDi,
  aperturaVicina,
  pagineDaPreparare,
  paginaNellImmagine,
  proporzioneApertura,
  sogliaLetturaAlta,
  stileImmagine,
  testoApertura,
  ZOOM_ADATTA,
  zoomLimitato,
  zoomMassimo,
  zoomVicino,
  type PaginaNellImmagine,
} from "@/components/Sfogliabile/geometria";
import { usePaginaAltaPronta } from "@/components/Sfogliabile/paginaAlta";
import { Palco, useDoppiaPagina } from "@/components/Sfogliabile/Palco";
import type { GeometriaPagina } from "../../lib/insightVolantino/tipi";
import { testoPrezzo } from "../../lib/sitoWeb/offerte";
import { percorsoImmaginePagina } from "../../lib/sitoWeb/percorsi";
import type { OffertaInPagina, PaginaVolantino } from "../../lib/sitoWeb/tipi";
import { Icona } from "./Icona";
import { Foglio } from "./Foglio";
import { testoPerChi, testoSenzaPrezzo } from "./Prezzo";
import { PULSANTE_ICONA } from "./stile";

/** Su un telefono la pagina prende tutta la larghezza; affiancate, le pagine lasciano il posto alle frecce. */
const MARGINI = { singola: { orizzontale: 1, verticale: 1 }, doppia: { orizzontale: 7, verticale: 1 } };

interface BoxToccabile {
  offerta: OffertaInPagina;
  riquadro: GeometriaPagina;
}

const percento = (parte: number): string => `${parte * 100}%`;

interface PaginaStampataProps {
  numero: number;
  proporzione: number;
  baseImmagini: string;
  /** Le scritte piccole si leggono: si chiede la pagina a 300 dpi, sopra quella di base. */
  alta: boolean;
  box: readonly BoxToccabile[];
  scelta: string | null;
  onOfferta: (id: string) => void;
  /** Quanti pixel e' alta la pagina nell'immagine arrivata: dice fin dove si ingrandisce. */
  onRisoluzione: (pixel: number, alta: boolean) => void;
}

/** Una pagina com'e' stampata, con le offerte da toccare. L'immagine puo' avere l'abbondanza: si taglia fuori. */
function PaginaStampata({ numero, proporzione, baseImmagini, alta, box, scelta, onOfferta, onRisoluzione }: PaginaStampataProps) {
  const [posto, setPosto] = useState<PaginaNellImmagine | null>(null);
  const [postoAlta, setPostoAlta] = useState<PaginaNellImmagine | null>(null);
  const urlAlta = usePaginaAltaPronta(alta ? percorsoImmaginePagina(baseImmagini, numero, "alta") : null);

  const arrivata = ({ naturalWidth, naturalHeight }: HTMLImageElement, eAlta: boolean) => {
    const nuovo = paginaNellImmagine(naturalWidth, naturalHeight, proporzione);
    (eAlta ? setPostoAlta : setPosto)(nuovo);
    if (nuovo) onRisoluzione(naturalHeight * nuovo.h, eAlta);
  };
  const immagine = (src: string, dove: PaginaNellImmagine | null, eAlta: boolean) => (
    <img
      key={src}
      src={src}
      alt=""
      decoding="async"
      draggable={false}
      onLoad={evento => arrivata(evento.currentTarget, eAlta)}
      className={`pointer-events-none absolute max-w-none select-none ${dove ? "" : "invisible"}`}
      style={dove ? stileImmagine(dove) : { left: 0, top: 0, width: "100%", height: "100%" }}
    />
  );

  return (
    <div role="group" aria-label={`Pagina ${numero}`} className="relative h-full overflow-hidden bg-white shadow-card">
      <Foglio numero={numero} />
      {immagine(percorsoImmaginePagina(baseImmagini, numero, "normale"), posto, false)}
      {urlAlta && immagine(urlAlta, postoAlta, true)}
      {box.map(({ offerta, riquadro: { x, y, w, h } }) => (
        <button
          key={`${offerta.id} ${x} ${y}`}
          type="button"
          aria-label={`${offerta.nome}, ${offerta.prezzo !== null ? testoPrezzo(offerta.prezzo, offerta.unita) + testoPerChi(offerta) : (testoSenzaPrezzo(offerta) ?? "senza prezzo")}`}
          onClick={() => onOfferta(offerta.id)}
          className={`absolute cursor-pointer hover:bg-stone-900/10 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-4 focus-visible:outline-stone-900 ${offerta.id === scelta ? "ring-4 ring-inset ring-stone-900/70" : ""}`}
          style={{ left: percento(x), top: percento(y), width: percento(w), height: percento(h) }}
        />
      ))}
    </div>
  );
}

interface SfogliabileSitoProps {
  volantino: PaginaVolantino["volantino"];
  /** Anche quelle fuori dalle loro date: sulla pagina ci sono. */
  offerte: readonly OffertaInPagina[];
  pagina: number;
  onPagina: (pagina: number) => void;
  /** L'offerta aperta per ultima, segnata sulla pagina. */
  scelta: string | null;
  onOfferta: (id: string) => void;
}

/** Il volantino da sfogliare: il palco dell'app con i comandi del sito. */
export function SfogliabileSito({ volantino, offerte, pagina, onPagina, scelta, onOfferta }: SfogliabileSitoProps) {
  const { proporzioni, baseImmagini } = volantino;
  const contenitore = useRef<HTMLDivElement>(null);
  const [zoomScelto, setZoomScelto] = useState(ZOOM_ADATTA);
  const [misura, setMisura] = useState({ larghezza: 0, altezza: 0 });
  const [risoluzione, setRisoluzione] = useState<{ pixel: number; alta: boolean } | null>(null);
  const [alta, setAlta] = useState(false);

  const doppia = useDoppiaPagina();
  const totale = proporzioni.length;
  const aperta = aperturaDi(pagina, totale, doppia);
  const precedente = aperturaVicina(pagina, totale, doppia, -1);
  const successiva = aperturaVicina(pagina, totale, doppia, 1);
  const margini = doppia ? MARGINI.doppia : MARGINI.singola;
  const proporzione = useCallback((numero: number) => proporzioni[numero - 1] ?? proporzioni[0], [proporzioni]);

  const box = useMemo(() => {
    const perPagina = new Map<number, BoxToccabile[]>();
    for (const offerta of offerte) {
      for (const { pagina: numero, riquadro } of offerta.posizioni) {
        if (riquadro) perPagina.set(numero, [...(perPagina.get(numero) ?? []), { offerta, riquadro }]);
      }
    }
    return perPagina;
  }, [offerte]);

  // Si ingrandisce fino alla risoluzione dell'immagine; a meta' strada si chiedono le pagine a 300 dpi
  const altezza = altezzaAdattata(misura.larghezza, misura.altezza, proporzioneApertura(aperta, proporzione).totale, 16, margini);
  const massimo = zoomMassimo(risoluzione?.pixel ?? null, altezza, window.devicePixelRatio);
  const zoom = zoomLimitato(zoomScelto, massimo);
  const cambiaZoom = (valore: number) => setZoomScelto(zoomLimitato(valore, massimo));
  useEffect(() => {
    if (risoluzione && zoom > sogliaLetturaAlta(massimo)) setAlta(true);
  }, [risoluzione, zoom, massimo]);
  const segnaRisoluzione = useCallback(
    (pixel: number, eAlta: boolean) =>
      setRisoluzione(prima => {
        if (!prima || (eAlta && !prima.alta)) return { pixel, alta: eAlta };
        // Fra pagine della stessa resa vale la piu' bassa
        return eAlta === prima.alta && pixel < prima.pixel ? { pixel, alta: eAlta } : prima;
      }),
    []
  );
  const segnaMisura = useCallback((larghezza: number, nuova: number) => {
    setMisura(prima => (prima.larghezza === larghezza && prima.altezza === nuova ? prima : { larghezza, altezza: nuova }));
  }, []);

  // Le frecce della tastiera girano subito, senza dover prima toccare le pagine
  useEffect(() => contenitore.current?.querySelector<HTMLElement>('[role="region"]')?.focus(), []);

  const gira = (passo: 1 | -1) => {
    const vicina = passo === 1 ? successiva : precedente;
    if (vicina) onPagina(vicina.pagine[0]);
  };

  return (
    <div ref={contenitore} className="flex h-full flex-col">
      <div className="min-h-0 flex-1 px-2 pt-2">
        <Palco
          aperta={aperta}
          doppia={doppia}
          totale={totale}
          proporzione={proporzione}
          precedente={precedente}
          successiva={successiva}
          onGira={gira}
          onVai={onPagina}
          zoom={zoom}
          massimo={massimo}
          onZoom={cambiaZoom}
          onMisura={segnaMisura}
          altezza="h-full min-h-0"
          icone={{ indietro: <Icona nome="indietro" />, avanti: <Icona nome="avanti" /> }}
          margini={margini}
          daPreparare={pagineDaPreparare(pagina, totale, doppia).map(numero => percorsoImmaginePagina(baseImmagini, numero, "normale"))}
          pagina={numero => (
            <PaginaStampata
              key={numero}
              numero={numero}
              proporzione={proporzione(numero)}
              baseImmagini={baseImmagini}
              alta={alta && aperta.pagine.includes(numero)}
              box={box.get(numero) ?? []}
              scelta={scelta}
              onOfferta={onOfferta}
              onRisoluzione={segnaRisoluzione}
            />
          )}
        />
      </div>
      <div role="group" aria-label="Comandi del volantino" className="flex items-center justify-between gap-2 p-2 sm:justify-center sm:gap-8">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Pagina precedente" disabled={!precedente} onClick={() => gira(-1)} className={PULSANTE_ICONA}>
            <Icona nome="indietro" />
          </button>
          <span className="min-w-24 text-center text-sm">
            {testoApertura(aperta.pagine)}
            <span className="block text-stone-600">di {totale}</span>
          </span>
          <button type="button" aria-label="Pagina successiva" disabled={!successiva} onClick={() => gira(1)} className={PULSANTE_ICONA}>
            <Icona nome="avanti" />
          </button>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="Riduci" disabled={zoom <= ZOOM_ADATTA} onClick={() => cambiaZoom(zoomVicino(zoom, -1, massimo))} className={PULSANTE_ICONA}>
            <Icona nome="riduci" />
          </button>
          <button type="button" aria-label="Ingrandisci" disabled={zoom >= massimo} onClick={() => cambiaZoom(zoomVicino(zoom, 1, massimo))} className={PULSANTE_ICONA}>
            <Icona nome="ingrandisci" />
          </button>
        </div>
      </div>
    </div>
  );
}
