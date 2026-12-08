import solver from 'javascript-lp-solver';
import type { IncompatibilityRule, RawMaterial } from '../../types';
import type { FormulaTarget } from './formulaEngine';
import { calculateMaterialComposition } from './pricingEngine';
import {
  getMaterialMagnesiumPercentage,
  getMaterialSecondaryNutrientPercentage,
  isMagnesiumGuarantee,
  isSecondaryNutrientGuarantee,
  normalizeMicronutrientKey,
} from '../../utils/micronutrients';

type Constraint = Record<string, number>;
type Variable = Record<string, number>;

export interface OptimizationModel {
  optimize: string;
  opType: 'min';
  constraints: Record<string, Constraint>;
  variables: Record<string, Variable>;
  ints: Record<string, number>;
}

export interface FormulaOptimizationInput {
  target: FormulaTarget;
  targetS?: number;
  targetCa?: number;
  /**
   * Meta de magnésio com a mesma regra de Ca e S (faixa do alvo até +0,9 ponto).
   * Quando informada, o Mg deixa de ser tratado como micronutriente mínimo.
   */
  targetMg?: number;
  targetMicros?: Record<string, number>;
  macros: RawMaterial[];
  micros: RawMaterial[];
  incompatibilityRules: IncompatibilityRule[];
  /** Bases (pré-misturas): os produtos de cada uma entram na fórmula só por ela. */
  bases?: OptimizationBase[];
}

/**
 * Base dentro da fórmula. A quantidade de cada produto da base na fórmula é a
 * variável do produto; a base é a soma delas. O mínimo e o máximo de cada
 * produto valem por tonelada de base (não na fórmula).
 */
export interface OptimizationBase {
  id: string;
  materialIds: string[];
  /** Quantidade mínima/máxima da base na fórmula (kg por tonelada). */
  minKg?: number;
  maxKg?: number;
}

export interface FormulaOptimizationResult {
  feasible: boolean;
  macros: RawMaterial[];
  micros: RawMaterial[];
  values: Record<string, number>;
  composition: ReturnType<typeof calculateMaterialComposition>;
}

const numeric = (value: unknown): number => Number(value) || 0;

/** Produto → base a que pertence (só bases com ao menos um produto). */
export function baseMembership(bases: OptimizationBase[] = []): Map<string, OptimizationBase> {
  const membership = new Map<string, OptimizationBase>();
  bases.forEach((base) =>
    base.materialIds.forEach((id) => {
      if (!membership.has(id)) membership.set(id, base);
    })
  );
  return membership;
}

const constraintKey = (prefix: string, id: string) => `${prefix}_${id}`;
const BATCH_WEIGHT = 1000;

/**
 * Quanto cada garantia N, P e K pode ficar acima do alvo (em pontos percentuais).
 * Ex.: 5-25-15 aceita até 5,99-25,99-15,99. O otimizador minimiza o custo, então
 * o excedente vai para onde a mistura fica mais barata.
 */
export const NPK_UPPER_TOLERANCE = 0.99;
/** Faixa de Ca, S e Mg acima do alvo, quando informados (mesma regra do N-P-K). */
export const SECONDARY_UPPER_TOLERANCE = 0.99;

/** Quanto a garantia ficou fora da faixa aceita (0 quando está dentro). */
export function distanceOutsideGuaranteeRange(
  target: number,
  obtained: number,
  upperTolerance: number = NPK_UPPER_TOLERANCE
): number {
  if (obtained < target) return target - obtained;
  if (obtained > target + upperTolerance) return obtained - (target + upperTolerance);
  return 0;
}

/**
 * A garantia obtida está dentro da faixa aceita? Abaixo do alvo, tolera só o
 * arredondamento (0,05); acima, até a tolerância do nutriente.
 */
export function isWithinGuaranteeRange(
  target: number,
  obtained: number,
  upperTolerance: number = NPK_UPPER_TOLERANCE
): boolean {
  return obtained >= target - 0.05 && obtained <= target + upperTolerance + 0.005;
}

const npkRange = (target: number) => ({
  min: target * 10,
  max: Math.round((target + NPK_UPPER_TOLERANCE) * 10 * 1000) / 1000,
});
const secondaryRange = (target: number) => ({
  min: target * 10,
  max: Math.round((target + SECONDARY_UPPER_TOLERANCE) * 10 * 1000) / 1000,
});

