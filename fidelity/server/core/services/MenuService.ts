import { TIPO_MENU_ITEM, TIPO_UTENTI } from '../../../lib/enums';
import { BadRequestError } from '../../../lib/errors';
import { normalizzaPercorso, paginaPer, puoAprirePagina, sezioneDiPercorso } from '../../../lib/accessi/pagine';
import { eSezioneMenu, eSezionePagina, sezionaMenu, type SezionePagina } from '../../../lib/accessi/sezioni';
import type { CodicePermesso } from '../../../lib/accessi/catalogo';
import type { MenuElement, MenuItem as MenuItemType, MenuSezione } from '../../../lib/types';
import type { ContestoAccesso } from '../accessi/contestoAccesso';
import { RisolutoreAccessi } from '../accessi/RisolutoreAccessi';
import { incrementaVersionePermessi, leggiVersionePermessi } from '../accessi/versionePermessi';
import { sequelize } from '../db/SequelizeConnector';
import type { IMenuService, MenuItemDTO } from '../interfaces/IMenuService';
import { vociMenuSuperadmin } from '../inizializzazione/inizializzaInstallazione';
import { log } from '../logger';
import { MenuItem } from '../models';
import { MenuItemRepository } from '../repositories/MenuItemRepository';

/**
 * Tiene nel menu solo le voci delle pagine consentite. Una voce senza pagina resta
 * se ha almeno una sottovoce visibile; l'intestazione di un gruppo resta solo se
 * sotto ha almeno una voce.
 */
export const filtraMenu = (menu: MenuElement[], puoAprire: (percorso: string) => boolean): MenuElement[] => {
  const voci: MenuElement[] = [];
  for (const elemento of menu) {
    if (eSezioneMenu(elemento)) continue;
    if (typeof elemento === 'string') {
      voci.push(elemento);
      continue;
    }
    const sottovoci = Array.isArray(elemento.subMenu)
      ? (filtraMenu(elemento.subMenu, puoAprire) as MenuItemType[])
      : [];
    const consentita = elemento.pathname ? puoAprire(elemento.pathname) : sottovoci.length > 0;
    if (!consentita) continue;
    voci.push({ ...elemento, subMenu: sottovoci });
  }
  return voci.filter((elemento, i) => {
    if (typeof elemento !== 'string') return true;
    const successivo = voci[i + 1];
    return successivo !== undefined && typeof successivo !== 'string';
  });
};

type VoceMenu = Exclude<MenuElement, string | MenuSezione>;

/** Le voci del menu nell'ordine in cui compaiono, ogni voce seguita dalle sue sottovoci. */
const vociInOrdine = (menu: readonly MenuElement[]): VoceMenu[] =>
  menu.flatMap(voce => typeof voce === 'string' || eSezioneMenu(voce)
    ? []
    : [voce, ...(Array.isArray(voce.subMenu) ? vociInOrdine(voce.subMenu) : [])]);

/**
 * La pagina con cui l'utente entra: la prima voce attiva segnata come pagina iniziale, altrimenti
 * la prima voce attiva con una pagina, nell'ordine del menu salvato. Il menu va passato già
 * filtrato sui permessi e prima della divisione in sezioni, che cambierebbe la prima voce.
 */
/** Pagine d'ingresso quando il menu dell'utente non ha pagine che può aprire. */
export const PAGINA_STORICO_VOLANTINI = '/storico-volantini';
export const PAGINA_PROFILO = '/profilo-utente';

export const paginaInizialeDi = (menu: readonly MenuElement[]): string | null => {
  const navigabili = vociInOrdine(menu).filter(voce => voce.pathname && !voce.disabled);
  return (navigabili.find(voce => voce.start_page) ?? navigabili[0])?.pathname ?? null;
};

/**
 * L'area da salvare per una voce: quella scelta, se diversa dall'area della pagina nel catalogo;
 * null se coincide o se non è stata scelta, così la voce segue il catalogo se la pagina cambia area.
 */
export const sezioneDaSalvare = (pathname: string | null | undefined, sezione: string | null | undefined): SezionePagina | null => {
  if (!pathname || !eSezionePagina(sezione)) return null;
  return sezione === sezioneDiPercorso(pathname) ? null : sezione;
};

