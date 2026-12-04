import { describe, expect, it } from 'vitest';
import type { RawMaterial } from '../../types';
import {
  isWithinGuaranteeRange,
  optimizeFormula,
  roundFormulaBatch,
  type FormulaOptimizationInput,
} from './optimizationEngine';

const mat = (
  id: string,
  price: number,
  g: Partial<Pick<RawMaterial, 'n' | 'p' | 'k' | 's' | 'ca'>> = {},
  limits: { minQty?: number; maxQty?: number } = {}
): RawMaterial =>
  ({
    id,
    name: id,
    type: 'macro',
    price,
    n: g.n ?? 0,
    p: g.p ?? 0,
    k: g.k ?? 0,
    s: g.s ?? 0,
    ca: g.ca ?? 0,
    microGuarantees: [],
    minQty: limits.minQty ?? 0,
    maxQty: limits.maxQty ?? 1000,
    selected: true,
    quantity: 0,
  }) as RawMaterial;

const catalogo = [
  mat('ureia', 2890, { n: 45 }),
  mat('sulf_amonio', 1990, { n: 20.5, s: 23 }),
  mat('map', 3850, { n: 11, p: 52 }),
  mat('dap', 3700, { n: 18, p: 46 }),
  mat('ssp', 1450, { p: 18, s: 10, ca: 16 }),
  mat('tsp', 3100, { p: 45, ca: 10 }),
  mat('kcl', 2650, { k: 60 }),
  mat('gesso', 420, { s: 15, ca: 18 }),
  mat('filler', 150),
  mat('fosf_reativo', 1200, { p: 29, ca: 30 }, { maxQty: 300 }),
];

const entrada = (
  n: number,
  p: number,
  k: number,
  macros = catalogo,
  targetS = 0
): FormulaOptimizationInput => ({
  target: { n, p, k },
  targetS,
  macros,
  micros: [],
  incompatibilityRules: [],
});

const arredondar = (input: FormulaOptimizationInput) => {
  const lp = optimizeFormula(input);
  expect(lp.feasible).toBe(true);
  return { lp, rounded: roundFormulaBatch(input, lp) };
};