export function buildFormulaOptimizationModel({
  target,
  targetS = 0,
  targetCa = 0,
  targetMg = 0,
  targetMicros = {},
  macros,
  micros,
  incompatibilityRules,
  bases = [],
}: FormulaOptimizationInput): OptimizationModel {
  const membership = baseMembership(bases);
  const usesMagnesiumRange = numeric(targetMg) > 0;
  const normalizedMicroTargets = new Map<string, { name: string; value: number }>();
  Object.entries(targetMicros)
    .map(([name, value]) => ({ name: name.trim(), value: numeric(value) }))
    .filter(
      ({ name, value }) =>
        name.length > 0 &&
        value > 0 &&
        !isSecondaryNutrientGuarantee(name) &&
        !(usesMagnesiumRange && isMagnesiumGuarantee(name))
    )
    .forEach(({ name, value }) => {
      const key = normalizeMicronutrientKey(name);
      const current = normalizedMicroTargets.get(key);
      normalizedMicroTargets.set(key, {
        name,
        // Dados antigos podem conter a mesma meta como "Zn" e "Zinco".
        // Uma única restrição, com o maior alvo, evita contabilizar o nutriente duas vezes.
        value: Math.max(current?.value || 0, value),
      });
    });
  const microTargets = Array.from(normalizedMicroTargets.entries()).map(([key, target], index) => ({
    ...target,
    key,
    constraint: `micro_target_${index}`,
  }));
  const model: OptimizationModel = {
    optimize: 'cost',
    opType: 'min',
    constraints: {
      n_eq: npkRange(target.n),
      p_eq: npkRange(target.p),
      k_eq: npkRange(target.k),
      ...(targetS > 0 ? { s_eq: secondaryRange(targetS) } : {}),
      ...(targetCa > 0 ? { ca_eq: secondaryRange(targetCa) } : {}),
      ...(usesMagnesiumRange ? { mg_eq: secondaryRange(targetMg) } : {}),
      ...Object.fromEntries(
        // Micronutrient guarantees are minimum declared guarantees. Requiring an exact
        // equality makes a valid blend infeasible whenever one selected source carries
        // more than one micro (for example, the B source also contributes Zn).
        microTargets.map(({ constraint, value }) => [constraint, { min: value * 10 }])
      ),
      weight: { equal: 1000 },
    },
    variables: {},
    ints: {},
  };

  const availableMaterials = [...macros, ...micros].filter((material) => material.selected);
  availableMaterials.forEach((material) => {
    if (membership.has(material.id)) return;
    const useVariable = `use_${material.id}`;
    const useLimit = `use_limit_${material.id}`;
    const minimumLink = `link_min_${material.id}`;
    const maximumLink = `link_max_${material.id}`;
    const minimumQuantity = numeric(material.minQty);
    const sulfurPercentage = getMaterialSecondaryNutrientPercentage(material, 's');
    const calciumPercentage = getMaterialSecondaryNutrientPercentage(material, 'ca');
    const magnesiumPercentage = getMaterialMagnesiumPercentage(material);
    const microContributions = Object.fromEntries(
      microTargets.flatMap(({ key, constraint }) => {
        const guarantee = (material.microGuarantees || [])
          .filter((item) => normalizeMicronutrientKey(item.name) === key)
          .reduce((total, item) => total + numeric(item.value), 0);
        return guarantee > 0 ? [[constraint, guarantee / 100]] : [];
      })
    );
    model.variables[material.id] = {
      cost: numeric(material.price),
      ...(numeric(material.n) !== 0 ? { n_eq: numeric(material.n) / 100 } : {}),
      ...(numeric(material.p) !== 0 ? { p_eq: numeric(material.p) / 100 } : {}),
      ...(numeric(material.k) !== 0 ? { k_eq: numeric(material.k) / 100 } : {}),
      ...(targetS > 0 && sulfurPercentage !== 0 ? { s_eq: sulfurPercentage / 100 } : {}),
      ...(targetCa > 0 && calciumPercentage !== 0 ? { ca_eq: calciumPercentage / 100 } : {}),
      ...(usesMagnesiumRange && magnesiumPercentage !== 0
        ? { mg_eq: magnesiumPercentage / 100 }
        : {}),
      ...microContributions,
      weight: 1,
      ...(minimumQuantity > 0 ? { [minimumLink]: 1 } : {}),
      [maximumLink]: 1,
    };
    model.variables[useVariable] = {
      cost: 0.01,
      [useLimit]: 1,
      ...(minimumQuantity > 0 ? { [minimumLink]: -minimumQuantity } : {}),
      [maximumLink]: -(numeric(material.maxQty) || 1000),
    };
    model.ints[useVariable] = 1;
    // javascript-lp-solver distinguishes integer from binary variables. Without
    // this upper bound, use_<id> could become 2, 3, ... and multiply maxQty,
    // allowing the optimizer to exceed the product maximum.
    model.constraints[useLimit] = { max: 1 };
    if (minimumQuantity > 0) model.constraints[minimumLink] = { min: 0 };
    model.constraints[maximumLink] = { max: 0 };

    if (numeric(material.minQty) === numeric(material.maxQty) && numeric(material.minQty) > 0) {
      model.constraints[`force_${material.id}`] = { equal: numeric(material.minQty) };
      model.variables[material.id][`force_${material.id}`] = 1;
    }
  });

  addBaseVariables(model, availableMaterials, bases, {
    targetS,
    targetCa,
    usesMagnesiumRange,
    microTargets,
  });

  incompatibilityRules.forEach((rule, index) => {
    if (
      availableMaterials.some((material) => material.id === rule.materialAId) &&
      availableMaterials.some((material) => material.id === rule.materialBId)
    ) {
      const constraint = `incomp_${index}`;
      model.constraints[constraint] = { max: 1 };
      model.variables[`use_${rule.materialAId}`][constraint] = 1;
      model.variables[`use_${rule.materialBId}`][constraint] = 1;
    }
  });

  return model;
}

