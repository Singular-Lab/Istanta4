import { isDeepStrictEqual } from 'node:util';
import type { Transaction } from 'sequelize';
import { CATEGORIA_ATTIVITA, TIPO_ATTIVITA } from '../../../../lib/enums';
import { BusinessError, NotFoundError } from '../../../../lib/errors';
import { nomeKitOTitolo } from '../../../../lib/produzione/nomeKit';
import { confrontaContenuti } from '../../../../lib/sitoWeb/confronto';
import { nomeDelVolantino, PERCORSO_API_EDIZIONI, percorsoVolantino } from '../../../../lib/sitoWeb/percorsi';
import { applicaRitocchi } from '../../../../lib/sitoWeb/ritocchi';
import {
  ETICHETTA_IMPEDIMENTO,
  FORMATO_CONTENUTO,
  type ConfrontoKit,
  type EsitoAggiornamento,
  type EsitoKit,
  type KitDaAggiornare,
  type Ritocco,
  type Semaforo,
  type StatoSitoKit,
} from '../../../../lib/sitoWeb/tipi';
import { emitToClients } from '../../../ws-server';
import { letturaReferenza } from '../../agenzia_lib/lettura-referenza';
import type { IAgenziaLib } from '../../agenzia_lib/types';
import type { IConfigService } from '../../interfaces/IConfigService';
import type {
  EdizioneDelKit,
  EdizioneLetta,
  IEdizioneWebService,
  KitLetto,
  RichiestaEdizione,
  VolantinoLetto,
} from '../../interfaces/IEdizioneWebService';
import { log } from '../../logger';
import { EVENTO_DATI_CAMBIATI, type AvvisoDati } from '../../middleware/cambioDatiRealtime';
import { EdizioniWebRepository, type IEdizioniWebRepository, type KitPerIlSito } from '../../repositories/EdizioniWebRepository';
import type { IImpostazioniGdoRepository } from '../../repositories/ImpostazioniGdoRepository';
import { ritocchiDeiVolantini, trovaIndirizzo, volantiniDelSito } from '../../repositories/SitoPubblicoRepository';
import { ServerUtils } from '../../utils/ServerUtils';
import { roomGdo } from '../../utils/socketRooms';
import { giornoDiRoma } from '../../utils/visibilitaWebpliant';
import { idGdoCliente } from '../configPerGdo';
import { contestoDellaGdo, type ContestoConfig } from '../InsightConfrontiService';
import { attendi, seguiPubblicazione, unaAllaVolta } from './codaPubblicazioni';
import { controlliDelKit } from './controlliDelKit';
import { assicuraIndirizzi } from './indirizziWeb';
import { aperturaDelSito, sitoConfigurato } from './interruttore';
import { improntaDelPdf, offerteWeb, segretoOfferte } from './offerteWeb';
import { statoSulSito } from './statoSulSito';

/**
 * Le edizioni web dei kit volantino: la copia congelata che il sito mostra al posto dei dati vivi. Un
 * kit si legge qui e basta: niente di cio' che lo riguarda si scrive fuori dalle tabelle del sito.
 */

/** Un kit letto adesso, con l'impronta dei dati da cui viene. */
interface Lettura extends VolantinoLetto {
  impronta: string;
}

/** Perche' il kit non puo' andare sul sito, per l'operatore; null se puo'. */
function motivoNonAmmesso(kit: KitPerIlSito): string | null {
  if (!kit.conVolantino) return 'Il kit non è un volantino';
  if (kit.proxy) return 'L\'insegna o l\'area ne raccoglie altre: sul sito vanno i kit delle singole insegne e aree';
  if (kit.promoEliminata) return 'La promozione è stata eliminata';
  if (!kit.attivo) return 'Il kit non è attivo';
  if (!kit.pubblicato) return 'Il kit non è pubblicato';
  if (kit.al < giornoDiRoma(new Date())) return 'La promozione è finita';
  return null;
}