describe('arredondar batida (kg inteiros)', () => {
  it.each([
    [5, 25, 15, 0],
    [10, 10, 10, 5],
    [4, 14, 8, 0],
    [8, 28, 16, 0],
    [12, 6, 12, 8],
  ])('%i-%i-%i fecha em kg inteiros, total 1000 e dentro da faixa', (n, p, k, s) => {
    const { rounded } = arredondar(entrada(n, p, k, catalogo, s));
    expect(rounded.feasible).toBe(true);
    const all = [...rounded.macros, ...rounded.micros];
    all.forEach((m) => expect(Number.isInteger(m.quantity)).toBe(true));
    expect(all.reduce((t, m) => t + m.quantity, 0)).toBe(1000);
    const c = rounded.composition;
    expect(isWithinGuaranteeRange(n, c.resultingN)).toBe(true);
    expect(isWithinGuaranteeRange(p, c.resultingP)).toBe(true);
    expect(isWithinGuaranteeRange(k, c.resultingK)).toBe(true);
    expect(rounded.macros.find((m) => m.id === 'fosf_reativo')!.quantity).toBeLessThanOrEqual(300);
  });

  it('mantém os mesmos produtos quando fecha com eles', () => {
    const { lp, rounded } = arredondar(entrada(12, 6, 12, catalogo, 8));
    const usados = (list: RawMaterial[]) =>
      list
        .filter((m) => m.quantity > 0)
        .map((m) => m.id)
        .sort();
    expect(rounded.status).toBe('mesmos_produtos');
    expect(usados(rounded.macros)).toEqual(usados(lp.macros));
  });

  it('respeita mínimo e máximo de cada produto (inclusive com decimais)', () => {
    const lista = catalogo.map((m) => (m.id === 'kcl' ? { ...m, minQty: 200.5, maxQty: 260 } : m));
    const { rounded } = arredondar(entrada(5, 25, 15, lista));
    const kcl = rounded.macros.find((m) => m.id === 'kcl')!.quantity;
    expect(kcl).toBeGreaterThanOrEqual(201);
    expect(kcl).toBeLessThanOrEqual(260);
  });

  it('acrescenta um produto disponível quando os mesmos não fecham em kg inteiros', () => {
    // Ureia limitada a 222,5 kg: 10 de N pede 222,22 kg, e 223 passa do máximo.
    const lista = [
      mat('ureia', 2000, { n: 45 }, { maxQty: 222.5 }),
      mat('filler', 150),
      mat('nitrato', 2600, { n: 33 }),
    ];
    const { lp, rounded } = arredondar(entrada(10, 0, 0, lista));
    expect(lp.macros.find((m) => m.id === 'nitrato')!.quantity).toBe(0);
    expect(rounded.feasible).toBe(true);
    expect(rounded.status).toBe('trocou_produtos');
    expect(rounded.addedIds).toEqual(['nitrato']);
  });

  it('produto fixo quebrado fica como informado e a sobra vai para o produto mais barato', () => {
    const lista = [
      mat('ureia', 2890, { n: 45 }),
      mat('filler', 150),
      mat('fixo', 500, {}, { minQty: 100.5, maxQty: 100.5 }),
    ];
    const { rounded } = arredondar(entrada(10, 0, 0, lista));
    expect(rounded.feasible).toBe(true);
    const q = (id: string) => rounded.macros.find((m) => m.id === id)!.quantity;
    expect(q('fixo')).toBe(100.5);
    expect(Number.isInteger(q('ureia'))).toBe(true);
    expect(q('filler') % 1).toBeCloseTo(0.5, 6);
    expect(q('ureia') + q('filler') + q('fixo')).toBeCloseTo(1000, 6);
    expect(rounded.remainder).toEqual({ kg: 0.5, materialId: 'filler', fixedTotal: 100.5 });
  });

  it('soma de vários fixos quebrados: sobra única, total 1000 e faixa respeitada', () => {
    const lista = [
      ...catalogo,
      mat('zinco', 6000, { s: 17 }, { minQty: 2.35, maxQty: 2.35 }),
      mat('boro', 5000, {}, { minQty: 1.5, maxQty: 1.5 }),
    ];
    const { rounded } = arredondar(entrada(5, 25, 15, lista));
    expect(rounded.feasible).toBe(true);
    expect(rounded.remainder?.kg).toBeCloseTo(0.15, 6);
    const all = [...rounded.macros, ...rounded.micros];
    expect(all.reduce((t, m) => t + m.quantity, 0)).toBeCloseTo(1000, 6);
    const quebrados = all.filter((m) => m.quantity > 0 && !Number.isInteger(m.quantity));
    expect(quebrados.map((m) => m.id).sort()).toEqual(
      ['boro', 'zinco', rounded.remainder!.materialId].sort()
    );
    expect(isWithinGuaranteeRange(5, rounded.composition.resultingN)).toBe(true);
  });

  it('a sobra não vai para produto que passaria da faixa', () => {
    // Sem filler: a sobra precisa ir para um produto que não estoure N, P ou K.
    const lista = [
      mat('ureia', 2890, { n: 45 }),
      mat('sam', 1990, { n: 20.5, s: 23 }),
      mat('kcl', 2650, { k: 60 }),
      mat('x', 900, {}, { minQty: 50.7, maxQty: 50.7 }),
    ];
    const { rounded } = arredondar(entrada(20, 0, 20, lista));
    expect(rounded.feasible).toBe(true);
    const c = rounded.composition;
    expect(isWithinGuaranteeRange(20, c.resultingN)).toBe(true);
    expect(isWithinGuaranteeRange(20, c.resultingK)).toBe(true);
    expect(c.totalWeight).toBeCloseTo(1000, 6);
  });
});