/** Contribuição de um produto em cada restrição de garantia (mesma regra dos demais). */
function nutrientCoefficients(
  material: RawMaterial,
  context: {
    targetS: number;
    targetCa: number;
    usesMagnesiumRange: boolean;
    microTargets: Array<{ key: string; constraint: string }>;
  }
): Variable {
  const sulfurPercentage = getMaterialSecondaryNutrientPercentage(material, 's');
  const calciumPercentage = getMaterialSecondaryNutrientPercentage(material, 'ca');
  const magnesiumPercentage = getMaterialMagnesiumPercentage(material);
  const microContributions = Object.fromEntries(
    context.microTargets.flatMap(({ key, constraint }) => {
      const guarantee = (material.microGuarantees || [])
        .filter((item) => normalizeMicronutrientKey(item.name) === key)
        .reduce((total, item) => total + numeric(item.value), 0);
      return guarantee > 0 ? [[constraint, guarantee / 100]] : [];
    })
  );
  return {
    ...(numeric(material.n) !== 0 ? { n_eq: numeric(material.n) / 100 } : {}),
    ...(numeric(material.p) !== 0 ? { p_eq: numeric(material.p) / 100 } : {}),
    ...(numeric(material.k) !== 0 ? { k_eq: numeric(material.k) / 100 } : {}),
    ...(context.targetS > 0 && sulfurPercentage !== 0 ? { s_eq: sulfurPercentage / 100 } : {}),
    ...(context.targetCa > 0 && calciumPercentage !== 0 ? { ca_eq: calciumPercentage / 100 } : {}),
    ...(context.usesMagnesiumRange && magnesiumPercentage !== 0
      ? { mg_eq: magnesiumPercentage / 100 }
      : {}),
    ...microContributions,
  };
}

/**
 * Produtos de base: cada um é uma variável (kg na fórmula) que soma na base.
 * - A base fica entre o mínimo e o máximo informados (kg na fórmula).
 * - Máximo do produto por tonelada de base: kg ≤ máx/1000 × base.
 * - Mínimo, se o produto entrar: kg ≥ mín/1000 × base (binária use_<id>).
 * - Fixo (mín = máx): kg = qtd/1000 × base.
 * Tudo linear: a composição da base sai do mesmo cálculo, pelo menor custo.
 */
