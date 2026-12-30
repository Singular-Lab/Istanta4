// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { offertaDiProva } from "./datiDiProva";
import { Ricerca } from "./Ricerca";

const offerte = [
  offertaDiProva(1, { nome: "Arance Navel", prezzo: 2.49, sconto: 10, reparto: "Frutta e verdura" }),
  offertaDiProva(2, { nome: "Yogurt alla frutta", marca: "Prova Latte", prezzo: 0.99, sconto: 40, reparto: "Latticini" }),
  offertaDiProva(3, { nome: "Caffè macinato", prezzo: 3.99, reparto: "Dispensa" }),
  offertaDiProva(4, { nome: "Pandoro", prezzo: null, prezzoIncerto: true, etichettaMeccanica: "2x1", reparto: null }),
];

const mostra = () => {
  const contesto = { baseImmagini: "/offerte/immagini/k1/0123456789abcdef", forma: "grande", inLista: new Set<string>(), onApri: vi.fn(), onLista: vi.fn() } as const;
  render(
    <Ricerca offerte={offerte} contesto={contesto} campo={createRef()}>
      <p>I capitoli</p>
    </Ricerca>
  );
};
const cerca = (testo: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: testo } });
const scegli = (nome: string, valore: string) => fireEvent.change(screen.getByRole("combobox", { name: nome, hidden: true }), { target: { value: valore } });
const nomi = () => screen.queryAllByRole("link").map(({ textContent }) => textContent);

describe("Ricerca", () => {
  it("cerca nel nome, nella marca e nel reparto, senza badare a maiuscole e accenti", () => {
    mostra();
    expect(screen.getByText("I capitoli")).toBeInTheDocument();

    cerca("CAFFE");
    expect(nomi()).toEqual(["Caffè macinato"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 offerta");
    expect(screen.getByRole("heading", { level: 2, name: "Offerte trovate" })).toBeInTheDocument();
    expect(screen.queryByText("I capitoli")).not.toBeInTheDocument();
    cerca("frutta");
    expect(nomi()).toEqual(["Arance Navel", "Yogurt alla frutta"]);
    cerca("prova latte");
    expect(nomi()).toEqual(["Yogurt alla frutta"]);
  });

  it("con un errore di battitura propone le parole vicine, e lo dice", () => {
    mostra();
    cerca("yogrut");
    expect(nomi()).toEqual(["Yogurt alla frutta"]);
    expect(screen.getByRole("status")).toHaveTextContent('Niente con "yogrut". Forse cercavi:');
  });

  it("i filtri e l'ordine valgono insieme, e chi non ha un prezzo certo resta fuori da un prezzo massimo", () => {
    mostra();
    fireEvent.click(screen.getByRole("button", { name: "Filtri" }));
    expect(screen.getByRole("button", { name: "Filtri" })).toHaveAttribute("aria-expanded", "true");

    scegli("Ordine", "sconto");
    expect(nomi().slice(0, 2)).toEqual(["Yogurt alla frutta", "Arance Navel"]);
    scegli("Prezzo massimo", "3");
    expect(nomi()).toEqual(["Yogurt alla frutta", "Arance Navel"]);
    scegli("Reparto", "Frutta e verdura");
    expect(nomi()).toEqual(["Arance Navel"]);

    fireEvent.click(screen.getByRole("button", { name: "Togli i filtri" }));
    expect(screen.getByText("I capitoli")).toBeInTheDocument();
  });

  it("senza risultati lo dice e si torna indietro con un tocco", () => {
    mostra();
    cerca("detersivo");
    expect(screen.getByRole("status")).toHaveTextContent('Nessuna offerta con "detersivo".');
    fireEvent.click(screen.getByRole("button", { name: "Cancella la ricerca" }));
    expect(screen.getByText("I capitoli")).toBeInTheDocument();
  });
});
