import Alert from "@/components/Base/Alert";
import BarraSelezione from "@/components/Base/BarraSelezione";
import Button from "@/components/Base/Button";
import { useConferma } from "@/components/Base/ConfirmDialog";
import { FormCheck, FormErrore, FormField, FormInput, FormSwitch, FormTextarea } from "@/components/Base/Form";
import { Dialog, Menu } from "@/components/Base/Headless";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import StatusBadge from "@/components/Base/StatusBadge";
import EmptyState, { TestoVuoto } from "@/components/EmptyState";
import { testoPermessoMancante } from "@/components/PermissionGate";
import { usePermission } from "@/context/PermissionContext";
import { useNotification } from "@/context/NotificationContext";
import ConfrontoEdizione, { Esiti } from "@/pages/DettaglioKit/ConfrontoEdizione";
import { useAggiornaSitoPiuKit } from "@/query/kitWeb";
import { useIndirizziSito, useModificaVolantino, useVolantiniSito } from "@/query/sitoWeb";
import { formatData, formatNumero } from "@/utils/format";
import { indirizzoSulServer } from "@/utils/indirizziServer";
import { useId, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PERMESSI } from "../../../lib/accessi/catalogo";
import { giornoDiRoma } from "../../../lib/pianificazione/lineaDelTempo";
import { leggiPercorsoSito, nomeDelVolantino, paginaAnteprimaKit, paginaRegia, paginaSitoWeb, percorsoIndirizzo, testoGiorno, testoPeriodo } from "../../../lib/sitoWeb/percorsi";
import type { EsitoKit, ImpostazioniSito, IndirizzoWeb, VolantinoInElenco } from "../../../lib/sitoWeb/tipi";
import { LUNGHEZZE_MASSIME } from "../../../lib/sitoWeb/validatori";
import { RitocchiVolantino } from "./RitocchiVolantino";
import { nomeIndirizzo } from "./nomeIndirizzo";

const quantiVolantini = (numero: number) => (numero === 1 ? "1 volantino" : `${formatNumero(numero)} volantini`);
const quantiRitocchi = (numero: number) => (numero === 1 ? "Un ritocco non trova più il suo prodotto" : `${formatNumero(numero)} ritocchi non trovano più il loro prodotto`);
const paginaRitocchi = (idKit: string) => `${paginaSitoWeb("volantini")}&ritocchi=${encodeURIComponent(idKit)}`;

interface SchedaVolantiniProps {
  impostazioni: ImpostazioniSito;
  onModifiche: (daSalvare: boolean) => void;
}