function addBaseVariables(
  model: OptimizationModel,
  availableMaterials: RawMaterial[],
  bases: OptimizationBase[],
  context: Parameters<typeof nutrientCoefficients>[1]
) {
  const membership = baseMembership(bases);
  bases.forEach((base) => {
    const members = availableMaterials.filter(
      (material) => membership.get(material.id)?.id === base.id
    );
    if (members.length === 0) return;
    const totalKey = constraintKey('base_total', base.id);
    const minKg = numeric(base.minKg);
    const maxKg = numeric(base.maxKg);
    model.constraints[totalKey] = {
      min: Math.max(0, minKg),
      ...(maxKg > 0 ? { max: maxKg } : {}),
    };

    members.forEach((material) => {
      const useVariable = `use_${material.id}`;
      const useLimit = `use_limit_${material.id}`;
      const maximumLink = `link_max_${material.id}`;
      model.variables[material.id] = {
        cost: numeric(material.price),
        ...nutrientCoefficients(material, context),
        weight: 1,
        [totalKey]: 1,
        [maximumLink]: 1,
      };
      model.variables[useVariable] = {
        cost: 0.01,
        [useLimit]: 1,
        [maximumLink]: -BATCH_WEIGHT,
      };
      model.ints[useVariable] = 1;
      model.constraints[useLimit] = { max: 1 };
      model.constraints[maximumLink] = { max: 0 };
    });

    // Limites por tonelada de base: kg_i − fração × Σ kg_j (j = produtos da base).
    const addShare = (name: string, owner: RawMaterial, share: number) => {
      members.forEach((member) => {
        model.variables[member.id][name] = (member.id === owner.id ? 1 : 0) - share;
      });
    };
    members.forEach((material) => {
      const minimum = numeric(material.minQty);
      const maximum = numeric(material.maxQty);
      if (minimum > 0 && minimum === maximum) {
        const name = constraintKey('base_fix', material.id);
        model.constraints[name] = { equal: 0 };
        addShare(name, material, minimum / BATCH_WEIGHT);
        return;
      }
      if (maximum > 0 && maximum < BATCH_WEIGHT) {
        const name = constraintKey('base_max', material.id);
        model.constraints[name] = { max: 0 };
        addShare(name, material, maximum / BATCH_WEIGHT);
      }
      if (minimum > 0) {
        // Se não entrar (use = 0), a restrição fica folgada: −fração × base ≥ −1000.
        const name = constraintKey('base_min', material.id);
        model.constraints[name] = { min: -BATCH_WEIGHT };
        addShare(name, material, minimum / BATCH_WEIGHT);
        model.variables[`use_${material.id}`][name] = -BATCH_WEIGHT;
      }
    });
  });
}

export function optimizeFormula(input: FormulaOptimizationInput): FormulaOptimizationResult {
  const model = buildFormulaOptimizationModel(input);
  const rawResult = solver.Solve(
    model as unknown as Parameters<typeof solver.Solve>[0]
  ) as unknown as Record<string, number | boolean>;
  const feasible = Boolean(rawResult.feasible);
  const values = Object.fromEntries(
    Object.entries(rawResult).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number'
    )
  );
  const apply = (materials: RawMaterial[]) =>
    materials.map((material) => ({
      ...material,
      quantity: material.selected && feasible ? values[material.id] || 0 : 0,
    }));

  const macros = apply(input.macros);
  const micros = apply(input.micros);
  return {
    feasible,
    values,
    macros,
    micros,
    composition: calculateMaterialComposition(macros, micros),
  };
}

/** Tempo máximo de cada tentativa de arredondamento (ms), para não travar a tela. */
export const ROUNDING_TIMEOUT_MS = 3000;

export type BatchRoundingStatus = 'mesmos_produtos' | 'trocou_produtos' | 'nao_fecha';

export interface BatchRoundingResult extends Omit<FormulaOptimizationResult, 'feasible'> {
  feasible: boolean;
  status: BatchRoundingStatus;
  /** Produtos que não estavam na fórmula com decimais e entraram. */
  addedIds: string[];
  /** Produtos que estavam na fórmula com decimais e saíram. */
  removedIds: string[];
  /**
   * Produtos fixos com quantidade quebrada (mínimo = máximo) ficam como foram
   * informados; a sobra que falta para 1000 kg vai para um único produto.
   */
  remainder?: { kg: number; materialId: string; fixedTotal: number };
}

