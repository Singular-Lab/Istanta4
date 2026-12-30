import { useConferma } from "@/components/Base/ConfirmDialog";
import { twMerge } from "@/utils/twMerge";
import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { percorsoImmagineVeste } from "../../../../lib/sitoWeb/percorsi";
import type { AnteprimaRegia, Blocco, CapitoloDelVolantino, ContenutoRegia, SceltaCapitolo } from "../../../../lib/sitoWeb/regia/tipi";
import { rimettiFuoco } from "../rimettiFuoco";
import { AggiungiSezione } from "./AggiungiSezione";
import { AvvisoCapitolo } from "./AvvisoCapitolo";
import type { Pubblico } from "./ChiLoVede";
import { ComandiSezione } from "./ComandiSezione";
import { ConfermaScritta } from "./ConfermaScritta";
import { conBlocco, conCapitolo, conOfferteRimesse, riassegna, sceltaDi, senzaBlocco, senzaCapitolo, sposta } from "./contenuto";
import { ImpostazioniBlocco } from "./ImpostazioniBlocco";
import { ImpostazioniCapitolo } from "./ImpostazioniCapitolo";
import { NomeCapitolo } from "./NomeCapitolo";
import { RigaSezione } from "./RigaSezione";
import { ScritteDaConfermare } from "./ScritteDaConfermare";
import { isScrittaIncerta, orfaniDaSistemare, sezioniDi, type Altrove, type SezioneRegia } from "./sezioni";
import { SezioniOrfane } from "./SezioniOrfane";
import type { Cambia } from "./useBozzaRegia";

interface PannelloSezioniProps {
  capitoli: readonly CapitoloDelVolantino[];
  contenuto: ContenutoRegia;
  cambia: Cambia;
  prova: AnteprimaRegia | null;
  /** In quali altre aree sta una sezione che qui non c'è. */
  altroveDi: (idCapitolo: string) => Altrove;
  pubblico: Pubblico;
  /** Per i blocchi di tutte le promozioni. */
  pubblicoDiTutte: Pubblico;
  /** L'id della sezione aperta. */
  aperta: string | null;
  onApri: (id: string | null) => void;
}

/** Dove va il focus dentro una riga: il pulsante che la apre, il testo della sua scritta. */
const COMANDO = "[aria-expanded]";
const TESTO_SCRITTA = "[data-testo-scritta]";

/** Dove andrebbe una riga lasciata qui: sopra o sotto quella su cui passa. */
const arrivoDi = (evento: DragEvent<HTMLElement>, indice: number): number => {
  const { top, height } = evento.currentTarget.getBoundingClientRect();
  return evento.clientY > top + height / 2 ? indice + 1 : indice;
};

