import { isIP } from 'node:net';
import { ExternalApiError, NotFoundError } from '../../../../lib/errors';
import { nomeKitOTitolo } from '../../../../lib/produzione/nomeKit';
import {
  baseImmaginiAnteprima,
  indirizzoAssoluto,
  nomeDelVolantino,
  percorsoIndirizzo,
  percorsoNegozio,
  percorsoVolantino,
} from '../../../../lib/sitoWeb/percorsi';
import type { NegozioWeb } from '../../../../lib/sitoWeb/regia/tipi';
import { applicaRitocchi } from '../../../../lib/sitoWeb/ritocchi';
import { stileCompleto } from '../../../../lib/sitoWeb/stile';
import {
  STILE_PREDEFINITO,
  type ChiaviOfferte,
  type FaseSito,
  type ImmagineCaricata,
  type ImpostazioniDaSalvare,
  type ImpostazioniSito,
  type IndirizziSito,
  type ModificaRitocchi,
  type ModificaVolantino,
  type OffertaPubblica,
  type PercorsoDaSalvare,
  type ProdottoRitoccabile,
  type RitocchiVolantino,
  type Ritocco,
  type StatoSito,
  type StileDaSalvare,
  type VolantinoInElenco,
} from '../../../../lib/sitoWeb/tipi';
import {
  problemaImpostazioni,
  problemaModificaVolantino,
  problemaPercorso,
  problemaRitocchi,
  problemaStileDaSalvare,
  problemaUrlPubblico,
} from '../../../../lib/sitoWeb/validatori';
import type { IAgenziaLib } from '../../agenzia_lib/types';
import config from '../../config';
import { inviaFormDataAOlimpo } from '../../http/olimpo';
import type { EdizioneDelKit, IEdizioneWebService, VolantinoLetto } from '../../interfaces/IEdizioneWebService';
import type { FileImmagine, ISitoWebService } from '../../interfaces/ISitoWebService';
import { log } from '../../logger';
import { negoziDelSito } from '../../repositories/NegoziWebRepository';
import { indirizziDelSito, ritocchiDeiVolantini, volantiniDelSito, type VolantinoDelSito } from '../../repositories/SitoPubblicoRepository';
import { type ISitoWebRepository, SitoWebRepository, type ValoriSito, type VolantinoDellaGdo } from '../../repositories/SitoWebRepository';
import { scegliVolantino } from '../../sitoPubblico/sceltaVolantino';
import { giornoDiRoma } from '../../utils/visibilitaWebpliant';
import { idGdoCliente } from '../configPerGdo';
import { assicuraIndirizzi, cambiaPercorso } from './indirizziWeb';
import { sitoConfigurato, sitoInLinea } from './interruttore';
import { idImmagine, richiedi, richiediImmaginiCaricate, richiestaNonValida, versioneSuperata } from './richiesteDelSito';
import { statoSulSito } from './statoSulSito';

/**
 * La gestione del sito delle offerte (pagina Sito web): impostazioni, stile, indirizzi, volantini, ritocchi
 * e punti vendita. Contratto in ISitoWebService, corpi e risposte in lib/sitoWeb/tipi.ts; la regia dei
 * volantini sta in RegiaService.
 *
 * Impostazioni, stile e blocchi di tutte le promozioni stanno nella stessa riga, con una versione sola: chi
 * salva dopo un altro, con i dati di prima, riceve un 409 e non sovrascrive niente.
 */

/** Quello che il sito mostra oggi o mostrera': i volantini, e per ogni insegna e area quello del suo indirizzo. */
interface SulSito {
  idKit: ReadonlySet<string>;
  principali: ReadonlyMap<string, VolantinoDelSito>;
}

const volantinoNonTrovato = (idKit: string) =>
  new NotFoundError({ message: 'Volantino non trovato.', entityType: 'sito_web', entityId: idKit });

/** L'origine dell'installazione, se va bene per un sito pubblico: un indirizzo IP sui QR stampati no. */
function urlProposto(): string | null {
  const { origin, hostname } = new URL(config.CLIENT_URL);
  return isIP(hostname) === 0 && problemaUrlPubblico(origin) === null ? origin : null;
}

// ─── Immagini ───────────────────────────────────────────────────────

