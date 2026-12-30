import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { validitaOfferta } from "../../lib/sitoWeb/offerte";
import { RADICE_SITO, testoGiorno } from "../../lib/sitoWeb/percorsi";
import type { CorniceSito, DatiPagina, IndirizzoPubblico, OffertaInPagina, PaginaVolantino } from "../../lib/sitoWeb/tipi";
import { AltriVolantini, InArrivo } from "./AltriVolantini";
import { Apertura } from "./Apertura";
import { BarraCapitoli, useCapitoloInVista } from "./BarraCapitoli";
import { Blocco } from "./Blocchi";
import { Capitolo } from "./Capitolo";
import type { ContestoOfferte } from "./Cartellino";
import { Piede, SOTTO_LA_FASCIA, Testata } from "./Cornice";
import { Finestra } from "./Finestra";
import { Icona } from "./Icona";
import { ListaSpesa } from "./ListaSpesa";
import { cambiaLista, useLista } from "./listaSpesa";
import { PaginaPrivacy } from "./PaginaPrivacy";
import { Quando } from "./Quando";
import { Ricerca } from "./Ricerca";
import { SceltaInsegna } from "./SceltaInsegna";
import { SchedaOfferta } from "./SchedaOfferta";
import { COLLEGAMENTO, CONTENITORE, FONDO_MARCHIO, PULSANTE, PULSANTE_ICONA, variabiliInsegna, variabiliTinta } from "./stile";
import { Titolo } from "./Titolo";
import { portaA, useVista } from "./vista";

const Sfogliabile = lazy(() => import("./SfogliabileSito").then(modulo => ({ default: modulo.SfogliabileSito })));

/** Se il file dello sfogliabile non arriva, il resto della pagina resta leggibile. */
class ConfineSfogliabile extends Component<{ children: ReactNode }, { errore: boolean }> {
  state = { errore: false };

  static getDerivedStateFromError() {
    return { errore: true };
  }

  render() {
    if (this.state.errore) return <p role="alert" className="p-4">Il volantino da sfogliare non si apre. Ricarica la pagina.</p>;
    return this.props.children;
  }
}

const nomeIndirizzo = ({ insegna, area }: IndirizzoPubblico): string => `${insegna} ${area}`;

const ancoraSezione = (id: string): string => `s-${id}`;

// ─── Il volantino ───────────────────────────────────────────────────

function PulsanteLista({ quante, onApri, className }: { quante: number; onApri: () => void; className: string }) {
  return (
    <button type="button" aria-label={quante > 0 ? `Lista ${quante}` : "Lista"} onClick={onApri} className={`solo-js flex-none !px-4 ${className}`}>
      <Icona nome="lista" />
      <span aria-hidden="true">Lista</span>
      {quante > 0 && <span className="tabular-nums">{quante}</span>}
    </button>
  );
}

/** Per chi e quali negozi: l'area, o il punto vendita da cui si e' entrati, con la strada per cambiarli. */
function Dove({ indirizzo, negozio, ancoraNegozi }: Pick<PaginaVolantino, "indirizzo" | "negozio"> & { ancoraNegozi: string | null }) {
  const daScegliere = !negozio && ancoraNegozi !== null;
  return (
    <p className="flex flex-wrap items-center gap-x-4 text-base sm:text-lg">
      <span>{negozio ? `${negozio.nome}, ${negozio.indirizzo}` : indirizzo.area}</span>
      <a
        href={ancoraNegozi ? `#${ancoraNegozi}` : negozio ? indirizzo.href : RADICE_SITO}
        // "Cambia" da solo non dice che cosa; l'altro testo si', e chi comanda con la voce lo legge
        aria-label={daScegliere ? undefined : negozio ? "Cambia punto vendita" : "Cambia insegna o area"}
        className={`py-2.5 ${COLLEGAMENTO}`}
      >
        {daScegliere ? "Scegli il punto vendita" : "Cambia"}
      </a>
    </p>
  );
}

