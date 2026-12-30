import Button from "@/components/Base/Button";
import CampoRicerca from "@/components/Base/CampoRicerca";
import Chip from "@/components/Base/Chip";
import { FormField, FormInput } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import MostraTutte from "@/components/Base/MostraTutte";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import { TestoVuoto } from "@/components/EmptyState";
import { useNotification } from "@/context/NotificationContext";
import { useRitocchi, useSalvaRitocchi } from "@/query/sitoWeb";
import { testoPrezzoOfferta } from "@/sito/Prezzo";
import { formatNumero } from "@/utils/format";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { paginaSitoWeb, percorsoRitaglio, testoPeriodo } from "../../../lib/sitoWeb/percorsi";
import {
  TIPI_RITOCCO,
  type ModificaRitocchi,
  type OffertaPubblica,
  type ProdottoRitoccabile,
  type Ritocco,
  type RitocchiVolantino as DatiRitocchi,
  type TipoRitocco,
  type VolantinoInElenco,
} from "../../../lib/sitoWeb/tipi";
import { LUNGHEZZE_MASSIME, problemaRitocchi } from "../../../lib/sitoWeb/validatori";
import { unisci, unisciElenco } from "./regia/unisci";
import { rimettiFuoco } from "./rimettiFuoco";
import { BarraSalvataggio, useBozza } from "./SchedaImpostazioni";

/** Prodotti mostrati prima di "Mostra tutti": ognuno ha la sua immagine. */
const PRODOTTI_INIZIALI = 30;

/** I ritocchi come si modificano: le chiavi dei prodotti, e gli orfani da togliere. */
interface Bozza {
  /** In ordine. */
  evidenza: string[];
  nascosti: string[];
  /** Un testo vuoto è una nota aperta e non ancora scritta. */
  note: Record<string, string>;
  orfaniTolti: Array<Pick<Ritocco, "chiave" | "tipo">>;
}

const isStesso = (a: Bozza["orfaniTolti"][number], b: Bozza["orfaniTolti"][number]) => a.chiave === b.chiave && a.tipo === b.tipo;

const ritoccoDi = (prodotto: ProdottoRitoccabile, tipo: TipoRitocco) => prodotto.ritocchi.find((ritocco) => ritocco.tipo === tipo);

const bozzaDa = ({ prodotti }: DatiRitocchi): Bozza => {
  const posizione = (prodotto: ProdottoRitoccabile) => Number(ritoccoDi(prodotto, "evidenza")?.valore);
  return {
    evidenza: prodotti
      .filter((prodotto) => ritoccoDi(prodotto, "evidenza"))
      .sort((a, b) => posizione(a) - posizione(b))
      .map(({ chiave }) => chiave),
    nascosti: prodotti.filter((prodotto) => ritoccoDi(prodotto, "nascondi")).map(({ chiave }) => chiave),
    note: Object.fromEntries(prodotti.flatMap((prodotto) => {
      const nota = ritoccoDi(prodotto, "nota");
      return nota ? [[prodotto.chiave, nota.valore ?? ""]] : [];
    })),
    orfaniTolti: [],
  };
};

/** Le scelte di due persone, prodotto per prodotto: quello che un'altra ha nascosto resta nascosto. */
const unisciBozze = (base: Bozza, mia: Bozza, sua: Bozza): Bozza => {
  const nascosti = unisciElenco(base.nascosti, mia.nascosti, sua.nascosti);
  return {
    nascosti,
    evidenza: unisciElenco(base.evidenza, mia.evidenza, sua.evidenza).filter((chiave) => !nascosti.includes(chiave)),
    note: unisci(base.note, mia.note, sua.note),
    orfaniTolti: mia.orfaniTolti,
  };
};

