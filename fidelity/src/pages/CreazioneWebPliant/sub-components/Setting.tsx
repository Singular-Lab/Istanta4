import { ClassicEditor } from "@/components/Base/Ckeditor";
import { FormCheck, FormInput, FormLabel, FormSelect } from "@/components/Base/Form";
import { Dialog } from "@/components/Base/Headless";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import TomSelect from "@/components/Base/TomSelect";
import EmptyState from "@/components/EmptyState";
import { useKeyframeEvents } from "@/context/KeyframeEventContext";
import { Editor } from "@monaco-editor/react";
import dayjs from "dayjs";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { InteractionType } from "../../../../lib/enums";
import { AttributiCaroselloWebpliant, DESIGN_KIT, IPromo, PageLayoutItem, PaginaWebPliant, PolicyDiVisualizzazioneType, Ricette } from "../../../../lib/types";
import { PromoResponseDTO, TipiDiExportResponseDTO } from "../../../../server/core/dto";
import CarouselContent from "./Carousel";
import GrigliaReferenze from "./GrigliaReferenze";
import PolicyDiVisualizzazione from "./PolicyDiVisualizzazione";
import { FileUploadArea, FormField, SettingsSection } from "./sezioniImpostazioni";

// --- Custom Hooks ---

/**
 * Utility per deep merge di oggetti
 */
const deepMerge = (...objs: any[]) =>
  objs.reduce((acc, obj) => {
    Object.entries(obj || {}).forEach(([k, v]) => {
      if (Array.isArray(v)) acc[k] = v.slice();
      else if (v && typeof v === "object") acc[k] = deepMerge(acc[k] || {}, v);
      else acc[k] = v;
    });
    return acc;
  }, {} as any);

/**
 * Hook per gestire input con debounce intelligente
 * Lo stato locale si aggiorna immediatamente, il callback viene chiamato con debounce
 */
const useDebouncedInput = (
  initialValue: string,
  onValueChange: (value: string) => void,
  delay: number = 500
) => {
  const [localValue, setLocalValue] = useState(initialValue);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    setLocalValue(initialValue);
  }, [initialValue]);

  const handleChange = useCallback((value: string) => {
    setLocalValue(value);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      onValueChange(value);
    }, delay);
  }, [onValueChange, delay]);

  const handleBlur = useCallback(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    // Uscire dal campo senza averlo cambiato non è una modifica
    if (localValue !== initialValue) onValueChange(localValue);
  }, [localValue, initialValue, onValueChange]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return { value: localValue, onChange: handleChange, onBlur: handleBlur };
};

// --- Enhanced Helper Components ---

/** Immagine o video già caricato, con il comando per toglierlo. */
const MediaPreview: React.FC<{
  src: string;
  alt: string;
  onRemove: () => void;
  type?: 'image' | 'video';
}> = ({ src, alt, onRemove, type = 'image' }) => (
  <div className="group relative">
    {type === 'image' ? (
      <img src={src} alt={alt} className="h-auto w-full rounded-control border border-slate-200" />
    ) : (
      <video controls className="h-auto w-full rounded-control border border-slate-200">
        <source src={src} type="video/mp4" />
      </video>
    )}
    <IconButton
      icona="Trash2"
      etichetta={`Rimuovi ${alt}`}
      variante="su-immagine"
      onClick={onRemove}
      className="absolute right-2 top-2"
    />
  </div>
);

/**
 * Input con debounce intelligente
 */
const DebouncedFormInput: React.FC<{
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
  delay?: number;
  min?: number;
}> = ({
  value,
  onValueChange,
  placeholder,
  type = "text",
  className = "w-full",
  delay = 500,
  min
}) => {
    const { value: localValue, onChange, onBlur } = useDebouncedInput(
      value,
      onValueChange,
      delay
    );

    return (
      <FormInput
        type={type}
        value={localValue}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        className={className}
        min={min}
      />
    );
  };

export interface ElementSettingsProps {
  element: PageLayoutItem | null;
  updateElementContent: (id: string, content: any) => void;
  updateElement: (id: string, element: PageLayoutItem) => void;
  policy?: {
    locked: boolean,
  };
  pages: PaginaWebPliant[];
  dataPerSelezioneRicette: any;
  dataPerKitDesign: DESIGN_KIT[];
  dataPerTipiExport: TipiDiExportResponseDTO[];
  promos: PromoResponseDTO[];
}

