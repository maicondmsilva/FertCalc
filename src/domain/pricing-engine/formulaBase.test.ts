import { describe, expect, it } from 'vitest';
import type { PricingFactors, RawMaterial, TargetFormula } from '../../types';
import { calculateTargetFormula } from '.';
import {
  optimizeFormula,
  roundFormulaBatch,
  type FormulaOptimizationInput,
} from './optimizationEngine';

const mat = (
  id: string,
  price: number,
  g: Partial<Pick<RawMaterial, 'n' | 'p' | 'k' | 's' | 'ca' | 'microGuarantees'>> = {},
  limits: { minQty?: number; maxQty?: number; selected?: boolean } = {}
): RawMaterial => ({
  id,
  name: id,
  type: 'macro',
  price,
  n: g.n ?? 0,
  p: g.p ?? 0,
  k: g.k ?? 0,
  s: g.s ?? 0,
  ca: g.ca ?? 0,
  microGuarantees: g.microGuarantees ?? [],
  minQty: limits.minQty ?? 0,
  maxQty: limits.maxQty ?? 1000,
  selected: limits.selected ?? true,
  quantity: 0,
});

const qty = (materials: RawMaterial[], id: string) =>
  materials.find((material) => material.id === id)?.quantity ?? 0;

const sum = (materials: RawMaterial[], ids: string[]) =>
  ids.reduce((total, id) => total + qty(materials, id), 0);

describe('Base: exemplo 1 (sulfato + ureia na fórmula 14-00-19 com 1 kg de UHF)', () => {
  const macros = [
    mat('sulfato', 1500, { n: 21, s: 24 }),
    mat('ureia', 2500, { n: 45 }),
    mat('kcl', 2800, { k: 60 }),
    mat('enchimento', 100),
  ];
  const micros = [{ ...mat('uhf', 9000, {}, { minQty: 1, maxQty: 1 }), type: 'micro' as const }];
  const input = (base: { minKg?: number; maxKg?: number }): FormulaOptimizationInput => ({
    target: { n: 14, p: 0, k: 19 },
    macros,
    micros,
    incompatibilityRules: [],
    bases: [{ id: 'b1', materialIds: ['sulfato', 'ureia'], ...base }],
  });

  it('com a base de no mínimo 500 kg, a base sai com N perto de 28 e fecha a fórmula', () => {
    const result = optimizeFormula(input({ minKg: 500 }));
    expect(result.feasible).toBe(true);
    const all = [...result.macros, ...result.micros];
    const baseKg = sum(all, ['sulfato', 'ureia']);
    expect(baseKg).toBeGreaterThanOrEqual(500 - 1e-6);
    const baseN = (qty(all, 'sulfato') * 21 + qty(all, 'ureia') * 45) / baseKg;
    expect(baseN).toBeGreaterThan(27.9);
    expect(baseN).toBeLessThanOrEqual(29.98);
    expect(qty(all, 'uhf')).toBeCloseTo(1);
    expect(result.composition.resultingN).toBeGreaterThanOrEqual(13.999);
    expect(result.composition.resultingK).toBeGreaterThanOrEqual(18.999);
  });

  it('respeita o máximo da base na fórmula', () => {
    const result = optimizeFormula(input({ minKg: 500, maxKg: 520 }));
    expect(result.feasible).toBe(true);
    expect(sum(result.macros, ['sulfato', 'ureia'])).toBeLessThanOrEqual(520 + 1e-6);
  });

  it('não fecha quando a base não cabe nos limites', () => {
    // 14 de N exige ao menos ~311 kg de ureia; a base limitada a 200 kg não alcança.
    const result = optimizeFormula(input({ maxKg: 200 }));
    expect(result.feasible).toBe(false);
  });

  it('produto da base entra só pela base (não aparece fora dos limites dela)', () => {
    const result = optimizeFormula(input({ minKg: 500, maxKg: 500 }));
    expect(result.feasible).toBe(true);
    expect(sum(result.macros, ['sulfato', 'ureia'])).toBeCloseTo(500, 4);
  });
});

describe('Base: exemplo 2 (Boro 5 com Boro 10 e carregador)', () => {
  const macros = [
    mat('carbonato', 300, { ca: 30 }),
    mat('fosfato_00_21', 1200, { p: 21 }),
    mat('enchimento', 100),
  ];
  // Boro 10 com no máximo 550 kg por tonelada de base (a base é ~Boro 5).
  const boro10 = {
    ...mat('boro10', 4000, { microGuarantees: [{ name: 'B', value: 10 }] }, { maxQty: 550 }),
    type: 'micro' as const,
  };
  const input = (p: number): FormulaOptimizationInput => ({
    target: { n: 0, p, k: 0 },
    targetMicros: { B: 0.5 },
    macros,
    micros: [boro10],
    incompatibilityRules: [],
    bases: [{ id: 'boro5', materialIds: ['boro10', 'carbonato', 'fosfato_00_21'], minKg: 100 }],
  });

  it('sem P na fórmula, a base usa o carbonato (mais barato) como carregador', () => {
    const result = optimizeFormula(input(0));
    expect(result.feasible).toBe(true);
    expect(qty(result.macros, 'carbonato')).toBeGreaterThan(0);
    expect(qty(result.macros, 'fosfato_00_21')).toBeCloseTo(0, 6);
    const baseKg = qty(result.micros, 'boro10') + qty(result.macros, 'carbonato');
    // Boro 10 respeita 550 kg por tonelada de base.
    expect(qty(result.micros, 'boro10') / baseKg).toBeLessThanOrEqual(0.55 + 1e-9);
  });

  it('com P na fórmula, a base troca o carregador para o 00-21', () => {
    const result = optimizeFormula(input(2));
    expect(result.feasible).toBe(true);
    expect(qty(result.macros, 'fosfato_00_21')).toBeGreaterThan(90);
    expect(qty(result.macros, 'carbonato')).toBeCloseTo(0, 6);
    expect(result.composition.resultingP).toBeGreaterThanOrEqual(1.999);
  });
});

