import { describe, expect, it, vi } from 'vitest';
import { TIPO_ATTIVITA } from '../../../../lib/enums';
import type { KitLeggibileAttivita, SystemNotification } from '../../../../lib/types';

vi.mock('../../../ws-server', () => ({ emitToClients: vi.fn() }));

import { ServerUtils } from '../ServerUtils';

// Spec interfaccia-operatore "Nome leggibile del kit di lavorazione": il messaggio che compare in tempo
// reale nomina il kit come il pannello delle notifiche, con la promozione e senza il titolo tecnico

const TITOLO = 'VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY';
const messaggio = (tipo: TIPO_ATTIVITA, meta: unknown, kit: KitLeggibileAttivita | null): SystemNotification | null =>
  (ServerUtils as unknown as {
    getMessaggioNotificaAttivita: (tipo: TIPO_ATTIVITA, meta: unknown, nomeUtente: string, kit: KitLeggibileAttivita | null) => SystemNotification | null;
  }).getMessaggioNotificaAttivita(tipo, meta, 'Mario Rossi', kit);

describe('messaggio in tempo reale delle notifiche sui kit', () => {
  it('il kit creato si chiama con promozione, formato, insegna e area', () => {
    const notifica = messaggio(TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_AUTOMATICO, { titolo: TITOLO, tipo: 'MANUALE' },
      { nome: 'Volantino, Superstore Emilia', promo: 'P2620 Natale' });

    expect(notifica).toEqual({
      titolo: 'Kit di lavorazione creato',
      messaggio: 'Mario Rossi ha creato il kit di lavorazione "P2620 Natale, Volantino, Superstore Emilia"',
      tipo: 'success',
    });
    expect(notifica?.messaggio).not.toContain(TITOLO);
  });

  it('senza nomi resta il titolo tecnico, preceduto dalla promozione se c\'e\'', () => {
    expect(messaggio(TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_AUTOMATICO, { titolo: TITOLO }, null)?.messaggio)
      .toBe(`Mario Rossi ha creato il kit di lavorazione "${TITOLO}"`);
    expect(messaggio(TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_MANUALE, { nome_kit: TITOLO, quantita: 2 }, { nome: null, promo: 'P2620 Natale' })?.messaggio)
      .toBe(`Mario Rossi ha creato il kit manuale "P2620 Natale, ${TITOLO}"`);
  });

  it('il kit riesportato dopo essere andato sul sito web dice quale e che cosa manca', () => {
    expect(messaggio(TIPO_ATTIVITA.RICHIESTA_WEBPLIANT, { idKit: 'k1', nome: 'Promo Prova, Volantino, Superstore Emilia' }, null)).toEqual({
      titolo: 'Sito web da aggiornare',
      messaggio: '"Promo Prova, Volantino, Superstore Emilia" ha dati nuovi, non ancora sul sito',
      tipo: 'info',
    });
  });

  it('il file caricato nomina il kit con il nome leggibile', () => {
    expect(messaggio(TIPO_ATTIVITA.UPLOAD_FILE_MANUALE, { titolo: TITOLO }, { nome: 'Volantino, Superstore Emilia', promo: 'P2620 Natale' })?.messaggio)
      .toBe('Mario Rossi ha caricato un file per "P2620 Natale, Volantino, Superstore Emilia"');
  });
});
