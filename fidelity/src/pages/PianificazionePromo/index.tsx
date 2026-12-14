import Alert from "@/components/Base/Alert";
import { CampoData } from "@/components/Base/Data";
import { ANELLO_FOCUS } from "@/components/Base/focus";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Pagina from "@/components/Base/Pagina";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import StatusBadge from "@/components/Base/StatusBadge";
import EmptyState from "@/components/EmptyState";
import {
  ComandiLineaDelTempo,
  DettaglioGiorno,
  FiltriLineaDelTempo,
  LineaDelTempo,
  NoteLineaDelTempo,
  PannelloLaterale,
  useInquadratura,
  useStatoLineaDelTempo,
  type TrascinamentoDate,
} from "@/components/LineaDelTempo";
import withSessionCheck from "@/components/SessionChecker";
import { PERMISSIONS } from "@/constants/permissions";
import { usePermission } from "@/context/PermissionContext";
import { useNoteDegliAnni, useNoteDellaPromo } from "@/query/noteLineaDelTempo";
import { usePianificazionePromo } from "@/query/promoNelTempo";
import { formatNumero } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import { useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { percorsoPromo } from "../../../lib/materiali/periodi";
import { conFiltri, filtraPromozioni, kitFiltrati, opzioniFiltri } from "../../../lib/pianificazione/filtri";
import { giornoBreve, periodoBreve } from "../../../lib/pianificazione/lineaDelTempo";
import { stesseDate } from "../../../lib/pianificazione/modificheDate";
import { fasiPromo, kitPerStato, type PromoPianificazione } from "../../../lib/pianificazione/pianificazione";
import type { KitAvanzamento } from "../../../lib/produzione/avanzamento";
import { COLORE_STATO_KIT, KitDellaPromo, LEGENDA_STATO_KIT, MOTIVO_NON_AVVIATI } from "../AvanzamentoProduzione/ElencoPromo";
import { BarraModifiche, useIndietroDaTastiera } from "./BarraModifiche";
import { conDate, eventiDelGiorno, LEGENDA_PIANIFICAZIONE, rigaPianificazione, testoConsegna, testoKit } from "./modello";
import { datePromo, useModificheDate } from "./useModificheDate";

const DESCRIZIONE =
  "Le promozioni della tua GDO nel tempo, con la lavorazione, la consegna dei materiali, la visibilità anticipata e la validità, e lo stato dei loro kit.";

type Pannello = { tipo: "promo"; id: string } | { tipo: "giorno"; giorno: string };

function InCaricamento() {
  return (
    <div role="status" className="space-y-3 p-5">
      <span className="sr-only">Caricamento della pianificazione...</span>
      {Array.from({ length: 6 }, (_, indice) => (
        <Skeleton key={indice} className="h-14" />
      ))}
    </div>
  );
}

/** I kit per stato in una barra sottile, con il conto a parole accanto. */
function BarraKit({ kit }: { kit: KitAvanzamento[] }) {
  const stati = kitPerStato(kit);
  const descrizione = stati.map(({ stato, numero }) => `${numero} ${LEGENDA_STATO_KIT[stato].toLowerCase()}`).join(", ");
  return (
    <span className="mt-1 flex items-center gap-2">
      {kit.length > 0 && (
        <span role="img" aria-label={`Kit per stato: ${descrizione}`} title={descrizione} className="flex h-1.5 w-16 flex-none gap-px overflow-hidden rounded-full bg-slate-200">
          {stati.map(({ stato, numero }) => (
            <span key={stato} className={twMerge("h-full", COLORE_STATO_KIT[stato])} style={{ flexGrow: numero }} />
          ))}
        </span>
      )}
      <span>{testoKit(kit)}</span>
    </span>
  );
}

/** Sotto il nome della promozione: stato, GDO, consegna e kit. */
function Sottotitolo({ promo, kit }: { promo: PromoPianificazione; kit: KitAvanzamento[] }) {
  const consegna = testoConsegna(promo);
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusBadge dominio="promo" stato={promo.stato} />
        {promo.nomeGdo && <span>{promo.nomeGdo}</span>}
      </span>
      <span className={twMerge("mt-1 block", consegna.allarme && "font-semibold text-danger")}>{consegna.testo}</span>
      <BarraKit kit={kit} />
    </>
  );
}