/** I volantini sul sito: online e in arrivo per indirizzo, da aggiornare, mai messi, tolti. */
export function SchedaVolantini({ impostazioni, onModifiche }: SchedaVolantiniProps) {
  const [parametri] = useSearchParams();
  const volantini = useVolantiniSito();
  const [esiti, setEsiti] = useState<EsitoKit[]>([]);
  const [inConfronto, setInConfronto] = useState<string | null>(null);

  if (volantini.isPending) {
    return (
      <div role="status" className="flex flex-col gap-6">
        <span className="sr-only">Caricamento dei volantini...</span>
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  }
  if (volantini.isError) {
    return <PageError compatta titolo="Volantini non caricati" motivo={volantini.error.message} onRiprova={() => volantini.refetch()} />;
  }

  const inRitocco = parametri.get("ritocchi");
  if (inRitocco) {
    return (
      <RitocchiVolantino
        key={inRitocco}
        idKit={inRitocco}
        volantino={volantini.data.find(({ idKit }) => idKit === inRitocco)}
        onModifiche={onModifiche}
      />
    );
  }

  const conStato = (...stati: Array<VolantinoInElenco["stato"]>) => volantini.data.filter(({ stato }) => stati.includes(stato));

  return (
    <div className="flex flex-col gap-6">
      {impostazioni.fase === "programmato" && impostazioni.dataAvvio && (
        <Alert variant="soft-info" icona="CalendarClock">
          Il sito apre {testoGiorno("il", impostazioni.dataAvvio)}: fino ad allora i clienti non vedono questi volantini.
        </Alert>
      )}
      {esiti.length > 0 && (
        <Sezione titolo={titoloEsiti(esiti)} azioni={<IconButton icona="X" etichetta="Chiudi l'esito" onClick={() => setEsiti([])} />}>
          <Esiti esiti={esiti} />
        </Sezione>
      )}
      {volantini.data.length === 0 && (
        <Sezione>
          <EmptyState compatta icon="Newspaper" title="Nessun volantino in corso o in arrivo" description="Quando pubblichi un kit volantino lo trovi qui." />
        </Sezione>
      )}
      <DaPortareSulSito
        titolo="Dati nuovi"
        descrizione="Il volantino è cambiato dopo l'ultimo aggiornamento: sul sito c'è ancora la versione di prima."
        comando="Aggiorna il sito"
        volantini={conStato("dati-nuovi")}
        onConfronta={setInConfronto}
        onEsiti={setEsiti}
      />
      <DaPortareSulSito
        titolo="Non ancora sul sito"
        descrizione="Chi visita il sito non vede questi volantini."
        comando="Metti online"
        volantini={conStato("non-sul-sito")}
        onConfronta={setInConfronto}
        onEsiti={setEsiti}
      />
      <SulSito inLinea={impostazioni.fase === "in-linea"} volantini={conStato("online", "dati-nuovi")} />
      <Tolti volantini={conStato("ritirato")} />
      {/* Fuori dagli elenchi: il volantino aggiornato ne esce, e la finestra dice ancora com'è andata */}
      {inConfronto && <ConfrontoEdizione aperto idKit={inConfronto} onChiudi={() => setInConfronto(null)} />}
    </div>
  );
}

/* ---------- Righe ---------- */

function Riga({ volantino, badge, avviso, azioni, prima }: { volantino: VolantinoInElenco; badge?: ReactNode; avviso?: ReactNode; azioni: ReactNode; prima?: ReactNode }) {
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {prima}
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-slate-800">{volantino.nome}</span>
            {badge}
          </p>
          <p className="text-sm text-slate-500">
            {volantino.promo}, {testoPeriodo(volantino.dal, volantino.al)}
          </p>
          {avviso}
        </div>
      </div>
      <div className="flex flex-none flex-wrap items-center gap-2">{azioni}</div>
    </li>
  );
}

const AvvisoRitocchi = ({ quanti }: { quanti: number }) => (quanti > 0 ? <p className="text-sm text-amber-700 dark:text-amber-300">{quantiRitocchi(quanti)}.</p> : null);

function LinkAnteprima({ volantino }: { volantino: VolantinoInElenco }) {
  if (!usePermission(PERMESSI.KIT_RUNTIME.VISUALIZZA)) return null;
  return (
    <Button as="a" href={paginaAnteprimaKit(volantino.idKit)} target="_blank" rel="noopener noreferrer" variant="outline-secondary" size="sm" aria-label={`Anteprima di ${volantino.nome}`}>
      <Lucide icon="Eye" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
      Anteprima
    </Button>
  );
}

const LinkRitocchi = ({ volantino }: { volantino: VolantinoInElenco }) => (
  <Button as={Link} to={paginaRitocchi(volantino.idKit)} variant="outline-secondary" size="sm" aria-label={`Ritocchi di ${volantino.nome}`}>
    Ritocchi
  </Button>
);

/* ---------- Da mettere o da aggiornare ---------- */

interface DaPortareSulSitoProps {
  titolo: string;
  descrizione: string;
  comando: string;
  volantini: VolantinoInElenco[];
  /** Apre il confronto fra il sito e i dati di oggi: un volantino da solo si aggiorna da lì. */
  onConfronta: (idKit: string) => void;
  onEsiti: (esiti: EsitoKit[]) => void;
}

