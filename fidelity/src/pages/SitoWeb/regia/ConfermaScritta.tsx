import Button from "@/components/Base/Button";
import { FormField, FormInput } from "@/components/Base/Form";
import type { CapitoloDelVolantino, SceltaCapitolo } from "../../../../lib/sitoWeb/regia/tipi";
import { LUNGHEZZE_REGIA } from "../../../../lib/sitoWeb/regia/validatori";
import { fondoCapitolo, testoPagine } from "./sezioni";

interface ConfermaScrittaProps {
  capitolo: CapitoloDelVolantino;
  scelta: SceltaCapitolo;
  /** L'immagine della scritta; null finché non c'è l'anteprima. */
  src: string | null;
  onCambia: (modifica: Partial<SceltaCapitolo>) => void;
  /** Alla prossima da confermare. */
  onAvanti: () => void;
}

/**
 * Che cosa c'è scritto nella scritta disegnata, per poterla usare. Il testo vale già mentre si scrive: Invio o
 * "Conferma" servono solo a passare alla prossima.
 */
export function ConfermaScritta({ capitolo, scelta, src, onCambia, onAvanti }: ConfermaScrittaProps) {
  return (
    <form
      onSubmit={evento => {
        evento.preventDefault();
        onAvanti();
      }}
      className="flex flex-col gap-3"
    >
      <div
        className="flex h-36 items-center justify-center overflow-hidden rounded-control border border-slate-200 bg-slate-100 p-3"
        style={{ backgroundColor: fondoCapitolo(capitolo) }}
      >
        {src && <img src={src} alt={`Scritta del volantino, ${testoPagine(capitolo.pagine)}`} className="max-h-full max-w-full object-contain" />}
      </div>
      <FormField etichetta="Che cosa c'è scritto?" aiuto="Una volta confermata, la scritta disegnata si usa da sola in ogni promozione.">
        <FormInput
          type="text"
          autoComplete="off"
          data-testo-scritta
          maxLength={LUNGHEZZE_REGIA.titolo}
          value={scelta.nome ?? ""}
          onChange={({ target }) => onCambia({ nome: target.value || null })}
        />
      </FormField>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={!scelta.nome?.trim()}>
          Conferma
        </Button>
        <Button
          type="button"
          variant="outline-secondary"
          size="sm"
          onClick={() => {
            onCambia({ senzaTestata: true, nome: null });
            onAvanti();
          }}
        >
          Non è un titolo
        </Button>
      </div>
    </form>
  );
}
