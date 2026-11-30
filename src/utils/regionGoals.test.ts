import { describe, expect, it } from 'vitest';
import type { Goal, Region } from '../types';
import {
  metaAprovadaDaRegiao,
  metasDeRegiao,
  problemaNovaMeta,
  progressoMeta,
} from './regionGoals';

const goal = (over: Partial<Goal>): Goal =>
  ({
    id: 'g',
    userId: 'u',
    userName: 'U',
    type: 'monthly',
    targetValue: 1000,
    month: 11,
    year: 2026,
    status: 'Aprovada',
    regionId: 'r1',
    ...over,
  }) as Goal;
const regioes = [{ id: 'r1', name: 'Norte', ativo: true }] as Region[];

describe('regionGoals', () => {
  it('progresso', () => {
    expect(progressoMeta(1000, 812)).toEqual({
      meta: 1000,
      realizado: 812,
      percentual: 81.2,
      falta: 188,
    });
    expect(progressoMeta(0, 10).percentual).toBeNull();
  });

  it('meta aprovada da região no mês', () => {
    const lista = [goal({ id: 'a' }), goal({ id: 'b', status: 'Pendente', month: 12 })];
    expect(metaAprovadaDaRegiao(lista, 'r1', 2026, 11)?.id).toBe('a');
    expect(metaAprovadaDaRegiao(lista, 'r1', 2026, 12)).toBeNull();
  });

  it('ignora metas antigas por vendedor', () => {
    expect(
      metasDeRegiao([goal({ id: 'a' }), goal({ id: 'b', regionId: null })]).map((g) => g.id)
    ).toEqual(['a']);
  });

  it('problemas ao criar', () => {
    const base = {
      regionId: 'r1',
      month: 12,
      year: 2026,
      toneladas: 500,
      regioes,
      existentes: [goal({})],
    };
    expect(problemaNovaMeta(base)).toBeNull();
    expect(problemaNovaMeta({ ...base, month: 11 })).toMatch(/Já existe/);
    expect(problemaNovaMeta({ ...base, regionId: 'r9' })).toMatch(/suas regiões/);
    expect(problemaNovaMeta({ ...base, toneladas: 0 })).toMatch(/toneladas/);
  });
});
