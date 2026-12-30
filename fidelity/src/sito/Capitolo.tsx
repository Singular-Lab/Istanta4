import { useState, type ReactNode } from "react";
import type { ImmaginePagina, OffertaInPagina, SezionePagina, VestePagina } from "../../lib/sitoWeb/tipi";
import { varianteDi, type ContestoOfferte } from "./Cartellino";
import { ElencoOfferte } from "./ElencoOfferte";
import { isScontoGigante, testoSconto } from "./Prezzo";
import { CIFRE, CONTENITORE, FONDO_TINTA, FONDO_VELO, FUOCO, RAGGIO_SCHEDA, variabiliTinta } from "./stile";
import { Titolo } from "./Titolo";

export type SezioneCapitolo = Extract<SezionePagina, { tipo: "capitolo" }>;

interface CorpoProps {
  capitolo: SezioneCapitolo;
  offerte: readonly OffertaInPagina[];
  contesto: ContestoOfferte;
  /** Il posto fra i capitoli: i reparti vicini si voltano da parti opposte. */
  indice: number;
}

// ─── Il titolo ──────────────────────────────────────────────────────

/** Quanto puo' essere alta una testata disegnata; larga, mai piu' della pagina. */
const ALTEZZA_TESTATA = { normale: "[--alto:3.75rem] sm:[--alto:5.25rem]", grande: "[--alto:6rem] sm:[--alto:10rem]" } as const;

function Testata({ testata, titolo, misura }: { testata: ImmaginePagina; titolo: string; misura: keyof typeof ALTEZZA_TESTATA }) {
  const { src, larghezza, altezza } = testata;
  return (
    <h2 className={ALTEZZA_TESTATA[misura]}>
      <img
        src={src}
        alt={titolo}
        width={larghezza}
        height={altezza}
        loading="lazy"
        decoding="async"
        className="h-auto max-w-full"
        style={{ width: `calc(var(--alto) * ${(larghezza / altezza).toFixed(3)})` }}
      />
    </h2>
  );
}

const TitoloCapitolo = ({ capitolo: { testata, titolo }, misura = "normale" }: { capitolo: SezioneCapitolo; misura?: keyof typeof ALTEZZA_TESTATA }) =>
  testata ? (
    <Testata testata={testata} titolo={titolo} misura={misura} />
  ) : (
    <Titolo livello="h2" misura="capitolo">
      {titolo}
    </Titolo>
  );

/** Il fondo di chi sta sulla tinta; un capitolo senza tinta resta sul bianco. */
const fondoDi = ({ fondo }: SezioneCapitolo): string => (fondo ? FONDO_TINTA : "bg-white text-stone-900");

/**
 * Il titolo sopra la tinta del capitolo. Una testata che sulla tinta non si legge prende una fascia bianca,
 * come nel volantino.
 */
function InTinta({ capitolo, className, children }: { capitolo: SezioneCapitolo; className: string; children: ReactNode }) {
  const suBianco = capitolo.testata?.suBianco === true;
  return (
    <>
      {suBianco && (
        <div className="bg-white">
          <div className={`${CONTENITORE} py-6 sm:py-8`}>
            <TitoloCapitolo capitolo={capitolo} />
          </div>
        </div>
      )}
      <div className={`${fondoDi(capitolo)} ${className}`}>
        <div className={CONTENITORE}>
          {!suBianco && <TitoloCapitolo capitolo={capitolo} />}
          {children}
        </div>
      </div>
    </>
  );
}

// ─── Protagonista ───────────────────────────────────────────────────

/** Meno di cosi' uno sconto non e' un gruppo da scegliere. */
const OFFERTE_PER_SCONTO = 3;

/** Gli sconti che si ripetono, dal piu' alto: al massimo tre, quanti ne stanno su un telefono. */
function scontiFrequenti(offerte: readonly OffertaInPagina[]): number[] {
  const quante = new Map<number, number>();
  for (const { sconto } of offerte) if (sconto !== null && isScontoGigante(sconto)) quante.set(sconto, (quante.get(sconto) ?? 0) + 1);
  const frequenti = Array.from(quante)
    .filter(([, volte]) => volte >= OFFERTE_PER_SCONTO)
    .map(([sconto]) => sconto)
    .sort((a, b) => b - a)
    .slice(0, 3);
  return frequenti.length > 1 ? frequenti : [];
}

