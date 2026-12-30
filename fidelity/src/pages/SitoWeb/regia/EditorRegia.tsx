import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { ANELLO_FOCUS } from "@/components/Base/focus";
import { Tab } from "@/components/Base/Headless";
import { useNotification } from "@/context/NotificationContext";
import { useRegieAperte } from "@/query/regiaWeb";
import { useNegoziSito } from "@/query/sitoWeb";
import { twMerge } from "@/utils/twMerge";
import { useMemo, useState } from "react";
import type { Location } from "react-router-dom";
import type { PromoInRegia, RegiaAperta } from "../../../../lib/sitoWeb/regia/tipi";
import { problemaContenutoRegia } from "../../../../lib/sitoWeb/regia/validatori";
import type { FaseSito } from "../../../../lib/sitoWeb/tipi";
import type { GraficaConosciuta } from "../../../../lib/sitoWeb/veste/tipi";
import type { Larghezza } from "../pagina/RiquadroAnteprima";
import { useUscitaConModifiche } from "../useUscitaConModifiche";
import { Anteprima } from "./Anteprima";
import { AvvisoConflitto } from "./AvvisoConflitto";
import { AzioniRegia, BarraRegia, type LineaInVista } from "./BarraRegia";
import type { Pubblico } from "./ChiLoVede";
import { ComandiVista } from "./ComandiVista";
import { PannelloLettura } from "./PannelloLettura";
import { PannelloMessaggi } from "./PannelloMessaggi";
import { PannelloSezioni } from "./PannelloSezioni";
import { altroveDi, sezioniDi } from "./sezioni";
import { useAzioniRegia } from "./useAzioniRegia";
import { useBozzaRegia } from "./useBozzaRegia";
import { useProva } from "./useProva";

const SCHEDE = ["Letto dal volantino", "Sezioni", "Messaggi"];
const SEZIONI = 1;

const unaVolta = <V extends { id: string; nome: string }>(voci: V[]): V[] =>
  [...new Map(voci.map(voce => [voce.id, voce])).values()].sort((a, b) => a.nome.localeCompare(b.nome, "it"));

interface EditorRegiaProps {
  elenco: readonly PromoInRegia[];
  promo: PromoInRegia;
  /** La regia dell'area guardata. */
  aperta: RegiaAperta;
  fase: FaseSito;
  oggi: string;
  giorno: string;
  onArea: (idKit: string) => void;
  /** Il pannello accanto alla pagina: chiuso le lascia tutta la larghezza. */
  strumenti: boolean;
  onStrumenti: (aperti: boolean) => void;
  linea: LineaInVista;
  /** Se un indirizzo di questa pagina apre un altro volantino: l'area e il giorno non fanno perdere le modifiche. */
  isUscita: (da: Location, a: Location) => boolean;
}

