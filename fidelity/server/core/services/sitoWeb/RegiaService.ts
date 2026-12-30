import { isDeepStrictEqual } from 'node:util';
import dayjs from 'dayjs';
import type { Transaction } from 'sequelize';
import { NotFoundError } from '../../../../lib/errors';
import { validitaOfferta } from '../../../../lib/sitoWeb/offerte';
import {
  baseImmaginiAnteprima,
  indirizzoAssoluto,
  percorsoImmaginePagina,
  percorsoImmagineVeste,
  percorsoIndirizzo,
} from '../../../../lib/sitoWeb/percorsi';
import { capitoliDelVolantino, formaDellaPagina } from '../../../../lib/sitoWeb/regia/capitoli';
import { messaggiPronti } from '../../../../lib/sitoWeb/regia/messaggi';
import { blocchiSpostati, limita, offerteDellaPagina, regiaDellArea, ricordaOfferte, soloFissi, soloRegia } from '../../../../lib/sitoWeb/regia/regia';
import type {
  AnteprimaRegia,
  BlocchiFissi,
  Blocco,
  CapitoloAltrove,
  CapitoloDelVolantino,
  ContenutoRegia,
  ElementiCopertina,
  GraficaDaCreare,
  PromoInRegia,
  Regia,
  RegiaAperta,
  RegiaDaSalvare,
  RichiestaAnteprimaRegia,
  SceltaCapitolo,
  VersioniDaPubblicare,
} from '../../../../lib/sitoWeb/regia/tipi';
import { problemaAnteprimaRegia, problemaGrafica, problemaRegiaDaSalvare, problemaVersioniDaPubblicare } from '../../../../lib/sitoWeb/regia/validatori';
import { componiVeste } from '../../../../lib/sitoWeb/regia/veste';
import { applicaRitocchi } from '../../../../lib/sitoWeb/ritocchi';
import { type OffertaRitoccata, STILE_PREDEFINITO } from '../../../../lib/sitoWeb/tipi';
import type { GraficaConosciuta, LetturaVeste } from '../../../../lib/sitoWeb/veste/tipi';
import type { EdizioneDelKit, IEdizioneWebService, KitLetto } from '../../interfaces/IEdizioneWebService';
import type { IRegiaService } from '../../interfaces/IRegiaService';
import type { IVesteService, VesteDelKit, VolantinoConPdf } from '../../interfaces/IVesteService';
import { log } from '../../logger';
import {
  chiaveDellaRegia, type IRegiaWebRepository, RegiaWebRepository, type RegiaInElenco, type StatoRegia, type VolantinoInRegia,
} from '../../repositories/RegiaWebRepository';
import { ritocchiDeiVolantini, trovaIndirizzo, volantiniDelSito } from '../../repositories/SitoPubblicoRepository';
import { type ISitoWebRepository, SitoWebRepository } from '../../repositories/SitoWebRepository';
import { graficheDellaGdo, vestiDeiKit } from '../../repositories/VesteWebRepository';
import { paginaInProva } from '../../sitoPubblico/datiSito';
import { giornoDiRoma } from '../../utils/visibilitaWebpliant';
import { sitoConfigurato } from './interruttore';
import { improntaDelPdf } from './offerteWeb';
import { bloccoSpostato, capitoloSuperato, richiedi, richiediImmaginiCaricate, richiestaNonValida, versioneSuperata } from './richiesteDelSito';
import { statoSulSito } from './statoSulSito';
import { PREFISSO_TESTATA, testateScelte, testiDaConfermare } from './testate';

/**
 * La regia dei volantini (pagina Sito web): cio' che la GDO decide sopra la veste letta dal PDF. Contratto in
 * IRegiaService, corpi e risposte in lib/sitoWeb/regia/tipi.ts. Nessun flusso dei kit passa di qui: un kit
 * pubblicato va sul sito anche se nessuno apre la regia.
 */

/** Quanto resta nella linea del tempo una promozione finita: meno di quanto si conservano le sue immagini. */
const GIORNI_PASSATI = 60;
const primaDi = (giorno: string): string => dayjs(giorno).subtract(GIORNI_PASSATI, 'day').format('YYYY-MM-DD');

const presenti = (elenco: ReadonlyArray<string | null | undefined>): string[] => elenco.filter(voce => typeof voce === 'string');