/** Il tipo vero di un'immagine, dai primi byte: estensione e tipo dichiarato li sceglie chi carica. */
function tipoImmagine(contenuto: Buffer): { tipo: string; estensione: string } | null {
  const testo = (inizio: number, fine: number): string => contenuto.toString('latin1', inizio, fine);
  if (testo(0, 3) === '\xff\xd8\xff') return { tipo: 'image/jpeg', estensione: '.jpg' };
  if (testo(0, 8) === '\x89PNG\r\n\x1a\n') return { tipo: 'image/png', estensione: '.png' };
  if (testo(0, 4) === 'RIFF' && testo(8, 12) === 'WEBP') return { tipo: 'image/webp', estensione: '.webp' };
  return null;
}

/** Solo i campi del contratto; un corpo accettato puo' anche non avere l'immagine. */
const soloImmagine = (immagine: ImmagineCaricata | null | undefined): ImmagineCaricata | null =>
  (immagine ? { id: immagine.id, guid: immagine.guid } : null);

// ─── Volantini e ritocchi ───────────────────────────────────────────

const statoDi = ({ idKit, ritiratoIl }: VolantinoDellaGdo, { edizione, impronta }: EdizioneDelKit, sulSito: SulSito): StatoSito =>
  statoSulSito({ ritirato: Boolean(ritiratoIl), edizione, visibile: sulSito.idKit.has(idKit), impronta });

const combinazione = ({ idCanale, idArea }: { idCanale: string; idArea: string }): string => `${idCanale}/${idArea}`;

/** I ritocchi rimasti senza prodotto, dalle sole chiavi: applicaRitocchi di un'offerta guarda l'id. */
const orfaniFra = (ritocchi: readonly Ritocco[], chiavi: ChiaviOfferte): Ritocco[] =>
  applicaRitocchi(Object.keys(chiavi).map(id => ({ id }) as OffertaPubblica), chiavi, ritocchi).orfani;

/** I prodotti che accettano ritocchi, nell'ordine del volantino, con i ritocchi che valgono per loro. */
function ritocchiDelVolantino({ idKit, contenuto, privato: { chiavi } }: VolantinoLetto, ritocchi: readonly Ritocco[]): RitocchiVolantino {
  const prodotti = new Map<string, ProdottoRitoccabile>();
  const prodottoConChiave = new Map<string, ProdottoRitoccabile>();
  for (const offerta of contenuto.offerte) {
    const [chiave, ...altre] = chiavi[offerta.id] ?? [];
    if (chiave === undefined) continue;
    const prodotto = prodotti.get(chiave) ?? { chiave, offerte: [], ritocchi: [] };
    prodotto.offerte.push(offerta);
    prodotti.set(chiave, prodotto);
    altre.forEach(altra => prodottoConChiave.set(altra, prodotto));
  }

  const { orfani } = applicaRitocchi(contenuto.offerte, chiavi, ritocchi);
  for (const ritocco of ritocchi) {
    // Non orfano e senza un prodotto suo: vale per l'unico box che contiene quella chiave
    if (!orfani.includes(ritocco)) (prodotti.get(ritocco.chiave) ?? prodottoConChiave.get(ritocco.chiave))?.ritocchi.push(ritocco);
  }
  return { baseImmagini: baseImmaginiAnteprima(idKit, contenuto.improntaPdf), prodotti: [...prodotti.values()], orfani };
}

export class SitoWebService implements ISitoWebService {
  constructor(
    private readonly edizioni: IEdizioneWebService,
    private readonly agenziaLib: IAgenziaLib,
    private readonly repository: ISitoWebRepository = new SitoWebRepository(),
  ) { }

  // ─── Impostazioni e stile ─────────────────────────────────────────

  async impostazioni(idGdo: string): Promise<ImpostazioniSito> {
    const [sito, nomeGdo, cliente, fase] = await Promise.all([
      this.repository.sito(idGdo), this.repository.nomeGdo(idGdo), idGdoCliente(), this.fase(idGdo),
    ]);
    return {
      versione: sito?.versione ?? 0,
      fase,
      conCliente: cliente !== null,
      nomeGdo,
      referente: sito?.referente ?? null,
      dataAvvio: sito?.data_avvio ?? null,
      urlPubblico: sito?.url_pubblico ?? null,
      urlProposto: urlProposto(),
      legale: sito?.legale ?? { ragioneSociale: '', privacy: '', note: '' },
      stile: stileCompleto(sito?.stile, this.agenziaLib.sitoWeb?.stile ?? STILE_PREDEFINITO),
    };
  }

