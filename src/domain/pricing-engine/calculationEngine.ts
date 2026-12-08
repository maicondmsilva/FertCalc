import type { IncompatibilityRule, RawMaterial, TargetFormula } from '../../types';
import { applyProdutosLivresToMaterials, getCalculationMode } from '../../utils/calculationMode';
import { formatNPK } from '../../utils/formatters';
import {
  getMissingSelectedMicronutrientSources,
  getSecondaryNutrientTarget,
  isMagnesiumGuarantee,
  isSecondaryNutrientGuarantee,
} from '../../utils/micronutrients';
import { hasFormulaTarget, parseFormulaTarget } from './formulaEngine';
import { approximateFormula } from './formulaApproximationEngine';
import { optimizeFormula, roundFormulaBatch, type OptimizationBase } from './optimizationEngine';
import {
  diagnoseFormulaInfeasibility,
  type OptimizationDiagnostic,
} from './optimizationDiagnostics';
import { calculatePricingSummary } from './pricingEngine';

export type CalculationIssue =
  | { code: 'EMPTY_FREE_PRODUCTS' }
  | { code: 'UNKNOWN_FREE_PRODUCT'; productId: string }
  | { code: 'MISSING_MICRO_TARGET_SOURCE'; micronutrients: string[] }
  | { code: 'INFEASIBLE_FORMULA'; formula: string; diagnostics: OptimizationDiagnostic[] };

export interface CalculateTargetFormulaInput {
  calculation: TargetFormula;
  defaultMacros: RawMaterial[];
  defaultMicros: RawMaterial[];
  microsInGear: boolean;
  incompatibilityRules: IncompatibilityRule[];
}

export interface CalculateTargetFormulaResult {
  calculation: TargetFormula;
  issue?: CalculationIssue;
}

/** Bases da fórmula com ao menos um produto, no formato do otimizador. */
export function getActiveBases(calculation: Pick<TargetFormula, 'bases'>): OptimizationBase[] {
  return (calculation.bases || [])
    .map((base) => ({
      id: base.id,
      materialIds: [...new Set(base.produtoIds || [])],
      minKg: Number(base.minKg) || undefined,
      maxKg: Number(base.maxKg) || undefined,
    }))
    .filter((base) => base.materialIds.length > 0);
}

export function applyFreeCompositionSummary(
  calculation: TargetFormula,
  macros: RawMaterial[],
  micros: RawMaterial[]
): TargetFormula {
  const applyQuantity = (material: RawMaterial): RawMaterial => ({
    ...material,
    quantity: material.selected ? Number(material.minQty || material.quantity || 0) : 0,
  });
  const nextMacros = macros.map(applyQuantity);
  const nextMicros = micros.map(applyQuantity);

  return {
    ...calculation,
    macros: nextMacros,
    micros: nextMicros,
    summary: calculatePricingSummary(nextMacros, nextMicros, calculation.factors),
  };
}

