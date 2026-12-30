// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { altezzaAdattata, aperturaDi, aperturaVicina } from "./geometria";
import { Palco } from "./Palco";

// Il palco condiviso fra il volantino degli insight e il sito delle offerte. Giro, zoom e
// trascinamento sono provati con il lettore degli insight (VolantinoSfogliabile.test.tsx)

type PropsPalco = ComponentProps<typeof Palco>;

const props = (altre: Partial<PropsPalco> = {}): PropsPalco => ({
  aperta: aperturaDi(2, 6, true),
  doppia: true,
  totale: 6,
  proporzione: () => 0.7,
  precedente: aperturaVicina(2, 6, true, -1),
  successiva: aperturaVicina(2, 6, true, 1),
  onGira: vi.fn(),
  onVai: vi.fn(),
  zoom: 1,
  massimo: 2,
  onZoom: vi.fn(),
  onMisura: vi.fn(),
  altezza: "h-full min-h-0",
  icone: { indietro: <svg data-testid="icona-indietro" />, avanti: <svg data-testid="icona-avanti" /> },
  pagina: numero => <p>Pagina {numero}</p>,
  daPreparare: [],
  ...altre,
});

describe("Palco", () => {
  it("le frecce ai lati hanno le icone ricevute", () => {
    render(<Palco {...props()} />);

    expect(within(screen.getByTestId("freccia-indietro")).getByTestId("icona-indietro")).toBeInTheDocument();
    expect(within(screen.getByTestId("freccia-avanti")).getByTestId("icona-avanti")).toBeInTheDocument();
  });

  it("senza margini propri restano quelli di sempre", () => {
    const html = renderToStaticMarkup(<Palco {...props()} />);

    expect(html).toContain('class="flex min-h-full min-w-full px-4 py-3 sm:px-12"');
    expect(html).toContain("calc(min(100cqw - 6rem, (100cqh - 1.5rem) * 1.4) * 1)");
    expect(altezzaAdattata(1096, 5000, 1.4)).toBeCloseTo(1000 / 1.4);
  });

  it("con margini propri li usano sia il palco sia il calcolo dello zoom massimo", () => {
    const margini = { orizzontale: 1, verticale: 0.5 };
    const html = renderToStaticMarkup(<Palco {...props({ margini })} />);

    expect(html).toContain("padding:0.25rem 0.5rem");
    expect(html).not.toContain("sm:px-12");
    expect(html).toContain("calc(min(100cqw - 1rem, (100cqh - 0.5rem) * 1.4) * 1)");
    expect(altezzaAdattata(1016, 5000, 1.4, 16, margini)).toBeCloseTo(1000 / 1.4);
  });

  it("frecce, Pagina su e giu', Home e Fine girano le pagine da tastiera", () => {
    const onGira = vi.fn();
    const onVai = vi.fn();
    render(<Palco {...props({ onGira, onVai })} />);
    const palco = screen.getByTestId("lettore-pagine");

    for (const key of ["ArrowRight", "PageDown", "ArrowLeft", "PageUp", "Home", "End"]) fireEvent.keyDown(palco, { key });

    expect(onGira.mock.calls).toEqual([[1], [1], [-1], [-1]]);
    expect(onVai.mock.calls).toEqual([[1], [6]]);
  });
});
