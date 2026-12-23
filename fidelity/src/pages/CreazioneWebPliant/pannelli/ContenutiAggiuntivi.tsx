import Button from "@/components/Base/Button";
import { ClassicEditor } from "@/components/Base/Ckeditor";
import { FormField, FormInput, FormLabel, FormSelect } from "@/components/Base/Form";
import { Dialog } from "@/components/Base/Headless";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import EmptyState, { TestoVuoto } from "@/components/EmptyState";
import { useNotification } from "@/context/NotificationContext";
import { useFetchConfig } from "@/query/query";
import { guidIdDaUrlOlimpo } from "@/utils/olimpo";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useRevalidator } from "react-router-dom";
import { ServerCall } from "../../../../lib/server_call";
import type { ContenutoAggiuntivoReferenza, LoghiReferenza } from "../../../../lib/types";

type Regola = ContenutoAggiuntivoReferenza["regole"][number];

const OPERATORI: Record<Regola["operator"], string> = {
  equal: "Uguale",
  "not-equal": "Diverso",
  "greater-than": "Maggiore di",
  "less-than": "Minore di",
  contains: "Contiene",
  startsWith: "Inizia con",
  endsWith: "Termina con",
};

const CONTENUTO_NUOVO: ContenutoAggiuntivoReferenza = { guidId: "", titolo: "", regole: [], contenuto: { descrizione: "" } };

/**
 * Contenuti mostrati nelle schede delle referenze che rispettano le loro regole. Valgono per tutti i
 * workspace e si salvano da soli, senza passare dal Salva dell'editor.
 */