const testoImpedimenti = (semaforo: Semaforo): string | null =>
  semaforo.colore === 'rosso' ? semaforo.impedimenti.map(impedimento => ETICHETTA_IMPEDIMENTO[impedimento]).join('. ') : null;

const nomeDi = ({ formato, insegna, area, titolo }: KitPerIlSito): string => nomeKitOTitolo({ formato, insegna, area, titolo });

const esitoDi = (kit: KitPerIlSito, esito: EsitoAggiornamento, messaggio: string | null = null): EsitoKit =>
  ({ idKit: kit.idKit, nome: nomeDi(kit), esito, messaggio });

const orfaniDi = ({ contenuto, privato }: VolantinoLetto, ritocchi: readonly Ritocco[]): Ritocco[] =>
  applicaRitocchi(contenuto.offerte, privato.chiavi, ritocchi).orfani;

/** Quanto si aspetta fra un tentativo e l'altro dopo una pubblicazione. */
const ATTESE_DOPO_PUBBLICAZIONE_MS = [2_000, 15_000] as const;

export class EdizioneWebService implements IEdizioneWebService {
  constructor(
    // La configurazione degli insight, da cui si leggono reparto e meccanica
    private readonly config: IConfigService,
    // I nomi dei reparti per il marketing
    private readonly impostazioniGdo: IImpostazioniGdoRepository,
    private readonly agenziaLib: IAgenziaLib,
    private readonly repository: IEdizioniWebRepository = new EdizioniWebRepository(),
  ) { }

  async creaEdizione(richiesta: RichiestaEdizione): Promise<EsitoKit | null> {
    // Il sito puo' essere configurato solo per la GDO del cliente: senza, non serve sapere di chi e' il kit
    const idGdo = await idGdoCliente();
    if (!idGdo || !(await sitoConfigurato(idGdo))) return null;
    const kit = await this.trova(richiesta.idKit, idGdo);
    // Alla pubblicazione nessuno guarda il confronto: un prodotto nascosto non deve tornare sul sito da solo
    return kit && this.crea(kit, idGdo, richiesta, richiesta.origine === 'pubblicazione');
  }

  dopoPubblicazione(idKit: string, idUtente: string): Promise<void> {
    return seguiPubblicazione(this.edizioneEAvviso(idKit, idUtente));
  }

  private async edizioneEAvviso(idKit: string, idUtente: string): Promise<void> {
    try {
      if (await this.creataDopoPubblicazione(idKit, idUtente)) await this.avvisaPagineAperte(idKit);
      else await this.segnalaDaAggiornare(idKit);
    } catch (error) {
      log.error(`Sito web: avviso dopo la pubblicazione non inviato per il kit ${idKit}`, error);
    }
  }

  async aggiornaKit(kit: readonly KitDaAggiornare[], idGdo: string, idUtente: string): Promise<EsitoKit[]> {
    if (!(await sitoConfigurato(idGdo))) throw new NotFoundError({ message: 'Il sito web non è attivo.', entityType: 'sito_web', entityId: idGdo });
    const esiti: EsitoKit[] = [];
    for (const { idKit, impronta } of kit) {
      let nome = 'Kit';
      try {
        const trovato = await this.richiesto(idKit, idGdo);
        nome = nomeDi(trovato);
        esiti.push(await this.crea(trovato, idGdo, { idKit, origine: 'aggiornamento', idUtente, improntaVista: impronta }, true));
      } catch (error) {
        log.error(`Edizione del sito web non creata per il kit ${idKit}`, error);
        esiti.push({ idKit, nome, esito: 'errore', messaggio: 'Aggiornamento non riuscito: riprova da questo volantino' });
      }
    }
    return esiti;
  }

