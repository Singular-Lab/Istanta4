// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Table from ".";

describe("Table", () => {
  it("le intestazioni sono in testo normale, non in maiuscolo spaziato", () => {
    render(
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Promozione</Table.Th>
          </Table.Tr>
        </Table.Thead>
      </Table>
    );

    const intestazione = screen.getByRole("columnheader", { name: "Promozione" });
    expect(intestazione).not.toHaveClass("uppercase");
    expect(intestazione).not.toHaveClass("tracking-wide");
  });

  it("ThOrdinabile mette aria-sort sulla colonna ordinata e chiama onOrdina", async () => {
    const onOrdina = vi.fn();
    render(
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.ThOrdinabile direzione="desc" onOrdina={onOrdina}>
              Scadenza
            </Table.ThOrdinabile>
            <Table.ThOrdinabile onOrdina={vi.fn()}>Stato</Table.ThOrdinabile>
          </Table.Tr>
        </Table.Thead>
      </Table>
    );

    expect(screen.getByRole("columnheader", { name: "Scadenza" })).toHaveAttribute("aria-sort", "descending");
    // Solo la colonna ordinata dichiara aria-sort
    expect(screen.getByRole("columnheader", { name: "Stato" })).not.toHaveAttribute("aria-sort");

    await userEvent.click(screen.getByRole("button", { name: "Scadenza" }));
    expect(onOrdina).toHaveBeenCalledTimes(1);
  });

  it("la densità compatta e l'intestazione fissa cambiano celle e intestazioni", () => {
    render(
      <Table densita="compatta" intestazioneFissa>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Referenza</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          <Table.Tr>
            <Table.Td>Pasta 500 g</Table.Td>
          </Table.Tr>
        </Table.Tbody>
      </Table>
    );

    expect(screen.getByRole("table")).toHaveClass("text-xs");
    expect(screen.getByRole("columnheader", { name: "Referenza" })).toHaveClass("sticky", "top-0", "px-3");
    expect(screen.getByRole("cell", { name: "Pasta 500 g" })).toHaveClass("px-3", "py-1.5");
  });

  it("è il riferimento dei testi nascosti delle intestazioni, che così non allargano la pagina sul telefono", () => {
    // Lo span sr-only è position absolute: se la tabella non è posizionata, il riquadro con
    // overflow-x-auto non lo taglia e la pagina diventa larga quanto la tabella (es. 634 px su 390)
    render(
      <div className="overflow-x-auto">
        <Table className="min-w-[40rem]">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Ordine</Table.Th>
              <Table.Th className="text-right"><span className="sr-only">Azioni</span></Table.Th>
            </Table.Tr>
          </Table.Thead>
        </Table>
      </div>
    );

    expect(screen.getByRole("table")).toHaveClass("relative", "min-w-[40rem]");
  });

  it("una classe di posizione passata dalla pagina sostituisce relative", () => {
    render(<Table className="sticky"><Table.Tbody /></Table>);

    expect(screen.getByRole("table")).toHaveClass("sticky");
    expect(screen.getByRole("table")).not.toHaveClass("relative");
  });
});