/** La scala degli sconti: un gradino mostra solo le sue offerte, toccato di nuovo le rimette tutte. */
function ScalaSconti({ sconti, offerte, scelto, onScelto }: { sconti: readonly number[]; offerte: readonly OffertaInPagina[]; scelto: number | null; onScelto: (sconto: number | null) => void }) {
  return (
    <div role="group" aria-label="Scegli lo sconto" className="solo-js mb-5 flex gap-2 sm:mb-7 sm:gap-3">
      {sconti.map((sconto, indice) => {
        const quante = offerte.filter(offerta => offerta.sconto === sconto).length;
        return (
          <button
            key={sconto}
            type="button"
            aria-pressed={sconto === scelto}
            onClick={() => onScelto(sconto === scelto ? null : sconto)}
            className={`flex min-h-20 flex-1 flex-col justify-end gap-2 px-3 pb-3 pt-4 text-left font-bold leading-none sm:min-h-28 sm:px-5 lg:flex-row lg:items-end lg:justify-between ${CIFRE} ${RAGGIO_SCHEDA} ${FUOCO} ${sconto === scelto ? "bg-stone-900 text-white" : `hover:opacity-90 ${FONDO_TINTA}`}`}
          >
            <span className={`leading-[.8] ${["text-[length:min(3rem,11.5vw)] sm:text-7xl", "text-[length:min(2.25rem,9.5vw)] sm:text-6xl", "text-[length:min(2.25rem,9.5vw)] sm:text-5xl"][indice]} sm:leading-[.8]`}>{testoSconto(sconto)}</span>
            <span className="whitespace-nowrap text-sm leading-none sm:text-lg sm:leading-none">{quante} offerte</span>
          </button>
        );
      })}
    </div>
  );
}

/** Le offerte della promozione, con la scheda e la griglia della forma della pagina. */
function Protagonista({ capitolo, offerte, contesto }: CorpoProps) {
  const [scelto, setScelto] = useState<number | null>(null);
  const { forma } = contesto;
  const sconti = forma === "percentuale" ? scontiFrequenti(offerte) : [];
  const mostrate = scelto === null ? offerte : offerte.filter(({ sconto }) => sconto === scelto);
  const sottocosto = forma === "sottocosto" && offerte.every(offerta => varianteDi(offerta, forma) === "sottocosto");
  const grande = forma === "grande";
  // Una testata chiara e' disegnata per la sua tinta: qui il fondo e' bianco
  const inFascia = capitolo.testata !== null && capitolo.fondo !== null && !capitolo.testata.suBianco;
  return (
    <div className="bg-white bg-[linear-gradient(180deg,white,var(--sito-velo)_24rem)] pb-14 sm:pb-20">
      <div className={`mb-5 sm:mb-7 ${inFascia ? `py-5 sm:py-7 ${FONDO_TINTA}` : "pt-8 sm:pt-12"}`}>
        <div className={CONTENITORE}>
          <TitoloCapitolo capitolo={capitolo} />
        </div>
      </div>
      <div className={CONTENITORE}>
        {sconti.length > 0 && <ScalaSconti sconti={sconti} offerte={offerte} scelto={scelto} onScelto={setScelto} />}
        <ElencoOfferte
          // Un'altra scelta riparte dalle prime
          key={scelto}
          offerte={mostrate}
          contesto={contesto}
          variante={grande ? "grande" : undefined}
          griglia={
            grande
              ? "grid gap-2.5 md:grid-cols-2 md:gap-4"
              : // I bordi delle schede sono in comune, come nel volantino
                sottocosto
                ? "grid grid-cols-2 gap-0.5 border-2 border-[color:var(--sito-filo)] bg-[color:var(--sito-filo)] lg:grid-cols-4"
                : undefined
          }
          disposizione={grande ? undefined : "piena"}
          minimo={grande ? 10 : 12}
        />
      </div>
    </div>
  );
}

// ─── Reparto ────────────────────────────────────────────────────────

/** Quante offerte stanno alte nel pannello: tre, o tutte quando sotto ne resterebbe una sola. */
const quanteAlte = (quante: number): number => (quante <= 4 ? quante : 3);
const COLONNE_ALTE = ["", "", "md:grid-cols-2", "md:grid-cols-3", "md:grid-cols-2"];