// ─── Le grafiche citate ─────────────────────────────────────────────

/** I titoli scelti, per tutte le aree e per ognuna. */
const titoliScelti = ({ titolo, aree }: Regia): string[] =>
  [titolo, ...Object.values(aree).map(scelta => scelta.titolo)].flatMap(scelto => (scelto?.tipo === 'grafica' ? [scelto.grafica] : []));

/** Le grafiche riconosciute in una lettura: il titolo e le testate. */
const graficheLette = (lettura: LetturaVeste | undefined): string[] =>
  presenti([lettura?.titolo?.grafica, ...(lettura?.capitoli ?? []).map(({ testata }) => testata?.grafica)]);

interface Volantino {
  veste: VesteDelKit | null;
  /** Il titolo e le testate della lettura. */
  grafiche: GraficaConosciuta[];
  /** Con i ritocchi, senza le nascoste. */
  offerte: OffertaRitoccata[];
}

/** I capitoli del volantino; la forma e' quella delle offerte di oggi (o del giorno piu' vicino), prima della scelta. */
function capitoliDi({ idArea, dal, al }: KitLetto, regia: Regia, { veste, grafiche, offerte }: Volantino) {
  const oggi = giornoDiRoma(new Date());
  const giorno = oggi < dal ? dal : oggi > al ? al : oggi;
  const forma = formaDellaPagina(offerte.filter(offerta => validitaOfferta(offerta, giorno) === 'valida'), { dal, al });
  const lettura = veste?.letta?.lettura ?? null;
  return { forma, capitoli: capitoliDelVolantino({ offerte, lettura, grafiche, forma: regiaDellArea(regia, idArea).forma ?? forma }) };
}

/** Nasconde o limita, ma senza le offerte: se il suo capitolo non c'e', non tiene fuori niente. */
const senzaOfferte = (scelta: SceltaCapitolo | undefined): boolean => scelta !== undefined && limita(scelta) && scelta.offerte.length === 0;

/**
 * Leggendo il volantino i capitoli cambiano: chi ne nasconde uno di prima crederebbe di averlo nascosto. Una
 * scelta gia' salvata cosi' non ferma chi sta salvando altro.
 */
function richiediCapitoli(regia: Regia, capitoli: readonly CapitoloDelVolantino[], salvata: Regia): void {
  const ids = new Set(capitoli.map(({ id }) => id));
  if (Object.entries(regia.capitoli).some(([id, scelta]) => !ids.has(id) && senzaOfferte(scelta) && !senzaOfferte(salvata.capitoli[id]))) throw capitoloSuperato();
}

const nomeSezione = ({ titolo }: Blocco): string => (titolo.trim() ? `La sezione "${titolo.trim()}"` : 'Una sezione senza titolo');

/** I blocchi di tutte le promozioni che stanno in `a` e non in `da`. */
const aggiunti = (da: BlocchiFissi, a: BlocchiFissi): Blocco[] => {
  const prima = new Set(da.blocchi.map(({ blocco }) => blocco.id));
  return a.blocchi.flatMap(({ blocco }) => (prima.has(blocco.id) ? [] : [blocco]));
};

const volantinoConPdf = ({ idKit, contenuto }: KitLetto): VolantinoConPdf => ({ idKit, improntaPdf: contenuto.improntaPdf });

export class RegiaService implements IRegiaService {
  constructor(
    private readonly edizioni: IEdizioneWebService,
    private readonly veste: IVesteService,
    private readonly repository: IRegiaWebRepository = new RegiaWebRepository(),
    private readonly sito: ISitoWebRepository = new SitoWebRepository(),
  ) { }

  // ─── La linea del tempo ───────────────────────────────────────────

