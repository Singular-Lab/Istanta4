import { describe, expect, it } from 'vitest';
import { catalogoDi } from '../catalogoDatiApi';
import { validaOpzioniChiave as valida } from '../opzioniChiaveApi';
import { creaFonte, datiDiProva } from './catalogoDiProva';

const catalogo = catalogoDi(datiDiProva(creaFonte()));
const validaOpzioniChiave = (grezze: unknown) => valida(grezze, catalogo);

// Come si crea una chiave: scadenza, dati e IP ammessi, limite, prova.

describe('validaOpzioniChiave', () => {
  it('senza opzioni: nome "Chiave", un anno, tutti i dati, nessun limite d\'IP, non di prova', () => {
    expect(validaOpzioniChiave(undefined)).toEqual({ etichetta: 'Chiave', scadenzaGiorni: 365, datiAmmessi: [], ipAmmessi: [], limiteMinuto: null, prova: false });
  });

  it('accetta tutte le opzioni valide e toglie i doppioni', () => {
    const o = validaOpzioniChiave({
      etichetta: '  Sito  ', scadenza_giorni: 90, dati_ammessi: ['elementi', 'elementi', 'dettagli'],
      ip_ammessi: ['203.0.113.10', ' 203.0.113.10 ', '2001:db8::1'], limite_minuto: 300, prova: true,
    });
    expect(o).toEqual({ etichetta: 'Sito', scadenzaGiorni: 90, datiAmmessi: ['elementi', 'dettagli'], ipAmmessi: ['203.0.113.10', '2001:db8::1'], limiteMinuto: 300, prova: true });
  });

  it('una stringa vale come nome (compatibilità)', () => {
    expect(validaOpzioniChiave('x' as unknown).etichetta).toBe('Chiave');
  });

  it('rifiuta scadenze fuori elenco, dati fuori catalogo, IP non validi e limiti fuori misura', () => {
    expect(() => validaOpzioniChiave({ scadenza_giorni: 10 })).toThrow(/30, 90, 180, 365/);
    expect(() => validaOpzioniChiave({ dati_ammessi: ['boh'] })).toThrow(/non è nel catalogo/);
    expect(() => validaOpzioniChiave({ dati_ammessi: 'elementi' })).toThrow(/elenco/);
    expect(() => validaOpzioniChiave({ ip_ammessi: ['999.1.1.1'] })).toThrow(/IP validi/);
    expect(() => validaOpzioniChiave({ ip_ammessi: ['10.0.0.0/8'] })).toThrow(/IP validi/);
    expect(() => validaOpzioniChiave({ limite_minuto: 0 })).toThrow(/da 1 a 6000/);
    expect(() => validaOpzioniChiave({ limite_minuto: 6001 })).toThrow(/da 1 a 6000/);
    expect(() => validaOpzioniChiave({ limite_minuto: 1.5 })).toThrow(/da 1 a 6000/);
  });

  it('i dati ammessi sono quelli del catalogo dell\'installazione: con il catalogo vuoto nessuno', () => {
    expect(valida({ dati_ammessi: ['elementi'] }, catalogo).datiAmmessi).toEqual(['elementi']);
    expect(() => valida({ dati_ammessi: ['elementi'] }, [])).toThrow(/non è nel catalogo/);
    expect(valida(undefined, []).datiAmmessi).toEqual([]);
  });

  it('l\'errore dice quale parametro', () => {
    expect(() => validaOpzioniChiave({ limite_minuto: 0 })).toThrowError(expect.objectContaining({ details: expect.objectContaining({ codice: 'PARAMETRO_NON_VALIDO', parametro: 'limite_minuto' }) }));
  });
});
