import Button from "@/components/Base/Button";
import { ClassicEditor } from "@/components/Base/Ckeditor";
import {
  FormCheck,
  FormInline,
  FormInput,
  FormLabel,
  FormSelect,
  InputGroup
} from "@/components/Base/Form";
import { Disclosure } from "@/components/Base/Headless";
import IconButton from "@/components/Base/IconButton";
import { useDebounce, useDebouncedState } from "@/hooks/useDebounce";
import { useFetchConfig, useFetchFieldOptions } from "@/query/query";
import React, { Fragment, useEffect, useState } from "react";
import { AttributiCaroselloWebpliant, FilterConditionContesto, ForcedStyles, Logo, operatorOptions, PaginaWebPliant } from "../../../../lib/types";
import { FileUploadArea, FormField, SettingsSection } from "./sezioniImpostazioni";

interface CarouselContentProps {
  content: AttributiCaroselloWebpliant
  updateContent: (content: CarouselContentProps["content"]) => void;
  pagine: PaginaWebPliant[]
}




const CarouselContent: React.FC<CarouselContentProps> = ({
  content,
  updateContent,
  pagine,
}) => {
  // Usa il nostro hook personalizzato per gestire lo stato con debouncing
  const [localContent, setLocalContent] = useDebouncedState(
    content,
    updateContent,
    400 // 400ms di delay per il carousel
  );

  const [backgroundType, setBackgroundType] = useState<"color" | "image">("image");

  useEffect(() => {
    if (localContent?.backgroundColor) {
      setBackgroundType("color");
    } else if (localContent?.backgroundImage) {
      setBackgroundType("image");
    }
  }, [localContent?.backgroundColor, localContent?.backgroundImage]);

  const stiliDisponibili = useFetchConfig()

  const memoizedStiliDisponibili = React.useMemo(() => stiliDisponibili.data, [stiliDisponibili.data]);

  const fieldOptionsData = useFetchFieldOptions();

  const memoizedFieldOptionsData = React.useMemo(() => fieldOptionsData, [fieldOptionsData]);

  const handleChange = (key: string, value: any) => {
    setLocalContent((prevContent: any) => ({
      ...prevContent,
      [key]: value,
    }));
  };

  // Funzione specifica per i colori con debouncing più veloce
  const debouncedColorUpdate = useDebounce(
    (key: string, value: any) => {
      setLocalContent((prevContent: any) => ({
        ...prevContent,
        [key]: value,
      }));
    },
    150 // 150ms per i colori
  );

  const handleColorChange = (key: string, value: any) => {
    debouncedColorUpdate(key, value);
  };

  const resetOptionForcedStyles = (index: number) => {
    const updatedForcedStyles = [...(localContent?.options?.forcedStyles || [])];
    updatedForcedStyles[index] = {
      campi: [],
      backgroundColor: "",
      margin: "",
      padding: "",
      border: "",
      borderRadius: "",
      width: "",
      height: "",
      textAlign: "",
      color: "",
    };
    handleChange("options", {
      ...localContent?.options,
      forcedStyles: updatedForcedStyles,
    });
  }

  const handleLogoChange = (key: keyof Logo, value: string) => {
    setLocalContent((prevContent) => ({
      ...prevContent,
      logo: { ...prevContent.logo, [key]: value } as Logo,
    }));
  };

  const addFiltroContesto = () => {
    const newFilters = [
      ...(localContent?.filtriContesto || []),
      { nome_field: "", operator: "", user_value: "" },
    ];
    handleChange("filtriContesto", newFilters);
  };
  const removeFiltroContesto = (index: number) => {
    const newFilters = (localContent?.filtriContesto || []).filter(
      (_: any, i: number) => i !== index
    );
    handleChange("filtriContesto", newFilters);
  }

  const updateFiltriContesto = (index: number, key: string, value: string) => {
    const filtriContesto = localContent?.filtriContesto || [];
    const updatedFiltriContesto = filtriContesto.map((filter: any, i: number) =>
      i === index ? { ...filter, [key]: value } : filter
    );
    handleChange("filtriContesto", updatedFiltriContesto);
  }




  function updateForcedStyles(stile_scelto: string, value: string, index: number): void {
    const updatedForcedStyles = [...(localContent?.options?.forcedStyles || [])];
    updatedForcedStyles[index] = {
      ...updatedForcedStyles[index],
      [stile_scelto]: value,
    };

    // Usa debouncing specifico per i colori
    if (stile_scelto.toLowerCase().includes('color')) {
      handleColorChange("options", {
        ...localContent?.options,
        forcedStyles: updatedForcedStyles,
      });
    } else {
      handleChange("options", {
        ...localContent?.options,
        forcedStyles: updatedForcedStyles,
      });
    }
  }



  function addForcedStyles(index: number): void {
    console.log(localContent?.options?.forcedStyles ?? []);
    if (!localContent?.options?.forcedStyles) {
      handleChange("options", {
        ...localContent?.options,
        forcedStyles: [{
          campi: [],
          backgroundColor: "",
          margin: "",
          padding: "",
          border: "",
          borderRadius: "",
          width: "",
          height: "",
          textAlign: "",
          color: "",
        }]
      });
    }
    const updatedForcedStyles = [...localContent?.options?.forcedStyles ?? []];
    updatedForcedStyles[index] = {
      campi: [],
      backgroundColor: "",
      margin: "",
      padding: "",
      border: "",
      borderRadius: "",
      width: "",
      height: "",
      textAlign: "",
      color: "",
    };
    handleChange("options", {
      ...localContent?.options,
      forcedStyles: updatedForcedStyles,
    });

  }

  return (
    <div>
      {/* Header */}

      {/* Tipo Carosello */}
      <SettingsSection title="Tipo di Carosello">
        <FormField
          label="Modalità di visualizzazione"
          helperText="Scegli come devono essere organizzati gli elementi"
          required
        >
          <FormSelect
            value={localContent?.options?.carouselType || ""}
            onChange={(e) => handleChange("options", {
              ...localContent?.options,
              carouselType: e.target.value,
            })}
            className="w-full"
          >
            <option value="">Seleziona Tipo</option>
            <option value="normal">Normale</option>
            <option value="groupedby">Raggruppato per proprietà</option>
          </FormSelect>
        </FormField>
      </SettingsSection>

      {/* Pulsante Mostra Tutto */}
      <SettingsSection title="Pulsante Mostra Tutto">
        <div className="space-y-4">
          <FormCheck className="flex items-start space-x-3">
            <FormCheck.Input
              type="checkbox"
              checked={localContent?.pulsante_mostra_tutto?.active || false}
              onChange={(e) => handleChange("pulsante_mostra_tutto", {
                ...localContent?.pulsante_mostra_tutto,
                active: e.target.checked,
              })}
              className="mt-1"
            />
            <div>
              <FormCheck.Label className="font-medium text-slate-700">
                Abilita "Mostra tutto" nel carosello
              </FormCheck.Label>
              <p className="text-sm text-slate-500 mt-1">
                Aggiunge un pulsante per visualizzare tutti gli elementi in una pagina dedicata
              </p>
            </div>
          </FormCheck>
            {localContent?.pulsante_mostra_tutto?.active && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4">
                  <FormField label="Testo del Pulsante" helperText="Es. Vedi tutti i prodotti">
                    <FormInput
                      type="text"
                      value={localContent?.pulsante_mostra_tutto?.label || ""}
                      onChange={(e) => handleChange("pulsante_mostra_tutto", {
                        ...localContent?.pulsante_mostra_tutto,
                        label: e.target.value,
                      })}
                      placeholder="Mostra tutto"
                      className="w-full"
                    />
                  </FormField>

                  <FormField label="Pagina di Destinazione" helperText="Dove reindirizzare l'utente">
                    <FormSelect
                      value={localContent?.pulsante_mostra_tutto?.idPaginaCollegata || ""}
                      onChange={(e) => handleChange("pulsante_mostra_tutto", {
                        ...localContent?.pulsante_mostra_tutto,
                        idPaginaCollegata: e.target.value,
                      })}
                      className="w-full"
                    >
                      <option value="">Seleziona Pagina</option>
                      {pagine?.map((option, i) => (
                        <option key={i} value={option.id}>
                          {option.nome}
                        </option>
                      ))}
                    </FormSelect>
                  </FormField>
                </div>
              </div>
            )}
        </div>
      </SettingsSection>

      {/* Contenuto Testuale */}
      <SettingsSection title="Contenuto Testuale">
        <div className="space-y-4">
          <FormField
            label="Titolo del Carosello"
            helperText="Titolo principale visualizzato sopra il carosello"
          >
            <ClassicEditor className="sempre-chiaro rounded-md bg-white"
              key={`title-${localContent?.id}`}
              value={localContent?.title || ""}
              onChange={(value) => handleChange("title", value)}
            />
          </FormField>

          <FormField
            label="Sottotitolo"
            helperText="Testo descrittivo opzionale sotto il titolo"
          >
            <ClassicEditor className="sempre-chiaro rounded-md bg-white"
              key={`subtitle-${localContent?.id}`}
              value={localContent?.subtitle || ""}
              onChange={(value) => handleChange("subtitle", value)}
            />
          </FormField>

          <FormCheck className="flex items-start space-x-3">
            <FormCheck.Input
              type="checkbox"
              checked={localContent?.inVisibilita || false}
              onChange={(e) => handleChange("inVisibilita", e.target.checked)}
              className="mt-1"
            />
            <div>
              <FormCheck.Label className="font-medium text-slate-700">
                Mostra solo offerte valide al momento
              </FormCheck.Label>
              <p className="text-sm text-slate-500 mt-1">
                Filtra automaticamente i contenuti in base alla data di validità
              </p>
            </div>
          </FormCheck>
        </div>
      </SettingsSection>
      {/* Date di Validità */}
      <SettingsSection title="Date di Validità">
        <div className="space-y-6">
          <FormField
            label="Modalità di Gestione Date"
            helperText="Definisci come devono essere gestite le date di validità degli elementi"
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <FormCheck className="flex items-start space-x-3">
                    <FormCheck.Input
                      type="radio"
                      name="validita_type"
                      checked={((localContent?.options?.validita?.validitaDal == false && localContent?.options?.validita?.validitaAl == false && localContent?.options?.validita?.auto == false) || false)}
                      onChange={() => {
                        handleChange("options", {
                          ...localContent?.options,
                          validita: { auto: false, validitaDal: false, validitaAl: false }
                        });
                      }}
                      className="mt-1"
                    />
                    <div>
                      <FormCheck.Label className="font-medium text-slate-700">
                        Nessuna gestione
                      </FormCheck.Label>
                      <p className="text-xs text-slate-500">Non applicare filtri di data</p>
                    </div>
                  </FormCheck>
                </div>

                <div>
                  <FormCheck className="flex items-start space-x-3">
                    <FormCheck.Input
                      type="radio"
                      name="validita_type"
                      checked={(localContent?.options?.validita?.validitaAl == true && localContent?.options?.validita?.validitaDal == false && localContent?.options?.validita?.auto == false) || false}
                      onChange={() => {
                        handleChange("options", {
                          ...localContent?.options,
                          validita: { auto: false, validitaDal: false, validitaAl: true }
                        });
                      }}
                      className="mt-1"
                    />
                    <div>
                      <FormCheck.Label className="font-medium text-slate-700">
                        Validi fino al
                      </FormCheck.Label>
                      <p className="text-xs text-slate-500">Mostra solo fino a una data</p>
                    </div>
                  </FormCheck>
                </div>

                <div>
                  <FormCheck className="flex items-start space-x-3">
                    <FormCheck.Input
                      type="radio"
                      name="validita_type"
                      checked={(localContent?.options?.validita?.validitaDal == true && localContent?.options?.validita?.validitaAl == false && localContent?.options?.validita?.auto == false) || false}
                      onChange={() => {
                        handleChange("options", {
                          ...localContent?.options,
                          validita: { auto: false, validitaDal: true, validitaAl: false }
                        });
                      }}
                      className="mt-1"
                    />
                    <div>
                      <FormCheck.Label className="font-medium text-slate-700">
                        Validi a partire da
                      </FormCheck.Label>
                      <p className="text-xs text-slate-500">Mostra solo da una data</p>
                    </div>
                  </FormCheck>
                </div>

                <div>
                  <FormCheck className="flex items-start space-x-3">
                    <FormCheck.Input
                      type="radio"
                      name="validita_type"
                      checked={(localContent?.options?.validita?.validitaDal == true && localContent?.options?.validita?.validitaAl == true && localContent?.options?.validita?.auto == false) || false}
                      onChange={() => {
                        handleChange("options", {
                          ...localContent?.options,
                          validita: { auto: false, validitaDal: true, validitaAl: true }
                        });
                      }}
                      className="mt-1"
                    />
                    <div>
                      <FormCheck.Label className="font-medium text-slate-700">
                        Valido dal/al
                      </FormCheck.Label>
                      <p className="text-xs text-slate-500">Range di date specifico</p>
                    </div>
                  </FormCheck>
                </div>
              </div>

              <div>
                <FormCheck className="flex items-start space-x-3">
                  <FormCheck.Input
                    type="radio"
                    name="validita_type"
                    checked={(localContent?.options?.validita?.validitaDal == false && localContent?.options?.validita?.validitaAl == false && localContent?.options?.validita?.auto == true) || false}
                    onChange={() => {
                      handleChange("options", {
                        ...localContent?.options,
                        validita: { auto: true, validitaDal: false, validitaAl: false }
                      });
                    }}
                    className="mt-1"
                  />
                  <div>
                    <FormCheck.Label className="font-medium text-slate-700 flex items-center">
                      Automatico
                    </FormCheck.Label>
                    <p className="text-xs text-slate-500">Gestione automatica delle date basata sui dati</p>
                  </div>
                </FormCheck>
              </div>
            </div>
          </FormField>

          <div>
            <FormField
              label="Colore Testo Validità"
              helperText="Colore del testo delle date di validità"
            >
              <div className="flex items-center space-x-3">
                <FormInput
                  type="color"
                  value={localContent?.options?.validita?.color || "#ffffff"}
                  onChange={(e) => handleColorChange("options", {
                    ...localContent?.options,
                    validita: {
                      ...localContent?.options?.validita,
                      color: e.target.value,
                    }
                  })}
                  className="w-16 h-10 rounded-card border border-slate-300"
                />
                <FormInput
                  type="text"
                  value={localContent?.options?.validita?.color || "#ffffff"}
                  onChange={(e) => handleColorChange("options", {
                    ...localContent?.options,
                    validita: {
                      ...localContent?.options?.validita,
                      color: e.target.value,
                    }
                  })}
                  placeholder="#ffffff"
                  className="flex-1"
                />
              </div>
            </FormField>
          </div>
        </div>
      </SettingsSection>
      {/* Raggruppamento per Proprietà */}
        {localContent?.options?.carouselType === "groupedby" && (
          <div>
            <SettingsSection title="Raggruppamento per Proprietà">
              <FormField
                label="Campo di Raggruppamento"
                helperText="Seleziona il campo da utilizzare per raggruppare gli elementi"
                required
              >
                <FormSelect
                  value={localContent?.options?.carouselTypeField || ""}
                  onChange={(e) => handleChange("options", {
                    ...localContent?.options,
                    carouselTypeField: e.target.value,
                  })}
                  className="w-full"
                >
                  <option value="">Seleziona Campo</option>
                  {memoizedFieldOptionsData?.data?.map((option, i) => (
                    <option key={i} value={option.expected_input}>
                      {option.expected_output != "" ? option.expected_output : option.expected_input}
                    </option>
                  ))}
                </FormSelect>
              </FormField>

              {localContent?.options?.carouselTypeField && (
                <p className="text-xs text-slate-500">
                  Gli elementi sono raggruppati in base al valore del campo "{localContent.options.carouselTypeField}".
                </p>
              )}
            </SettingsSection>
          </div>
        )}

      <SettingsSection title="Filtri" defaultExpanded={false}>
      <div className="space-y-3">
        {(localContent?.filtersNew && localContent?.filtersNew.length > 0) && (
          <div className="space-y-6">
            {localContent?.filtersNew.map((filterGroup, groupIndex) => (
              <Fragment key={groupIndex}>
                <div className="border-l-2 border-slate-200 pl-3">
                  <h4 className="mb-3 text-sm font-medium text-slate-700">Gruppo filtri {groupIndex + 1}</h4>
                  <div className="space-y-3">
                    {filterGroup?.map((filter, filterIndex) => (
                      <div key={filterIndex} className="flex flex-col items-center space-x-2">
                        <FormInline className="gap-2">

                          <FormSelect
                            formSelectSize="sm"
                            value={filter.field}
                            onChange={(e) => {
                              const updatedFiltersNew = [...(localContent?.filtersNew || [])];
                              updatedFiltersNew[groupIndex][filterIndex] = {
                                ...filter,
                                field: e.target.value,
                              };
                              handleChange("filtersNew", updatedFiltersNew);
                            }}
                            className="w-1/3"
                          >
                            <option value="">Seleziona Campo</option>
                            {memoizedFieldOptionsData?.data?.map((option, i) => (
                              <option key={i} value={option.expected_input}>
                                {option.expected_output != "" ? option.expected_output : option.expected_input}
                              </option>
                            ))}
                          </FormSelect>
                          <FormSelect
                            formSelectSize="sm"
                            value={filter.operator}
                            onChange={(e) => {
                              const updatedFiltersNew = [...(localContent?.filtersNew || [])];
                              updatedFiltersNew[groupIndex][filterIndex] = {
                                ...filter,
                                operator: e.target.value,
                              };
                              handleChange("filtersNew", updatedFiltersNew);
                            }}
                            className="w-1/4"
                          >
                            <option value="">Operatore</option>
                            {operatorOptions.map((option, i) => (
                              <option key={i} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </FormSelect>
                          <FormInput
                            formInputSize="sm"
                            type="text"
                            value={filter.value}
                            onChange={(e) => {
                              const updatedFiltersNew = [...(localContent?.filtersNew || [])];
                              updatedFiltersNew[groupIndex][filterIndex] = {
                                ...filter,
                                value: e.target.value,
                              };
                              handleChange("filtersNew", updatedFiltersNew);
                            }}
                            placeholder="Valore"
                            className="w-1/3"
                          />
                          <IconButton
                            icona="Trash2"
                            etichetta={`Rimuovi filtro ${filterIndex + 1} del gruppo ${groupIndex + 1}`}
                            variante="danger"
                            misura="sm"
                            onClick={() => {
                              const updatedFiltersNew = [...(localContent?.filtersNew || [])];
                              updatedFiltersNew[groupIndex] = updatedFiltersNew[groupIndex].filter(
                                (_, i) => i !== filterIndex
                              );
                              handleChange("filtersNew", updatedFiltersNew);
                            }}
                          />
                        </FormInline>
                        {filterIndex < filterGroup.length - 1 && (
                          <span className="font-medium text-xs text-slate-500 mt-2">E</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex space-x-2">
                    <Button
                      onClick={() => {
                        const updatedFiltersNew = [...(localContent?.filtersNew ?? [])];
                        updatedFiltersNew[groupIndex].push({
                          field: "",
                          operator: "",
                          value: "",
                        });
                        handleChange("filtersNew", updatedFiltersNew);
                      }}
                      variant="outline-secondary"
                      size="xs"
                    >
                      Aggiungi Filtro al Gruppo
                    </Button>
                    <Button
                      onClick={() => {
                        const updatedFiltersNew = (localContent?.filtersNew ?? []).filter(
                          (_, i) => i !== groupIndex
                        );
                        handleChange("filtersNew", updatedFiltersNew);
                      }}
                      variant="outline-danger"
                      size="xs"
                    >
                      Rimuovi Gruppo
                    </Button>
                  </div>
                </div>
                {groupIndex < (localContent?.filtersNew ?? []).length - 1 && (
                  <div className="text-center font-medium text-xs text-slate-500 mt-4">Oppure</div>
                )}
              </Fragment>
            ))}
          </div>
        )}
        <Button
          className="mt-4"
          onClick={() => {
            const updatedFiltersNew = [
              ...(localContent?.filtersNew || []),
              [{ field: "", operator: "", value: "" }],
            ];
            handleChange("filtersNew", updatedFiltersNew);
          }}
          variant="outline-secondary"
          size="xs"
        >
          Aggiungi Gruppo Filtri
        </Button>
      </div>
      </SettingsSection>
      <SettingsSection title="Filtri contesto" defaultExpanded={false}>

      <div className="space-y-3">
        {(localContent?.filtriContesto || []).map((filter: FilterConditionContesto, index: number) => (
          <div key={index} className="flex items-center space-x-2 mb-2">
            <FormInput
              formInputSize="sm"
              value={filter.nome_field}
              onChange={(e) => updateFiltriContesto(index, "nome_field", e.target.value)}
              className="w-1/3"
            />
            <FormSelect
              formSelectSize="sm"
              value={filter.operator}
              onChange={(e) => updateFiltriContesto(index, "operator", e.target.value)}
              className="w-1/4"
            >
              <option value="">Operatore</option>
              {operatorOptions.map((option, i) => (
                <option key={i} value={option.value}>
                  {option.label}
                </option>
              ))}
            </FormSelect>
            <FormInput
              formInputSize="sm"
              type="text"
              value={filter.user_value}
              onChange={(e) => updateFiltriContesto(index, "user_value", e.target.value)}
              placeholder="Valore"
              className="w-1/3" />
            <IconButton
              icona="Trash2"
              etichetta={`Rimuovi filtro di contesto ${index + 1}`}
              variante="danger"
              misura="sm"
              onClick={() => removeFiltroContesto(index)}
            />
          </div>
        ))}
        <Button variant="outline-secondary" size="xs" onClick={addFiltroContesto}>
          Aggiungi Filtro di contesto
        </Button>
      </div>
      </SettingsSection>
      <SettingsSection title="Sfondo" defaultExpanded={false}>
      <div className="space-y-3">

        <FormLabel formLabelSize="sm" htmlFor="backgroundColor_div">Seleziona tipo di sfondo</FormLabel>
        <FormSelect
          formSelectSize="sm"
          value={backgroundType}
          onChange={(e) => setBackgroundType(e.target.value as "color" | "image")}
        >
          <option value="color">Colore</option>
          <option value="image">Immagine</option>
        </FormSelect>
        {backgroundType === "color" && (
          <FormInput
            formInputSize="sm"
            type="color"
            className="mt-4"
            value={localContent?.backgroundColor || "#ffffff"}
            onChange={(e) => {
              handleColorChange("backgroundColor", e.target.value);
              handleChange("backgroundImage", undefined);
            }} />
        )}

        {backgroundType === "image" && (
          <>
            {!localContent?.backgroundImage && (
              <div className="mt-4">
                <FileUploadArea
                  onFileSelect={(file) => {
                    const reader = new FileReader();
                    reader.onload = (e) => {
                      handleChange("backgroundImage", e.target?.result as string);
                      handleChange("backgroundColor", undefined);
                    };
                    reader.readAsDataURL(file);
                  }}
                  title="Carica Immagine di Sfondo"
                  allowedTypes="image/*"
                  description="Trascina qui l'immagine di sfondo"
                  maxSize="5MB"
                />
              </div>
            )}
            {localContent?.backgroundImage && (
              <div className="relative mt-4">
                <img
                  src={localContent?.backgroundImage}
                  alt="Background"
                  className="max-w-full rounded-control border border-slate-200" />
                <IconButton
                  icona="Trash2"
                  etichetta="Rimuovi immagine di sfondo"
                  variante="danger"
                  misura="sm"
                  onClick={() => handleChange("backgroundImage", "")}
                  className="absolute top-2 right-2 border-slate-200 bg-white"
                />
              </div>
            )}
          </>
        )}
      </div>
      </SettingsSection>
      <SettingsSection title="Logo" defaultExpanded={false}>

      <div className="space-y-3">
        {!localContent?.logo?.srcLogoCarosello && (
          <div className="mt-4">
            <FileUploadArea
              onFileSelect={(file) => {
                const reader = new FileReader();
                reader.onload = (e) => handleLogoChange("srcLogoCarosello", e.target?.result as string);
                reader.readAsDataURL(file);
              }}
              title="Carica Logo Carosello"
              allowedTypes="image/*"
              description="Trascina qui il logo del carosello"
              maxSize="3MB"
            />
          </div>
        )}
        {localContent?.logo?.srcLogoCarosello && (
          <div className="relative mt-4">
            <img
              src={localContent?.logo.srcLogoCarosello}
              alt="Logo Carosello"
              className="max-w-full rounded-control border border-slate-200" />
            <IconButton
              icona="Trash2"
              etichetta="Rimuovi logo"
              variante="danger"
              misura="sm"
              onClick={() => handleLogoChange("srcLogoCarosello", "")}
              className="absolute top-2 right-2 border-slate-200 bg-white"
            />
          </div>
        )}
        <div className="flex gap-4 w-full flex-row mt-4">
          <FormInput
            formInputSize="sm"
            type="number"
            value={localContent?.logo?.width || ""}
            onChange={(e) => handleLogoChange("width", e.target.value)}
            placeholder="Larghezza"
            className="w-1/2" />
          <FormInput
            formInputSize="sm"
            type="number"
            value={localContent?.logo?.height || ""}
            onChange={(e) => handleLogoChange("height", e.target.value)}
            placeholder="Altezza"
            className="w-1/2" />
        </div>
        
        <FormLabel formLabelSize="sm" htmlFor="posizioneLogoRispettoAlTitolo">Posizione Logo Rispetto al Titolo</FormLabel>
        <FormSelect
          formSelectSize="sm"
          value={localContent?.logo?.posizione || "bottom"}
          onChange={(e) => handleLogoChange("posizione", e.target.value)}
        >
          <option value="">Seleziona Posizione</option>
          <option value="top">In alto</option>
          <option value="bottom">In basso</option>
          <option value="left">A sinistra</option>
          <option value="right">A destra</option>
        </FormSelect>
      </div>
      </SettingsSection>
      <SettingsSection title="Forzatura degli stili" defaultExpanded={false}>

      <div className="space-y-3">
        <Button onClick={() => addForcedStyles(localContent?.options?.forcedStyles !== undefined ? localContent?.options?.forcedStyles.length : 0)} className="mt-4" variant="outline-secondary" size="sm">
          Aggiungi forzatura stile
        </Button>
        <Disclosure.Group as="div" variant="boxed" className="mt-4">
          {localContent?.options?.forcedStyles?.map((forcedStyle: ForcedStyles, index: number) => (
            <Disclosure defaultOpen={false} key={index}>
              <Disclosure.Button key={index} className="font-semibold">
                Stile {index + 1}
              </Disclosure.Button>
              <Disclosure.Panel className="grid grid-cols-2 gap-4 mt-4 p-5">
                <Button onClick={() => {
                  const campi = [...(forcedStyle?.campi ?? [])];
                  campi.push("");
                  const updatedForcedStyles = [...(localContent?.options?.forcedStyles || [])];
                  updatedForcedStyles[index].campi = campi;
                  handleChange("options", {
                    ...localContent?.options,
                    forcedStyles: updatedForcedStyles,
                  });
                }} className="col-span-2" variant="outline-secondary" size="sm">
                  Aggiungi campo
                </Button>
                {forcedStyle?.campi?.map((campo, i) => (
                  <div key={i}>
                    <FormLabel formLabelSize="sm" htmlFor="campo">Campo</FormLabel>
                    <InputGroup size="sm" className="gap-x-2">
                      <FormSelect
                        formSelectSize="sm"
                        value={campo}
                        onChange={(e) => {
                          const updatedForcedStyles = [...(localContent?.options?.forcedStyles || [])];
                          updatedForcedStyles[index].campi[i] = e.target.value;
                          handleChange("options", {
                            ...localContent?.options,
                            forcedStyles: updatedForcedStyles,
                          });
                        }}
                      >
                        <option value="">Seleziona Campo</option>
                        {memoizedFieldOptionsData?.data?.map((option, i) => (
                          <option key={i} value={option.expected_input}>
                            {option.expected_output != "" ? option.expected_output : option.expected_input}
                          </option>
                        ))}
                        <option value="container">Tutto il contenitore</option>
                      </FormSelect>
                      {/* <FormInput
                                                formInputSize="sm"
                                                id="campo"
                                                type="text"
                                                value={campo}
                                                onChange={(e) => {
                                                    const updatedForcedStyles = [...(localContent?.options?.forcedStyles || [])];
                                                    updatedForcedStyles[index].campi[i] = e.target.value;
                                                    handleChange("options", {
                                                        ...localContent?.options,
                                                        forcedStyles: updatedForcedStyles,
                                                    });
                                                }}
                                            /> */}
                      <IconButton
                        icona="Trash2"
                        etichetta={`Rimuovi campo ${i + 1}`}
                        variante="danger"
                        misura="sm"
                        onClick={() => {
                          const campi = forcedStyle?.campi?.filter((_, j) => j !== i);
                          const updatedForcedStyles = [...localContent?.options?.forcedStyles ?? []];
                          updatedForcedStyles[index].campi = campi;
                          handleChange("options", {
                            ...localContent?.options,
                            forcedStyles: updatedForcedStyles,
                          });
                        }}
                      />
                    </InputGroup>
                  </div>
                ))}
                <Button
                  onClick={() => resetOptionForcedStyles(index)}
                  className="col-span-2"
                  variant="outline-danger"
                  size="sm"
                >
                  Reset Stili
                </Button>
                <div className="flex flex-col">
                  <FormLabel formLabelSize="sm" htmlFor={`forced-backgroundColor-${index}`}>Colore di sfondo</FormLabel>
                  <FormInput
                    formInputSize="sm"
                    id={`forced-backgroundColor-${index}`}
                    type="color"
                    value={localContent?.options?.forcedStyles?.[index]?.backgroundColor || "#ffffff"}
                    onChange={(e) => updateForcedStyles("backgroundColor", e.target.value, index)} />
                </div>

                <div>
                  <FormLabel formLabelSize="sm" htmlFor={`forced-margin-${index}`}>Margine (px)</FormLabel>
                  <FormInput
                    formInputSize="sm"
                    id={`forced-margin-${index}`}
                    type="number"
                    value={localContent?.options?.forcedStyles?.[index]?.margin?.replace("px", "") || ""}
                    onChange={(e) => updateForcedStyles("margin", `${e.target.value}px`, index)} />
                </div>
                <div>
                  <FormLabel formLabelSize="sm" htmlFor={`forced-padding-${index}`}>Padding (px)</FormLabel>
                  <FormInput
                    formInputSize="sm"
                    id={`forced-padding-${index}`}
                    type="number"
                    value={localContent?.options?.forcedStyles?.[index]?.padding?.replace("px", "") || ""}
                    onChange={(e) => updateForcedStyles("padding", `${e.target.value}px`, index)} />
                </div>

                <div>
                  <FormLabel formLabelSize="sm" htmlFor={`forced-border-${index}`}>Bordo (px)</FormLabel>
                  <FormInput
                    formInputSize="sm"
                    id={`forced-border-${index}`}
                    type="number"
                    value={localContent?.options?.forcedStyles?.[index]?.border?.replace("px", "") || ""}
                    onChange={(e) => updateForcedStyles("border", `${e.target.value}px`, index)} />
                </div>

                <div>
                  <FormLabel formLabelSize="sm" htmlFor={`forced-borderRadius-${index}`}>Raggio bordo (px)</FormLabel>
                  <FormInput
                    formInputSize="sm"
                    id={`forced-borderRadius-${index}`}
                    type="number"
                    value={localContent?.options?.forcedStyles?.[index]?.borderRadius?.replace("px", "") || ""}
                    onChange={(e) => updateForcedStyles("borderRadius", `${e.target.value}px`, index)} />
                </div>

                <div>
                  <FormLabel formLabelSize="sm" htmlFor={`forced-width-${index}`}>Larghezza (%)</FormLabel>
                  <FormInput
                    formInputSize="sm"
                    id={`forced-width-${index}`}
                    type="number"
                    value={localContent?.options?.forcedStyles?.[index]?.width?.replace("%", "") || ""}
                    onChange={(e) => updateForcedStyles("width", `${e.target.value}%`, index)} />
                </div>
                <div>
                  <FormLabel formLabelSize="sm" htmlFor={`forced-height-${index}`}>Altezza (%)</FormLabel>
                  <FormInput
                    formInputSize="sm"
                    id={`forced-height-${index}`}
                    type="number"
                    value={localContent?.options?.forcedStyles?.[index]?.height?.replace("%", "") || ""}
                    onChange={(e) => updateForcedStyles("height", `${e.target.value}%`, index)} />
                </div>
                <div>
                  <FormLabel formLabelSize="sm" htmlFor={`forced-textAlign-${index}`}>Allineamento testo</FormLabel>
                  <FormSelect
                    formSelectSize="sm"
                    id={`forced-textAlign-${index}`}
                    value={localContent?.options?.forcedStyles?.[index]?.textAlign || ""}
                    onChange={(e) => updateForcedStyles("textAlign", e.target.value, index)}
                  >
                    <option value="">Seleziona allineamento</option>
                    <option value="left">Sinistra</option>
                    <option value="center">Centro</option>
                    <option value="right">Destra</option>
                  </FormSelect>
                </div>
                <div className="flex flex-col">
                  <FormLabel htmlFor={`forced-color-${index}`}>Colore testo</FormLabel>
                  <FormInput
                    id={`forced-color-${index}`}
                    type="color"
                    value={localContent?.options?.forcedStyles?.[index]?.color || "#000000"}
                    onChange={(e) => updateForcedStyles("color", e.target.value, index)} />
                </div>
              </Disclosure.Panel>
            </Disclosure>
          ))}
        </Disclosure.Group>
      </div>
      </SettingsSection>
      <SettingsSection title="Forzatura dei box" defaultExpanded={false}>
      <div className="space-y-3">
        <FormSelect
          formSelectSize="sm"
          aria-label="Stile dei box"
          value={localContent?.options?.forzaturaBox || ""}
          onChange={(e) => handleChange("options", {
            ...localContent?.options,
            forzaturaBox: e.target.value,
          })}
        >
          <option value="">Seleziona Stile</option>
          {memoizedStiliDisponibili?.webpliant.stili?.map((stile, i) => (
            <option key={i} value={stile.nome_stile}>
              {stile.nome_stile}
            </option>
          ))}
        </FormSelect>
      </div>
      </SettingsSection>
    </div>
  );
};

export default CarouselContent;
