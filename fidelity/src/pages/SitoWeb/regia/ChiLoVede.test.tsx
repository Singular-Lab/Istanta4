// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { VISIBILE_A_TUTTI, type Visibilita } from "../../../../lib/sitoWeb/regia/tipi";
import { ChiLoVede, type Pubblico } from "./ChiLoVede";
import { LAZIO, negozioDiProva, UMBRIA } from "./datiDiProva";

// Chi vede una sezione e quando: chiuso lo dice con una frase, aperto lo cambia.

const PUBBLICO: Pubblico = {
  insegne: [],
  aree: [LAZIO, UMBRIA],
  negozi: [negozioDiProva("n1", "Prova Centro"), negozioDiProva("n2", "Prova Porto", UMBRIA)],
  reparti: ["Cantina", "Orto"],
};
let ultima: Visibilita;

function Prova({ partenza, pubblico }: { partenza: Visibilita; pubblico: Pubblico }) {
  const [visibilita, setVisibilita] = useState(partenza);
  ultima = visibilita;
  return <ChiLoVede visibilita={visibilita} pubblico={pubblico} onCambia={setVisibilita} />;
}
const apri = async (partenza: Partial<Visibilita> = {}, pubblico = PUBBLICO) => {
  render(<Prova partenza={{ ...VISIBILE_A_TUTTI, ...partenza }} pubblico={pubblico} />);
  await userEvent.click(riga());
};
const riga = () => screen.getByRole("button", { name: /^Chi lo vede/ });

describe("ChiLoVede", () => {
  it("la frase segue le scelte, e si torna a tutti", async () => {
    await apri();
    expect(riga()).toHaveTextContent("Lo vedono tutti, sempre.");
    await userEvent.click(screen.getByRole("button", { name: "Umbria" }));
    expect(ultima.aree).toEqual(["a2"]);
    expect(riga()).toHaveTextContent("Umbria");
    await userEvent.click(screen.getByRole("button", { name: "Fallo vedere a tutti" }));
    expect(ultima).toEqual(VISIBILE_A_TUTTI);
    expect(riga()).toHaveTextContent("Lo vedono tutti, sempre.");
  });

  it("i punti vendita si cercano, si aggiungono e si tolgono", async () => {
    await apri();
    await userEvent.type(screen.getByRole("searchbox", { name: "Cerca un punto vendita" }), "porto");
    await userEvent.click(await screen.findByRole("button", { name: "Aggiungi Prova Porto" }));
    expect(ultima.puntiVendita).toEqual(["n2"]);
    expect(riga()).toHaveTextContent("Prova Porto");
    // Già scelto: la ricerca non lo propone più
    expect(await screen.findByText("Nessun punto vendita da aggiungere con questo nome.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Rimuovi .*Prova Porto$/ }));
    expect(ultima.puntiVendita).toEqual([]);
  });

  it("un punto vendita o un'area che non ci sono più si vedono, per poterli togliere", async () => {
    await apri({ aree: ["sparita"], puntiVendita: ["sparito"] });
    expect(screen.getAllByText("Non c'è più")).toHaveLength(2);
  });

  it("certi giorni della settimana: finché non se ne sceglie uno dice che cosa manca", async () => {
    await apri();
    await userEvent.selectOptions(screen.getByLabelText("Si ripete"), "settimana");
    expect(screen.getByRole("alert")).toHaveTextContent(/^Da completare: /);
    await userEvent.click(screen.getByRole("button", { name: "domenica" }));
    expect(ultima.ricorrenza).toEqual({ tipo: "settimana", giorni: [7] });
    expect(screen.queryByText(/^Da completare: /)).not.toBeInTheDocument();
    expect(riga()).toHaveTextContent("domenica");
  });

  it("solo se c'è almeno un'offerta di un reparto", async () => {
    await apri();
    await userEvent.click(screen.getByLabelText("Solo se quel giorno c'è almeno un'offerta"));
    await userEvent.selectOptions(screen.getByLabelText("Reparto"), "Cantina");
    fireEvent.change(screen.getByLabelText("Sconto minimo (%)"), { target: { value: "30" } });
    expect(ultima.seOfferte).toEqual({ reparto: "Cantina", meccanica: null, scontoMinimo: 30, prezzoMassimo: null });
    expect(riga()).toHaveTextContent(/Cantina/);
  });

  it("dal e fino al si scrivono; al contrario lo dice", async () => {
    await apri();
    const scrivi = (campo: string, giorno: string) => {
      fireEvent.change(screen.getByLabelText(campo), { target: { value: giorno } });
      fireEvent.blur(screen.getByLabelText(campo));
    };
    scrivi("Dal", "20/01/2027");
    scrivi("Fino al", "25/01/2027");
    expect(ultima).toMatchObject({ dal: "2027-01-20", al: "2027-01-25" });
    scrivi("Fino al", "10/01/2027");
    expect(screen.getByRole("alert")).toHaveTextContent(/^Da completare: /);
  });

  it("con una sola area non c'è niente da scegliere", async () => {
    await apri({}, { ...PUBBLICO, aree: [LAZIO] });
    expect(screen.queryByText("Solo in queste aree")).not.toBeInTheDocument();
  });
});
