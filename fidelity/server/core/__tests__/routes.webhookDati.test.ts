import { afterEach, describe, expect, it, vi } from 'vitest';

const scatenaEvento = vi.hoisted(() => vi.fn());

vi.mock('../di', () => ({
  initializeContainer: vi.fn(async () => undefined),
  container: { get: (tipo: string) => (tipo === 'WebhookService' ? { scatenaEvento } : new Proxy({}, { get: () => vi.fn() })) },
  TYPES: new Proxy({}, { get: (_target, chiave) => String(chiave) }),
}));
vi.mock('../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { risorsaDi } from '../realtime/classificazione';
import { azzeraOsservatoriCambioDati, notificaCambioDati } from '../realtime/osservatoriCambioDati';
import { createControllers } from '../routes';

afterEach(azzeraOsservatoriCambioDati);

describe('webhook DATI_CAMBIATI', () => {
  it('le scritture del sito web delle offerte non arrivano agli altri sistemi, le altre si\'', async () => {
    await createControllers();
    const cambia = (percorso: string) => notificaCambioDati({ idGdo: 'gdo-1', risorsa: risorsaDi(percorso), azione: 'modificato', id: null });

    cambia('/api/sito-web/stile');
    cambia('/api/regia-web/kit/3f2b4c9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f/pubblica');
    cambia('/api/edizioni-web/aggiorna');
    expect(scatenaEvento).not.toHaveBeenCalled();

    cambia('/api/promo/crea');
    expect(scatenaEvento).toHaveBeenCalledExactlyOnceWith({
      evento: 'DATI_CAMBIATI',
      dati: { idGdo: 'gdo-1', risorsa: 'promo', azione: 'modificato', id: null },
      meta: { source: 'api' },
    });
  });
});