/** Un pannello con tre offerte alte, e le altre in griglia sotto. */
function Reparto({ capitolo, offerte, contesto, indice }: CorpoProps) {
  const alte = quanteAlte(offerte.length);
  const altre = offerte.slice(alte);
  const angolo = indice % 2 === 0 ? "rounded-br-[3.75rem] sm:rounded-br-[7.5rem]" : "rounded-bl-[3.75rem] sm:rounded-bl-[7.5rem]";
  return (
    <div className={`pb-10 sm:pb-14 ${capitolo.fondo ? FONDO_VELO : "bg-white"}`}>
      <InTinta capitolo={capitolo} className={`pb-9 pt-8 sm:pb-11 sm:pt-11 ${capitolo.fondo ? angolo : ""}`}>
        <div className="mt-4 sm:mt-6">
          <ElencoOfferte offerte={offerte.slice(0, alte)} contesto={contesto} variante="alta" griglia={`grid gap-x-6 gap-y-7 ${COLONNE_ALTE[alte]}`} />
        </div>
      </InTinta>
      {altre.length > 0 && (
        <div className={`${CONTENITORE} ${capitolo.fondo ? "pt-5 sm:pt-7" : ""}`}>
          <ElencoOfferte offerte={altre} contesto={contesto} disposizione="piena" minimo={8} />
        </div>
      )}
    </div>
  );
}

// ─── Tavola ─────────────────────────────────────────────────────────

/** Schede bianche sulla tinta, alcune larghe il doppio. */
function Tavola({ capitolo, offerte, contesto }: CorpoProps) {
  return (
    <InTinta capitolo={capitolo} className="py-10 sm:py-16">
      <div className="mt-6 sm:mt-8">
        <ElencoOfferte offerte={offerte} contesto={contesto} disposizione="tavola" minimo={10} />
      </div>
    </InTinta>
  );
}

// ─── Vetrina ────────────────────────────────────────────────────────

/** Poche offerte, grandi, ognuna sul suo disco. */
function Vetrina({ capitolo, offerte, contesto }: CorpoProps) {
  const colonne = offerte.length === 1 ? "" : offerte.length % 3 === 0 || offerte.length > 4 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2";
  return (
    <InTinta capitolo={capitolo} className="py-10 sm:py-16">
      {/* Senza una tinta sua i dischi bianchi sparirebbero nel bianco */}
      <div className={`mt-10 sm:mt-12 ${capitolo.fondo ? "" : `px-4 py-12 sm:px-10 ${FONDO_VELO} ${RAGGIO_SCHEDA}`}`}>
        <ElencoOfferte offerte={offerte} contesto={contesto} variante="vetrina" griglia={`mx-auto grid gap-x-10 gap-y-14 ${colonne}`} minimo={6} />
      </div>
    </InTinta>
  );
}

// ─── Scena ──────────────────────────────────────────────────────────

/** In grande le offerte stanno un po' piu' su o un po' piu' giu', come appoggiate. */
const SFALSATE = ["", "lg:mt-10", "lg:-mt-4", "lg:mt-14"];

/** Le offerte senza riquadro sulla tinta, con la testata su un disco che esce dalla pagina. */
function Scena({ capitolo, offerte, contesto }: CorpoProps) {
  const { fondo, testata } = capitolo;
  const suBianco = testata?.suBianco === true || fondo === null;
  return (
    <div className={`relative isolate overflow-hidden pb-12 sm:pb-16 ${fondoDi(capitolo)}`}>
      <div
        aria-hidden="true"
        className={`absolute -left-[12rem] -top-[17rem] -z-10 h-[27rem] w-[34rem] rounded-full sm:-left-[20rem] sm:-top-[28rem] sm:h-[44rem] sm:w-[64rem] ${suBianco ? "bg-white shadow-[0_6px_30px_rgba(0,0,0,.2)]" : "bg-[radial-gradient(circle_at_62%_74%,rgba(255,255,255,.16),rgba(0,0,0,.18)_70%)]"}`}
      />
      <div className={CONTENITORE}>
        <div className="flex min-h-[10rem] items-center pr-10 sm:min-h-[16rem] sm:max-w-[36rem]">
          <TitoloCapitolo capitolo={capitolo} misura="grande" />
        </div>
        <ElencoOfferte
          offerte={offerte}
          contesto={contesto}
          variante="libera"
          griglia="grid grid-cols-2 gap-x-4 gap-y-9 pt-6 sm:grid-cols-3 sm:gap-x-8 sm:gap-y-12 sm:pt-2 lg:grid-cols-4"
          classeDi={posto => SFALSATE[posto % 4]}
          minimo={12}
        />
      </div>
    </div>
  );
}