describe('Base: limites por tonelada de base', () => {
  const macros = [
    mat('sulfato', 1500, { n: 21, s: 24 }),
    mat('ureia', 2500, { n: 45 }),
    mat('enchimento', 100),
  ];

  it('produto fixo na base (mín = máx) fica na proporção exata', () => {
    const result = optimizeFormula({
      target: { n: 10, p: 0, k: 0 },
      macros: macros.map((material) =>
        material.id === 'ureia' ? { ...material, minQty: 240, maxQty: 240 } : material
      ),
      micros: [],
      incompatibilityRules: [],
      bases: [{ id: 'b', materialIds: ['sulfato', 'ureia'] }],
    });
    expect(result.feasible).toBe(true);
    const baseKg = sum(result.macros, ['sulfato', 'ureia']);
    expect(qty(result.macros, 'ureia') / baseKg).toBeCloseTo(0.24, 6);
  });

  it('mínimo do produto vale por tonelada de base quando ele entra', () => {
    const result = optimizeFormula({
      target: { n: 10, p: 0, k: 0 },
      macros: macros.map((material) =>
        material.id === 'sulfato' ? { ...material, minQty: 400 } : material
      ),
      micros: [],
      incompatibilityRules: [],
      bases: [{ id: 'b', materialIds: ['sulfato', 'ureia'], minKg: 300 }],
    });
    expect(result.feasible).toBe(true);
    const baseKg = sum(result.macros, ['sulfato', 'ureia']);
    const sulfato = qty(result.macros, 'sulfato');
    if (sulfato > 1e-6) expect(sulfato / baseKg).toBeGreaterThanOrEqual(0.4 - 1e-9);
  });

  it('arredonda a batida com base em kg inteiros', () => {
    const input: FormulaOptimizationInput = {
      target: { n: 14, p: 0, k: 0 },
      macros,
      micros: [],
      incompatibilityRules: [],
      bases: [{ id: 'b', materialIds: ['sulfato', 'ureia'], minKg: 500 }],
    };
    const lp = optimizeFormula(input);
    const rounded = roundFormulaBatch(input, lp);
    expect(rounded.feasible).toBe(true);
    rounded.macros.forEach((material) => expect(Number.isInteger(material.quantity)).toBe(true));
    expect(sum(rounded.macros, ['sulfato', 'ureia'])).toBeGreaterThanOrEqual(500);
  });
});

describe('Base no cálculo da fórmula (calculadora)', () => {
  const factors = {
    factor: 1,
    discount: 0,
    margin: 0,
    freight: 0,
    tipoFrete: 'FOB',
    taxRate: 0,
    commission: 0,
    monthlyInterestRate: 0,
    dueDate: '',
    exemptCurrentMonth: false,
    totalTons: 1,
  } as unknown as PricingFactors;

  it('produto da base entra mesmo desmarcado na lista', () => {
    const calculation: TargetFormula = {
      id: 'c1',
      formula: '10-00-00',
      selected: true,
      factors,
      macros: [
        mat('sulfato', 1500, { n: 21, s: 24 }, { selected: false }),
        mat('ureia', 2500, { n: 45 }, { selected: false }),
        mat('enchimento', 100),
      ],
      micros: [],
      bases: [{ id: 'b', nome: 'Base 1', produtoIds: ['sulfato', 'ureia'], minKg: 400 }],
    };
    const result = calculateTargetFormula({
      calculation,
      defaultMacros: [],
      defaultMicros: [],
      microsInGear: true,
      incompatibilityRules: [],
    });
    expect(result.issue).toBeUndefined();
    const macros = result.calculation.macros;
    expect(sum(macros, ['sulfato', 'ureia'])).toBeGreaterThanOrEqual(400 - 1e-6);
    expect(result.calculation.summary?.resultingN).toBeGreaterThanOrEqual(9.999);
  });

  it('base sem produtos é ignorada', () => {
    const calculation: TargetFormula = {
      id: 'c2',
      formula: '45-00-00',
      selected: true,
      factors,
      macros: [mat('ureia', 2500, { n: 45 })],
      micros: [],
      bases: [{ id: 'b', nome: 'Base 1', produtoIds: [], minKg: 400 }],
    };
    const result = calculateTargetFormula({
      calculation,
      defaultMacros: [],
      defaultMicros: [],
      microsInGear: true,
      incompatibilityRules: [],
    });
    expect(result.issue).toBeUndefined();
    expect(qty(result.calculation.macros, 'ureia')).toBeCloseTo(1000);
  });
});
