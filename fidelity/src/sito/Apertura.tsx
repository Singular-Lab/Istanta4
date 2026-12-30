import type { CSSProperties, ReactNode } from "react";
import { percorsoImmaginePagina, testoPeriodo } from "../../lib/sitoWeb/percorsi";
import type { ImmaginePagina, OffertaInPagina, PaginaVolantino, VestePagina } from "../../lib/sitoWeb/tipi";
import { BIANCO, contrasto, CONTRASTO_TESTO, fondoLeggibile, QUASI_NERO } from "../../lib/sitoWeb/veste/contrasto";
import type { FormaPagina } from "../../lib/sitoWeb/veste/tipi";
import { Foto, immagineDi, Importo, Nome, type ContestoOfferte } from "./Cartellino";
import { SOTTO_LA_FASCIA } from "./Cornice";
import { Icona } from "./Icona";
import { Foglio, ImmagineStampata } from "./Foglio";
import { isScontoGigante, Sconto, testoSconto, testoSenzaPrezzo } from "./Prezzo";
import { CIFRE, CONTENITORE, CONTORNO_BIANCO, FONDO_TINTA, FUOCO, PULSANTE_SCURO, TESTO_PREZZO } from "./stile";
import { Titolo } from "./Titolo";
import { clicSemplice } from "./vista";

// ─── Il fondo ───────────────────────────────────────────────────────

/** Il fondo finisce scuro, o e' una foto: i prodotti ci stanno sopra invece che sul bianco. */
const isPieno = ({ forma, fondo: { sfumatura, scena, testo } }: VestePagina): boolean => {
  if (scena || forma === "festa") return true;
  const ultimo = sfumatura?.fermate[sfumatura.fermate.length - 1]?.colore;
  // Un fondo chiaro finisce chiaro comunque: li' il testo e' gia' scuro
  return ultimo !== undefined && testo === BIANCO && contrasto(ultimo, QUASI_NERO) < CONTRASTO_TESTO;
};

/** Il fondo di tutta l'apertura: ogni colore della sfumatura letta resta leggibile sotto lo stesso testo. */
function fondoPieno({ tinta, sfumatura, testo }: VestePagina["fondo"]): CSSProperties {
  if (!sfumatura) return { background: tinta };
  const fermate = sfumatura.fermate.map(({ a, colore }) => `${fondoLeggibile(colore, testo)} ${Math.round(a * 100)}%`);
  return { background: `linear-gradient(${sfumatura.angolo}deg,${fermate.join(",")})` };
}

/**
 * La tinta che si schiarisce fino al bianco dietro i prodotti, da --da ad --a. Sopra --da c'e' il titolo, sotto
 * --a i prezzi: nessun testo sta sui colori di mezzo.
 */
function sfumaAlBianco({ tinta, sfumatura }: VestePagina["fondo"]): CSSProperties {
  const intermedi = (sfumatura?.fermate ?? []).filter(({ a }) => a > 0 && a < 1);
  const passi = intermedi.map(({ a, colore }) => `${colore} calc(var(--da) + (var(--a) - var(--da))*${a})`);
  return { background: `linear-gradient(180deg,${[`${tinta} var(--da)`, ...passi, `${BIANCO} var(--a)`].join(",")})` };
}

// ─── Il titolo ──────────────────────────────────────────────────────

/** Quanto puo' essere alto e largo il titolo disegnato, per forma: --alto e' il limite, la larghezza segue. */
const TITOLO: Readonly<Record<FormaPagina, string>> = {
  coppia: "[--alto:15rem] sm:[--alto:19rem] lg:max-w-[54rem]",
  percentuale: "[--alto:12rem] sm:[--alto:19rem] lg:max-w-[25rem]",
  sottocosto: "mx-auto [--alto:15rem] sm:[--alto:19rem] lg:max-w-[65rem]",
  grande: "[--alto:13rem] sm:[--alto:19rem] lg:max-w-[44rem]",
  festa: "mx-auto [--alto:18rem] sm:[--alto:24rem] lg:mx-0 lg:max-w-[30rem] lg:[--alto:33rem]",
};

const rapporto = ({ larghezza, altezza }: ImmaginePagina): number => larghezza / altezza;

/** Il titolo del volantino, disegnato: le misure ci sono prima che arrivi. */
function TitoloDisegnato({ titolo, forma }: { titolo: NonNullable<VestePagina["titolo"]>; forma: FormaPagina }) {
  return (
    <div className={`mt-4 sm:mt-5 ${TITOLO[forma]}`} style={{ width: `min(100%, calc(var(--alto) * ${rapporto(titolo).toFixed(3)}))` }}>
      <img src={titolo.src} alt={titolo.testo ?? ""} width={titolo.larghezza} height={titolo.altezza} className="block h-auto w-full" />
    </div>
  );
}