const ElementSettings: React.FC<ElementSettingsProps> = ({
  element,
  updateElementContent,
  updateElement,
  pages,
  dataPerSelezioneRicette,
  dataPerKitDesign,
  dataPerTipiExport,
  promos
}) => {
  const [selectedRicettaId, setSelectedRicettaId] = React.useState<string>("");

  const { id, type, content } = element || {};

  // Keyframe logic: scrittura keyframe-aware + lettura con merge silenzioso
  const { hasActiveKeyframeFor, recordModification, getComponentModifications, selectedDate } = useKeyframeEvents();

  // Contenuto effettivo = base + tutte le modifiche del keyframe attivo (deep merge)
  const effectiveContent = useMemo(() => {
    // Copia: i form qui sotto modificano gli elenchi sul posto, e il contenuto dell'editor non deve cambiare con loro
    const base = structuredClone(content || {}) as any;
    if (!id) return base;

    // Le funzioni del contesto non cambiano con la data: la dipendenza è la data stessa
    const hasKeyframe = selectedDate !== null && hasActiveKeyframeFor(id);

    // Se c'è un keyframe attivo, fai merge con le sue modifiche
    if (hasKeyframe) {
      const activeMods = getComponentModifications(id);
      const contentMods = activeMods
        .filter(m => m.modificationType === 'content' && m.content)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      // Deep merge: base + tutte le modifiche del keyframe attivo
      const overrides = contentMods.map(m => m.content || {});
      const result = deepMerge(base, ...overrides);

      return result;
    }

    // Altrimenti usa solo il contenuto base
    return base;
  }, [id, content, getComponentModifications, hasActiveKeyframeFor, selectedDate]);

  // Scrittura: se in range → keyframe (patch), altrimenti → base (patch)
  const handleContentChange = useCallback((modifiche: any) => {
    if (!id) return;
    const patch = structuredClone(modifiche);

    if (hasActiveKeyframeFor(id)) {
      // Se siamo in keyframe, prendi il payload corrente del keyframe attivo
      const activeMods = getComponentModifications(id);
      const contentMods = activeMods
        .filter(m => m.modificationType === 'content' && m.content)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      // Payload corrente del keyframe (solo override, senza base)
      const currentKF = contentMods.reduce((acc, m) => deepMerge(acc, m.content || {}), {});

      // Merge la patch con il payload corrente del keyframe
      const nextKF = deepMerge(currentKF, patch);

      // Salva il nuovo payload completo nel keyframe attivo
      recordModification(id, 'content', nextKF);
    } else {
      // Fuori dai keyframe, aggiorna il base mergiando la patch
      updateElementContent(id, deepMerge(content || {}, patch));
    }
  }, [id, hasActiveKeyframeFor, recordModification, getComponentModifications, content, updateElementContent]);

  const handleFileRead = useCallback((file: File, fieldName: string) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      handleContentChange({ [fieldName]: e.target?.result });
    };
    reader.readAsDataURL(file);
  }, [handleContentChange]);

  const handlePolicyDiVisualizzazione = () => {
    if (updateElement && element?.policy) {
      updateElement(id || "", {
        ...element,
        policy: {
          ...element?.policy,
          locked: !element?.policy.locked
        }
      });
    } else {
      if (updateElement && element) {
        updateElement(id || "", {
          ...element,
          policy: {
            locked: true,
            visualizzazione: element.policy?.visualizzazione ?? [],
            filtri_contenuto: element.policy?.filtri_contenuto ?? []
          }
        });
      }
    }
  };

  const renderSettings = useMemo(() => {
    switch (type) {
      case "image":
        return (
          <div>
            <SettingsSection title="Immagine Desktop">
              {!effectiveContent?.src ? (
                <FileUploadArea
                  onFileSelect={(file) => handleFileRead(file, 'src')}
                  title="Carica Immagine Desktop"
                  description="Formati supportati: JPG, PNG, SVG, WebP"
                  maxSize="5MB"
                />
              ) : (
                <MediaPreview
                  src={effectiveContent.src}
                  alt="Immagine Desktop"
                  onRemove={() => handleContentChange({ src: "" })}
                  type="image"
                />
              )}
            </SettingsSection>

            <SettingsSection title="Immagine Mobile">
              {!effectiveContent?.srcMobile ? (
                <FileUploadArea
                  onFileSelect={(file) => handleFileRead(file, 'srcMobile')}
                  title="Carica Immagine Mobile"
                  description="Versione ottimizzata per dispositivi mobili"
                  maxSize="3MB"
                />
              ) : (
                <MediaPreview
                  src={effectiveContent.srcMobile}
                  alt="Immagine Mobile"
                  onRemove={() => handleContentChange({ srcMobile: "" })}
                  type="image"
                />
              )}
            </SettingsSection>

            <SettingsSection title="Link e Navigazione">
              <div className="grid grid-cols-1 gap-4">
                <FormField label="URL Esterno" helperText="Collegamento a sito web esterno">
                  <DebouncedFormInput
                    type="url"
                    value={effectiveContent?.link || ""}
                    onValueChange={(value) => handleContentChange({ link: value })}
                    placeholder="https://esempio.com"
                  />
                </FormField>

                <div className="flex items-center space-x-3 my-4">
                  <div className="flex-1 h-px bg-slate-200"></div>
                  <span className="text-sm text-slate-500 bg-white px-3">oppure</span>
                  <div className="flex-1 h-px bg-slate-200"></div>
                </div>

                <FormField label="Pagina Interna" helperText="Seleziona una pagina esistente">
                  <FormSelect
                    value={effectiveContent?.page || ""}
                    onChange={(e) => handleContentChange({ page: e.target.value })}
                    className="w-full"
                  >
                    <option value="">Nessuna pagina selezionata</option>
                    {pages.map((page) => (
                      <option key={page.id} value={page.id}>{page.nome}</option>
                    ))}
                  </FormSelect>
                </FormField>
              </div>
            </SettingsSection>

            <SettingsSection title="Accessibilità e SEO">
              <FormField
                label="Testo Alternativo"
                helperText="Descrizione dell'immagine per screen reader e SEO"
                required
              >
                <DebouncedFormInput
                  type="text"
                  value={effectiveContent?.alt || ""}
                  onValueChange={(value) => handleContentChange({ alt: value })}
                  placeholder="Descrizione dell'immagine"
                />
              </FormField>
            </SettingsSection>
          </div>
        );

      case "text":
        return (
          <div>
            <SettingsSection title="Editor Testo">
              <ClassicEditor className="sempre-chiaro rounded-md bg-white"
                value={effectiveContent?.text || ""}
                onChange={(data) => handleContentChange({ text: data })}
              />
            </SettingsSection>
          </div>
        );

      case "video":
        return (
          <div>
            <SettingsSection title="Configurazione Video">
              <FormField label="Breakpoint Video" helperText="Larghezza in pixel per il cambio video desktop/mobile">
                <DebouncedFormInput
                  type="number"
                  value={effectiveContent?.widthBreakPoint || ""}
                  min={0}
                  onValueChange={(value) => handleContentChange({ widthBreakPoint: value })}
                  placeholder="768"
                />
              </FormField>
            </SettingsSection>

            <SettingsSection title="Video Desktop">
              {!effectiveContent?.srcDesktop ? (
                <FileUploadArea
                  onFileSelect={(file) => handleFileRead(file, 'srcDesktop')}
                  title="Carica Video Desktop"
                  allowedTypes="video/*"
                  description="Formati supportati: MP4, WebM, AVI"
                  maxSize="50MB"
                />
              ) : (
                <MediaPreview
                  src={effectiveContent.srcDesktop}
                  alt="Video Desktop"
                  onRemove={() => handleContentChange({ srcDesktop: "" })}
                  type="video"
                />
              )}

              {!effectiveContent?.thumbnailSrcDesktop && effectiveContent?.srcDesktop && (
                <div className="mt-4">
                  <FormField label="Thumbnail Desktop" helperText="Immagine di anteprima del video">
                    <FileUploadArea
                      onFileSelect={(file) => handleFileRead(file, 'thumbnailSrcDesktop')}
                      title="Carica Thumbnail"
                      allowedTypes="image/*"
                      maxSize="2MB"
                    />
                  </FormField>
                </div>
              )}

              {effectiveContent?.thumbnailSrcDesktop && (
                <div className="mt-4">
                  <MediaPreview
                    src={effectiveContent.thumbnailSrcDesktop}
                    alt="Thumbnail Desktop"
                    onRemove={() => handleContentChange({ thumbnailSrcDesktop: "" })}
                    type="image"
                  />
                </div>
              )}
            </SettingsSection>

            <SettingsSection title="Video Mobile">
              {!effectiveContent?.srcMobile ? (
                <FileUploadArea
                  onFileSelect={(file) => handleFileRead(file, 'srcMobile')}
                  title="Carica Video Mobile"
                  allowedTypes="video/*"
                  description="Versione ottimizzata per mobile"
                  maxSize="25MB"
                />
              ) : (
                <MediaPreview
                  src={effectiveContent.srcMobile}
                  alt="Video Mobile"
                  onRemove={() => handleContentChange({ srcMobile: "" })}
                  type="video"
                />
              )}

              {!effectiveContent?.thumbnailSrcMobile && effectiveContent?.srcMobile && (
                <div className="mt-4">
                  <FormField label="Thumbnail Mobile" helperText="Immagine di anteprima per mobile">
                    <FileUploadArea
                      onFileSelect={(file) => handleFileRead(file, 'thumbnailSrcMobile')}
                      title="Carica Thumbnail Mobile"
                      allowedTypes="image/*"
                      maxSize="1MB"
                    />
                  </FormField>
                </div>
              )}

              {effectiveContent?.thumbnailSrcMobile && (
                <div className="mt-4">
                  <MediaPreview
                    src={effectiveContent.thumbnailSrcMobile}
                    alt="Thumbnail Mobile"
                    onRemove={() => handleContentChange({ thumbnailSrcMobile: "" })}
                    type="image"
                  />
                </div>
              )}
            </SettingsSection>
          </div>
        );

      case "space":
        return (
          <div>
            <SettingsSection title="Impostazioni Margini">
              <div className="grid grid-cols-1 gap-4">
                <FormField label="Margine Superiore">
                  <div className="flex gap-2">
                    <DebouncedFormInput
                      type="number"
                      value={effectiveContent?.marginTop || ""}
                      min={0}
                      placeholder="0"
                      onValueChange={(value) => handleContentChange({ marginTop: value })}
                      className="flex-1"
                    />
                    <FormSelect
                      value={effectiveContent?.marginTopUnit || "px"}
                      onChange={(e) => handleContentChange({ marginTopUnit: e.target.value })}
                      className="w-20"
                    >
                      <option value="px">px</option>
                      <option value="em">em</option>
                      <option value="rem">rem</option>
                      <option value="%">%</option>
                    </FormSelect>
                  </div>
                </FormField>

                <FormField label="Margine Inferiore">
                  <div className="flex gap-2">
                    <DebouncedFormInput
                      type="number"
                      value={effectiveContent?.marginBottom || ""}
                      min={0}
                      placeholder="0"
                      onValueChange={(value) => handleContentChange({ marginBottom: value })}
                      className="flex-1"
                    />
                    <FormSelect
                      value={effectiveContent?.marginBottomUnit || "px"}
                      onChange={(e) => handleContentChange({ marginBottomUnit: e.target.value })}
                      className="w-20"
                    >
                      <option value="px">px</option>
                      <option value="em">em</option>
                      <option value="rem">rem</option>
                      <option value="%">%</option>
                    </FormSelect>
                  </div>
                </FormField>
              </div>
            </SettingsSection>

            <SettingsSection title="Divisore Visuale">
              <FormCheck className="flex items-start space-x-3">
                <FormCheck.Input
                  type="checkbox"
                  checked={effectiveContent?.abilitaHr || false}
                  onChange={(e) => handleContentChange({ abilitaHr: e.target.checked })}
                  className="mt-1"
                />
                <div>
                  <FormCheck.Label className="font-medium text-slate-700">
                    Mostra divisorio orizzontale
                  </FormCheck.Label>
                  <p className="text-sm text-slate-500 mt-1">
                    Aggiunge una linea divisoria visibile tra gli elementi
                  </p>
                </div>
              </FormCheck>
            </SettingsSection>
          </div>
        );

      case "html":
        return (
          <div>
            <SettingsSection title="Editor HTML">
              <div className="overflow-hidden rounded-control border border-slate-300">
                <Editor
                  height="400px"
                  language="html"
                  theme="vs-dark"
                  value={effectiveContent?.html || ""}
                  onChange={(value) => handleContentChange({ html: value || '' })}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 14,
                    lineHeight: 1.5,
                    wordWrap: "on",
                    automaticLayout: true,
                  }}
                />
              </div>
            </SettingsSection>
          </div>
        );

      case "carousel":
        return (
          <div>
            <CarouselContent pagine={pages} content={effectiveContent as AttributiCaroselloWebpliant} updateContent={handleContentChange} />
          </div>
        );

      case "griglia_referenze":
        return (
          <div>
            <SettingsSection title="Configurazione Griglia">
              <GrigliaReferenze
                id={id ?? ""}
                // Pass wrapper keyframe-aware e contenuto effettivo
                updateElementContent={(_, newContent) => handleContentChange(newContent)}
                locked={element?.user_locked?.locked ?? false}
                item={{ ...(element as PageLayoutItem), content: effectiveContent }}
              />
            </SettingsSection>
          </div>
        );

      case "banner":
        return (
          <div>
            <SettingsSection title="Immagine di Sfondo">
              {!effectiveContent?.banner ? (
                <FileUploadArea
                  onFileSelect={(file) => handleFileRead(file, 'banner')}
                  title="Carica Immagine Banner"
                  description="Formato consigliato: 1920x600px"
                  maxSize="8MB"
                />
              ) : (
                <MediaPreview
                  src={effectiveContent.banner as string}
                  alt="Banner"
                  onRemove={() => handleContentChange({ banner: "" })}
                  type="image"
                />
              )}
            </SettingsSection>

            <SettingsSection title="Contenuto Banner">
              <div className="space-y-4">
                <FormField label="Titolo Banner" helperText="Testo principale del banner">
                  <DebouncedFormInput
                    type="text"
                    value={effectiveContent?.bannerTitle || ""}
                    onValueChange={(value) => handleContentChange({ bannerTitle: value })}
                    placeholder="Inserisci il titolo"
                  />
                </FormField>

                <FormField label="Testo Banner" helperText="Descrizione o call-to-action">
                  <DebouncedFormInput
                    type="text"
                    value={effectiveContent?.bannerText || ""}
                    onValueChange={(value) => handleContentChange({ bannerText: value })}
                    placeholder="Inserisci il testo"
                  />
                </FormField>
              </div>
            </SettingsSection>
          </div>
        );

      case "ricetta_ai":
        return (
          <div>
            <SettingsSection title="Selezione Ricette">
              <div className="space-y-4">
                <FormField label="Aggiungi Ricetta" helperText="Seleziona dalle ricette disponibili">
                  <div className="flex gap-2">
                    <FormSelect
                      value={selectedRicettaId}
                      onChange={(e) => setSelectedRicettaId(e.target.value)}
                      className="flex-1"
                    >
                      <option value="">Seleziona una ricetta</option>
                      {dataPerSelezioneRicette.data?.filter((ricetta: Ricette) =>
                        !effectiveContent?.ricettaAI?.find((r: Ricette) => r.guid_id === ricetta.guid_id)
                      ).map((ricetta: Ricette) => (
                        <option key={ricetta.guid_id} value={ricetta.guid_id}>
                          {ricetta.titolo}
                        </option>
                      ))}
                    </FormSelect>
                    <IconButton
                      icona="Plus"
                      etichetta="Aggiungi ricetta"
                      variante="primary"
                      misura="lg"
                      onClick={() => {
                        if (selectedRicettaId) {
                          const selectedRecipe = dataPerSelezioneRicette?.data?.find(
                            (r: any) => r.guid_id === selectedRicettaId
                          );
                          if (selectedRecipe) {
                            const newRicette = [
                              ...(effectiveContent?.ricettaAI || []),
                              {
                                guid_id: selectedRecipe.guid_id,
                                titolo: selectedRecipe.titolo,
                                foto_ricetta: selectedRecipe.foto_ricetta,
                                url: "",
                              },
                            ];
                            handleContentChange({ ricettaAI: newRicette });
                            setSelectedRicettaId("");
                          }
                        }
                      }}
                    />
                  </div>
                </FormField>
              </div>
            </SettingsSection>

            <SettingsSection title="Ricette Selezionate">
              {effectiveContent?.ricettaAI?.length > 0 ? (
                <div>
                  {effectiveContent.ricettaAI.map((ricetta: Ricette, index: number) => (
                    <div
                      key={index}
                      className="flex items-center justify-between gap-2 border-b border-slate-200 py-2 last:border-b-0"
                    >
                      <span className="font-medium text-slate-700">{ricetta.titolo}</span>
                      <div className="flex items-center space-x-1">
                        <IconButton
                          icona="ArrowUp"
                          etichetta={`Sposta su ${ricetta.titolo}`}
                          variante="outline"
                          misura="sm"
                          disabled={index === 0}
                          onClick={() => {
                            const newRicettaAI = [...(effectiveContent?.ricettaAI ?? [])];
                            const [movedItem] = newRicettaAI.splice(index, 1);
                            newRicettaAI.splice(index - 1, 0, movedItem);
                            handleContentChange({ ricettaAI: newRicettaAI });
                          }}
                        />
                        <IconButton
                          icona="ArrowDown"
                          etichetta={`Sposta giù ${ricetta.titolo}`}
                          variante="outline"
                          misura="sm"
                          disabled={index === effectiveContent?.ricettaAI.length - 1}
                          onClick={() => {
                            const newRicettaAI = [...(effectiveContent?.ricettaAI ?? [])];
                            const [movedItem] = newRicettaAI.splice(index, 1);
                            newRicettaAI.splice(index + 1, 0, movedItem);
                            handleContentChange({ ricettaAI: newRicettaAI });
                          }}
                        />
                        <IconButton
                          icona="Trash2"
                          etichetta={`Rimuovi ${ricetta.titolo}`}
                          variante="danger"
                          misura="sm"
                          onClick={() => {
                            const newRicettaAI = [...(effectiveContent?.ricettaAI ?? [])];
                            newRicettaAI.splice(index, 1);
                            handleContentChange({ ricettaAI: newRicettaAI });
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState compatta icon="ChefHat" title="Nessuna ricetta selezionata" description="" />
              )}
            </SettingsSection>
          </div>
        );

      case "pdf_volantino":
        return (
          <div>
            <SettingsSection title="PDF Volantino" defaultExpanded={false}>
              <div className="space-y-4">
                <div>
                  <FormLabel htmlFor="kit-design-select">
                    Seleziona Kit Design
                  </FormLabel>
                  <TomSelect
                    id="kit-design-select"
                    value={effectiveContent?.selectedKitDesign || ""}
                    onChange={(e) => {
                      handleContentChange({
                        selectedKitDesign: e.target.value
                      });
                    }}
                    multiple={true}
                    options={{
                      placeholder: "Seleziona un kit design...",
                      searchField: ['text'],
                      valueField: 'value',
                      labelField: 'text',
                      sortField: 'text'
                    }}
                  >
                    <option value="">Seleziona un kit design...</option>
                    {Array.isArray(dataPerKitDesign) ? dataPerKitDesign.map((kit: any) => (
                      <option key={kit.guidId} value={kit.guidId}>
                        {kit.titolo}
                      </option>
                    )) : (dataPerKitDesign as any)?.map((kit: any) => (
                      <option key={kit.guidId} value={kit.guidId}>
                        {kit.titolo}
                      </option>
                    ))}
                  </TomSelect>
                </div>
                <div>
                  <FormLabel htmlFor="tipo-export-select">
                    Seleziona Tipo di Export
                  </FormLabel>
                  <TomSelect
                    id="tipo-export-select"
                    value={effectiveContent?.selectedTipoExport || ""}
                    multiple={true}
                    options={{
                      placeholder: "Seleziona un tipo di export...",
                      searchField: ['text'],
                      valueField: 'value',
                      labelField: 'text',
                      sortField: 'text'
                    }}
                    onChange={(e) => {
                      handleContentChange({
                        selectedTipoExport: e.target.value
                      });
                    }}
                  >
                    <option value="">Seleziona un tipo di export...</option>
                    {Array.isArray(dataPerTipiExport) ? dataPerTipiExport.map((tipo) => (
                      <option key={tipo.id} value={tipo.id}>
                        {tipo.nome}
                      </option>
                    )) : (dataPerTipiExport as any)?.map((tipo: any) => (
                      <option key={tipo.id} value={tipo.id}>
                        {tipo.nome}
                      </option>
                    ))}
                  </TomSelect>
                </div>
              </div>
            </SettingsSection>
          </div>
        );

      default:
        return (
          <EmptyState
            compatta
            icon="Settings"
            title="Nessuna impostazione"
            description="Questo blocco non ha ancora impostazioni proprie."
          />
        );
    }
  }, [effectiveContent, type, id, dataPerSelezioneRicette, dataPerKitDesign, dataPerTipiExport, selectedRicettaId, pages, element, handleContentChange, handleFileRead]);

  if (!element) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <EmptyState
          icon="SquareMousePointer"
          title="Nessun elemento selezionato"
          description="Seleziona un elemento nella canvas per visualizzare e modificare le sue proprietà"
        />
      </div>
    );
  }

  return (
    <div>
      <div className="pb-5">
        <FormField label="Alias">
          <FormInput
            type="text"
            value={element.alias || ""}
            onChange={(e) => updateElement(id || "", { ...element, alias: e.target.value })}
            placeholder="Nome del blocco nell'editor"
          />
        </FormField>
      </div>

        {['carousel', 'video', 'ricetta_ai', 'griglia_referenze', 'banner'].includes(type ?? '') && (
          <SettingsSection title="Stile e Aspetto" defaultExpanded={false}>
            {/* Passo contenuto effettivo e wrapper keyframe-aware */}
            <StyleSettings
              element={{ ...element, content: effectiveContent }}
              updateElementContent={(_, newContent) => handleContentChange(newContent)}
            />
          </SettingsSection>
        )}

        {/* Rendering specifico per tipo */}
        {renderSettings}

        {/* Policy di visualizzazione - sempre presente */}
        <SettingsSection title="Policy di visualizzazione">
          <PolicyDiVisualizzazione
            tipo_interazione={InteractionType.SECTION}
            locked={element.policy?.locked || false}
            handlePolicyDiVisualizzazione={handlePolicyDiVisualizzazione}
            oggettoPolicyDiVisualizzazione={element.policy}
            updatePolicy={(newPolicy: PolicyDiVisualizzazioneType) => {
              if (updateElement && id) {
                updateElement(id, { ...element, policy: newPolicy });
              }
            }}
          />
        </SettingsSection>
    </div>
  );
};