/** Le sezioni della pagina dall'alto in basso: quelle del volantino e quelle aggiunte dalla GDO. */
export function PannelloSezioni({ capitoli, contenuto, cambia, prova, altroveDi, pubblico, pubblicoDiTutte, aperta, onApri }: PannelloSezioniProps) {
  const elenco = useRef<HTMLOListElement>(null);
  const [annuncio, setAnnuncio] = useState("");
  const [trascinata, setTrascinata] = useState<string | null>(null);
  const [arrivo, setArrivo] = useState<number | null>(null);
  const { conferma, dialogoConferma } = useConferma();

  const sezioni = sezioniDi(contenuto, capitoli, prova);
  const ordine = sezioni.map(({ id }) => id);
  const orfani = orfaniDaSistemare(prova, contenuto);
  // Finché una sezione da ritrovare blocca le altre, ogni scelta si conserva: dice che la sezione è stata guardata
  const decisa = orfani.some(({ blocca }) => blocca);
  const base = prova?.pagina.tipo === "volantino" ? prova.pagina.volantino.baseImmagini : null;

  const scrittaDi = ({ id, capitolo }: SezioneRegia): string | null =>
    capitolo?.testata && base && !sceltaDi(contenuto.regia, id).senzaTestata ? percorsoImmagineVeste(base, capitolo.testata.impronta) : null;

  const vaiA = (id: string, a: number, nome: string) => {
    const posto = Math.max(0, Math.min(a, ordine.length - 1));
    if (ordine[posto] === id) return;
    const conFocus = document.activeElement?.closest("[data-sezione-riga]")?.getAttribute("data-sezione-riga") === id ? document.activeElement : null;
    flushSync(() => {
      cambia(attuale => sposta(attuale, ordine, id, posto));
      setAnnuncio(`${nome}: posizione ${posto + 1} di ${ordine.length}.`);
    });
    if (conFocus instanceof HTMLElement) rimettiFuoco(conFocus, conFocus.parentElement);
  };

  const daTastiera = (evento: KeyboardEvent, { id, nome }: SezioneRegia, indice: number) => {
    const posti: Readonly<Record<string, number>> = { ArrowUp: indice - 1, ArrowDown: indice + 1, Home: 0, End: ordine.length - 1 };
    if (!(evento.key in posti)) return;
    evento.preventDefault();
    vaiA(id, posti[evento.key], nome);
  };

  const lascia = () => {
    const partenza = trascinata === null ? -1 : ordine.indexOf(trascinata);
    if (trascinata !== null && arrivo !== null && partenza !== -1) {
      // Togliendola dal suo posto, quelle sotto salgono di uno
      vaiA(trascinata, arrivo > partenza ? arrivo - 1 : arrivo, sezioni[partenza].nome);
    }
    setTrascinata(null);
    setArrivo(null);
  };

  /** Apre una sezione e ci porta chi usa la tastiera, su `dove` (un selettore dentro la riga). */
  const porta = (id: string, dove: string, avviso: string) => {
    flushSync(() => {
      onApri(id);
      setAnnuncio(avviso);
    });
    const riga = elenco.current?.querySelector<HTMLElement>(`[data-sezione-riga="${id}"]`);
    const comando = riga?.querySelector<HTMLElement>(dove);
    comando?.focus({ preventScroll: true });
    // Di una scritta deve vedersi l'immagine insieme al campo: la sezione intera è più alta del pannello
    (comando?.closest("form") ?? riga)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  };

  const aggiungi = (blocco: Blocco) => {
    // Un'immagine arriva quando è caricata, fuori da un gesto: la riga deve esserci prima di andarci
    flushSync(() => cambia(attuale => conBlocco(attuale, { blocco, posizione: null })));
    porta(blocco.id, COMANDO, "Sezione aggiunta: completala qui.");
  };

  /** Dopo questa si passa alla scritta che segue nella pagina, poi a quelle saltate. */
  const allaProssima = (id: string) => {
    const altre = sezioni.filter(sezione => sezione.scritta === "da-confermare" && sezione.id !== id);
    const prossima = altre.find(sezione => ordine.indexOf(sezione.id) > ordine.indexOf(id)) ?? altre[0];
    if (prossima) porta(prossima.id, TESTO_SCRITTA, altre.length === 1 ? "Ne resta una." : `Ne restano ${altre.length}.`);
    else porta(id, COMANDO, "Non ci sono altre scritte da confermare.");
  };

  const elimina = async ({ id, nome, trovato }: SezioneRegia) => {
    const confermata = await conferma({
      title: "Eliminare la sezione?",
      subtitle: null,
      description: trovato?.posizione === null ? `"${nome}" non sarà più nella pagina.` : `"${nome}" sparisce da tutte le promozioni, non solo da questa.`,
      confirmLabel: "Elimina",
      icona: "Trash2",
    });
    if (!confermata) return;
    cambia(attuale => senzaBlocco(attuale, id));
    setAnnuncio(`Eliminata: ${nome}.`);
  };

  const cambiaCapitolo = (capitolo: CapitoloDelVolantino, modifica: Partial<SceltaCapitolo>) => cambia(attuale => conCapitolo(attuale, capitolo, modifica, decisa));

  const riassegnaA = (da: string, a: string) => {
    const capitolo = capitoli.find(({ id }) => id === a);
    if (capitolo) cambia(attuale => riassegna(attuale, da, capitolo));
  };

  return (
    <div className="divide-y divide-slate-100">
      <SezioniOrfane
        orfani={orfani}
        altroveDi={altroveDi}
        capitoli={capitoli}
        nomi={pubblicoDiTutte}
        onRiassegna={riassegnaA}
        onTogli={idCapitolo => cambia(attuale => senzaCapitolo(attuale, idCapitolo))}
      />
      <ScritteDaConfermare sezioni={sezioni} onApri={id => porta(id, TESTO_SCRITTA, "")} />
      <ol ref={elenco} aria-label="Sezioni della pagina" className="divide-y divide-slate-100">
        {sezioni.map((sezione, indice) => {
          const { id, capitolo, trovato, nome } = sezione;
          const scelta = sceltaDi(contenuto.regia, id);
          return (
            <li
              key={id}
              data-sezione-riga={id}
              onDragOver={evento => {
                if (trascinata === null) return;
                evento.preventDefault();
                setArrivo(arrivoDi(evento, indice));
              }}
              onDrop={evento => {
                evento.preventDefault();
                lascia();
              }}
              className={twMerge(
                trascinata === id && "opacity-50",
                arrivo === indice && "shadow-[inset_0_3px_0] shadow-primary",
                arrivo === indice + 1 && indice === sezioni.length - 1 && "shadow-[inset_0_-3px_0] shadow-primary"
              )}
            >
              <RigaSezione
                sezione={sezione}
                scritta={scrittaDi(sezione)}
                aperta={aperta === id}
                onApri={apri => onApri(apri ? id : null)}
                onNascondi={capitolo ? () => cambiaCapitolo(capitolo, { nascosto: !scelta.nascosto }) : null}
                posizione={`Posizione ${indice + 1} di ${sezioni.length}.`}
                onTasto={evento => daTastiera(evento, sezione, indice)}
                onAfferra={evento => {
                  evento.dataTransfer.effectAllowed = "move";
                  evento.dataTransfer.setData("text/plain", nome);
                  setTrascinata(id);
                }}
                onLascia={() => {
                  setTrascinata(null);
                  setArrivo(null);
                }}
              >
                {capitolo && (
                  <>
                    <AvvisoCapitolo
                      sezione={sezione}
                      onMostra={() => cambia(attuale => conOfferteRimesse(attuale, id, sezione.trattenute))}
                      onNascondi={() => cambiaCapitolo(capitolo, { nascosto: true })}
                    />
                    {isScrittaIncerta(capitolo, scelta) ? (
                      <ConfermaScritta
                        capitolo={capitolo}
                        scelta={scelta}
                        src={scrittaDi(sezione)}
                        onCambia={modifica => cambiaCapitolo(capitolo, modifica)}
                        onAvanti={() => allaProssima(id)}
                      />
                    ) : (
                      <NomeCapitolo capitolo={capitolo} scelta={scelta} onCambia={modifica => cambiaCapitolo(capitolo, modifica)} />
                    )}
                    <ImpostazioniCapitolo capitolo={capitolo} scelta={scelta} pubblico={pubblico} onCambia={modifica => cambiaCapitolo(capitolo, modifica)} />
                  </>
                )}
                {trovato && (
                  <ImpostazioniBlocco
                    trovato={trovato}
                    problema={sezione.problema}
                    pubblico={pubblico}
                    pubblicoDiTutte={pubblicoDiTutte}
                    onCambia={cambiato => cambia(attuale => conBlocco(attuale, cambiato))}
                  />
                )}
                <ComandiSezione
                  indice={indice}
                  quante={sezioni.length}
                  onSposta={posto => vaiA(id, posto, nome)}
                  onElimina={trovato ? () => void elimina(sezione) : null}
                />
              </RigaSezione>
            </li>
          );
        })}
      </ol>
      <AggiungiSezione contenuto={contenuto} onAggiungi={aggiungi} />
      <p role="status" className="sr-only">
        {annuncio}
      </p>
      {dialogoConferma}
    </div>
  );
}
