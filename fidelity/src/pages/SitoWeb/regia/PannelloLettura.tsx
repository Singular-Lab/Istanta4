import Button from "@/components/Base/Button";
import GruppoCardSelezionabili from "@/components/Base/CardSelezionabile";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import { useState } from "react";
import { Link } from "react-router-dom";
import { paginaSitoWeb } from "../../../../lib/sitoWeb/percorsi";
import { regiaDellArea } from "../../../../lib/sitoWeb/regia/regia";
import type { AnteprimaRegia, ContenutoRegia, PromoInRegia, RegiaAperta, VesteScelta } from "../../../../lib/sitoWeb/regia/tipi";
import type { FondoPagina } from "../../../../lib/sitoWeb/tipi";
import { ETICHETTA_FORMA_PAGINA, type GraficaConosciuta } from "../../../../lib/sitoWeb/veste/tipi";
import { comeLetto, opzioniTitolo, titoliIndicati, titoloInUso, type Ambito } from "./aspetto";
import { elenca } from "./frasi";
import { conAspetto } from "./contenuto";
import { Eccezioni } from "./Eccezioni";
import { IndicaTitolo } from "./IndicaTitolo";
import { RigaAspetto } from "./RigaAspetto";
import { SceltaFondo } from "./SceltaFondo";
import { SceltaForma } from "./SceltaForma";
import { StatoLettura } from "./StatoLettura";
import type { Cambia } from "./useBozzaRegia";

const immagineDelFondo = ({ scena, sfumatura }: Pick<FondoPagina, "scena" | "sfumatura">): string | undefined => {
  if (scena) return `url("${scena.src}")`;
  if (!sfumatura) return undefined;
  return `linear-gradient(${sfumatura.angolo}deg, ${sfumatura.fermate.map(({ a, colore }) => `${colore} ${a * 100}%`).join(", ")})`;
};

interface PannelloLetturaProps {
  promo: PromoInRegia;
  idKit: string;
  aperta: RegiaAperta;
  contenuto: ContenutoRegia;
  cambia: Cambia;
  prova: AnteprimaRegia | null;
  /** I titoli indicati e non ancora salvati. */
  indicati: readonly GraficaConosciuta[];
  onIndicato: (grafica: GraficaConosciuta) => void;
}

