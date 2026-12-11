/**
 * DeviceSocketService
 *
 * Gestisce lo stato real-time dei dispositivi punto vendita via WebSocket.
 * Responsabilità:
 * - Autenticazione dispositivi tramite token
 * - Gestione stato in-memory (ping, slide corrente)
 * - Routing eventi tra dispositivi e UI di gestione
 */

import type { Request } from 'express';
import type { Server as IOServer, Socket } from 'socket.io';
import type { CodicePermesso } from '../../../lib/accessi/catalogo';
import { PuntoVenditaService } from './PuntoVenditaService.js';
import { leggiContestoAccesso } from '../accessi/contestoAccesso';
import { RisolutoreAccessi } from '../accessi/RisolutoreAccessi';
import type { DispositivoPuntoVenditaResponseDTO } from '../dto/PuntoVenditaDTO.js';
import { log } from '../logger';
import { campoTesto } from '../utils/socketSicuro';

/* ======================================================
 * TYPES
 * ====================================================== */

export interface DeviceRealtimeState {
  deviceId: string;
  socketId: string;
  pvId: string;
  gdoId: string;
  deviceName: string;
  currentSlideIndex: number;
  totalSlides: number;
  slideName?: string;
  slideUrl?: string;
  lastPingMs: number;
  lastHeartbeat: Date;
  isConnected: boolean;
}

export interface DeviceHeartbeatPayload {
  timestamp: number;
}

export interface DeviceSlideChangePayload {
  slideIndex: number;
  totalSlides: number;
  slideName?: string;
  slideUrl?: string;
}

export interface DeviceAuthSuccessPayload {
  deviceId: string;
  deviceName: string;
  serverTime: number;
}

export interface DeviceHeartbeatAckPayload {
  timestamp: number;
  serverTimestamp: number;
  latencyMs: number;
}

export interface PVDeviceStatusPayload {
  deviceId: string;
  deviceName: string;
  isConnected: boolean;
  latencyMs?: number;
  currentSlideIndex?: number;
  totalSlides?: number;
  slideName?: string;
  slideUrl?: string;
  lastUpdate: number;
}

export interface PVSubscribePayload {
  pvId: string;
}

/* ======================================================
 * SERVICE
 * ====================================================== */

/** Room di ogni socket di un dispositivo: serve a chiuderle tutte quando il dispositivo viene revocato. */
export const roomDispositivo = (deviceId: string) => `device:${deviceId}`;

/** Il permesso delle route dei dispositivi (PuntoVenditaController): lo stesso per seguirne lo stato. */
const PERMESSO_DISPOSITIVI: CodicePermesso = 'gdo.gestisci_punti_vendita';

const MESSAGGIO_REVOCA = 'Token non valido o dispositivo disattivato';

/** La sessione del socket UI, come la attacca ws-server.ts alla richiesta di apertura. */
export type SessioneSocket = Request['session'] | undefined;

/** Un numero finito arrivato da un dispositivo, oppure null. */
function numeroValido(valore: unknown): number | null {
  return typeof valore === 'number' && Number.isFinite(valore) ? valore : null;
}

class DeviceSocketService {
  private io: IOServer | null = null;
  private puntoVenditaService: PuntoVenditaService;

  // In-memory state maps
  private deviceStates: Map<string, DeviceRealtimeState> = new Map();
  private socketToDevice: Map<string, string> = new Map(); // socketId -> deviceId

  constructor() {
    this.puntoVenditaService = new PuntoVenditaService({} as any);
  }

  /**
   * Inizializza il service con l'istanza Socket.IO
   */
  initialize(io: IOServer): void {
    this.io = io;
    log.info('DeviceSocketService inizializzato');
  }

  /**
   * Autentica un dispositivo tramite token
   */
  async authenticateDevice(token: string): Promise<DispositivoPuntoVenditaResponseDTO | null> {
    if (!token) return null;

    try {
      const device = await this.puntoVenditaService.getDispositivoByToken(token);
      if (!device) {
        log.warn('Autenticazione dispositivo fallita: token non valido o non trovato');
        return null;
      }

      if (!device.is_active) {
        log.warn('Autenticazione dispositivo fallita: dispositivo disattivato', { deviceId: device.id, deviceName: device.nome });
        return null;
      }

      return device;
    } catch (error) {
      log.error('Errore durante l\'autenticazione del dispositivo', error instanceof Error ? error : new Error(String(error)));
      return null;
    }
  }