/** Cosa va scritto perché i ritocchi salvati diventino quelli della bozza. */
const modificaDa = ({ prodotti }: DatiRitocchi, { evidenza, nascosti, note, orfaniTolti }: Bozza): ModificaRitocchi => {
  const modifica: ModificaRitocchi = { salva: [], togli: [...orfaniTolti] };
  for (const prodotto of prodotti) {
    const { chiave, ritocchi } = prodotto;
    const posizione = evidenza.indexOf(chiave) + 1;
    // undefined: il prodotto non ha quel ritocco
    const voluti: Record<TipoRitocco, string | null | undefined> = {
      evidenza: posizione > 0 ? String(posizione) : undefined,
      nascondi: nascosti.includes(chiave) ? null : undefined,
      nota: note[chiave]?.trim(),
    };
    for (const tipo of TIPI_RITOCCO) {
      const valore = voluti[tipo];
      const salvato = ritoccoDi(prodotto, tipo);
      if (salvato?.valore === valore) continue;
      // Un ritocco può essere arrivato qui con la chiave di un altro prodotto dello stesso box: si cambia quello
      if (valore === undefined) modifica.togli.push(...ritocchi.filter((ritocco) => ritocco.tipo === tipo).map((ritocco) => ({ chiave: ritocco.chiave, tipo })));
      else modifica.salva.push({ chiave: salvato?.chiave ?? chiave, tipo, valore });
    }
  }
  return modifica;
};

/* ---------- Testi ---------- */

const nomeOfferta = ({ nome, marca, formato }: OffertaPubblica) => [marca, nome, formato].filter(Boolean).join(" ");
const nomeProdotto = ({ offerte }: ProdottoRitoccabile) => nomeOfferta(offerte[0]);

const dettagliOfferta = (offerta: OffertaPubblica) =>
  [testoPrezzoOfferta(offerta), offerta.posizioni.length > 0 && `pagina ${offerta.posizioni.map(({ pagina }) => pagina).join(", ")}`]
    .filter(Boolean)
    .join(", ");

const semplice = (testo: string) => testo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Un prodotto che non è più nel volantino non ha un nome: resta la sua chiave, un codice o i testi stampati. */
const nomeDellaChiave = (chiave: string): string => {
  if (!chiave.startsWith("d-")) return `codice ${chiave.replace(/^c-/, "")}`;
  try {
    const byte = Uint8Array.from(atob(chiave.slice(2).replace(/-/g, "+").replace(/_/g, "/")), (carattere) => carattere.charCodeAt(0));
    return new TextDecoder().decode(byte).split("|").filter(Boolean).join(", ");
  } catch {
    return chiave;
  }
};

const testoOrfano = ({ tipo, valore, chiave }: Ritocco) => {
  const cosa = { evidenza: "In evidenza", nascondi: "Nascosta", nota: `Nota "${valore}"` }[tipo];
  return `${cosa}: ${nomeDellaChiave(chiave)}`;
};

/* ---------- Pagina ---------- */

interface RitocchiVolantinoProps {
  idKit: string;
  /** Assente quando il volantino non è più fra quelli del sito. */
  volantino: VolantinoInElenco | undefined;
  onModifiche: (daSalvare: boolean) => void;
}

/** I ritocchi alle offerte di un volantino: cosa mettere in evidenza, cosa nascondere, cosa annotare. */
export function RitocchiVolantino({ idKit, volantino, onModifiche }: RitocchiVolantinoProps) {
  const ritocchi = useRitocchi(idKit);

  return (
    // Un campo che riceve il focus si ferma sopra la barra di salvataggio, non sotto
    <div className="flex flex-col gap-6 [&_:is(button,input)]:scroll-mb-32">
      <div className="box p-5">
        <Button as={Link} to={paginaSitoWeb("volantini")} variant="outline-secondary" size="sm" className="mb-3">
          <Lucide icon="ArrowLeft" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          Tutti i volantini
        </Button>
        <h2 className="title-section">Ritocchi{volantino && `: ${volantino.nome}`}</h2>
        <p className="text-sm text-slate-500">
          {volantino && `${volantino.promo}, ${testoPeriodo(volantino.dal, volantino.al)}. `}
          Valgono appena li salvi, senza aggiornare il sito. Nomi, descrizioni, prezzi e sconti restano quelli stampati: si correggono nel kit.
        </p>
      </div>
      {ritocchi.isPending ? (
        <div role="status">
          <span className="sr-only">Caricamento delle offerte...</span>
          <Skeleton className="h-96 rounded-card" />
        </div>
      ) : ritocchi.isError ? (
        <PageError compatta titolo="Offerte non caricate" motivo={ritocchi.error.message} onRiprova={() => ritocchi.refetch()} />
      ) : (
        <Ritocchi idKit={idKit} dati={ritocchi.data} onModifiche={onModifiche} />
      )}
    </div>
  );
}

