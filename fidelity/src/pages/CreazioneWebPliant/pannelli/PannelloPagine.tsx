import Button from "@/components/Base/Button";
import { FormField, FormInput, FormSelect } from "@/components/Base/Form";
import { Dialog } from "@/components/Base/Headless";
import Lucide from "@/components/Base/Lucide";
import { NavLaterale, VoceNavLaterale } from "@/components/Base/NavLaterale";
import TestoTroncato from "@/components/Base/TestoTroncato";
import { useState, type FormEvent } from "react";
import { TIPO_PAGINA } from "../../../../lib/enums";
import type { PaginaWebPliant } from "../../../../lib/types";
import { NOME_TIPO_PAGINA } from "../blocchi";

interface PannelloPagineProps {
  pagine: PaginaWebPliant[];
  indicePagina: number;
  onSeleziona: (indice: number) => void;
  onNuova: (nome: string, tipo: TIPO_PAGINA) => void;
}

/** Le pagine del workspace: scegliere quella da modificare o crearne una. */
function PannelloPagine({ pagine, indicePagina, onSeleziona, onNuova }: PannelloPagineProps) {
  const [nuovaAperta, setNuovaAperta] = useState(false);

  return (
    <>
      <NavLaterale etichetta="Pagine del workspace" className="-mx-2">
        {pagine.map((pagina, indice) => (
          <VoceNavLaterale
            key={pagina.id}
            corrente={indice === indicePagina}
            tipoCorrente="true"
            onClick={() => onSeleziona(indice)}
            fine={<span className="text-xs font-normal text-slate-500">{NOME_TIPO_PAGINA[pagina.tipo] ?? pagina.tipo}</span>}
          >
            <TestoTroncato testo={pagina.nome} />
          </VoceNavLaterale>
        ))}
      </NavLaterale>
      <Button type="button" variant="outline-secondary" className="mt-4 w-full" onClick={() => setNuovaAperta(true)}>
        <Lucide icon="Plus" aria-hidden="true" className="mr-2 h-4 w-4" />
        Nuova pagina
      </Button>
      <Dialog open={nuovaAperta} onClose={() => setNuovaAperta(false)}>
        <Dialog.Panel>
          <Dialog.Title>Nuova pagina</Dialog.Title>
          <FormNuovaPagina
            onAnnulla={() => setNuovaAperta(false)}
            onCrea={(nome, tipo) => {
              onNuova(nome, tipo);
              setNuovaAperta(false);
            }}
          />
        </Dialog.Panel>
      </Dialog>
    </>
  );
}

interface FormNuovaPaginaProps {
  onCrea: (nome: string, tipo: TIPO_PAGINA) => void;
  onAnnulla: () => void;
}

function FormNuovaPagina({ onCrea, onAnnulla }: FormNuovaPaginaProps) {
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("");
  const [inviato, setInviato] = useState(false);

  const invia = (evento: FormEvent) => {
    evento.preventDefault();
    setInviato(true);
    if (nome.trim() && tipo) onCrea(nome.trim(), tipo as TIPO_PAGINA);
  };

  return (
    <form onSubmit={invia} noValidate>
      <Dialog.Description className="space-y-4">
        <FormField etichetta="Nome della pagina" obbligatorio errore={inviato && !nome.trim() ? "Scrivi il nome della pagina" : undefined}>
          <FormInput value={nome} onChange={(e) => setNome(e.target.value)} />
        </FormField>
        <FormField etichetta="Tipo di pagina" obbligatorio errore={inviato && !tipo ? "Scegli il tipo di pagina" : undefined}>
          <FormSelect value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">Scegli un tipo</option>
            {Object.values(TIPO_PAGINA)
              .filter((valore) => valore !== TIPO_PAGINA.HOMEPAGE)
              .map((valore) => (
                <option key={valore} value={valore}>
                  {NOME_TIPO_PAGINA[valore]}
                </option>
              ))}
          </FormSelect>
        </FormField>
      </Dialog.Description>
      <Dialog.Footer>
        <Button type="button" variant="outline-secondary" onClick={onAnnulla}>
          Annulla
        </Button>
        <Button type="submit" variant="primary">
          Crea pagina
        </Button>
      </Dialog.Footer>
    </form>
  );
}

export default PannelloPagine;
