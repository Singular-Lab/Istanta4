// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { FileItemKit } from "../../../lib/types";

import { scriviNellEditor } from "@/components/Base/EditorCompatto/perTest";
import FileManagement from ".";

describe("FilesKit", () => {
  it("senza file mostra lo stato vuoto e Aggiungi file crea una riga", () => {
    const setFiles = vi.fn();
    const setNameToPreview = vi.fn();
    render(<FileManagement files={[]} setFiles={setFiles} setNameToPreview={setNameToPreview} />);

    expect(screen.getByText("Nessun file aggiunto")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi file" }));
    expect(setFiles).toHaveBeenCalledTimes(1);
    expect(setNameToPreview).toHaveBeenCalledTimes(1);
  });

  it("ogni file ha campi con nome accessibile e il comando per rimuoverlo", async () => {
    const file = { id: "f1", nome: "copertina.pdf", direttive: "", isOptional: false } as FileItemKit;
    render(<FileManagement files={[file]} setFiles={vi.fn()} setNameToPreview={vi.fn()} />);

    expect(screen.getByLabelText("Nome del file 1")).toHaveValue("copertina.pdf");
    expect(await screen.findByRole("textbox", { name: "Direttive del file 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rimuovi copertina.pdf" })).toBeInTheDocument();
  });

  it("scrive le direttive del file giusto e, tolto un file, le altre restano al loro", async () => {
    let attuali: FileItemKit[] = [];
    function Prova() {
      const [files, setFiles] = useState([
        { id: "f1", nome: "a.pdf", direttive: "prima", isOptional: false } as FileItemKit,
        { id: "f2", nome: "b.pdf", direttive: "seconda", isOptional: false } as FileItemKit,
      ]);
      attuali = files;
      return <FileManagement files={files} setFiles={setFiles} setNameToPreview={vi.fn()} />;
    }
    render(<Prova />);
    await scriviNellEditor(await screen.findByRole("textbox", { name: "Direttive del file 2" }), "300 dpi");
    expect(attuali.map((file) => file.direttive)).toEqual(["prima", "300 dpi"]);

    fireEvent.click(screen.getByRole("button", { name: "Rimuovi a.pdf" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Direttive del file 1" })).toHaveTextContent("300 dpi"));
  });
});