function Ritocchi({ idKit, dati, onModifiche }: { idKit: string; dati: DatiRitocchi; onModifiche: (daSalvare: boolean) => void }) {
  const { notifica } = useNotification();
  const salva = useSalvaRitocchi(idKit);
  const salvati = useMemo(() => bozzaDa(dati), [dati]);
  const { bozza, modificata, cambiatiDaAltri, cambia, riallinea, annulla } = useBozza(salvati, (base, mia, sua) => {
    const unita = unisciBozze(base, mia, sua);
    // Un ritocco che ha ritrovato il suo prodotto non è più da togliere: se lo nascondeva, tornerebbe sul sito
    return { ...unita, orfaniTolti: unita.orfaniTolti.filter((tolto) => dati.orfani.some((orfano) => isStesso(orfano, tolto))) };
  });
  const elencoEvidenza = useRef<HTMLOListElement>(null);
  const [ricerca, setRicerca] = useState("");
  const [soloRitoccate, setSoloRitoccate] = useState(false);
  const [tutte, setTutte] = useState(false);

  useEffect(() => {
    onModifiche(modificata);
    return () => onModifiche(false);
  }, [modificata, onModifiche]);

  const { baseImmagini, prodotti, orfani } = dati;
  const perChiave = useMemo(() => new Map(prodotti.map((prodotto) => [prodotto.chiave, prodotto])), [prodotti]);
  const inEvidenza = bozza.evidenza.flatMap((chiave) => perChiave.get(chiave) ?? []);
  const orfaniRimasti = orfani.filter((orfano) => !bozza.orfaniTolti.some((tolto) => isStesso(orfano, tolto)));

  const ritoccato = ({ chiave }: ProdottoRitoccabile) => bozza.evidenza.includes(chiave) || bozza.nascosti.includes(chiave) || chiave in bozza.note;
  const parole = semplice(ricerca).split(/\s+/).filter(Boolean);
  const trovati = prodotti.filter((prodotto) => {
    if (soloRitoccate && !ritoccato(prodotto)) return false;
    const testo = semplice(prodotto.offerte.map(nomeOfferta).join(" "));
    return parole.every((parola) => testo.includes(parola));
  });

  const senza = (chiavi: string[], chiave: string) => chiavi.filter((altra) => altra !== chiave);
  // Un'offerta nascosta non può stare in evidenza: vale l'ultima scelta
  const alternaEvidenza = (chiave: string) =>
    cambia(
      bozza.evidenza.includes(chiave)
        ? { evidenza: senza(bozza.evidenza, chiave) }
        : { evidenza: [...bozza.evidenza, chiave], nascosti: senza(bozza.nascosti, chiave) }
    );
  const alternaNascosta = (chiave: string) =>
    cambia(
      bozza.nascosti.includes(chiave)
        ? { nascosti: senza(bozza.nascosti, chiave) }
        : { nascosti: [...bozza.nascosti, chiave], evidenza: senza(bozza.evidenza, chiave) }
    );
  const scriviNota = (chiave: string, nota: string | null) => {
    const { [chiave]: _tolta, ...altre } = bozza.note;
    cambia({ note: nota === null ? altre : { ...bozza.note, [chiave]: nota } });
  };

  const sposta = (evento: MouseEvent<HTMLButtonElement>, indice: number, di: 1 | -1) => {
    const evidenza = inEvidenza.map(({ chiave }) => chiave);
    [evidenza[indice], evidenza[indice + di]] = [evidenza[indice + di], evidenza[indice]];
    cambia({ evidenza });
    const premuto = evento.currentTarget;
    const riga = premuto.closest("li");
    requestAnimationFrame(() => rimettiFuoco(premuto, riga));
  };

  const modifica = modificaDa(dati, bozza);

  return (
    <>
      {orfaniRimasti.length > 0 && (
        <Sezione
          icona="TriangleAlert"
          titolo="Ritocchi senza il loro prodotto"
          descrizione="Il volantino è cambiato e questi prodotti non ci sono più, o hanno un altro codice. Se uno era nascosto, controlla che non si veda sul sito con il codice nuovo."
        >
          <ul className="divide-y divide-slate-100">
            {orfaniRimasti.map((orfano) => (
              <li key={`${orfano.tipo} ${orfano.chiave}`} className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0">
                <span className="min-w-0 text-sm text-slate-700 [overflow-wrap:anywhere]">{testoOrfano(orfano)}</span>
                <Button
                  type="button"
                  variant="outline-secondary"
                  size="sm"
                  className="flex-none"
                  aria-label={`Togli il ritocco ${testoOrfano(orfano)}`}
                  onClick={() => cambia({ orfaniTolti: [...bozza.orfaniTolti, { chiave: orfano.chiave, tipo: orfano.tipo }] })}
                >
                  Togli
                </Button>
              </li>
            ))}
          </ul>
        </Sezione>
      )}

      <Sezione icona="Star" titolo="In evidenza" descrizione="Sul sito stanno nella sezione In evidenza, in quest'ordine.">
        {inEvidenza.length === 0 ? (
          <TestoVuoto>Nessuna offerta in evidenza: sceglile dall'elenco qui sotto.</TestoVuoto>
        ) : (
          <ol ref={elencoEvidenza} tabIndex={-1} className="divide-y divide-slate-100 outline-none">
            {inEvidenza.map((prodotto, indice) => {
              const nome = nomeProdotto(prodotto);
              return (
                <li key={prodotto.chiave} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                  <span className="w-6 flex-none text-right text-sm tabular-nums text-slate-500">{indice + 1}</span>
                  <span className="min-w-0 flex-1 text-sm font-medium text-slate-800">{nome}</span>
                  <span className="flex flex-none gap-1">
                    <IconButton icona="ArrowUp" etichetta={`Sposta su ${nome}`} disabled={indice === 0} onClick={(evento) => sposta(evento, indice, -1)} />
                    <IconButton
                      icona="ArrowDown"
                      etichetta={`Sposta giù ${nome}`}
                      disabled={indice === inEvidenza.length - 1}
                      onClick={(evento) => sposta(evento, indice, 1)}
                    />
                    <IconButton
                      icona="X"
                      etichetta={`Togli ${nome} dall'evidenza`}
                      onClick={() => {
                        // Il pulsante premuto sparisce con la riga: chi usa la tastiera resta nell'elenco
                        elencoEvidenza.current?.focus({ preventScroll: true });
                        alternaEvidenza(prodotto.chiave);
                      }}
                    />
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </Sezione>

      <Sezione icona="ListChecks" titolo="Offerte del volantino" descrizione="Un ritocco vale per tutte le offerte del volantino con quel prodotto.">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <CampoRicerca etichetta="Cerca un'offerta" placeholder="Nome o marca" value={ricerca} onChange={setRicerca} />
          <Chip etichetta="Solo quelle ritoccate" selezionato={soloRitoccate} conteggio={prodotti.filter(ritoccato).length} onClick={() => setSoloRitoccate(!soloRitoccate)} />
        </div>
        {trovati.length === 0 ? (
          <TestoVuoto>{prodotti.length === 0 ? "Questo volantino non ha offerte da ritoccare." : "Nessuna offerta trovata."}</TestoVuoto>
        ) : (
          <>
            <ul id="offerte-da-ritoccare" className="divide-y divide-slate-100">
              {trovati.slice(0, tutte ? undefined : PRODOTTI_INIZIALI).map((prodotto) => (
                <Prodotto
                  key={prodotto.chiave}
                  prodotto={prodotto}
                  baseImmagini={baseImmagini}
                  inEvidenza={bozza.evidenza.includes(prodotto.chiave)}
                  nascosto={bozza.nascosti.includes(prodotto.chiave)}
                  nota={bozza.note[prodotto.chiave] ?? null}
                  onEvidenza={() => alternaEvidenza(prodotto.chiave)}
                  onNascondi={() => alternaNascosta(prodotto.chiave)}
                  onNota={(nota) => scriviNota(prodotto.chiave, nota)}
                />
              ))}
            </ul>
            <MostraTutte totale={trovati.length} iniziali={PRODOTTI_INIZIALI} aperto={tutte} onCambia={setTutte} controlla="offerte-da-ritoccare" className="mt-4" />
          </>
        )}
      </Sezione>

      {modificata && (
        <BarraSalvataggio
          problema={problemaRitocchi(modifica)}
          cambiatiDaAltri={cambiatiDaAltri}
          inCorso={salva.isPending}
          onSalva={() =>
            salva.mutate(modifica, {
              onSuccess: () => {
                annulla();
                notifica.successo("Ritocchi salvati", "Sono già sul sito, se il volantino è visibile.");
              },
              onError: (errore) => notifica.errore("Ritocchi non salvati", errore.message),
            })
          }
          onAnnulla={annulla}
          onRiallinea={riallinea}
        />
      )}
    </>
  );
}

interface ProdottoProps {
  prodotto: ProdottoRitoccabile;
  baseImmagini: string;
  inEvidenza: boolean;
  nascosto: boolean;
  /** Null: nessuna nota. */
  nota: string | null;
  onEvidenza: () => void;
  onNascondi: () => void;
  onNota: (nota: string | null) => void;
}

function Prodotto({ prodotto, baseImmagini, inEvidenza, nascosto, nota, onEvidenza, onNascondi, onNota }: ProdottoProps) {
  const { offerte, chiave } = prodotto;
  const nome = nomeProdotto(prodotto);
  const conRitaglio = offerte.find(({ haRitaglio }) => haRitaglio);

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row">
      <div className="flex h-20 w-20 flex-none items-center justify-center overflow-hidden rounded-control border border-slate-200 bg-bianco">
        {conRitaglio ? (
          <img src={percorsoRitaglio(baseImmagini, conRitaglio.id, "piccolo")} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
        ) : (
          <Lucide icon="Image" aria-hidden="true" className="h-6 w-6 text-slate-400" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-800">{nome}</p>
        {offerte.map((offerta) => (
          <p key={offerta.id} className="text-sm text-slate-500">
            {dettagliOfferta(offerta)}
          </p>
        ))}
        {offerte.length > 1 && <p className="text-sm text-slate-600">Il ritocco vale per tutte e {formatNumero(offerte.length)} le offerte.</p>}
        <div role="group" aria-label={`Ritocchi di ${nome}`} className="mt-2 flex flex-wrap gap-2">
          <Chip etichetta="In evidenza" selezionato={inEvidenza} onClick={onEvidenza} />
          <Chip etichetta="Nascosta" selezionato={nascosto} onClick={onNascondi} />
          <Chip etichetta="Nota" selezionato={nota !== null} onClick={() => onNota(nota === null ? "" : null)} />
        </div>
        {nascosto && <p className="mt-2 text-sm text-slate-600">Resta stampato nella pagina del volantino.</p>}
        {nota !== null && (
          <FormField
            etichetta="Nota breve"
            className="mt-3 max-w-xl"
            errore={nota.trim() && problemaRitocchi({ salva: [{ chiave, tipo: "nota", valore: nota }], togli: [] })}
          >
            <FormInput type="text" autoFocus={nota === ""} maxLength={LUNGHEZZE_MASSIME.nota} value={nota} onChange={(evento) => onNota(evento.target.value)} />
          </FormField>
        )}
      </div>
    </li>
  );
}