  async elenco(idGdo: string): Promise<PromoInRegia[]> {
    const oggi = giornoDiRoma(new Date());
    const volantini = await this.volantiniNelTempo(idGdo, oggi);
    const [regie, vesti, edizioni, sulSito] = await Promise.all([
      this.repository.inElenco(idGdo, volantini.map(({ idPromo }) => idPromo)),
      vestiDeiKit(volantini.flatMap(({ idKit, idPdf }) => (idPdf ? [{ idKit, improntaPdf: improntaDelPdf(idPdf) }] : []))),
      this.edizioni.edizioniDeiKit(volantini.map(({ idKit }) => idKit)),
      volantiniDelSito(idGdo, oggi),
    ]);
    const grafiche = await graficheDellaGdo(idGdo, [
      ...[...regie.values()].flatMap(({ pubblicata }) => titoliScelti(pubblicata)),
      ...presenti([...vesti.values()].map(({ letta }) => letta?.lettura.titolo?.grafica)),
    ]);
    const visibili = new Set(sulSito.map(({ idKit }) => idKit));

    const perRegia = new Map<string, VolantinoInRegia[]>();
    const formati = new Map<string, Set<string>>();
    for (const volantino of volantini) {
      const { idPromo, idCanale, idFormato } = volantino;
      perRegia.set(chiaveDellaRegia(volantino), [...(perRegia.get(chiaveDellaRegia(volantino)) ?? []), volantino]);
      formati.set(`${idPromo}/${idCanale}`, (formati.get(`${idPromo}/${idCanale}`) ?? new Set()).add(idFormato));
    }
    return [...perRegia].map(([chiave, aree]) => {
      const { idPromo, idCanale, insegna, formato, promo, dal, al } = aree[0];
      // Un'area ancora senza PDF non si puo' aprire: la regia si apre dalla prima che lo ha
      const prima = aree.find(({ idPdf }) => idPdf !== null) ?? aree[0];
      const regia = regie.get(chiave);
      return {
        idKit: prima.idKit,
        promo,
        insegna: { id: idCanale, nome: insegna },
        formato: (formati.get(`${idPromo}/${idCanale}`)?.size ?? 0) > 1 ? formato : null,
        dal,
        al,
        ...this.aspetto(prima, regia, vesti.get(prima.idKit), grafiche),
        modificata: regia?.modificata ?? false,
        aree: aree.map(({ idKit, idArea, area, ritirato }) => ({
          idKit,
          area: { id: idArea, nome: area },
          veste: vesti.get(idKit)?.stato ?? 'da-leggere',
          sito: this.statoNelTempo({ idKit, al, ritirato }, edizioni.get(idKit), visibili, oggi),
        })),
      };
    });
  }

  /**
   * A sito spento nessun volantino e' mai stato sul sito, e si guardano anche quelli finiti: gli ultimi, se
   * da tempo non ne escono.
   */
  private async volantiniNelTempo(idGdo: string, oggi: string): Promise<VolantinoInRegia[]> {
    if (await sitoConfigurato(idGdo)) return this.repository.volantini(idGdo, oggi, primaDi(oggi));
    const ultimo = await this.repository.fineUltimoVolantino(idGdo);
    return this.repository.volantini(idGdo, oggi, primaDi(ultimo !== null && ultimo < oggi ? ultimo : oggi), true);
  }

  /** Come si presenta nella linea del tempo: la stessa veste del sito, con la regia pubblicata. */
  private aspetto(
    { idKit, idArea, idPdf }: VolantinoInRegia, regia: RegiaInElenco | undefined, veste: VesteDelKit | undefined, grafiche: readonly GraficaConosciuta[]
  ): Pick<PromoInRegia, 'copertina' | 'titolo' | 'tinta'> {
    if (idPdf === null) return { copertina: null, titolo: null, tinta: null };
    const base = baseImmaginiAnteprima(idKit, improntaDelPdf(idPdf));
    const letta = veste?.letta ?? null;
    const scelta = regia ? regiaDellArea(regia.pubblicata, idArea) : { titolo: null, fondo: null, forma: null };
    const { titolo, fondo } = componiVeste({
      scelta, letta, grafiche, forma: 'grande', stile: STILE_PREDEFINITO, copertina: null, offerte: [],
      srcVeste: ({ impronta }) => percorsoImmagineVeste(base, impronta),
    });
    return {
      copertina: percorsoImmaginePagina(base, 1, 'miniatura'),
      titolo: titolo?.src ?? null,
      // Senza lettura ne' scelta il fondo sarebbe il colore dell'insegna, che non dice niente del volantino
      tinta: letta || scelta.fondo ? fondo.tinta : null,
    };
  }

