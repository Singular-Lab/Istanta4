import GruppoCardSelezionabili from "@/components/Base/CardSelezionabile";
import { useState } from "react";

/** Se la decisione riguarda anche le sezioni di tutte le promozioni: si parte da quella che cambia di meno. */
export function SceltaPromozioni({ effetto, onScelta }: { /** Che cosa succede scegliendole tutte. */ effetto: string; onScelta: (tutte: boolean) => void }) {
  const [tutte, setTutte] = useState(false);
  return (
    <GruppoCardSelezionabili
      etichetta="Quali promozioni"
      className="mt-4"
      valore={tutte}
      onChange={valore => {
        setTutte(valore);
        onScelta(valore);
      }}
      opzioni={[
        { valore: false, titolo: "Solo questa promozione", descrizione: "Le sezioni di tutte le promozioni restano nella bozza." },
        { valore: true, titolo: "Anche le sezioni di tutte le promozioni", descrizione: effetto },
      ]}
    />
  );
}