function DaPortareSulSito({ titolo, descrizione, comando, volantini, onConfronta, onEsiti }: DaPortareSulSitoProps) {
  const puoAggiornare = usePermission(PERMESSI.KIT_RUNTIME.PUBBLICA);
  const { notifica } = useNotification();
  const insieme = useAggiornaSitoPiuKit();
  const [spuntati, setSpuntati] = useState<string[]>([]);
  const idBase = useId();

  const pronti = volantini.filter(({ nonAmmesso }) => nonAmmesso === null);
  // Un volantino aggiornato esce dall'elenco, e con lui la sua spunta
  const scelti = pronti.filter(({ idKit }) => spuntati.includes(idKit));
  if (volantini.length === 0) return null;

  const conScelta = puoAggiornare && pronti.length > 1;
  const alterna = (idKit: string) => setSpuntati((prima) => (prima.includes(idKit) ? prima.filter((id) => id !== idKit) : [...prima, idKit]));

  const aggiornaInsieme = () =>
    insieme.mutate(
      scelti.map(({ idKit, impronta }) => ({ idKit, impronta })),
      {
        onSuccess: (esiti) => {
          setSpuntati([]);
          onEsiti(esiti);
          if (tuttiAggiornati(esiti)) notifica.successo(titoloEsiti(esiti));
          else notifica.avviso(titoloEsiti(esiti), "Il motivo di ognuno è in cima alla pagina.");
        },
        onError: (errore) => notifica.errore("Sito non aggiornato", errore.message),
      }
    );

  return (
    <Sezione
      titolo={titolo}
      descrizione={descrizione}
      senzaPadding
      azioni={
        conScelta && (
          <Button
            type="button"
            variant="outline-secondary"
            size="sm"
            disabled={insieme.isPending}
            onClick={() => setSpuntati(scelti.length === pronti.length ? [] : pronti.map(({ idKit }) => idKit))}
          >
            {scelti.length === pronti.length ? "Togli la selezione" : "Seleziona tutti"}
          </Button>
        )
      }
    >
      <BarraSelezione selezionati={scelti.length} nomi={["volantino selezionato", "volantini selezionati"]}>
        <Button type="button" variant="primary" size="sm" loading={insieme.isPending} onClick={aggiornaInsieme}>
          {comando}: {quantiVolantini(scelti.length)}
        </Button>
      </BarraSelezione>
      <div className="px-5 pb-5 pt-3">
        <ul className="divide-y divide-slate-100">
          {volantini.map((volantino) => (
            <Riga
              key={volantino.idKit}
              volantino={volantino}
              avviso={
                <>
                  {volantino.nonAmmesso && <p className="text-sm text-slate-500">{volantino.nonAmmesso}.</p>}
                  <AvvisoRitocchi quanti={volantino.ritocchiOrfani} />
                </>
              }
              prima={
                conScelta && (
                  <FormCheck.Input
                    id={`${idBase}-${volantino.idKit}`}
                    type="checkbox"
                    aria-label={`Seleziona ${volantino.nome}`}
                    className="mt-1"
                    checked={spuntati.includes(volantino.idKit)}
                    disabled={insieme.isPending || volantino.nonAmmesso !== null}
                    onChange={() => alterna(volantino.idKit)}
                  />
                )
              }
              azioni={
                <>
                  <LinkAnteprima volantino={volantino} />
                  <LinkRitocchi volantino={volantino} />
                  {puoAggiornare && volantino.nonAmmesso === null && (
                    <Button
                      type="button"
                      variant="outline-primary"
                      size="sm"
                      aria-label={`${comando}: ${volantino.nome}`}
                      disabled={insieme.isPending}
                      onClick={() => onConfronta(volantino.idKit)}
                    >
                      {comando}
                    </Button>
                  )}
                </>
              }
            />
          ))}
        </ul>
        {!puoAggiornare && <TestoVuoto className="mt-3">{testoPermessoMancante(PERMESSI.KIT_RUNTIME.PUBBLICA)} per aggiornare il sito.</TestoVuoto>}
      </div>
    </Sezione>
  );
}

