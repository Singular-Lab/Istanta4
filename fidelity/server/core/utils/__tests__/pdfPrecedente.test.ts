import { describe, expect, it } from 'vitest';
import { dettagliCorrezionePdf, pdfPrecedenteDalLog, type VoceCorrezionePdf, voceCorrezionePdf } from '../pdfPrecedente';

const sostituzione: VoceCorrezionePdf = {
  tipo: 'sostituzione',
  idOlimpoPrima: 'vecchio',
  paginePrima: 12,
  idOlimpoDopo: 'nuovo',
  pagineDopo: 16,
  nomeFile: 'volantino-corretto.pdf',
};

const voce = (dettagli: unknown, il = '2026-12-04T10:00:00.000Z') => ({ azione: 'Upload', messaggio: 'x', data_notifica: il, dettagli_aggiuntivi: dettagli });

describe('il PDF di prima nel log del file del kit', () => {
  it('dopo una sostituzione si può rimettere il PDF di prima', () => {
    const logs = [voce(undefined), voce(dettagliCorrezionePdf(sostituzione))];
    expect(pdfPrecedenteDalLog(logs, 'nuovo')).toEqual({ idOlimpo: 'vecchio', pagine: 12, sostituitoIl: '2026-12-04T10:00:00.000Z' });
  });

  it('le voci del Plugin dopo la sostituzione non contano, il PDF attuale sì', () => {
    const logs = [voce(dettagliCorrezionePdf(sostituzione)), voce({ altro: true })];
    expect(pdfPrecedenteDalLog(logs, 'nuovo')?.idOlimpo).toBe('vecchio');
    // Una nuova sincronizzazione ha messo un altro PDF: niente da rimettere
    expect(pdfPrecedenteDalLog(logs, 'dalla-sincronizzazione')).toBeNull();
  });

  it('dopo un ripristino non c\'è più niente da rimettere', () => {
    const ripristino: VoceCorrezionePdf = { ...sostituzione, tipo: 'ripristino', idOlimpoPrima: 'nuovo', idOlimpoDopo: 'vecchio', nomeFile: null };
    const logs = [voce(dettagliCorrezionePdf(sostituzione)), voce(dettagliCorrezionePdf(ripristino))];
    expect(pdfPrecedenteDalLog(logs, 'vecchio')).toBeNull();
  });

  it('senza log, senza voci della correzione o senza PDF attuale: niente', () => {
    expect(pdfPrecedenteDalLog(undefined, 'nuovo')).toBeNull();
    expect(pdfPrecedenteDalLog([voce({})], 'nuovo')).toBeNull();
    expect(pdfPrecedenteDalLog([voce(dettagliCorrezionePdf(sostituzione))], null)).toBeNull();
  });

  it('una voce malformata si ignora', () => {
    expect(voceCorrezionePdf({ correzioneVolantino: { tipo: 'sostituzione', idOlimpoPrima: '', idOlimpoDopo: 'x' } })).toBeNull();
    expect(voceCorrezionePdf({ correzioneVolantino: { tipo: 'altro', idOlimpoPrima: 'a', idOlimpoDopo: 'b' } })).toBeNull();
    expect(voceCorrezionePdf({ correzioneVolantino: { tipo: 'sostituzione', idOlimpoPrima: 'a', idOlimpoDopo: 'b', paginePrima: -3 } })?.paginePrima).toBe(0);
  });
});