/** La pagina del sito per una promozione: com'è adesso a sinistra, che cosa si può cambiare a destra. */
export function EditorRegia({ elenco, promo, aperta, fase, oggi, giorno, onArea, strumenti, onStrumenti, linea, isUscita }: EditorRegiaProps) {
  const { idKit } = aperta;
  const area = (promo.aree.find(voce => voce.idKit === idKit) ?? promo.aree[0]).area;
  const [scheda, setScheda] = useState(0);
  const [larghezza, setLarghezza] = useState<Larghezza>("schermo");
  const [sezione, setSezione] = useState<string | null>(null);
  /** Un oggetto nuovo a ogni richiesta: riaprire la stessa sezione la riporta in vista. */
  const [inVista, setInVista] = useState<{ id: string } | null>(null);
  const [scelto, setScelto] = useState<string | null>(null);
  /** I titoli indicati adesso, che il server elenca solo dopo il salvataggio: restano cambiando scheda e area. */
  const [indicati, setIndicati] = useState<GraficaConosciuta[]>([]);

  const { data: negozi = [], error: erroreNegozi, refetch: rileggiNegozi } = useNegoziSito();
  const negoziDellArea = negozi.filter(negozio => negozio.insegna.id === promo.insegna.id && negozio.area.id === area.id);
  const idPuntoVendita = negoziDellArea.some(({ id }) => id === scelto) ? scelto : null;

  const bozza = useBozzaRegia(aperta, idKit);
  const { contenuto, cambia, modificata, daPubblicare, conflitto } = bozza;
  const prova = useProva(idKit, contenuto, giorno, idPuntoVendita);

  const regieAperte = useRegieAperte(promo.aree.map(voce => voce.idKit));

  const pubblicoDiTutte = useMemo(
    (): Pubblico => ({
      insegne: unaVolta(elenco.map(({ insegna }) => insegna)),
      aree: unaVolta(elenco.flatMap(({ aree }) => aree.map(voce => voce.area))),
      negozi,
      reparti: aperta.reparti,
    }),
    [elenco, negozi, aperta.reparti]
  );
  const pubblico = useMemo((): Pubblico => {
    const aree = promo.aree.map(voce => voce.area);
    return {
      insegne: [],
      aree,
      negozi: negozi.filter(negozio => negozio.insegna.id === promo.insegna.id && aree.some(({ id }) => id === negozio.area.id)),
      reparti: aperta.reparti,
    };
  }, [promo, negozi, aperta.reparti]);

  const { showNotification } = useNotification();
  const dialogoUscita = useUscitaConModifiche(modificata, isUscita);

  const apri = (id: string | null) => {
    setSezione(id);
    if (id !== null) setInVista({ id });
  };

  /** Una sezione da completare si apre, con il motivo: così com'è il server non la accetta. */
  const completa = (): boolean => {
    const problema = problemaContenutoRegia(contenuto);
    if (!problema) return true;
    const daCompletare = sezioniDi(contenuto, aperta.capitoli, prova.prova).find(voce => voce.problema);
    if (daCompletare) {
      onStrumenti(true);
      setScheda(SEZIONI);
      apri(daCompletare.id);
    }
    showNotification({ titolo: "Manca ancora qualcosa", dettaglio: problema }, { variant: "warning" });
    return false;
  };

  const { salva, pubblica, ripristina, dialogoConferma } = useAzioniRegia({ bozza, promo, fase, completa });

  return (
    <>
      <BarraRegia
        promo={promo}
        linea={linea}
        vista={
          <ComandiVista
            promo={promo}
            idKit={idKit}
            onArea={onArea}
            negozi={negoziDellArea}
            idPuntoVendita={idPuntoVendita}
            onPuntoVendita={setScelto}
            larghezza={larghezza}
            onLarghezza={setLarghezza}
            strumenti={strumenti}
            onStrumenti={onStrumenti}
          />
        }
      >
        <AzioniRegia bozza={bozza} onSalva={() => void salva()} onPubblica={() => void pubblica()} onRipristina={() => void ripristina()} />
      </BarraRegia>
      {conflitto && (
        <div className="flex-none border-b border-slate-200 bg-white p-3">
          <AvvisoConflitto onUniscile={bozza.uniscile} onUsaLeSue={bozza.usaLeSue} />
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <Anteprima prova={prova} larghezza={larghezza} sezione={inVista} />
        {/* Chiuso resta montato: quello che si stava scrivendo e la scheda aperta si ritrovano */}
        <Tab.Group
          selectedIndex={scheda}
          onChange={setScheda}
          className={twMerge("flex w-[23.25rem] flex-none flex-col overflow-hidden border-l border-slate-200 bg-white", !strumenti && "hidden")}
        >
          <Tab.List variant="link-tabs" className="flex-none">
            {SCHEDE.map(nome => (
              <Tab key={nome} fullWidth={false} className={ANELLO_FOCUS}>
                <Tab.Button as="span" className="block whitespace-nowrap px-3 py-3 text-sm">
                  {nome}
                </Tab.Button>
              </Tab>
            ))}
          </Tab.List>
          <Tab.Panels className="relative min-h-0 flex-1 overflow-y-auto">
            <Tab.Panel>
              <PannelloLettura
                key={idKit}
                promo={promo}
                idKit={idKit}
                aperta={aperta}
                contenuto={contenuto}
                cambia={cambia}
                prova={prova.prova}
                indicati={indicati}
                onIndicato={grafica => setIndicati(prima => [grafica, ...prima])}
              />
            </Tab.Panel>
            <Tab.Panel>
              {erroreNegozi && (
                <Alert variant="soft-warning" icona="TriangleAlert" titolo="Punti vendita non caricati" className="m-4 px-4 py-3 text-sm">
                  <p className="text-slate-700">Per ora non puoi sceglierli in "Chi lo vede".</p>
                  <Button type="button" variant="outline-secondary" size="sm" className="mt-2" onClick={() => void rileggiNegozi()}>
                    Riprova
                  </Button>
                </Alert>
              )}
              <PannelloSezioni
                capitoli={aperta.capitoli}
                contenuto={contenuto}
                cambia={cambia}
                prova={prova.prova}
                altroveDi={idCapitolo => altroveDi(idCapitolo, aperta, promo.aree, regieAperte)}
                pubblico={pubblico}
                pubblicoDiTutte={pubblicoDiTutte}
                aperta={sezione}
                onApri={apri}
              />
            </Tab.Panel>
            <Tab.Panel>
              <PannelloMessaggi
                promo={promo}
                messaggi={aperta.messaggi}
                oggi={oggi}
                pagina={prova.prova?.pagina ?? null}
                daPubblicare={daPubblicare.regia}
              />
            </Tab.Panel>
          </Tab.Panels>
        </Tab.Group>
      </div>
      {dialogoConferma}
      {dialogoUscita}
    </>
  );
}
