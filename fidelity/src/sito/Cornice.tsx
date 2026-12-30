import type { ReactNode } from "react";
import { PERCORSO_PRIVACY, RADICE_SITO } from "../../lib/sitoWeb/percorsi";
import type { CorniceSito, FasciaSito } from "../../lib/sitoWeb/tipi";
import { COLLEGAMENTO, CONTENITORE, FONDO_MARCHIO, FUOCO, RAGGIO_SCHEDA } from "./stile";

/** Quanto spazio lasciare in testa a quello che segue la testata: l'arco ci sta sopra. */
export const SOTTO_LA_FASCIA: Readonly<Record<FasciaSito, string>> = {
  arco: "pt-10 sm:pt-16",
  diritta: "pt-6 sm:pt-10",
  nessuna: "pt-6 sm:pt-10",
};

/** Come la testata bianca si chiude sulla veste. */
function Fascia({ fascia }: { fascia: FasciaSito }) {
  if (fascia === "nessuna") return null;
  if (fascia === "diritta") return <div className="h-1.5 bg-[color:var(--sito-accento)]" />;
  return (
    <svg viewBox="0 0 1440 56" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full -mt-px h-6 w-full sm:h-11">
      <path fill="#fff" d="M0 0H1440V4C1330 34 1180 44 960 44H0Z" />
      <path fill="var(--sito-accento)" d="M0 44H960C1180 44 1330 34 1440 4V13C1340 46 1190 56 960 56H0Z" />
    </svg>
  );
}

interface TestataProps {
  cornice: CorniceSito;
  /** I capitoli, dove c'e' posto per loro. */
  navigazione?: ReactNode;
  /** A destra. */
  azione?: ReactNode;
  /** Un avviso che viene prima di tutto il resto. */
  avviso?: ReactNode;
}

/** L'insegna, uguale in ogni promozione: il fondo e' bianco perche' del logo non si sa su cos'altro si legga. */
export function Testata({ cornice: { nomeGdo, logo, stile }, navigazione, azione, avviso }: TestataProps) {
  return (
    <header className="relative z-30 bg-white lg:sticky lg:top-0">
      <div className={`${CONTENITORE} flex h-[3.75rem] items-center justify-between gap-4 sm:h-[4.75rem] lg:gap-8`}>
        <a href={RADICE_SITO} className={`flex min-h-11 flex-none items-center ${FUOCO}`}>
          {logo ? (
            // Largo sempre uguale: quello che gli sta accanto non si sposta quando arriva
            <img src={logo} alt={nomeGdo} width={196} height={52} className="h-10 w-36 object-contain object-left sm:h-[3.25rem] sm:w-48" />
          ) : (
            <span className={`block max-w-[60vw] truncate px-3 py-2 text-lg font-bold leading-tight sm:max-w-xs ${FONDO_MARCHIO} ${RAGGIO_SCHEDA}`}>{nomeGdo}</span>
          )}
        </a>
        {navigazione}
        {azione}
      </div>
      {avviso}
      <Fascia fascia={stile.fascia} />
    </header>
  );
}

/** La firma dell'insegna, le note e i dati legali. */
export function Piede({ nomeGdo, stile: { fascia, motto }, firma, ragioneSociale, note }: CorniceSito) {
  return (
    <footer className="bg-white text-sm">
      {fascia === "arco" && (
        <svg viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true" className="block h-14 w-full sm:h-24">
          <path fill="var(--sito-accento)" d="M0 120V70C80 26 180 6 340 6H1440V120Z" />
        </svg>
      )}
      {fascia === "diritta" && <div className="h-2 bg-[color:var(--sito-accento)]" />}
      <div className={`${CONTENITORE} flex flex-col gap-5 py-8 sm:py-10`}>
        {firma ? (
          <img src={firma} alt={motto || nomeGdo} width={320} height={80} loading="lazy" decoding="async" className="mx-auto h-16 w-64 object-contain sm:h-20 sm:w-80" />
        ) : (
          motto && <p className="text-balance text-center text-2xl font-bold leading-tight [font-family:var(--sito-titoli)] sm:text-4xl">{motto}</p>
        )}
        <div className="grid gap-4 border-t border-stone-200 pt-6 text-stone-700 md:grid-cols-2 md:gap-10">
          {note && <p className="max-w-prose whitespace-pre-line break-words">{note}</p>}
          {ragioneSociale && <p className="max-w-prose whitespace-pre-line break-words">{ragioneSociale}</p>}
        </div>
        <p className="flex flex-wrap gap-x-6">
          <a href={RADICE_SITO} className={`py-3 ${COLLEGAMENTO}`}>
            Tutte le insegne
          </a>
          <a href={PERCORSO_PRIVACY} className={`py-3 ${COLLEGAMENTO}`}>
            Privacy
          </a>
        </p>
      </div>
    </footer>
  );
}
