// @vitest-environment jsdom
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { TracciatoReport, TracciatoWidgetPriceDiff } from "../../../lib/types";

type Figli = { children?: ReactNode };

// @react-pdf sostituito da elementi HTML semplici: si verifica cosa il documento mette e in che ordine.
vi.mock("@react-pdf/renderer", () => ({
  Document: ({ children }: Figli) => <div>{children}</div>,
  Page: ({ children }: Figli) => <section>{children}</section>,
  View: ({ children }: Figli) => <div>{children}</div>,
  Text: ({ children }: Figli) => <span>{children}</span>,
  Image: () => null,
  Svg: ({ children }: Figli) => <svg>{children}</svg>,
  Path: () => null,
  Rect: () => null,
  StyleSheet: { create: <T,>(stili: T) => stili },
}));

import { TracciatoReportPdfDocument } from "./TracciatoReportPdfDocument";

const riga = (codice: string, tema: string): TracciatoWidgetPriceDiff["rows"][number] => ({
  codice,
  reparto: "Drogheria",
  tipo: "singolo",
  extraFields: { tema },
  changes: ["Prezzo promo", "Sconto"].map((label) => ({
    campo: label, label, valoreA: "1", valoreB: "2", isNumeric: true, delta: 1, deltaPercent: "+100%",
  })),
});

const testi = (extraColumns?: TracciatoWidgetPriceDiff["extraColumns"]) => {
  const report: TracciatoReport = {
    title: "Confronto",
    generatedAt: "2026-12-24T10:00:00.000Z",
    widgets: [
      {
        id: "price-diff", type: "price_diff", title: "Variazioni per referenza", labelA: "A", labelB: "B", extraColumns,
        rows: [riga("001", "VINI"), riga("002", "CHIMICA"), riga("003", "VINI")],
      },
    ],
  };
  const { container } = render(<TracciatoReportPdfDocument report={report} />);
  return [...container.querySelectorAll("span")].map((e) => e.textContent ?? "");
};

describe("PDF del confronto: variazioni per tema", () => {
  it("ogni tema ha una sola intestazione, seguita dalle sue referenze", () => {
    const pdf = testi([{ key: "tema", label: "Tema" }]);
    expect(pdf.filter((t) => /^(00\d|.+ \(\d+\))$/.test(t))).toEqual(["CHIMICA (1)", "002", "VINI (2)", "001", "003"]);
    expect(pdf).not.toContain("Tema");
  });

  it("senza la colonna del tema l'elenco resta com'è", () => {
    expect(testi().filter((t) => /^(00\d|.+ \(\d+\))$/.test(t))).toEqual(["001", "002", "003"]);
  });
});

describe("PDF del confronto: format di entranti e uscenti", () => {
  const testiTabella = (labelFormat?: string) => {
    const report: TracciatoReport = {
      title: "Confronto",
      generatedAt: "2026-12-29T10:00:00.000Z",
      widgets: [
        {
          id: "table-referenze-uscenti", type: "grouped_table", title: "Referenze Uscenti", labelFormat, totalCount: 1,
          groups: [{
            reparto: "DROGHERIA",
            rows: [{
              codice: "001", descrizione: "Prodotto", tipo: "singolo", tipo_evento: "-", tema: "VINI", format: labelFormat && "MG",
              txt_sconto: "50", prezzo: "1,00", prezzo_continuo: "2,00", prestazione: "2x1",
            }],
          }],
        },
      ],
    };
    const { container } = render(<TracciatoReportPdfDocument report={report} />);
    const pdf = [...container.querySelectorAll("span")].map((e) => e.textContent ?? "");
    return pdf.slice(pdf.indexOf("Codice"), pdf.indexOf("2x1") + 1);
  };

  it("la colonna del format sta fra il tema e lo sconto, nell'intestazione e nelle righe", () => {
    expect(testiTabella("Format 2")).toEqual([
      "Codice", "Tipo", "Tema", "Format 2", "Sconto", "Prezzo promo", "Prezzo cont.", "Prestazione",
      "001", "Prodotto", "Singolo", "VINI", "MG", "50", "1,00", "2,00", "2x1",
    ]);
  });

  it("senza il format la tabella resta com'è", () => {
    expect(testiTabella()).toEqual([
      "Codice", "Tipo", "Tema", "Sconto", "Prezzo promo", "Prezzo cont.", "Prestazione",
      "001", "Prodotto", "Singolo", "VINI", "50", "1,00", "2,00", "2x1",
    ]);
  });
});
