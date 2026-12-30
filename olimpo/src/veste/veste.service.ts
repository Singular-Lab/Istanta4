import * as fs from 'fs';
import * as path from 'path';
import { ABSOLUTE_PATH_TYPE } from '@enums/enums';
import { Injectable, InternalServerErrorException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { OlimpoService } from '../app.service';
import { MaterialiService } from '../materiali/materiali.service';
import { unaVoltaPerChiave } from '../materiali/pagine-pdf';
import { Lavoro, PaginaRichiesta } from './lavoro';
import { RichiestaPagina } from './parametri';
import { eseguiNelFiglio } from './processo';
import { Turno } from './turno';

/**
 * Legge la grafica di una pagina di un PDF per Istanta Web Platform. Non scrive niente in archivio e non
 * conserva i risultati: li conserva chi li chiede.
 */
@Injectable()
export class VesteService {
  private readonly turno = new Turno();

  constructor(
    private readonly materiali: MaterialiService,
    private readonly olimpo: OlimpoService,
  ) {}

  /** ElementiPagina in JSON, come lo ha scritto il processo figlio: rileggerlo qui non serve. */
  elementi(richiesta: RichiestaPagina): Promise<Buffer> {
    return this.leggi(richiesta, null);
  }

  /** WebP con trasparenza. */
  estratto(richiesta: RichiestaPagina, scelta: Lavoro['estratto']): Promise<Buffer> {
    return this.leggi(richiesta, scelta);
  }

  private async leggi({ id, pagina, proporzione }: RichiestaPagina, estratto: Lavoro['estratto']): Promise<Buffer> {
    const richiesta: PaginaRichiesta = { pdf: await this.percorsoPdf(id, pagina), pagina, proporzione };
    // Due richieste uguali nello stesso momento fanno una lettura sola
    return unaVoltaPerChiave(`veste:${JSON.stringify([richiesta, estratto])}`, () =>
      this.turno.esegui((cartella) => eseguiNelFiglio({ ...richiesta, estratto, cartella })),
    );
  }

  private async percorsoPdf(id: string, pagina: number): Promise<string> {
    const materiale = await this.materiali.getMaterialeFromId(id);
    if (!materiale) throw new NotFoundException('Materiale non trovato');
    if (path.extname(materiale.file_name).toLowerCase() !== '.pdf') throw new UnprocessableEntityException('Il materiale non è un PDF');
    // Il numero di pagine manca nei materiali più vecchi: allora lo dice il PDF
    if (materiale.pagine > 0 && pagina > materiale.pagine) throw new NotFoundException('Il PDF non ha questa pagina');

    const cartella = await this.olimpo.getAbsolutePathFromType(ABSOLUTE_PATH_TYPE.MATERIALI);
    if (!cartella?.path) throw new InternalServerErrorException('Cartella dei materiali non configurata');
    const pdf = path.resolve(path.join(cartella.path, materiale.file_name));
    await fs.promises.access(pdf, fs.constants.R_OK).catch(() => {
      throw new NotFoundException('File del materiale non trovato');
    });
    return pdf;
  }
}
