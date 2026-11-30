import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { screen, fireEvent, within } from '@testing-library/dom';
import type { DashboardData } from '../useDashboardData';

const state: { current: DashboardData } = {
  current: {
    pricings: [],
    goals: [],
    branches: [],
    loading: false,
    error: null,
    reload: vi.fn(),
  },
};
// O gráfico (Recharts) usa ResizeObserver, que o jsdom não tem.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

vi.mock('../useDashboardData', () => ({ useDashboardData: () => state.current }));
const regiao = { id: 'r1', name: 'Goiás Norte', ativo: true };
vi.mock('../../../hooks/useMyRegions', () => ({
  useMyRegions: () => ({
    options: [regiao],
    all: [regiao],
    principalId: 'r1',
    orgHasRegions: true,
    loading: false,
  }),
}));
vi.mock('../../../services/db', () => ({
  getRealizadoMetasRegiao: () => Promise.resolve(new Map([['r1', 20]])),
}));
vi.mock('../../../services/dashboardService', () => ({
  getOperacaoResumo: () =>
    Promise.resolve({
      pedidosAbertos: 3,
      saldoToneladas: 120,
      carregamentosMes: 4,
      toneladasCarregadas: 80,
      cotacoesAguardando: 2,
      propostasVigentes: 5,
      propostasVencendo: 1,
    }),
}));

import Dashboard from '../../Dashboard';
import { toPeriodKey } from '../../../utils/pricingDashboard';

const today = new Date();
const isoDay = `${toPeriodKey(today)}-05`;
const manager = { id: 'm1', name: 'Gestor', role: 'manager', permissions: {} } as never;
const seller = { id: 'u1', name: 'Ana', role: 'user', permissions: {} } as never;

const pricing = (overrides: Record<string, unknown> = {}) => ({
  id: crypto.randomUUID(),
  cod: 12,
  formattedCod: '0012',
  userId: 'm1',
  userName: 'Gestor',
  date: isoDay,
  status: 'Fechada',
  approvalStatus: 'Aprovada',
  macros: [],
  micros: [],
  factors: { totalTons: 10, client: { name: 'Fazenda Boa Vista' } },
  summary: { totalSaleValue: 20000 },
  ...overrides,
});

beforeEach(() => {
  state.current = {
    pricings: [],
    goals: [],
    branches: [],
    loading: false,
    error: null,
    reload: vi.fn(),
  };
});

describe('Dashboard', () => {
  it('mostra o esqueleto enquanto carrega (sem zeros falsos)', () => {
    state.current = { ...state.current, loading: true };
    render(<Dashboard currentUser={manager} />);
    expect(screen.getByLabelText('Carregando painel')).toBeTruthy();
    expect(screen.queryByText('Vendas fechadas')).toBeNull();
  });

  it('erro de carga mostra aviso e tentar de novo', () => {
    const reload = vi.fn();
    state.current = { ...state.current, error: 'Falhou', reload };
    render(<Dashboard currentUser={manager} />);
    expect(screen.getByRole('alert').textContent).toContain('Falhou');
    fireEvent.click(screen.getByRole('button', { name: /Tentar de novo/ }));
    expect(reload).toHaveBeenCalled();
    expect(screen.queryByText('Vendas fechadas')).toBeNull();
  });

  it('com dados: indicadores, meta da região, operação, comparativo e rankings para gestor', async () => {
    state.current = {
      ...state.current,
      pricings: [
        pricing({ regionId: 'r1' }),
        pricing({ userId: 'u9', userName: 'Equipe', regionId: 'r1' }),
      ] as never,
      goals: [
        {
          id: 'g',
          userId: 'm1',
          userName: 'Gestor',
          type: 'monthly',
          targetValue: 40,
          month: today.getMonth() + 1,
          year: today.getFullYear(),
          status: 'Aprovada',
          regionId: 'r1',
        },
      ],
    };
    render(<Dashboard currentUser={manager} />);
    expect(screen.getByText('Vendas fechadas')).toBeTruthy();
    expect(screen.getAllByText(/R\$\s*40\.000,00/).length).toBeGreaterThan(0);
    // Meta da região: 20 t realizadas (soma do banco) contra 40 t.
    expect(await screen.findAllByText('50%')).toBeTruthy();
    expect(screen.getByText(/Meta da região — Goiás Norte/)).toBeTruthy();
    expect(screen.getByText('Comparativo por região')).toBeTruthy();
    expect(await screen.findByText('Pedidos em aberto')).toBeTruthy();
    expect(screen.getAllByText('Fazenda Boa Vista').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: 'Vendedores' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Regiões' })).toBeTruthy();
  });

  it('vendedor não vê ranking de vendedores', () => {
    state.current = { ...state.current, pricings: [pricing({ userId: 'u1' })] as never };
    render(<Dashboard currentUser={seller} />);
    expect(screen.queryByRole('tab', { name: 'Vendedores' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Filiais' })).toBeTruthy();
  });

  it('ranking alterna entre valor e toneladas', () => {
    state.current = {
      ...state.current,
      pricings: [
        pricing({
          userId: 'a',
          userName: 'Valor Alto',
          factors: { totalTons: 5 },
          summary: { totalSaleValue: 90000 },
        }),
        pricing({
          userId: 'b',
          userName: 'Volume Alto',
          factors: { totalTons: 50 },
          summary: { totalSaleValue: 10000 },
        }),
      ] as never,
    };
    render(<Dashboard currentUser={manager} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Vendedores' }));
    const first = () =>
      screen.getAllByRole('listitem').find((li) => /^1\./.test(li.textContent || ''));
    expect(first()?.textContent).toContain('Valor Alto');
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Ordenar ranking por' })).getByRole('radio', {
        name: 't',
      })
    );
    expect(
      screen.getAllByRole('listitem').some((li) => /^1\.Volume Alto/.test(li.textContent || ''))
    ).toBe(true);
  });
});
