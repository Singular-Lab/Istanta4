// ws-server.ts
import http from 'node:http';
import cluster, { type Worker } from 'cluster';
import type { Duplex } from 'node:stream';
import { Server as IOServer, type Socket } from 'socket.io';
import { WebSocketServer } from 'ws';
import { TIPO_UTENTI } from '../lib/enums';
import config from './core/config/index';
import { log } from './core/logger';
import { sessionMiddleware } from './core/session';
import {
  deviceSocketService,
  type DeviceHeartbeatPayload,
  type DeviceSlideChangePayload,
  type PVSubscribePayload,
} from './core/services/DeviceSocketService.js';
import ephemeralTokenService from './core/services/EphemeralTokenService.js';
import { PluginAnalyticsGatewayService } from './core/services/PluginAnalyticsGatewayService.js';
import type { CanaleWorker } from './core/utils/avvisiFraWorker';
import { campoTesto, gestoreProtetto } from './core/utils/socketSicuro';
import { ROOM_AUTENTICATI, stanzeClient } from './core/utils/socketRooms';
import { gestisciUpgrade } from './core/utils/upgradePlugin';

let io: IOServer | null = null;
let isInitializing = false;
let httpServer: http.Server | null = null;
let pluginWss: WebSocketServer | null = null;

// === MENABO PRESENCE ===

interface MenaboSession {
  idPromo: string;
  divisionId: string | undefined;
  userId: string;
  userName: string;
  userTipo: string;
}

// Map: socketId → session — persiste in-memory finché il processo vive
const menaboSessions = new Map<string, MenaboSession>();

function buildAllPresences(idPromo: string, sessions: Map<string, MenaboSession>): Record<string, MenaboEditor[]> {
  const result: Record<string, MenaboEditor[]> = {};
  for (const [socketId, s] of sessions) {
    if (s.idPromo !== idPromo || !s.divisionId) continue;
    const editors = result[s.divisionId] ?? [];
    editors.push({ socketId, userId: s.userId, userName: s.userName, userTipo: s.userTipo });
    result[s.divisionId] = editors;
  }
  return result;
}

// Invia SEMPRE lo snapshot completo delle presenze a tutta la room (replace totale lato client).
// Si è scelto il broadcast completo al posto degli update incrementali per-divisione: con pochi
// utenti per promo il payload è minimo, e si elimina alla radice la deriva dello stato (un singolo
// update incrementale "saltato" lasciava una presenza fantasma che bloccava l'ingresso in un
// canale/area in realtà libero, finché non si ricaricava la pagina).
function broadcastAllPresences(ioServer: IOServer, idPromo: string, sessions: Map<string, MenaboSession>): void {
  ioServer.to(`menabo-page:${idPromo}`).emit('menabo:all-presences', buildAllPresences(idPromo, sessions));
}

function cleanupMenaboSession(socket: { id: string; leave: (room: string) => void }, ioServer: IOServer, sessions: Map<string, MenaboSession>): void {
  const session = sessions.get(socket.id);
  if (!session) return;
  const { idPromo, divisionId } = session;
  sessions.delete(socket.id);
  socket.leave(`menabo-page:${idPromo}`);
  if (divisionId) broadcastAllPresences(ioServer, idPromo, sessions);
}

// Rimuove eventuali sessioni "zombie" dello stesso utente nella stessa promo, escluso il socket
// corrente. Su riconnessione (frequente in produzione) il socket prende un nuovo `socket.id` mentre
// la vecchia sessione resta nella mappa fino al pingTimeout (~15s): in quel periodo continua a
// occupare la divisione precedente generando un lock fantasma per gli altri utenti. La presenza è
// per-socket ma a livello applicativo un utente = una sola presenza per promo, quindi eviciamo le
// sessioni precedenti subito al re-annuncio invece di aspettare il disconnect.
// ponytail: un'eventuale seconda scheda dello stesso utente perde la presenza server-side finché non
// ri-emette page:join — accettabile per un tool interno dove un utente edita una divisione per volta.
function pruneUserSessions(sessions: Map<string, MenaboSession>, idPromo: string, userId: string, keepSocketId: string): boolean {
  let removed = false;
  for (const [sid, s] of sessions) {
    if (sid === keepSocketId) continue;
    if (s.idPromo === idPromo && s.userId === userId) {
      sessions.delete(sid);
      removed = true;
    }
  }
  return removed;
}

