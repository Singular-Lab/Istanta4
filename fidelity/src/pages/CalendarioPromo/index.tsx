import Badge from "@/components/Base/Badge";
import { ANELLO_FOCUS } from "@/components/Base/focus";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Pagina from "@/components/Base/Pagina";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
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
} from "@/components/LineaDelTempo";
import withSessionCheck from "@/components/SessionChecker";
import { PERMISSIONS } from "@/constants/permissions";
import { usePermission } from "@/context/PermissionContext";
import { useCalendarioPromo } from "@/query/promoNelTempo";
import { useNoteDegliAnni, useNoteDellaPromo } from "@/query/noteLineaDelTempo";
import { formatNumero } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import { useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { KitCalendario, PromoCalendario } from "../../../lib/consultazione/calendarioPromo";
import { percorsoPromozioneVolantini } from "../../../lib/consultazione/periodi";
import { conFiltri, filtraPromozioni, kitFiltrati, opzioniFiltri } from "../../../lib/pianificazione/filtri";
import { giornoBreve } from "../../../lib/pianificazione/lineaDelTempo";
import { eventiDelGiornoCalendario, LEGENDA_CALENDARIO, rigaCalendario, sottotitoloCalendario } from "./modello";

const DESCRIZIONE = "Le promozioni della tua GDO nel tempo, anche quelle con i volantini non ancora pubblicati, con i volantini e i POP pubblicati di ognuna.";

type Pannello = { tipo: "promo"; id: string } | { tipo: "giorno"; giorno: string };

function InCaricamento() {
  return (
    <div role="status" className="space-y-3 p-5">
      <span className="sr-only">Caricamento del calendario promo...</span>
      {Array.from({ length: 6 }, (_, indice) => (
        <Skeleton key={indice} className="h-10" />
      ))}
    </div>
  );
}

/**
 * I volantini e i POP pubblicati della promozione: un volantino porta al dettaglio di consultazione
 * su canale e area (con il permesso), un POP si legge soltanto.
 */
function KitPubblicati({ promo, kit, puoAprire }: { promo: PromoCalendario; kit: KitCalendario[]; puoAprire: boolean }) {
  return (
    <section aria-label="Materiali pubblicati" className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-700">Materiali pubblicati</h3>
      {kit.length === 0 ? (
        <p className="text-sm text-slate-500">{promo.kit.length > 0 ? "Nessun materiale pubblicato per questi filtri." : "Nessun materiale pubblicato."}</p>
      ) : (
        <ul aria-label={`Materiali pubblicati di ${promo.nome}`} className="m-0 flex list-none flex-col gap-2 p-0">
          {kit.map(voce => {
            const contenuto = (
              <>
                <span title={voce.tipo === "VOL" ? "Volantino" : "POP"}>
                  <Badge variant="primary" size="sm">
                    {voce.tipo}
                  </Badge>
                </span>
                <span className="truncate">{voce.nome}</span>
              </>
            );
            const classi = "flex max-w-full items-center gap-2 rounded-control border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700";
            return (
              <li key={voce.id} className="max-w-full">
                {puoAprire && voce.tipo === "VOL" ? (
                  <Link
                    to={percorsoPromozioneVolantini(promo.id, { idCanale: voce.canale.id, idArea: voce.area.id })}
                    className={twMerge(classi, "font-medium hover:border-primary/40 hover:text-primary", ANELLO_FOCUS)}
                  >
                    {contenuto}
                    <Lucide icon="ArrowRight" aria-hidden="true" className="ml-auto h-3.5 w-3.5 flex-none" />
                  </Link>
                ) : (
                  <span className={classi}>{contenuto}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Il dettaglio a lato di una promozione: il collegamento alla consultazione, i materiali pubblicati e le note. */
function DettaglioPromo({ promo, kit, puoAprire }: { promo: PromoCalendario; kit: KitCalendario[]; puoAprire: boolean }) {
  const note = useNoteDellaPromo(promo.id);
  return (
    <>
      {puoAprire && promo.volantiniPubblicati > 0 && (
        <Link to={percorsoPromozioneVolantini(promo.id)} className={twMerge("inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline", ANELLO_FOCUS)}>
          Apri il dettaglio della promozione
          <Lucide icon="ArrowRight" aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      )}
      <KitPubblicati promo={promo} kit={kit} puoAprire={puoAprire} />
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
 * Calendario promo (Visualizzazione): la linea del tempo continua delle promozioni della GDO, con la
 * sola validità e le date in sola lettura. Scegliendo una promozione o un giorno il dettaglio si apre
 * a lato, con i materiali pubblicati e le note.
 */
function CalendarioPromo() {
  const puoAprire = usePermission(PERMISSIONS.MATERIALI.VISUALIZZA);
  const stato = useStatoLineaDelTempo();
  const { filtri, oggi } = stato;
  const vista = useInquadratura(oggi);
  const idPannello = useId();
  const [pannello, setPannello] = useState<Pannello | null>(null);

  const calendario = useCalendarioPromo(vista.anni);
  const noteGiorni = useNoteDegliAnni(vista.anni, stato.note);
  const tutte = useMemo(() => calendario.data?.promozioni ?? [], [calendario.data]);
  const opzioni = useMemo(() => opzioniFiltri(tutte), [tutte]);
  const promozioni = useMemo(() => filtraPromozioni(tutte, filtri), [tutte, filtri]);
  const righe = useMemo(() => promozioni.map(rigaCalendario), [promozioni]);
  const perGiorno = useMemo(() => {
    const conti = new Map<string, number>();
    for (const nota of noteGiorni.data?.note ?? []) if (nota.giorno) conti.set(nota.giorno, (conti.get(nota.giorno) ?? 0) + 1);
    return conti;
  }, [noteGiorni.data]);

  // La promozione aperta resta nel dettaglio anche quando esce dagli anni caricati
  const ultimaAperta = useRef<PromoCalendario | null>(null);
  const aperta = pannello?.tipo === "promo" ? (promozioni.find(promo => promo.id === pannello.id) ?? (ultimaAperta.current?.id === pannello.id ? ultimaAperta.current : null)) : null;
  ultimaAperta.current = aperta;

  const apri = (id: string) => setPannello(attuale => (attuale?.tipo === "promo" && attuale.id === id ? null : { tipo: "promo", id }));

  const corpo = (() => {
    if (calendario.isPending) return <InCaricamento />;
    if (calendario.isError) {
      return (
        <div className="p-5">
          <PageError
            titolo="Calendario non caricato"
            motivo={calendario.error?.message || "Il servizio non ha restituito il calendario promo."}
            onRiprova={calendario.isFetching ? undefined : () => calendario.refetch()}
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
          className={twMerge("min-w-0 flex-1 transition-opacity duration-150", calendario.isPlaceholderData && "opacity-60")}
          righe={righe}
          inquadratura={vista.inquadratura}
          onInquadratura={vista.cambia}
          onLarghezza={vista.misura}
          oggi={oggi}
          ricorrenze={stato.ricorrenze}
          titolo="Calendario delle promozioni"
          nomeColonna="Promozione"
          legenda={LEGENDA_CALENDARIO}
          scelta={aperta?.id ?? null}
          onApri={apri}
          idPannello={idPannello}
          note={stato.note ? { perGiorno, giornoScelto: pannello?.tipo === "giorno" ? pannello.giorno : null, onGiorno: giorno => setPannello({ tipo: "giorno", giorno }) } : null}
          trascinamento={null}
          vuoto={vuoto}
          periodo={vista.caricato}
          segui={vista.segui}
          aggiornando={calendario.isPlaceholderData}
        />
        {aperta && (
          <PannelloLaterale id={idPannello} chiave={aperta.id} titolo={aperta.nome || "Promozione senza nome"} sottotitolo={sottotitoloCalendario(aperta)} onChiudi={() => setPannello(null)}>
            <DettaglioPromo promo={aperta} kit={kitFiltrati(aperta.kit, filtri)} puoAprire={puoAprire} />
          </PannelloLaterale>
        )}
        {pannello?.tipo === "giorno" && (
          <PannelloLaterale id={idPannello} chiave={pannello.giorno} titolo={giornoBreve(pannello.giorno)} onChiudi={() => setPannello(null)}>
            <DettaglioGiorno giorno={pannello.giorno} eventi={eventiDelGiornoCalendario(promozioni, pannello.giorno)} onApri={apri} />
          </PannelloLaterale>
        )}
      </div>
    );
  })();

  const conteggio = conFiltri(filtri) && !calendario.isPending ? `${formatNumero(promozioni.length)} di ${formatNumero(tutte.length)}` : formatNumero(tutte.length);

  return (
    <Pagina titolo="Calendario promo" descrizione={DESCRIZIONE} azioni={<ComandiLineaDelTempo oggi={oggi} vista={vista} />}>
      <Sezione
        senzaPadding
        titolo={
          <>
            Promozioni {!calendario.isPending && <span className="font-normal tabular-nums text-slate-500">{conteggio}</span>}
          </>
        }
        descrizione="Le righe sono le promozioni degli anni del navigatore e restano ferme mentre scorri nel tempo: Shift e rotella o trascinamento dello sfondo, Ctrl e rotella per lo zoom. Scegli una promozione per vedere a lato volantini e POP pubblicati e le note."
        aria-busy={calendario.isFetching || undefined}
      >
        <FiltriLineaDelTempo stato={stato} opzioni={opzioni} segnapostoRicerca="Cerca una promozione" />
        {corpo}
      </Sezione>
    </Pagina>
  );
}

export default withSessionCheck(CalendarioPromo);
