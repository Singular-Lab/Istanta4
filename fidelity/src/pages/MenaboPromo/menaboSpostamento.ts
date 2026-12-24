/**
 * Spostamento di un gruppo già collocato su un'altra pagina del menabò (spec fidelity/menabo-promo,
 * proposta SGP-AD963AF93FE5). Si sposta sempre il gruppo intero: le porzioni sulle altre pagine le
 * ricalcola la paginazione, a partire dalla pagina nuova.
 */

/** La prima pagina (indice da 0) su cui il gruppo compare davvero, o null se non è collocato. */
export function primaPaginaDelGruppo(
    pagine: ReadonlyArray<ReadonlyArray<{ groupId: string }>>,
    groupId: string,
): number | null {
    const indice = pagine.findIndex(porzioni => porzioni.some(porzione => porzione.groupId === groupId));
    return indice === -1 ? null : indice;
}

/**
 * Gli elementi con il gruppo spostato sulla pagina indicata. Il gruppo va in fondo all'elenco perché
 * la paginazione lo metta dopo i gruppi già presenti sulla pagina, come un gruppo appena trascinato
 * dalla colonna. Null se il gruppo non esiste.
 */
export function spostaGruppo<T extends { groupId: string; pageIndex: number }>(
    elementi: readonly T[],
    groupId: string,
    pagina: number,
): T[] | null {
    const spostati = elementi.filter(e => e.groupId === groupId);
    if (spostati.length === 0) return null;
    return [
        ...elementi.filter(e => e.groupId !== groupId),
        ...spostati.map(e => ({ ...e, pageIndex: pagina })),
    ];
}
