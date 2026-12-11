import { describe, expect, it, vi } from "vitest";
import { erroreInterruzione, InvioAParti, type AvanzamentoInvio, type InviaParte, type Orologio } from "./caricamentoAParti";

/** Un file finto di `byte` byte. */
const fileDi = (byte: number): Blob => new Blob([new Uint8Array(byte)]);

/** Orologio dei test: il tempo avanza solo a mano; le attese si registrano e passano subito. */
function orologioFinto() {
  let ora = 0;
  const attese: number[] = [];
  const orologio: Orologio = {
    adesso: () => ora,
    attendi: async (ms, segnale) => {
      attese.push(ms);
      if (segnale.aborted) throw erroreInterruzione();
      ora += ms;
    },
  };
  return { orologio, attese, avanza: (ms: number) => (ora += ms) };
}

/** Una promessa da risolvere da fuori: per sapere quando una parte è partita. */
function segnaposto() {
  let risolvi: () => void = () => undefined;
  const promessa = new Promise<void>(fatto => {
    risolvi = fatto;
  });
  return { promessa, risolvi };
}

/** Una parte che resta in volo finché l'invio non si interrompe. */
const inVoloFinoAllInterruzione = (segnale: AbortSignal) =>
  new Promise<null>((_, rifiuta) => segnale.addEventListener("abort", () => rifiuta(erroreInterruzione()), { once: true }));