function ContenutiAggiuntivi({ contenuti }: { contenuti: ContenutoAggiuntivoReferenza[] | null }) {
  const [inModifica, setInModifica] = useState<ContenutoAggiuntivoReferenza | null>(null);

  return (
    <>
      <p className="mb-4 text-xs text-slate-500">
        Compaiono nelle referenze che rispettano le loro regole, in tutti i workspace. Si salvano subito.
      </p>
      {contenuti && contenuti.length > 0 ? (
        <ul className="divide-y divide-slate-200 border-y border-slate-200">
          {contenuti.map((contenuto) => (
            <li key={contenuto.guidId} className="flex items-start gap-2 py-3">
              <div className="min-w-0 flex-1">
                <h3 className="title-card break-words">{contenuto.titolo || "Senza titolo"}</h3>
                {contenuto.regole.length > 0 ? (
                  <ul className="mt-1 text-xs text-slate-500">
                    {contenuto.regole.map((regola, indice) => (
                      <li key={indice} className="break-words">
                        {regola.field} {OPERATORI[regola.operator]?.toLowerCase() ?? regola.operator} {regola.value}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <TestoVuoto>Nessuna regola</TestoVuoto>
                )}
              </div>
              <IconButton
                icona="Pen"
                etichetta={`Modifica ${contenuto.titolo || "contenuto senza titolo"}`}
                misura="sm"
                suggerimento={false}
                onClick={() => setInModifica(contenuto)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          compatta
          icon={contenuti ? "Layers" : "TriangleAlert"}
          title={contenuti ? "Nessun contenuto" : "Contenuti non caricati"}
          description={contenuti ? "Aggiungi il primo contenuto." : "Ricarica la pagina per riprovare."}
        />
      )}
      <Button type="button" variant="outline-secondary" className="mt-4 w-full" onClick={() => setInModifica(CONTENUTO_NUOVO)}>
        <Lucide icon="Plus" aria-hidden="true" className="mr-2 h-4 w-4" />
        Nuovo contenuto
      </Button>
      <Dialog size="xl" open={inModifica !== null} onClose={() => setInModifica(null)}>
        <Dialog.Panel>
          <Dialog.Title>{inModifica?.guidId ? "Modifica contenuto aggiuntivo" : "Nuovo contenuto aggiuntivo"}</Dialog.Title>
          {inModifica && <FormContenuto iniziale={inModifica} onChiudi={() => setInModifica(null)} />}
        </Dialog.Panel>
      </Dialog>
    </>
  );
}

interface FormContenutoProps {
  iniziale: ContenutoAggiuntivoReferenza;
  onChiudi: () => void;
}

function FormContenuto({ iniziale, onChiudi }: FormContenutoProps) {
  const [contenuto, setContenuto] = useState(iniziale);
  const { notifica } = useNotification();
  const revalidator = useRevalidator();
  const config = useFetchConfig();
  const { data: loghi = [] } = useQuery({
    queryKey: ["allLoghi"],
    queryFn: () => ServerCall.get<LoghiReferenza[]>("/getAllLoghiDaReferenze"),
  });

  const salvataggio = useMutation({
    mutationFn: () => ServerCall.post("/creaContenutiAggiuntiviReferenza", [contenuto]),
    onSuccess: () => {
      // Rilegge l'elenco; il workspace in modifica resta com'è
      revalidator.revalidate();
      notifica.successo("Contenuto aggiuntivo salvato");
      onChiudi();
    },
    onError: (errore: Error) => notifica.errore("Contenuto aggiuntivo non salvato", errore.message),
  });

  const aggiornaDettagli = (modifiche: Partial<ContenutoAggiuntivoReferenza["contenuto"]>) =>
    setContenuto((attuale) => ({ ...attuale, contenuto: { ...attuale.contenuto, ...modifiche } }));
  const aggiornaRegola = (indice: number, modifiche: Partial<Regola>) =>
    setContenuto((attuale) => ({
      ...attuale,
      regole: attuale.regole.map((regola, i) => (i === indice ? { ...regola, ...modifiche } : regola)),
    }));

  const { logo, logoUrl, sfondoLogo, descrizione } = contenuto.contenuto;
  const anteprimaLogo = logo === "custom" ? logoUrl : logo;

  return (
    <>
      <Dialog.Description className="space-y-5">
        <FormField etichetta="Titolo">
          <FormInput value={contenuto.titolo ?? ""} onChange={(e) => setContenuto({ ...contenuto, titolo: e.target.value })} />
        </FormField>
        <div className="flex items-start gap-4">
          <div className="flex-1 space-y-4">
            <FormField etichetta="Logo">
              <FormSelect value={logo ?? ""} onChange={(e) => aggiornaDettagli({ logo: e.target.value })}>
                <option value="">Nessun logo</option>
                <option value="custom">Da un indirizzo web</option>
                {loghi.map((voce, indice) => (
                  <option key={voce.guidId + indice} value={voce.guidId}>
                    {voce.sigla}
                  </option>
                ))}
              </FormSelect>
            </FormField>
            {logo === "custom" && (
              <>
                <FormField etichetta="Indirizzo del logo">
                  <FormInput value={logoUrl ?? ""} onChange={(e) => aggiornaDettagli({ logoUrl: e.target.value })} />
                </FormField>
                <FormField etichetta="Sfondo del logo">
                  <FormInput type="color" value={sfondoLogo ?? "#ffffff"} onChange={(e) => aggiornaDettagli({ sfondoLogo: e.target.value })} />
                </FormField>
              </>
            )}
          </div>
          {anteprimaLogo && (
            <img src={anteprimaLogo} alt="Logo scelto" className="h-28 w-28 flex-none rounded-control border border-slate-200 object-contain" />
          )}
        </div>
        <div>
          <FormLabel>Descrizione</FormLabel>
          <ClassicEditor className="sempre-chiaro rounded-md bg-white" value={descrizione} onChange={(testo) => aggiornaDettagli({ descrizione: testo })} />
        </div>
        <section>
          <h3 className="title-card mb-2">Regole</h3>
          {contenuto.regole.length === 0 && <TestoVuoto>Nessuna regola</TestoVuoto>}
          <ul className="space-y-2">
            {contenuto.regole.map((regola, indice) => (
              <li key={indice} className="flex items-center gap-2">
                <FormSelect
                  aria-label={`Campo della regola ${indice + 1}`}
                  value={regola.field}
                  onChange={(e) => aggiornaRegola(indice, { field: e.target.value })}
                >
                  <option value="">Scegli un campo</option>
                  {config.data?.webpliant.data_fields_refs.map((campo) => (
                    <option key={campo.expected_output} value={campo.expected_output}>
                      {campo.expected_output}
                    </option>
                  ))}
                  <option value="loghi">Loghi</option>
                </FormSelect>
                <FormSelect
                  aria-label={`Operatore della regola ${indice + 1}`}
                  value={regola.operator}
                  onChange={(e) => aggiornaRegola(indice, { operator: e.target.value as Regola["operator"] })}
                >
                  {Object.entries(OPERATORI).map(([valore, nome]) => (
                    <option key={valore} value={valore}>
                      {nome}
                    </option>
                  ))}
                </FormSelect>
                {regola.field === "loghi" ? (
                  <FormSelect
                    aria-label={`Logo della regola ${indice + 1}`}
                    value={regola.value}
                    onChange={(e) => aggiornaRegola(indice, { value: e.target.value })}
                  >
                    <option value="">Scegli un logo</option>
                    {loghi.map((voce, i) => (
                      <option key={i} value={guidIdDaUrlOlimpo(voce.guidId) ?? ""}>
                        {voce.sigla}
                      </option>
                    ))}
                  </FormSelect>
                ) : (
                  <FormInput
                    aria-label={`Valore della regola ${indice + 1}`}
                    placeholder="Valore"
                    value={regola.value}
                    onChange={(e) => aggiornaRegola(indice, { value: e.target.value })}
                  />
                )}
                <IconButton
                  icona="X"
                  etichetta={`Rimuovi regola ${indice + 1}`}
                  variante="danger"
                  onClick={() => setContenuto((attuale) => ({ ...attuale, regole: attuale.regole.filter((_, i) => i !== indice) }))}
                />
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline-secondary"
            size="sm"
            className="mt-3"
            onClick={() =>
              setContenuto((attuale) => ({ ...attuale, regole: [...attuale.regole, { field: "", operator: "equal", value: "" }] }))
            }
          >
            <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-4 w-4" />
            Aggiungi regola
          </Button>
        </section>
      </Dialog.Description>
      <Dialog.Footer>
        <Button type="button" variant="outline-secondary" onClick={onChiudi}>
          Annulla
        </Button>
        <Button type="button" variant="primary" loading={salvataggio.isPending} onClick={() => salvataggio.mutate()}>
          Salva
        </Button>
      </Dialog.Footer>
    </>
  );
}

export default ContenutiAggiuntivi;
