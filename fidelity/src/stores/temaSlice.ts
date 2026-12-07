import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import {
  leggiPreferenzaTema,
  PREFERENZA_TEMA_PREDEFINITA,
  salvaPreferenzaTema,
  type PreferenzaTema,
} from "../themes/tema";
import type { RootState } from "./store";

interface TemaState {
  /** Scelta dell'utente: "chiaro", "scuro" o "sistema" (segue il sistema operativo). */
  preferenza: PreferenzaTema;
}

// Lato server (SSR del WebPliant) non c'e' localStorage: vale la preferenza predefinita
const initialState: TemaState = {
  preferenza: typeof window === "undefined" ? PREFERENZA_TEMA_PREDEFINITA : leggiPreferenzaTema(),
};

export const temaSlice = createSlice({
  name: "tema",
  initialState,
  reducers: {
    /** Imposta la preferenza e la ricorda nel browser. */
    setPreferenzaTema: (state, action: PayloadAction<PreferenzaTema>) => {
      state.preferenza = action.payload;
      salvaPreferenzaTema(action.payload);
    },
  },
});

export const { setPreferenzaTema } = temaSlice.actions;

export const selectPreferenzaTema = (state: RootState) => state.tema.preferenza;

export default temaSlice.reducer;
