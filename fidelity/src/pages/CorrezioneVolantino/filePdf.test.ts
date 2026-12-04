import { describe, expect, it, vi } from "vitest";
import { DIMENSIONE_MASSIMA_PDF } from "../../../lib/correzioneVolantino/caricamento";
import { controllaFilePdf, FIRMA_PDF, iniziaComeUnPdf, NON_E_UN_PDF, problemaDelFile } from "./filePdf";

/** I primi byte di un JPEG (marcatore SOI e APP0 "JFIF"). */
const INIZIO_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describe("file PDF da caricare", () => {
  it("un PDF comincia con %PDF-: un JPEG rinominato .pdf no", async () => {
    expect(await iniziaComeUnPdf(new Blob(["%PDF-1.7\n..."]))).toBe(true);
    expect(await iniziaComeUnPdf(new Blob([INIZIO_JPEG]))).toBe(false);
    // Troppo corto, o la firma senza il trattino
    expect(await iniziaComeUnPdf(new Blob(["%PD"]))).toBe(false);
    expect(await iniziaComeUnPdf(new Blob(["%PDF1.7"]))).toBe(false);
  });

  it("legge solo i primi byte del file", async () => {
    const file = new Blob([`${FIRMA_PDF}1.7`, new Uint8Array(1024)]);
    const slice = vi.spyOn(file, "slice");
    await iniziaComeUnPdf(file);
    expect(slice).toHaveBeenCalledWith(0, FIRMA_PDF.length);
  });

  it("un JPEG rinominato .pdf si ferma con 'Il file non è un PDF', prima di mandare qualunque parte", async () => {
    expect(await controllaFilePdf(new File([INIZIO_JPEG], "volantino.pdf", { type: "application/pdf" }))).toBe(NON_E_UN_PDF);
    expect(NON_E_UN_PDF).toBe("Il file non è un PDF");
    expect(await controllaFilePdf(new File(["%PDF-1.4\n%..."], "volantino.pdf", { type: "application/pdf" }))).toBeNull();
  });

  it("nome e dimensione si controllano prima dei byte", async () => {
    expect(await controllaFilePdf(new File(["%PDF-1.4"], "volantino.jpg"))).toBe("Scegli un file PDF");
    expect(await controllaFilePdf(new File([], "volantino.pdf"))).toBe("Il file è vuoto");
    expect(problemaDelFile({ name: "volantino.pdf", size: DIMENSIONE_MASSIMA_PDF + 1 })).toMatch(/^Il file supera /);
    expect(problemaDelFile({ name: "volantino.PDF", size: 10 })).toBeNull();
  });
});
