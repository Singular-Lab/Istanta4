import type { Socket } from 'socket.io';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Il contesto viene dalla sessione del socket; i permessi dal risolutore, qui finto
const permessi = vi.hoisted(() => ({ concessi: new Set<string>(), puo: vi.fn() }));

vi.mock('../../accessi/contestoAccesso', () => ({
  leggiContestoAccesso: async (req: { session?: { id_utente?: string; tipo_utente?: string; id_gdo?: string } }) =>
    req.session?.id_utente && req.session.tipo_utente
      ? {
        idUtente: req.session.id_utente,
        tipo: req.session.tipo_utente,
        idGdo: req.session.id_gdo ?? null,
        idRuoloGdo: null,
        superadmin: req.session.tipo_utente === 'Superadmin',
      }
      : null,
}));

vi.mock('../../accessi/RisolutoreAccessi', () => ({
  RisolutoreAccessi: {
    get: () => ({
      puo: async (contesto: { superadmin: boolean; idUtente: string }, codice: string) => {
        permessi.puo(contesto.idUtente, codice);
        return contesto.superadmin || permessi.concessi.has(codice);
      },
    }),
  },
}));

import { TIPO_UTENTI } from '../../../../lib/enums';
import { deviceSocketService, type SessioneSocket } from '../DeviceSocketService';
import { PuntoVenditaService } from '../PuntoVenditaService';

/**
 * Lo stato in tempo reale dei dispositivi di un punto vendita (pv:subscribe) lo segue solo chi ne puo'
 * gestire i dispositivi: il permesso delle route dei dispositivi e un punto vendita della GDO della
 * sessione. Il Superadmin sempre. Chi non puo' non entra nella stanza e non riceve niente.
 */

let prossimo = 0;
function socketUi() {
  prossimo++;
  return { id: `ui-${prossimo}`, join: vi.fn(), leave: vi.fn(), emit: vi.fn() };
}

const sessione = (tipo_utente: TIPO_UTENTI, id_gdo?: string) =>
  ({ id_utente: `u-${tipo_utente}`, tipo_utente, id_gdo }) as unknown as SessioneSocket;

async function iscrivi(sessioneSocket: SessioneSocket, pvId = 'pv-della-gdo-a') {
  const socket = socketUi();
  await deviceSocketService.subscribeToPVAutorizzato(socket as unknown as Socket, { pvId }, sessioneSocket);
  return socket;
}

beforeEach(() => {
  permessi.concessi.clear();
  permessi.puo.mockReset();
  vi.spyOn(PuntoVenditaService.prototype, 'gdoDelPuntoVendita').mockImplementation(async (id: string) =>
    (id === 'pv-della-gdo-a' ? 'gdo-a' : id === 'pv-della-gdo-b' ? 'gdo-b' : null));
});

describe('pv:subscribe: solo chi gestisce i dispositivi del punto vendita', () => {
  it('con il permesso e un punto vendita della propria GDO: entra e riceve lo stato attuale', async () => {
    permessi.concessi.add('gdo.gestisci_punti_vendita');

    const socket = await iscrivi(sessione(TIPO_UTENTI.GDO, 'gdo-a'));

    expect(permessi.puo).toHaveBeenCalledWith(`u-${TIPO_UTENTI.GDO}`, 'gdo.gestisci_punti_vendita');
    expect(socket.join).toHaveBeenCalledWith('pv:pv-della-gdo-a');
    expect(socket.emit).toHaveBeenCalledWith('pv:initial-status', expect.any(Array));
  });

  it('un punto vendita di un\'altra GDO: rifiutato, niente stanza e niente stato', async () => {
    permessi.concessi.add('gdo.gestisci_punti_vendita');

    const socket = await iscrivi(sessione(TIPO_UTENTI.GDO, 'gdo-a'), 'pv-della-gdo-b');

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it('senza il permesso: rifiutato anche sulla propria GDO', async () => {
    const socket = await iscrivi(sessione(TIPO_UTENTI.GDO, 'gdo-a'));

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it('un punto vendita che non esiste: rifiutato', async () => {
    permessi.concessi.add('gdo.gestisci_punti_vendita');

    const socket = await iscrivi(sessione(TIPO_UTENTI.GDO, 'gdo-a'), 'pv-inesistente');

    expect(socket.join).not.toHaveBeenCalled();
  });

  it('il Superadmin segue qualunque punto vendita', async () => {
    const socket = await iscrivi(sessione(TIPO_UTENTI.SUPERADMIN), 'pv-della-gdo-b');

    expect(socket.join).toHaveBeenCalledWith('pv:pv-della-gdo-b');
    expect(socket.emit).toHaveBeenCalledWith('pv:initial-status', expect.any(Array));
  });

  it('senza sessione o senza pvId: niente', async () => {
    const senzaSessione = await iscrivi(undefined);
    const senzaPv = socketUi();
    await deviceSocketService.subscribeToPVAutorizzato(senzaPv as unknown as Socket, undefined, sessione(TIPO_UTENTI.SUPERADMIN));

    expect(senzaSessione.join).not.toHaveBeenCalled();
    expect(senzaPv.join).not.toHaveBeenCalled();
  });
});