/** Segna come pagina iniziale solo la prima voce con quel percorso: menu, hub e client usano la stessa. */
const segnaPaginaIniziale = (menu: MenuElement[], percorso: string | null): MenuElement[] => {
  let segnata = false;
  const segna = (voci: MenuElement[]): MenuElement[] => voci.map(voce => {
    if (typeof voce === 'string' || eSezioneMenu(voce)) return voce;
    const iniziale = !segnata && percorso !== null && voce.pathname === percorso && !voce.disabled;
    if (iniziale) segnata = true;
    const { start_page: _precedente, ...resto } = voce;
    const subMenu = Array.isArray(voce.subMenu) ? (segna(voce.subMenu) as MenuItemType[]) : voce.subMenu;
    return { ...resto, ...(iniziale ? { start_page: true } : {}), subMenu };
  });
  return segna(menu);
};

export class MenuService implements IMenuService {
  private cache = new Map<string, { versione: number; menu: MenuElement[] }>();

  constructor(
    private readonly repository: MenuItemRepository,
    private readonly risolutore: RisolutoreAccessi = RisolutoreAccessi.get()
  ) { }

  /**
   * Menu del tipo e del sotto-ruolo; un sotto-ruolo senza menu proprio usa quello base del tipo.
   * La cache segue la versione dei permessi, che cambia anche quando si salva un menu.
   */
  async getMenuConfigurato(tipoUtente: TIPO_UTENTI, idRuoloGdo?: string | null): Promise<MenuElement[]> {
    const versione = await leggiVersionePermessi();
    const chiave = `${tipoUtente}|${idRuoloGdo || ''}`;
    const inCache = this.cache.get(chiave);
    if (inCache && inCache.versione === versione) return inCache.menu;

    let menu: MenuElement[] = [];
    if (idRuoloGdo) menu = await this.repository.findMenuRuntimeByTipoUtente(tipoUtente, idRuoloGdo);
    if (menu.length === 0) menu = await this.repository.findMenuRuntimeByTipoUtente(tipoUtente, null);
    menu = this.ensureHubManagementEntry(menu, tipoUtente);

    if (inCache) this.cache.clear();
    this.cache.set(chiave, { versione, menu });
    return menu;
  }

  /**
   * Menu dell'utente diviso nelle sezioni (Produzione, Visualizzazione...): solo le pagine che può
   * aprire, ciascuna nell'area scelta nella gestione dei menu o, senza scelta, in quella del catalogo. Le voci senza pagina nel catalogo non
   * compaiono, nemmeno al Superadmin. Una sola voce resta segnata come pagina iniziale.
   */
  async getMenuDiUtente(contesto: ContestoAccesso): Promise<MenuElement[]> {
    const menu = await this.getMenuConfigurato(contesto.tipo, contesto.idRuoloGdo);
    let consentito = menu;
    if (!contesto.superadmin) {
      const permessi = await this.risolutore.permessiDi(contesto);
      consentito = filtraMenu(menu, percorso => puoAprirePagina(percorso, (codice: CodicePermesso) => permessi.has(codice)));
    }
    // Le voci senza pagina nel catalogo spariscono anche per il Superadmin: non possono essere la pagina iniziale
    const conPagina = filtraMenu(consentito, percorso => sezioneDiPercorso(percorso) !== undefined);
    return segnaPaginaIniziale(sezionaMenu(conPagina, sezioneDiPercorso), paginaInizialeDi(conPagina));
  }

  /**
   * La pagina con cui l'utente entra in Fidelity (hub e indirizzo principale). Senza pagine nel menu:
   * lo Storico volantini a chi può aprirlo, altrimenti il profilo, che è di tutti.
   */
  async getPaginaIniziale(contesto: ContestoAccesso): Promise<string> {
    const dalMenu = paginaInizialeDi(await this.getMenuDiUtente(contesto));
    if (dalMenu) return dalMenu;
    if (contesto.superadmin) return PAGINA_STORICO_VOLANTINI;
    const permessi = await this.risolutore.permessiDi(contesto);
    return puoAprirePagina(PAGINA_STORICO_VOLANTINI, (codice: CodicePermesso) => permessi.has(codice)) ? PAGINA_STORICO_VOLANTINI : PAGINA_PROFILO;
  }

  async getMenuItemsPerUtente(tipoUtente: TIPO_UTENTI, idRuoloGdo?: string | null): Promise<MenuItemDTO[]> {
    const items = await this.repository.findByTipoUtente(tipoUtente, idRuoloGdo ?? null);
    return items.map((item: any) => this.modelToDTO(item));
  }

