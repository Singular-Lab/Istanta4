import Button from "@/components/Base/Button";
import { ANELLO_FOCUS } from "@/components/Base/focus";
import Lucide from "@/components/Base/Lucide";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { aggiungiGiorni, giorniFra, mesiDelPeriodo } from "../../../../lib/pianificazione/lineaDelTempo";
import type { PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import { giornoEsteso } from "./etichette";
import { lineaDi, type LineaPromo } from "./linea";
import { VolantinoNellaLinea } from "./VolantinoNellaLinea";

/** Due settimane sono larghe quanto basta per copertina, nome e date. */
const PIXEL_AL_GIORNO = 18;
const DUE_SETTIMANE = 14 * PIXEL_AL_GIORNO;

const PASSI: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  PageDown: -7,
  PageUp: 7,
};

interface LineaPromozioniProps {
  elenco: readonly PromoInRegia[];
  aperta: PromoInRegia;
  oggi: string;
  /** Il giorno in cui si guarda la pagina. */
  giorno: string;
  onGiorno: (giorno: string) => void;
  onApri: (promo: PromoInRegia) => void;
  /** Se mostrare anche le promozioni delle altre insegne. */
  altreInsegne: boolean;
  onAltreInsegne: (mostrate: boolean) => void;
}

const quando = (giorno: string, oggi: string) => (giorno === oggi ? "Com'è oggi" : giorno < oggi ? "Com'era" : "Come sarà");

/**
 * Le promozioni una dopo l'altra: una riga per l'insegna aperta e, a richiesta, una per ognuna delle altre. La testina è il giorno in cui si guarda la pagina:
 * si trascina sulla riga dei mesi o si sposta con le frecce, e apre il volantino di quel giorno.
 */