/** La copertina com'e' stampata, quando il titolo non e' certo: si tocca per sfogliare. In grande sta a destra di titolo e prodotti. */
function Copertina({ copertina, baseImmagini, onSfoglia }: { copertina: ImmaginePagina; baseImmagini: string; onSfoglia: ((pagina: number) => void) | null }) {
  const immagine = (
    <>
      <Foglio numero={1} />
      <ImmagineStampata
        src={copertina.src}
        alt={onSfoglia ? "" : "La copertina del volantino"}
        width={copertina.larghezza}
        height={copertina.altezza}
        className="relative block h-auto w-full"
      />
    </>
  );
  return (
    <div
      className="relative z-[1] -mb-10 w-[calc(19rem*var(--rapporto))] max-w-full flex-none self-center shadow-[0_18px_40px_rgba(0,0,0,.35)] sm:rotate-2 md:-mb-24 md:w-[calc(22rem*var(--rapporto))] md:max-w-[50%] md:self-end lg:absolute lg:right-2 lg:top-0 lg:mb-0 lg:w-[var(--copertina)] lg:max-w-none"
    >
      {onSfoglia ? (
        <a
          href={percorsoImmaginePagina(baseImmagini, 1, "normale")}
          aria-label="Sfoglia il volantino dalla copertina"
          onClick={evento => {
            if (!clicSemplice(evento)) return;
            evento.preventDefault();
            onSfoglia(1);
          }}
          className={`block ${FUOCO}`}
        >
          {immagine}
        </a>
      ) : (
        immagine
      )}
    </div>
  );
}

// ─── I prodotti ─────────────────────────────────────────────────────

interface ProdottoProps {
  offerta: OffertaInPagina;
  contesto: ContestoOfferte;
  /** Sulla tinta piena i prezzi prendono il colore del testo. */
  pieno: boolean;
  /** Accanto alla copertina, o in quattro accanto al titolo, lo spazio e' meno: cifre piu' piccole. */
  stretto: boolean;
  indice: number;
  /** Le classi della foto e del testo sullo schermo grande, dalla forma. */
  foto: string;
  className: string;
  colonna: boolean;
}