function Volantino({ cornice, pagina }: { cornice: CorniceSito; pagina: PaginaVolantino }) {
  const { indirizzo, negozio, veste, volantino, oggi, giorno, offerte, sezioni, altri } = pagina;
  const { vista, apriOfferta, apriLettore, apriLista, chiudi } = useVista();
  const voci = useLista();
  const [paginaAperta, setPaginaAperta] = useState(1);
  const [ultimaOfferta, setUltimaOfferta] = useState<string | null>(null);
  const campoCerca = useRef<HTMLInputElement>(null);
  const principale = useRef<HTMLElement>(null);

  const perId = useMemo(() => new Map(offerte.map(offerta => [offerta.id, offerta])), [offerte]);
  const valide = useMemo(() => offerte.filter(offerta => validitaOfferta(offerta, giorno) === "valida"), [offerte, giorno]);
  const inOrdine = (ids: readonly string[]): OffertaInPagina[] => ids.flatMap(id => perId.get(id) ?? []);
  // Le offerte dell'apertura sono appena passate sotto gli occhi: nel loro capitolo vengono dopo le altre
  const inCapitolo = (ids: readonly string[]): OffertaInPagina[] =>
    inOrdine([...ids.filter(id => !veste.offerte.includes(id)), ...ids.filter(id => veste.offerte.includes(id))]);
  const onLista = useCallback((offerta: OffertaInPagina) => cambiaLista(offerta, volantino), [volantino]);
  const contesto = useMemo<ContestoOfferte>(
    () => ({ baseImmagini: volantino.baseImmagini, forma: veste.forma, inLista: new Set(voci.map(({ id }) => id)), onApri: apriOfferta, onLista }),
    [volantino.baseImmagini, veste.forma, voci, apriOfferta, onLista]
  );
  const sfoglia = (numero: number) => {
    setPaginaAperta(numero);
    apriLettore();
  };

  const capitoli = useMemo(() => sezioni.filter(({ tipo }) => tipo === "capitolo"), [sezioni]);
  const vociCapitoli = useMemo(() => capitoli.map(({ id, titolo }) => ({ ancora: ancoraSezione(id), titolo })), [capitoli]);
  const inVista = useCapitoloInVista(vociCapitoli, principale);
  const barra = (className: string) =>
    vociCapitoli.length > 0 && <BarraCapitoli voci={vociCapitoli} inVista={inVista} onCerca={() => portaA(campoCerca.current)} className={className} />;

  // Con una finestra aperta la pagina sotto resta ferma; il posto della barra di scorrimento non si perde.
  // Il documento e' quello della pagina: nella gestione del sito sta in un riquadro a parte
  const aperta = vista.offerta === null ? undefined : perId.get(vista.offerta);
  const conFinestra = aperta !== undefined || vista.lettore || vista.lista;
  useEffect(() => {
    const documento = principale.current?.ownerDocument;
    if (!conFinestra || !documento?.defaultView) return;
    const { style, clientWidth } = documento.documentElement;
    const prima = { overflow: style.overflow, paddingRight: style.paddingRight };
    Object.assign(style, { overflow: "hidden", paddingRight: `${documento.defaultView.innerWidth - clientWidth}px` });
    return () => void Object.assign(style, prima);
  }, [conFinestra]);

  const conSfogliabile = sezioni.some(({ tipo }) => tipo === "sfogliabile");
  const negozi = sezioni.find(({ tipo }) => tipo === "punti-vendita");
  const daOggi = altri.filter(({ dal }) => dal <= oggi);
  const inArrivo = altri.filter(({ dal }) => dal > oggi);

  return (
    <div className="flex flex-1 flex-col" style={{ "--sito-veste": veste.accento, ...variabiliTinta(veste.fondo, cornice.stile.prezzo) } as CSSProperties}>
      <Testata
        cornice={cornice}
        navigazione={barra("hidden lg:flex")}
        azione={<PulsanteLista quante={voci.length} onApri={apriLista} className={PULSANTE} />}
        avviso={
          negozio?.nelVolantino === false && (
            <div className={`${CONTENITORE} pb-3`}>
              <p role="note" className="border-l-[6px] border-[color:var(--sito-accento)] py-1 pl-3 font-semibold leading-snug">
                {negozio.nome} non è fra i punti vendita di questo volantino: prima di andarci chiedi se queste offerte valgono anche lì.
              </p>
            </div>
          )
        }
      />
      <main ref={principale} className="flex-1 bg-white">
        <Apertura
          pagina={pagina}
          fascia={cornice.stile.fascia}
          offerte={inOrdine(veste.offerte)}
          contesto={contesto}
          dove={<Dove indirizzo={indirizzo} negozio={negozio} ancoraNegozi={negozi ? ancoraSezione(negozi.id) : null} />}
          onSfoglia={conSfogliabile ? sfoglia : null}
        />
        <Quando dal={volantino.dal} al={volantino.al} oggi={oggi} />
        {daOggi.length > 0 && <AltriVolantini volantini={daOggi} />}
        {vociCapitoli.length > 0 && (
          <div className="sticky top-0 z-20 border-y border-stone-200 bg-white lg:hidden">
            <div className={`${CONTENITORE} flex`}>{barra("flex")}</div>
          </div>
        )}
        <Ricerca offerte={valide} contesto={contesto} campo={campoCerca}>
          {sezioni.map(sezione => (
            <section
              key={sezione.id}
              id={ancoraSezione(sezione.id)}
              data-sezione={sezione.id}
              tabIndex={-1}
              aria-label={sezione.titolo || undefined}
              className="scroll-mt-12 outline-none focus-visible:outline-none lg:scroll-mt-[4.75rem]"
            >
              {sezione.tipo === "capitolo" ? (
                <Capitolo capitolo={sezione} offerte={inCapitolo(sezione.offerte)} contesto={contesto} indice={capitoli.indexOf(sezione)} veste={veste} prezzo={cornice.stile.prezzo} />
              ) : (
                <Blocco blocco={sezione} pagina={pagina} offerte={sezione.tipo === "offerte" ? inOrdine(sezione.offerte) : []} contesto={contesto} onSfoglia={sfoglia} />
              )}
            </section>
          ))}
        </Ricerca>
        {inArrivo.length > 0 && <InArrivo volantini={inArrivo} />}
      </main>

      {vista.lettore && (
        <Finestra etichetta="Il volantino" onChiudi={chiudi} className="inset-0 h-full max-h-none w-full overflow-hidden">
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between gap-4 px-4 pt-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{volantino.nome}</p>
                <p className="text-sm text-stone-600">Tocca un prodotto per aprirlo</p>
              </div>
              <button type="button" aria-label="Chiudi" onClick={chiudi} className={PULSANTE_ICONA}>
                <Icona nome="chiudi" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <ConfineSfogliabile>
                <Suspense fallback={<p className="p-4">Apertura del volantino...</p>}>
                  <Sfogliabile
                    volantino={volantino}
                    offerte={offerte}
                    pagina={paginaAperta}
                    onPagina={setPaginaAperta}
                    scelta={ultimaOfferta}
                    onOfferta={id => {
                      setUltimaOfferta(id);
                      apriOfferta(id);
                    }}
                  />
                </Suspense>
              </ConfineSfogliabile>
            </div>
          </div>
        </Finestra>
      )}
      {vista.lista && <ListaSpesa voci={voci} pagina={pagina} onApri={apriOfferta} onChiudi={chiudi} />}
      {aperta && (
        <SchedaOfferta
          key={aperta.id}
          offerta={aperta}
          volantino={volantino}
          giorno={giorno}
          inLista={contesto.inLista.has(aperta.id)}
          onLista={onLista}
          onVedi={
            conSfogliabile && !vista.lettore
              ? numero => {
                  setUltimaOfferta(aperta.id);
                  sfoglia(numero);
                }
              : null
          }
          onChiudi={chiudi}
        />
      )}
    </div>
  );
}