const USED_EPSILON = 1e-6;

/** Produto com quantidade fixa: mínimo igual ao máximo (cadastro ou informado na hora). */
const isFixedQuantity = (material: RawMaterial) =>
  numeric(material.minQty) > 0 && numeric(material.minQty) === numeric(material.maxQty);

/** Ao somar a sobra, nenhuma garantia pode passar do teto da faixa (o piso só aumenta). */
function withinUpperRanges(
  input: FormulaOptimizationInput,
  composition: ReturnType<typeof calculateMaterialComposition>
): boolean {
  const limit = (target: number, tolerance: number) => target + tolerance + 0.005;
  const { n, p, k } = input.target;
  if (composition.resultingN > limit(n, NPK_UPPER_TOLERANCE)) return false;
  if (composition.resultingP > limit(p, NPK_UPPER_TOLERANCE)) return false;
  if (composition.resultingK > limit(k, NPK_UPPER_TOLERANCE)) return false;
  const secondary: Array<[number | undefined, number]> = [
    [input.targetS, composition.resultingS],
    [input.targetCa, composition.resultingCa],
    [input.targetMg, composition.resultingMg],
  ];
  return secondary.every(
    ([target, obtained]) =>
      !(numeric(target) > 0) || obtained <= limit(numeric(target), SECONDARY_UPPER_TOLERANCE)
  );
}

function solveInteger(
  input: FormulaOptimizationInput,
  allowedIds: Set<string> | null
): FormulaOptimizationResult & { remainder?: BatchRoundingResult['remainder'] } {
  const restrict = (materials: RawMaterial[]) =>
    materials.map((material) =>
      allowedIds && !allowedIds.has(material.id) ? { ...material, selected: false } : material
    );
  const restricted = { ...input, macros: restrict(input.macros), micros: restrict(input.micros) };
  const selected = [...restricted.macros, ...restricted.micros].filter((m) => m.selected);
  // Em produto de base, mínimo = máximo é fixo por tonelada de base, não na fórmula.
  const baseIds = baseMembership(input.bases);
  const fixedIds = new Set(
    selected
      .filter((material) => isFixedQuantity(material) && !baseIds.has(material.id))
      .map((material) => material.id)
  );
  const fixedTotal = selected
    .filter((material) => fixedIds.has(material.id))
    .reduce((total, material) => total + numeric(material.minQty), 0);
  // Parte quebrada que os fixos deixam para completar 1000 kg (ex.: fixos 3,85 → sobra 0,15).
  const free = BATCH_WEIGHT - fixedTotal;
  const remainderKg = Math.round((free - Math.floor(free)) * 1e6) / 1e6;

  const model = buildFormulaOptimizationModel(restricted) as OptimizationModel & {
    options?: Record<string, number>;
  };
  // Mesma regra do cálculo atual (faixas, mínimo, máximo, fixos e incompatibilidades);
  // a diferença é que as quantidades não fixas passam a ser kg inteiros.
  const integerNames = Object.keys(model.variables).filter(
    (name) => !name.startsWith('use_') && !fixedIds.has(name)
  );
  integerNames.forEach((name) => {
    model.ints[name] = 1;
  });
  if (remainderKg > 0) model.constraints.weight = { equal: BATCH_WEIGHT - remainderKg };
  model.options = { timeout: ROUNDING_TIMEOUT_MS };
  const rawResult = solver.Solve(
    model as unknown as Parameters<typeof solver.Solve>[0]
  ) as unknown as Record<string, number | boolean>;
  const values = Object.fromEntries(
    Object.entries(rawResult).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number'
    )
  );
  const isInteger = integerNames.every(
    (name) => Math.abs((values[name] || 0) - Math.round(values[name] || 0)) < 1e-6
  );
  let feasible = Boolean(rawResult.feasible) && isInteger;
  const quantityOf = (material: RawMaterial) => {
    if (!material.selected || !feasible || (allowedIds && !allowedIds.has(material.id))) return 0;
    return fixedIds.has(material.id)
      ? numeric(material.minQty)
      : Math.round(values[material.id] || 0);
  };
  let macros = input.macros.map((material) => ({ ...material, quantity: quantityOf(material) }));
  let micros = input.micros.map((material) => ({ ...material, quantity: quantityOf(material) }));
  let remainder: BatchRoundingResult['remainder'];

  if (feasible && remainderKg > 0) {
    // A sobra vai para o produto em que fica mais barata, sem passar do máximo nem da faixa.
    // Primeiro entre os que já estão na batida; senão, um disponível sem mínimo.
    const candidates = [...macros, ...micros].filter(
      (material) =>
        material.selected &&
        !fixedIds.has(material.id) &&
        !baseIds.has(material.id) &&
        (!allowedIds || allowedIds.has(material.id)) &&
        material.quantity + remainderKg <= (numeric(material.maxQty) || BATCH_WEIGHT) + 1e-9 &&
        (material.quantity > 0 || !(numeric(material.minQty) > 0))
    );
    const ordered = [
      ...candidates.filter((material) => material.quantity > 0),
      ...candidates.filter((material) => material.quantity === 0),
    ];
    let best: { id: string; cost: number; inBatch: boolean } | null = null;
    for (const candidate of ordered) {
      const add = (list: RawMaterial[]) =>
        list.map((material) =>
          material.id === candidate.id
            ? { ...material, quantity: material.quantity + remainderKg }
            : material
        );
      const composition = calculateMaterialComposition(add(macros), add(micros));
      if (!withinUpperRanges(input, composition)) continue;
      const inBatch = candidate.quantity > 0;
      // Produto que já está na batida tem preferência; entre iguais, o mais barato.
      if (
        !best ||
        (inBatch && !best.inBatch) ||
        (inBatch === best.inBatch && composition.baseCost < best.cost)
      ) {
        best = { id: candidate.id, cost: composition.baseCost, inBatch };
      }
    }
    if (best) {
      const target = best.id;
      const add = (list: RawMaterial[]) =>
        list.map((material) =>
          material.id === target
            ? { ...material, quantity: Math.round((material.quantity + remainderKg) * 1e6) / 1e6 }
            : material
        );
      macros = add(macros);
      micros = add(micros);
      remainder = { kg: remainderKg, materialId: target, fixedTotal };
    } else {
      feasible = false;
    }
  }
  return {
    feasible,
    values,
    macros,
    micros,
    composition: calculateMaterialComposition(macros, micros),
    remainder,
  };
}