  /**
   * Gestisce la connessione di un dispositivo
   */
  handleDeviceConnect(socket: Socket, device: DispositivoPuntoVenditaResponseDTO): void {
    const pvId = device.id_puntivendita;
    const gdoId = (device.puntoVendita as any)?.id_gdo || '';

    // Crea stato iniziale
    const state: DeviceRealtimeState = {
      deviceId: device.id,
      socketId: socket.id,
      pvId,
      gdoId,
      deviceName: device.nome,
      currentSlideIndex: 0,
      totalSlides: 0,
      lastPingMs: 0,
      lastHeartbeat: new Date(),
      isConnected: true,
    };

    this.deviceStates.set(device.id, state);
    this.socketToDevice.set(socket.id, device.id);

    // Join room del punto vendita e del dispositivo
    void socket.join([`pv:${pvId}`, roomDispositivo(device.id)]);

    // Notifica auth success al dispositivo
    const authPayload: DeviceAuthSuccessPayload = {
      deviceId: device.id,
      deviceName: device.nome,
      serverTime: Date.now(),
    };
    socket.emit('device:auth-success', authPayload);

    // Notifica agli iscritti del PV
    this.emitToPV(pvId, 'pv:device-connected', {
      deviceId: device.id,
      deviceName: device.nome,
      isConnected: true,
      lastUpdate: Date.now(),
    } as PVDeviceStatusPayload);

    log.info('Dispositivo connesso', { deviceName: device.nome, deviceId: device.id, pvId });
  }

  /**
   * Gestisce l'heartbeat da un dispositivo
   */
  handleDeviceHeartbeat(socket: Socket, payload: DeviceHeartbeatPayload | undefined): void {
    const deviceId = this.socketToDevice.get(socket.id);
    if (!deviceId) return;

    const state = this.deviceStates.get(deviceId);
    if (!state) return;

    const serverTimestamp = Date.now();
    // Il dispositivo e' vivo anche se il suo orologio manca o non si legge: latenza 0
    const timestamp = numeroValido(payload?.timestamp) ?? serverTimestamp;
    const latencyMs = Math.max(0, Math.floor((serverTimestamp - timestamp) / 2));

    // Aggiorna stato
    state.lastPingMs = latencyMs;
    state.lastHeartbeat = new Date();

    // Acknowledge al dispositivo
    const ackPayload: DeviceHeartbeatAckPayload = {
      timestamp,
      serverTimestamp,
      latencyMs,
    };
    socket.emit('device:heartbeat-ack', ackPayload);

    // Notifica agli iscritti del PV
    this.emitToPV(state.pvId, 'pv:device-heartbeat', {
      deviceId: state.deviceId,
      deviceName: state.deviceName,
      latencyMs,
      isConnected: true,
      lastUpdate: serverTimestamp,
    } as PVDeviceStatusPayload);

    // Aggiorna anche last_seen_at nel database (fire and forget). Un dispositivo eliminato, disattivato o con
    // il token rigenerato nel frattempo non e' piu' valido: il socket si chiude. Un errore del database no.
    this.puntoVenditaService.deviceHeartbeat(
      this.getTokenFromSocket(socket),
      undefined
    ).then((valido) => {
      if (!valido) this.chiudiSocketRevocato(socket);
    }).catch(() => {});
  }

  /**
   * Chiude le connessioni di un dispositivo revocato (eliminato, disattivato o con il token rigenerato): il
   * socket si autentica solo all'apertura, e senza questo continuerebbe a ricevere gli aggiornamenti. Gira nel
   * primary, dove stanno i socket (ws-server.ts, disconnettiDispositivo).
   */
  disconnectDevice(deviceId: string): void {
    const state = this.deviceStates.get(deviceId);
    if (state) this.notificaDisconnessione(state);
    this.deviceStates.delete(deviceId);
    for (const [socketId, id] of this.socketToDevice) {
      if (id === deviceId) this.socketToDevice.delete(socketId);
    }

    if (this.io) {
      const stanza = this.io.to(roomDispositivo(deviceId));
      stanza.emit('device:auth-error', { message: MESSAGGIO_REVOCA });
      stanza.disconnectSockets(true);
    }
    log.info('Dispositivo revocato: connessioni in tempo reale chiuse', { deviceId });
  }

