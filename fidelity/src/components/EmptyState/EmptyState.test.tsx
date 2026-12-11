// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Button from "@/components/Base/Button";
import EmptyState, { TestoVuoto } from ".";

// lucide-react mette il nome dell'icona fra le classi dell'svg (es. lucide-refresh-cw)
const classiIconaPulsante = () => screen.getByRole("button").querySelector("svg")?.getAttribute("class") ?? "";

describe("EmptyState", () => {
  it("senza buttonIcon il pulsante mostra l'icona di aggiornamento", () => {
    render(<EmptyState icon="Inbox" title="Errore" description="" buttonText="Riprova" />);

    expect(classiIconaPulsante()).toContain("refresh-cw");
  });

  it("con buttonIcon il pulsante mostra l'icona indicata", () => {
    render(<EmptyState icon="Inbox" title="Vuoto" description="" buttonText="Torna indietro" buttonIcon="ArrowLeft" />);

    expect(classiIconaPulsante()).toContain("arrow-left");
    expect(classiIconaPulsante()).not.toContain("refresh-cw");
  });

  it("il titolo è un h2 con la tipografia delle sezioni", () => {
    render(<EmptyState icon="Inbox" title="Nessun ordine" description="Non ci sono ordini in corso" />);

    expect(screen.getByRole("heading", { level: 2, name: "Nessun ordine" })).toHaveClass("title-section");
    expect(screen.getByText("Non ci sono ordini in corso")).toBeInTheDocument();
  });

  it("la variante compatta usa un h3, da mettere sotto il titolo della sezione", () => {
    render(<EmptyState compatta icon="SearchX" title="Nessun risultato" description="" buttonText="Azzera filtri" />);

    expect(screen.getByRole("heading", { level: 3, name: "Nessun risultato" })).toHaveClass("title-section");
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Azzera filtri" })).toBeInTheDocument();
  });

  it("senza descrizione non lascia un paragrafo vuoto", () => {
    const { container } = render(<EmptyState icon="Inbox" title="Vuoto" description="" />);

    expect(container.querySelector("p")).not.toBeInTheDocument();
  });

  it("con azione mostra le azioni passate dentro lo stato vuoto, sotto la descrizione", () => {
    const aggiungi = vi.fn();
    const { container } = render(
      <EmptyState
        compatta
        icon="Calculator"
        title="Nessun campo calcolato"
        description="Parti da un esempio"
        azione={
          <div role="group" aria-label="Esempi pronti">
            <Button onClick={aggiungi}>Inizio validità gg/mm/aaaa</Button>
            <Button>Nome e marca</Button>
          </div>
        }
      />
    );

    const esempi = screen.getByRole("group", { name: "Esempi pronti" });
    expect(within(esempi).getAllByRole("button").map((pulsante) => pulsante.textContent)).toEqual([
      "Inizio validità gg/mm/aaaa",
      "Nome e marca",
    ]);
    // Dentro lo stato vuoto e dopo la descrizione, al posto del pulsante
    expect(container.firstElementChild).toContainElement(esempi);
    expect(
      screen.getByText("Parti da un esempio").compareDocumentPosition(esempi) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(within(esempi).getByRole("button", { name: "Inizio validità gg/mm/aaaa" }));
    expect(aggiungi).toHaveBeenCalledTimes(1);
  });

  it("se ci sono azione e buttonText vale azione: il pulsante di buttonText non si mostra", () => {
    const riprova = vi.fn();
    render(
      <EmptyState
        icon="Inbox"
        title="Vuoto"
        description=""
        buttonText="Riprova"
        onButtonClick={riprova}
        azione={<Button>Aggiungi regola</Button>}
      />
    );

    expect(screen.getByRole("button", { name: "Aggiungi regola" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Riprova" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("senza azione e senza buttonText non c'è nessun comando", () => {
    render(<EmptyState icon="Inbox" title="Vuoto" description="" azione={false} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("TestoVuoto", () => {
  it("è una frase grigia, senza titolo né icona", () => {
    const { container } = render(<TestoVuoto>Nessun file caricato</TestoVuoto>);

    const testo = screen.getByText("Nessun file caricato");
    expect(testo.tagName).toBe("P");
    expect(testo).toHaveClass("text-sm", "text-slate-500");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
  });

  it("nelle righe di un elenco usa li e la misura piccola", () => {
    render(
      <ul>
        <TestoVuoto as="li" misura="xs">
          Nessun volantino
        </TestoVuoto>
      </ul>
    );

    const voce = screen.getByRole("listitem");
    expect(voce).toHaveTextContent("Nessun volantino");
    expect(voce).toHaveClass("text-xs");
  });
});
