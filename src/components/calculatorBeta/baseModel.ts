import type { FormulaBase, RawMaterial, TargetFormula } from '../../types';
import {
  materialGuaranteePercentages,
  type CompositionRow,
  type GuaranteeContribution,
} from './betaCalculatorModel';

/** Quantas bases cada fórmula pode ter. */
export const MAX_BASES = 2;

const numeric = (value: unknown): number => Number(value) || 0;

export interface BaseItem {
  id: string;
  name: string;
  /** kg do produto na fórmula. */
  kgInFormula: number;
  /** kg do produto em uma tonelada de base. */
  kgPerTon: number;
  /** Participação na base (%). */
  percent: number;
}

export interface BaseSummary {
  id: string;
  nome: string;
  /** "28-00-00": N-P-K da base, cortado no inteiro (como o nome de uma fórmula). */
  npkLabel: string;
  /** Garantias da base (% em uma tonelada de base). */
  guarantees: GuaranteeContribution[];
  /** kg da base na fórmula. */
  totalKg: number;
  /** Valor da base na batida (soma dos produtos). */
  value: number;
  /** Custo da base por tonelada de base. */
  costPerTon: number;
  items: BaseItem[];
}

/** Produto → base (id) da fórmula. */
export function baseMemberMap(bases: FormulaBase[] = []): Map<string, string> {
  const map = new Map<string, string>();
  bases.forEach((base) =>
    (base.produtoIds || []).forEach((id) => {
      if (!map.has(id)) map.set(id, base.id);
    })
  );
  return map;
}

const truncatedNpk = (value: number) =>
  String(Math.max(0, Math.floor(value + 1e-4))).padStart(2, '0');

/**
 * Resultado de cada base: composição por tonelada de base, garantias e custo,
 * a partir das quantidades calculadas na fórmula.
 */
export function buildBaseSummaries(
  calculation: Pick<TargetFormula, 'bases' | 'macros' | 'micros'>
): BaseSummary[] {
  const materials = [...(calculation.macros || []), ...(calculation.micros || [])];
  return (calculation.bases || [])
    .map((base) => {
      const members = (base.produtoIds || [])
        .map((id) => materials.find((material) => material.id === id))
        .filter((material): material is RawMaterial => Boolean(material))
        .filter((material) => numeric(material.quantity) > 1e-9);
      const totalKg = members.reduce((total, material) => total + numeric(material.quantity), 0);
      const value = members.reduce(
        (total, material) => total + (numeric(material.quantity) / 1000) * numeric(material.price),
        0
      );
      const guaranteeMap = new Map<string, number>();
      members.forEach((material) =>
        materialGuaranteePercentages(material).forEach((guarantee) => {
          guaranteeMap.set(
            guarantee.label,
            (guaranteeMap.get(guarantee.label) ?? 0) +
              (totalKg > 0 ? (numeric(material.quantity) * guarantee.value) / totalKg : 0)
          );
        })
      );
      const guarantees = [...guaranteeMap.entries()]
        .map(([label, amount]) => ({ label, value: amount }))
        .filter((item) => item.value > 0);
      const percentOf = (label: string) =>
        guarantees.find((item) => item.label === label)?.value ?? 0;
      return {
        id: base.id,
        nome: base.nome,
        npkLabel: ['N', 'P', 'K'].map((label) => truncatedNpk(percentOf(label))).join('-'),
        guarantees,
        totalKg,
        value,
        costPerTon: totalKg > 0 ? (value / totalKg) * 1000 : 0,
        items: members
          .map((material) => {
            const kgInFormula = numeric(material.quantity);
            const share = totalKg > 0 ? kgInFormula / totalKg : 0;
            return {
              id: material.id,
              name: material.name,
              kgInFormula,
              kgPerTon: share * 1000,
              percent: share * 100,
            };
          })
          .sort((left, right) => right.kgPerTon - left.kgPerTon),
      };
    })
    .filter((summary) => summary.totalKg > 0);
}

export type CompositionGroup =
  | { kind: 'row'; row: CompositionRow }
  | {
      kind: 'base';
      base: BaseSummary;
      /** Soma das linhas da base: kg, %, valor e pontos de garantia na fórmula. */
      quantity: number;
      percent: number;
      value: number;
      guarantees: GuaranteeContribution[];
      rows: CompositionRow[];
    };

/** Linhas da composição com os produtos de cada base agrupados sob ela (bases primeiro). */
export function groupCompositionRows(
  rows: CompositionRow[],
  bases: BaseSummary[],
  formulaBases: FormulaBase[] = []
): CompositionGroup[] {
  const members = baseMemberMap(formulaBases);
  const baseGroups: CompositionGroup[] = bases.map((base) => {
    const baseRows = rows.filter((row) => members.get(row.id) === base.id);
    const guaranteeMap = new Map<string, number>();
    baseRows.forEach((row) =>
      row.guarantees.forEach((item) =>
        guaranteeMap.set(item.label, (guaranteeMap.get(item.label) ?? 0) + item.value)
      )
    );
    return {
      kind: 'base',
      base,
      rows: baseRows,
      quantity: baseRows.reduce((total, row) => total + row.quantity, 0),
      percent: baseRows.reduce((total, row) => total + row.percent, 0),
      value: baseRows.reduce((total, row) => total + row.value, 0),
      guarantees: [...guaranteeMap.entries()].map(([label, value]) => ({ label, value })),
    };
  });
  const loose: CompositionGroup[] = rows
    .filter((row) => !members.has(row.id) || !bases.some((base) => base.id === members.get(row.id)))
    .map((row) => ({ kind: 'row', row }));
  return [...baseGroups, ...loose];
}

/** Próxima base vazia ("Base 1", "Base 2"). */
export function newFormulaBase(existing: FormulaBase[] = []): FormulaBase {
  const used = new Set(existing.map((base) => base.nome));
  let number = existing.length + 1;
  while (used.has(`Base ${number}`)) number += 1;
  return {
    id: `base-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
    nome: `Base ${number}`,
    produtoIds: [],
  };
}
