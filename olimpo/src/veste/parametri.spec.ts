import { BadRequestException } from '@nestjs/common';
import { leggiElementi, leggiLarghezza, leggiPagina } from './parametri';

const ID = '3f2b8c1e-0a4d-4e57-9b61-2d7c5a9e8f10';

describe('veste: i parametri delle due rotte', () => {
  it('legge materiale, pagina e proporzione', () => {
    expect(leggiPagina({ id: ID, page: '3', proporzione: '1.0556' })).toEqual({ id: ID, pagina: 3, proporzione: 1.0556 });
    expect(leggiPagina({ id: ID, page: '3' })).toEqual({ id: ID, pagina: 3, proporzione: null });
  });

  it.each([
    [{ page: '1' }],
    [{ id: '../../etc/passwd', page: '1' }],
    [{ id: [ID, ID], page: '1' }],
    [{ id: ID }],
    [{ id: ID, page: '0' }],
    [{ id: ID, page: '-1' }],
    [{ id: ID, page: '1.5' }],
    [{ id: ID, page: '1', proporzione: '' }],
    [{ id: ID, page: '1', proporzione: '0.1' }],
    [{ id: ID, page: '1', proporzione: 'NaN' }],
    [{ id: ID, page: '1', proporzione: ['1', '2'] }],
  ])('rifiuta %j', (parametri) => {
    expect(() => leggiPagina(parametri)).toThrow(BadRequestException);
  });

  it('legge gli elementi scritti a intervalli, in ordine e una volta sola', () => {
    expect(leggiElementi('44,12-15,13')).toEqual([12, 13, 14, 15, 44]);
    expect(leggiElementi('0')).toEqual([0]);
  });

  it.each(['', undefined, 'a', '1,', '5-2', '1-', '-3', '1 2', '0-999999', '1,'.repeat(5000) + '1', ['1', '2']])('rifiuta gli elementi %j', (valore) => {
    expect(() => leggiElementi(valore)).toThrow(BadRequestException);
  });

  it('ammette solo le larghezze previste', () => {
    expect(leggiLarghezza('600')).toBe(600);
    expect(leggiLarghezza('1200')).toBe(1200);
    for (const valore of [undefined, '', '601', '1200.0', '6000']) expect(() => leggiLarghezza(valore)).toThrow(BadRequestException);
  });
});