  async stato(idKit: string, idGdo: string): Promise<StatoSitoKit> {
    if (!(await sitoConfigurato(idGdo))) return { stato: 'non-configurato' };
    const kit = await this.richiesto(idKit, idGdo);
    const { impronta, privato: { semaforo } } = await this.leggi(kit, idGdo, await this.contesto(idGdo));
    const [edizioni, scelte, sulSito, indirizzo, apreIl] = await Promise.all([
      this.repository.ultime([kit.idKit]),
      this.repository.scelte(kit.idKit),
      volantiniDelSito(idGdo, giornoDiRoma(new Date()), { idKit: kit.idKit }),
      trovaIndirizzo(idGdo, { idCanale: kit.idCanale, idArea: kit.idArea }),
      aperturaDelSito(idGdo),
    ]);
    const edizione = edizioni.get(kit.idKit);
    return {
      stato: statoSulSito({ ritirato: Boolean(scelte?.ritirato_il), edizione, visibile: sulSito.length > 0, impronta }),
      apreIl,
      nonAmmesso: motivoNonAmmesso(kit),
      semaforo,
      edizione: edizione ? { versione: edizione.versione, creataIl: edizione.creataIl } : null,
      href: edizione && indirizzo
        ? percorsoVolantino(indirizzo.percorso, nomeDelVolantino(scelte?.nome_sito ?? null, kit.dal, kit.al), kit.idKit)
        : null,
    };
  }

  async confronto(idKit: string, idGdo: string): Promise<ConfrontoKit> {
    const kit = await this.richiesto(idKit, idGdo);
    const contesto = await this.contesto(idGdo);
    const lettura = await this.leggi(kit, idGdo, contesto);
    const { contenuto, privato: { semaforo }, impronta } = lettura;
    const pronto = semaforo.colore !== 'rosso';
    return {
      idKit: kit.idKit,
      nome: nomeDi(kit),
      impronta,
      nonAmmesso: motivoNonAmmesso(kit),
      semaforo,
      confronto: pronto ? confrontaContenuti((await this.repository.ultima(kit.idKit))?.contenuto ?? null, contenuto) : null,
      orfani: pronto ? orfaniDi(lettura, await this.ritocchi(kit.idKit)) : [],
      gruppo: await this.gruppo(lettura, idGdo, contesto),
    };
  }

  async leggiKit(idKit: string, idGdo: string): Promise<KitLetto> {
    const kit = await this.richiesto(idKit, idGdo);
    const { contenuto, privato } = await this.leggi(kit, idGdo, await this.contesto(idGdo));
    const impedimento = testoImpedimenti(privato.semaforo);
    if (impedimento) throw new BusinessError({ message: impedimento, rule: 'Un volantino con il semaforo rosso non si può mostrare' });
    const { idPromo, idCanale, idArea, idFormato, dal, al } = kit;
    return { idKit: kit.idKit, contenuto, privato, idPromo, idCanale, idArea, idFormato, dal, al };
  }

  async ultimaEdizione(idKit: string, idGdo: string): Promise<EdizioneLetta | null> {
    return this.repository.ultima((await this.richiesto(idKit, idGdo)).idKit);
  }

  async edizioniDeiKit(idKit: readonly string[]): Promise<Map<string, EdizioneDelKit>> {
    const kit = (await this.repository.kit(idKit)).filter(({ gdoArea, gdoCanale }) => gdoArea === gdoCanale);
    const ids = kit.map(({ idKit: id }) => id);
    const [impronte, edizioni] = await Promise.all([this.repository.improntaDeiKit(ids), this.repository.ultime(ids)]);
    return new Map(kit.map(singolo => [singolo.idKit, {
      idGdo: singolo.gdoArea,
      impronta: impronte.get(singolo.idKit) ?? '',
      nonAmmesso: motivoNonAmmesso(singolo),
      edizione: edizioni.get(singolo.idKit) ?? null,
    }]));
  }

  // ─── Dopo la pubblicazione di un kit ──────────────────────────────