// ─── Le altre pagine ────────────────────────────────────────────────

/** Una pagina senza volantino: il titolo gigante sul colore dell'insegna. */
function PaginaInsegna({ cornice, titolo, testo, children }: { cornice: CorniceSito; titolo: string; testo?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <Testata cornice={cornice} />
      <main className="flex-1">
        <div className={FONDO_MARCHIO}>
          <div className={`${CONTENITORE} ${SOTTO_LA_FASCIA[cornice.stile.fascia]} pb-10 sm:pb-16`}>
            <Titolo livello="h1" misura="apertura">
              {titolo}
            </Titolo>
            {testo && <div className="mt-4 flex max-w-prose flex-col items-start gap-6 text-lg sm:text-xl">{testo}</div>}
          </div>
        </div>
        {children}
      </main>
    </>
  );
}

const Pulsante = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className={PULSANTE}>
    {children}
  </a>
);

function Contenuto({ dati }: { dati: DatiPagina }) {
  const { cornice } = dati;
  switch (dati.tipo) {
    case "volantino":
      return <Volantino cornice={cornice} pagina={dati} />;
    case "scelta":
      return (
        <PaginaInsegna cornice={cornice} titolo="Dove fai la spesa?" testo="Prodotti e prezzi cambiano da un'insegna all'altra e da un'area all'altra.">
          <SceltaInsegna indirizzi={dati.indirizzi} />
        </PaginaInsegna>
      );
    case "in-arrivo":
      return <PaginaInsegna cornice={cornice} titolo={`Le offerte online arrivano ${testoGiorno("dal", dati.dal)}`} />;
    case "nessuna-offerta":
      return (
        <PaginaInsegna
          cornice={cornice}
          titolo="Nessuna offerta valida oggi"
          testo={
            <>
              <p>
                {dati.indirizzo && `${nomeIndirizzo(dati.indirizzo)}: `}
                {dati.prossimoDal ? `il prossimo volantino parte ${testoGiorno("il", dati.prossimoDal)}.` : "il prossimo volantino non è ancora uscito."}
              </p>
              {dati.indirizzo && <Pulsante href={RADICE_SITO}>Scegli un'altra insegna</Pulsante>}
            </>
          }
        />
      );
    case "privacy":
      return (
        <>
          <Testata cornice={cornice} />
          <main className="flex-1">
            <PaginaPrivacy testo={dati.testo} />
          </main>
        </>
      );
    case "non-trovata":
      return (
        <PaginaInsegna
          cornice={cornice}
          titolo="Questa pagina non c'è"
          testo={
            <>
              <p>L'indirizzo non è giusto, oppure il volantino non è più online.</p>
              <Pulsante href={RADICE_SITO}>Vai alle offerte</Pulsante>
            </>
          }
        />
      );
  }
}

/** Dall'anteprima le altre pagine del sito si aprono in un'altra scheda: quella dell'operatore resta dov'e'. */
const apriAltrove = (evento: MouseEvent) => {
  const collegamento = evento.target instanceof Element ? evento.target.closest<HTMLAnchorElement>("a[href^='/']") : null;
  if (collegamento) collegamento.target = "_blank";
};

/**
 * Il sito delle offerte: la stessa pagina dal server, nel browser del cliente e nelle anteprime interne.
 * Tutto quello che mostra sta in `dati`: nessuna data e nessuna misura del browser prima dell'aggancio.
 */
export function PaginaSito({ dati }: { dati: DatiPagina }) {
  return (
    <div
      // Sempre chiara, con corpo e interlinea espliciti: nell'anteprima quelli dell'app sono altri
      className="sempre-chiaro flex min-h-screen flex-col bg-white text-base font-normal leading-normal text-stone-900 antialiased"
      style={variabiliInsegna(dati.cornice.stile)}
      onClickCapture={dati.anteprima ? apriAltrove : undefined}
    >
      <noscript>
        <style>{".solo-js{display:none!important}.sito-oltre{display:flex!important}"}</style>
      </noscript>
      <Contenuto dati={dati} />
      <Piede {...dati.cornice} />
    </div>
  );
}