interface MenaboEditor {
  socketId: string;
  userId: string;
  userName: string;
  userTipo: string;
}

type SessionAwareRequest = http.IncomingMessage & {
  session?: Express.Request['session'];
};

function getSocketSession(socket: { request: http.IncomingMessage }): Express.Request['session'] | undefined {
  return (socket.request as SessionAwareRequest).session;
}

function getAuthenticatedMenaboUser(
  socket: { request: http.IncomingMessage },
  announcedUserName?: string,
): { userId: string; userTipo: TIPO_UTENTI; userName: string } | null {
  const session = getSocketSession(socket);
  const userId = session?.id_utente;
  const userTipo = session?.tipo_utente;

  if (!userId || !userTipo) return null;

  const trimmedName = announcedUserName?.trim();
  const fallbackName = session.email?.trim() || `Utente ${userId.slice(0, 8)}`;

  return {
    userId,
    userTipo,
    userName: trimmedName || fallbackName,
  };
}

/**
 * Converte i dati in un Buffer. Se il dato è null/undefined restituisce Buffer vuoto.
 * Oggetti vengono serializzati in JSON; se la serializzazione fallisce si usa Buffer vuoto.
 */
function convertToBuffer(data: any): Buffer {
  if (Buffer.isBuffer(data)) {
    return data;
  }
  if (data === undefined || data === null) {
    log.warn('WebSocket: payload null/undefined ricevuto, restituito Buffer vuoto');
    return Buffer.alloc(0);
  }
  let stringData: string;
  if (typeof data === 'string') {
    stringData = data;
  } else {
    try {
      stringData = JSON.stringify(data);
    } catch (err) {
      log.error('WebSocket: impossibile serializzare payload in JSON, restituito Buffer vuoto', err);
      stringData = '';
    }
  }
  return Buffer.from(stringData);
}

function emitBuffer(io: IOServer, event: string, data: any, room: string = ROOM_AUTENTICATI): void {
  const buffer = convertToBuffer(data);
  io.to(room).emit(event, buffer);
}

/** Messaggio IPC di un worker: chiudere le connessioni in tempo reale di un dispositivo revocato. */
const TIPO_DISCONNESSIONE_DISPOSITIVO = 'device_disconnect';

/** Vero nei worker del cluster in produzione e in test: i socket stanno nel primary. */
const socketNelPrimary = (): boolean => cluster.isWorker && (config.NODE_ENV === 'production' || config.NODE_ENV === 'test');

/** Nel primary: i messaggi IPC dei worker (eventi per i client, metriche del plugin, dispositivi revocati). */
export function gestisciMessaggioDalWorker(worker: Worker, message: unknown): void {
  if (typeof message !== 'object' || message === null) return;
  const messaggio = message as { type?: unknown; event?: unknown; data?: unknown; room?: unknown; requestId?: unknown; deviceId?: unknown };

  if (messaggio.type === 'socket_emit' && io && typeof messaggio.event === 'string') {
    log.debug(`Master: evento IPC ricevuto dal worker ${worker.process.pid}`, { event: messaggio.event });
    emitBuffer(io, messaggio.event, messaggio.data, typeof messaggio.room === 'string' ? messaggio.room : undefined);
  }

  if (messaggio.type === TIPO_DISCONNESSIONE_DISPOSITIVO && typeof messaggio.deviceId === 'string') {
    log.debug(`Master: disconnessione del dispositivo chiesta dal worker ${worker.process.pid}`, { deviceId: messaggio.deviceId });
    deviceSocketService.disconnectDevice(messaggio.deviceId);
  }

  if (messaggio.type === 'analytics_metrics_request' && worker.isConnected()) {
    const gateway = PluginAnalyticsGatewayService.getInstance();
    const metrics = gateway.getMetrics();
    // Con la callback un canale IPC chiuso non diventa un evento 'error' non gestito
    worker.send({
      type: 'analytics_metrics_response',
      requestId: messaggio.requestId,
      data: metrics,
    }, (errore: Error | null) => {
      if (errore) log.warn('Metriche analytics non inviate al worker', { errore: errore.message });
    });
  }
}