  /** False se nessun tentativo e' riuscito. Un volantino fermato da un controllo non e' un errore: non si riprova. */
  private async creataDopoPubblicazione(idKit: string, idUtente: string): Promise<boolean> {
    for (let tentativo = 0; ; tentativo += 1) {
      try {
        await unaAllaVolta(() => this.creaEdizione({ idKit, origine: 'pubblicazione', idUtente }));
        return true;
      } catch (error) {
        const attesa = ATTESE_DOPO_PUBBLICAZIONE_MS.at(tentativo);
        if (attesa === undefined) {
          log.error(`Edizione del sito web non creata per il kit ${idKit}`, error);
          return false;
        }
        log.warn(`Edizione del sito web non creata per il kit ${idKit}: si riprova`, { motivo: String(error) });
        await attendi(attesa);
      }
    }
  }

  /** La risposta alla pubblicazione e' gia' partita: le pagine aperte rileggono lo stato adesso. */
  private async avvisaPagineAperte(idKit: string): Promise<void> {
    const idGdo = await idGdoCliente();
    if (!idGdo || !(await sitoConfigurato(idGdo))) return;
    const avviso: AvvisoDati = { risorsa: PERCORSO_API_EDIZIONI.slice(1), azione: 'modificato', id: idKit, origine: null };
    emitToClients(EVENTO_DATI_CAMBIATI, avviso, roomGdo(idGdo));
  }

  /** Con il sito spento non c'e' niente da aggiornare, nemmeno se a fallire e' stata la lettura dell'interruttore. */
  private async segnalaDaAggiornare(idKit: string): Promise<void> {
    const idGdo = await idGdoCliente();
    if (!idGdo || !(await sitoConfigurato(idGdo))) return;
    const [kit] = await this.repository.kit([idKit]);
    await ServerUtils.CREA_ATTIVITA(null, TIPO_ATTIVITA.RICHIESTA_WEBPLIANT, CATEGORIA_ATTIVITA.PUBBLICAZIONE, {
      idKit, nome: kit ? nomeDi(kit) : null,
    });
  }

  // ─── Parti comuni ─────────────────────────────────────────────────

  /**
   * Il kit, se l'area o il canale sono della GDO: quando lo e' uno solo dei due il semaforo e' rosso, cosi'
   * chi lo apre sa perche' non va sul sito.
   */
  private async trova(idKit: string, idGdo: string): Promise<KitPerIlSito | null> {
    const [kit] = await this.repository.kit([idKit]);
    return kit && [kit.gdoArea, kit.gdoCanale].includes(idGdo) ? kit : null;
  }

  private async richiesto(idKit: string, idGdo: string): Promise<KitPerIlSito> {
    const kit = await this.trova(idKit, idGdo);
    if (!kit) throw new NotFoundError({ message: 'Kit non trovato.', entityType: 'runtime_kit', entityId: idKit });
    return kit;
  }

  /** Senza una configurazione degli insight la GDO ha comunque il sito: vale come vuota. */
  private contesto(idGdo: string): Promise<ContestoConfig> {
    return contestoDellaGdo(this.config, this.impostazioniGdo, idGdo, 'EdizioneWebService');
  }

  private async ritocchi(idKit: string): Promise<Ritocco[]> {
    return (await ritocchiDeiVolantini([idKit])).get(idKit) ?? [];
  }

