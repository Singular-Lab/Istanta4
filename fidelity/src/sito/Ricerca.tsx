import { useDeferredValue, useId, useMemo, useState, type ReactNode, type RefObject } from "react";
import { CONFRONTO_OFFERTE } from "../../lib/sitoWeb/offerte";
import type { OrdineOfferte } from "../../lib/sitoWeb/regia/tipi";
import type { OffertaInPagina } from "../../lib/sitoWeb/tipi";
import type { ContestoOfferte } from "./Cartellino";
import { ElencoOfferte } from "./ElencoOfferte";
import { Icona } from "./Icona";
import { testoDettagli } from "./Prezzo";
import { CAMPO, COLLEGAMENTO, CONTENITORE, FONDO_VELO, PULSANTE } from "./stile";

// ─── Parole ─────────────────────────────────────────────────────────

export const senzaAccenti = (testo: string): string => testo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Una lettera in piu', in meno, sbagliata o due scambiate: "arancie", "yogrut". */
const aUnaLettera = (scritta: string, vera: string): boolean => {
  let inizio = 0;
  while (inizio < scritta.length && scritta[inizio] === vera[inizio]) inizio++;
  let [fine, fineVera] = [scritta.length, vera.length];
  while (fine > inizio && fineVera > inizio && scritta[fine - 1] === vera[fineVera - 1]) [fine, fineVera] = [fine - 1, fineVera - 1];
  const [diverse, giuste] = [scritta.slice(inizio, fine), vera.slice(inizio, fineVera)];
  return (diverse.length < 2 && giuste.length < 2) || (diverse.length === 2 && giuste === diverse[1] + diverse[0]);
};

/** Sotto questa lunghezza quasi tutte le parole si somigliano. */
const LETTERE_PER_SOMIGLIARE = 4;

// ─── Filtri ─────────────────────────────────────────────────────────

interface Filtri {
  testo: string;
  reparto: string;
  /** Il testo dell'opzione scelta: vuoto vuol dire ogni prezzo. */
  prezzoMassimo: string;
  ordine: OrdineOfferte;
}

const NESSUN_FILTRO: Filtri = { testo: "", reparto: "", prezzoMassimo: "", ordine: "volantino" };
const PREZZI_MASSIMI = [1, 2, 3, 5, 10, 20];
const ETICHETTA_ORDINE: Readonly<Record<OrdineOfferte, string>> = {
  volantino: "Come nel volantino",
  sconto: "Sconto più alto",
  prezzo: "Prezzo più basso",
};

const testoQuante = (quante: number): string => (quante === 1 ? "1 offerta" : `${quante} offerte`);

interface SceltaProps {
  etichetta: string;
  valore: string;
  onValore: (valore: string) => void;
  children: ReactNode;
}

function Scelta({ etichetta, valore, onValore, children }: SceltaProps) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {etichetta}
      </label>
      <select id={id} value={valore} onChange={evento => onValore(evento.target.value)} className={`${CAMPO} py-0 pl-4 pr-10`}>
        {children}
      </select>
    </div>
  );
}

interface RicercaProps {
  /** Le offerte valide nel giorno, nell'ordine del volantino. */
  offerte: readonly OffertaInPagina[];
  contesto: ContestoOfferte;
  /** Il campo, per chi ci arriva dalla barra dei capitoli. */
  campo: RefObject<HTMLInputElement>;
  /** La pagina com'e' composta: con una ricerca o un filtro lascia il posto a quello che si e' trovato. */
  children: ReactNode;
}