  /** Il socket di un dispositivo che all'heartbeat non risulta piu' valido. */
  private chiudiSocketRevocato(socket: Socket): void {
    const deviceId = this.socketToDevice.get(socket.id);
    this.handleDeviceDisconnect(socket);
    socket.emit('device:auth-error', { message: MESSAGGIO_REVOCA });
    socket.disconnect(true);
    log.info('Dispositivo non piu valido all\'heartbeat: connessione chiusa', { deviceId });
  }

  /**
   * Gestisce il cambio slide da un dispositivo
   */
  handleDeviceSlideChange(socket: Socket, payload: DeviceSlideChangePayload | undefined): void {
    const deviceId = this.socketToDevice.get(socket.id);
    if (!deviceId) return;

    const state = this.deviceStates.get(deviceId);
    if (!state) return;

    const slideIndex = numeroValido(payload?.slideIndex);
    const totalSlides = numeroValido(payload?.totalSlides);
    if (slideIndex === null || totalSlides === null) {
      log.debug('Cambio slide senza indice o totale validi, ignorato', { deviceId });
      return;
    }
    const slideName = campoTesto(payload, 'slideName', 500) ?? undefined;
    const slideUrl = campoTesto(payload, 'slideUrl', 2000) ?? undefined;

    // Aggiorna stato
    state.currentSlideIndex = slideIndex;
    state.totalSlides = totalSlides;
    state.slideName = slideName;
    state.slideUrl = slideUrl;

    // Notifica agli iscritti del PV
    this.emitToPV(state.pvId, 'pv:device-slide-update', {
      deviceId: state.deviceId,
      deviceName: state.deviceName,
      currentSlideIndex: slideIndex,
      totalSlides,
      slideName,
      slideUrl,
      isConnected: true,
      lastUpdate: Date.now(),
    } as PVDeviceStatusPayload);
  }

  /**
   * Gestisce la disconnessione di un dispositivo
   */
  handleDeviceDisconnect(socket: Socket): void {
    const deviceId = this.socketToDevice.get(socket.id);
    if (!deviceId) return;

    const state = this.deviceStates.get(deviceId);
    if (state) {
      this.notificaDisconnessione(state);
      log.info('Dispositivo disconnesso', { deviceName: state.deviceName, deviceId });
    }

    // Cleanup
    this.deviceStates.delete(deviceId);
    this.socketToDevice.delete(socket.id);
  }

  /** Notifica agli iscritti del PV che il dispositivo non e' piu' collegato. */
  private notificaDisconnessione(state: DeviceRealtimeState): void {
    this.emitToPV(state.pvId, 'pv:device-disconnected', {
      deviceId: state.deviceId,
      deviceName: state.deviceName,
      isConnected: false,
      lastUpdate: Date.now(),
    } as PVDeviceStatusPayload);
  }

  /**
   * Iscrive un socket UI agli aggiornamenti di un punto vendita solo se la sessione ne puo' gestire i
   * dispositivi: il permesso delle route dei dispositivi e un punto vendita della GDO della sessione; il
   * Superadmin sempre. Un rifiuto non riceve niente e finisce solo nel log di debug.
   */
  async subscribeToPVAutorizzato(socket: Socket, payload: PVSubscribePayload | undefined, sessione: SessioneSocket): Promise<void> {
    const pvId = campoTesto(payload, 'pvId');
    if (!pvId) {
      log.debug('Iscrizione a un punto vendita senza pvId, ignorata', { socketId: socket.id });
      return;
    }
    const motivo = await this.motivoRifiutoIscrizione(pvId, sessione);
    if (motivo) {
      log.debug('Iscrizione a un punto vendita rifiutata', { socketId: socket.id, pvId, motivo });
      return;
    }
    this.subscribeToPV(socket, payload);
  }