/** I kit della promozione, come in Avanzamento produzione; l'avviso se mancano quelli non avviati. */
function KitPianificati({ promo, kit, puoAprire }: { promo: PromoPianificazione; kit: KitAvanzamento[]; puoAprire: boolean }) {
  return (
    <section aria-label="Kit della promozione" className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-700">Kit</h3>
      {!promo.nonAvviatiDisponibili && (
        <Alert variant="soft-warning" icona="TriangleAlert">
          {MOTIVO_NON_AVVIATI}
        </Alert>
      )}
      {kit.length > 0 ? (
        <KitDellaPromo promo={promo} kit={kit} puoAprire={puoAprire} />
      ) : (
        <p className="text-sm text-slate-500">La promozione non ha ancora kit previsti{promo.kit.length > 0 ? " per questi filtri" : ""}.</p>
      )}
    </section>
  );
}

interface DateProps {
  promo: PromoPianificazione;
  modificabile: boolean;
  onCambia: (campo: "dal" | "al" | "consegna", giorno: string) => void;
}

/** Le date delle fasi: con "promo.modifica" si cambiano col calendario, come trascinando sulla linea del tempo. */
function DateDellaPromo({ promo, modificabile, onCambia }: DateProps) {
  const id = useId();
  const fasi = fasiPromo(promo);
  if (!modificabile) {
    return (
      <section aria-label="Date della promozione" className="space-y-1 text-sm text-slate-700">
        <h3 className="text-sm font-semibold text-slate-700">Date</h3>
        <p>Valida {periodoBreve(fasi.validita.dal, fasi.validita.al)}</p>
        {fasi.visibilita && <p>Visibile in anticipo dal {giornoBreve(fasi.visibilita.dal)}</p>}
        <p>{fasi.consegna ? `Consegna dei materiali il ${giornoBreve(fasi.consegna.giorno)}` : "Senza data di consegna"}</p>
        {fasi.lavorazione && <p>In lavorazione dal {giornoBreve(fasi.lavorazione.dal)}</p>}
      </section>
    );
  }
  const campo = (chiave: "dal" | "al" | "consegna", etichetta: string, valore: string) => (
    <div>
      <label htmlFor={`${id}-${chiave}`} className="mb-1 block text-xs font-medium text-slate-600">
        {etichetta}
      </label>
      <CampoData id={`${id}-${chiave}`} formInputSize="sm" value={valore} onChange={giorno => giorno && onCambia(chiave, giorno)} />
    </div>
  );
  return (
    <section aria-label="Date della promozione" className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-700">Date</h3>
      <div className="grid grid-cols-2 gap-2">
        {campo("dal", "Inizio validità", promo.dal)}
        {campo("al", "Fine validità", promo.al)}
        {promo.consegna && campo("consegna", "Consegna dei materiali", promo.consegna)}
      </div>
      <p className="text-xs text-slate-500">
        {fasi.visibilita ? `Visibile in anticipo dal ${giornoBreve(fasi.visibilita.dal)}. ` : ""}
        Le date cambiate restano da salvare in fondo alla pagina.
      </p>
    </section>
  );
}

interface DettaglioPromoProps {
  promo: PromoPianificazione;
  kit: KitAvanzamento[];
  puoAprire: boolean;
  modificabile: boolean;
  onCambia: (campo: "dal" | "al" | "consegna", giorno: string) => void;
}

/** Il dettaglio a lato di una promozione: date, kit, collegamento alla promozione e note. */
function DettaglioPromo({ promo, kit, puoAprire, modificabile, onCambia }: DettaglioPromoProps) {
  const note = useNoteDellaPromo(promo.id);
  return (
    <>
      <DateDellaPromo promo={promo} modificabile={modificabile} onCambia={onCambia} />
      {puoAprire && (
        <Link to={percorsoPromo(promo.id, promo.stato)} className={twMerge("inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline", ANELLO_FOCUS)}>
          Apri la promozione
          <Lucide icon="ArrowRight" aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      )}
      <KitPianificati promo={promo} kit={kit} puoAprire={puoAprire} />
      <NoteLineaDelTempo
        titolo="Note della promozione"
        note={note.data?.note}
        caricamento={note.isPending}
        errore={note.isError ? note.error?.message || "Le note non sono state caricate." : null}
        bersaglio={{ idPromo: promo.id }}
        etichettaNuova="Nuova nota sulla promozione"
        nonScrivibile={null}
      />
    </>
  );
}

