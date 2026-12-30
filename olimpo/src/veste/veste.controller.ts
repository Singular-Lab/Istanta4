import { Controller, Get, HttpException, Query, Res } from '@nestjs/common';
import { FastifyReply } from 'fastify';
import * as sharp from 'sharp';
import { leggiElementi, leggiLarghezza, leggiPagina, Parametri } from './parametri';
import { TurnoPieno } from './turno';
import { VesteService } from './veste.service';

/**
 * La grafica di una pagina di un PDF, per il sito delle promozioni di Istanta Web Platform.
 *
 * Errori: 400 parametri non validi; 404 materiale, file o pagina che non c'è; 422 pagina non leggibile;
 * 503 con Retry-After quando Olimpo sta già leggendo altre pagine.
 */
@Controller('veste')
export class VesteController {
  constructor(private readonly veste: VesteService) {}

  /** Gli elementi disegnati nella pagina: ElementiPagina (tipi.ts). */
  @Get('elementiPagina')
  async elementiPagina(@Query() parametri: Parametri, @Res() res: FastifyReply): Promise<void> {
    await rispondi(res, async () => {
      const json = await this.veste.elementi(leggiPagina(parametri));
      res.type('application/json; charset=utf-8').send(json);
    });
  }

  /** L'immagine dei soli elementi chiesti, ritagliata sulla loro unione, in WebP con trasparenza. */
  @Get('estrattoPagina')
  async estrattoPagina(@Query() parametri: Parametri, @Res() res: FastifyReply): Promise<void> {
    await rispondi(res, async () => {
      const pagina = leggiPagina(parametri);
      const webp = await this.veste.estratto(pagina, { elementi: leggiElementi(parametri.elementi), larghezza: leggiLarghezza(parametri.larghezza) });
      const { width, height } = await sharp(webp).metadata();
      res.header('X-Larghezza', String(width)).header('X-Altezza', String(height)).type('image/webp').send(webp);
    });
  }
}

/** Gli errori nella forma delle altre rotte dei materiali. */
async function rispondi(res: FastifyReply, lavoro: () => Promise<void>): Promise<void> {
  res.header('Cache-Control', 'no-store');
  try {
    await lavoro();
  } catch (errore) {
    if (errore instanceof TurnoPieno) res.header('Retry-After', String(errore.riprovaFraSecondi));
    if (!(errore instanceof HttpException)) console.error('[veste]', errore);
    const [stato, messaggio] = errore instanceof HttpException ? [errore.getStatus(), errore.message] : [500, 'Errore interno'];
    res.status(stato).send({ error: messaggio, esito: false, content: null });
  }
}