const tuttiAggiornati = (esiti: EsitoKit[]) => esiti.every(({ esito }) => esito === "aggiornato");
const titoloEsiti = (esiti: EsitoKit[]) =>
  tuttiAggiornati(esiti)
    ? "Il sito è aggiornato"
    : `Aggiornati ${formatNumero(esiti.filter(({ esito }) => esito === "aggiornato").length)} su ${quantiVolantini(esiti.length)}`;

/* ---------- Sul sito ---------- */

/** I volantini di ogni percorso; quelli di un'insegna o un'area non più attiva restano sotto "". */
const perPercorso = (volantini: VolantinoInElenco[], indirizzi: IndirizzoWeb[]): Map<string, VolantinoInElenco[]> => {
  const gruppi = new Map<string, VolantinoInElenco[]>();
  [...volantini]
    .sort((a, b) => Number(b.principale) - Number(a.principale) || a.dal.localeCompare(b.dal))
    .forEach((volantino) => {
      const letto = leggiPercorsoSito(volantino.href ?? "");
      const percorso = letto?.tipo === "volantino" && indirizzi.some((indirizzo) => indirizzo.percorso === letto.percorso) ? letto.percorso : "";
      gruppi.set(percorso, [...(gruppi.get(percorso) ?? []), volantino]);
    });
  return gruppi;
};

function SulSito({ inLinea, volantini }: { inLinea: boolean; volantini: VolantinoInElenco[] }) {
  const indirizzi = useIndirizziSito();

  const contenuto = () => {
    if (indirizzi.isPending) return <Skeleton className="h-32" />;
    if (indirizzi.isError) return <PageError compatta titolo="Indirizzi non caricati" motivo={indirizzi.error.message} onRiprova={() => indirizzi.refetch()} />;
    const elenco = indirizzi.data.indirizzi;
    const gruppi = perPercorso(volantini, elenco);
    const altrove = gruppi.get("") ?? [];
    return (
      <ul className="flex flex-col gap-6">
        {elenco.map((indirizzo) => {
          const suoi = gruppi.get(indirizzo.percorso) ?? [];
          return (
            <li key={indirizzo.id}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 pb-2">
                <h3 className="title-card">{nomeIndirizzo(indirizzo)}</h3>
                {inLinea && (
                  <a href={indirizzoSulServer(percorsoIndirizzo(indirizzo.percorso))} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline [overflow-wrap:anywhere]">
                    {percorsoIndirizzo(indirizzo.percorso)}
                  </a>
                )}
              </div>
              {suoi.length > 0 ? (
                <ElencoSulSito inLinea={inLinea} volantini={suoi} />
              ) : (
                <TestoVuoto>Nessun volantino, né in corso né in arrivo.</TestoVuoto>
              )}
            </li>
          );
        })}
        {altrove.length > 0 && (
          <li>
            <h3 className="title-card mb-2 border-b border-slate-200 pb-2">Insegne o aree non più attive</h3>
            <ElencoSulSito inLinea={inLinea} volantini={altrove} />
          </li>
        )}
      </ul>
    );
  };

  return (
    <Sezione icona="Globe" titolo="Sul sito" descrizione="Cosa trovano i clienti adesso, e cosa arriva, per ogni insegna e area.">
      {contenuto()}
    </Sezione>
  );
}

function Momento({ volantino, inLinea }: { volantino: VolantinoInElenco; inLinea: boolean }) {
  const inArrivo = volantino.dal > giornoDiRoma(new Date());
  if (inLinea && volantino.principale) return <StatusBadge tono="success" etichetta={inArrivo ? "Mostrato in anticipo" : "Mostrato adesso"} />;
  if (inArrivo) return <StatusBadge tono="info" etichetta={`In arrivo ${testoGiorno("dal", volantino.dal)}`} />;
  return <StatusBadge tono="neutral" etichetta={inLinea ? "Fra gli altri volantini" : "Pronto"} />;
}