/** Un prodotto dell'apertura. Sul telefono la foto sta a fianco del testo; in grande lo decide la forma. */
function Prodotto({ offerta, contesto, pieno, stretto, indice, foto, className, colonna }: ProdottoProps) {
  const { sconto, sottocosto, etichettaMeccanica, prezzoIncerto } = offerta;
  const gigante = contesto.forma === "percentuale" && sconto !== null && isScontoGigante(sconto) ? testoSconto(sconto) : null;
  // Qui la foto vale piu' del box stampato, che e' nella scheda dell'offerta e piu' sotto nella pagina
  const immagine = immagineDi({ ...offerta, prezzoIncerto: false }, contesto.baseImmagini, true);
  const etichetta =
    etichettaMeccanica ?? (sottocosto ? "Sottocosto" : prezzoIncerto && !gigante ? testoSconto(sconto) : null);
  return (
    <li
      className={`group relative flex items-end gap-4 motion-safe:animate-[fadeInUp_.5s_ease-out_both] ${colonna ? "lg:flex-col lg:items-stretch lg:gap-0" : ""} ${className}`}
      style={{ animationDelay: `${indice * 90}ms` }}
    >
      {/* Senza foto il testo prende tutto il posto: mezza apertura vuota sembrerebbe rotta */}
      {immagine && (
        <Foto
          src={immagine}
          subito={indice === 0}
          className={`w-[46%] ${pieno ? "h-40 [filter:drop-shadow(0_12px_12px_rgba(0,0,0,.3))] sm:h-48" : "h-48"} ${foto}`}
          posto={`inset-x-0 bottom-0 mx-auto ${colonna ? "lg:mx-0 lg:mr-auto" : ""}`}
        />
      )}
      <div className={`min-w-0 flex-1 pb-1 ${colonna ? "lg:flex-none" : ""}`}>
        {gigante && (
          <Sconto
            testo={gigante}
            className={`mb-3 text-7xl ${stretto ? "lg:text-6xl xl:text-7xl" : "xl:text-8xl"} ${pieno ? "" : `${TESTO_PREZZO} ${CONTORNO_BIANCO}`} ${colonna ? "relative lg:-mt-6" : ""}`}
          />
        )}
        {etichetta && <p className={`mb-2 w-max max-w-full px-2 pb-1 pt-1.5 text-2xl font-bold leading-none ${stretto ? "lg:text-lg lg:leading-none xl:text-2xl xl:leading-none" : "xl:px-2.5 xl:text-4xl xl:leading-none"} ${CIFRE} ${pieno ? "bg-stone-900 text-white" : FONDO_TINTA} ${etichetta === "Sottocosto" ? "uppercase" : ""}`}>{etichetta}</p>}
        <Nome offerta={offerta} onApri={contesto.onApri} className="line-clamp-4 text-lg sm:text-xl xl:text-2xl" dettagli={pieno ? "" : "text-stone-700"} />
        <div className="mt-3">
          {prezzoIncerto ? (
            <p className={`text-lg font-bold leading-none ${CIFRE}`}>
              {testoSenzaPrezzo({ ...offerta, etichettaMeccanica: null })}
            </p>
          ) : (
            <Importo offerta={offerta} misura={gigante ? "text-4xl sm:text-5xl" : `text-6xl ${stretto ? "xl:text-7xl" : "lg:text-7xl xl:text-8xl"}`} colore={gigante ? "" : undefined} suTinta={pieno} conSconto={!gigante} />
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Come stanno i prodotti in grande, per forma. In `colonna` la foto sta sopra il testo, altrimenti a fianco.
 * `titolo`: quando il titolo e' disegnato, sta a sinistra dei prodotti invece che sopra.
 */
const COMPOSIZIONE: Readonly<Record<FormaPagina, { colonna: boolean; aFianco: boolean; elenco: string; foto: readonly string[] }>> = {
  coppia: { colonna: false, aFianco: false, elenco: "[--a:5rem] lg:[--a:9rem]", foto: ["lg:h-[22rem] lg:w-[54%]"] },
  percentuale: {
    colonna: true,
    aFianco: true,
    elenco: "[--a:5rem] lg:[--da:calc(100%-24rem)] lg:[--a:calc(100%-14rem)]",
    foto: ["lg:h-[19rem] lg:w-full", "lg:h-[19rem] lg:w-full", "lg:h-[25rem] lg:w-full"],
  },
  sottocosto: { colonna: false, aFianco: false, elenco: "[--a:5rem] lg:[--a:7rem]", foto: ["lg:h-[19rem] lg:w-1/2"] },
  grande: {
    colonna: true,
    aFianco: false,
    elenco: "[--a:5rem] lg:-mt-24 lg:[--da:calc(100%-28rem)] lg:[--a:calc(100%-14rem)]",
    foto: ["lg:h-[25rem] lg:w-full", "lg:h-[23rem] lg:w-full", "lg:h-[33rem] lg:w-full"],
  },
  festa: { colonna: false, aFianco: true, elenco: "", foto: ["lg:h-[19rem] lg:w-[50%]", "lg:h-[18rem] lg:w-[52%]"] },
};

/** Accanto alla copertina stampata i prodotti stanno sempre in colonna, piu' bassi: titolo, prezzi e copertina nella prima schermata. */
const ACCANTO_ALLA_COPERTINA = {
  colonna: true,
  aFianco: false,
  elenco: "[--a:5rem] lg:[--da:calc(100%-20rem)] lg:[--a:calc(100%-11rem)]",
  foto: ["lg:h-60 lg:w-full"],
};

/** Quanto e' larga la copertina a destra: alta 29rem, ma una larga si ferma prima di togliere il posto a tre prodotti. */
const LARGA_COPERTINA = "[--copertina:min(29rem*var(--rapporto),26rem)] xl:[--copertina:min(29rem*var(--rapporto),32rem)]";
const LASCIA_LA_COPERTINA = "lg:pr-[calc(var(--copertina)+4rem)]";

const COLONNE: Readonly<Record<number, string>> = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" };

// ─── L'apertura ─────────────────────────────────────────────────────

interface AperturaProps {
  pagina: PaginaVolantino;
  fascia: keyof typeof SOTTO_LA_FASCIA;
  offerte: readonly OffertaInPagina[];
  contesto: ContestoOfferte;
  /** Insegna e area, o il punto vendita, con la scelta di un altro. */
  dove: ReactNode;
  onSfoglia: ((pagina: number) => void) | null;
}

/** La prima schermata: il titolo del volantino sul suo fondo e i prodotti della copertina, composti secondo la meccanica. */
export function Apertura({ pagina: { indirizzo, veste, volantino }, fascia, offerte, contesto, dove, onSfoglia }: AperturaProps) {
  const { forma, titolo, copertina, fondo } = veste;
  const pieno = isPieno(veste);
  const conCopertina = titolo === null && copertina !== null;
  const { colonna, aFianco, elenco, foto } = conCopertina ? ACCANTO_ALLA_COPERTINA : COMPOSIZIONE[forma];
  const conDueColonne = aFianco && titolo !== null && offerte.length > 0;
  const periodo = testoPeriodo(volantino.dal, volantino.al);
  const conNome = volantino.nome.toLowerCase() !== periodo;
  const festa = forma === "festa" && conDueColonne;

  return (
    <section
      aria-label="Il volantino"
      className="relative isolate overflow-hidden [--da:0px]"
      style={{ color: fondo.testo, ...(pieno ? fondoPieno(fondo) : { background: offerte.length > 0 ? BIANCO : fondo.tinta }) }}
    >
      {fondo.scena && pieno && (
        <>
          <img src={fondo.scena.src} alt="" width={fondo.scena.larghezza} height={fondo.scena.altezza} className="absolute inset-0 -z-10 h-full w-full object-cover" />
          {/* Il velo della tinta: il testo e' controllato su quella, non sulla foto */}
          <div aria-hidden="true" className="absolute inset-0 -z-10 opacity-60" style={{ background: fondo.tinta }} />
        </>
      )}
      <div
        className={`${CONTENITORE} ${conCopertina ? `lg:min-h-[36rem] ${LARGA_COPERTINA}` : ""} ${conDueColonne ? "lg:grid lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-x-12 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]" : ""}`}
        style={conCopertina ? ({ "--rapporto": rapporto(copertina).toFixed(3) } as CSSProperties) : undefined}
      >
        <div className={`relative z-[1] ${SOTTO_LA_FASCIA[fascia]} ${offerte.length === 0 ? "pb-8 sm:pb-14" : ""} ${!pieno && conDueColonne ? "lg:pb-[24rem]" : ""}`}>
          {!pieno && <Sfondo style={{ background: fondo.tinta }} className={conDueColonne ? "lg:hidden" : ""} />}
          <div className={`relative ${titolo ? "" : "flex flex-col md:flex-row md:justify-between md:gap-10"}`}>
            <div className={titolo ? "" : `min-w-0 flex-1 pb-7 md:self-center md:pb-10 ${conCopertina ? LASCIA_LA_COPERTINA : ""}`}>
              <Titolo livello="h1" misura={titolo ? "riga" : "apertura"}>
                Offerte {indirizzo.insegna} {periodo}
              </Titolo>
              {conNome && <p className={`mt-1 text-lg font-bold leading-tight sm:text-2xl sm:leading-tight ${CIFRE}`}>{volantino.nome}</p>}
              {dove}
              {!titolo && onSfoglia && (
                <button type="button" onClick={() => onSfoglia(1)} className={`solo-js mt-5 hidden sm:inline-flex ${PULSANTE_SCURO}`}>
                  <Icona nome="volantino" />
                  Sfoglia il volantino
                </button>
              )}
            </div>
            {titolo ? (
              <TitoloDisegnato titolo={titolo} forma={forma} />
            ) : (
              copertina && <Copertina copertina={copertina} baseImmagini={volantino.baseImmagini} onSfoglia={onSfoglia} />
            )}
          </div>
        </div>
        {offerte.length > 0 && (
          <div className={`relative ${pieno ? "pb-8 lg:pb-10" : `pb-3 text-stone-900 ${elenco}`} ${conCopertina ? `pt-14 md:pt-32 lg:pt-4 ${LASCIA_LA_COPERTINA}` : pieno ? "pt-4 lg:pt-10" : "pt-14"} ${conDueColonne ? `lg:flex lg:flex-col ${festa ? "lg:justify-center" : "lg:justify-end"}` : ""}`}>
            {!pieno && <Sfondo style={sfumaAlBianco(fondo)} />}
            <h2 className="sr-only">In copertina</h2>
            <ul className={`relative grid gap-x-7 gap-y-6 lg:items-end ${festa ? "lg:grid-cols-2" : COLONNE[offerte.length]}`}>
              {offerte.map((offerta, indice) => (
                <Prodotto
                  key={offerta.id}
                  offerta={offerta}
                  contesto={contesto}
                  pieno={pieno}
                  stretto={conCopertina || (conDueColonne && offerte.length > 3)}
                  indice={indice}
                  colonna={colonna}
                  foto={foto[Math.min(indice, foto.length - 1)]}
                  // Tre prodotti di una festa: il primo da solo sopra gli altri due
                  className={festa && indice === 0 && offerte.length % 2 === 1 ? "lg:col-span-2 lg:ml-auto lg:w-3/4" : ""}
                />
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/** Un fondo largo quanto la pagina dietro un blocco che non lo e': l'apertura taglia quello che avanza. */
function Sfondo({ style, className = "" }: { style: CSSProperties; className?: string }) {
  return <div aria-hidden="true" className={`absolute inset-y-0 -left-[100vw] -right-[100vw] ${className}`} style={style} />;
}
