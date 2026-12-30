import { BadRequestException } from '@nestjs/common';
import { proporzioneRichiesta } from '../materiali/pagine-pdf';
import { PaginaRichiesta } from './lavoro';
import { LARGHEZZE_ESTRATTO, LarghezzaEstratto } from './tipi';

/** I parametri della query come arrivano: un parametro ripetuto è un elenco. */
export type Parametri = Record<string, unknown>;

export type RichiestaPagina = Omit<PaginaRichiesta, 'pdf'> & { id: string };

const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PAGINA = /^[1-9]\d{0,4}$/;
const INTERVALLO = /^(\d{1,6})(?:-(\d{1,6}))?$/;
const CARATTERI_MASSIMI = 8000;
const ELEMENTI_MASSIMI = 3000;

const testo = (valore: unknown): string => (typeof valore === 'string' ? valore.trim() : '');

export function leggiPagina(parametri: Parametri): RichiestaPagina {
  const id = testo(parametri.id);
  if (!GUID.test(id)) throw new BadRequestException('id non valido: serve il GUID di un materiale');
  const pagina = testo(parametri.page);
  if (!PAGINA.test(pagina)) throw new BadRequestException('page non valida: serve un numero da 1');
  const richiesta = proporzioneRichiesta(testo(parametri.proporzione));
  if (richiesta.valida === false || (parametri.proporzione !== undefined && richiesta.proporzione === null)) {
    throw new BadRequestException('proporzione non valida: serve larghezza/altezza della pagina, fra 0.2 e 5');
  }
  return { id, pagina: Number(pagina), proporzione: richiesta.proporzione };
}

/** I numeri scritti come "12-40,44", crescenti e senza ripetizioni. */
export function leggiElementi(valore: unknown): number[] {
  const scritti = testo(valore);
  if (!scritti || scritti.length > CARATTERI_MASSIMI) throw new BadRequestException('elementi non validi: servono numeri come 12-40,44');
  const numeri = new Set<number>();
  for (const parte of scritti.split(',')) {
    const [, da, a = da] = INTERVALLO.exec(parte) ?? [];
    if (da === undefined || Number(a) < Number(da)) throw new BadRequestException('elementi non validi: servono numeri come 12-40,44');
    for (let n = Number(da); n <= Number(a); n++) {
      numeri.add(n);
      if (numeri.size > ELEMENTI_MASSIMI) throw new BadRequestException(`elementi non validi: al massimo ${ELEMENTI_MASSIMI}`);
    }
  }
  return Array.from(numeri).sort((a, b) => a - b);
}

export function leggiLarghezza(valore: unknown): LarghezzaEstratto {
  const larghezza = LARGHEZZE_ESTRATTO.find((ammessa) => String(ammessa) === testo(valore));
  if (!larghezza) throw new BadRequestException(`larghezza non valida: ${LARGHEZZE_ESTRATTO.join(' o ')}`);
  return larghezza;
}
