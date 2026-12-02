import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));

import { diaDoAgendamento } from '../carregamentoService';

describe('diaDoAgendamento', () => {
  it('meia-noite UTC antiga vale só o dia gravado', () => {
    expect(diaDoAgendamento('2026-12-01T00:00:00+00:00')).toEqual({ dia: '2026-12-01' });
    expect(diaDoAgendamento('2026-12-01T00:00:00Z')).toEqual({ dia: '2026-12-01' });
  });

  it('horário marcado vira dia e hora locais', () => {
    const valor = new Date(2026, 11, 4, 8, 30).toISOString();
    expect(diaDoAgendamento(valor)).toEqual({ dia: '2026-12-04', horario: '08:30' });
  });

  it('meio-dia local (só o dia) não mostra horário', () => {
    const valor = new Date(2026, 11, 4, 12, 0).toISOString();
    expect(diaDoAgendamento(valor)).toEqual({ dia: '2026-12-04' });
  });
});