/** Ricerca, filtri e ordine fra tutte le offerte, nel browser. */
export function Ricerca({ offerte, contesto, campo, children }: RicercaProps) {
  const [filtri, setFiltri] = useState(NESSUN_FILTRO);
  const [filtriAperti, setFiltriAperti] = useState(false);
  const id = useId();
  const cambia = (modifica: Partial<Filtri>) => setFiltri(attuali => ({ ...attuali, ...modifica }));

  const reparti = useMemo(() => Array.from(new Set(offerte.map(({ reparto }) => reparto).filter((reparto): reparto is string => reparto !== null))), [offerte]);
  const cercabili = useMemo(
    () =>
      offerte.map(offerta => {
        const testo = senzaAccenti([offerta.nome, testoDettagli(offerta), offerta.reparto ?? "", ...offerta.condizioni].join(" "));
        return { offerta, testo, parole: testo.split(/[^a-z0-9]+/) };
      }),
    [offerte]
  );
  // Scrivendo, il campo risponde subito e l'elenco segue
  const { testo, reparto, prezzoMassimo, ordine } = useDeferredValue(filtri);
  const attiva = testo.trim() !== "" || reparto !== "" || prezzoMassimo !== "" || ordine !== "volantino";
  const { trovate, simili } = useMemo(() => {
    if (!attiva) return { trovate: [], simili: false };
    const cercate = senzaAccenti(testo).split(/\s+/).filter(Boolean);
    const conParole = (somiglia: (parola: string, parole: readonly string[]) => boolean) =>
      cercabili
        .filter(
          voce =>
            cercate.every(parola => voce.testo.includes(parola) || somiglia(parola, voce.parole)) &&
            (!reparto || voce.offerta.reparto === reparto) &&
            (!prezzoMassimo || (voce.offerta.prezzo !== null && voce.offerta.prezzo <= Number(prezzoMassimo)))
        )
        .map(voce => voce.offerta)
        .sort(CONFRONTO_OFFERTE[ordine]);
    const esatte = conParole(() => false);
    if (esatte.length > 0 || cercate.length === 0) return { trovate: esatte, simili: false };
    // Niente con le parole scritte: forse e' un errore di battitura
    const vicine = conParole((parola, parole) => parola.length >= LETTERE_PER_SOMIGLIARE && parole.some(vera => aUnaLettera(parola, vera)));
    return { trovate: vicine, simili: vicine.length > 0 };
  }, [attiva, cercabili, testo, reparto, prezzoMassimo, ordine]);
  const conScelte = reparto !== "" || prezzoMassimo !== "" || ordine !== "volantino";

  const esito = () => {
    if (trovate.length === 0) return conScelte ? "Nessuna offerta con questi filtri." : `Nessuna offerta con "${testo.trim()}".`;
    return simili ? `Niente con "${testo.trim()}". Forse cercavi:` : testoQuante(trovate.length);
  };

  return (
    <>
      <form role="search" onSubmit={evento => evento.preventDefault()} className={`solo-js ${CONTENITORE} pb-5 pt-4 lg:pt-0`}>
        <div className="flex gap-2 sm:gap-3">
          <div className="relative min-w-0 flex-1">
            <label htmlFor={`${id}-cerca`} className="sr-only">
              Cerca fra le offerte
            </label>
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center">
              <Icona nome="cerca" />
            </span>
            <input
              ref={campo}
              id={`${id}-cerca`}
              type="search"
              placeholder={`Cerca fra ${testoQuante(offerte.length)}`}
              autoComplete="off"
              enterKeyHint="search"
              value={filtri.testo}
              onChange={evento => cambia({ testo: evento.target.value })}
              className={`${CAMPO} scroll-mt-36 pl-11 pr-1 placeholder:text-stone-600`}
            />
          </div>
          <button type="button" aria-expanded={filtriAperti} aria-controls={id} onClick={() => setFiltriAperti(aperti => !aperti)} className={PULSANTE}>
            <Icona nome="filtri" />
            Filtri
          </button>
        </div>
        <div id={id} className={`mt-4 gap-3 sm:grid-cols-3 ${filtriAperti ? "grid" : "hidden"}`}>
          <Scelta etichetta="Reparto" valore={filtri.reparto} onValore={valore => cambia({ reparto: valore })}>
            <option value="">Tutti i reparti</option>
            {reparti.map(nome => (
              <option key={nome} value={nome}>
                {nome}
              </option>
            ))}
          </Scelta>
          <Scelta etichetta="Prezzo massimo" valore={filtri.prezzoMassimo} onValore={valore => cambia({ prezzoMassimo: valore })}>
            <option value="">Ogni prezzo</option>
            {PREZZI_MASSIMI.map(prezzo => (
              <option key={prezzo} value={prezzo}>
                Fino a {prezzo} €
              </option>
            ))}
          </Scelta>
          <Scelta etichetta="Ordine" valore={filtri.ordine} onValore={valore => cambia({ ordine: valore as OrdineOfferte })}>
            {(Object.keys(ETICHETTA_ORDINE) as OrdineOfferte[]).map(voce => (
              <option key={voce} value={voce}>
                {ETICHETTA_ORDINE[voce]}
              </option>
            ))}
          </Scelta>
        </div>
      </form>
      <div className={attiva ? `min-h-[60vh] pb-14 pt-5 ${FONDO_VELO}` : undefined}>
        <div className={attiva ? `${CONTENITORE} flex min-h-11 flex-wrap items-center gap-x-4 pb-3 text-lg` : "sr-only"}>
          <p role="status" className="min-w-0 break-words font-bold">
            {attiva && esito()}
          </p>
          {attiva && (
            <button type="button" onClick={() => setFiltri(NESSUN_FILTRO)} className={`min-h-11 ${COLLEGAMENTO}`}>
              {conScelte ? "Togli i filtri" : "Cancella la ricerca"}
            </button>
          )}
        </div>
        {attiva ? (
          <div className={CONTENITORE}>
            {trovate.length > 0 && <h2 className="sr-only">Offerte trovate</h2>}
            <ElencoOfferte offerte={trovate} contesto={contesto} />
          </div>
        ) : (
          children
        )}
      </div>
    </>
  );
}
