import { formatNumero } from "@/utils/format";
import Chip from "@/components/Base/Chip";
import { twMerge } from "@/utils/twMerge";

/** Un ruolo che si può scegliere: il valore va nell'indirizzo, il conteggio dice quanti elementi lo hanno. */
export interface VoceRuolo {
  valore: string;
  etichetta: string;
  conteggio: number;
}

export interface SceltaRuoliProps {
  /** Nome del gruppo per le tecnologie assistive, per esempio "Ruolo dei prodotti in comune". */
  etichetta: string;
  voci: readonly VoceRuolo[];
  /** I valori scelti; nessuno vuol dire tutti i ruoli. */
  scelti: readonly string[];
  onCambia: (scelti: string[]) => void;
  /** Cosa contano i numeri, per il suggerimento: ["prodotto", "prodotti"] o ["box", "box"]. */
  unita: readonly [singolare: string, plurale: string];
  className?: string;
}

/** I ruoli scelti nell'indirizzo, separati da virgola (?ruolo=Star,Prima pagina): nessuno vuol dire tutti. */
export const ruoliDaIndirizzo = (valore: string | null | undefined): string[] =>
  [...new Set((valore ?? "").split(",").map(voce => voce.trim()).filter(Boolean))];

/** I ruoli scelti da scrivere nell'indirizzo; null quando non ce n'è nessuno, così il parametro sparisce. */
export const ruoliInIndirizzo = (scelti: readonly string[]): string | null => (scelti.length > 0 ? scelti.join(",") : null);

/**
 * Il filtro per ruolo a scelta multipla (spec volantini-pop, "Ruolo e filtri dei prodotti della
 * promozione"; spec insight-volantino, "Elenco delle referenze del volantino"): una pillola per ruolo
 * con il numero dei suoi elementi, che si accende e si spegne; più ruoli scelti valgono in alternativa.
 * "Tutti i ruoli" toglie la scelta. Un ruolo scelto che non è più fra le voci (indirizzo vecchio, filtri
 * cambiati) resta visibile con 0, da togliere.
 */
export function SceltaRuoli({ etichetta, voci, scelti, onCambia, unita, className }: SceltaRuoliProps) {
  const presenti = new Set(voci.map(voce => voce.valore));
  const tutte: VoceRuolo[] = [
    ...voci,
    ...scelti.filter(valore => !presenti.has(valore)).map(valore => ({ valore, etichetta: valore, conteggio: 0 })),
  ];
  const sceltiSet = new Set(scelti);
  const cambia = (valore: string) => onCambia(sceltiSet.has(valore) ? scelti.filter(voce => voce !== valore) : [...scelti, valore]);
  const conteggio = (numero: number) => `${formatNumero(numero)} ${numero === 1 ? unita[0] : unita[1]}`;

  return (
    <div role="group" aria-label={etichetta} className={twMerge("flex flex-wrap items-center gap-1.5", className)}>
      <Chip etichetta="Tutti i ruoli" selezionato={scelti.length === 0} onClick={() => onCambia([])} />
      {tutte.map(voce => (
        <Chip
          key={voce.valore}
          etichetta={voce.etichetta}
          conteggio={voce.conteggio}
          selezionato={sceltiSet.has(voce.valore)}
          title={`${voce.etichetta}: ${conteggio(voce.conteggio)}`}
          onClick={() => cambia(voce.valore)}
        />
      ))}
    </div>
  );
}

export default SceltaRuoli;
