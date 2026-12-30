import { memo, type ReactNode } from "react";
import { percorsoFoto, percorsoRitaglio } from "../../lib/sitoWeb/percorsi";
import type { OffertaInPagina } from "../../lib/sitoWeb/tipi";
import type { FormaPagina } from "../../lib/sitoWeb/veste/tipi";
import { Icona } from "./Icona";
import { Barrato, isScontoGigante, Prezzo, Sconto, testoDettagli, testoSconto, testoSenzaPrezzo, testoValidita } from "./Prezzo";
import { volantiniNellaFrase } from "./Quando";
import { CIFRE, CONTORNO_BIANCO, FONDO_MARCHIO, FONDO_TINTA, FONDO_VELO, FUOCO, RAGGIO_SCHEDA, TESTO_PREZZO } from "./stile";
import { ancoraOfferta, clicSemplice } from "./vista";

/** Quello che i cartellini fanno e sanno, uguale per tutti: un oggetto solo, che cambia solo con la lista. */
export interface ContestoOfferte {
  baseImmagini: string;
  /** La forma della pagina: dice come si mostra uno sconto. */
  forma: FormaPagina;
  /** Gli id nella lista della spesa. */
  inLista: ReadonlySet<string>;
  onApri: (id: string) => void;
  onLista: (offerta: OffertaInPagina) => void;
}

/**
 * Come si presenta un'offerta. Le prime cinque sono schede bianche, una per meccanica; le altre stanno sulla
 * tinta del capitolo: `alta` con la foto accanto al testo, `libera` senza riquadro, `vetrina` su un disco.
 */
export type Variante = "base" | "coppia" | "percentuale" | "sottocosto" | "grande" | "alta" | "libera" | "vetrina";

/** Da qui in su lo sconto si scrive grande anche fuori dalle promozioni a percentuale. */
const SCONTO_FORTE = 30;

/** La scheda bianca giusta per la meccanica. */
export function varianteDi({ prezzoIncerto, etichettaMeccanica, sottocosto, sconto }: OffertaInPagina, forma: FormaPagina): Variante {
  if (prezzoIncerto || etichettaMeccanica !== null) return "coppia";
  if (sottocosto) return "sottocosto";
  if (sconto !== null && isScontoGigante(sconto) && (forma === "percentuale" || sconto >= SCONTO_FORTE)) return "percentuale";
  return "base";
}

// ─── Pezzi ──────────────────────────────────────────────────────────

/** L'immagine di un'offerta: con un prezzo che non si puo' scrivere, il box stampato che lo mostra. */
export const immagineDi = ({ id, foto, haRitaglio, prezzoIncerto }: OffertaInPagina, base: string, grande: boolean): string | null => {
  if (haRitaglio && (prezzoIncerto || foto.length === 0)) return percorsoRitaglio(base, id, grande ? "grande" : "piccolo");
  return foto.length > 0 ? percorsoFoto(foto[0], grande ? 640 : 320) : null;
};

interface FotoProps {
  src: string | null;
  /** L'altezza, sempre fissa: lo spazio c'e' prima che la foto arrivi, qualunque proporzione abbia. */
  className: string;
  /** Dove poggia la foto nel suo spazio. */
  posto?: string;
  subito?: boolean;
}

/** Quasi tutte le foto sono scontornate e stanno su ogni fondo; una con il fondo bianco sembra una scheda, con gli angoli tondi. */
export function Foto({ src, className, posto = "inset-0 m-auto", subito = false }: FotoProps) {
  return (
    <span className={`relative block flex-none ${className}`}>
      {src && (
        <img
          src={src}
          alt=""
          loading={subito ? undefined : "lazy"}
          decoding="async"
          className={`absolute h-auto max-h-full w-auto max-w-full rounded-lg motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-[1.03] ${posto}`}
        />
      )}
    </span>
  );
}

// L'interlinea e' ripetuta: a ogni misura dello schermo le grandezze di Tailwind ne portano una loro
const NOME = `break-words font-bold uppercase tracking-normal leading-[1.04] sm:leading-[1.04] lg:leading-[1.04] xl:leading-[1.04] ${CIFRE}`;
const DETTAGLI = `break-words font-medium leading-tight sm:leading-tight ${CIFRE}`;

