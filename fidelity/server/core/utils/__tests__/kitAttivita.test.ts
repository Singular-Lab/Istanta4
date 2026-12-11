import { describe, expect, it, vi } from 'vitest';
import { TIPO_ATTIVITA } from '../../../../lib/enums';
import { kitLeggibiliDelleAttivita, riferimentiKit, type LettureNomiKit } from '../kitAttivita';

// Spec interfaccia-operatore "Nome leggibile del kit di lavorazione": le notifiche sui kit leggono i
// nomi dagli id salvati nell'attivita', anche quelle registrate prima della modifica

const PROMO = '11111111-1111-4111-8111-111111111111';
const FORMATO = '22222222-2222-4222-8222-222222222222';
const CANALE = '33333333-3333-4333-8333-333333333333';
const AREA = '44444444-4444-4444-8444-444444444444';
const ALTRA_PROMO = '55555555-5555-4555-8555-555555555555';

const letture = (): LettureNomiKit & Record<keyof LettureNomiKit, ReturnType<typeof vi.fn>> => ({
  promo: vi.fn(async () => new Map([[PROMO, 'P2620 Natale'], [ALTRA_PROMO, 'P2621 Capodanno']])),
  formati: vi.fn(async () => new Map([[FORMATO, 'Volantino']])),
  canali: vi.fn(async () => new Map([[CANALE, 'Superstore']])),
  aree: vi.fn(async () => new Map([[AREA, 'Emilia']])),
});

const creazione = (meta: Record<string, unknown>) => ({ tipo: TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_AUTOMATICO, meta });

describe('kit leggibile delle notifiche', () => {
  it('il kit creato ha il nome con formato, insegna e area e la sua promozione', async () => {
    const [kit] = await kitLeggibiliDelleAttivita([
      creazione({ titolo: 'VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY', idPromo: PROMO, guidIdFormato: FORMATO, guidIdCanale: CANALE, guidIdArea: AREA }),
    ], letture());

    expect(kit).toEqual({ nome: 'Volantino, Superstore Emilia', promo: 'P2620 Natale' });
  });

  it('una sola lettura per tabella con piu\' notifiche, nello stesso ordine; null per le notifiche non sui kit', async () => {
    const nomi = letture();

    const kit = await kitLeggibiliDelleAttivita([
      creazione({ idPromo: PROMO, guidIdFormato: FORMATO, guidIdCanale: CANALE, guidIdArea: AREA }),
      { tipo: TIPO_ATTIVITA.CREAZIONE_UTENTE, meta: { nome: 'Mario' } },
      // Kit manuali: piu' kit in una volta, solo la promozione
      { tipo: TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_MANUALE, meta: { idPromo: ALTRA_PROMO, quantita: 3, nome_kit: 'VOL_X' } },
      // File caricato: il meta e' il kit runtime intero
      { tipo: TIPO_ATTIVITA.UPLOAD_FILE_MANUALE, meta: { idPromo: PROMO, guidFormato: FORMATO, guidCanale: CANALE, guidArea: AREA, titolo: 'VOL_X' } },
    ], nomi);

    expect(kit).toEqual([
      { nome: 'Volantino, Superstore Emilia', promo: 'P2620 Natale' },
      null,
      { nome: null, promo: 'P2621 Capodanno' },
      { nome: 'Volantino, Superstore Emilia', promo: 'P2620 Natale' },
    ]);
    for (const lettura of Object.values(nomi)) expect(lettura).toHaveBeenCalledTimes(1);
    expect(nomi.promo).toHaveBeenCalledWith(expect.arrayContaining([PROMO, ALTRA_PROMO]));
  });

  it('senza notifiche sui kit non legge nulla', async () => {
    const nomi = letture();

    expect(await kitLeggibiliDelleAttivita([{ tipo: TIPO_ATTIVITA.CREAZIONE_UTENTE, meta: {} }], nomi)).toEqual([null]);
    for (const lettura of Object.values(nomi)) expect(lettura).not.toHaveBeenCalled();
  });

  it('id vuoti o non validi non vengono letti; nomi mancanti restano null', async () => {
    const nomi = letture();

    const [kit] = await kitLeggibiliDelleAttivita([
      creazione({ idPromo: 'non-un-uuid', guidIdFormato: '', guidIdCanale: CANALE, guidIdArea: '99999999-9999-4999-8999-999999999999' }),
    ], nomi);

    expect(kit).toEqual({ nome: 'Superstore', promo: null });
    expect(nomi.promo).not.toHaveBeenCalled();
    expect(nomi.formati).not.toHaveBeenCalled();
  });

  it('riferimentiKit: null per meta assente o tipo che non riguarda un kit', () => {
    expect(riferimentiKit(TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_AUTOMATICO, null)).toBeNull();
    expect(riferimentiKit(TIPO_ATTIVITA.IMPORT_TRACCIATO, { idPromo: PROMO })).toBeNull();
  });
});
