import Segmenti from "@/components/Base/Segmenti";
import { CodeBlock } from "@/pages/Documentazione/DocsCondivisi";
import { useState } from "react";
import { esempioChiamata, etichettaLinguaggio, LINGUAGGI, linguaggioSalvato, salvaLinguaggio, type Linguaggio, type RichiestaEsempio } from "./esempiChiamata";

/** La chiamata in più linguaggi: una scelta a schede e l'esempio pronto da copiare. La scelta si ricorda. */
export default function EsempiChiamata({ richiesta }: { richiesta: RichiestaEsempio }) {
  const [linguaggio, setLinguaggio] = useState<Linguaggio>(linguaggioSalvato);
  return (
    <div className="space-y-3">
      <Segmenti<Linguaggio>
        etichetta="Linguaggio"
        valore={linguaggio}
        onChange={(l) => {
          setLinguaggio(l);
          salvaLinguaggio(l);
        }}
        opzioni={LINGUAGGI.map((l) => ({ valore: l.valore, etichetta: l.etichetta }))}
      />
      <CodeBlock language={etichettaLinguaggio(linguaggio)} code={esempioChiamata(linguaggio, richiesta, window.location.origin)} />
    </div>
  );
}