export function LineaPromozioni({ elenco, aperta, oggi, giorno, onGiorno, onApri, altreInsegne, onAltreInsegne }: LineaPromozioniProps) {
  const linea = useMemo(() => lineaDi(elenco, oggi), [elenco, oggi]);
  const propria = linea.righe.filter(({ insegna }) => insegna.id === aperta.insegna.id);
  // Se il volantino aperto è stato ritirato la sua insegna può non avere più righe
  const righe = altreInsegne || !propria.length ? linea.righe : propria;
  const scorre = useRef<HTMLDivElement>(null);
  const testina = useRef<HTMLDivElement>(null);
  /** Mentre si trascina: il volantino si apre solo quando la testina si ferma. */
  const [inMano, setInMano] = useState<string | null>(null);
  const mostrato = inMano ?? giorno;
  const inPercento = (giorni: number) => `${(giorni / linea.giorni) * 100}%`;
  const entro = (cercato: string) => (cercato < linea.dal ? linea.dal : cercato > linea.al ? linea.al : cercato);

  // Il giorno guardato sta sempre in vista con il suo volantino, anche quando si arriva da un collegamento
  useEffect(() => {
    const riquadro = scorre.current;
    if (!riquadro || !testina.current) return;
    const { offsetLeft } = testina.current;
    if (offsetLeft < riquadro.scrollLeft + 40 || offsetLeft > riquadro.scrollLeft + riquadro.clientWidth - DUE_SETTIMANE) {
      riquadro.scrollLeft = offsetLeft - riquadro.clientWidth / 2;
    }
  }, [giorno, linea]);

  const giornoSotto = ({ clientX, currentTarget }: PointerEvent<HTMLElement>) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    return entro(aggiungiGiorni(linea.dal, Math.floor(((clientX - left) / width) * linea.giorni)));
  };

  const afferra = (evento: PointerEvent<HTMLElement>) => {
    if (evento.button !== 0) return;
    evento.currentTarget.setPointerCapture?.(evento.pointerId);
    setInMano(giornoSotto(evento));
  };

  const lascia = () => {
    if (inMano !== null && inMano !== giorno) onGiorno(inMano);
    setInMano(null);
  };

  const daTastiera = (evento: KeyboardEvent) => {
    const passo = PASSI[evento.key];
    if (passo === undefined && evento.key !== "Home") return;
    evento.preventDefault();
    onGiorno(passo === undefined ? oggi : entro(aggiungiGiorni(giorno, passo)));
  };

  return (
    <section aria-label="Promozioni nel tempo" className="flex gap-4 border-t border-slate-200 bg-white px-4 py-2.5">
      <div className="flex w-28 flex-none flex-col gap-1.5">
        <p className="mb-auto text-sm font-semibold text-slate-800">{quando(mostrato, oggi)}</p>
        <Button type="button" variant="outline-secondary" size="sm" disabled={giorno === oggi} onClick={() => onGiorno(oggi)}>
          Vai a oggi
        </Button>
        {linea.righe.length > 1 && (
          <Button type="button" variant="outline-secondary" size="sm" aria-expanded={altreInsegne} onClick={() => onAltreInsegne(!altreInsegne)}>
            Altre insegne
            <Lucide icon={altreInsegne ? "ChevronDown" : "ChevronUp"} aria-hidden="true" className="ml-1 h-3.5 w-3.5" />
          </Button>
        )}
      </div>
      <div ref={scorre} className="max-h-56 min-w-0 flex-1 overflow-auto">
        <div className="relative" style={{ minWidth: linea.giorni * PIXEL_AL_GIORNO }}>
          <div
            className="relative h-7 cursor-ew-resize touch-none select-none"
            onPointerDown={afferra}
            onPointerMove={evento => inMano !== null && setInMano(giornoSotto(evento))}
            onPointerUp={lascia}
            onPointerCancel={() => setInMano(null)}
          >
            <Mesi linea={linea} inPercento={inPercento} testina={entro(mostrato)} />
          </div>
          <div className="flex flex-col gap-1.5 pb-1">
            {righe.map(riga => (
              <RigaVolantini key={riga.insegna.id} riga={riga} aperta={aperta} conNome={linea.righe.length > 1} inPercento={inPercento} onApri={onApri} />
            ))}
          </div>
          {mostrato !== oggi && (
            <span
              aria-hidden="true"
              style={{ left: inPercento(giorniFra(linea.dal, oggi) + 0.5) }}
              className="pointer-events-none absolute inset-y-0 border-l border-dashed border-slate-500 pl-1 text-xs leading-6 text-slate-600"
            >
              <span className="bg-white px-0.5">oggi</span>
            </span>
          )}
          <div
            ref={testina}
            role="slider"
            tabIndex={0}
            aria-label="Giorno in cui guardare la pagina"
            aria-valuemin={0}
            aria-valuemax={linea.giorni - 1}
            aria-valuenow={giorniFra(linea.dal, giorno)}
            aria-valuetext={giornoEsteso(giorno)}
            onKeyDown={daTastiera}
            // Mezza giornata più in là: la testina sta sul giorno, non sul suo confine
            style={{ left: inPercento(giorniFra(linea.dal, entro(mostrato)) + 0.5) }}
            className={`pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 rounded-full bg-slate-900 ${ANELLO_FOCUS}`}
          >
            <span className="absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-xs font-medium text-slate-50">
              {giornoEsteso(mostrato)}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

type InPercento = (giorni: number) => string;

/** La data sulla testina è larga una settimana scarsa: vicino all'inizio di un mese ne coprirebbe il nome a metà. */
const sottoLaTestina = (inizioMese: string, testina: string) => {
  const distanza = giorniFra(inizioMese, testina);
  return distanza >= -4 && distanza <= 9;
};

function Mesi({ linea, inPercento, testina }: { linea: LineaPromo; inPercento: InPercento; testina: string }) {
  return mesiDelPeriodo(linea).map(({ dal, al, etichetta, breve }) => (
    <span
      key={dal}
      className="absolute inset-y-0 truncate border-l border-slate-200 pl-1.5 text-xs leading-6 text-slate-500"
      style={{ left: inPercento(giorniFra(linea.dal, dal)), width: inPercento(giorniFra(dal, al) + 1) }}
    >
      {!sottoLaTestina(dal, testina) && (giorniFra(dal, al) > 8 ? etichetta : breve)}
    </span>
  ));
}

const ALTA = 68;
const BASSA = 26;
const SPAZIO = 4;

function RigaVolantini({
  riga,
  aperta,
  conNome,
  inPercento,
  onApri,
}: {
  riga: LineaPromo["righe"][number];
  aperta: PromoInRegia;
  conNome: boolean;
  inPercento: InPercento;
  onApri: (promo: PromoInRegia) => void;
}) {
  const { insegna, corsie, volantini } = riga;
  const grande = insegna.id === aperta.insegna.id;
  // Due formati insieme: ognuno più basso, perché la riga non cresca troppo
  const altezza = !grande ? BASSA : corsie > 1 ? 52 : ALTA;
  return (
    <div>
      {conNome && <p className={`sticky left-0 w-fit pr-2 text-xs ${grande ? "font-semibold text-slate-800" : "text-slate-500"}`}>{insegna.nome}</p>}
      <ul aria-label={insegna.nome} className="relative" style={{ height: corsie * (altezza + SPAZIO) - SPAZIO }}>
        {volantini.map(({ promo, inizio, giorni, corsia }) => (
          <li
            key={promo.idKit}
            className="absolute px-px"
            style={{ left: inPercento(inizio), width: inPercento(giorni), top: corsia * (altezza + SPAZIO), height: altezza }}
          >
            <VolantinoNellaLinea promo={promo} grande={grande} aperto={promo.idKit === aperta.idKit} onApri={() => onApri(promo)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
