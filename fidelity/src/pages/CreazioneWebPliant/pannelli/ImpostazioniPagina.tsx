import { FormField, FormInput } from "@/components/Base/Form";
import { useState } from "react";
import { InteractionType, TIPO_PAGINA } from "../../../../lib/enums";
import type { PaginaWebPliant, PolicyDiVisualizzazioneType } from "../../../../lib/types";
import { NOME_TIPO_PAGINA } from "../blocchi";
import PolicyDiVisualizzazione from "../sub-components/PolicyDiVisualizzazione";

const POLICY_VUOTA: PolicyDiVisualizzazioneType = { locked: false, visualizzazione: [], filtri_contenuto: [] };

interface ImpostazioniPaginaProps {
  pagina: PaginaWebPliant;
  onAggiorna: (modifiche: Partial<Pick<PaginaWebPliant, "nome" | "settings">>) => void;
}

/** Nome e regole di visualizzazione della pagina aperta. La homepage si vede sempre: niente regole. */
function ImpostazioniPagina({ pagina, onAggiorna }: ImpostazioniPaginaProps) {
  const [nome, setNome] = useState(pagina.nome);
  const policy = pagina.settings?.policy ?? POLICY_VUOTA;
  const aggiornaPolicy = (nuova: PolicyDiVisualizzazioneType) => onAggiorna({ settings: { ...pagina.settings, policy: nuova } });

  return (
    <div className="space-y-5">
      <FormField
        etichetta="Nome della pagina"
        obbligatorio
        aiuto={`Tipo: ${NOME_TIPO_PAGINA[pagina.tipo] ?? pagina.tipo}`}
        errore={nome.trim() ? undefined : "La pagina deve avere un nome: resta quello di prima"}
      >
        <FormInput
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            // Senza un nome la pagina non si riconosce più nell'elenco e nella sitemap
            if (e.target.value.trim()) onAggiorna({ nome: e.target.value });
          }}
        />
      </FormField>
      {pagina.tipo !== TIPO_PAGINA.HOMEPAGE && (
        <section className="border-t border-slate-200 pt-4">
          <h3 className="title-card mb-3">Policy di visualizzazione</h3>
          <PolicyDiVisualizzazione
            tipo_interazione={InteractionType.PAGES}
            locked={policy.locked}
            oggettoPolicyDiVisualizzazione={policy}
            updatePolicy={aggiornaPolicy}
            handlePolicyDiVisualizzazione={() => aggiornaPolicy({ ...policy, locked: !policy.locked })}
          />
        </section>
      )}
    </div>
  );
}

export default ImpostazioniPagina;