interface NomeProps {
  offerta: OffertaInPagina;
  onApri: (id: string) => void;
  /** La grandezza del nome. */
  className: string;
  dettagli?: string;
}

/** Il nome apre la scheda dell'offerta, e con lui tutto il cartellino. */
export function Nome({ offerta, onApri, className, dettagli = "text-stone-600" }: NomeProps) {
  const testo = testoDettagli(offerta);
  return (
    <div>
      <h3 className={`${NOME} ${className}`}>
        <a
          href={`#${ancoraOfferta(offerta.id)}`}
          onClick={evento => {
            if (!clicSemplice(evento)) return;
            evento.preventDefault();
            onApri(offerta.id);
          }}
          className={`after:absolute after:inset-0 ${FUOCO}`}
        >
          {offerta.nome}
        </a>
      </h3>
      {testo && <p className={`mt-0.5 text-sm sm:text-base ${DETTAGLI} ${dettagli}`}>{testo}</p>}
      {offerta.nota && <p className={`mt-1 text-base ${DETTAGLI} !font-bold`}>{offerta.nota}</p>}
    </div>
  );
}

/** I pezzi disponibili di un sottocosto vanno detti sempre, e in vista. */
const isDisponibilita = (condizione: string): boolean => /pezzi\s+disponibil/i.test(condizione);

const PASTIGLIA = `w-max max-w-full rounded-sm px-2 pb-1 pt-1.5 text-sm font-bold uppercase leading-none ${CIFRE}`;

/** I due colori della tinta scambiati: stacca su qualunque tinta, con lo stesso contrasto. */
const FONDO_INVERSO = "bg-[color:var(--sito-su-tinta)] text-[color:var(--sito-tinta)] ring-1 ring-current";

/** Quello che cambia chi puo' avere il prezzo, prima del prezzo. */
function Etichette({ offerta: { conCarta, punti }, suTinta }: { offerta: OffertaInPagina; suTinta: boolean }) {
  if (!conCarta && punti === null) return null;
  return (
    <div className="flex w-full flex-wrap gap-1">
      {conCarta && <p className={`${PASTIGLIA} ${suTinta ? FONDO_INVERSO : FONDO_MARCHIO}`}>Con la carta</p>}
      {punti !== null && <p className={`${PASTIGLIA} ${suTinta ? FONDO_INVERSO : "bg-stone-900 text-white"}`}>Punti: {punti}</p>}
    </div>
  );
}

/** Le condizioni stampate, sotto il prezzo. */
function Postille({ offerta, className = "text-stone-600" }: { offerta: OffertaInPagina; className?: string }) {
  const { prezzoAlKg, condizioni, sottocosto, ancheIn } = offerta;
  const righe = [
    prezzoAlKg,
    ...condizioni.filter(condizione => !(sottocosto && isDisponibilita(condizione))),
    testoValidita(offerta),
    ancheIn.length > 0 ? `Anche${volantiniNellaFrase(ancheIn).map(({ prima, nome }) => prima + nome).join("")}` : null,
  ].filter((riga): riga is string => Boolean(riga));
  if (righe.length === 0) return null;
  return (
    <div className={`mt-2 text-sm ${DETTAGLI} ${className}`}>
      {righe.map(riga => (
        <p key={riga}>{riga}</p>
      ))}
    </div>
  );
}

const isScontata = ({ barrato, sconto, sottocosto }: OffertaInPagina): boolean => barrato !== null || sconto !== null || sottocosto;

interface ImportoProps {
  offerta: OffertaInPagina;
  /** La grandezza delle cifre. */
  misura: string;
  /** Il colore di un prezzo scontato; gli altri prendono quello del testo. */
  colore?: string;
  /** Sulla tinta del capitolo o dell'apertura: tutto nel colore che ci si legge. */
  suTinta?: boolean;
  /** Lo sconto accanto al prezzo: no dove e' gia' scritto grande. */
  conSconto?: boolean;
}

