import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { FormulaBase, RawMaterial } from '../../../types';
import BetaBasesPanel from '../BetaBasesPanel';
import BetaBaseResult from '../BetaBaseResult';
import { buildCompositionTable } from '../betaCalculatorModel';
import { MAX_BASES, buildBaseSummaries, groupCompositionRows, newFormulaBase } from '../baseModel';

const mat = (id: string, quantity: number, price: number, g: Partial<RawMaterial> = {}) =>
  ({
    id,
    name: id,
    type: 'macro',
    price,
    n: 0,
    p: 0,
    k: 0,
    s: 0,
    ca: 0,
    microGuarantees: [],
    minQty: 0,
    maxQty: 1000,
    selected: true,
    quantity,
    ...g,
  }) as RawMaterial;

const base: FormulaBase = {
  id: 'b1',
  nome: 'Base 1',
  produtoIds: ['sulfato', 'ureia'],
  minKg: 500,
};
const macros = [
  mat('sulfato', 1062.5 / 3, 1500, { n: 21, s: 24 }),
  mat('ureia', 437.5 / 3, 2500, { n: 45 }),
  mat('kcl', 316.6667, 2800, { k: 60 }),
  mat('enchimento', 183.3333, 100),
];

describe('resumo da base', () => {
  it('calcula composição por tonelada de base, garantia e custo', () => {
    const [summary] = buildBaseSummaries({ bases: [base], macros, micros: [] });
    expect(summary.totalKg).toBeCloseTo(500, 3);
    expect(summary.npkLabel).toBe('28-00-00');
    const sulfato = summary.items.find((item) => item.id === 'sulfato')!;
    expect(sulfato.kgPerTon).toBeCloseTo(708.33, 1);
    expect(summary.guarantees.find((item) => item.label === 'S')?.value).toBeCloseTo(17, 2);
    expect(summary.costPerTon).toBeCloseTo(1791.67, 1);
  });

  it('agrupa os produtos da base na composição da batida', () => {
    const summaries = buildBaseSummaries({ bases: [base], macros, micros: [] });
    const groups = groupCompositionRows(
      buildCompositionTable({ macros, micros: [] }).rows,
      summaries,
      [base]
    );
    expect(groups[0].kind).toBe('base');
    if (groups[0].kind === 'base') {
      expect(groups[0].rows.map((row) => row.id).sort()).toEqual(['sulfato', 'ureia']);
      expect(groups[0].quantity).toBeCloseTo(500, 3);
    }
    expect(groups.filter((group) => group.kind === 'row')).toHaveLength(2);
  });

  it('base sem quantidade não aparece no resultado', () => {
    const empty = buildBaseSummaries({
      bases: [{ ...base, produtoIds: ['nada'] }],
      macros,
      micros: [],
    });
    expect(empty).toHaveLength(0);
  });

  it('nomeia a próxima base', () => {
    expect(newFormulaBase([base]).nome).toBe('Base 2');
  });
});

describe('painel Bases', () => {
  it('adiciona produto à base pela busca', () => {
    const onChange = vi.fn();
    const { getByLabelText, getByText } = render(
      <BetaBasesPanel
        bases={[{ ...base, produtoIds: [] }]}
        products={macros}
        onChange={onChange}
        onClose={() => {}}
      />
    );
    fireEvent.change(getByLabelText('Buscar produto para Base 1'), { target: { value: 'ure' } });
    fireEvent.click(getByText('ureia'));
    expect(onChange).toHaveBeenCalledWith([{ ...base, produtoIds: ['ureia'] }], undefined);
  });

  it('tirar produto da base devolve o produto à lista', () => {
    const onChange = vi.fn();
    const { getByLabelText } = render(
      <BetaBasesPanel bases={[base]} products={macros} onChange={onChange} onClose={() => {}} />
    );
    fireEvent.click(getByLabelText('Tirar ureia da base'));
    expect(onChange).toHaveBeenCalledWith([{ ...base, produtoIds: ['sulfato'] }], ['ureia']);
  });

  it(`permite até ${MAX_BASES} bases`, () => {
    const second = { ...base, id: 'b2', nome: 'Base 2', produtoIds: [] };
    const { queryByText, rerender } = render(
      <BetaBasesPanel bases={[base]} products={macros} onChange={() => {}} onClose={() => {}} />
    );
    expect(queryByText('Adicionar outra base')).not.toBeNull();
    rerender(
      <BetaBasesPanel
        bases={[base, second]}
        products={macros}
        onChange={() => {}}
        onClose={() => {}}
      />
    );
    expect(queryByText('Adicionar outra base')).toBeNull();
  });

  it('mostra o resultado da base por tonelada', () => {
    const [summary] = buildBaseSummaries({ bases: [base], macros, micros: [] });
    const { container } = render(<BetaBaseResult base={summary} currency="BRL" />);
    expect(container.textContent).toContain('Base 1 · 28-00-00');
    expect(container.textContent).toContain('708,33 kg');
    expect(container.textContent).toContain('Total da base');
  });
});
