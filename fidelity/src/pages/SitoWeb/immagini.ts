/* Immagini composte nel browser, da scaricare: il QR di un indirizzo e l'immagine dei messaggi. */

export const immaginePronta = (src: string): Promise<HTMLImageElement> =>
  new Promise((risolvi, rifiuta) => {
    const immagine = new Image();
    immagine.onload = () => risolvi(immagine);
    immagine.onerror = () => rifiuta(new Error("Immagine non leggibile"));
    // Dal server su un'altra porta (in sviluppo): senza permesso il disegno non si potrebbe più salvare
    if (/^https?:/.test(src)) immagine.crossOrigin = "use-credentials";
    immagine.src = src;
  });

export function telaDi(larghezza: number, altezza: number) {
  const tela = document.createElement("canvas");
  tela.width = larghezza;
  tela.height = altezza;
  const contesto = tela.getContext("2d");
  if (!contesto) throw new Error("Disegno non disponibile");
  return { tela, contesto };
}

export async function pngDi(tela: HTMLCanvasElement): Promise<Blob> {
  const png = await new Promise<Blob | null>(risolvi => tela.toBlob(risolvi, "image/png"));
  if (!png) throw new Error("Immagine non creata");
  return png;
}

export function scaricaPng(png: Blob, nome: string) {
  const indirizzo = URL.createObjectURL(png);
  const collegamento = document.createElement("a");
  collegamento.href = indirizzo;
  collegamento.download = `${nome}.png`;
  collegamento.click();
  URL.revokeObjectURL(indirizzo);
}
