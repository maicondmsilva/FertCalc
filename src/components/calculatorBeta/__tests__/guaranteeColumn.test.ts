import { describe, expect, it } from 'vitest';
import type { RawMaterial, TargetFormula } from '../../../types';
import {
  buildCompositionTable,
  formatGuaranteePoints,
  materialGuaranteePercentages,
} from '../betaCalculatorModel';
import { calculateTargetFormula } from '../../../domain/pricing-engine';

const mat = (id: string, extra: Partial<RawMaterial>): RawMaterial =>
  ({
    id,
    name: id,
    type: 'macro',
    price: 1000,
    n: 0,
    p: 0,
    k: 0,
    s: 0,
    ca: 0,
    microGuarantees: [],
    minQty: 0,
    maxQty: 1000,
    selected: true,
    quantity: 0,
    ...extra,
  }) as RawMaterial;

describe('coluna Garantia da composição', () => {
  it('mostra só os nutrientes que o produto tem, pela sigla', () => {
    expect(materialGuaranteePercentages(mat('kcl', { k: 60 }))).toEqual([
      { label: 'K', value: 60 },
    ]);
    expect(
      materialGuaranteePercentages(
        mat('sulf_zinco', { s: 10, microGuarantees: [{ name: 'Zinco', value: 20 }] })
      ).map((item) => item.label)
    ).toEqual(['S', 'Zn']);
    expect(materialGuaranteePercentages(mat('filler', {}))).toEqual([]);
  });

  it('calcula os pontos que cada produto leva à fórmula', () => {
    const table = buildCompositionTable({
      macros: [
        mat('kcl', { k: 60, quantity: 250 }),
        mat('map', { n: 11, p: 52, quantity: 146 }),
        mat('filler', { quantity: 604 }),
      ],
      micros: [],
    });
    const kcl = table.rows.find((row) => row.id === 'kcl')!;
    expect(kcl.guarantees).toEqual([{ label: 'K', value: 15 }]);
    const map = table.rows.find((row) => row.id === 'map')!;
    expect(map.guarantees.map((g) => [g.label, g.value.toFixed(2)])).toEqual([
      ['N', '1.61'],
      ['P', '7.59'],
    ]);
  });

  it('formata como as garantias obtidas: corta as casas (três só se daria 0,00)', () => {
    expect(formatGuaranteePoints(15)).toBe('15,00');
    expect(formatGuaranteePoints(0.0125)).toBe('0,01');
    expect(formatGuaranteePoints(0.0045)).toBe('0,004');
    expect(formatGuaranteePoints(5.026)).toBe('5,02');
  });
});

describe('calculateTargetFormula com Arredondar batida', () => {
  const macros = [
    mat('ureia', { n: 45, price: 2890 }),
    mat('map', { n: 11, p: 52, price: 3850 }),
    mat('kcl', { k: 60, price: 2650 }),
    mat('filler', { price: 150 }),
  ];
  const calc = (arredondarBatida: boolean) =>
    calculateTargetFormula({
      calculation: {
        id: 'f1',
        formula: '05-20-10',
        selected: true,
        macros,
        micros: [],
        factors: {} as TargetFormula['factors'],
        arredondarBatida,
      } as TargetFormula,
      defaultMacros: macros,
      defaultMicros: [],
      microsInGear: false,
      incompatibilityRules: [],
    }).calculation;

  it('ligado: kg inteiros e guarda as quantidades com decimais', () => {
    const result = calc(true);
    expect(result.macros.every((m) => Number.isInteger(m.quantity))).toBe(true);
    expect(result.arredondamento?.status).toBe('mesmos_produtos');
    expect(
      Object.values(result.arredondamento!.quantidadesSemArredondar).some(
        (q) => !Number.isInteger(q)
      )
    ).toBe(true);
  });

  it('desligado: cálculo atual, sem arredondamento', () => {
    const result = calc(false);
    expect(result.arredondamento).toBeUndefined();
    expect(result.macros.some((m) => !Number.isInteger(m.quantity))).toBe(true);
  });
});
