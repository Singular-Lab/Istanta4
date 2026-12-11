import ElencoDati from "@/components/Base/ElencoDati";
import Sezione from "@/components/Base/Sezione";
import TestoTroncato from "@/components/Base/TestoTroncato";
import { formatDataOraEstesa, formatNumero } from "@/utils/format";
import { FC } from "react";
import { KitInfoProps } from "../types";

/**
 * KitInfo - Pannello con informazioni dettagliate del kit.
 * Mostra ID, codici, quantità e date.
 */
type Riga = { etichetta: string; valore: string; titolo?: string; mono?: boolean };

const KitInfo: FC<KitInfoProps> = ({ lavorazione }) => {
  const righe = ([
    { etichetta: "ID kit", valore: `${lavorazione.guidId.slice(0, 8)}...`, titolo: lavorazione.guidId, mono: true },
    lavorazione.codiceArea ? { etichetta: "Codice area", valore: lavorazione.codiceArea } : null,
    lavorazione.codiceCanale ? { etichetta: "Codice canale", valore: lavorazione.codiceCanale } : null,
    lavorazione.quantitaCopie ? { etichetta: "Quantità copie", valore: formatNumero(lavorazione.quantitaCopie) } : null,
    lavorazione.promo.nome ? { etichetta: "Promo", valore: lavorazione.promo.nome, titolo: lavorazione.promo.nome } : null,
    { etichetta: "Data creazione", valore: formatDataOraEstesa(lavorazione.createdAt) },
  ] as (Riga | null)[]).filter((riga): riga is Riga => riga !== null);

  return (
    <Sezione icona="Info" titolo="Informazioni kit" descrizione="Dettagli configurazione">
      <ElencoDati
        disposizione="righe"
        className="-my-2"
        voci={righe.map((riga) => ({
          etichetta: riga.etichetta,
          valore: riga.mono ? (
            // L'ID è già accorciato: il suggerimento mostra quello intero
            <span title={riga.titolo} className="font-mono">{riga.valore}</span>
          ) : (
            <TestoTroncato testo={riga.valore} className="ml-auto max-w-40 font-semibold" />
          ),
        }))}
      />
    </Sezione>
  );
};

export default KitInfo;
