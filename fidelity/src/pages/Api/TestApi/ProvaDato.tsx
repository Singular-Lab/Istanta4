import { FormHelp, FormLabel, FormSelect } from "@/components/Base/Form";
import Sezione from "@/components/Base/Sezione";
import EmptyState from "@/components/EmptyState";
import { useState } from "react";
import CostruttoreChiamata from "../Query/CostruttoreChiamata";
import { useCatalogo } from "../Query/hooks";

/** Prova delle API sui dati della GDO: sceglie il dato e usa il costruttore di chiamate. */
function ProvaDato() {
  const { data: catalogo, isLoading } = useCatalogo();
  const [codice, setCodice] = useState("");
  const dati = catalogo?.dati ?? [];
  const dato = dati.find((d) => d.codice === codice) ?? dati[0];

  if (!isLoading && !dato) {
    return (
      <Sezione>
        <EmptyState compatta icon="Braces" title="Nessun dato da provare" description="Il catalogo non ha dati." />
      </Sezione>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <Sezione titolo="Dato" descrizione="Scegli cosa chiamare, poi componi la chiamata.">
        <div className="max-w-md">
          <FormLabel htmlFor="prova-dato">Dato</FormLabel>
          <FormSelect id="prova-dato" value={dato?.codice ?? ""} onChange={(e) => setCodice(e.target.value)}>
            {dati.map((d) => <option key={d.codice} value={d.codice}>{d.titolo}</option>)}
          </FormSelect>
          {dato && <FormHelp>{dato.descrizione}</FormHelp>}
        </div>
      </Sezione>
      {dato && <CostruttoreChiamata key={dato.codice} dato={dato} dati={dati} funzioni={catalogo?.funzioni ?? []} />}
    </div>
  );
}

export default ProvaDato;
