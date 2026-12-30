import Button from "@/components/Base/Button";
import { FormField } from "@/components/Base/Form";
import { useState } from "react";
import { isColore } from "../../../../lib/sitoWeb/validatori";
import { CampoColore } from "../CampoColore";

/** Il colore dietro il titolo: quello letto o uno scelto. */
export function SceltaFondo({
  scelto,
  letto,
  onScelta,
  onLetto,
}: {
  /** Null: quello letto. */
  scelto: string | null;
  letto: string;
  onScelta: (colore: string) => void;
  onLetto: () => void;
}) {
  // Un colore scritto a metà resta nel campo e non cambia la pagina
  const [aMeta, setAMeta] = useState<string | null>(null);
  const scrivi = (colore: string) => {
    if (!isColore(colore)) return setAMeta(colore);
    setAMeta(null);
    onScelta(colore);
  };
  return (
    <>
      <FormField
        etichetta="Colore"
        aiuto="Un colore scelto da te toglie la sfumatura e l'immagine di fondo. Le scritte restano sempre leggibili."
        errore={aMeta === null ? null : "Scrivi il colore come #rrggbb."}
      >
        <CampoColore nome="Colore di fondo" valore={aMeta ?? scelto ?? letto} onChange={scrivi} />
      </FormField>
      {scelto !== null && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="self-start px-0"
          onClick={() => {
            setAMeta(null);
            onLetto();
          }}
        >
          Torna a quello del volantino
        </Button>
      )}
    </>
  );
}