/**
 * Batida em kg inteiros, a partir da fórmula com decimais (`unrounded`):
 * 1) tenta só com os produtos que já entraram; 2) se não fechar, libera os
 * demais produtos disponíveis (de 0 até o máximo de cada um, ou do mínimo
 * cadastrado até o máximo). Sempre a combinação mais barata que fecha.
 * Produtos fixos com quantidade quebrada ficam como informados, e a sobra
 * que falta para 1000 kg vai para o produto em que fica mais barata.
 */
export function roundFormulaBatch(
  input: FormulaOptimizationInput,
  unrounded: Pick<FormulaOptimizationResult, 'macros' | 'micros'>
): BatchRoundingResult {
  const usedIds = new Set(
    [...unrounded.macros, ...unrounded.micros]
      .filter((material) => material.selected && Number(material.quantity) > USED_EPSILON)
      .map((material) => material.id)
  );
  const compare = (result: FormulaOptimizationResult) => {
    const roundedIds = new Set(
      [...result.macros, ...result.micros]
        .filter((material) => Number(material.quantity) > 0)
        .map((material) => material.id)
    );
    return {
      addedIds: [...roundedIds].filter((id) => !usedIds.has(id)),
      removedIds: [...usedIds].filter((id) => !roundedIds.has(id)),
    };
  };

  const sameProducts = solveInteger(input, usedIds);
  if (sameProducts.feasible) {
    const diff = compare(sameProducts);
    return {
      ...sameProducts,
      ...diff,
      status:
        diff.removedIds.length || diff.addedIds.length ? 'trocou_produtos' : 'mesmos_produtos',
    };
  }

  const anyProducts = solveInteger(input, null);
  if (anyProducts.feasible) {
    return { ...anyProducts, ...compare(anyProducts), status: 'trocou_produtos' };
  }
  return {
    ...anyProducts,
    feasible: false,
    addedIds: [],
    removedIds: [],
    remainder: undefined,
    status: 'nao_fecha',
  };
}