  async salvaImpostazioni(idGdo: string, corpo: unknown, idUtente: string): Promise<ImpostazioniSito> {
    richiedi(problemaImpostazioni(corpo));
    const { versione, referente, dataAvvio, urlPubblico, legale } = corpo as ImpostazioniDaSalvare;
    if (dataAvvio && !(await idGdoCliente())) {
      throw richiestaNonValida('Per impostare la data di avvio manca il cliente: questa installazione non ne ha uno.');
    }
    await this.salva(idGdo, versione, {
      referente: referente?.trim() || null,
      data_avvio: dataAvvio ?? null,
      // La barra finale si puo' scrivere, ma il vincolo in tabella vuole la sola origine
      url_pubblico: urlPubblico ? new URL(urlPubblico).origin : null,
      legale: { ragioneSociale: legale.ragioneSociale.trim(), privacy: legale.privacy, note: legale.note },
    }, idUtente);
    if (dataAvvio) {
      // Le impostazioni sono gia' salvate: gli indirizzi si riprovano al prossimo salvataggio e prima di ogni edizione
      await assicuraIndirizzi(idGdo).catch((errore: unknown) => log.error('Sito web: indirizzi non creati', errore, { idGdo }));
    }
    return this.impostazioni(idGdo);
  }

  async salvaStile(idGdo: string, corpo: unknown, idUtente: string): Promise<ImpostazioniSito> {
    richiedi(problemaStileDaSalvare(corpo));
    const { versione, stile } = corpo as StileDaSalvare;
    const { marchio, testoMarchio, prezzo, fontTitoli, fontTesto, scheda, fascia, accento, motto } = stile;
    const [logo, firma] = [soloImmagine(stile.logo), soloImmagine(stile.firma)];
    await richiediImmaginiCaricate([logo, firma].filter(immagine => immagine !== null));
    await this.salva(idGdo, versione, {
      stile: { marchio, testoMarchio, prezzo, fontTitoli, fontTesto, scheda, fascia, accento, motto: motto.trim(), logo, firma },
    }, idUtente);
    return this.impostazioni(idGdo);
  }

  async caricaImmagine({ contenuto, autorizzazione }: FileImmagine): Promise<ImmagineCaricata> {
    const vero = tipoImmagine(contenuto);
    if (!vero) throw richiestaNonValida("Il file non è un'immagine JPEG, PNG o WebP.");
    const dati = new FormData();
    // Olimpo ricava il formato dall'estensione: vale quella del contenuto
    dati.append('file', new Blob([new Uint8Array(contenuto)], { type: vero.tipo }), `immagine${vero.estensione}`);
    const endpoint = '/foto/uploadFotoWebPliant';
    const { data } = await inviaFormDataAOlimpo<{ record?: { guidId?: string }; error?: string }>(endpoint, dati, await autorizzazione?.());
    const guid = data.record?.guidId;
    if (!guid) {
      throw new ExternalApiError({
        message: "Olimpo non ha caricato l'immagine del sito web", service: 'OLYMPUS', endpoint, cause: new Error(data.error || 'guid assente'),
      });
    }
    return { id: await idImmagine(guid), guid };
  }

  // ─── Indirizzi ────────────────────────────────────────────────────

  async indirizzi(idGdo: string): Promise<IndirizziSito> {
    const [fase, sito, indirizzi, { principali }] = await Promise.all([
      this.fase(idGdo), this.repository.sito(idGdo), indirizziDelSito(idGdo), this.sulSito(idGdo),
    ]);
    return {
      fase,
      indirizzi: indirizzi.map(indirizzo => {
        const { id, idCanale, insegna, idArea, area, percorso } = indirizzo;
        const volantino = principali.get(combinazione(indirizzo));
        return {
          id,
          insegna: { id: idCanale, nome: insegna },
          area: { id: idArea, nome: area },
          percorso,
          url: indirizzoAssoluto(sito?.url_pubblico ?? null, percorsoIndirizzo(percorso)),
          volantino: volantino
            ? { idKit: volantino.idKit, nome: nomeDelVolantino(volantino.nomeSito, volantino.dal, volantino.al), dal: volantino.dal, al: volantino.al }
            : null,
        };
      }),
    };
  }

