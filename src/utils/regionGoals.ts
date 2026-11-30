import type { Goal, Region } from '../types';

export const NOMES_MES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export const mesAno = (month?: number, year?: number) =>
  month && year ? `${NOMES_MES[month - 1].slice(0, 3)}/${year}` : String(year ?? '');

export interface ProgressoMeta {
  meta: number;
  realizado: number;
  percentual: number | null;
  falta: number;
}

/** Progresso de uma meta de toneladas. */
export function progressoMeta(meta: number, realizado: number): ProgressoMeta {
  const alvo = Number(meta) || 0;
  const feito = Math.max(0, Number(realizado) || 0);
  return {
    meta: alvo,
    realizado: feito,
    percentual: alvo > 0 ? (feito / alvo) * 100 : null,
    falta: Math.max(0, alvo - feito),
  };
}

/** Meta aprovada da região no mês (ou null). */
export function metaAprovadaDaRegiao(
  goals: Goal[],
  regionId: string,
  year: number,
  month: number
): Goal | null {
  return (
    goals.find(
      (goal) =>
        goal.regionId === regionId &&
        goal.type === 'monthly' &&
        goal.year === year &&
        goal.month === month &&
        goal.status === 'Aprovada'
    ) ?? null
  );
}

/** Metas por região (as antigas, por vendedor, ficam de fora), mais recentes primeiro. */
export function metasDeRegiao(goals: Goal[]): Goal[] {
  return goals
    .filter((goal) => Boolean(goal.regionId))
    .sort(
      (left, right) =>
        right.year - left.year ||
        (right.month || 0) - (left.month || 0) ||
        (left.regionName || '').localeCompare(right.regionName || '', 'pt-BR')
    );
}

/** Problema que impede criar a meta (ou null). */
export function problemaNovaMeta(input: {
  regionId: string;
  month: number;
  year: number;
  toneladas: number;
  regioes: Region[];
  existentes: Goal[];
}): string | null {
  if (!input.regionId) return 'Escolha a região.';
  if (!(input.toneladas > 0)) return 'Informe a meta em toneladas.';
  if (!input.month || !input.year) return 'Escolha o mês.';
  if (!input.regioes.some((region) => region.id === input.regionId))
    return 'Você só pode criar metas nas suas regiões.';
  const repetida = input.existentes.some(
    (goal) =>
      goal.regionId === input.regionId &&
      goal.year === input.year &&
      goal.month === input.month &&
      goal.status !== 'Reprovada'
  );
  return repetida ? 'Já existe meta para esta região neste mês.' : null;
}
