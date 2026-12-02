import { describe, expect, it } from 'vitest';
import type { Carregamento } from '../../types/carregamento';
import {
  FILTRO_VAZIO,
  filtrarCarregamentos,
  filtroAtivo,
  periodoRapido,
} from '../filtroCarregamentos';

const carga = (dados: Partial<Carregamento>) => dados as Carregamento;
const lista = [
  carga({
    id: 'a',
    tipo_frete: 'CIF',
    transportadora_id: 't1',
    data_prevista_carregamento: '2026-12-01',
  }),
  carga({
    id: 'b',
    tipo_frete: 'FOB',
    transportadora_id: undefined,
    data_prevista_carregamento: '2026-12-05',
  }),
  carga({
    id: 'c',
    tipo_frete: 'CIF',
    transportadora_id: 't2',
    data_real_carregamento: '2026-12-03',
  }),
];
const ids = (r: Carregamento[]) => r.map((c) => c.id);

describe('filtrarCarregamentos', () => {
  it('sem filtro devolve tudo', () => {
    expect(ids(filtrarCarregamentos(lista, FILTRO_VAZIO))).toEqual(['a', 'b', 'c']);
    expect(filtroAtivo(FILTRO_VAZIO)).toBe(false);
  });

  it('filtra por período da data prevista e tira cargas sem data', () => {
    const f = { ...FILTRO_VAZIO, de: '2026-12-02', ate: '2026-12-31' };
    expect(ids(filtrarCarregamentos(lista, f))).toEqual(['b']);
    expect(filtroAtivo(f)).toBe(true);
  });

  it('usa a data do carregamento quando a base é carregada', () => {
    const f = { ...FILTRO_VAZIO, base: 'carregada' as const, de: '2026-12-03', ate: '2026-12-03' };
    expect(ids(filtrarCarregamentos(lista, f))).toEqual(['c']);
  });

  it('filtra frete e transportadora, inclusive sem transportadora', () => {
    expect(ids(filtrarCarregamentos(lista, { ...FILTRO_VAZIO, tipoFrete: 'CIF' }))).toEqual([
      'a',
      'c',
    ]);
    expect(ids(filtrarCarregamentos(lista, { ...FILTRO_VAZIO, transportadoraId: 't2' }))).toEqual([
      'c',
    ]);
    expect(ids(filtrarCarregamentos(lista, { ...FILTRO_VAZIO, transportadoraId: 'sem' }))).toEqual([
      'b',
    ]);
  });
});

describe('periodoRapido', () => {
  const base = new Date(2026, 11, 30, 22, 0);
  it('calcula os atalhos no horário local', () => {
    expect(periodoRapido('hoje', base)).toEqual(['2026-12-30', '2026-12-30']);
    expect(periodoRapido('amanha', base)).toEqual(['2026-12-31', '2026-12-31']);
    expect(periodoRapido('7dias', base)).toEqual(['2026-12-30', '2027-01-05']);
    expect(periodoRapido('mes', base)).toEqual(['2026-12-01', '2026-12-31']);
  });
});