/** Titolo, colore e forma: quello che il sito ha preso dal volantino, da tenere o da correggere. */
export function PannelloLettura({ promo, idKit, aperta: { veste, grafiche }, contenuto: { regia }, cambia, prova, indicati, onIndicato }: PannelloLetturaProps) {
  const [ambito, setAmbito] = useState<Ambito>("tutte");
  const [indica, setIndica] = useState(false);

  const { area } = promo.aree.find(voce => voce.idKit === idKit) ?? promo.aree[0];
  const conPiuAree = promo.aree.length > 1;
  const inUso = regiaDellArea(regia, area.id);
  const pagina = prova?.pagina.tipo === "volantino" ? prova.pagina : null;
  const mostrata = pagina?.veste;

  const scegli = (modifica: Partial<VesteScelta>) =>
    cambia(attuale => conAspetto(attuale, modifica, ambito === "area" ? area.id : null, area.id));
  const eccezioni = (voce: keyof VesteScelta) => (
    <Eccezioni
      voce={voce}
      aree={promo.aree}
      regia={regia}
      idArea={area.id}
      onComeLeAltre={() => cambia(attuale => conAspetto(attuale, { [voce]: null }, area.id, area.id))}
    />
  );

  const opzioni = opzioniTitolo(veste, titoliIndicati([...indicati, ...grafiche]), ambito, regia);
  const titolo = opzioni.find(({ valore }) => valore === titoloInUso(inUso.titolo, veste)) ?? opzioni[0];
  const inApertura = (mostrata?.offerte ?? []).flatMap(id => pagina?.offerte.find(offerta => offerta.id === id)?.nome ?? []);

  const descrizioneFondo = () => {
    if (inUso.fondo) return "Scelto da te.";
    if (mostrata?.fondo.scena) return "L'immagine dietro il titolo, dal volantino.";
    return veste.tinta ? "Letto dal volantino." : "Quello dell'insegna.";
  };

  return (
    <div className="divide-y divide-slate-100">
      <StatoLettura
        idKit={idKit}
        veste={veste}
        titoloScelto={inUso.titolo !== null}
        onControlla={() => setIndica(true)}
        onCopertina={() => scegli({ titolo: { tipo: "copertina" } })}
      />
      {conPiuAree && (
        <div className="flex flex-col gap-2 bg-slate-50 px-4 py-3">
          <p className="text-sm text-slate-700">Quello che cambi qui sotto vale per</p>
          <Segmenti<Ambito>
            etichetta="Dove valgono le modifiche"
            className="w-fit"
            valore={ambito}
            onChange={setAmbito}
            opzioni={[
              { valore: "tutte", etichetta: "Tutte le aree" },
              { valore: "area", etichetta: `Solo ${area.nome}` },
            ]}
          />
        </div>
      )}
      <ul className="divide-y divide-slate-100">
        <RigaAspetto
          titolo="Titolo"
          descrizione={titolo.valore === "copertina" ? titolo.titolo : titolo.descrizione}
          immagine={mostrata?.titolo?.src ?? mostrata?.copertina?.src ?? null}
          fondo={{ backgroundColor: mostrata?.fondo.tinta }}
        >
          {eccezioni("titolo")}
          <GruppoCardSelezionabili
            etichetta="Titolo della pagina"
            valore={titolo.valore}
            onChange={valore => {
              const opzione = opzioni.find(voce => voce.valore === valore);
              if (opzione) scegli({ titolo: opzione.scelta });
            }}
            opzioni={opzioni.map(({ valore, titolo: nome, descrizione, disabilitata }) => ({ valore, titolo: nome, descrizione, disabilitata }))}
          />
          {veste.copertina && (
            <Button type="button" variant="outline-secondary" size="sm" className="self-start" onClick={() => setIndica(true)}>
              <Lucide icon="SquareDashedMousePointer" aria-hidden="true" className="mr-1.5 h-4 w-4" />
              Indica il titolo sulla copertina
            </Button>
          )}
        </RigaAspetto>
        <RigaAspetto
          titolo="Colore di fondo"
          descrizione={descrizioneFondo()}
          immagine={null}
          fondo={{
            backgroundColor: mostrata?.fondo.tinta ?? inUso.fondo ?? veste.tinta ?? undefined,
            backgroundImage: mostrata && immagineDelFondo(mostrata.fondo),
          }}
        >
          {eccezioni("fondo")}
          <SceltaFondo
            scelto={inUso.fondo}
            letto={veste.tinta ?? mostrata?.fondo.tinta ?? "#ffffff"}
            onScelta={fondo => scegli({ fondo })}
            onLetto={() => scegli({ fondo: comeLetto("fondo", veste.tinta, ambito, regia) })}
          />
        </RigaAspetto>
      </ul>
      <div className="flex flex-col gap-3 px-4 py-4">
        <h3 className="title-card">Forma della pagina</h3>
        {eccezioni("forma")}
        <SceltaForma valore={inUso.forma ?? veste.forma} consigliata={veste.forma} onScelta={forma => scegli({ forma })} />
        {inUso.forma !== null && inUso.forma !== veste.forma && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="self-start px-0"
            onClick={() => scegli({ forma: comeLetto("forma", veste.forma, ambito, regia) })}
          >
            Torna a quella consigliata: {ETICHETTA_FORMA_PAGINA[veste.forma]}
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-1 px-4 py-4">
        <h3 className="title-card">Prodotti in apertura</h3>
        <p className="text-sm text-slate-600">
          {inApertura.length > 0 ? `${elenca(inApertura)}.` : "In questo giorno la pagina si apre senza prodotti."}
        </p>
        <Link to={`${paginaSitoWeb("volantini")}&ritocchi=${encodeURIComponent(idKit)}`} className="w-fit text-sm text-primary underline">
          Scegli quali mettere in evidenza
        </Link>
      </div>
      {indica && (
        <IndicaTitolo
          idKit={idKit}
          veste={veste}
          dove={!conPiuAree ? null : ambito === "area" ? `Vale solo per ${area.nome}.` : "Vale per tutte le aree."}
          onIndicato={grafica => {
            onIndicato(grafica);
            scegli({ titolo: { tipo: "grafica", grafica: grafica.id } });
          }}
          onChiudi={() => setIndica(false)}
        />
      )}
    </div>
  );
}
