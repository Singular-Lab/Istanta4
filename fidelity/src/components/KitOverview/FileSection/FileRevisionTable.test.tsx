// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { FileItemKit } from "../../../../lib/types";
import { scriviNellEditor } from "@/components/Base/EditorCompatto/perTest";

vi.mock("@/components/PreviewImmaginePdf", () => ({ PreviewImmaginePdf: () => null }));

import FileRevisionTable from "./FileRevisionTable";

const file = { id: "f1", nome: "pagina-1.pdf", direttive: "", isOptional: false } as FileItemKit;

const apri = (props: Partial<React.ComponentProps<typeof FileRevisionTable>> = {}) => {
  const onReject = vi.fn();
  render(
    <FileRevisionTable filesData={[file]} tipiDiExportInKit={[]} acceptedFiles={[]} rejectedFiles={[]} onReject={onReject} {...props} />
  );
  return onReject;
};

describe("Motivo del rifiuto", () => {
  it("si conferma solo con un motivo", async () => {
    const onReject = apri();
    await userEvent.click(screen.getByRole("button", { name: "Rifiuta" }));
    const area = await screen.findByRole("textbox", { name: "Motivo del rifiuto" });
    const conferma = screen.getByRole("button", { name: "Conferma rifiuto" });
    expect(conferma).toBeDisabled();

    await scriviNellEditor(area, "   ");
    expect(conferma).toBeDisabled();

    await scriviNellEditor(area, "Logo sbagliato");
    await waitFor(() => expect(conferma).toBeEnabled());
    await userEvent.click(conferma);
    expect(onReject).toHaveBeenCalledWith(file, "Logo sbagliato");
  });

  it("si legge con la sua formattazione", () => {
    apri({ rejectedFiles: [file], rejectionReasons: { f1: "<p>Logo <strong>sbagliato</strong></p>" } });
    expect(screen.getByText("sbagliato").tagName).toBe("STRONG");
  });
});