// ─── Racconto e cedola ──────────────────────────────────────────────

/** La prima riga del testo della GDO fa da titolo, il resto da testo. */
const inDueParti = (testo: string): [string, string] => {
  const [prima, ...resto] = testo.split("\n");
  return [prima, resto.join("\n").trim()];
};

const Testo = ({ prima, resto }: { prima: string; resto: string }) => (
  <div>
    <p className={`text-balance break-words text-3xl font-bold leading-[1.04] sm:text-5xl sm:leading-[1.04] ${CIFRE}`}>{prima}</p>
    {resto && <p className="mt-3 max-w-prose whitespace-pre-line break-words sm:text-lg">{resto}</p>}
  </div>
);

/** Un testo della GDO accanto alla testata, e le offerte in un pannello solo. */
function Racconto({ capitolo, offerte, contesto }: CorpoProps) {
  const [prima, resto] = inDueParti(capitolo.testo ?? "");
  return (
    <div className={`py-10 sm:py-16 ${fondoDi(capitolo)}`}>
      <div className={CONTENITORE}>
        <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-14">
          <div className={capitolo.testata?.suBianco ? `bg-white p-5 ${RAGGIO_SCHEDA}` : ""}>
            <TitoloCapitolo capitolo={capitolo} misura="grande" />
          </div>
          <Testo prima={prima} resto={resto} />
        </div>
        <div className="mt-8 sm:mt-10">
          <ElencoOfferte
            offerte={offerte}
            contesto={contesto}
            griglia={`grid grid-cols-2 gap-px overflow-hidden bg-stone-200 lg:grid-cols-4 ${RAGGIO_SCHEDA}`}
            disposizione="piena"
            classeDi={() => "!rounded-none"}
            minimo={8}
          />
        </div>
      </div>
    </div>
  );
}

/** Un testo della GDO come su un tagliando da staccare, e le offerte a cui si riferisce. */
function Cedola({ capitolo, offerte, contesto }: CorpoProps) {
  const { testata, fondo, testo } = capitolo;
  const [prima, resto] = inDueParti(testo ?? "");
  return (
    <div className={`py-10 sm:py-16 ${fondoDi(capitolo)}`}>
      <div className={CONTENITORE}>
        <div className={`grid items-center gap-x-12 gap-y-5 border-2 border-dashed p-5 sm:p-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] ${fondo ? "border-current" : "border-[color:var(--sito-filo)]"} ${RAGGIO_SCHEDA}`}>
          <div className={testata?.suBianco ? `bg-white p-4 ${RAGGIO_SCHEDA}` : ""}>
            <TitoloCapitolo capitolo={capitolo} misura="grande" />
          </div>
          <Testo prima={prima} resto={resto} />
        </div>
        <div className="mt-8 sm:mt-12">
          <ElencoOfferte offerte={offerte} contesto={contesto} variante="libera" griglia="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-12 lg:grid-cols-5" minimo={10} />
        </div>
      </div>
    </div>
  );
}

const CORPO: Readonly<Record<SezioneCapitolo["forma"], (props: CorpoProps) => ReactNode>> = {
  protagonista: Protagonista,
  reparto: Reparto,
  tavola: Tavola,
  vetrina: Vetrina,
  scena: Scena,
  racconto: Racconto,
  cedola: Cedola,
};

interface CapitoloProps extends CorpoProps {
  veste: VestePagina;
  /** Il colore dei prezzi dell'insegna. */
  prezzo: string;
}

/** Un capitolo del volantino nella sua forma. Senza una tinta sua, i dettagli prendono quella della pagina. */
export function Capitolo({ veste, prezzo, ...resto }: CapitoloProps) {
  const Corpo = CORPO[resto.capitolo.forma];
  return (
    <div style={variabiliTinta(resto.capitolo.fondo ?? veste.fondo, prezzo)}>
      <Corpo {...resto} />
    </div>
  );
}