  /** Sostituisce il menu del tipo (e del sotto-ruolo) in una transazione. */
  async saveMenu(tipoUtente: TIPO_UTENTI, idRuoloGdo: string | null, items: MenuItemDTO[]): Promise<void> {
    if (!(Object.keys(TIPO_UTENTI) as Array<keyof typeof TIPO_UTENTI>).some(k => TIPO_UTENTI[k] === tipoUtente)) {
      throw new BadRequestError({ message: 'Tipo utente non valido', details: { tipoUtente } });
    }

    // Il menu si compone solo con pagine vere: una voce senza pagina porterebbe a una pagina inesistente
    const senzaPagina = items
      .flatMap(item => [item, ...(item.tipo === TIPO_MENU_ITEM.SEPARATOR ? [] : (item.subMenu ?? []))])
      .filter(item => item.tipo !== TIPO_MENU_ITEM.SEPARATOR && item.pathname && !sezioneDiPercorso(item.pathname))
      .map(item => item.pathname as string);
    if (senzaPagina.length > 0) {
      throw new BadRequestError({ message: 'Il menu contiene voci che non aprono una pagina di Fidelity', details: { senzaPagina } });
    }

    // Una pagina può stare in qualunque area, anche in più aree, ma al più una volta per area
    const voci = items.filter(item => item.tipo !== TIPO_MENU_ITEM.SEPARATOR);
    const areeNonValide = voci
      .filter(item => item.sezione !== null && item.sezione !== undefined && !eSezionePagina(item.sezione))
      .map(item => item.sezione as string);
    if (areeNonValide.length > 0) {
      throw new BadRequestError({ message: 'Il menu contiene voci con un\'area non valida', details: { areeNonValide } });
    }
    const viste = new Set<string>();
    const ripetute: Array<{ pathname: string; sezione: string }> = [];
    for (const item of voci) {
      if (!item.pathname) continue;
      const sezione = (eSezionePagina(item.sezione) ? item.sezione : sezioneDiPercorso(item.pathname)) as string;
      const chiave = `${sezione}|${normalizzaPercorso(item.pathname)}`;
      if (viste.has(chiave)) ripetute.push({ pathname: item.pathname, sezione });
      viste.add(chiave);
    }
    if (ripetute.length > 0) {
      throw new BadRequestError({ message: 'Il menu contiene la stessa pagina due volte nella stessa area', details: { ripetute } });
    }

    await sequelize.transaction(async (transaction) => {
      await this.repository.deleteByTipoUtente(tipoUtente, idRuoloGdo, transaction);
      for (const item of items) {
        const [padre] = await this.repository.bulkCreateItems([this.recordDa(item, tipoUtente, idRuoloGdo, null)], transaction);
        const sottovoci = item.tipo === TIPO_MENU_ITEM.SEPARATOR ? [] : (item.subMenu ?? []);
        if (sottovoci.length > 0) {
          const idPadre = padre.getDataValue('id_menu_item') as string;
          await this.repository.bulkCreateItems(
            sottovoci.map(sub => this.recordDa({ ...sub, tipo: TIPO_MENU_ITEM.ITEM as 'item', start_page: false, sezione: null }, tipoUtente, idRuoloGdo, idPadre)),
            transaction
          );
        }
      }
      await incrementaVersionePermessi(transaction);
    });
    log.info(`Menu salvato per ${tipoUtente}${idRuoloGdo ? ` (sotto-ruolo ${idRuoloGdo})` : ''}: ${items.length} voci`);
  }

  /**
   * Riporta il menu del Superadmin a quello predefinito (server/core/inizializzazione/datiPredefiniti.ts,
   * con le pagine Materiali già convertite nelle viste Volantini e POP: vedi vociMenuSuperadmin).
   * I menu degli altri tipi di utente non si toccano. Cancellazione, inserimento e incremento della
   * versione dei permessi stanno in una sola transazione: se l'inserimento fallisce il menu resta
   * quello di prima; se riesce, ogni worker ricarica il menu alla richiesta successiva.
   */
  async ripristinaMenuPredefiniti(): Promise<number> {
    const voci = vociMenuSuperadmin();
    await sequelize.transaction(async (transaction) => {
      await MenuItem.destroy({ where: { tipo_utente: TIPO_UTENTI.SUPERADMIN }, transaction });
      await MenuItem.bulkCreate(voci as any[], { transaction });
      await incrementaVersionePermessi(transaction);
    });
    log.info(`Menu predefinito del Superadmin ripristinato: ${voci.length} voci`);
    return voci.length;
  }

  // ============================================
  // PRIVATE HELPERS
  // ============================================

