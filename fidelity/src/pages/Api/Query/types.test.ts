import { describe, expect, it } from "vitest";
import { campoDelDato, type CampoCatalogo } from "./types";

// Spec api-per-gdo, "Campi calcolati" e "Storia di una referenza per EAN": il costruttore avvisa quando un
// argomento indica un campo che il dato non offre; i campi dell'installazione, al primo livello, non sono elencati.

const CAMPI: CampoCatalogo[] = [
  { campo: "id", tipo: "testo", etichetta: "Identificativo" },
  { campo: "prezzo", tipo: "numero", etichetta: "Prezzo" },
  { campo: "promozione.nome", tipo: "testo", etichetta: "Promozione" },
];

describe("campoDelDato", () => {
  it("un dato senza campi dell'installazione ha solo i campi del catalogo e i loro oggetti", () => {
    const dato = { campi: CAMPI, campiLiberi: false };
    expect(campoDelDato(dato, "prezzo")).toBe(true);
    expect(campoDelDato(dato, "promozione")).toBe(true);
    expect(campoDelDato(dato, " ")).toBe(true);
    expect(campoDelDato(dato, "sezione")).toBe(false);
  });

  it("un dato con i campi dell'installazione accetta un nome che non è del catalogo, non un sotto-campo sconosciuto di un suo oggetto", () => {
    const dato = { campi: CAMPI, campiLiberi: true };
    expect(campoDelDato(dato, "sezione")).toBe(true);
    expect(campoDelDato(dato, "combinazione_assegnata")).toBe(true);
    expect(campoDelDato(dato, "promozione.segreto")).toBe(false);
  });
});