  async salvaPercorso(idGdo: string, idIndirizzo: string, corpo: unknown): Promise<IndirizziSito> {
    richiedi(problemaPercorso(corpo));
    await cambiaPercorso(idGdo, idIndirizzo, (corpo as PercorsoDaSalvare).percorso);
    return this.indirizzi(idGdo);
  }

  // ─── Volantini e ritocchi ─────────────────────────────────────────

  async volantini(idGdo: string): Promise<VolantinoInElenco[]> {
    const [volantini, sulSito, indirizzi] = await Promise.all([this.volantiniInElenco(idGdo), this.sulSito(idGdo), indirizziDelSito(idGdo)]);
    const percorsi = new Map(indirizzi.map(indirizzo => [combinazione(indirizzo), indirizzo.percorso]));
    const ritocchi = await ritocchiDeiVolantini(volantini.map(({ kit }) => kit.idKit));
    const chiavi = await this.repository.chiaviSulSito([...ritocchi.keys()]);

    return volantini.map(({ kit, edizione }) => {
      const { idKit, titolo, formato, insegna, area, promo, dal, al, nomeSito, inEvidenza, ritiratoIl, motivoRitiro } = kit;
      const percorso = percorsi.get(combinazione(kit));
      const chiaviDelKit = chiavi.get(idKit);
      return {
        idKit,
        nome: nomeKitOTitolo({ formato, insegna, area, titolo }),
        promo,
        dal,
        al,
        stato: statoDi(kit, edizione, sulSito),
        impronta: edizione.impronta,
        principale: sulSito.principali.get(combinazione(kit))?.idKit === idKit,
        nonAmmesso: edizione.nonAmmesso,
        href: edizione.edizione && percorso ? percorsoVolantino(percorso, nomeDelVolantino(nomeSito, dal, al), idKit) : null,
        nomeSito,
        inEvidenza,
        ritiro: ritiratoIl ? { il: ritiratoIl.toISOString(), motivo: motivoRitiro } : null,
        ritocchiOrfani: chiaviDelKit ? orfaniFra(ritocchi.get(idKit) ?? [], chiaviDelKit).length : 0,
      };
    });
  }