function ElencoSulSito({ volantini, inLinea }: { volantini: VolantinoInElenco[]; inLinea: boolean }) {
  const naviga = useNavigate();
  const { notifica } = useNotification();
  const { conferma, dialogoConferma } = useConferma();
  const modifica = useModificaVolantino();
  const [inModifica, setInModifica] = useState<VolantinoInElenco | null>(null);
  const motivo = useRef("");

  const togli = (volantino: VolantinoInElenco) => {
    motivo.current = "";
    void conferma({
      title: "Togliere il volantino dal sito?",
      subtitle: volantino.nome,
      description: (
        <div className="space-y-4">
          <p>I clienti non lo vedono più, subito. Se non ce n'è un altro in corso, il sito dice che oggi non ci sono offerte valide. Il kit resta pubblicato e puoi rimettere il volantino quando vuoi.</p>
          <FormField etichetta="Motivo (facoltativo)">
            <FormTextarea rows={2} maxLength={LUNGHEZZE_MASSIME.motivo} onChange={(evento) => (motivo.current = evento.target.value)} />
          </FormField>
        </div>
      ),
      confirmLabel: "Togli dal sito",
      azione: () =>
        modifica.mutateAsync({ idKit: volantino.idKit, ritirato: true, motivo: motivo.current.trim() || null }).then(
          () => notifica.successo(`${volantino.nome}: tolto dal sito`),
          (errore: Error) => {
            notifica.errore("Volantino non tolto", errore.message);
            throw errore;
          }
        ),
    });
  };

  return (
    <>
      <ul className="divide-y divide-slate-100">
        {volantini.map((volantino) => (
          <Riga
            key={volantino.idKit}
            volantino={volantino}
            badge={
              <>
                <Momento volantino={volantino} inLinea={inLinea} />
                {volantino.inEvidenza && <StatusBadge tono="brand" icon="Star" etichetta="In evidenza" />}
                {volantino.stato === "dati-nuovi" && <StatusBadge tono="warning" etichetta="Dati nuovi" />}
              </>
            }
            avviso={
              <>
                {volantino.nomeSito && <p className="text-sm text-slate-500">Sul sito si chiama {volantino.nomeSito}</p>}
                <AvvisoRitocchi quanti={volantino.ritocchiOrfani} />
              </>
            }
            azioni={
              <>
                <LinkAnteprima volantino={volantino} />
                <LinkRitocchi volantino={volantino} />
                <Menu>
                  <Menu.Button as={IconButton} icona="EllipsisVertical" etichetta={`Altre azioni per ${volantino.nome}`} suggerimento={false} />
                  <Menu.Items className="w-52">
                    <Menu.Item onClick={() => naviga(paginaRegia(volantino.idKit))}>
                      <Lucide icon="LayoutTemplate" aria-hidden="true" className="mr-2 h-4 w-4" />
                      Apri nella Regia
                    </Menu.Item>
                    <Menu.Item onClick={() => setInModifica(volantino)}>
                      <Lucide icon="Pencil" aria-hidden="true" className="mr-2 h-4 w-4" />
                      Nome ed evidenza
                    </Menu.Item>
                    <Menu.Item onClick={() => togli(volantino)} className="text-danger">
                      <Lucide icon="EyeOff" aria-hidden="true" className="mr-2 h-4 w-4" />
                      Togli dal sito
                    </Menu.Item>
                  </Menu.Items>
                </Menu>
              </>
            }
          />
        ))}
      </ul>
      {inModifica && <NomeEdEvidenza volantino={inModifica} onChiudi={() => setInModifica(null)} />}
      {dialogoConferma}
    </>
  );
}

