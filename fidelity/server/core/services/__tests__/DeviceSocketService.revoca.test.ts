import type { Worker } from 'cluster';
import type { Server as IOServer, Socket } from 'socket.io';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { disconnettiDispositivo, gestisciMessaggioDalWorker } from '../../../ws-server';
import type { DispositivoPuntoVenditaResponseDTO } from '../../dto/PuntoVenditaDTO';
import { DispositivoPuntoVendita } from '../../models/punto_vendita/dispositivi_punto_vendita';
import type { CanaleWorker } from '../../utils/avvisiFraWorker';
import { deviceSocketService } from '../DeviceSocketService';
import { PuntoVenditaService } from '../PuntoVenditaService';

/**
 * Un dispositivo del punto vendita si autentica una volta, all'apertura del socket. Quando viene revocato
 * (eliminato, disattivato, token rigenerato) le sue connessioni si chiudono subito; se l'avviso si perde,
 * lo scollega il primo heartbeat che non lo trova piu' valido.
 */

/** Il socket.io del primary: le stanze emettono e scollegano. */
function ioFinto() {
  const stanze = new Map<string, { emit: ReturnType<typeof vi.fn>; disconnectSockets: ReturnType<typeof vi.fn> }>();
  const io = {
    to: vi.fn((stanza: string) => {
      if (!stanze.has(stanza)) stanze.set(stanza, { emit: vi.fn(), disconnectSockets: vi.fn() });
      return stanze.get(stanza);
    }),
  };
  deviceSocketService.initialize(io as unknown as IOServer);
  return { io, stanza: (nome: string) => stanze.get(nome) };
}

let prossimo = 0;
function dispositivoCollegato(deviceId: string, pvId = 'pv-1') {
  prossimo++;
  const socket = {
    id: `revoca-${prossimo}`,
    handshake: { query: { deviceToken: `token-${deviceId}` } },
    join: vi.fn(),
    leave: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  };
  const dispositivo = { id: deviceId, id_puntivendita: pvId, nome: 'Totem cassa', is_active: true } as unknown as DispositivoPuntoVenditaResponseDTO;
  deviceSocketService.handleDeviceConnect(socket as unknown as Socket, dispositivo);
  socket.emit.mockClear();
  return socket;
}

describe('dispositivo revocato: connessioni chiuse', () => {
  it('il socket del dispositivo entra anche nella sua stanza, per poterlo scollegare', () => {
    ioFinto();
    const socket = dispositivoCollegato('d-stanza');

    expect(socket.join).toHaveBeenCalledWith(['pv:pv-1', 'device:d-stanza']);
  });

  it('disconnectDevice avvisa e chiude ogni socket del dispositivo, toglie lo stato e lo dice al punto vendita', () => {
    const { stanza } = ioFinto();
    const socket = dispositivoCollegato('d-revocato', 'pv-7');

    deviceSocketService.disconnectDevice('d-revocato');

    expect(stanza('device:d-revocato')?.emit).toHaveBeenCalledWith('device:auth-error', expect.objectContaining({ message: expect.any(String) }));
    expect(stanza('device:d-revocato')?.disconnectSockets).toHaveBeenCalledWith(true);
    expect(stanza('pv:pv-7')?.emit).toHaveBeenCalledWith('pv:device-disconnected', expect.objectContaining({ deviceId: 'd-revocato', isConnected: false }));
    expect(deviceSocketService.getDeviceStatusForPV('pv-7')).toEqual([]);
    expect(deviceSocketService.isDeviceSocket(socket.id)).toBe(false);
  });

  it('un dispositivo non collegato: si chiude comunque la sua stanza, senza errori', () => {
    const { stanza } = ioFinto();

    expect(() => deviceSocketService.disconnectDevice('d-mai-visto')).not.toThrow();
    expect(stanza('device:d-mai-visto')?.disconnectSockets).toHaveBeenCalledWith(true);
  });
});

