import { testoPeriodo } from "../../lib/sitoWeb/percorsi";
import type { SchedaVolantino } from "../../lib/sitoWeb/tipi";
import { Icona } from "./Icona";
import { ImmagineStampata } from "./Foglio";
import { testoConSettimana } from "./Quando";
import { CIFRE, CONTENITORE, FILA, FUOCO, RAGGIO_SCHEDA } from "./stile";
import { Titolo } from "./Titolo";

/** Il titolo disegnato di un altro volantino sul suo fondo; senza, la sua copertina. `className` da' le misure. */
function Volto({ volantino: { veste, copertina }, className }: { volantino: SchedaVolantino; className: string }) {
  if (!veste?.titolo) {
    return (
      <span className={`block bg-stone-200 ${className}`} style={{ background: veste?.fondo.tinta }}>
        <ImmagineStampata src={copertina} alt="" width={96} height={128} loading="lazy" decoding="async" className="h-full w-full object-cover object-top" />
      </span>
    );
  }
  const { titolo, fondo } = veste;
  return (
    <span className={`flex items-center justify-center p-3 ${className}`} style={{ background: fondo.tinta }}>
      <img src={titolo.src} alt="" width={titolo.larghezza} height={titolo.altezza} loading="lazy" decoding="async" className="h-full w-full object-contain" />
    </span>
  );
}

/** Gli altri volantini che si possono usare oggi per la stessa insegna e area. */
export function AltriVolantini({ volantini }: { volantini: readonly SchedaVolantino[] }) {
  return (
    <nav aria-label="Altri volantini" className={`${CONTENITORE} pb-6`}>
      <ul className={`${FILA} sm:grid-cols-2 lg:grid-cols-3`}>
        {volantini.map(volantino => {
          const { nome, href, dal, al, offerte } = volantino;
          const periodo = testoPeriodo(dal, al);
          return (
            <li key={href} className={`flex-none snap-start sm:w-auto ${volantini.length > 1 ? "w-[88%]" : "w-full"}`}>
              <a href={href} className={`flex h-full items-center gap-4 overflow-hidden border-2 border-stone-200 bg-white pr-4 hover:border-stone-900 ${RAGGIO_SCHEDA} ${FUOCO}`}>
                <Volto volantino={volantino} className="h-24 w-28 flex-none" />
                <span className="min-w-0 flex-1 py-2">
                  <span className={`line-clamp-2 break-words text-xl font-bold leading-tight ${CIFRE}`}>{nome}</span>
                  <span className="block text-sm text-stone-600">
                    {nome.toLowerCase() === periodo ? "" : `${periodo}, `}
                    {offerte === 1 ? "1 offerta" : `${offerte} offerte`}
                  </span>
                </span>
                <Icona nome="avanti" />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** I volantini che devono ancora cominciare: la pagina finisce mostrando il prossimo. */
export function InArrivo({ volantini }: { volantini: readonly SchedaVolantino[] }) {
  return (
    <section aria-labelledby="in-arrivo" className="bg-white">
      <div className={`${CONTENITORE} pb-4 pt-4`} id="in-arrivo">
        <Titolo livello="h2" misura="sezione">
          In arrivo
        </Titolo>
      </div>
      {volantini.map(volantino => {
        const { nome, href, dal, al, veste } = volantino;
        const { tinta = "#e7e5e4", testo = "#16181d", scena = null } = veste?.fondo ?? {};
        return (
          <a key={href} href={href} className="group relative isolate block overflow-hidden focus-visible:outline focus-visible:-outline-offset-4 focus-visible:outline-4 focus-visible:outline-stone-900" style={{ background: tinta, color: testo }}>
            {scena && (
              <>
                <img src={scena.src} alt="" width={scena.larghezza} height={scena.altezza} loading="lazy" decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover" />
                <span aria-hidden="true" className="absolute inset-0 -z-10 opacity-60" style={{ background: tinta }} />
              </>
            )}
            <span className={`${CONTENITORE} flex min-h-40 items-center justify-between gap-5 py-6 sm:min-h-64 sm:gap-12`}>
              <span className={`min-w-0 font-bold ${CIFRE}`}>
                <span className="block text-balance text-2xl leading-none sm:text-5xl sm:leading-none">Da {testoConSettimana(dal)}</span>
                {nome.toLowerCase() !== testoPeriodo(dal, al) && <span className="mt-2 block break-words text-lg leading-tight sm:text-2xl">{nome}</span>}
                <span className="mt-3 inline-flex items-center gap-1 text-lg underline decoration-2 underline-offset-4 group-hover:no-underline sm:text-xl">
                  Guarda le offerte <Icona nome="avanti" />
                </span>
              </span>
              <Volto volantino={{ ...volantino, veste: veste && { ...veste, fondo: { ...veste.fondo, tinta: "transparent" } } }} className="h-28 w-[46%] max-w-md flex-none !p-0 sm:h-44" />
            </span>
          </a>
        );
      })}
    </section>
  );
}