/** Prezzo, barrato e sconto su una riga. L'etto ha un fondo pieno: non si scambia per il prezzo al pezzo. */
export function Importo({ offerta, misura, colore = TESTO_PREZZO, suTinta = false, conSconto = true }: ImportoProps) {
  const { prezzo, unita, barrato } = offerta;
  const sconto = conSconto ? testoSconto(offerta.sconto) : null;
  const senzaPrezzo = testoSenzaPrezzo(offerta);
  const tinta = !suTinta && isScontata(offerta) ? colore : "";
  return (
    <div className="flex flex-wrap items-end gap-x-2.5 gap-y-1.5">
      <Etichette offerta={offerta} suTinta={suTinta} />
      {prezzo !== null && (
        <Prezzo
          prezzo={prezzo}
          unita={unita}
          className={`${misura} ${unita === "etto" ? `px-2.5 pb-2 pt-1 ${suTinta ? FONDO_INVERSO : "bg-[color:var(--sito-prezzo)] text-[color:var(--sito-su-prezzo)]"}` : tinta}`}
        />
      )}
      {prezzo === null && senzaPrezzo && <p className={`text-lg font-bold leading-none ${CIFRE}`}>{senzaPrezzo}</p>}
      {(barrato !== null || sconto !== null) && (
        <div className="flex flex-col gap-1">
          {barrato !== null && <Barrato barrato={barrato} unita={unita} className={`text-base decoration-2 sm:text-lg sm:leading-none ${suTinta ? "" : "opacity-80"}`} />}
          {sconto !== null && <p className={`text-base font-bold leading-none sm:text-lg sm:leading-none ${CIFRE} ${tinta}`}>{sconto}</p>}
        </div>
      )}
    </div>
  );
}

// ─── Il corpo, per variante ─────────────────────────────────────────

interface CorpoProps {
  offerta: OffertaInPagina;
  baseImmagini: string;
  onApri: (id: string) => void;
}

const SCHEDA = "bg-white text-stone-900";
const NOME_BASE = "line-clamp-4 text-lg sm:text-xl";
const FOTO_BASE = "h-32 w-full sm:h-48";
const PREZZO_BASE = "text-5xl sm:text-6xl";

function Base({ offerta, baseImmagini, onApri }: CorpoProps) {
  return (
    <>
      <Foto src={immagineDi(offerta, baseImmagini, false)} className={FOTO_BASE} />
      <div className="mt-3">
        <Nome offerta={offerta} onApri={onApri} className={NOME_BASE} />
      </div>
      <div className="mt-auto pt-3">
        <Importo offerta={offerta} misura={PREZZO_BASE} />
        <Postille offerta={offerta} />
      </div>
    </>
  );
}

function Percentuale({ offerta, baseImmagini, onApri }: CorpoProps) {
  const sconto = testoSconto(offerta.sconto);
  return (
    <>
      <Foto src={immagineDi(offerta, baseImmagini, false)} className={FOTO_BASE} />
      {sconto !== null && (
        <Sconto
          testo={sconto}
          className={`relative -mt-6 text-[length:min(4.5rem,18vw)] sm:-mt-7 sm:text-8xl ${CONTORNO_BIANCO} ${TESTO_PREZZO}`}
        />
      )}
      <div className="mt-3">
        <Nome offerta={offerta} onApri={onApri} className={NOME_BASE} />
      </div>
      <div className="mt-auto pt-3">
        <Importo offerta={offerta} misura="text-4xl sm:text-5xl" colore="" conSconto={false} />
        <Postille offerta={offerta} />
      </div>
    </>
  );
}

function Sottocosto({ offerta, baseImmagini, onApri }: CorpoProps) {
  const disponibilita = offerta.condizioni.find(isDisponibilita);
  return (
    <>
      {disponibilita && (
        <p className={`-ml-3 -mt-3 mb-2 w-max max-w-[calc(100%-2.5rem)] px-2 pb-1 pt-1.5 text-xs font-bold uppercase leading-none sm:-ml-4 sm:-mt-4 sm:text-sm sm:leading-none ${CIFRE} ${FONDO_TINTA}`}>
          {disponibilita}
        </p>
      )}
      <Foto src={immagineDi(offerta, baseImmagini, false)} className="h-32 w-full sm:h-44" />
      <div className="mt-3">
        <Nome offerta={offerta} onApri={onApri} className={NOME_BASE} />
      </div>
      <div className="mt-auto pt-3">
        <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-2">
          <p className={`text-base font-bold uppercase leading-[.86] sm:text-xl sm:leading-[.86] ${CIFRE} ${TESTO_PREZZO}`}>
            Sotto <br />
            costo
          </p>
          <Importo offerta={offerta} misura={PREZZO_BASE} />
        </div>
        <Postille offerta={offerta} />
      </div>
    </>
  );
}