export function startWSServer(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (cluster.isWorker && (config.NODE_ENV === 'production' || config.NODE_ENV === 'test')) {
      log.debug(`Worker ${process.pid}: Socket.IO gestito dal master, skip inizializzazione`);
      resolve();
      return;
    }

    if (io) {
      log.debug('Socket.IO già inizializzato, skip');
      resolve();
      return;
    }

    if (isInitializing) {
      log.debug('Socket.IO: inizializzazione già in corso, attendo completamento...');
      const checkInit = setInterval(() => {
        if (io) {
          clearInterval(checkInit);
          log.debug('Socket.IO pronto (attesa completata)');
          resolve();
        } else if (!isInitializing) {
          clearInterval(checkInit);
          reject(new Error('Inizializzazione Socket.IO fallita durante attesa'));
        }
      }, 100);
      return;
    }

    log.info('Avvio inizializzazione Socket.IO...');
    isInitializing = true;

    try {
      httpServer = http.createServer();

      const ioServer = new IOServer(httpServer, {
        cors: {
          origin: [
            'http://localhost:3000',
            'http://192.168.178.197:3000',
            'http://192.168.178.197:4173',
            'http://192.168.178.197:3001',
            config.CLIENT_URL,
            config.OLYMPUS_IP_ADDRESS_CORS,
          ].filter(Boolean),
          methods: ['GET', 'POST'],
          credentials: true,
        },
        transports: ['websocket'],
        // Gli upgrade che non sono di socket.io li chiude gestisciUpgrade: con il valore predefinito
        // engine.io chiuderebbe dopo 1 s anche quelli del plugin ancora in verifica del token
        destroyUpgrade: false,
        pingTimeout: 10000,
        pingInterval: 5000,
        connectionStateRecovery: {
          maxDisconnectionDuration: 30000,
          skipMiddlewares: true,
        },
      });

      io = ioServer;

      const attachSessionToSocketRequest = sessionMiddleware as unknown as (
        req: SessionAwareRequest,
        res: http.ServerResponse,
        next: (err?: unknown) => void,
      ) => void;

      io.engine.use((req, res, next) => {
        attachSessionToSocketRequest(req as SessionAwareRequest, res, next);
      });

      deviceSocketService.initialize(io);

      // Ogni gestore e' protetto (gestoreProtetto): socket.io li chiama in un process.nextTick, e un
      // errore che sfugge diventerebbe un'eccezione non gestita del primary
      io.on('connection', gestoreProtetto('connection', async (socket: Socket) => {
        log.debug(`WS client connesso: ${socket.id}`);

        const tokenDispositivo = socket.handshake.query.deviceToken;
        const deviceToken = typeof tokenDispositivo === 'string' && tokenDispositivo ? tokenDispositivo : undefined;

        if (deviceToken) {
          // === DISPOSITIVO PUNTO VENDITA ===
          const device = await deviceSocketService.authenticateDevice(deviceToken);

          if (!device) {
            socket.emit('device:auth-error', { message: 'Token non valido o dispositivo disattivato' });
            socket.disconnect(true);
            return;
          }
          // Disconnesso mentre si verificava il token: niente stato "collegato" da ripulire poi
          if (!socket.connected) return;

          deviceSocketService.handleDeviceConnect(socket, device);

          socket.on('device:heartbeat', gestoreProtetto('device:heartbeat', (payload: unknown) => {
            deviceSocketService.handleDeviceHeartbeat(socket, payload as DeviceHeartbeatPayload);
          }));

          socket.on('device:slide-change', gestoreProtetto('device:slide-change', (payload: unknown) => {
            deviceSocketService.handleDeviceSlideChange(socket, payload as DeviceSlideChangePayload);
          }));

          socket.on('disconnect', gestoreProtetto('disconnect', (reason: string) => {
            deviceSocketService.handleDeviceDisconnect(socket);
            log.debug(`Device ${socket.id} disconnesso: ${reason}`);
          }));

        } else {
          // === CLIENT UI NORMALE ===
          // Solo con una sessione valida: un socket anonimo riceverebbe le notifiche di tutti.
          const stanze = stanzeClient(getSocketSession(socket));
          if (!stanze) {
            log.debug(`WS client ${socket.id} senza sessione: disconnesso`);
            socket.disconnect(true);
            return;
          }
          void socket.join(stanze);

          // Solo chi puo' gestire i dispositivi del punto vendita (permesso e GDO della sessione)
          socket.on('pv:subscribe', gestoreProtetto('pv:subscribe', (payload: unknown) =>
            deviceSocketService.subscribeToPVAutorizzato(socket, payload as PVSubscribePayload, getSocketSession(socket))));

          socket.on('pv:unsubscribe', gestoreProtetto('pv:unsubscribe', (payload: unknown) => {
            deviceSocketService.unsubscribeFromPV(socket, payload as PVSubscribePayload);
          }));

          // === MENABO PRESENCE ===

          socket.on('menabo:page:join', gestoreProtetto('menabo:page:join', (payload: unknown) => {
            const idPromo = campoTesto(payload, 'idPromo');
            if (!idPromo) {
              log.debug('Menabò presenza: ingresso senza promo, ignorato', { socketId: socket.id });
              return;
            }

            const authenticatedUser = getAuthenticatedMenaboUser(socket, campoTesto(payload, 'userName') ?? undefined);
            if (!authenticatedUser) {
              socket.emit('menabo:auth-error', { message: 'Sessione non valida per il Menabo' });
              log.warn('Menabò presenza rifiutata: sessione socket non autenticata', {
                socketId: socket.id,
                idPromo,
              });
              return;
            }

            const { userId, userName, userTipo } = authenticatedUser;

            const announcedUserId = campoTesto(payload, 'userId');
            if (announcedUserId && announcedUserId !== userId) {
              log.warn('Menabò presenza: userId client non coerente con la sessione, uso valore server', {
                socketId: socket.id,
                idPromo,
                announcedUserId,
                sessionUserId: userId,
              });
            }

            const announcedUserTipo = campoTesto(payload, 'userTipo');
            if (announcedUserTipo && announcedUserTipo !== userTipo) {
              log.warn('Menabò presenza: userTipo client non coerente con la sessione, uso valore server', {
                socketId: socket.id,
                idPromo,
                announcedUserTipo,
                sessionUserTipo: userTipo,
              });
            }

            void socket.join(`menabo-page:${idPromo}`);
            // Evici subito eventuali sessioni zombie dello stesso utente (vecchio socket.id da una
            // riconnessione): altrimenti la divisione precedente resterebbe "occupata" fino al pingTimeout.
            const evictedZombie = pruneUserSessions(menaboSessions, idPromo, userId, socket.id);
            menaboSessions.set(socket.id, { idPromo, divisionId: undefined, userId, userName, userTipo });
            // Se abbiamo rimosso uno zombie va aggiornata tutta la room (il lock fantasma spariva solo
            // per il joiner); altrimenti basta inviare lo snapshot al socket che è appena entrato.
            if (evictedZombie) {
              broadcastAllPresences(ioServer, idPromo, menaboSessions);
            } else {
              socket.emit('menabo:all-presences', buildAllPresences(idPromo, menaboSessions));
            }
            // Nei log l'id dell'utente, non il nome
            log.debug(`Menabò presenza: utente ${userId} entrato nella pagina promo ${idPromo}`);
          }));

          socket.on('menabo:page:leave', gestoreProtetto('menabo:page:leave', () => {
            cleanupMenaboSession(socket, ioServer, menaboSessions);
          }));

          socket.on('menabo:join', gestoreProtetto('menabo:join', (payload: unknown) => {
            const session = menaboSessions.get(socket.id);
            const idPromo = campoTesto(payload, 'idPromo');
            const divisionId = campoTesto(payload, 'divisionId');
            if (!session || !idPromo || !divisionId) return;
            session.divisionId = divisionId;
            broadcastAllPresences(ioServer, idPromo, menaboSessions);
            log.debug(`Menabò presenza: utente ${session.userId} entrato in ${divisionId}`);
          }));

          socket.on('menabo:leave', gestoreProtetto('menabo:leave', () => {
            const session = menaboSessions.get(socket.id);
            if (!session?.divisionId) return;
            const { idPromo } = session;
            session.divisionId = undefined;
            broadcastAllPresences(ioServer, idPromo, menaboSessions);
          }));

          socket.on('menabo:kick', gestoreProtetto('menabo:kick', (payload: unknown) => {
            const kicker = menaboSessions.get(socket.id);
            const kickerAuth = getAuthenticatedMenaboUser(socket);
            if (!kicker || !kickerAuth || kickerAuth.userId !== kicker.userId || kickerAuth.userTipo !== TIPO_UTENTI.SUPERADMIN) {
              return;
            }
            const targetSocketId = campoTesto(payload, 'targetSocketId');
            if (!targetSocketId) return;
            const target = ioServer.sockets.sockets.get(targetSocketId);
            const targetSession = menaboSessions.get(targetSocketId);
            if (!target || !targetSession) return;
            if (targetSession.userTipo === TIPO_UTENTI.SUPERADMIN) return;
            const kickedDivisionId = targetSession.divisionId;
            target.emit('menabo:kicked', { kickedBy: kicker.userName, divisionId: kickedDivisionId });
            targetSession.divisionId = undefined;
            if (kickedDivisionId) broadcastAllPresences(ioServer, targetSession.idPromo, menaboSessions);
            log.debug(`Menabò: utente ${kicker.userId} ha rimosso utente ${targetSession.userId} da ${kickedDivisionId}`);
          }));

          socket.on('disconnect', gestoreProtetto('disconnect', (reason: string) => {
            cleanupMenaboSession(socket, ioServer, menaboSessions);
            log.debug(`WS client ${socket.id} disconnesso: ${reason}`);
          }));
        }
      }));

      // === PLUGIN ANALYTICS WebSocket (raw ws, path: /ws/plugin-events) ===
      pluginWss = new WebSocketServer({ noServer: true });

      pluginWss.on('connection', (ws, request, meta: { slug: string; fpVersion: string }) => {
        const gateway = PluginAnalyticsGatewayService.getInstance();
        gateway.handleConnection(ws, request, meta);
      });

      // Upgrade WebSocket: indirizzo letto senza fidarsi dell'intestazione Host, errori del socket
      // gestiti, canale del plugin solo con token effimero (utils/upgradePlugin.ts)
      httpServer.on('upgrade', (request: http.IncomingMessage, socket: Duplex, head: Buffer) => {
        gestisciUpgrade(request, socket, head, {
          validaToken: (token, origin, browserHash, ip, userAgent) =>
            ephemeralTokenService.validateToken(token, origin, browserHash, ip, userAgent),
          accetta: (richiesta, socketUpgrade, testa, meta) => {
            pluginWss!.handleUpgrade(richiesta, socketUpgrade, testa, (ws) => {
              pluginWss!.emit('connection', ws, richiesta, meta);
            });
          },
        });
      });

      if (cluster.isPrimary) {
        cluster.on('message', gestoreProtetto('message', gestisciMessaggioDalWorker));
      }

      const WS_PORT = config.WS_PORT;

      if (!WS_PORT) {
        throw new Error('WS_PORT non configurata nelle variabili d\'ambiente');
      }

      let inAscolto = false;
      httpServer.listen(WS_PORT, () => {
        inAscolto = true;
        log.info(`WebSocket server in ascolto sulla porta ${WS_PORT}`);
        log.info('Socket.IO inizializzato correttamente');
        isInitializing = false;
        resolve();
      });

      httpServer.on('error', (error: NodeJS.ErrnoException) => {
        // Dopo l'avvio (es. troppi file aperti su un accept) il server resta in piedi: si scrive nel
        // log e basta. Azzerare io qui farebbe fallire tutti i gestori delle connessioni gia' aperte.
        if (inAscolto) {
          log.error('Server WebSocket: errore dopo l\'avvio, il server resta attivo', error, { port: WS_PORT });
          return;
        }
        let reason = error.message || 'Errore sconosciuto';
        if (error.code === 'EADDRINUSE') {
          reason = `Porta ${WS_PORT} già occupata da un altro processo`;
        } else if (error.code === 'EACCES') {
          reason = `Permessi insufficienti per aprire la porta ${WS_PORT}`;
        }

        log.error(`Avvio server WebSocket fallito: ${reason}`, error, { port: WS_PORT });

        io = null;
        httpServer = null;
        isInitializing = false;
        reject(new Error(`Avvio server WebSocket fallito: ${reason}`));
      });

      setTimeout(() => {
        if (isInitializing) {
          log.error('Timeout inizializzazione Socket.IO: nessuna risposta entro 10 secondi', null, { port: WS_PORT });
          io = null;
          httpServer = null;
          isInitializing = false;
          reject(new Error('Timeout inizializzazione Socket.IO (10s)'));
        }
      }, 10000);

    } catch (error) {
      log.error('Errore imprevisto durante il setup di Socket.IO', error instanceof Error ? error : null);
      io = null;
      httpServer = null;
      isInitializing = false;
      reject(error);
    }
  });
}