interface StyleSettingsProps {
  element: PageLayoutItem;
  updateElementContent: (id: string, newContent: any) => void;
}

const StyleSettings: React.FC<StyleSettingsProps> = ({ element, updateElementContent }) => {
  const { id, content } = element;

  const handleStyleChange = useCallback((category: string, property: string, value: string) => {
    const newContent = {
      ...content,
      style: {
        ...(content?.style || {}),
        [category]: {
          ...(content?.style?.[category] || {}),
          [property]: value
        }
      }
    };
    updateElementContent(id, newContent);
  }, [id, content, updateElementContent]);

  const getStyleValue = (category: string, property: string, defaultValue: string = '') => {
    return (content?.style as any)?.[category]?.[property] ?? defaultValue;
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4">
        <FormField label="Padding" helperText="Spazio interno (es. 16px, 1rem 2rem)">
          <DebouncedFormInput
            type="text"
            value={getStyleValue('spacing', 'padding')}
            onValueChange={(value) => handleStyleChange('spacing', 'padding', value)}
            placeholder="16px"
          />
        </FormField>

        <FormField label="Margin" helperText="Spazio esterno (es. 16px, 1rem 0)">
          <DebouncedFormInput
            type="text"
            value={getStyleValue('spacing', 'margin')}
            onValueChange={(value) => handleStyleChange('spacing', 'margin', value)}
            placeholder="0 auto"
          />
        </FormField>
      </div>

      <div className="space-y-4">
        <FormField label="Colore di Sfondo" helperText="Seleziona il colore di sfondo dell'elemento">
          <div className="flex items-center space-x-3">
            <FormInput
              type="color"
              value={getStyleValue('background', 'backgroundColor', '#ffffff')}
              onChange={(e) => handleStyleChange('background', 'backgroundColor', e.target.value)}
              className="w-16 h-10 rounded-card border border-slate-300"
            />
            <DebouncedFormInput
              type="text"
              value={getStyleValue('background', 'backgroundColor', '#ffffff')}
              onValueChange={(value) => handleStyleChange('background', 'backgroundColor', value)}
              placeholder="#ffffff"
              className="flex-1"
              delay={150}
            />
          </div>
        </FormField>
      </div>

      <div>
        <p className="mb-2 text-xs text-slate-500">Anteprima</p>
        <div
          className="w-full h-20 rounded-control border border-dashed border-slate-300 flex items-center justify-center text-sm text-slate-500"
          style={{
            padding: getStyleValue('spacing', 'padding') || '8px',
            margin: getStyleValue('spacing', 'margin') || '0',
            backgroundColor: getStyleValue('background', 'backgroundColor') || 'transparent'
          }}
        >
          Elemento con stili applicati
        </div>
      </div>
    </div>
  );
};

