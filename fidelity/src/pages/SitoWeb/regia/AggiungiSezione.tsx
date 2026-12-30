import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import { TestoVuoto } from "@/components/EmptyState";
import { ETICHETTA_BLOCCO, type Blocco, type ContenutoRegia } from "../../../../lib/sitoWeb/regia/tipi";
import { BLOCCHI_MASSIMI } from "../../../../lib/sitoWeb/regia/validatori";
import { CaricaImmagine } from "../pagina/CaricaImmagine";
import { blocchiDi } from "./contenuto";
import { ICONA_BLOCCO } from "./etichette";
import { isUnico, nuovaImmagine, nuovoBlocco, type TipoNuovo } from "./sezioni";

const NUOVI: readonly TipoNuovo[] = ["offerte", "testo", "buono", "punti-vendita", "sfogliabile"];

/** Quello che la GDO aggiunge alle sezioni del volantino. */
export function AggiungiSezione({ contenuto, onAggiungi }: { contenuto: ContenutoRegia; onAggiungi: (blocco: Blocco) => void }) {
  const presenti = blocchiDi(contenuto).map(({ blocco }) => blocco.tipo);
  return (
    <div className="flex flex-col gap-3 p-4">
      <h3 className="title-card">Aggiungi una sezione</h3>
      {contenuto.regia.blocchi.length >= BLOCCHI_MASSIMI ? (
        <TestoVuoto>Hai già aggiunto {BLOCCHI_MASSIMI} sezioni, il massimo.</TestoVuoto>
      ) : (
        <div className="flex flex-wrap gap-2">
          {NUOVI.filter(tipo => !isUnico(tipo) || !presenti.includes(tipo)).map(tipo => (
            <Button key={tipo} type="button" variant="outline-secondary" size="sm" onClick={() => onAggiungi(nuovoBlocco(tipo))}>
              <Lucide icon={ICONA_BLOCCO[tipo]} aria-hidden="true" className="mr-1.5 h-4 w-4" />
              {ETICHETTA_BLOCCO[tipo]}
            </Button>
          ))}
          <CaricaImmagine etichetta={ETICHETTA_BLOCCO.immagine} icona={ICONA_BLOCCO.immagine} onCaricata={(immagine, proporzione) => onAggiungi(nuovaImmagine(immagine, proporzione))} />
        </div>
      )}
    </div>
  );
}
