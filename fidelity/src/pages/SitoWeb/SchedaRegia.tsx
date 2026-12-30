import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import SoloDaComputer from "@/components/Base/SoloDaComputer";
import EmptyState from "@/components/EmptyState";
import useParametriUrl from "@/hooks/useParametriUrl";
import { usePromoInRegia, useRegia } from "@/query/regiaWeb";
import { useCallback, useState } from "react";
import { Link, type Location } from "react-router-dom";
import { isGiornoIso } from "../../../lib/consultazione/calendarioPromo";
import { giornoDiRoma } from "../../../lib/pianificazione/lineaDelTempo";
import { paginaSitoWeb } from "../../../lib/sitoWeb/percorsi";
import type { PromoInRegia, RegiaAperta } from "../../../lib/sitoWeb/regia/tipi";
import type { FaseSito } from "../../../lib/sitoWeb/tipi";
import { Colonna } from "./ambiente/Ambiente";
import { BarraRegia, type LineaInVista } from "./regia/BarraRegia";
import { EditorRegia } from "./regia/EditorRegia";
import { giornoDiPartenza, isStessoVolantino, kitDellArea, promoDelKit, volantinoDaMostrare, volantinoDel } from "./regia/linea";
import { LineaPromozioni } from "./regia/LineaPromozioni";
import { usePannelli } from "./regia/usePannelli";

const parametro = ({ search }: Location, nome: string) => new URLSearchParams(search).get(nome);

const Caricamento = () => (
  <div role="status" aria-label="Caricamento della pagina" className="flex min-h-0 flex-1 gap-4 p-4">
    <Skeleton className="h-full flex-1 rounded-card" />
    <Skeleton className="h-full w-[21rem] flex-none rounded-card" />
  </div>
);

/** La scheda "Regia": la pagina di ogni promozione, com'era, com'è e come sarà. Il volantino aperto sta nell'indirizzo. */
export function SchedaRegia({ fase }: { fase: FaseSito }) {
  return (
    <SoloDaComputer descrizione="Qui la pagina e gli strumenti per sistemarla stanno uno accanto all'altro: serve uno schermo largo.">
      <div className="flex h-full flex-col">
        {fase === "spento" && <SitoSpento />}
        <div className="min-h-0 flex-1">
          <ScegliVolantino fase={fase} />
        </div>
      </div>
    </SoloDaComputer>
  );
}

/** Senza una data di avvio si lavora lo stesso: va detto che nessuno vede il risultato. */
const SitoSpento = () => (
  <div className="flex flex-none flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-200 bg-white px-4 py-1.5 text-sm text-slate-700">
    <p>Il sito non è attivo: i clienti non vedono niente. Quello che pubblichi qui vale dalla data di avvio.</p>
    <Link to={paginaSitoWeb("impostazioni")} className="font-medium text-primary underline">
      Vai alle impostazioni
    </Link>
  </div>
);

interface VolantinoAperto {
  promo: PromoInRegia;
  /** Il kit dell'area guardata. */
  idKit: string;
  /** Resta la stessa finché non si apre un altro volantino, anche se il suo nome o i suoi kit cambiano. */
  chiave: string;
}