/** Il prezzo da solo non basta (2x1, secondo pezzo): il box stampato lo mostra, la fascia dice la meccanica. */
function Coppia({ offerta, baseImmagini, onApri }: CorpoProps) {
  const { etichettaMeccanica, prezzoIncerto, prezzo, sconto } = offerta;
  const etichetta = etichettaMeccanica ?? testoSconto(sconto);
  // "2x1" si scrive gigante; "50% sul secondo pezzo" non ci starebbe
  const corta = etichettaMeccanica !== null ? etichettaMeccanica.length <= 5 : sconto !== null && isScontoGigante(sconto);
  return (
    <>
      <Foto src={immagineDi(offerta, baseImmagini, false)} className="h-40 w-full sm:h-56" />
      <div className="my-3">
        <Nome offerta={offerta} onApri={onApri} className={NOME_BASE} />
        {prezzo !== null && (
          <div className="mt-3">
            <Importo offerta={offerta} misura={PREZZO_BASE} conSconto={false} />
          </div>
        )}
        <Postille offerta={offerta} />
      </div>
      <div className={`-mx-3 -mb-3 mt-auto flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 sm:-mx-4 sm:-mb-4 sm:px-4 ${CIFRE} ${etichetta ? FONDO_TINTA : FONDO_VELO}`}>
        {etichetta && <p className={`font-bold leading-[.9] sm:leading-[.9] ${corta ? "text-5xl sm:text-6xl" : "text-xl uppercase sm:text-2xl"}`}>{etichetta}</p>}
        {prezzoIncerto && <p className="max-w-28 text-sm font-bold leading-none">{testoSenzaPrezzo({ ...offerta, etichettaMeccanica: null })}</p>}
      </div>
    </>
  );
}

function Grande({ offerta, baseImmagini, onApri }: CorpoProps) {
  return (
    <>
      <Foto src={immagineDi(offerta, baseImmagini, true)} className="my-3 min-h-44 w-1/2 sm:my-5 sm:min-h-64" posto="inset-0 m-auto px-2 sm:px-4" />
      <div className="flex min-w-0 flex-1 flex-col bg-[color:var(--sito-velo-chiaro)] p-3 sm:p-5">
        <Nome offerta={offerta} onApri={onApri} className="line-clamp-5 text-xl lg:text-2xl" dettagli="text-stone-700" />
        <div className="mt-auto pt-4">
          <Importo offerta={offerta} misura="text-6xl lg:text-7xl xl:text-8xl" colore="text-[color:var(--sito-prezzo-velo)]" />
          <Postille offerta={offerta} className="text-stone-700" />
        </div>
      </div>
    </>
  );
}

function Alta({ offerta, baseImmagini, onApri }: CorpoProps) {
  return (
    <>
      <Foto src={immagineDi(offerta, baseImmagini, true)} className="h-44 w-[46%] sm:h-60 md:max-lg:w-full" posto="bottom-0 left-0" />
      <div className="min-w-0 flex-1">
        <Nome offerta={offerta} onApri={onApri} className="line-clamp-4 text-lg sm:text-xl" dettagli="" />
        <div className="mt-3">
          <Importo offerta={offerta} misura="text-5xl sm:text-6xl" suTinta />
          <Postille offerta={offerta} className="" />
        </div>
      </div>
    </>
  );
}

function Libera({ offerta, baseImmagini, onApri }: CorpoProps) {
  return (
    <>
      <Foto src={immagineDi(offerta, baseImmagini, false)} className="h-36 w-full sm:h-56" posto="inset-x-0 bottom-0 mx-auto" />
      {/* Il filo dal prodotto al suo prezzo */}
      <span aria-hidden="true" className="mb-1.5 ml-[24%] mt-2 h-6 border-l-2 border-dotted border-current" />
      <Nome offerta={offerta} onApri={onApri} className={NOME_BASE} dettagli="" />
      <div className="mt-2.5">
        <Importo offerta={offerta} misura={PREZZO_BASE} suTinta />
        <Postille offerta={offerta} className="" />
      </div>
    </>
  );
}