/**
 * Emette un evento ai client della room indicata: per default i soli utenti
 * autenticati, mai le connessioni anonime ne' i dispositivi punto vendita.
 */
export function emitToClients(event: string, data: any, room: string = ROOM_AUTENTICATI): void {
  if (cluster.isWorker && (config.NODE_ENV === 'production' || config.NODE_ENV === 'test')) {
    if (!process.connected) {
      log.warn('Evento WebSocket non inviato: canale verso il master chiuso', { event });
      return;
    }
    // Con la callback un canale chiuso nel frattempo non diventa un evento 'error' non gestito
    process.send?.({ type: 'socket_emit', event, data, room }, (errore: Error | null) => {
      if (errore) log.warn('Evento WebSocket non inviato al master', { event, errore: errore.message });
    });
    log.debug(`Worker ${process.pid}: evento inviato al master via IPC`, { event });
  } else if (io) {
    emitBuffer(io, event, data, room);
    log.debug('Evento WebSocket emesso direttamente', { event });
  } else {
    log.warn('Impossibile emettere evento WebSocket: Socket.IO non disponibile', { event });
  }
}

/**
 * Chiude le connessioni in tempo reale di un dispositivo revocato (eliminato, disattivato o con il token
 * rigenerato). I socket stanno nel primary: un worker glielo chiede via IPC, il primary o il processo unico
 * dello sviluppo chiude subito. Non lancia: se il messaggio si perde, il dispositivo cade al primo heartbeat.
 */