describe("invio del PDF a parti", () => {
  it("manda le parti una alla volta, in ordine, con l'avanzamento in byte, la velocità e il tempo che manca", async () => {
    const { orologio, avanza } = orologioFinto();
    const invii: Array<{ indice: number; byte: number }> = [];
    let inVolo = 0;
    let massimoInsieme = 0;
    const inviaParte: InviaParte = async (_id, indice, parte, onProgresso) => {
      inVolo += 1;
      massimoInsieme = Math.max(massimoInsieme, inVolo);
      invii.push({ indice, byte: parte.size });
      avanza(1000);
      onProgresso(5);
      await Promise.resolve();
      avanza(1000);
      inVolo -= 1;
      return null;
    };
    const avanzamenti: AvanzamentoInvio[] = [];
    const invio = new InvioAParti({ id: "c1", file: fileDi(25), dimensioneParte: 10, inviaParte, orologio, onAvanzamento: voce => avanzamenti.push(voce) });

    expect(invio.avanzamento).toMatchObject({ fase: "pronto", parti: 3, byteInviati: 0, percentuale: 0 });
    expect(await invio.avvia()).toBe("completato");

    expect(invii).toEqual([
      { indice: 0, byte: 10 },
      { indice: 1, byte: 10 },
      { indice: 2, byte: 5 },
    ]);
    expect(massimoInsieme).toBe(1);
    // A metà della prima parte: 5 byte di 25
    expect(avanzamenti.find(voce => voce.parte === 0 && voce.byteInviati === 5)?.percentuale).toBe(20);
    // A metà della seconda: 10 byte in 2 secondi, ne mancano 10
    expect(avanzamenti.find(voce => voce.parte === 1 && voce.byteInviati === 15)).toMatchObject({ byteAlSecondo: 5, secondiRestanti: 2 });
    expect(invio.avanzamento).toMatchObject({ fase: "completato", byteInviati: 25, percentuale: 100, ricevute: [0, 1, 2], parte: null });
  });

  it("in pausa la parte in volo si interrompe e alla ripresa si rimanda, poi le altre", async () => {
    const { orologio } = orologioFinto();
    const chiamate: number[] = [];
    const seconda = segnaposto();
    let blocca = true;
    const inviaParte: InviaParte = (_id, indice, _parte, onProgresso, segnale) => {
      chiamate.push(indice);
      if (indice === 1 && blocca) {
        onProgresso(4);
        seconda.risolvi();
        return inVoloFinoAllInterruzione(segnale);
      }
      return Promise.resolve(null);
    };
    const invio = new InvioAParti({ id: "c1", file: fileDi(30), dimensioneParte: 10, inviaParte, orologio });

    const fermo = invio.avvia();
    await seconda.promessa;
    expect(invio.avanzamento).toMatchObject({ fase: "invio", parte: 1, byteInviati: 14 });
    invio.pausa();

    expect(await fermo).toBe("pausa");
    // I byte della parte interrotta non contano più
    expect(invio.avanzamento).toMatchObject({ fase: "pausa", ricevute: [0], byteInviati: 10, parte: null, byteAlSecondo: null });

    blocca = false;
    expect(await invio.avvia()).toBe("completato");
    expect(chiamate).toEqual([0, 1, 1, 2]);
  });

  it("una parte non riuscita si ritenta da sola tre volte con attese crescenti, poi l'invio si ferma in errore e si riprende a mano", async () => {
    const { orologio, attese } = orologioFinto();
    const inviaParte = vi.fn<InviaParte>().mockRejectedValue(new Error("Connessione interrotta"));
    const invio = new InvioAParti({ id: "c1", file: fileDi(20), dimensioneParte: 10, inviaParte, orologio });

    expect(await invio.avvia()).toBe("errore");
    expect(inviaParte).toHaveBeenCalledTimes(4);
    expect(inviaParte.mock.calls.map(([, indice]) => indice)).toEqual([0, 0, 0, 0]);
    expect(attese).toEqual([1000, 2000, 4000]);
    expect(invio.avanzamento).toMatchObject({ fase: "errore", errore: "Connessione interrotta", ricevute: [] });

    // Riprova: la rete è tornata
    inviaParte.mockResolvedValue(null);
    expect(await invio.avvia()).toBe("completato");
    expect(invio.avanzamento).toMatchObject({ fase: "completato", errore: null, ricevute: [0, 1] });
  });

  it("un nuovo tentativo riuscito prosegue senza fermarsi", async () => {
    const { orologio } = orologioFinto();
    const avanzamenti: AvanzamentoInvio[] = [];
    const inviaParte = vi.fn<InviaParte>().mockRejectedValueOnce(new Error("Errore del server")).mockResolvedValue(null);
    const invio = new InvioAParti({ id: "c1", file: fileDi(20), dimensioneParte: 10, inviaParte, orologio, onAvanzamento: voce => avanzamenti.push(voce) });

    expect(await invio.avvia()).toBe("completato");
    expect(inviaParte.mock.calls.map(([, indice]) => indice)).toEqual([0, 0, 1]);
    expect(avanzamenti.some(voce => voce.tentativo === 1 && voce.errore === "Errore del server")).toBe(true);
  });

  it("un rifiuto del server (4xx, per esempio un caricamento scaduto) non si ritenta", async () => {
    const { orologio, attese } = orologioFinto();
    const inviaParte = vi.fn<InviaParte>().mockRejectedValue(Object.assign(new Error("Caricamento scaduto"), { httpStatus: 410 }));
    const invio = new InvioAParti({ id: "c1", file: fileDi(20), dimensioneParte: 10, inviaParte, orologio });

    expect(await invio.avvia()).toBe("errore");
    expect(inviaParte).toHaveBeenCalledTimes(1);
    expect(attese).toEqual([]);
    expect(invio.avanzamento.errore).toBe("Caricamento scaduto");
  });

  it("ripresa dopo una ricarica della pagina: manda solo le parti che il server non ha", async () => {
    const { orologio } = orologioFinto();
    const inviaParte = vi.fn<InviaParte>().mockResolvedValue(null);
    const invio = new InvioAParti({ id: "c1", file: fileDi(40), dimensioneParte: 10, ricevute: [0, 2], inviaParte, orologio });

    expect(invio.avanzamento).toMatchObject({ byteInviati: 20, percentuale: 50, ricevute: [0, 2] });
    expect(await invio.avvia()).toBe("completato");
    expect(inviaParte.mock.calls.map(([, indice]) => indice)).toEqual([1, 3]);
  });

  it("le parti che il server dice di avere già non si rimandano", async () => {
    const { orologio } = orologioFinto();
    const inviaParte = vi.fn<InviaParte>().mockResolvedValue({ ricevute: [0, 1, 2, 3] });
    const invio = new InvioAParti({ id: "c1", file: fileDi(40), dimensioneParte: 10, inviaParte, orologio });

    expect(await invio.avvia()).toBe("completato");
    expect(inviaParte.mock.calls.map(([, indice]) => indice)).toEqual([0]);
    expect(invio.avanzamento.percentuale).toBe(100);
  });

  it("annullato, l'invio si ferma per sempre: non si riprende", async () => {
    const { orologio } = orologioFinto();
    const prima = segnaposto();
    const inviaParte = vi.fn<InviaParte>((_id, _indice, _parte, _onProgresso, segnale) => {
      prima.risolvi();
      return inVoloFinoAllInterruzione(segnale);
    });
    const invio = new InvioAParti({ id: "c1", file: fileDi(20), dimensioneParte: 10, inviaParte, orologio });

    const fermo = invio.avvia();
    await prima.promessa;
    invio.annulla();

    expect(await fermo).toBe("annullato");
    expect(await invio.avvia()).toBe("annullato");
    expect(inviaParte).toHaveBeenCalledTimes(1);
  });

  it("si può annullare anche un invio in pausa", async () => {
    const { orologio } = orologioFinto();
    const prima = segnaposto();
    const inviaParte = vi.fn<InviaParte>((_id, _indice, _parte, _onProgresso, segnale) => {
      prima.risolvi();
      return inVoloFinoAllInterruzione(segnale);
    });
    const invio = new InvioAParti({ id: "c1", file: fileDi(20), dimensioneParte: 10, inviaParte, orologio });

    const fermo = invio.avvia();
    await prima.promessa;
    invio.pausa();
    expect(await fermo).toBe("pausa");

    invio.annulla();
    expect(invio.avanzamento.fase).toBe("annullato");
    expect(await invio.avvia()).toBe("annullato");
  });
});