function Vetrina({ offerta, baseImmagini, onApri }: CorpoProps) {
  return (
    <>
      <span className="relative mx-auto block aspect-square w-full max-w-[16rem] rounded-full sm:max-w-[21rem] bg-white">
        <Foto src={immagineDi(offerta, baseImmagini, true)} className="!absolute -top-[4%] left-[12%] h-[92%] w-[76%]" posto="inset-x-0 bottom-0 mx-auto" />
      </span>
      <div className="mt-4 flex flex-col items-center text-center">
        <Nome offerta={offerta} onApri={onApri} className="line-clamp-3 text-xl sm:text-2xl" dettagli="" />
        <div className="mt-3 flex flex-col items-center">
          <Importo offerta={offerta} misura="text-6xl sm:text-7xl" suTinta />
          <Postille offerta={offerta} className="" />
        </div>
      </div>
    </>
  );
}

const VARIANTI: Readonly<Record<Variante, { corpo: (props: CorpoProps) => ReactNode; className: string }>> = {
  base: { corpo: Base, className: `flex-col p-3 sm:p-4 ${SCHEDA} ${RAGGIO_SCHEDA}` },
  percentuale: { corpo: Percentuale, className: `flex-col p-3 sm:p-4 ${SCHEDA} ${RAGGIO_SCHEDA}` },
  coppia: { corpo: Coppia, className: `flex-col overflow-hidden p-3 sm:p-4 ${SCHEDA} ${RAGGIO_SCHEDA}` },
  // Senza angoli tondi: nella sua griglia le schede hanno i bordi in comune
  sottocosto: { corpo: Sottocosto, className: `flex-col p-3 shadow-[0_0_0_1px_var(--sito-filo)] sm:p-4 ${SCHEDA}` },
  grande: { corpo: Grande, className: `overflow-hidden ${SCHEDA} ${RAGGIO_SCHEDA}` },
  alta: { corpo: Alta, className: "items-end gap-4 md:max-lg:flex-col md:max-lg:items-stretch" },
  libera: { corpo: Libera, className: "flex-col" },
  vetrina: { corpo: Vetrina, className: "flex-col" },
};

interface CartellinoProps extends CorpoProps {
  variante: Variante;
  inLista: boolean;
  onLista: (offerta: OffertaInPagina) => void;
  /** Il punto a cui porta l'indirizzo dell'offerta: uno solo nella pagina. */
  conAncora?: boolean;
  className?: string;
}

/** Un'offerta della pagina. Tutto il cartellino apre la scheda, il pulsante con il piu' la mette in lista. */
export const Cartellino = memo(function Cartellino({ offerta, baseImmagini, variante, inLista, onApri, onLista, conAncora = true, className = "" }: CartellinoProps) {
  const { corpo: Corpo, className: sua } = VARIANTI[variante];
  // Sempre sopra la foto, mai sopra il nome: dove la foto sta a fianco, il suo angolo libero e' a sinistra
  const angolo = variante === "grande" ? "left-1.5" : variante === "alta" ? "left-0 lg:-left-1.5" : "right-1.5";
  return (
    <li id={conAncora ? ancoraOfferta(offerta.id) : undefined} className={`group relative flex min-w-0 scroll-mt-28 ${sua} ${className}`}>
      <Corpo offerta={offerta} baseImmagini={baseImmagini} onApri={onApri} />
      <button
        type="button"
        aria-pressed={inLista}
        aria-label={`Metti in lista ${offerta.nome}`}
        onClick={() => onLista(offerta)}
        className={`solo-js absolute top-1.5 z-[1] flex h-11 w-11 flex-none items-center justify-center rounded-full shadow-[0_1px_6px_rgba(0,0,0,.2)] motion-safe:transition-[background-color,transform] motion-safe:active:scale-90 ${FUOCO} ${angolo} ${inLista ? "bg-stone-900 text-white" : "bg-white text-stone-900 hover:bg-stone-100"}`}
      >
        <Icona nome={inLista ? "spunta" : "aggiungi"} />
      </button>
    </li>
  );
});