/**
 * Pianificazione promo (Produzione): la linea del tempo continua delle promozioni della GDO con le
 * fasi di ognuna, lo stato e i kit. Scegliendo una promozione o un giorno il dettaglio si apre a lato;
 * con "promo.modifica" le date si spostano trascinando e restano da salvare.
 */
function PianificazionePromo() {
  // Promozione e kit si aprono nelle pagine delle promozioni: senza quel permesso si leggono soltanto
  const puoAprire = usePermission(PERMISSIONS.PROMO.VISUALIZZA);
  const puoModificare = usePermission(PERMISSIONS.PROMO.MODIFICA);
  const stato = useStatoLineaDelTempo();
  const { filtri, oggi } = stato;
  const vista = useInquadratura(oggi);
  const idPannello = useId();
  const [pannello, setPannello] = useState<Pannello | null>(null);
  const modifiche = useModificheDate();

  const pianificazione = usePianificazionePromo(vista.anni);
  const noteGiorni = useNoteDegliAnni(vista.anni, stato.note);
  const tutte = useMemo(() => pianificazione.data?.promozioni ?? [], [pianificazione.data]);
  const opzioni = useMemo(() => opzioniFiltri(tutte), [tutte]);
  const filtrate = useMemo(() => filtraPromozioni(tutte, filtri), [tutte, filtri]);
  const { dateDi } = modifiche;
  const promozioni = useMemo(() => filtrate.map(promo => conDate(promo, dateDi(promo), oggi)), [filtrate, dateDi, oggi]);
  const righe = useMemo(
    () =>
      promozioni.map((promo, indice) => {
        // filtrate e promozioni hanno lo stesso ordine: filtrate[indice] ha le date salvate
        const salvate = datePromo(filtrate[indice]);
        const prima = stesseDate(salvate, datePromo(promo)) ? null : salvate;
        return rigaPianificazione(promo, <Sottotitolo promo={promo} kit={kitFiltrati(promo.kit, filtri)} />, modifiche.modifiche.has(promo.id), prima);
      }),
    [promozioni, filtrate, filtri, modifiche.modifiche]
  );
  const perGiorno = useMemo(() => {
    const conti = new Map<string, number>();
    for (const nota of noteGiorni.data?.note ?? []) if (nota.giorno) conti.set(nota.giorno, (conti.get(nota.giorno) ?? 0) + 1);
    return conti;
  }, [noteGiorni.data]);

  // La promozione aperta resta nel dettaglio anche quando esce dagli anni caricati
  const ultimaAperta = useRef<PromoPianificazione | null>(null);
  const aperta = pannello?.tipo === "promo" ? (promozioni.find(promo => promo.id === pannello.id) ?? (ultimaAperta.current?.id === pannello.id ? ultimaAperta.current : null)) : null;
  ultimaAperta.current = aperta;
  const originale = (id: string) => tutte.find(promo => promo.id === id);

  const trascinamento: TrascinamentoDate | null =
    puoModificare && !modifiche.inSalvataggio
      ? {
          onAnteprima: (id, tipo, giorni) => modifiche.anteprima({ id, tipo, giorni }),
          onFine: (id, tipo, giorni) => {
            const promo = originale(id);
            if (promo) modifiche.trascina(promo, tipo, giorni);
          },
          onAnnulla: () => modifiche.anteprima(null),
        }
      : null;

  const apri = (id: string) => setPannello(attuale => (attuale?.tipo === "promo" && attuale.id === id ? null : { tipo: "promo", id }));
  useIndietroDaTastiera(trascinamento !== null, modifiche.indietro);

  const corpo = (() => {
    if (pianificazione.isPending) return <InCaricamento />;
    if (pianificazione.isError) {
      return (
        <div className="p-5">
          <PageError
            titolo="Pianificazione non caricata"
            motivo={pianificazione.error?.message || "Il servizio non ha restituito le promozioni del periodo."}
            onRiprova={pianificazione.isFetching ? undefined : () => pianificazione.refetch()}
          />
        </div>
      );
    }
    const vuoto =
      tutte.length === 0 ? (
        <EmptyState
          compatta
          icon="CalendarRange"
          title={`Nessuna promozione nel ${vista.anni.map(anno => anno.dal.slice(0, 4)).join(" e nel ")}`}
          description="Scorri verso un altro anno, usa il navigatore o scegli un altro giorno."
        />
      ) : (
        <EmptyState compatta icon="SearchX" title="Nessuna promozione con questi filtri" description="Cambia la ricerca o azzera i filtri." />
      );
    return (
      <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start">
        <LineaDelTempo
          className={twMerge("min-w-0 flex-1 transition-opacity duration-150", pianificazione.isPlaceholderData && "opacity-60")}
          righe={righe}
          inquadratura={vista.inquadratura}
          onInquadratura={vista.cambia}
          onLarghezza={vista.misura}
          oggi={oggi}
          ricorrenze={stato.ricorrenze}
          titolo="Pianificazione delle promozioni"
          nomeColonna="Promozione"
          legenda={LEGENDA_PIANIFICAZIONE}
          scelta={aperta?.id ?? null}
          onApri={apri}
          idPannello={idPannello}
          note={stato.note ? { perGiorno, giornoScelto: pannello?.tipo === "giorno" ? pannello.giorno : null, onGiorno: giorno => setPannello({ tipo: "giorno", giorno }) } : null}
          trascinamento={trascinamento}
          vuoto={vuoto}
          periodo={vista.caricato}
          segui={vista.segui}
          aggiornando={pianificazione.isPlaceholderData}
        />
        {aperta && (
          <PannelloLaterale
            id={idPannello}
            chiave={aperta.id}
            titolo={aperta.nome || "Promozione senza nome"}
            sottotitolo={<Sottotitolo promo={aperta} kit={kitFiltrati(aperta.kit, filtri)} />}
            onChiudi={() => setPannello(null)}
          >
            <DettaglioPromo
              promo={aperta}
              kit={kitFiltrati(aperta.kit, filtri)}
              puoAprire={puoAprire}
              modificabile={trascinamento !== null}
              onCambia={(campo, giorno) => {
                const promo = originale(aperta.id);
                if (promo) modifiche.imposta(promo, campo, giorno);
              }}
            />
          </PannelloLaterale>
        )}
        {pannello?.tipo === "giorno" && (
          <PannelloLaterale id={idPannello} chiave={pannello.giorno} titolo={giornoBreve(pannello.giorno)} onChiudi={() => setPannello(null)}>
            <DettaglioGiorno giorno={pannello.giorno} eventi={eventiDelGiorno(promozioni, pannello.giorno)} onApri={apri} />
          </PannelloLaterale>
        )}
      </div>
    );
  })();

  const conteggio =
    conFiltri(filtri) && !pianificazione.isPending ? `${formatNumero(filtrate.length)} di ${formatNumero(tutte.length)}` : formatNumero(tutte.length);

  return (
    <Pagina titolo="Pianificazione promo" descrizione={DESCRIZIONE} azioni={<ComandiLineaDelTempo oggi={oggi} vista={vista} />}>
      <Sezione
        senzaPadding
        titolo={
          <>
            Promozioni {!pianificazione.isPending && <span className="font-normal tabular-nums text-slate-500">{conteggio}</span>}
          </>
        }
        descrizione={
          puoModificare
            ? "Le righe sono le promozioni degli anni del navigatore e restano ferme mentre scorri nel tempo: Shift e rotella o trascinamento dello sfondo, Ctrl e rotella per lo zoom. Scegli una promozione per il dettaglio a lato; trascina la barra, i suoi bordi o il rombo della consegna per cambiare le date (al tocco, tieni premuto), Ctrl+Z per tornare indietro."
            : "Le righe sono le promozioni degli anni del navigatore e restano ferme mentre scorri nel tempo: Shift e rotella o trascinamento dello sfondo, Ctrl e rotella per lo zoom. Scegli una promozione per il dettaglio a lato."
        }
        aria-busy={pianificazione.isFetching || undefined}
      >
        <FiltriLineaDelTempo stato={stato} opzioni={opzioni} segnapostoRicerca="Cerca una promozione" />
        {corpo}
        <BarraModifiche modifiche={modifiche} oggi={oggi} />
      </Sezione>
    </Pagina>
  );
}

export default withSessionCheck(PianificazionePromo);