  /** Perche' la sessione non puo' seguire i dispositivi del punto vendita; null se puo'. */
  private async motivoRifiutoIscrizione(pvId: string, sessione: SessioneSocket): Promise<string | null> {
    // leggiContestoAccesso legge solo la sessione della richiesta
    const contesto = sessione ? await leggiContestoAccesso({ session: sessione } as Request) : null;
    if (!contesto) return 'sessione non valida';
    if (contesto.superadmin) return null;
    if (!(await RisolutoreAccessi.get().puo(contesto, PERMESSO_DISPOSITIVI))) return 'permesso mancante';
    const gdoDelPv = await this.puntoVenditaService.gdoDelPuntoVendita(pvId).catch(() => null);
    if (!gdoDelPv) return 'punto vendita sconosciuto';
    return gdoDelPv === contesto.idGdo ? null : 'punto vendita di un\'altra GDO';
  }

  /**
   * Iscrive un socket UI agli aggiornamenti di un punto vendita, senza controlli: dal canale si passa da
   * subscribeToPVAutorizzato
   */
  subscribeToPV(socket: Socket, payload: PVSubscribePayload | undefined): void {
    const pvId = campoTesto(payload, 'pvId');
    if (!pvId) {
      log.debug('Iscrizione a un punto vendita senza pvId, ignorata', { socketId: socket.id });
      return;
    }
    void socket.join(`pv:${pvId}`);

    // Invia stato corrente di tutti i dispositivi del PV
    const currentStatuses = this.getDeviceStatusForPV(pvId);
    socket.emit('pv:initial-status', currentStatuses);

    log.debug('Socket UI iscritto agli aggiornamenti del punto vendita', { socketId: socket.id, pvId });
  }

  /**
   * Disiscrive un socket UI dagli aggiornamenti di un punto vendita
   */
  unsubscribeFromPV(socket: Socket, payload: PVSubscribePayload | undefined): void {
    const pvId = campoTesto(payload, 'pvId');
    if (!pvId) return;
    void socket.leave(`pv:${pvId}`);
    log.debug('Socket UI disiscritto dagli aggiornamenti del punto vendita', { socketId: socket.id, pvId });
  }

  /**
   * Ottiene lo stato di tutti i dispositivi di un punto vendita
   */
  getDeviceStatusForPV(pvId: string): PVDeviceStatusPayload[] {
    const statuses: PVDeviceStatusPayload[] = [];

    for (const state of this.deviceStates.values()) {
      if (state.pvId === pvId) {
        statuses.push({
          deviceId: state.deviceId,
          deviceName: state.deviceName,
          isConnected: state.isConnected,
          latencyMs: state.lastPingMs,
          currentSlideIndex: state.currentSlideIndex,
          totalSlides: state.totalSlides,
          slideName: state.slideName,
          slideUrl: state.slideUrl,
          lastUpdate: state.lastHeartbeat.getTime(),
        });
      }
    }

    return statuses;
  }

  /**
   * Emette un evento a tutti gli iscritti di un punto vendita
   */
  private emitToPV(pvId: string, event: string, data: unknown): void {
    if (!this.io) return;
    this.io.to(`pv:${pvId}`).emit(event, data);
  }

  /**
   * Estrae il token dal socket (passato come query param)
   */
  private getTokenFromSocket(socket: Socket): string {
    return (socket.handshake.query.deviceToken as string) || '';
  }

  /**
   * Verifica se un socket è un dispositivo autenticato
   */
  isDeviceSocket(socketId: string): boolean {
    return this.socketToDevice.has(socketId);
  }

  /**
   * Ottiene statistiche per debug
   */
  getStats(): { connectedDevices: number; pvRooms: number } {
    const pvRooms = new Set<string>();
    for (const state of this.deviceStates.values()) {
      pvRooms.add(state.pvId);
    }
    return {
      connectedDevices: this.deviceStates.size,
      pvRooms: pvRooms.size,
    };
  }
}

// Singleton instance
export const deviceSocketService = new DeviceSocketService();
