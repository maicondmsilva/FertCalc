import { describe, expect, it } from 'vitest';
import type { RawMaterial } from '../../types';
import { optimizeFormula } from '.';
import { calculateMaterialComposition } from './pricingEngine';

const material = (overrides: Partial<RawMaterial> = {}): RawMaterial => ({
  id: 'ureia',
  type: 'macro',
  name: 'Ureia',
  price: 2000,
  n: 45,
  p: 0,
  k: 0,
  s: 0,
  ca: 0,
  microGuarantees: [],
  minQty: 0,
  maxQty: 1000,
  selected: true,
  quantity: 0,
  ...overrides,
});

const filler = material({ id: 'enchimento', name: 'Enchimento', n: 0, price: 1 });
// Micro com fonte de N: 10% N e 20% Zn.
const zincoAmoniacal = material({
  id: 'zn-amoniacal',
  type: 'micro',
  name: 'Sulfato de Zinco Amoniacal',
  n: 10,
  price: 3000,
  microGuarantees: [{ name: 'Zn', value: 20 }],
});

const quantityOf = (list: RawMaterial[], id: string) =>
  list.find((item) => item.id === id)?.quantity ?? 0;

describe('Micro com fonte de NPK', () => {
  it('o N do micro marcado entra na conta e diminui a ureia', () => {
    const without = optimizeFormula({
      target: { n: 4, p: 0, k: 0 },
      macros: [material(), filler],
      micros: [],
      incompatibilityRules: [],
    });
    const withMicro = optimizeFormula({
      target: { n: 4, p: 0, k: 0 },
      targetMicros: { Zn: 0.5 },
      macros: [material(), filler],
      micros: [zincoAmoniacal],
      incompatibilityRules: [],
    });

    expect(without.feasible).toBe(true);
    expect(withMicro.feasible).toBe(true);
    // Zn 0,5% pede 25 kg do micro, que trazem 2,5 kg de N.
    expect(quantityOf(withMicro.micros, 'zn-amoniacal')).toBeCloseTo(25, 1);
    expect(quantityOf(withMicro.macros, 'ureia')).toBeLessThan(
      quantityOf(without.macros, 'ureia') - 5
    );
    expect(withMicro.composition.resultingN).toBeGreaterThanOrEqual(3.9999);
    expect(withMicro.composition.resultingN).toBeLessThan(4.99);
  });

  it('micro desmarcado não soma NPK', () => {
    const result = optimizeFormula({
      target: { n: 4, p: 0, k: 0 },
      macros: [material(), filler],
      micros: [{ ...zincoAmoniacal, selected: false }],
      incompatibilityRules: [],
    });
    expect(quantityOf(result.micros, 'zn-amoniacal')).toBe(0);
    expect(quantityOf(result.macros, 'ureia')).toBeCloseTo(88.89, 1);
  });

  it('o resumo soma o NPK do micro pela quantidade usada', () => {
    const composition = calculateMaterialComposition(
      [{ ...filler, quantity: 975 }],
      [{ ...zincoAmoniacal, quantity: 25 }]
    );
    expect(composition.resultingN).toBeCloseTo(0.25);
  });
});
