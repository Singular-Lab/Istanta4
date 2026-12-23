// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { $getRoot, $isElementNode, UNDO_COMMAND, type LexicalEditor } from "lexical";
import { useState, type ComponentProps } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import ClassicEditor from ".";

beforeAll(() => {
  // jsdom non implementa ResizeObserver e le misure del testo
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  const misura = () => new DOMRect();
  Range.prototype.getBoundingClientRect ??= misura;
  Object.assign(Text.prototype, { getBoundingClientRect: misura });
});

const area = (nome = "Testo formattato") => screen.getByRole("textbox", { name: nome });
const editorDi = (elemento: HTMLElement) => (elemento as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;

/** Aggiorna l'editor e aspetta che l'aggiornamento sia applicato. */
const aggiorna = (azione: () => void) =>
  act(async () => {
    await new Promise<void>((fatto) => editorDi(area()).update(azione, { onUpdate: fatto }));
  });

/** Seleziona tutto il testo, oppure mette il cursore all'inizio. */
const seleziona = (tutto = true) =>
  aggiorna(() => {
    if (tutto) $getRoot().select(0, $getRoot().getChildrenSize());
    else $getRoot().selectStart();
  });

const aggiungiInFondo = (testo: string) => aggiorna(() => $getRoot().selectEnd().insertText(testo));

async function apri(iniziale: string, props: Partial<ComponentProps<typeof ClassicEditor>> = {}) {
  const onChange = vi.fn<(valore: string) => void>();
  function Prova() {
    const [valore, setValore] = useState(iniziale);
    return (
      <ClassicEditor
        value={valore}
        onChange={(nuovo) => {
          onChange(nuovo);
          setValore(nuovo);
        }}
        {...props}
      />
    );
  }
  render(<Prova />);
  await act(async () => {
    await new Promise((fatto) => setTimeout(fatto, 0));
  });
  return { onChange, ultimo: () => onChange.mock.lastCall?.[0] ?? "" };
}

describe("ClassicEditor: conservazione del testo", () => {
  it.each([
    ["colore", '<span style="color: rgb(255, 0, 0);">Rosso</span>', "color: rgb(255, 0, 0)"],
    ["dimensione", '<span style="font-size: 24px;">Grande</span>', "font-size: 24px"],
    ["evidenziatore", '<span style="background-color: rgb(255, 255, 0);">Giallo</span>', "background-color: rgb(255, 255, 0)"],
    ["stili annidati", '<span style="color: rgb(255, 0, 0);"><strong style="font-size: 24px;">Tutto</strong></span>', "color: rgb(255, 0, 0); font-size: 24px"],
  ])("conserva %s dopo la modifica di un'altra parte", async (_nome, html, stile) => {
    const { ultimo } = await apri(`<p>${html}</p><p>fine</p>`);
    await aggiungiInFondo("!");
    const attesi = stile.split("; ");
    attesi.forEach((parte) => expect(ultimo()).toContain(parte));
    expect(ultimo()).toContain("fine!");
  });

  it("conserva allineamento, elenchi, collegamenti e tabelle", async () => {
    const { ultimo } = await apri(
      '<p style="text-align: center;">Centro</p><ol><li>uno</li></ol><p><a href="https://esempio.it">vai</a></p><table><tbody><tr><td>cella</td></tr></tbody></table><p>fine</p>'
    );
    await aggiungiInFondo("!");
    const contenuto = document.createElement("div");
    contenuto.innerHTML = ultimo();
    expect(contenuto.querySelector("p")).toHaveStyle({ textAlign: "center" });
    expect(contenuto.querySelector("ol > li")).toHaveTextContent("uno");
    expect(contenuto.querySelector("a")).toHaveAttribute("href", "https://esempio.it");
    expect(contenuto.querySelector("td")).toHaveTextContent("cella");
    expect(contenuto.querySelector("[class]")).toBeNull();
  });

  it("non comunica modifiche all'apertura né spostando il cursore", async () => {
    const { onChange } = await apri('<p class="editor-paragraph">Ciao <b>mondo</b></p>');
    await seleziona(false);
    await seleziona();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("annullando la modifica torna al valore di partenza, e non oltre", async () => {
    const iniziale = "<p>Ciao</p>";
    const { ultimo } = await apri(iniziale);
    await aggiungiInFondo(" a tutti");
    expect(ultimo()).toContain("Ciao a tutti");
    for (let volta = 0; volta < 3; volta += 1) {
      await act(async () => {
        editorDi(area()).dispatchCommand(UNDO_COMMAND, undefined);
      });
    }
    await waitFor(() => expect(ultimo()).toBe(iniziale));
    expect(area()).toHaveTextContent("Ciao");
  });

  it("mostra per intero un testo salvato senza paragrafi", async () => {
    const { onChange } = await apri("Testo <b>semplice</b>");
    expect(area()).toHaveTextContent("Testo semplice");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("un testo svuotato diventa una stringa vuota", async () => {
    const { ultimo, onChange } = await apri("<p>Ciao</p>");
    await aggiorna(() => {
      $getRoot().clear();
    });
    expect(onChange).toHaveBeenCalled();
    expect(ultimo()).toBe("");
  });

  it("avvisa se il testo contiene un'immagine", async () => {
    const { onChange } = await apri('<p>Ciao <img src="a.png"></p>');
    expect(screen.getByText(/contiene immagini/)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("mostra il valore cambiato da fuori", async () => {
    const { rerender } = render(<ClassicEditor value="<p>uno</p>" />);
    await waitFor(() => expect(area()).toHaveTextContent("uno"));
    rerender(<ClassicEditor value="<p>due</p>" />);
    await waitFor(() => expect(area()).toHaveTextContent("due"));
  });
});

describe("ClassicEditor: comandi", () => {
  it("indica la formattazione del cursore", async () => {
    await apri('<ul><li><strong><span style="background-color: rgb(255, 255, 0);">voce</span></strong></li></ul>');
    await seleziona();
    expect(screen.getByRole("button", { name: "Grassetto" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Corsivo" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("combobox", { name: "Tipo di testo" })).toHaveDisplayValue("Elenco puntato");
    await userEvent.click(screen.getByRole("button", { name: "Colore del testo" }));
    expect(screen.getByRole("button", { name: "Giallo" })).toHaveAttribute("aria-pressed", "false");
  });

  it("applica e toglie un colore", async () => {
    const { ultimo } = await apri("<p>Ciao</p>");
    await seleziona();
    await userEvent.click(screen.getByRole("button", { name: "Colore del testo" }));
    await userEvent.click(screen.getByRole("button", { name: "Rosso" }));
    await waitFor(() => expect(ultimo()).toContain("color: rgb(255, 0, 0)"));
    await userEvent.click(screen.getByRole("button", { name: "Colore del testo" }));
    await userEvent.click(screen.getByRole("button", { name: "Colore predefinito" }));
    await waitFor(() => expect(ultimo()).not.toContain("color:"));
  });

  it("cambia il tipo di testo", async () => {
    const { ultimo } = await apri("<p>Ciao</p>");
    await seleziona(false);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Tipo di testo" }), "Titolo 2");
    await waitFor(() => expect(ultimo()).toMatch(/^<h2/));
  });

  it("completa l'indirizzo di un collegamento e poi lo toglie", async () => {
    const { ultimo } = await apri("<p>Ciao</p>");
    await seleziona();
    await userEvent.click(screen.getByRole("button", { name: "Inserisci collegamento" }));
    await userEvent.type(screen.getByLabelText("Indirizzo"), "www.esempio.it{Enter}");
    await waitFor(() => expect(ultimo()).toContain('href="https://www.esempio.it"'));
    await seleziona(false);
    await userEvent.click(await screen.findByRole("button", { name: "Modifica collegamento" }));
    expect(screen.getByLabelText("Indirizzo")).toHaveValue("https://www.esempio.it");
    await userEvent.click(screen.getByRole("button", { name: "Togli collegamento" }));
    await waitFor(() => expect(ultimo()).not.toContain("<a"));
    expect(ultimo()).toContain("Ciao");
  });

  /** Compila il pannello del collegamento; `testo` assente lascia quello proposto. */
  const collega = async (indirizzo: string | null, testo?: string) => {
    await userEvent.click(await screen.findByRole("button", { name: /(Inserisci|Modifica) collegamento/ }));
    if (indirizzo !== null) {
      await userEvent.clear(screen.getByLabelText("Indirizzo"));
      await userEvent.type(screen.getByLabelText("Indirizzo"), indirizzo);
    }
    const campo = screen.queryByLabelText("Testo da mostrare");
    const proposto = campo && (campo as HTMLInputElement).value;
    if (campo && testo !== undefined) {
      await userEvent.clear(campo);
      if (testo) await userEvent.type(campo, testo);
    }
    await userEvent.click(screen.getByRole("button", { name: "Applica" }));
    return proposto;
  };
  const collegamento = (html: string) => {
    const contenuto = document.createElement("div");
    contenuto.innerHTML = html;
    return contenuto.querySelector("a");
  };

  it.each([
    ["il testo scritto", "Guida", "Guida"],
    ["l'indirizzo se il testo è vuoto", undefined, "www.esempio.it"],
  ])("senza selezione il collegamento mostra %s", async (_nome, testo, atteso) => {
    const { ultimo } = await apri("<p>Ciao </p>");
    await collega("www.esempio.it", testo);
    await waitFor(() => expect(collegamento(ultimo())).toHaveTextContent(atteso));
    expect(collegamento(ultimo())).toHaveAttribute("href", "https://www.esempio.it");
  });

  it("propone il testo selezionato e, se cambia, lo sostituisce", async () => {
    const { ultimo } = await apri("<p><strong>Ciao</strong> a tutti</p>");
    await seleziona();
    expect(await collega("www.esempio.it", "Guida")).toBe("Ciao a tutti");
    await waitFor(() => expect(collegamento(ultimo())).toHaveTextContent("Guida"));
    expect(collegamento(ultimo())?.querySelector("strong")).toHaveTextContent("Guida");
    expect(ultimo()).not.toContain("tutti");
  });

  it("cambia il testo di un collegamento esistente e ne conserva il resto", async () => {
    const { ultimo } = await apri('<p><a href="https://a.it" title="Vecchio">qui</a> fine</p>');
    await seleziona(false);
    expect(await collega(null, "la guida")).toBe("qui");
    await waitFor(() => expect(collegamento(ultimo())).toHaveTextContent("la guida"));
    expect(collegamento(ultimo())).toHaveAttribute("href", "https://a.it");
    expect(collegamento(ultimo())).toHaveAttribute("title", "Vecchio");
    expect(ultimo()).toContain("fine");
  });

  it("cambiando solo l'indirizzo la formattazione interna resta", async () => {
    const { ultimo } = await apri('<p><a href="https://a.it">qui <strong>dentro</strong></a></p>');
    await seleziona(false);
    await collega("b.it");
    await waitFor(() => expect(collegamento(ultimo())).toHaveAttribute("href", "https://b.it"));
    expect(collegamento(ultimo())?.querySelector("strong")).toHaveTextContent("dentro");
  });

  it("su più paragrafi il testo non si cambia", async () => {
    const { ultimo } = await apri("<p>uno</p><p>due</p>");
    await seleziona();
    expect(await collega("www.esempio.it")).toBeNull();
    await waitFor(() => expect(ultimo().match(/<a /g)).toHaveLength(2));
  });

  it("rifiuta un indirizzo non ammesso", async () => {
    const { onChange } = await apri("<p>Ciao</p>");
    await seleziona();
    await userEvent.click(screen.getByRole("button", { name: "Inserisci collegamento" }));
    // eslint-disable-next-line no-script-url -- indirizzo pericoloso che deve essere rifiutato
    await userEvent.type(screen.getByLabelText("Indirizzo"), "javascript:alert(1){Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("Indirizzo non valido");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("aggiunge ed elimina righe di una tabella", async () => {
    const { ultimo } = await apri("<table><tbody><tr><td>a</td></tr></tbody></table><p>fine</p>");
    const nellaCella = () =>
      aggiorna(() => {
        const tabella = $getRoot().getFirstChild();
        if ($isElementNode(tabella)) tabella.getFirstDescendant()?.selectStart();
      });
    const scegli = async (voce: string) => {
      await nellaCella();
      await userEvent.click(await screen.findByRole("button", { name: "Modifica tabella" }));
      await userEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: voce }));
    };
    await scegli("Aggiungi riga sotto");
    await waitFor(() => expect(ultimo().match(/<tr/g)).toHaveLength(2));
    await scegli("Elimina riga");
    await waitFor(() => expect(ultimo().match(/<tr/g)).toHaveLength(1));
    await scegli("Elimina colonna");
    await waitFor(() => expect(ultimo()).not.toContain("<table"));
  });

  it("la versione compatta ha solo i comandi essenziali", async () => {
    await apri("<p>Ciao</p>", { versione: "compatta" });
    expect(screen.getByRole("button", { name: "Grassetto" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inserisci collegamento" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Colore del testo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});

describe("ClassicEditor: versione compatta", () => {
  const compatta = { versione: "compatta" } as const;

  it("legge un testo semplice con i suoi a capo e lo restituisce semplice", async () => {
    const { onChange, ultimo } = await apri("sconto < 10%\n\n<b>così</b>  com'è", compatta);
    expect(area().querySelectorAll("p")).toHaveLength(3);
    expect(area()).toHaveTextContent("<b>così</b>");
    expect(onChange).not.toHaveBeenCalled();
    await aggiungiInFondo("!");
    expect(ultimo()).toBe("sconto < 10%\n\n<b>così</b>  com'è!");
  });

  it("con la formattazione restituisce un HTML essenziale", async () => {
    const { ultimo } = await apri("Ciao", compatta);
    await seleziona();
    await userEvent.click(screen.getByRole("button", { name: "Grassetto" }));
    await waitFor(() => expect(ultimo()).toBe("<p><strong>Ciao</strong></p>"));
    await userEvent.click(screen.getByRole("button", { name: "Corsivo" }));
    await waitFor(() => expect(ultimo()).toMatch(/^<p>(<em><strong>Ciao<\/strong><\/em>|<strong><em>Ciao<\/em><\/strong>)<\/p>$/));
  });

  it("riapre il proprio HTML senza cambiarlo", async () => {
    const { onChange, ultimo } = await apri(
      '<p>Vedi <a href="https://a.it" title="Guida">qui</a></p><ol><li>uno</li><li>due</li></ol>',
      compatta
    );
    expect(onChange).not.toHaveBeenCalled();
    await aggiungiInFondo("!");
    expect(ultimo()).toBe('<p>Vedi <a href="https://a.it" title="Guida">qui</a></p><ol><li>uno</li><li>due!</li></ol>');
  });

  it("toglie titoli, tabelle, colori e sottolineature", async () => {
    const { ultimo } = await apri(
      '<h2 style="text-align: center;">Titolo</h2><p><u><span style="color: rgb(255, 0, 0);">Rosso</span></u> <strong>forte</strong></p><table><tbody><tr><td>cella</td></tr></tbody></table>',
      compatta
    );
    await aggiungiInFondo("!");
    expect(ultimo()).toContain("Titolo");
    expect(ultimo()).toContain("cella");
    expect(ultimo()).toContain("<strong>forte</strong>");
    expect(ultimo()).not.toMatch(/<(h2|table|u|span)\b|style=/);
  });

  it("un testo che sembra un HTML non si confonde con un HTML", async () => {
    const { ultimo } = await apri("", compatta);
    await aggiungiInFondo("<p>ciao");
    expect(ultimo()).toBe("<p>&lt;p&gt;ciao</p>");
  });

  it("svuotandolo dall'esterno il campo torna vuoto", async () => {
    const { rerender } = render(<ClassicEditor value="uno" versione="compatta" />);
    await waitFor(() => expect(area()).toHaveTextContent("uno"));
    rerender(<ClassicEditor value="" versione="compatta" />);
    await waitFor(() => expect(area()).toHaveTextContent(""));
  });

  it("prende il focus se richiesto", async () => {
    render(<ClassicEditor value="uno" versione="compatta" autoFocus />);
    await waitFor(() => expect(area()).toHaveFocus());
  });
});

describe("ClassicEditor: focus e disattivazione", () => {
  it("non prende il focus all'apertura", async () => {
    render(
      <>
        <input aria-label="Nome" autoFocus />
        <ClassicEditor value="<p>uno</p>" etichetta="Primo" />
        <ClassicEditor value="<p>due</p>" etichetta="Secondo" />
      </>
    );
    await waitFor(() => expect(area("Secondo")).toHaveTextContent("due"));
    expect(screen.getByLabelText("Nome")).toHaveFocus();
  });

  it("disattiva anche i comandi, e li riattiva", async () => {
    const { rerender } = render(<ClassicEditor value="<p>uno</p>" disabled />);
    const areaTesto = screen.getByLabelText("Testo formattato");
    await waitFor(() => expect(areaTesto).toHaveAttribute("contenteditable", "false"));
    screen.getAllByRole("button").forEach((comando) => expect(comando).toBeDisabled());
    rerender(<ClassicEditor value="<p>uno</p>" />);
    await waitFor(() => expect(areaTesto).toHaveAttribute("contenteditable", "true"));
    expect(screen.getByRole("button", { name: "Grassetto" })).toBeEnabled();
  });
});
