import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));

import { diaDoAgendamento } from '../carregamentoService';

describe('diaDoAgendamento', () => {
  it('meia-noite UTC antiga vale o dia gravado', () => {
    expect(diaDoAgendamento('2026-12-01T00:00:00+00:00')).toEqual({ dia: '2026-12-01' });
    expect(diaDoAgendamento('2026-12-01T00:00:00Z')).toEqual({ dia: '2026-12-01' });
  });

  it('agendamento gravado ao meio-dia local cai no próprio dia', () => {
    const valor = new Date(2026, 11, 4, 12, 0).toISOString();
    expect(diaDoAgendamento(valor)).toEqual({ dia: '2026-12-04' });
  });
});
