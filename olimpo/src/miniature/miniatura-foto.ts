import * as sharp from 'sharp';

/**
 * La riduzione di getThumbNailOnDemand: in proporzione alla larghezza, all'altezza o al riquadro
 * di entrambe, mai ingrandita, nello stesso formato del file. Senza lati validi l'immagine resta
 * alle sue misure. I conti sono quelli di sempre: cambiarli cambierebbe le misure che ricevono
 * Fidelity, Istanta, Correggo4 e il plugin.
 *
 * sharp legge il file dal percorso: prima si leggeva tutto in memoria con readFileSync, che
 * fermava il processo per tutta la lettura.
 */
export async function riduciFoto(percorso: string, larghezza: number, altezza: number): Promise<Buffer> {
    let image = sharp(percorso);
    const metadata = await image.metadata();
    const origWidth = metadata.width || 0;
    const origHeight = metadata.height || 0;

    if (larghezza > 0 && altezza > 0) {
        // Prima la proporzione sulla larghezza: (origWidth / origHeight) = (larghezza / y)
        const y = (origHeight * larghezza) / origWidth;
        if (y > altezza) {
            // Troppo alta: si riduce sull'altezza, (larghezza / y) = (x / altezza)
            const x = (larghezza * altezza) / y;
            image = image.resize(Math.round(x), altezza, { fit: sharp.fit.inside, withoutEnlargement: true });
        } else {
            image = image.resize(larghezza, Math.round(y), { fit: sharp.fit.inside, withoutEnlargement: true });
        }
    } else if (larghezza > 0) {
        const newHeight = (origHeight * larghezza) / origWidth;
        image = image.resize(larghezza, Math.round(newHeight), { fit: sharp.fit.inside, withoutEnlargement: true });
    } else if (altezza > 0) {
        const newWidth = (origWidth * altezza) / origHeight;
        image = image.resize(Math.round(newWidth), altezza, { fit: sharp.fit.inside, withoutEnlargement: true });
    }

    return image.toBuffer();
}
