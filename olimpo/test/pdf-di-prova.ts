import * as fs from 'fs';

/** Una pagina di un PDF di prova, scritta a mano: niente dati veri e nessuno strumento per crearla. */
export interface PaginaDiProva {
  /** "x0 y0 x1 y1" in punti, con l'origine in basso a sinistra. */
  media: string;
  crop?: string;
  rotate?: number;
  /** Gli operatori di disegno; il font Helvetica si chiama /F1, la fusione "moltiplica" /Moltiplica. */
  contenuto: string;
}

/** Scrive un PDF minimo e valido con le pagine date. */
export function scriviPdf(percorso: string, pagine: PaginaDiProva[]): string {
  const figlie = pagine.map((_, i) => `${4 + 2 * i} 0 R`);
  const oggetti = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${figlie.join(' ')}] /Count ${pagine.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...pagine.flatMap(({ media, crop, rotate, contenuto }, i) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [${media}]${crop ? ` /CropBox [${crop}]` : ''}${rotate ? ` /Rotate ${rotate}` : ''}` +
        ` /Resources << /Font << /F1 3 0 R >> /ExtGState << /Moltiplica << /Type /ExtGState /BM /Multiply >> >> >> /Contents ${5 + 2 * i} 0 R >>`,
      `<< /Length ${contenuto.length} >>\nstream\n${contenuto}\nendstream`,
    ]),
  ];
  let testo = '%PDF-1.4\n';
  const posizioni = oggetti.map((oggetto, i) => {
    const posizione = testo.length;
    testo += `${i + 1} 0 obj\n${oggetto}\nendobj\n`;
    return posizione;
  });
  const indice = testo.length;
  testo +=
    `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n` +
    posizioni.map((posizione) => `${String(posizione).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${indice}\n%%EOF\n`;
  fs.writeFileSync(percorso, testo, 'latin1');
  return percorso;
}
