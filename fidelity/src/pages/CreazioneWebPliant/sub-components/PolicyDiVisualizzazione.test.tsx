// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FieldType, InteractionType } from "../../../../lib/enums";
import type { PolicyDiVisualizzazioneType } from "../../../../lib/types";

// jsdom non implementa ResizeObserver, usato da Headless UI per l'elenco della tendina
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../../../lib/server_call", () => ({ ServerCall: { get: finti.get } }));

import PolicyDiVisualizzazione, { opzioniReferenzePolicy } from "./PolicyDiVisualizzazione";

/** Come le restituisce GET /allReferenze: normalizzate, con il codice in dataFields.codice_referenza. */
const REFERENZE = [
  { id: "r1", dataFields: { codice_referenza: "100200", descrizione_uno: "Pasta di semola" } },
  { id: "r2", dataFields: { codice_referenza: "300400", descrizione_uno: "Caffe macinato" } },
  { id: "r3", dataFields: { descrizione_uno: "Senza codice" } },
];

const policyConReferenza = (valore: string | string[]): PolicyDiVisualizzazioneType => ({
  locked: true,
  // La tendina salva un codice; un elenco di codici il tipo non lo prevede ma puo' arrivare dai dati
  visualizzazione: [{ inclusione: [{ tipo: FieldType.REFERENZE, valore: valore as string }], esclusione: [] }],
  filtri_contenuto: [],
});

const disegna = (policy: PolicyDiVisualizzazioneType) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PolicyDiVisualizzazione
        locked
        handlePolicyDiVisualizzazione={() => {}}
        tipo_interazione={InteractionType.SECTION}
        oggettoPolicyDiVisualizzazione={policy}
        updatePolicy={() => {}}
      />
    </QueryClientProvider>
  );

describe("PolicyDiVisualizzazione: regola sulle referenze", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    finti.get.mockImplementation(async (url: string) => (url === "/allReferenze" ? REFERENZE : []));
  });

  it("le opzioni hanno come valore e nome il codice referenza di dataFields, senza le referenze prive di codice", () => {
    expect(opzioniReferenzePolicy(REFERENZE)).toEqual([
      { id: "100200", name: "100200" },
      { id: "300400", name: "300400" },
    ]);
    expect(opzioniReferenzePolicy(undefined)).toEqual([]);
  });

  it("una regola salvata con il codice di una referenza mostra quel codice", async () => {
    disegna(policyConReferenza("300400"));

    expect(await screen.findByDisplayValue("300400")).toBeInTheDocument();
    expect(finti.get).toHaveBeenCalledWith("/allReferenze");
  });

  it("anche una regola con un elenco di codici mostra il codice scelto", async () => {
    disegna(policyConReferenza(["100200"]));

    expect(await screen.findByDisplayValue("100200")).toBeInTheDocument();
  });
});

describe("PolicyDiVisualizzazione: regola sul canale", () => {
  const CANALI = [
    { id: "c1", nome: "Superstore" },
    { id: "c2", nome: "Conad City" },
  ];

  const policyConCanale = (valore: string | string[]): PolicyDiVisualizzazioneType => ({
    locked: true,
    visualizzazione: [{ inclusione: [{ tipo: FieldType.CANALE, valore: valore as string }], esclusione: [] }],
    filtri_contenuto: [],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    finti.get.mockImplementation(async (url: string) => (url === "/allCanaliForGDO" ? CANALI : []));
  });

  it("una regola salvata con l'id di un canale, come la salva la tendina, mostra il canale scelto", async () => {
    disegna(policyConCanale("c2"));

    expect(await screen.findByDisplayValue("Conad City")).toBeInTheDocument();
  });

  it("anche una regola con un elenco di id mostra il canale scelto", async () => {
    disegna(policyConCanale(["c1"]));

    expect(await screen.findByDisplayValue("Superstore")).toBeInTheDocument();
  });
});
