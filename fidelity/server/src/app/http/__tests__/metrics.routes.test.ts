import express, { type Request } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

// Il registro vero controlla PostgreSQL e Redis appena caricato: qui basta sapere se la richiesta arriva
vi.mock('../../../shared/observability/metrics.js', () => ({
  metricsHandler: (_req: Request, res: express.Response) => {
    res.type('text/plain').send('# metriche\n');
  },
}));

import metricsRouter, { eIndirizzoInterno, richiestaDirettaDallaReteInterna } from '../metrics.routes';

/**
 * /metrics risponde solo a Prometheus, che lo legge dal container sulla rete Docker: una richiesta passata da
 * un proxy (nginx) o arrivata da un indirizzo pubblico riceve 404.
 */

function app() {
  const a = express();
  // Come in produzione: req.ip segue il proxy, ma per /metrics conta la connessione
  a.set('trust proxy', 1);
  a.use(metricsRouter);
  return a;
}

const richiesta = (remoteAddress: string | undefined, intestazioni: Record<string, string> = {}) => ({
  get: (nome: string) => intestazioni[nome.toLowerCase()],
  socket: { remoteAddress },
}) as unknown as Request;

describe('/metrics solo dalla rete interna', () => {
  it('diretta da un indirizzo interno (qui loopback): 200 con le metriche', async () => {
    const res = await request(app()).get('/metrics');

    expect(res.status).toBe(200);
    expect(res.text).toContain('# metriche');
  });

  it('passata da un proxy (X-Forwarded-For): 404', async () => {
    const res = await request(app()).get('/metrics').set('X-Forwarded-For', '10.0.0.5');

    expect(res.status).toBe(404);
    expect(res.text).not.toContain('# metriche');
  });

  it('passata da un proxy (X-Real-IP): 404', async () => {
    expect((await request(app()).get('/metrics').set('X-Real-IP', '192.168.1.10')).status).toBe(404);
  });

  it('da un indirizzo pubblico: rifiutata; da uno privato senza proxy: ammessa', () => {
    expect(richiestaDirettaDallaReteInterna(richiesta('203.0.113.7'))).toBe(false);
    expect(richiestaDirettaDallaReteInterna(richiesta('::ffff:203.0.113.7'))).toBe(false);
    expect(richiestaDirettaDallaReteInterna(richiesta(undefined))).toBe(false);
    expect(richiestaDirettaDallaReteInterna(richiesta('172.18.0.4'))).toBe(true);
    expect(richiestaDirettaDallaReteInterna(richiesta('172.18.0.4', { 'x-real-ip': '203.0.113.7' }))).toBe(false);
  });

  it('indirizzi interni: loopback, reti private IPv4 e IPv6, anche nella forma IPv4 su IPv6', () => {
    for (const indirizzo of ['127.0.0.1', '::1', '10.1.2.3', '172.16.0.1', '172.31.255.254', '192.168.1.30', 'fd00::5', '::ffff:10.0.0.7', '::ffff:127.0.0.1']) {
      expect(eIndirizzoInterno(indirizzo), indirizzo).toBe(true);
    }
    for (const indirizzo of ['8.8.8.8', '172.15.255.255', '172.32.0.1', '192.169.0.1', '2001:db8::1', 'fe80::1', '::ffff:8.8.8.8', 'non-un-indirizzo', '']) {
      expect(eIndirizzoInterno(indirizzo), indirizzo).toBe(false);
    }
  });
});