function NomeEdEvidenza({ volantino, onChiudi }: { volantino: VolantinoInElenco; onChiudi: () => void }) {
  const { notifica } = useNotification();
  const modifica = useModificaVolantino();
  const [nomeSito, setNomeSito] = useState(volantino.nomeSito ?? "");
  const [inEvidenza, setInEvidenza] = useState(volantino.inEvidenza);
  const id = useId();

  const invia = (evento: React.FormEvent) => {
    evento.preventDefault();
    modifica.mutate(
      { idKit: volantino.idKit, nomeSito: nomeSito.trim() || null, inEvidenza },
      {
        onSuccess: () => {
          notifica.successo(`${volantino.nome}: salvato`);
          onChiudi();
        },
      }
    );
  };

  return (
    <Dialog open onClose={onChiudi} centered>
      <Dialog.Panel>
        <form onSubmit={invia}>
          <Dialog.Title>{volantino.nome}</Dialog.Title>
          <div className="flex flex-col gap-5 p-5">
            <FormField etichetta="Nome sul sito" aiuto={`Senza nome si legge "${nomeDelVolantino(null, volantino.dal, volantino.al)}".`}>
              <FormInput type="text" maxLength={LUNGHEZZE_MASSIME.nomeSito} value={nomeSito} onChange={(evento) => setNomeSito(evento.target.value)} />
            </FormField>
            <div>
              <FormSwitch>
                <FormSwitch.Input
                  id={id}
                  type="checkbox"
                  checked={inEvidenza}
                  aria-describedby={`${id}-aiuto`}
                  onChange={(evento) => setInEvidenza(evento.target.checked)}
                />
                <FormSwitch.Label htmlFor={id}>In evidenza</FormSwitch.Label>
              </FormSwitch>
              <p id={`${id}-aiuto`} className="mt-1.5 text-xs text-slate-500">
                Quando più volantini valgono insieme, l'indirizzo si apre su questo.
              </p>
            </div>
            <FormErrore role="alert">{modifica.error?.message}</FormErrore>
          </div>
          <Dialog.Footer>
            <Button type="button" variant="outline-secondary" onClick={onChiudi}>
              Annulla
            </Button>
            <Button type="submit" variant="primary" loading={modifica.isPending}>
              Salva
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Panel>
    </Dialog>
  );
}

/* ---------- Tolti ---------- */

function Tolti({ volantini }: { volantini: VolantinoInElenco[] }) {
  const { notifica } = useNotification();
  const modifica = useModificaVolantino();
  if (volantini.length === 0) return null;

  const rimetti = (volantino: VolantinoInElenco) =>
    modifica.mutate(
      { idKit: volantino.idKit, ritirato: false },
      {
        onSuccess: () => notifica.successo(`${volantino.nome}: di nuovo sul sito`),
        onError: (errore) => notifica.errore("Volantino non rimesso", errore.message),
      }
    );

  return (
    <Sezione icona="EyeOff" titolo="Tolti dal sito" descrizione="Il kit è pubblicato, ma i clienti non vedono il volantino.">
      <ul className="divide-y divide-slate-100">
        {volantini.map((volantino) => (
          <Riga
            key={volantino.idKit}
            volantino={volantino}
            avviso={
              volantino.ritiro && (
                <p className="text-sm text-slate-500 [overflow-wrap:anywhere]">
                  Tolto il {formatData(volantino.ritiro.il)}
                  {volantino.ritiro.motivo && `: ${volantino.ritiro.motivo}`}
                </p>
              )
            }
            azioni={
              <>
                <LinkAnteprima volantino={volantino} />
                <Button
                  type="button"
                  variant="outline-primary"
                  size="sm"
                  aria-label={`Rimetti sul sito ${volantino.nome}`}
                  loading={modifica.isPending && modifica.variables.idKit === volantino.idKit}
                  disabled={modifica.isPending}
                  onClick={() => rimetti(volantino)}
                >
                  Rimetti sul sito
                </Button>
              </>
            }
          />
        ))}
      </ul>
    </Sezione>
  );
}