export function calculateTargetFormula({
  calculation,
  defaultMacros,
  defaultMicros,
  microsInGear,
  incompatibilityRules,
}: CalculateTargetFormulaInput): CalculateTargetFormulaResult {
  const listedMacros = calculation.macros?.length ? calculation.macros : defaultMacros;
  const listedMicros = microsInGear
    ? calculation.micros?.length
      ? calculation.micros
      : defaultMicros
    : defaultMicros;
  // Produtos de uma base sempre entram no cálculo (por ela), mesmo desmarcados na lista.
  const bases = getActiveBases(calculation);
  const baseMemberIds = new Set(bases.flatMap((base) => base.materialIds));
  const withBaseMembers = (materials: RawMaterial[]) =>
    baseMemberIds.size === 0
      ? materials
      : materials.map((material) =>
          baseMemberIds.has(material.id) ? { ...material, selected: true } : material
        );
  const currentMacros = withBaseMembers(listedMacros);
  const currentMicros = withBaseMembers(listedMicros);

  if (getCalculationMode(calculation) === 'produtos_livres') {
    const products = (calculation.produtos_livres || []).filter(
      (item) => Number(item.quantity) > 0
    );
    if (products.length === 0) {
      return { calculation, issue: { code: 'EMPTY_FREE_PRODUCTS' } };
    }

    const unknownProduct = products.find(
      (item) => ![...listedMacros, ...listedMicros].some(({ id }) => id === item.productId)
    );
    if (unknownProduct) {
      return {
        calculation,
        issue: { code: 'UNKNOWN_FREE_PRODUCT', productId: unknownProduct.productId },
      };
    }

    const { nextMacros, nextMicros } = applyProdutosLivresToMaterials(
      products,
      listedMacros,
      listedMicros
    );
    const summary = calculatePricingSummary(nextMacros, nextMicros, calculation.factors);
    return {
      calculation: {
        ...calculation,
        formula: formatNPK(
          calculation.formula || '0-0-0',
          summary.resultingN,
          summary.resultingP,
          summary.resultingK
        ),
        macros: nextMacros,
        micros: nextMicros,
        summary,
      },
    };
  }

  if (!hasFormulaTarget(calculation.formula)) {
    return {
      calculation: applyFreeCompositionSummary(calculation, listedMacros, listedMicros),
    };
  }

  const target = parseFormulaTarget(calculation.formula);
  if (!target) return { calculation };

  const targetMg = Number(calculation.targetMg) || 0;
  const micronutrientTargets = Object.fromEntries(
    Object.entries(calculation.targetMicros || {}).filter(
      ([name]) =>
        !isSecondaryNutrientGuarantee(name) && !(targetMg > 0 && isMagnesiumGuarantee(name))
    )
  );
  const missingMicronutrientSources = getMissingSelectedMicronutrientSources(micronutrientTargets, [
    ...currentMacros,
    ...currentMicros,
  ]);
  const optimizationInput = {
    target,
    targetS: calculation.targetS || getSecondaryNutrientTarget(calculation.targetMicros, 's'),
    targetCa: calculation.targetCa || getSecondaryNutrientTarget(calculation.targetMicros, 'ca'),
    targetMg,
    targetMicros: micronutrientTargets,
    macros: currentMacros,
    micros: currentMicros,
    incompatibilityRules,
    bases,
  };
  const buildApproximation = () => {
    const approximation = approximateFormula(optimizationInput);
    if (!approximation.feasible) return undefined;
    return {
      suggestedFormula: approximation.suggestedFormula,
      macros: approximation.macros,
      micros: approximation.micros,
      summary: calculatePricingSummary(
        approximation.macros,
        approximation.micros,
        calculation.factors
      ),
      deviationScore: approximation.deviationScore,
      targetMicros: approximation.achievedMicroTargets,
    };
  };
  /**
   * A fórmula não fecha: mostra o resultado mais próximo obtido (o mesmo da
   * sugestão, pelo menor custo) e marca a fórmula como "não fecha". Nunca mantém
   * as quantidades de um cálculo anterior, que seriam de outra fórmula.
   */
  const buildNotClosedCalculation = (): TargetFormula => {
    const approximation = buildApproximation();
    const zeroed = (materials: RawMaterial[]) =>
      materials.map((material) => ({ ...material, quantity: 0 }));
    const macros = approximation ? approximation.macros : zeroed(currentMacros);
    const micros = approximation ? approximation.micros : zeroed(currentMicros);
    return {
      ...calculation,
      macros,
      micros,
      approximation,
      notClosed: true,
      arredondamento: undefined,
      summary: approximation
        ? approximation.summary
        : calculatePricingSummary(macros, micros, calculation.factors),
    };
  };

  if (missingMicronutrientSources.length > 0) {
    return {
      calculation: buildNotClosedCalculation(),
      issue: {
        code: 'MISSING_MICRO_TARGET_SOURCE',
        micronutrients: missingMicronutrientSources,
      },
    };
  }

  const optimization = optimizeFormula(optimizationInput);
  if (!optimization.feasible) {
    return {
      calculation: buildNotClosedCalculation(),
      issue: {
        code: 'INFEASIBLE_FORMULA',
        formula: calculation.formula,
        diagnostics: diagnoseFormulaInfeasibility(optimizationInput),
      },
    };
  }

  const unroundedSummary = calculatePricingSummary(
    optimization.macros,
    optimization.micros,
    calculation.factors
  );
  if (calculation.arredondarBatida) {
    const rounding = roundFormulaBatch(optimizationInput, optimization);
    const arredondamento = {
      status: rounding.status,
      quantidadesSemArredondar: Object.fromEntries(
        [...optimization.macros, ...optimization.micros]
          .filter((material) => Number(material.quantity) > 0)
          .map((material) => [material.id, Number(material.quantity)])
      ),
      custoBaseSemArredondar: unroundedSummary.baseCost,
      entraram: rounding.addedIds,
      sairam: rounding.removedIds,
      ...(rounding.remainder
        ? {
            sobra: {
              kg: rounding.remainder.kg,
              produtoId: rounding.remainder.materialId,
              totalFixos: rounding.remainder.fixedTotal,
            },
          }
        : {}),
    };
    if (rounding.feasible) {
      return {
        calculation: {
          ...calculation,
          approximation: undefined,
          notClosed: undefined,
          arredondamento,
          macros: rounding.macros,
          micros: rounding.micros,
          summary: calculatePricingSummary(rounding.macros, rounding.micros, calculation.factors),
        },
      };
    }
    // Não fecha em kg inteiros: mantém a fórmula com decimais e avisa.
    return {
      calculation: {
        ...calculation,
        approximation: undefined,
        notClosed: undefined,
        arredondamento,
        macros: optimization.macros,
        micros: optimization.micros,
        summary: unroundedSummary,
      },
    };
  }

  return {
    calculation: {
      ...calculation,
      approximation: undefined,
      notClosed: undefined,
      arredondamento: undefined,
      macros: optimization.macros,
      micros: optimization.micros,
      summary: unroundedSummary,
    },
  };
}