  private recordDa(item: MenuItemDTO, tipoUtente: TIPO_UTENTI, idRuoloGdo: string | null, idParent: string | null) {
    const pathname = item.pathname || null;
    return {
      tipo_utente: tipoUtente,
      ruolo_gdo: null,
      id_ruolo_utente_gdo: idRuoloGdo,
      titolo: item.titolo,
      tipo: item.tipo,
      icona: item.icona || null,
      pathname,
      // Non si sceglie a mano: è il permesso che la pagina richiede nel catalogo.
      codice_permesso: pathname ? (paginaPer(pathname)?.permesso ?? null) : null,
      sezione: item.tipo === TIPO_MENU_ITEM.SEPARATOR ? null : sezioneDaSalvare(pathname, item.sezione),
      disabilitato: item.disabilitato || false,
      start_page: item.start_page || false,
      ordinamento: item.ordinamento,
      id_parent: idParent,
    };
  }

  /**
   * Pagine di sistema aggiunte al menu del Superadmin se mancano, sotto 'GESTIONE INTERNA':
   * il seed MENU_SUPERADMIN (e seed-fidelity.sh) non cambia e un menu gia' personalizzato le riceve
   * comunque. Le Impostazioni GDO hanno preso il posto della configurazione WebPliant, che nel menu
   * predefinito non c'era.
   */
  private static readonly VOCI_SISTEMA: MenuItemType[] = [
    { icon: 'LayoutDashboard', pathname: '/gestione-interna/gestione-hub', title: 'Gestione Hub', subMenu: [] },
    { icon: 'KeyRound', pathname: '/gestione-interna/gestione-metodi-accesso', title: 'Metodi di accesso', subMenu: [] },
    { icon: 'Building2', pathname: '/impostazioni-gdo', title: 'Impostazioni GDO', subMenu: [] },
  ];

  private ensureHubManagementEntry(menu: MenuElement[], tipoUtente: string): MenuElement[] {
    if (tipoUtente !== TIPO_UTENTI.SUPERADMIN || !Array.isArray(menu)) {
      return menu;
    }

    return MenuService.VOCI_SISTEMA.reduce((attuale, voce) => this.aggiungiVoceSistema(attuale, voce), menu);
  }

  private aggiungiVoceSistema(menu: MenuElement[], voce: MenuItemType): MenuElement[] {
    const alreadyPresent = menu.some(
      (item) => typeof item !== 'string' && !eSezioneMenu(item) && item.pathname === voce.pathname
    );
    if (alreadyPresent) {
      return menu;
    }

    const nextMenu = [...menu];
    const hubItem: MenuItemType = { ...voce, subMenu: [] };

    const gestioneInternaIndex = nextMenu.findIndex((item) => item === 'GESTIONE INTERNA');
    if (gestioneInternaIndex >= 0) {
      let insertAt = gestioneInternaIndex + 1;
      while (insertAt < nextMenu.length && typeof nextMenu[insertAt] !== 'string' && !eSezioneMenu(nextMenu[insertAt])) {
        insertAt += 1;
      }
      nextMenu.splice(insertAt, 0, hubItem);
      return nextMenu;
    }

    return [...nextMenu, 'GESTIONE INTERNA', hubItem];
  }

  /**
   * Converte un model Sequelize in un DTO per la UI.
   */
  private modelToDTO(item: any): MenuItemDTO {
    const pathname = item.getDataValue('pathname');
    const dto: MenuItemDTO = {
      id_menu_item: item.getDataValue('id_menu_item'),
      tipo_utente: item.getDataValue('tipo_utente'),
      id_ruolo_utente_gdo: item.getDataValue('id_ruolo_utente_gdo'),
      titolo: item.getDataValue('titolo'),
      tipo: item.getDataValue('tipo') as 'separator' | 'item',
      icona: item.getDataValue('icona'),
      pathname,
      codice_permesso: pathname ? (paginaPer(pathname)?.permesso ?? null) : null,
      sezione: item.getDataValue('sezione') ?? null,
      disabilitato: item.getDataValue('disabilitato'),
      start_page: item.getDataValue('start_page'),
      ordinamento: item.getDataValue('ordinamento'),
      id_parent: item.getDataValue('id_parent'),
    };

    const subMenuItems = (item as any).subMenu;
    if (subMenuItems && Array.isArray(subMenuItems) && subMenuItems.length > 0) {
      dto.subMenu = subMenuItems.map((sub: any) => this.modelToDTO(sub));
    }

    return dto;
  }
}