  /** Una promozione finita e' stata sul sito e i suoi dati non si aggiornano piu': niente "dati nuovi". */
  private statoNelTempo(
    { idKit, al, ritirato }: Pick<VolantinoInRegia, 'idKit' | 'al' | 'ritirato'>, voce: EdizioneDelKit | undefined, visibili: ReadonlySet<string>, oggi: string
  ) {
    const edizione = voce?.edizione;
    const impronta = voce?.impronta ?? '';
    return al < oggi
      ? statoSulSito({ ritirato, edizione, visibile: true, impronta: edizione?.impronta ?? impronta })
      : statoSulSito({ ritirato, edizione, visibile: visibili.has(idKit), impronta });
  }

  // ─── Una regia ────────────────────────────────────────────────────

  async apri(idGdo: string, idKit: string): Promise<RegiaAperta> {
    const kit = await this.edizioni.leggiKit(idKit, idGdo);
    await this.veste.chiediLettura(idGdo, volantinoConPdf(kit));
    return this.componi(idGdo, kit);
  }

  async salvaBozza(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RegiaAperta> {
    richiedi(problemaRegiaDaSalvare(corpo));
    const { versioni, regia, fissi } = corpo as RegiaDaSalvare;
    const kit = await this.edizioni.leggiKit(idKit, idGdo);
    const pulita = soloRegia(regia);
    // Un capitolo nascosto si ritrova dalle sue offerte: si aggiungono quelle che ha in quest'area
    const { capitoli } = capitoliDi(kit, pulita, await this.leggiVolantino(idGdo, kit));
    const bozza: ContenutoRegia = { regia: ricordaOfferte(pulita, capitoli), fissi: soloFissi(fissi) };
    await this.richiediCitate(idGdo, bozza);
    await this.repository.scrivi(idGdo, kit, versioni, idUtente, async ({ pubblicata, bozza: salvata }, transaction) => {
      richiediCapitoli(bozza.regia, capitoli, (salvata ?? pubblicata).regia);
      // Chi tiene le proprie modifiche puo' rimettere fra quelli di tutte un blocco che un altro ha spostato
      await this.richiediSoloQui(idGdo, kit, aggiunti((salvata ?? pubblicata).fissi, bozza.fissi), transaction, dove =>
        `adesso è solo nella promozione ${dove}: eliminala dalle sezioni di tutte le promozioni.`);
      return { bozza };
    });
    return this.componi(idGdo, kit);
  }

  async pubblica(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RegiaAperta> {
    richiedi(problemaVersioniDaPubblicare(corpo));
    const { versioni, fissi } = corpo as VersioniDaPubblicare;
    const kit = await this.edizioni.leggiKit(idKit, idGdo);
    // I controlli prima della transazione: se intanto la bozza cambia, la versione non torna e non si pubblica
    const { versioni: lette, pubblicata, bozza } = await this.repository.leggi(idGdo, kit);
    if (lette.regia !== versioni.regia || lette.sito !== versioni.sito) throw versioneSuperata();
    const daPubblicare = bozza && { regia: bozza.regia, fissi: (fissi ? bozza : pubblicata).fissi };
    if (!daPubblicare || isDeepStrictEqual(daPubblicare, pubblicata)) throw richiestaNonValida('La regia non ha modifiche da pubblicare.');
    await this.richiediCitate(idGdo, daPubblicare);
    const grafiche = await this.graficheDaConfermare(idGdo, daPubblicare.regia);

    await this.repository.scrivi(idGdo, kit, versioni, idUtente, async (stato, transaction) => {
      await this.richiediInsieme(idGdo, kit, stato, fissi, transaction);
      if (grafiche.length > 0) await this.veste.confermaGrafiche(idGdo, grafiche, idUtente, transaction);
      return { pubblicata: daPubblicare, bozza: fissi ? null : bozza };
    });
    if (grafiche.length > 0) {
      // La regia e' gia' pubblicata: le altre aree con lo stesso titolo si riprovano alla prossima conferma
      await this.veste.rivaluta(idGdo).catch((errore: unknown) => log.error('Sito web: volantini non rivalutati dopo la conferma del titolo', errore, { idGdo }));
    }
    return this.componi(idGdo, kit);
  }

  async ripristina(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RegiaAperta> {
    richiedi(problemaVersioniDaPubblicare(corpo));
    const { versioni, fissi } = corpo as VersioniDaPubblicare;
    const kit = await this.edizioni.leggiKit(idKit, idGdo);
    await this.repository.scrivi(idGdo, kit, versioni, idUtente, async (stato, transaction) => {
      await this.richiediInsieme(idGdo, kit, stato, fissi, transaction);
      const { pubblicata, bozza } = stato;
      return { bozza: fissi || !bozza ? null : { regia: pubblicata.regia, fissi: bozza.fissi } };
    });
    return this.componi(idGdo, kit);
  }

  async prova(idGdo: string, idKit: string, corpo: unknown): Promise<AnteprimaRegia> {
    richiedi(problemaAnteprimaRegia(corpo));
    const { regia, fissi, giorno, idPuntoVendita } = corpo as RichiestaAnteprimaRegia;
    const kit = await this.edizioni.leggiKit(idKit, idGdo);
    return paginaInProva(idGdo, kit, { regia: soloRegia(regia), fissi: soloFissi(fissi), giorno, idPuntoVendita: idPuntoVendita ?? null });
  }

  // ─── La copertina ─────────────────────────────────────────────────

  async elementi(idGdo: string, idKit: string): Promise<ElementiCopertina> {
    const volantino = volantinoConPdf(await this.edizioni.leggiKit(idKit, idGdo));
    const letta = (await vestiDeiKit([volantino], { conCopertina: true })).get(volantino.idKit)?.letta;
    // I numeri degli elementi valgono solo per lo stesso PDF: quelli del volantino di prima no
    if (!letta?.copertina || letta.improntaPdf !== volantino.improntaPdf) {
      throw richiestaNonValida('La copertina del volantino non è ancora stata letta: riprova fra qualche minuto.');
    }
    const { proporzione, elementi } = letta.copertina;
    return { proporzione, elementi: elementi.map(({ n, tipo, riquadro }) => ({ n, tipo, riquadro })) };
  }

  async creaGrafica(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<GraficaConosciuta> {
    richiedi(problemaGrafica(corpo));
    const { ruolo, scelta, testo } = corpo as GraficaDaCreare;
    return this.veste.creaGrafica(idGdo, volantinoConPdf(await this.edizioni.leggiKit(idKit, idGdo)), { ruolo, scelta, testo: testo.trim() }, idUtente);
  }

  async rileggi(idGdo: string, idKit: string): Promise<RegiaAperta> {
    const kit = await this.edizioni.leggiKit(idKit, idGdo);
    await this.veste.rileggi(idGdo, kit.idKit, kit.contenuto.improntaPdf);
    return this.componi(idGdo, kit);
  }

  // ─── Parti comuni ─────────────────────────────────────────────────

  private async leggiVolantino(idGdo: string, kit: KitLetto): Promise<Volantino> {
    const { idKit, contenuto, privato } = kit;
    const [ritocchi, vesti] = await Promise.all([ritocchiDeiVolantini([idKit]), vestiDeiKit([volantinoConPdf(kit)])]);
    const veste = vesti.get(idKit) ?? null;
    return {
      veste,
      grafiche: await graficheDellaGdo(idGdo, graficheLette(veste?.letta?.lettura)),
      offerte: applicaRitocchi(contenuto.offerte, privato.chiavi, ritocchi.get(idKit) ?? []).offerte,
    };
  }

  private async componi(idGdo: string, kit: KitLetto): Promise<RegiaAperta> {
    const { idKit, idCanale, idArea, dal, al, contenuto: { improntaPdf, insegna, proporzioni } } = kit;
    const [stato, volantino, sito, indirizzo] = await Promise.all([
      this.repository.leggi(idGdo, kit),
      this.leggiVolantino(idGdo, kit),
      this.sito.sito(idGdo),
      trovaIndirizzo(idGdo, { idCanale, idArea }),
    ]);
    const { veste, offerte } = volantino;
    const letta = veste?.letta ?? null;
    const regia = (stato.bozza ?? stato.pubblicata).regia;
    const titoli = await graficheDellaGdo(idGdo, [...new Set([stato.pubblicata.regia, regia].flatMap(titoliScelti))]);
    const grafiche = [...titoli, ...volantino.grafiche];
    const { capitoli, forma } = capitoliDi(kit, regia, volantino);

    // I messaggi portano al sito: valgono le scelte pubblicate, viste da chi non ha scelto un punto vendita il
    // giorno di cui parlano, non oggi
    const pubblicata = stato.pubblicata.regia;
    const titolo = regiaDellArea(pubblicata, idArea).titolo;
    const idTitolo = titolo === null ? letta?.certa && letta.lettura.titolo?.grafica : titolo.tipo === 'grafica' && titolo.grafica;
    const messaggiCon = (giorno: string) => messaggiPronti({
      insegna,
      titolo: grafiche.find(({ id }) => id === idTitolo)?.testo ?? null,
      dal,
      al,
      offerte: offerteDellaPagina({ capitoli, regia: pubblicata, offerte, contesto: { oggi: giorno, giorno, idCanale, idArea, idPuntoVendita: null } }),
      url: indirizzo && indirizzoAssoluto(sito?.url_pubblico ?? null, percorsoIndirizzo(indirizzo.percorso)),
    });
    return {
      idKit,
      ...stato,
      veste: {
        stato: veste?.stato ?? 'da-leggere',
        motivo: veste?.motivo ?? null,
        titolo: letta?.lettura.titolo ? { riquadro: letta.lettura.titolo.riquadro, dubbi: letta.lettura.titolo.dubbi } : null,
        grafica: grafiche.find(({ id }) => id === letta?.lettura.titolo?.grafica) ?? null,
        tinta: letta?.lettura.fondo.tinta ?? null,
        forma,
        copertina: percorsoImmaginePagina(baseImmaginiAnteprima(idKit, improntaPdf), 1, 'normale'),
        proporzione: proporzioni[0],
      },
      capitoli,
      altrove: await this.altrove(idGdo, kit, regia, capitoli),
      grafiche: titoli.filter(({ ruolo }) => ruolo === 'titolo'),
      reparti: [...new Set(presenti(offerte.map(({ reparto }) => reparto)))].sort((a, b) => a.localeCompare(b, 'it')),
      messaggi: [
        ...messaggiCon(dal).filter(({ tipo }) => tipo !== 'ultimi-giorni'),
        ...messaggiCon(al).filter(({ tipo }) => tipo === 'ultimi-giorni'),
      ],
    };
  }

  /**
   * Dove stanno, nelle altre aree, i capitoli scelti che qui mancano. Un capitolo c'e' solo con le sue offerte: una
   * testata letta senza piu' offerte non basta. Le offerte si leggono solo dove il capitolo puo' esserci: le testate
   * si cercano prima nelle letture gia' salvate, tutte insieme; quelli di un reparto possono essere ovunque.
   */
  private async altrove(idGdo: string, kit: KitLetto, regia: Regia, capitoli: readonly CapitoloDelVolantino[]): Promise<CapitoloAltrove[]> {
    const qui = new Set(capitoli.map(({ id }) => id));
    const mancanti = Object.keys(regia.capitoli).filter(id => !qui.has(id));
    if (mancanti.length === 0) return [];

    const diReparto = mancanti.some(id => !id.startsWith(PREFISSO_TESTATA));
    const altri = (await this.repository.volantiniDellaRegia(idGdo, kit)).filter(({ idKit }) => idKit !== kit.idKit);
    const vesti = await vestiDeiKit(altri.flatMap(({ idKit, idPdf }) => (idPdf ? [{ idKit, improntaPdf: improntaDelPdf(idPdf) }] : [])));
    const aree = await Promise.all(altri.map(async ({ idKit, idArea, idPdf }) => {
      const letta = vesti.get(idKit)?.letta;
      const conTestata = (letta?.lettura.capitoli ?? []).some(({ testata }) => testata !== null && mancanti.includes(`${PREFISSO_TESTATA}${testata.grafica}`));
      const suoi = idPdf && (diReparto || conTestata) ? await this.capitoliDellArea(idGdo, idKit, regia) : [];
      // La lettura di un altro PDF dice che cosa c'era, non che cosa manca adesso
      const certa = idPdf !== null && suoi !== null && letta?.improntaPdf === improntaDelPdf(idPdf);
      return { idArea, certa, capitoli: new Set(suoi ?? []) };
    }));
    // Un'area puo' avere piu' volantini: basta che il capitolo sia in uno
    return mancanti.map(idCapitolo => {
      const presente = new Set(aree.filter(area => area.capitoli.has(idCapitolo)).map(({ idArea }) => idArea));
      const incerto = new Set(aree.filter(({ idArea, certa }) => !certa && !presente.has(idArea)).map(({ idArea }) => idArea));
      return { idCapitolo, presente: [...presente], incerto: [...incerto] };
    });
  }

  /** Null se il volantino non si puo' mostrare: allora i suoi capitoli non si sanno. */
  private async capitoliDellArea(idGdo: string, idKit: string, regia: Regia): Promise<string[] | null> {
    try {
      const kit = await this.edizioni.leggiKit(idKit, idGdo);
      return capitoliDi(kit, regia, await this.leggiVolantino(idGdo, kit)).capitoli.map(({ id }) => id);
    } catch (errore) {
      log.warn('Sito web: capitoli di un\'altra area non letti', { idKit, motivo: String(errore) });
      return null;
    }
  }

  /**
   * Un blocco passato fra una promozione e tutte si pubblica o si scarta intero, dalla sua promozione: a meta' sul
   * sito sparirebbe o ci sarebbe due volte, e una bozza che lo ha due volte non si salva piu'.
   */
  private async richiediInsieme(idGdo: string, kit: KitLetto, { pubblicata, bozza }: StatoRegia, fissi: boolean, transaction: Transaction): Promise<void> {
    if (!bozza) return;
    if (fissi) {
      await this.richiediSoloQui(idGdo, kit, [...aggiunti(pubblicata.fissi, bozza.fissi), ...aggiunti(bozza.fissi, pubblicata.fissi)], transaction, dove =>
        `è stata spostata nella promozione ${dove}, e lì non è ancora pubblicata. Apri quella promozione: pubblica da lì, o riporta la sezione dov'era.`);
      return;
    }
    const [spostato] = blocchiSpostati(pubblicata, bozza);
    if (spostato) {
      throw bloccoSpostato(`${nomeSezione(spostato)} è stata spostata fra "Solo questa" e "Tutte". Scegli anche le sezioni di tutte le promozioni: altrimenti sul sito sparirebbe o ci sarebbe due volte.`);
    }
  }

  /** Nessuno di questi blocchi sta anche fra quelli di un'altra promozione. Le regie si scrivono una alla volta, con la riga del sito bloccata. */
  private async richiediSoloQui(idGdo: string, kit: KitLetto, blocchi: readonly Blocco[], transaction: Transaction, motivo: (dove: string) => string): Promise<void> {
    const altra = await this.repository.altraConBlocco(idGdo, kit, blocchi.map(({ id }) => id), giornoDiRoma(new Date()), transaction);
    const blocco = altra && blocchi.find(({ id }) => id === altra.idBlocco);
    if (blocco) throw bloccoSpostato(`${nomeSezione(blocco)} ${motivo(`"${altra.promo}" (${presenti([altra.insegna, altra.formato]).join(', ')})`)}`);
  }

  /** Una regia usa solo titoli e immagini di questa GDO. */
  private async richiediCitate(idGdo: string, { regia, fissi }: ContenutoRegia): Promise<void> {
    const blocchi = [...regia.blocchi, ...fissi.blocchi.map(({ blocco }) => blocco)];
    await richiediImmaginiCaricate(blocchi.flatMap(blocco => (blocco.tipo === 'immagine' ? [blocco.immagine] : [])));
    const scelti = titoliScelti(regia);
    const titoli = new Set((await graficheDellaGdo(idGdo, scelti)).filter(({ ruolo }) => ruolo === 'titolo').map(({ id }) => id));
    const mancante = scelti.find(id => !titoli.has(id));
    if (mancante) throw new NotFoundError({ message: 'Il titolo scelto non esiste più: sceglilo di nuovo.', entityType: 'sito_web', entityId: mancante });
  }

  /** I titoli scelti e, con il nome dato al capitolo, le testate di cui non si sa ancora che cosa dicono. */
  private async graficheDaConfermare(idGdo: string, regia: Regia): Promise<Array<{ id: string; testo: string | null }>> {
    const testate = testiDaConfermare(await graficheDellaGdo(idGdo, testateScelte(regia)), regia);
    return [...[...new Set(titoliScelti(regia))].map(id => ({ id, testo: null })), ...[...testate].map(([id, testo]) => ({ id, testo }))];
  }
}
