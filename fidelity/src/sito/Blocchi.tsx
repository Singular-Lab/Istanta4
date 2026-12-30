import { useId, useState, type ReactNode } from "react";
import { percorsoImmaginePagina } from "../../lib/sitoWeb/percorsi";
import type { NegozioPubblico, OffertaInPagina, PaginaVolantino, SezionePagina } from "../../lib/sitoWeb/tipi";
import { varianteDi, type ContestoOfferte } from "./Cartellino";
import { ElencoOfferte } from "./ElencoOfferte";
import { Icona } from "./Icona";
import { Foglio, ImmagineStampata } from "./Foglio";
import { senzaAccenti } from "./Ricerca";
import { CIFRE, CAMPO, CONTENITORE, FILA, FUOCO, PULSANTE, PULSANTE_SCURO, RAGGIO_SCHEDA } from "./stile";
import { Titolo } from "./Titolo";
import { clicSemplice } from "./vista";

export type SezioneBlocco = Exclude<SezionePagina, { tipo: "capitolo" }>;

/** Un blocco sul bianco, con il suo titolo. */
function SulBianco({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <div className="bg-white py-10 sm:py-14">
      <div className={CONTENITORE}>
        {titolo && (
          <div className="mb-5 sm:mb-6">
            <Titolo livello="h2" misura="sezione">
              {titolo}
            </Titolo>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Un buono della GDO: il valore gigante sul colore della veste. */
function Buono({ titolo, valore, testo, condizione }: Extract<SezioneBlocco, { tipo: "buono" }>) {
  return (
    <div className="bg-[color:var(--sito-veste)] text-white">
      <div className={`${CONTENITORE} flex flex-wrap items-center gap-x-5 gap-y-4 py-7 sm:flex-nowrap sm:gap-x-10 sm:py-9`}>
        <p className={`flex-none whitespace-nowrap text-7xl font-bold leading-[.8] sm:text-9xl sm:leading-[.8] ${CIFRE}`}>{valore}</p>
        <div className="min-w-0 flex-1 basis-48">
          {titolo && <h2 className={`mb-2.5 w-max max-w-full bg-white px-3 pb-1 pt-2 text-lg font-bold uppercase leading-none tracking-normal text-stone-900 sm:text-2xl sm:leading-none ${CIFRE}`}>{titolo}</h2>}
          <p className={`text-balance break-words text-2xl font-bold leading-[1.05] sm:text-3xl sm:leading-[1.05] ${CIFRE}`}>{testo}</p>
          {condizione && <p className="mt-2 whitespace-pre-line break-words">{condizione}</p>}
        </div>
      </div>
    </div>
  );
}

/** Il posto e' pronto prima dell'immagine. Senza le sue misure e' sempre lo stesso, e l'immagine ci sta intera. */
function Immagine({ src, proporzione, descrizione, collegamento }: Extract<SezioneBlocco, { tipo: "immagine" }>) {
  const comuni = { src, alt: descrizione, width: 1200, loading: "lazy", decoding: "async" } as const;
  // Una locandina alta non supera lo schermo: si stringe
  const immagine = proporzione ? (
    <img {...comuni} height={Math.round(1200 / proporzione)} className={`h-auto w-full ${RAGGIO_SCHEDA}`} />
  ) : (
    <img {...comuni} height={480} className={`aspect-[5/3] w-full object-contain sm:aspect-[5/2] ${RAGGIO_SCHEDA}`} />
  );
  return (
    <div className="mx-auto" style={proporzione ? { maxWidth: `calc(85vh * ${proporzione})` } : undefined}>
      {collegamento ? (
        <a href={collegamento} rel="noopener" className={`block ${RAGGIO_SCHEDA} ${FUOCO}`}>
          {immagine}
        </a>
      ) : (
        immagine
      )}
    </div>
  );
}

/** Quanti punti vendita si vedono senza cercare. */
const NEGOZI_VISIBILI = 9;

/** I punti vendita dell'insegna e dell'area: ognuno porta alle sue offerte. */
function PuntiVendita({ negozi, attuale }: { negozi: readonly NegozioPubblico[]; attuale: string | null }) {
  const id = useId();
  const [cercato, setCercato] = useState("");
  const [tutti, setTutti] = useState(false);
  const parole = senzaAccenti(cercato).split(/\s+/).filter(Boolean);
  const trovati = negozi.filter(({ nome, indirizzo }) => {
    const testo = senzaAccenti(`${nome} ${indirizzo}`);
    return parole.every(parola => testo.includes(parola));
  });
  const conLimite = !tutti && parole.length === 0;
  return (
    <>
      {negozi.length > NEGOZI_VISIBILI && (
        <div className="solo-js mb-4 max-w-xl">
          <label htmlFor={id} className="mb-1 block text-sm font-semibold">
            Città, via o nome del negozio
          </label>
          <input id={id} type="search" autoComplete="off" value={cercato} onChange={evento => setCercato(evento.target.value)} className={`${CAMPO} px-4`} />
          <p role="status" className="sr-only">
            {parole.length > 0 && (trovati.length === 1 ? "1 punto vendita" : `${trovati.length} punti vendita`)}
          </p>
        </div>
      )}
      {trovati.length === 0 && <p className="break-words py-6 text-lg">Nessun punto vendita con "{cercato.trim()}".</p>}
      <ul className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
        {trovati.map(({ nome, indirizzo, href }, indice) => (
          <li key={href} className={conLimite && indice >= NEGOZI_VISIBILI ? "sito-oltre hidden" : "flex"}>
            <a
              href={href}
              aria-current={href === attuale ? "true" : undefined}
              className={`flex min-h-16 w-full items-center justify-between gap-3 border-2 px-4 py-3 ${RAGGIO_SCHEDA} ${FUOCO} ${href === attuale ? "border-[color:var(--sito-veste)]" : "border-stone-200 hover:border-stone-900"}`}
            >
              <span className="min-w-0">
                <span className="block break-words font-bold leading-tight">{nome}</span>
                <span className="block break-words text-sm text-stone-600">{indirizzo}</span>
                {href === attuale && <span className="mt-1 block text-sm font-bold text-[color:var(--sito-veste)]">Il tuo punto vendita</span>}
              </span>
              <Icona nome={href === attuale ? "spunta" : "avanti"} />
            </a>
          </li>
        ))}
      </ul>
      {conLimite && negozi.length > NEGOZI_VISIBILI && (
        <button type="button" onClick={() => setTutti(true)} className={`solo-js mt-5 ${PULSANTE}`}>
          Tutti i {negozi.length} punti vendita
        </button>
      )}
    </>
  );
}

/** Le pagine del volantino in piccolo: toccandone una si sfoglia da li'. Senza JavaScript si apre l'immagine della pagina. */
function Sfogliabile({ volantino: { proporzioni, baseImmagini }, onSfoglia }: { volantino: PaginaVolantino["volantino"]; onSfoglia: (pagina: number) => void }) {
  return (
    <>
      <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-4 [scrollbar-width:thin] sm:mx-0 sm:gap-5 sm:px-0">
        {proporzioni.map((proporzione, indice) => {
          const pagina = indice + 1;
          return (
            <li key={pagina} className="w-36 flex-none snap-start sm:w-52">
              <a
                href={percorsoImmaginePagina(baseImmagini, pagina, "normale")}
                onClick={evento => {
                  if (!clicSemplice(evento)) return;
                  evento.preventDefault();
                  onSfoglia(pagina);
                }}
                className={`group block text-center text-sm font-semibold ${FUOCO}`}
              >
                <span
                  className="relative block w-full shadow-[0_2px_10px_rgba(0,0,0,.25)] motion-safe:transition-transform motion-safe:group-hover:-translate-y-1"
                  style={{ aspectRatio: String(proporzione) }}
                >
                  <Foglio numero={pagina} />
                  <ImmagineStampata
                    src={percorsoImmaginePagina(baseImmagini, pagina, "miniatura")}
                    alt=""
                    width={208}
                    height={Math.round(208 / proporzione)}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </span>
                <span className="mt-2 block">Pagina {pagina}</span>
              </a>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={() => onSfoglia(1)} className={`solo-js mt-4 ${PULSANTE_SCURO}`}>
        <Icona nome="volantino" />
        Sfoglia a tutto schermo
      </button>
    </>
  );
}

interface BloccoProps {
  blocco: SezioneBlocco;
  pagina: PaginaVolantino;
  /** Le offerte di un blocco che ne ha, gia' in ordine. */
  offerte: readonly OffertaInPagina[];
  contesto: ContestoOfferte;
  onSfoglia: (pagina: number) => void;
}

/** Un blocco scritto dalla GDO, fra i capitoli del volantino. */
export function Blocco({ blocco, pagina, offerte, contesto, onSfoglia }: BloccoProps) {
  if (blocco.tipo === "buono") return <Buono {...blocco} />;
  const contenuto = (): ReactNode => {
    switch (blocco.tipo) {
      case "offerte":
        return (
          <>
            {/* I nomi delle offerte sono titoli h3 */}
            {!blocco.titolo && <h2 className="sr-only">Offerte in evidenza</h2>}
            <ElencoOfferte
              offerte={offerte}
              contesto={contesto}
              griglia={`${FILA} sm:grid-cols-2 lg:grid-cols-4`}
              disposizione="piena"
              conAncora={false}
              // Il fondo e' bianco come le schede: un filo le stacca
              classeDi={indice => `w-[46%] flex-none snap-start sm:w-auto ${varianteDi(offerte[indice], contesto.forma) === "sottocosto" ? "" : "ring-1 ring-inset ring-stone-200"}`}
            />
          </>
        );
      case "testo":
        return <p className="max-w-prose whitespace-pre-line break-words text-lg sm:text-xl">{blocco.testo}</p>;
      case "immagine":
        return <Immagine {...blocco} />;
      case "punti-vendita":
        return <PuntiVendita negozi={pagina.negozi} attuale={pagina.negozio?.href ?? null} />;
      case "sfogliabile":
        return <Sfogliabile volantino={pagina.volantino} onSfoglia={onSfoglia} />;
    }
  };
  return <SulBianco titolo={blocco.titolo}>{contenuto()}</SulBianco>;
}
