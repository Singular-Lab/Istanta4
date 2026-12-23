import Button from "@/components/Base/Button";
import { FormField, FormInput, FormSelect } from "@/components/Base/Form";
import { Dialog } from "@/components/Base/Headless";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import type { AreaResponseDTO, CanaleResponseDTO, PuntoVenditaResponseDTO } from "../../../server/core/dto";

const schema = yup.object({
  nomeWorkspace: yup.string().trim().required("Il nome del workspace è obbligatorio"),
  idArea: yup.string().default(""),
  idCanale: yup.string().default(""),
  idPV: yup.string().default(""),
});

export type ValoriWorkspace = yup.InferType<typeof schema>;

interface FormWorkspaceProps {
  iniziali?: Partial<ValoriWorkspace>;
  aree: AreaResponseDTO[] | null;
  canali: CanaleResponseDTO[] | null;
  puntiVendita: PuntoVenditaResponseDTO[] | null;
  /** Testo del pulsante che conferma: "Crea" o "Clona". */
  conferma: string;
  inCorso: boolean;
  onConferma: (valori: ValoriWorkspace) => void;
  onAnnulla: () => void;
}

/** Nome, area, canale e punto vendita di un workspace: lo stesso modulo per crearlo e per clonarlo. */
function FormWorkspace({ iniziali, aree, canali, puntiVendita, conferma, inCorso, onConferma, onAnnulla }: FormWorkspaceProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ValoriWorkspace>({
    resolver: yupResolver(schema),
    defaultValues: { nomeWorkspace: "", idArea: "", idCanale: "", idPV: "", ...iniziali },
  });

  return (
    <form onSubmit={handleSubmit(onConferma)} noValidate>
      <Dialog.Description className="flex flex-col gap-4">
        <FormField etichetta="Nome del workspace" obbligatorio errore={errors.nomeWorkspace?.message}>
          <FormInput type="text" {...register("nomeWorkspace")} />
        </FormField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField etichetta="Area">
            <FormSelect {...register("idArea")}>
              <option value="">Scegli un'area</option>
              {aree?.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.nome}
                </option>
              ))}
            </FormSelect>
          </FormField>
          <FormField etichetta="Canale">
            <FormSelect {...register("idCanale")}>
              <option value="">Scegli un canale</option>
              {canali?.map((canale) => (
                <option key={canale.id} value={canale.id}>
                  {canale.nome}
                </option>
              ))}
            </FormSelect>
          </FormField>
        </div>
        <FormField etichetta="Punto vendita (opzionale)">
          <FormSelect {...register("idPV")}>
            <option value="">Nessun punto vendita</option>
            {puntiVendita?.map((pv) => (
              <option key={pv.id} value={pv.id}>
                {pv.nome} - {pv.citta}
              </option>
            ))}
          </FormSelect>
        </FormField>
      </Dialog.Description>
      <Dialog.Footer>
        <Button type="button" variant="outline-secondary" onClick={onAnnulla}>
          Annulla
        </Button>
        <Button type="submit" variant="primary" loading={inCorso}>
          {conferma}
        </Button>
      </Dialog.Footer>
    </form>
  );
}

export default FormWorkspace;