function ScegliVolantino({ fase }: { fase: FaseSito }) {
  const { data: elenco, error, refetch } = usePromoInRegia();
  const [parametri, aggiorna] = useParametriUrl();
  const [pannelli, cambiaPannelli] = usePannelli();
  const [aperto, setAperto] = useState<VolantinoAperto | null>(null);
  const oggi = giornoDiRoma(new Date());

  // L'area e il giorno cambiano dentro lo stesso volantino: le modifiche valgono per tutti
  const isUscita = useCallback(
    (da: Location, a: Location) => {
      if (parametro(da, "scheda") !== parametro(a, "scheda")) return true;
      const dopo = volantinoDaMostrare(elenco ?? [], parametro(a, "volantino"), aperto?.promo ?? null, giornoDiRoma(new Date()));
      return aperto !== null && dopo !== null && !isStessoVolantino(aperto.promo, dopo);
    },
    [elenco, aperto]
  );

  if (!elenco) {
    if (!error) return <Caricamento />;
    return (
      <Colonna>
        <PageError compatta titolo="Impossibile caricare le promozioni" motivo={error.message} onRiprova={() => void refetch()} />
      </Colonna>
    );
  }

  const cercato = parametri.get("volantino");
  const trovata = promoDelKit(elenco, cercato);
  const promo = volantinoDaMostrare(elenco, cercato, aperto?.promo ?? null, oggi);
  if (!promo) {
    return (
      <Colonna>
        <Sezione>
          <EmptyState
            compatta
            icon="Newspaper"
            title="Non ci sono ancora volantini da mettere in pagina"
            description="Compaiono qui da soli quando si pubblica un kit con le sue offerte."
          />
        </Sezione>
      </Colonna>
    );
  }

  const kitGuardato = trovata ? cercato : aperto?.idKit;
  const idKit = promo.aree.find(voce => voce.idKit === kitGuardato)?.idKit ?? promo.idKit;
  const chiave = aperto && isStessoVolantino(aperto.promo, promo) ? aperto.chiave : idKit;
  if (aperto?.promo !== promo || aperto.idKit !== idKit) setAperto({ promo, idKit, chiave });

  const nellIndirizzo = parametri.get("giorno");
  const giornoScelto = isGiornoIso(nellIndirizzo);
  const giorno = giornoScelto ? nellIndirizzo : giornoDiPartenza(promo, oggi);
  const areaGuardata = promo.aree.find(voce => voce.idKit === idKit)?.area.id;
  const quelGiorno = volantinoDel(elenco, giorno, promo);

  const vaiAlGiorno = (nuovo: string) => {
    const altra = volantinoDel(elenco, nuovo, promo) ?? promo;
    aggiorna({
      volantino: altra === promo ? idKit : kitDellArea(altra, areaGuardata),
      giorno: nuovo === giornoDiPartenza(altra, oggi) ? null : nuovo,
    });
  };

  // Guardando un giorno scelto la linea si vede sempre: è lei a dire quale. Chiudendola si torna al giorno di partenza
  const linea: LineaInVista = {
    aperta: pannelli.linea || giornoScelto,
    onCambia: apertaAdesso => {
      cambiaPannelli({ linea: apertaAdesso });
      if (!apertaAdesso && giornoScelto) aggiorna({ giorno: null });
    },
  };

  const avviso = !promoDelKit(elenco, promo.idKit)
    ? `${promo.promo} non è più fra i volantini del sito: forse è stato ritirato.`
    : cercato && !trovata && `Il volantino del collegamento non è fra quelli sul sito: forse è stato ritirato. Qui sotto c'è ${promo.promo}.`;

  return (
    // Sempre alta quanto lo spazio sotto la barra: scorrono la pagina e il pannello, non tutto insieme
    <div className="flex h-full min-h-[32rem] flex-col">
      {avviso && (
        <div className="flex-none border-b border-slate-200 bg-white p-3">
          <Alert variant="soft-info" icona="Info" className="px-4 py-3 text-sm">
            {avviso}
          </Alert>
        </div>
      )}
      <RegiaDelVolantino
        key={chiave}
        elenco={elenco}
        promo={promo}
        idKit={idKit}
        fase={fase}
        oggi={oggi}
        giorno={giorno}
        onArea={kit => aggiorna({ volantino: kit })}
        strumenti={pannelli.strumenti}
        onStrumenti={strumenti => cambiaPannelli({ strumenti })}
        linea={linea}
        isUscita={isUscita}
      />
      {/* Fuori dal volantino, che cambia: chi sposta il giorno con le frecce continua sulla stessa testina */}
      {linea.aperta && (
        <div className="flex-none">
          {quelGiorno === null && (
            <p className="bg-slate-800 px-4 py-1.5 text-sm text-slate-50">
              In questo giorno {promo.insegna.nome} non ha un volantino: vedi ancora {promo.promo}.
            </p>
          )}
          <LineaPromozioni
            elenco={elenco}
            aperta={promo}
            oggi={oggi}
            giorno={giorno}
            onGiorno={vaiAlGiorno}
            onApri={altra => aggiorna({ volantino: kitDellArea(altra, areaGuardata), giorno: null })}
            altreInsegne={pannelli.insegne}
            onAltreInsegne={insegne => cambiaPannelli({ insegne })}
          />
        </div>
      )}
    </div>
  );
}

interface RegiaDelVolantinoProps {
  elenco: readonly PromoInRegia[];
  promo: PromoInRegia;
  /** Il kit dell'area da guardare. */
  idKit: string;
  fase: FaseSito;
  oggi: string;
  giorno: string;
  onArea: (idKit: string) => void;
  strumenti: boolean;
  onStrumenti: (aperti: boolean) => void;
  linea: LineaInVista;
  isUscita: (da: Location, a: Location) => boolean;
}

function RegiaDelVolantino({ idKit, promo, linea, ...resto }: RegiaDelVolantinoProps) {
  const regia = useRegia(idKit);
  // Cambiando area resta quella di prima finché la nuova non arriva: le modifiche non salvate valgono per tutte
  const [ultima, setUltima] = useState<RegiaAperta | null>(null);
  if (regia.data && regia.data !== ultima) setUltima(regia.data);
  const aperta = regia.data ?? ultima;
  const area = promo.aree.find(voce => voce.idKit === idKit)?.area.nome;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {aperta ? (
        <>
          {regia.error && aperta.idKit !== idKit && (
            <div className="flex-none border-b border-slate-200 bg-white p-3">
              <Alert variant="soft-warning" icona="TriangleAlert" titolo={`${area ?? "L'area"} non si apre`} className="px-4 py-3 text-sm">
                <p>{regia.error.message} Per ora vedi l'area di prima.</p>
                <Button type="button" variant="outline-secondary" size="sm" className="mt-2" onClick={() => void regia.refetch()}>
                  Riprova
                </Button>
              </Alert>
            </div>
          )}
          <EditorRegia {...resto} promo={promo} linea={linea} aperta={aperta} />
        </>
      ) : (
        <>
          <BarraRegia promo={promo} linea={linea} />
          {regia.error ? (
            <PageError compatta titolo={`Impossibile aprire ${promo.promo}`} motivo={regia.error.message} onRiprova={() => void regia.refetch()} className="m-4" />
          ) : (
            <Caricamento />
          )}
        </>
      )}
    </div>
  );
}
