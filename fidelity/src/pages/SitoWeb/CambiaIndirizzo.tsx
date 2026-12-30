import Button from "@/components/Base/Button";
import { FormErrore, FormField, FormInput } from "@/components/Base/Form";
import { Dialog } from "@/components/Base/Headless";
import { useNotification } from "@/context/NotificationContext";
import { useSalvaPercorso } from "@/query/sitoWeb";
import { useState } from "react";
import { percorsoIndirizzo } from "../../../lib/sitoWeb/percorsi";
import type { IndirizzoWeb } from "../../../lib/sitoWeb/tipi";
import { problemaPercorso } from "../../../lib/sitoWeb/validatori";
import { nomeIndirizzo } from "./nomeIndirizzo";

/** Cambia la parte dell'indirizzo con l'insegna e l'area; il vecchio continua a funzionare. */
export function CambiaIndirizzo({ indirizzo, onChiudi }: { indirizzo: IndirizzoWeb; onChiudi: () => void }) {
  const { notifica } = useNotification();
  const salva = useSalvaPercorso();
  const [scritto, setScritto] = useState(indirizzo.percorso);
  const percorso = scritto.trim();
  const cambiato = percorso !== indirizzo.percorso;
  const problema = cambiato ? problemaPercorso({ percorso }) : null;

  const invia = (evento: React.FormEvent) => {
    evento.preventDefault();
    if (!cambiato || problema) return;
    salva.mutate(
      { idIndirizzo: indirizzo.id, percorso },
      {
        onSuccess: () => {
          notifica.successo(`Indirizzo di ${nomeIndirizzo(indirizzo)} cambiato`);
          onChiudi();
        },
      }
    );
  };

  return (
    <Dialog open onClose={onChiudi} centered>
      <Dialog.Panel>
        <form onSubmit={invia}>
          <Dialog.Title>Cambia l'indirizzo di {nomeIndirizzo(indirizzo)}</Dialog.Title>
          <div className="flex flex-col gap-4 p-5">
            <FormField etichetta="Insegna e area nell'indirizzo" errore={problema} aiuto={`Diventa ${percorsoIndirizzo(percorso)}`}>
              <FormInput type="text" autoCapitalize="none" spellCheck={false} value={scritto} onChange={evento => setScritto(evento.target.value)} />
            </FormField>
            <p className="text-sm text-slate-600">Il vecchio indirizzo rimanda al nuovo: i QR già stampati restano validi.</p>
            <FormErrore role="alert">{salva.error?.message}</FormErrore>
          </div>
          <Dialog.Footer>
            <Button type="button" variant="outline-secondary" onClick={onChiudi}>
              Annulla
            </Button>
            <Button type="submit" variant="primary" loading={salva.isPending} disabled={!cambiato || !!problema}>
              Salva l'indirizzo
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Panel>
    </Dialog>
  );
}
