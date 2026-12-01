import { describe, expect, it } from 'vitest';
import { dataLocalIso, inicioDoMesLocal } from './dataLocal';

describe('datas no horário local', () => {
  it('usa o dia local, não o dia em UTC', () => {
    // 22h30 do dia 1º no horário local (em UTC-3 já seria dia 2 em UTC)
    const noite = new Date(2026, 11, 1, 22, 30);
    expect(dataLocalIso(noite)).toBe('2026-12-01');
  });

  it('primeiro dia do mês', () => {
    expect(inicioDoMesLocal(new Date(2026, 1, 20, 23, 59))).toBe('2026-02-01');
  });
});