export function disconnettiDispositivo(
  deviceId: string,
  canale: CanaleWorker = process as unknown as CanaleWorker,
  eWorker: boolean = socketNelPrimary(),
): void {
  if (!eWorker) {
    deviceSocketService.disconnectDevice(deviceId);
    return;
  }
  if (typeof canale.send !== 'function' || !canale.connected) {
    log.warn('Disconnessione del dispositivo non inviata: canale verso il master chiuso', { deviceId });
    return;
  }
  try {
    // Con la callback un canale chiuso nel frattempo non diventa un evento 'error' non gestito
    canale.send({ type: TIPO_DISCONNESSIONE_DISPOSITIVO, deviceId }, (errore: Error | null) => {
      if (errore) log.warn('Disconnessione del dispositivo non inviata al master', { deviceId, errore: errore.message });
    });
  } catch (errore) {
    log.warn('Disconnessione del dispositivo non inviata al master', { deviceId, errore: errore instanceof Error ? errore.message : String(errore) });
  }
}

export function emitBufferToClients(event: string, data: any, room?: string): void {
  emitToClients(event, data, room);
}

export function getIO(): IOServer {
  if (cluster.isWorker && (config.NODE_ENV === 'production' || config.NODE_ENV === 'test')) {
    throw new Error('getIO() non disponibile nei worker. Usa emitToClients() invece.');
  }

  if (!io) {
    throw new Error('Socket.IO non inizializzato. Chiama startWSServer() e attendi il completamento prima di usare getIO()');
  }
  return io;
}

export function isIOInitialized(): boolean {
  return io !== null;
}

/**
 * Allo spegnimento del primary, dopo la chiusura dei worker: salva gli eventi del plugin ancora in
 * memoria e chiude le connessioni del plugin. Non aspetta la chiusura delle altre connessioni.
 */
export async function chiudiCanalePlugin(): Promise<void> {
  await PluginAnalyticsGatewayService.getInstance().shutdown();
}

export async function stopWSServer(): Promise<void> {
  return new Promise((resolve) => {
    if (!io || !httpServer) {
      log.warn('stopWSServer chiamato ma il server WebSocket non è attivo');
      resolve();
      return;
    }

    log.info('Arresto server WebSocket in corso...');

    const gateway = PluginAnalyticsGatewayService.getInstance();
    gateway.shutdown().catch(err =>
      log.error('Errore durante lo shutdown del gateway analytics', err instanceof Error ? err : null)
    );

    if (pluginWss) {
      pluginWss.close();
      pluginWss = null;
    }

    void io.close(() => {
      log.info('Socket.IO chiuso');
    });

    httpServer.close(() => {
      log.info('Server HTTP WebSocket chiuso');
      io = null;
      httpServer = null;
      isInitializing = false;
      resolve();
    });
  });
}