export default React.memo(ElementSettings);

interface HtmlEditorDialogProps {
  id: string;
  initialContent: string;
  onSave: (htmlContent: string) => void;
  isOpen: boolean;
  onClose: (htmlContent: string) => void;
}

const HtmlEditorDialog: React.FC<HtmlEditorDialogProps> = ({
  id,
  initialContent,
  onSave,
  isOpen,
  onClose,
}) => {
  const [htmlContent, setHtmlContent] = useState(initialContent || "");

  useEffect(() => {
    setHtmlContent(initialContent || "");
  }, [initialContent, isOpen]);

  const handleSave = () => {
    onSave(htmlContent);
    onClose(htmlContent);
  };

  return (
    <Dialog size="xl" open={isOpen} onClose={() => { onClose(htmlContent); }}>
          <Dialog.Panel>
            <Dialog.Title onChiudi={() => onClose(htmlContent)}>
              Editor HTML
            </Dialog.Title>
            <div className="p-5">
              <div className="h-[70vh]">
                <Editor
                  defaultLanguage="html"
                  value={htmlContent}
                  onChange={(value) => setHtmlContent(value || "")}
                  theme="vs-dark"
                  options={{
                    minimap: { enabled: true },
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    formatOnPaste: true,
                    formatOnType: true,
                    wordWrap: "on",
                    autoIndent: "full",
                    contextmenu: true,
                    fontSize: 14,
                    lineHeight: 22,
                    tabSize: 2,
                    suggestOnTriggerCharacters: true,
                    inlineSuggest: { enabled: true },
                    quickSuggestions: { other: true, comments: true, strings: true },
                    suggest: {
                      showMethods: true,
                      showFunctions: true,
                      showConstructors: true,
                      showFields: true,
                      showVariables: true,
                      showClasses: true,
                      showStructs: true,
                      showInterfaces: true,
                      showModules: true,
                      showProperties: true,
                      showEvents: true,
                      showOperators: true,
                      showUnits: true,
                      showValues: true,
                      showConstants: true,
                      showEnums: true,
                      showEnumMembers: true,
                      showKeywords: true,
                      showWords: true,
                      showColors: true,
                      showFiles: true,
                      showReferences: true,
                      showFolders: true,
                      showTypeParameters: true,
                      showSnippets: true,
                      showUsers: true,
                      snippetsPreventQuickSuggestions: false,
                    },
                    hover: { enabled: true },
                    colorDecorators: true,
                  }}
                />
              </div>
            </div>
          </Dialog.Panel>
    </Dialog>
  );
};
