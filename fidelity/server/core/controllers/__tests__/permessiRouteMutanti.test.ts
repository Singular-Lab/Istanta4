import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

// vi.mock viene spostato in cima al file: la costante deve esserlo anche lei
const passa = vi.hoisted(() => (_req: any, _res: any, next: any) => next());

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: passa,
  integrationAuthMiddleware: passa,
}));

// Nessun permesso: la risposta dice quale permesso la route ha chiesto, o quali quando ne basta uno
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codice: string | string[]) => (_req: any, res: any) => res.status(403).json({ codice }),
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { AnalisiPuntoVenditaController } from '../AnalisiPuntoVenditaController';
import { CorrezioneVolantinoController } from '../CorrezioneVolantinoController';
import { DisplayContextController } from '../DisplayContextController';
import { EdizioneWebController } from '../EdizioneWebController';
import { ImpostazioniGdoController } from '../ImpostazioniGdoController';
import { IstantaController } from '../IstantaController';
import { KitRuntimeController } from '../KitRuntimeController';
import { PromoController } from '../PromoController';
import { PuntoVenditaController } from '../PuntoVenditaController';
import { RegiaController } from '../RegiaController';
import { SitoWebController } from '../SitoWebController';
import { StoriaPuntoVenditaController } from '../StoriaPuntoVenditaController';
import type { IAnalisiPuntoVenditaService } from '../../interfaces/IAnalisiPuntoVenditaService';
import type { IEdizioneWebService } from '../../interfaces/IEdizioneWebService';
import type { IRegiaService } from '../../interfaces/IRegiaService';
import type { ISitoWebService } from '../../interfaces/ISitoWebService';
import type { IStoriaPuntoVenditaService } from '../../interfaces/IStoriaPuntoVenditaService';
import type { IImpostazioniGdoService } from '../../interfaces/IImpostazioniGdoService';
import type { CorrezioneVolantinoService } from '../../services/CorrezioneVolantinoService';
import { TracciatoController } from '../TracciatoController';

function createApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).session = { id_utente: 'u1', tipo_utente: 'GUEST' };
    next();
  });
  new TracciatoController({} as any).registerRoutes(app);
  new PromoController({} as any, {} as any, {} as any).registerRoutes(app);
  new KitRuntimeController({} as any, {} as any).registerRoutes(app);
  new DisplayContextController({} as any).registerRoutes(app);
  new IstantaController({} as any).registerRoutes(app);
  new PuntoVenditaController({} as any, {} as any, {} as any).registerRoutes(app);
  new StoriaPuntoVenditaController({} as IStoriaPuntoVenditaService).registerRoutes(app);
  new AnalisiPuntoVenditaController({} as IAnalisiPuntoVenditaService, {} as IStoriaPuntoVenditaService).registerRoutes(app);
  new ImpostazioniGdoController({} as IImpostazioniGdoService).registerRoutes(app);
  new CorrezioneVolantinoController({} as CorrezioneVolantinoService, vi.fn()).registerRoutes(app);
  new EdizioneWebController({} as IEdizioneWebService).registerRoutes(app);
  new SitoWebController({} as ISitoWebService).registerRoutes(app);
  new RegiaController({} as IRegiaService).registerRoutes(app);
  return app;
}