  /**
   * Il volantino dai dati di adesso. L'impronta si legge per prima: una modifica arrivata nel mezzo fa al
   * massimo comparire "Dati nuovi" per dati gia' presi, mai il silenzio su dati non presi.
   */
  private async leggi(kit: KitPerIlSito, idGdo: string, contesto: ContestoConfig, transaction?: Transaction): Promise<Lettura> {
    const impronta = (await this.repository.improntaDeiKit([kit.idKit], transaction)).get(kit.idKit) ?? '';
    const righe = await this.repository.righe(kit.idKit, transaction);
    const pdf = await this.repository.pdf(kit.idKit, transaction);
    const { box, offerte, chiavi, proporzioni } = offerteWeb({
      righe,
      storico: kit.storico,
      pagine: pdf?.pagine ?? 0,
      periodo: { dal: kit.dal, al: kit.al },
      lettura: letturaReferenza(this.agenziaLib.letturaReferenza),
      contesto,
      agenzia: this.agenziaLib.sitoWeb,
    }, segretoOfferte());
    const idPdf = pdf?.idOlimpoCloud ?? '';
    return {
      idKit: kit.idKit,
      impronta,
      contenuto: { formato: FORMATO_CONTENUTO, insegna: kit.insegna, area: kit.area, improntaPdf: improntaDelPdf(idPdf), proporzioni, offerte },
      privato: {
        idPdf,
        chiavi,
        semaforo: controlliDelKit({ box, offerte, conPdf: pdf !== null, altraGdo: kit.gdoArea !== idGdo || kit.gdoCanale !== idGdo }),
      },
    };
  }

  private async crea(kit: KitPerIlSito, idGdo: string, richiesta: RichiestaEdizione, fermaSeNascostiOrfani: boolean): Promise<EsitoKit> {
    const nonAmmesso = motivoNonAmmesso(kit);
    if (nonAmmesso) return esitoDi(kit, 'non-ammesso', nonAmmesso);

    // Prima della transazione: usano altre connessioni, e il blocco sul kit deve durare poco
    const contesto = await this.contesto(idGdo);
    const ritocchi = fermaSeNascostiOrfani ? await this.ritocchi(kit.idKit) : [];
    await assicuraIndirizzi(idGdo);

    return this.repository.conBlocco(kit.idKit, async transaction => {
      const lettura = await this.leggi(kit, idGdo, contesto, transaction);
      const { impronta, contenuto, privato } = lettura;
      if (richiesta.improntaVista !== undefined && richiesta.improntaVista !== impronta) {
        return esitoDi(kit, 'dati-cambiati', 'I dati sono cambiati, ricarica il confronto');
      }
      const impedimento = testoImpedimenti(privato.semaforo);
      if (impedimento) return esitoDi(kit, 'impedito', impedimento);
      if (orfaniDi(lettura, ritocchi).some(({ tipo }) => tipo === 'nascondi')) {
        return esitoDi(kit, 'nascosti-orfani', 'Un prodotto nascosto non si ritrova e potrebbe tornare sul sito: aggiorna questo volantino da solo');
      }
      await this.repository.salva({
        id_runtime_kit: kit.idKit,
        id_gdo: idGdo,
        id_promo: kit.idPromo,
        id_canale: kit.idCanale,
        id_area: kit.idArea,
        origine: richiesta.origine,
        contenuto,
        privato,
        impronta,
        creata_da: richiesta.idUtente,
      }, transaction);
      return esitoDi(kit, 'aggiornato');
    });
  }

  /** Gli altri kit dello stesso kit maschera che possono andare sul sito, letti uno alla volta. */
  private async gruppo(questo: Lettura, idGdo: string, contesto: ContestoConfig): Promise<ConfrontoKit['gruppo']> {
    const altri = await this.repository.altriDelKitMaschera(questo.idKit);
    const gruppo: ConfrontoKit['gruppo'] = [];
    for (const kit of altri.length > 0 ? await this.repository.kit(altri) : []) {
      if (kit.gdoArea !== idGdo || kit.gdoCanale !== idGdo || motivoNonAmmesso(kit) !== null) continue;
      const lettura = await this.leggi(kit, idGdo, contesto);
      // Ogni kit ha il suo file del PDF, anche quando il materiale e' lo stesso: l'id non dice se e' uguale
      const uguale = lettura.privato.semaforo.colore !== 'rosso'
        && isDeepStrictEqual([lettura.contenuto.proporzioni, lettura.contenuto.offerte], [questo.contenuto.proporzioni, questo.contenuto.offerte]);
      gruppo.push({ idKit: kit.idKit, impronta: lettura.impronta, nome: nomeDi(kit), uguale });
    }
    return gruppo;
  }
}
