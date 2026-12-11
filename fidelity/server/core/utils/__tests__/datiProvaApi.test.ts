import { describe, expect, it } from 'vitest';
import { DATI_API_CONADCNO } from '../../agenzia_lib/conadcno/dati-api';
import { EAN_DI_PROVA, SORGENTI_PROVA } from '../datiProvaApi';

// Dati d'esempio delle chiavi di prova: stessa forma dei dati veri, nessun legame con dati reali.

type Riga = Record<string, unknown>;
const storia = DATI_API_CONADCNO.find(d => d.codice === 'storia_referenza')!;
const leggi = (parametri: Record<string, unknown>) => storia.leggi(SORGENTI_PROVA, parametri, 'gdo-qualunque') as Promise<Riga[]>;
const SEMPRE = { dal: null, al: null };

describe('SORGENTI_PROVA', () => {
  it('l\'EAN d\'esempio è in tutti e tre i volantini d\'esempio; un altro EAN in nessuno', async () => {
    expect((await SORGENTI_PROVA.volantini.conEan('gdo-qualunque', EAN_DI_PROVA, SEMPRE)).map(v => v.id)).toEqual(['prova-kit-1', 'prova-kit-2', 'prova-kit-3']);
    expect(await SORGENTI_PROVA.volantini.conEan('gdo-qualunque', '8001234567890', SEMPRE)).toEqual([]);
  });

  it('i volantini rispettano le date', async () => {
    expect((await SORGENTI_PROVA.volantini.conEan('g', EAN_DI_PROVA, { dal: '2026-10-15', al: null })).map(v => v.id)).toEqual(['prova-kit-2', 'prova-kit-3']);
    expect((await SORGENTI_PROVA.volantini.conEan('g', EAN_DI_PROVA, { dal: null, al: '2026-06-30' })).map(v => v.id)).toEqual(['prova-kit-1']);
  });

  it('i box d\'esempio con l\'EAN, con la posizione, per i volantini chiesti; un volantino sconosciuto o un altro EAN non danno niente', async () => {
    const box = await SORGENTI_PROVA.insight.boxConEan(['prova-kit-2', 'sconosciuto'], EAN_DI_PROVA, { idGdo: 'g' });
    expect([...box.keys()]).toEqual(['prova-kit-2']);
    expect(box.get('prova-kit-2')!.map(b => [b.id, b.geometria])).toEqual([['prova-kit-2-box-1', { x: 0.05, y: 0.1, w: 0.4, h: 0.3 }]]);
    expect((await SORGENTI_PROVA.insight.boxConEan(['prova-kit-2'], '8000000000024', { idGdo: 'g' })).get('prova-kit-2')!.map(b => b.geometria))
      .toEqual([{ x: 0.5, y: 0.1, w: 0.4, h: 0.3 }]);
    expect((await SORGENTI_PROVA.insight.boxConEan(['prova-kit-2'], '8001234567890', { idGdo: 'g' })).size).toBe(0);
  });

  it('la miniatura d\'esempio è un WebP in base64, uguale per ogni foto', async () => {
    const miniatura = await SORGENTI_PROVA.immagini.miniatura('prova-foto-1');
    expect(miniatura).toMatch(/^data:image\/webp;base64,/);
    const contenuto = Buffer.from(miniatura!.split(',')[1], 'base64');
    expect([contenuto.subarray(0, 4).toString('latin1'), contenuto.subarray(8, 12).toString('latin1')]).toEqual(['RIFF', 'WEBP']);
  });

  it('il ritaglio d\'esempio è un JPEG in base64, uguale per ogni box; i PDF d\'esempio sono dei tre volantini', async () => {
    const ritaglio = await SORGENTI_PROVA.immagini.ritaglio({ idPdf: 'prova-pdf-1', pagina: 1, riquadro: { x: 0, y: 0, w: 1, h: 1 }, proporzione: null });
    expect(ritaglio).toMatch(/^data:image\/jpeg;base64,/);
    const contenuto = Buffer.from(ritaglio!.split(',')[1], 'base64');
    expect([...contenuto.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect([...(await SORGENTI_PROVA.volantini.pdf(['prova-kit-2', 'sconosciuto']))]).toEqual([['prova-kit-2', { idOlimpo: 'prova-pdf-2', pagine: 4 }]]);
  });

  it('le foto d\'esempio sono finte: la pasta ha la sua nel box, l\'olio di semi solo in un altro volantino', async () => {
    const box = [
      ...(await SORGENTI_PROVA.insight.boxConEan(['prova-kit-1'], EAN_DI_PROVA, { idGdo: 'g' })).get('prova-kit-1')!,
      ...(await SORGENTI_PROVA.insight.boxConEan(['prova-kit-1'], '8000000000024', { idGdo: 'g' })).get('prova-kit-1')!,
    ];
    const prodotti = box.flatMap(b => b.dettaglioProdotti as Riga[]);
    expect(prodotti.map(p => [p.codice, p.foto])).toEqual([
      ['ES-1', '/olimpo/foto/getThumbNailOnDemand?guidId=prova-foto-1&performante=true'],
      ['ES-2', '/olimpo/foto/getThumbNailOnDemand?guidId=prova-foto-2&performante=true'],
      ['ES-3', null],
    ]);
    expect(await SORGENTI_PROVA.volantini.fotoDellEan('g', '8000000000024')).toBe('prova-foto-3');
    expect(await SORGENTI_PROVA.volantini.fotoDellEan('g', '8001234567890')).toBeNull();
  });

  it('il codice dell\'iniziativa viene dal nome della promozione d\'esempio', () => {
    expect(SORGENTI_PROVA.codiceIniziativa('Autunno (esempio)')).toBe('ES01');
    expect(SORGENTI_PROVA.codiceIniziativa('Altro')).toBeNull();
  });

  it('la storia dell\'EAN d\'esempio passa dalla stessa lettura dei dati veri', async () => {
    const righe = await leggi({ ean: EAN_DI_PROVA });
    expect(righe.map(r => [r.volantino && (r.volantino as Riga).id, r.periodo, r.prezzo])).toEqual([
      ['prova-kit-1', 'storico', 0.99], ['prova-kit-2', 'attivi', 0.89], ['prova-kit-3', 'prossimi', 0.79],
    ]);
    expect(righe[1].promozione).toEqual({ id: 'prova-promo-2', nome: 'Autunno (esempio)', codice_iniziativa: 'ES01', valida_dal: '2026-10-01', valida_al: '2026-10-31' });
    // Il ritaglio del box dal PDF d'esempio del suo volantino, e in alternativa la foto della referenza
    expect(righe.map(r => r.immagine)).toEqual(['prova-pdf-1', 'prova-pdf-2', 'prova-pdf-3'].map(pdf =>
      `/olimpo/materiali/getThumbnailMaterialePdfs?id=${pdf}&page=1&ritaglio=0.05%2C0.1%2C0.4%2C0.3&lato=1200`));
    expect(new Set(righe.map(r => r.foto_referenza))).toEqual(new Set(['/olimpo/foto/getThumbNailOnDemand?guidId=prova-foto-1&performante=true']));
    // L'EAN della variante senza foto nel box prende quella d'esempio dello stesso EAN "da un altro volantino"
    const variante = await leggi({ ean: '8000000000024' });
    expect(variante.map(r => [r.pilota, r.foto_referenza])).toEqual(Array(3).fill([false, '/olimpo/foto/getThumbNailOnDemand?guidId=prova-foto-3&performante=true']));
    // Il ritaglio è quello del box doppio della variante, a pagina 2
    expect(variante[0].immagine).toBe('/olimpo/materiali/getThumbnailMaterialePdfs?id=prova-pdf-1&page=2&ritaglio=0.5%2C0.1%2C0.4%2C0.3&lato=1200');
    // La variante ha un prezzo suo, diverso dal box; la pasta, senza uno suo, ha quello del box
    expect(variante.map(r => [r.prezzo_referenza, r.prezzo])).toEqual(Array(3).fill([3.49, 5.99]));
    expect(righe.map(r => r.prezzo_referenza)).toEqual([0.99, 0.89, 0.79]);
    // I campi dell'installazione d'esempio sono quelli della referenza con l'EAN: la pasta, poi la variante, non l'olio davanti
    // Escono al primo livello in snake_case; prezzo resta quello del box, non quello dei dati della variante
    expect(righe.map(r => r.descrizione_uno)).toEqual(Array(3).fill('Pasta di semola (esempio)'));
    expect(variante.map(r => r.descrizione_uno)).toEqual(Array(3).fill('Olio di semi (esempio)'));
    expect(variante[0]).toMatchObject({ ean_referenza: '8000000000024', combinazione_assegnata: 'ESEMPIO_FIDELITY', prezzo: 5.99 });
    expect(variante[0]).not.toHaveProperty('dati_installazione');
  });

  it('i dati sono esplicitamente d\'esempio: nessun nome reale', async () => {
    const testo = JSON.stringify(await leggi({ ean: EAN_DI_PROVA }));
    expect(testo).not.toMatch(/conad|coop|esselunga/i);
    expect(testo).toContain('(esempio)');
  });
});