  async modificaVolantino(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<VolantinoInElenco> {
    richiedi(problemaModificaVolantino(corpo));
    if ((await this.volantiniInElenco(idGdo, idKit)).length === 0) throw volantinoNonTrovato(idKit);
    const { ritirato, motivo, nomeSito, inEvidenza } = corpo as ModificaVolantino;
    await this.repository.salvaVolantino(idKit, {
      ...(ritirato === true && { ritirato_il: new Date(), ritirato_da: idUtente, motivo_ritiro: motivo?.trim() || null }),
      ...(ritirato === false && { ritirato_il: null, ritirato_da: null, motivo_ritiro: null }),
      ...(nomeSito !== undefined && { nome_sito: nomeSito?.trim() || null }),
      ...(inEvidenza !== undefined && { in_evidenza: inEvidenza }),
    });
    const modificato = (await this.volantini(idGdo)).find(volantino => volantino.idKit === idKit.toLowerCase());
    if (!modificato) throw volantinoNonTrovato(idKit);
    return modificato;
  }

  async ritocchi(idGdo: string, idKit: string): Promise<RitocchiVolantino> {
    return ritocchiDelVolantino(await this.volantinoDaRitoccare(idGdo, idKit), await this.ritocchiSalvati(idKit));
  }

  async salvaRitocchi(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RitocchiVolantino> {
    richiedi(problemaRitocchi(corpo));
    const { salva, togli } = corpo as ModificaRitocchi;
    const volantino = await this.volantinoDaRitoccare(idGdo, idKit);
    // Un ritocco nuovo e' su un prodotto del volantino, uno gia' salvato si puo' correggere dov'e'
    const chiavi = new Set([
      ...Object.values(volantino.privato.chiavi).map(([principale]) => principale),
      ...(await this.ritocchiSalvati(idKit)).map(({ chiave }) => chiave),
    ]);
    if (!salva.every(({ chiave }) => chiavi.has(chiave))) throw richiestaNonValida('Un prodotto non è più nel volantino: ricarica la pagina.');

    await this.repository.salvaRitocchi(idKit, {
      salva: salva.map(({ chiave, tipo, valore }) => ({ chiave, tipo, valore: valore?.trim() ?? null })),
      togli: togli.map(({ chiave, tipo }) => ({ chiave, tipo })),
    }, idUtente);
    return ritocchiDelVolantino(volantino, await this.ritocchiSalvati(idKit));
  }

  // ─── Punti vendita ────────────────────────────────────────────────

  async negozi(idGdo: string): Promise<NegozioWeb[]> {
    const [negozi, sito] = await Promise.all([negoziDelSito(idGdo), this.repository.sito(idGdo)]);
    return negozi.map(({ id, nome, indirizzo, idCanale, insegna, idArea, area }) => {
      const href = percorsoNegozio(id, nome);
      return {
        id, nome, indirizzo, insegna: { id: idCanale, nome: insegna }, area: { id: idArea, nome: area }, href, url: indirizzoAssoluto(sito?.url_pubblico ?? null, href),
      };
    });
  }

  // ─── Parti comuni ─────────────────────────────────────────────────

  private async fase(idGdo: string): Promise<FaseSito> {
    if (await sitoInLinea(idGdo)) return 'in-linea';
    return await sitoConfigurato(idGdo) ? 'programmato' : 'spento';
  }

  private async salva(idGdo: string, versione: number, valori: ValoriSito, idUtente: string): Promise<void> {
    if (!(await this.repository.salvaSito(idGdo, versione, valori, idUtente))) throw versioneSuperata();
  }

  /** I kit che possono andare sul sito e quelli che hanno gia' un'edizione, a promozione non finita. */
  private async volantiniInElenco(idGdo: string, idKit?: string): Promise<Array<{ kit: VolantinoDellaGdo; edizione: EdizioneDelKit }>> {
    const volantini = await this.repository.volantini(idGdo, giornoDiRoma(new Date()), idKit);
    const edizioni = await this.edizioni.edizioniDeiKit(volantini.map(kit => kit.idKit));
    return volantini.flatMap(kit => {
      const edizione = edizioni.get(kit.idKit);
      return edizione && (edizione.edizione || edizione.nonAmmesso === null) ? [{ kit, edizione }] : [];
    });
  }

  /** La stessa scelta del sito pubblico, anche prima della data di avvio: cosi' si vede cosa mostrera'. */
  private async sulSito(idGdo: string): Promise<SulSito> {
    const oggi = giornoDiRoma(new Date());
    const volantini = await volantiniDelSito(idGdo, oggi);
    const offerte = await this.repository.offerteDelleEdizioni(volantini.map(({ idEdizione }) => idEdizione));
    const principali = new Map<string, VolantinoDelSito>();
    for (const indirizzo of new Set(volantini.map(combinazione))) {
      const candidati = volantini
        .filter(volantino => combinazione(volantino) === indirizzo)
        .map(volantino => ({ ...volantino, offerte: offerte.get(volantino.idEdizione) ?? 0 }));
      const { principale } = scegliVolantino(candidati, oggi);
      const scelto = candidati.find(({ idKit }) => idKit === principale);
      if (scelto) principali.set(indirizzo, scelto);
    }
    return { idKit: new Set(volantini.map(({ idKit }) => idKit)), principali };
  }

  /** L'ultima edizione o, per un kit mai andato sul sito, i dati vivi. Un kit di un'altra GDO e' un 404. */
  private async volantinoDaRitoccare(idGdo: string, idKit: string): Promise<VolantinoLetto> {
    return await this.edizioni.ultimaEdizione(idKit, idGdo) ?? this.edizioni.leggiKit(idKit, idGdo);
  }

  private async ritocchiSalvati(idKit: string): Promise<Ritocco[]> {
    return (await ritocchiDeiVolantini([idKit])).get(idKit.toLowerCase()) ?? [];
  }
}
