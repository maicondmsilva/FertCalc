import { describe, expect, it } from 'vitest';
import { applyCommercialWaterfall } from './commercialWaterfall';
import { calculateProfitability } from './profitabilityEngine';

// Pedido 628000 do ERP: venda R$ 2.296/t, frete CIF 140, custo 2.420,0139,
// juros 1,8% a.m. de 31/12/2026 a 30/01/2027 (30 dias), sem comissão.
const pedido628000 = {
  unitaryPrice: 2296,
  factor: 1,
  baseCost: 2420.0139,
  freightDeduction: 140,
  commissionRate: 0,
  interestRate: 1.8,
  taxRate: 0,
  dueDate: '2027-01-30',
  interestStartDate: '2026-12-31',
};
const hoje = { today: new Date(2026, 11, 2, 10, 0) };

describe('juros elevado na rentabilidade', () => {
  it('reproduz o pedido 628000 do ERP: −304,61 e −12,59%', () => {
    const r = calculateProfitability({ ...pedido628000, jurosElevado: true }, hoje);
    expect(r.daysOfInterest).toBe(30);
    expect(r.profitability).toBeCloseTo(-304.61, 2);
    expect(Math.round(r.profitabilityPercent * 100) / 100).toBe(-12.59);
    expect(r.taxDeduction).toBe(0);
  });

  it('desligado mantém o cálculo atual', () => {
    const r = calculateProfitability(pedido628000, hoje);
    expect(r.profitability).toBeCloseTo(-302.13, 2);
  });

  it('tira a comissão sobre o preço antes dos juros', () => {
    const r = calculateProfitability(
      { ...pedido628000, commissionRate: 2, jurosElevado: true },
      hoje
    );
    expect(r.commissionDeduction).toBe(45.92);
    expect(r.netRevenue).toBeCloseTo((2296 - 45.92) / 1.018 - 140, 1);
  });

  it('respeita a isenção do mês atual', () => {
    const r = calculateProfitability(
      {
        ...pedido628000,
        interestStartDate: undefined,
        exemptCurrentMonth: true,
        jurosElevado: true,
      },
      hoje
    );
    expect(r.daysOfInterest).toBe(29);
  });
});

describe('juros elevado na formação do preço', () => {
  const base = {
    adjustedCost: 2420.01,
    discount: 300,
    monthlyInterestRate: 1.8,
    interestDays: 30,
    freight: 140,
  };

  it('acrescenta os juros também sobre o frete', () => {
    const r = applyCommercialWaterfall({ ...base, interestOnFreight: true });
    expect(r.finalPrice).toBe(2300.69);
    expect(r.freightValue).toBe(140);
  });

  it('desligado mantém o cálculo atual', () => {
    expect(applyCommercialWaterfall(base).finalPrice).toBe(2298.17);
    expect(applyCommercialWaterfall({ ...base, interestOnFreight: false }).finalPrice).toBe(
      2298.17
    );
  });
});