describe('heartbeat di un dispositivo non piu valido', () => {
  it('il socket si chiude e lo stato sparisce', async () => {
    ioFinto();
    vi.spyOn(PuntoVenditaService.prototype, 'deviceHeartbeat').mockResolvedValue(false);
    const socket = dispositivoCollegato('d-disattivato', 'pv-8');

    deviceSocketService.handleDeviceHeartbeat(socket as unknown as Socket, { timestamp: Date.now() });

    await vi.waitFor(() => expect(socket.disconnect).toHaveBeenCalledWith(true));
    expect(socket.emit).toHaveBeenCalledWith('device:auth-error', expect.objectContaining({ message: expect.any(String) }));
    expect(deviceSocketService.getDeviceStatusForPV('pv-8')).toEqual([]);
  });

  it('un errore del database non scollega il dispositivo', async () => {
    ioFinto();
    const heartbeat = vi.spyOn(PuntoVenditaService.prototype, 'deviceHeartbeat').mockRejectedValue(new Error('database non raggiungibile'));
    const socket = dispositivoCollegato('d-db-giu', 'pv-9');

    deviceSocketService.handleDeviceHeartbeat(socket as unknown as Socket, { timestamp: Date.now() });

    await vi.waitFor(() => expect(heartbeat).toHaveBeenCalled());
    await new Promise(resolve => setImmediate(resolve));
    expect(socket.disconnect).not.toHaveBeenCalled();
    expect(deviceSocketService.getDeviceStatusForPV('pv-9')).toHaveLength(1);
  });
});

describe('heartbeat HTTP e del socket: il dispositivo deve essere attivo', () => {
  const service = () => new PuntoVenditaService({} as never);

  it('un dispositivo disattivato non e\' valido e non aggiorna last_seen', async () => {
    const update = vi.fn();
    vi.spyOn(DispositivoPuntoVendita, 'findOne').mockResolvedValue({ is_active_dispositivo: false, update } as never);

    expect(await service().deviceHeartbeat('token-disattivato')).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it('un token sconosciuto non e\' valido', async () => {
    vi.spyOn(DispositivoPuntoVendita, 'findOne').mockResolvedValue(null);

    expect(await service().deviceHeartbeat('token-sconosciuto')).toBe(false);
  });

  it('un dispositivo attivo aggiorna last_seen', async () => {
    const update = vi.fn(async () => undefined);
    vi.spyOn(DispositivoPuntoVendita, 'findOne').mockResolvedValue({ is_active_dispositivo: true, update } as never);

    expect(await service().deviceHeartbeat('token-attivo')).toBe(true);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ last_seen_at_dispositivo: expect.any(Date) }));
  });

  it('un errore del database non dice che il token e\' sbagliato: si propaga', async () => {
    vi.spyOn(DispositivoPuntoVendita, 'findOne').mockRejectedValue(new Error('database non raggiungibile'));

    await expect(service().deviceHeartbeat('token-qualunque')).rejects.toThrow();
  });
});

describe('revoca chiesta da un worker HTTP', () => {
  const worker = { process: { pid: 4321 }, isConnected: () => true, send: vi.fn() } as unknown as Worker;

  it('il worker manda device_disconnect al primary, che chiude le connessioni del dispositivo', () => {
    const chiudi = vi.spyOn(deviceSocketService, 'disconnectDevice').mockImplementation(() => undefined);
    const inviati: unknown[] = [];
    const canale: CanaleWorker = {
      connected: true,
      send: (messaggio, callback) => {
        inviati.push(messaggio);
        // Il primary riceve il messaggio dal suo gestore IPC
        gestisciMessaggioDalWorker(worker, messaggio);
        callback(null);
        return true;
      },
    };

    disconnettiDispositivo('d-da-worker', canale, true);

    expect(inviati).toEqual([{ type: 'device_disconnect', deviceId: 'd-da-worker' }]);
    expect(chiudi).toHaveBeenCalledWith('d-da-worker');
  });

  it('nel primary (o nel processo unico) chiude subito, senza IPC', () => {
    const chiudi = vi.spyOn(deviceSocketService, 'disconnectDevice').mockImplementation(() => undefined);
    const canale: CanaleWorker = { connected: true, send: vi.fn() };

    disconnettiDispositivo('d-nel-primary', canale, false);

    expect(chiudi).toHaveBeenCalledWith('d-nel-primary');
    expect(canale.send).not.toHaveBeenCalled();
  });

  it('con il canale verso il primary chiuso non lancia', () => {
    const chiudi = vi.spyOn(deviceSocketService, 'disconnectDevice').mockImplementation(() => undefined);

    expect(() => disconnettiDispositivo('d-canale-chiuso', { connected: false, send: vi.fn() }, true)).not.toThrow();
    expect(chiudi).not.toHaveBeenCalled();
  });

  it('il primary ignora un device_disconnect senza id', () => {
    const chiudi = vi.spyOn(deviceSocketService, 'disconnectDevice').mockImplementation(() => undefined);

    gestisciMessaggioDalWorker(worker, { type: 'device_disconnect', deviceId: 42 });

    expect(chiudi).not.toHaveBeenCalled();
  });
});