describe('permessi sulle route che modificano dati', () => {
  const casi: Array<[string, 'get' | 'post' | 'put' | 'patch' | 'delete', string, string | string[]]> = [
    // Solo il Superadmin: caricare i tracciati non basta per eliminarli
    ['cancellazione di un tracciato', 'delete', '/api/tracciati/t1', 'sistema.elimina_tracciati'],
    ['salvataggio del layout del menabo', 'put', '/api/promo/p1/menabo-layout', 'promo.modifica'],
    ['export xlsx del menabo', 'post', '/api/promo/p1/export/xlsx', 'promo.visualizza'],
    ['avvio di una lavorazione (getKitByPromo)', 'put', '/api/getKitByPromo', 'kit_runtime.crea'],
    ['cancellazione dei file di un kit runtime', 'delete', '/api/clearAllFilesKitRuntime/k1/e1', 'kit_runtime.elimina_file'],
    // TASK-2a519749: pilota e tipi di export di un kit maschera, dalla pagina del kit
    ['cambio del pilota di un kit maschera', 'put', '/api/kitMaschera/km1/pilota', 'kit_runtime.cambia_stato'],
    ['tipi di export di un kit maschera', 'put', '/api/kitMaschera/km1/tipiDiExport', 'kit_runtime.cambia_stato'],
    ['tipi di export di un kit avviato', 'put', '/api/kitRuntime/k1/tipiDiExport', 'kit_runtime.cambia_stato'],
    ['creazione di un contesto display', 'post', '/api/display-contexts', 'gdo.gestisci_punti_vendita'],
    ['download dei kit per tipo di export', 'post', '/api/downloadKitsByTipoDiExport', 'file.download'],
    ['import dei punti vendita da Excel', 'post', '/api/ACPV/importaPV', 'gdo.gestisci_punti_vendita'],
    ['annullamento dell\'import dei punti vendita', 'post', '/api/ACPV/importaPV/j1/annulla', 'gdo.gestisci_punti_vendita'],
    ['decisione sulla riga dell\'import in attesa', 'post', '/api/ACPV/importaPV/j1/decisione', 'gdo.gestisci_punti_vendita'],
    ['import degli export del Plugin nella storia dei PV', 'post', '/api/punti-vendita/storia/import-export', 'gdo.gestisci_punti_vendita'],
    ['collegamento a mano di una riga dei volantini a un PV', 'post', '/api/punti-vendita/gestione/righe-non-abbinate/collega', 'gdo.gestisci_punti_vendita'],
    ['annullamento di un collegamento fatto a mano', 'delete', '/api/punti-vendita/gestione/collegamenti-manuali/c1', 'gdo.gestisci_punti_vendita'],
    ['cambio del collegamento di righe dei volantini', 'put', '/api/punti-vendita/gestione/collegamenti/cambia', 'gdo.gestisci_punti_vendita'],
    ['avvio della ricerca delle posizioni delle righe', 'post', '/api/punti-vendita/gestione/posizioni-righe', 'gdo.gestisci_punti_vendita'],
    ['annullamento della ricerca delle posizioni', 'post', '/api/punti-vendita/gestione/posizioni-righe/j1/annulla', 'gdo.gestisci_punti_vendita'],
    ['correzione della posizione di una riga', 'put', '/api/punti-vendita/gestione/posizioni-righe', 'gdo.gestisci_punti_vendita'],
    ['verifica dell\'archivio storico del volantino-analyzer', 'post', '/api/promo/verifica-archivio', 'promo.visualizza'],
    ['creazione in blocco delle promo dell\'archivio', 'post', '/api/promo/archivio', 'promo.crea'],
    ['contesti in blocco delle promo dell\'archivio', 'post', '/api/promo/contesto-importazione/archivio', 'promo.crea'],
    ['rinvio di un tracciato a Istanta', 'post', '/api/tracciati/t1/rimanda-istanta', 'file.upload_tracciato'],
    ['modifica del contesto di un tracciato in attesa', 'put', '/api/tracciati/t1/contesto', 'file.upload_tracciato'],
    ['identita\' della GDO', 'put', '/api/impostazioni-gdo/identita', 'impostazioni.modifica_generali'],
    ['reparti per il marketing della GDO', 'put', '/api/impostazioni-gdo/reparti', 'impostazioni.modifica_generali'],
    ['campi delle referenze della GDO', 'put', '/api/impostazioni-gdo/campi-referenze', 'impostazioni.modifica_generali'],
    ['sito web della GDO', 'put', '/api/impostazioni-gdo/sito-web', 'impostazioni.modifica_generali'],
    ['verifica della configurazione degli insight', 'post', '/api/impostazioni-gdo/insight-volantino/verifica', 'impostazioni.modifica_generali'],
    ['configurazione degli insight della GDO', 'put', '/api/impostazioni-gdo/insight-volantino', 'impostazioni.modifica_generali'],
    ['ritorno alla configurazione degli insight del file', 'delete', '/api/impostazioni-gdo/insight-volantino', 'impostazioni.modifica_generali'],
    // Correzione del volantino: solo il Superadmin, anche per leggere (spec correzione-volantino)
    ['volantino da correggere', 'get', '/api/correzione-volantini/k1', 'sistema.correggi_volantini'],
    ['anteprima della lettura di un box', 'post', '/api/correzione-volantini/k1/referenze/r1/anteprima-lettura', 'sistema.correggi_volantini'],
    ['correzione dei campi di una referenza', 'patch', '/api/correzione-volantini/k1/referenze/r1/campi', 'sistema.correggi_volantini'],
    ['spostamento di un box', 'put', '/api/correzione-volantini/k1/box/r1/geometria', 'sistema.correggi_volantini'],
    ['eliminazione di un box', 'delete', '/api/correzione-volantini/k1/box/r1?versione=v', 'sistema.correggi_volantini'],
    ['box disegnato', 'post', '/api/correzione-volantini/k1/box', 'sistema.correggi_volantini'],
    ['correzione di una riga della lista dei PV', 'patch', '/api/correzione-volantini/k1/righe-pv/r1', 'sistema.correggi_volantini'],
    ['eliminazione di una riga della lista dei PV', 'delete', '/api/correzione-volantini/k1/righe-pv/r1', 'sistema.correggi_volantini'],
    ['riga della lista dei PV aggiunta', 'post', '/api/correzione-volantini/k1/righe-pv', 'sistema.correggi_volantini'],
    ['sostituzione del PDF del volantino', 'post', '/api/correzione-volantini/k1/pdf/sostituisci', 'sistema.correggi_volantini'],
    ['ripristino del PDF precedente', 'post', '/api/correzione-volantini/k1/pdf/ripristina', 'sistema.correggi_volantini'],
    ['ultimo caricamento del PDF', 'get', '/api/correzione-volantini/caricamenti?idKit=k1', 'sistema.correggi_volantini'],
    ['avvio del caricamento del PDF', 'post', '/api/correzione-volantini/caricamenti', 'sistema.correggi_volantini'],
    ['stato del caricamento del PDF', 'get', '/api/correzione-volantini/caricamenti/c1', 'sistema.correggi_volantini'],
    ['parte del PDF', 'post', '/api/correzione-volantini/caricamenti/c1/parti/0', 'sistema.correggi_volantini'],
    ['invio del PDF a Olimpo', 'post', '/api/correzione-volantini/caricamenti/c1/completa', 'sistema.correggi_volantini'],
    // Sito web delle offerte (TASK-3e8eea81)
    ['aggiornamento del sito da un kit', 'post', '/api/edizioni-web/kit/k1/aggiorna', 'kit_runtime.pubblica'],
    ['aggiornamento del sito da piu\' kit', 'post', '/api/edizioni-web/aggiorna', 'kit_runtime.pubblica'],
    ['impostazioni del sito', 'put', '/api/sito-web/impostazioni', 'impostazioni.modifica_generali'],
    ['stile del sito', 'put', '/api/sito-web/stile', 'impostazioni.modifica_generali'],
    ['immagine caricata per il sito', 'post', '/api/sito-web/immagini', ['webpliant.cura_sito', 'impostazioni.modifica_generali']],
    ['indirizzo di un\'insegna e un\'area', 'put', '/api/sito-web/indirizzi/i1', 'impostazioni.modifica_generali'],
    ['volantino sul sito', 'patch', '/api/sito-web/volantini/k1', 'webpliant.cura_sito'],
    ['ritocchi di un volantino', 'put', '/api/sito-web/volantini/k1/ritocchi', 'webpliant.cura_sito'],
    ['bozza della regia', 'put', '/api/regia-web/kit/k1/bozza', 'webpliant.cura_sito'],
    ['pubblicazione della regia', 'post', '/api/regia-web/kit/k1/pubblica', 'webpliant.cura_sito'],
    ['ripristino della regia', 'post', '/api/regia-web/kit/k1/ripristina', 'webpliant.cura_sito'],
    ['prova della regia', 'post', '/api/regia-web/kit/k1/prova', 'webpliant.cura_sito'],
    ['grafica scelta sulla copertina', 'post', '/api/regia-web/kit/k1/grafica', 'webpliant.cura_sito'],
    ['nuova lettura del volantino', 'post', '/api/regia-web/kit/k1/rileggi', 'webpliant.cura_sito'],
    ['annullamento del caricamento del PDF', 'delete', '/api/correzione-volantini/caricamenti/c1', 'sistema.correggi_volantini'],
  ];

  it.each(casi)('%s richiede il permesso giusto', async (_nome, metodo, url, permesso) => {
    const res = await request(createApp())[metodo](url).send({});

    expect(res.status).toBe(403);
    expect(res.body.codice).toEqual(permesso);
  });

  // Prima aperti a ogni utente autenticato: ora ogni funzione ha il suo permesso (spec ruoli-permessi)
  it('i momenti di una promo chiedono promo.gestisci_momenti', async () => {
    const res = await request(createApp()).post('/api/tracciati/momenti').send({ id_promo: 'p1', nome: 'M1' });

    expect(res.status).toBe(403);
    expect(res.body.codice).toBe('promo.gestisci_momenti');
  });
});
