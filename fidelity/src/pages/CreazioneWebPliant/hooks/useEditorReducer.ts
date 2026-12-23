import { useCallback, useReducer } from "react";
import { editorReducer, statoIniziale, type AzioneEditor, type Contenuto } from "../reducers/editorReducer";

/** Stato del workspace in modifica, con Annulla e Ripeti. */
export const useEditorReducer = (contenuto: Contenuto) => {
  const [stato, dispatch] = useReducer(editorReducer, contenuto, statoIniziale);
  // L'ora serve a riunire in un passo solo le modifiche ravvicinate (testo digitato, trascinamento)
  const esegui = useCallback((azione: AzioneEditor) => dispatch({ ...azione, quando: Date.now() }), []);
  return { stato, esegui };
};
