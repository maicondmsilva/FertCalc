import { getPriceWarnings, materialNames } from '../../utils/unpricedMaterials';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Beaker,
  Building2,
  Calculator as CalculatorIcon,
  Database,
  FlaskConical,
  MapPin,
  Plus,
  Save,
  UserCheck,
  UserRound,
} from 'lucide-react';
import type {
  Embalagem,
  PricingRecord,
  PriceListCurrency,
  SavedFormula,
  TargetFormula,
  User as AppUser,
  RawMaterial,
} from '../../types';
import {
  proposalCalculationId,
  useCalculator,
  type CalculatorProposalDraft,
} from '../../hooks/useCalculator';
import BetaProfitabilityModal from './BetaProfitabilityModal';
import BetaClientPicker from './BetaClientPicker';
import PricingRegionField, { pricingRegionProblem } from '../regions/PricingRegionField';
import { defaultRegionId, useMyRegions } from '../../hooks/useMyRegions';
import { canCheckProfitability, canRoundBatch } from './profitabilityModel';
import { useToast } from '../Toast';
import { ProductPickerModal } from '../calculator/ProductPickerModal';
import { FertigranPComparisonModal } from '../FertigranPComparisonModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PromptDialog } from '../ui/PromptDialog';
import { getEmbalagens } from '../../services/embalagensService';
import { getSavedFormulas } from '../../services/db';
import {
  getProdutosFormulados,
  type ProdutoFormulado,
} from '../../services/produtosFormuladosService';
import { isValidExchangeRate, listHasCurrency } from '../../utils/priceListCurrency';
import {
  buildAppliedComparisonCalculation,
  buildFormulaComparisonAlternatives,
  type FormulaComparisonAlternative,
} from '../../utils/formulaComparison';
import BetaFormulaCard from './BetaFormulaCard';
import {
  agentCommissionProblem,
  filterPriceLists,
  formatMoney,
  pricingBranchOptions,
} from './betaCalculatorModel';

interface SimplifiedCalculatorBetaProps {
  currentUser: AppUser;
  /** Dentro de Batidas Salvas: esconde o aviso de página de teste. */
  embedded?: boolean;
  /** Batida aberta a partir de Batidas Salvas (revisão). */
  initialFormulaToLoad?: SavedFormula | null;
  initialBranchId?: string;
  initialLoadingLocationId?: string;
  initialPriceListId?: string;
  initialPriceListCurrency?: PriceListCurrency;
  onSavedFormulaSuccess?: () => void;
  /** Proposta aceita pelo cliente: abre já no modo precificação, preenchida. */
  initialProposal?: CalculatorProposalDraft | null;
  /** Depois de salvar a precificação (ex.: ligar à proposta). */
  onSaveSuccess?: (record: PricingRecord) => void;
}

/**
 * Página de teste do novo layout da Calculadora Simplificada.
 * Usa o mesmo motor e as mesmas regras da página oficial (hook useCalculator),
 * mas com a interface redesenhada. Não salva precificação, somente batidas.
 */
export default function SimplifiedCalculatorBeta({
  currentUser,
  embedded = false,
  initialFormulaToLoad,
  initialBranchId,
  initialLoadingLocationId,
  initialPriceListId,
  initialPriceListCurrency,
  onSavedFormulaSuccess,
  initialProposal,
  onSaveSuccess,
}: SimplifiedCalculatorBetaProps) {
  const { showSuccess, showError } = useToast();
  const calculator = useCalculator({
    currentUser,
    initialFormulaToLoad,
    initialBranchId,
    initialLoadingLocationId,
    initialPriceListId,
    initialPriceListCurrency,
    onSavedFormulaSuccess,
    initialProposal,
    onSaveSuccess,
  });
  // Revisão de batida salva: fórmula e micronutrientes protegidos (mesma regra da calculadora oficial).
  const isSavedFormulaRevision = initialFormulaToLoad?.isRevisionFromSavedFormula === true;
  const protectedMaterialIds = initialFormulaToLoad?.protectedMaterialIds || [];
  // Proposta aceita: confere se o preço calculado agora bate com o enviado ao cliente.
  const proposalDivergences = (initialProposal?.formulas || [])
    .map((item, index) => {
      const calculation = calculator.calculations.find(
        (entry) => entry.id === proposalCalculationId(index)
      );
      const current = calculation?.summary?.finalPrice;
      if (current == null || item.expectedPrice == null) return null;
      const difference = Math.round((current - item.expectedPrice) * 100) / 100;
      return Math.abs(difference) >= 0.01
        ? { name: item.formula.name, expected: item.expectedPrice, current, difference }
        : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const {
    confirmState,
    handleConfirm,
    handleCancel,
    promptState,
    setPromptState,
    isSettingsOpen,
    activeFormulaId,
    closeSettings,
    isFertigranPModalOpen,
    setIsFertigranPModalOpen,
    currentComparisonFormula,
    setCurrentComparisonFormula,
    priceLists,
    setPriceListCurrency,
    locaisCarregamento,
    macros,
    micros,
    compCategories,
    incompatibilityRules,
    isMaterialsLoading,
    hasNoMaterialsInDatabase,
    factors,
    setFactors,
    calculations,
    setCalculations,
    handleFactorChange,
    calculateFormula,
    addTargetFormula,
    isSavingFormula,
    saveToFormulasList,
    availableClients,
    clientSearch,
    setClientSearch,
    availableAgents,
    agentSearch,
    setAgentSearch,
    savePricing,
    isSavingPricing,
    branches,
    isLocked,
  } = calculator;

  const [embalagens, setEmbalagens] = useState<Embalagem[]>([]);
  const [produtosFormulados, setProdutosFormulados] = useState<ProdutoFormulado[]>([]);
  const [savedFormulas, setSavedFormulas] = useState<SavedFormula[]>([]);
  const [exchangeRateInput, setExchangeRateInput] = useState('');
  const [comparisonSelections, setComparisonSelections] = useState<Record<string, string[]>>({});

  useEffect(() => {
    getEmbalagens(true)
      .then(setEmbalagens)
      .catch(() => {});
    getProdutosFormulados()
      .then(setProdutosFormulados)
      .catch(() => {});
    getSavedFormulas()
      .then(setSavedFormulas)
      .catch(() => {});
  }, []);

  const permissions = (currentUser.permissions || {}) as Record<string, unknown>;
  const isManagerOrAbove =
    currentUser.role === 'master' || currentUser.role === 'admin' || currentUser.role === 'manager';
  const canCompareFormulas = isManagerOrAbove || permissions.calculator_fertigranP !== false;
  const canSaveFormula = isManagerOrAbove || permissions.calculator_saveFormula !== false;
  // Mesma regra da calculadora oficial e do banco: gerente ou acima, ou a
  // permissão "Salvar Precificação" não desligada.
  const canSavePricing = isManagerOrAbove || permissions.calculator_savePricing !== false;
  // Modo precificação: desligado por padrão; ligar/desligar só mostra ou esconde
  // agente, cliente e o botão salvar — nada do que foi feito na tela se perde.
  const [pricingMode, setPricingMode] = useState(Boolean(initialProposal));
  const canProfitability = canCheckProfitability(currentUser);
  const canRoundBatchPermission = canRoundBatch(currentUser);
  const [profitabilityCalcId, setProfitabilityCalcId] = useState<string | null>(null);
  const profitabilityIndex = calculations.findIndex((item) => item.id === profitabilityCalcId);

  const isUsdPriceList = factors.priceListCurrency === 'USD';
  const hasValidExchangeRate = !isUsdPriceList || isValidExchangeRate(factors.appliedExchangeRate);
  const selectedPriceList = priceLists.find((list) => list.id === factors.priceListId);

  // Moeda da lista (R$ ou US$): a mesma lista pode ter preços nas duas moedas.
  const listCurrency: PriceListCurrency = factors.priceListCurrency === 'USD' ? 'USD' : 'BRL';
  const listsByCurrency = (currency: PriceListCurrency) =>
    filterPriceLists(priceLists, { localId: factors.local_carregamento_id, currency });
  const visiblePriceLists = listsByCurrency(listCurrency);
  const changeListCurrency = (currency: PriceListCurrency) => {
    if (currency === listCurrency) return;
    setPriceListCurrency(currency);
    if (!selectedPriceList || !listHasCurrency(selectedPriceList, currency)) {
      handleFactorChange('priceListId', listsByCurrency(currency)[0]?.id || '');
    }
  };

  useEffect(() => {
    setExchangeRateInput(
      String(factors.appliedExchangeRate ?? factors.priceListExchangeRate ?? '').replace('.', ',')
    );
    // Mesma regra da calculadora oficial: o campo acompanha a lista selecionada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [factors.priceListCurrency, factors.priceListExchangeRate, factors.priceListId]);

  const updateAppliedExchangeRate = (rawValue: string, source: 'list' | 'manual') => {
    setExchangeRateInput(rawValue);
    const parsedValue = Number(rawValue.replace(',', '.'));
    const appliedExchangeRate = isValidExchangeRate(parsedValue) ? parsedValue : undefined;
    setFactors((previous) => ({
      ...previous,
      appliedExchangeRate,
      exchangeRateSource: appliedExchangeRate ? source : undefined,
    }));
    setCalculations((previous) =>
      previous.map((calculation) => ({
        ...calculation,
        factors: {
          ...calculation.factors,
          appliedExchangeRate,
          exchangeRateSource: appliedExchangeRate ? source : undefined,
        },
        summary: undefined,
      }))
    );
  };

  // Produtos marcados sem preço ou com valor digitado, somando todas as fórmulas.
  const selectedPriceWarnings = (() => {
    const byId = new Map<string, RawMaterial>();
    calculations.forEach((calculation) =>
      [...(calculation.macros || []), ...(calculation.micros || [])].forEach((material) => {
        if (material.selected && !byId.has(material.id)) byId.set(material.id, material);
      })
    );
    return getPriceWarnings([...byId.values()]);
  })();

  const pendingIssues = [
    !factors.priceListId ? 'Selecione a lista de preço' : '',
    !hasValidExchangeRate ? 'Informe um câmbio válido para a lista em dólar' : '',
    calculations.length === 0 ? 'Adicione ao menos uma fórmula' : '',
  ].filter(Boolean);

  const comparisonAlternatives = useMemo(() => {
    const alternatives: Record<string, FormulaComparisonAlternative[]> = {};
    calculations.forEach((calculation) => {
      const selectedCategoryIds = comparisonSelections[calculation.id] || [];
      if (!calculation.summary || selectedCategoryIds.length === 0) return;
      alternatives[calculation.id] = buildFormulaComparisonAlternatives({
        sourceCalculation: calculation,
        availableMacros: macros,
        availableMicros: micros,
        categories: compCategories,
        selectedCategoryIds,
        reductions: { n: 0, p: 0, k: 0 },
        incompatibilityRules,
      }).sort((left, right) => {
        if (left.feasible !== right.feasible) return left.feasible ? -1 : 1;
        return (
          (left.calculation.summary?.baseCost ?? Number.POSITIVE_INFINITY) -
          (right.calculation.summary?.baseCost ?? Number.POSITIVE_INFINITY)
        );
      });
    });
    return alternatives;
  }, [calculations, compCategories, comparisonSelections, incompatibilityRules, macros, micros]);

  const toggleComparisonCategory = (calculationId: string, categoryId: string) => {
    setComparisonSelections((current) => {
      const selected = current[calculationId] || [];
      return {
        ...current,
        [calculationId]: selected.includes(categoryId)
          ? selected.filter((id) => id !== categoryId)
          : [...selected, categoryId],
      };
    });
  };

  const applyComparisonAlternative = (
    sourceCalculationId: string,
    alternative: FormulaComparisonAlternative
  ) => {
    const comparisonCalculation = buildAppliedComparisonCalculation({
      alternative,
      hectares: 0,
      sourceDose: 0,
      targetNutrientsPerHectare: { n: 0, p: 0, k: 0 },
    });
    if (!comparisonCalculation) {
      showError('Esta categoria não possui uma composição viável para ser aplicada.');
      return;
    }
    const sourceCalculation = calculations.find(({ id }) => id === sourceCalculationId);
    setCalculations((current) => [
      ...current,
      {
        ...comparisonCalculation,
        id: `f_${Date.now()}`,
        selected: true,
        factors: {
          ...comparisonCalculation.factors,
          totalTons:
            sourceCalculation?.factors.totalTons ?? comparisonCalculation.factors.totalTons,
        },
      },
    ]);
    showSuccess(`Alternativa ${alternative.categoryName} adicionada como nova fórmula.`);
  };

  const duplicateCalculation = (calculation: TargetFormula) => {
    setCalculations((current) => [
      ...current,
      {
        ...calculation,
        id: `f_${Date.now()}`,
        selected: true,
        summary: undefined,
        approximation: undefined,
        notClosed: undefined,
        arredondamento: undefined,
        profitabilityAnalysis: undefined,
        macros: calculation.macros.map((material) => ({ ...material, quantity: 0 })),
        micros: calculation.micros.map((material) => ({ ...material, quantity: 0 })),
        produtos_livres: calculation.produtos_livres?.map((product) => ({ ...product })),
        factors: { ...calculation.factors },
      },
    ]);
  };

  const selectedCount = calculations.filter((calculation) => calculation.selected).length;
  const commissionProblem = pricingMode
    ? agentCommissionProblem(calculations, factors.agent)
    : null;

  // Filial: aparece junto com agente e cliente; com uma só opção, já vem marcada.
  const branchOptions = useMemo(
    () => pricingBranchOptions(branches || [], currentUser.filiais_permitidas),
    [branches, currentUser.filiais_permitidas]
  );
  const branchIsValid = branchOptions.some((branch) => branch.id === factors.branchId);
  useEffect(() => {
    if (!pricingMode || branchIsValid) return;
    const onlyBranch = branchOptions.length === 1 ? branchOptions[0].id : '';
    if ((factors.branchId || '') !== onlyBranch) {
      setFactors((previous) => ({ ...previous, branchId: onlyBranch }));
    }
  }, [pricingMode, branchIsValid, branchOptions, factors.branchId, setFactors]);
  // Região: a principal já vem marcada; com uma só, fica fixa.
  const myRegions = useMyRegions(currentUser);
  const regionValid = myRegions.options.some((region) => region.id === factors.regionId);
  useEffect(() => {
    if (!pricingMode || myRegions.loading || regionValid) return;
    const fallback = defaultRegionId(myRegions.options, myRegions.principalId);
    if ((factors.regionId || '') !== fallback) {
      setFactors((previous) => ({ ...previous, regionId: fallback || undefined }));
    }
  }, [pricingMode, myRegions, regionValid, factors.regionId, setFactors]);
  const regionProblem = pricingRegionProblem(myRegions, factors.regionId);
  const saveProblem = !pricingMode
    ? null
    : !branchIsValid
      ? 'Escolha a filial para salvar a precificação.'
      : regionProblem
        ? regionProblem
        : !factors.client?.id
          ? 'Escolha o cliente para salvar a precificação.'
          : commissionProblem;

  return (
    <div className="@container w-full space-y-5 pb-[max(3rem,env(safe-area-inset-bottom))]">
      {initialProposal && proposalDivergences.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <p className="font-bold">Preço diferente do enviado ao cliente</p>
          <p>
            A lista de preço ou alguma condição mudou depois da proposta. Confira antes de salvar:
          </p>
          <ul className="mt-1 list-disc pl-5">
            {proposalDivergences.map((item) => (
              <li key={item.name}>
                {item.name}: proposta {formatMoney(item.expected, listCurrency)}/t · agora{' '}
                {formatMoney(item.current, listCurrency)}/t ({item.difference > 0 ? '+' : ''}
                {formatMoney(item.difference, listCurrency)})
              </li>
            ))}
          </ul>
        </div>
      )}
      {isSavedFormulaRevision && (
        <div
          role="note"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <p className="font-bold">Revisão de batida salva</p>
          <p>
            A fórmula e os micronutrientes estão protegidos. Ajuste somente as matérias-primas
            permitidas e recalcule antes de gerar o relatório de preços.
          </p>
        </div>
      )}
      {/* Cabeçalho da página */}
      {!embedded && (
        <div className="flex flex-col gap-3 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-600 text-white">
              <FlaskConical className="h-5 w-5" />
            </span>
            <div>
              <p className="text-base font-black text-violet-950">Calculadora Teste</p>
              <p className="text-sm text-violet-800">
                Novo layout em avaliação. Usa as mesmas regras e preços da calculadora oficial.
              </p>
            </div>
          </div>
          <span className="self-start rounded-full bg-white px-3 py-1 text-xs font-bold text-violet-700 sm:self-center">
            Mg segue a regra de Ca e S
          </span>
        </div>
      )}

      {/* Dados da batida */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm @3xl:p-5">
        {canSavePricing && (
          <div className="mb-4 space-y-3 border-b border-stone-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={pricingMode}
                  aria-label="Precificação"
                  onClick={() => setPricingMode((current) => !current)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    pricingMode ? 'bg-emerald-600' : 'bg-stone-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      pricingMode ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
                <div>
                  <p className="text-sm font-black text-stone-900">Precificação</p>
                  <p className="text-xs text-stone-500">
                    {pricingMode
                      ? 'Informe filial, região, agente e cliente para salvar a precificação.'
                      : 'Ligue para informar filial, região, agente e cliente e salvar a precificação.'}
                  </p>
                </div>
              </div>
            </div>
            {pricingMode && (
              <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @5xl:grid-cols-[minmax(0,13rem)_minmax(0,14rem)_minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label
                    htmlFor="beta-branch"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-500"
                  >
                    <Building2 className="h-4 w-4" /> Filial
                    <span className="font-medium normal-case tracking-normal text-stone-400">
                      (obrigatória)
                    </span>
                  </label>
                  <select
                    id="beta-branch"
                    value={branchIsValid ? factors.branchId : ''}
                    onChange={(event) =>
                      setFactors((previous) => ({ ...previous, branchId: event.target.value }))
                    }
                    disabled={Boolean(isLocked) || branchOptions.length === 0}
                    className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-stone-100"
                  >
                    <option value="">
                      {branchOptions.length === 0
                        ? 'Nenhuma filial liberada'
                        : 'Selecione a filial'}
                    </option>
                    {branchOptions.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </div>
                <PricingRegionField
                  id="beta-region"
                  regions={myRegions}
                  value={factors.regionId}
                  onChange={(regionId) =>
                    setFactors((previous) => ({ ...previous, regionId: regionId || undefined }))
                  }
                  disabled={Boolean(isLocked)}
                />
                <div>
                  <label
                    htmlFor="beta-agent"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-500"
                  >
                    <UserCheck className="h-4 w-4" /> Agente
                    <span className="font-medium normal-case tracking-normal text-stone-400">
                      (opcional; exige comissão)
                    </span>
                  </label>
                  <BetaClientPicker
                    noun="agente"
                    inputId="beta-agent"
                    clients={availableAgents}
                    selected={factors.agent}
                    search={agentSearch || ''}
                    onSearchChange={setAgentSearch}
                    onSelect={(agent) =>
                      setFactors((previous) => ({ ...previous, agent: agent as never }))
                    }
                    disabled={Boolean(isLocked)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="beta-client"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-500"
                  >
                    <UserRound className="h-4 w-4" /> Cliente
                    <span className="font-medium normal-case tracking-normal text-stone-400">
                      (obrigatório)
                    </span>
                  </label>
                  <BetaClientPicker
                    clients={availableClients}
                    selected={factors.client}
                    search={clientSearch || ''}
                    onSearchChange={setClientSearch}
                    onSelect={(client) =>
                      setFactors((previous) => ({ ...previous, client: client as never }))
                    }
                    disabled={Boolean(isLocked)}
                  />
                </div>
                {myRegions.orgHasRegions &&
                  !myRegions.loading &&
                  myRegions.options.length === 0 && (
                    <p
                      className="text-xs font-semibold text-red-700 @2xl:col-span-2 @5xl:col-span-4"
                      role="alert"
                    >
                      Você não tem região. Peça ao administrador para vincular uma em Usuários →
                      Regiões; sem região não é possível salvar a precificação.
                    </p>
                  )}
                {commissionProblem && (
                  <p
                    className="text-xs font-semibold text-amber-700 @2xl:col-span-2 @5xl:col-span-4"
                    role="status"
                  >
                    {commissionProblem}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
              <MapPin className="h-4 w-4" /> Local de carregamento
            </span>
            <select
              value={factors.local_carregamento_id || ''}
              onChange={(event) => {
                const localId = event.target.value;
                const matchingList = filterPriceLists(priceLists, {
                  localId: localId || undefined,
                  currency: listCurrency,
                })[0];
                setFactors((previous) => ({
                  ...previous,
                  local_carregamento_id: localId || undefined,
                }));
                handleFactorChange('priceListId', matchingList?.id || '');
              }}
              className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">— Todos os locais —</option>
              {locaisCarregamento.map((local) => (
                <option key={local.id} value={local.id}>
                  {local.nome}
                  {local.cidade
                    ? ` — ${local.cidade}${local.estado ? `/${local.estado}` : ''}`
                    : ''}
                </option>
              ))}
            </select>
          </label>
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="beta-price-list"
                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-500"
              >
                <Database className="h-4 w-4" /> Lista de preço
              </label>
              <div
                role="radiogroup"
                aria-label="Moeda da lista de preço"
                className="inline-flex rounded-lg bg-stone-100 p-0.5"
              >
                {(
                  [
                    { value: 'BRL', label: 'Reais', symbol: 'R$' },
                    { value: 'USD', label: 'Dólar', symbol: 'US$' },
                  ] as const
                ).map((option) => {
                  const active = listCurrency === option.value;
                  const count = listsByCurrency(option.value).length;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => changeListCurrency(option.value)}
                      className={`rounded-md px-3 py-1 text-xs font-bold transition-colors ${
                        active
                          ? option.value === 'USD'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-emerald-600 text-white shadow-sm'
                          : 'text-stone-600 hover:bg-white'
                      }`}
                    >
                      {option.symbol} {option.label}
                      <span className={`ml-1 ${active ? 'text-white/80' : 'text-stone-400'}`}>
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <select
              id="beta-price-list"
              value={factors.priceListId}
              onChange={(event) => handleFactorChange('priceListId', event.target.value)}
              className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">
                {visiblePriceLists.length === 0
                  ? `Nenhuma lista em ${listCurrency === 'USD' ? 'dólar' : 'reais'}${
                      factors.local_carregamento_id ? ' neste local' : ''
                    }`
                  : 'Selecione uma lista'}
              </option>
              {visiblePriceLists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isUsdPriceList && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-black text-blue-900">Lista em dólar (USD)</p>
              <p className="mt-1 text-sm text-blue-700">
                Câmbio da lista:{' '}
                <strong>
                  {isValidExchangeRate(factors.priceListExchangeRate)
                    ? Number(factors.priceListExchangeRate).toLocaleString('pt-BR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 6,
                      })
                    : 'não informado'}
                </strong>
                {selectedPriceList ? ` · ${selectedPriceList.name}` : ''}
              </p>
              {factors.exchangeRateSource === 'manual' &&
                isValidExchangeRate(factors.priceListExchangeRate) && (
                  <button
                    type="button"
                    onClick={() =>
                      updateAppliedExchangeRate(String(factors.priceListExchangeRate), 'list')
                    }
                    className="mt-1 text-sm font-bold text-blue-800 underline"
                  >
                    Restaurar câmbio da lista
                  </button>
                )}
            </div>
            <label className="block w-full sm:w-56">
              <span className="mb-1 block text-xs font-bold text-blue-900">
                Câmbio utilizado (R$/US$)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={exchangeRateInput}
                onChange={(event) => updateAppliedExchangeRate(event.target.value, 'manual')}
                placeholder="Ex.: 5,18"
                className={`h-11 w-full rounded-xl border px-3 text-[15px] font-bold focus:outline-none focus:ring-2 ${
                  hasValidExchangeRate
                    ? 'border-blue-300 bg-white text-blue-950 focus:ring-blue-400'
                    : 'border-red-400 bg-red-50 text-red-900 focus:ring-red-400'
                }`}
              />
            </label>
          </div>
        )}

        {(selectedPriceWarnings.unpriced.length > 0 ||
          selectedPriceWarnings.manual.length > 0 ||
          selectedPriceWarnings.custom.length > 0) && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              {selectedPriceWarnings.unpriced.length > 0 && (
                <p>
                  <strong>Selecionados sem preço:</strong>{' '}
                  {materialNames(selectedPriceWarnings.unpriced)}. Entram zerados — informe um valor
                  em Configurar produtos.
                </p>
              )}
              {selectedPriceWarnings.manual.length > 0 && (
                <p>
                  <strong>Com valor informado por você:</strong>{' '}
                  {materialNames(selectedPriceWarnings.manual)}.
                </p>
              )}
              {selectedPriceWarnings.custom.length > 0 && (
                <p>
                  <strong>Matéria-prima personalizada:</strong>{' '}
                  {materialNames(selectedPriceWarnings.custom)}.
                </p>
              )}
            </div>
          </div>
        )}

        {pendingIssues.length > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{pendingIssues.join(' · ')}</span>
          </div>
        )}
      </section>

      {isMaterialsLoading && (
        <p className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">
          Carregando matérias-primas cadastradas…
        </p>
      )}
      {!isMaterialsLoading && hasNoMaterialsInDatabase && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Nenhuma matéria-prima cadastrada. Acesse o cadastro de produtos para adicionar.
        </p>
      )}

      {/* Fórmulas */}
      <div className="space-y-5">
        {calculations.map((calculation, index) => (
          <BetaFormulaCard
            key={calculation.id}
            calculation={calculation}
            index={index}
            calculator={calculator}
            embalagens={embalagens}
            produtosFormulados={produtosFormulados}
            savedFormulas={savedFormulas}
            canCompareFormulas={canCompareFormulas}
            comparisonCategoryIds={comparisonSelections[calculation.id] || []}
            comparisonAlternatives={comparisonAlternatives[calculation.id] || []}
            onToggleComparisonCategory={(categoryId) =>
              toggleComparisonCategory(calculation.id, categoryId)
            }
            onApplyComparisonAlternative={(alternative) =>
              applyComparisonAlternative(calculation.id, alternative)
            }
            onOpenReductionSimulation={() => {
              setCurrentComparisonFormula(calculation);
              setIsFertigranPModalOpen(true);
            }}
            onDuplicate={() => duplicateCalculation(calculation)}
            formulaLocked={isSavedFormulaRevision}
            onOpenProfitability={
              canProfitability ? () => setProfitabilityCalcId(calculation.id) : undefined
            }
            canRoundBatch={canRoundBatchPermission}
          />
        ))}
        {calculations.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-[15px] text-stone-500">
            Nenhuma fórmula ainda. Use <strong>Adicionar fórmula</strong> para começar.
          </div>
        )}
      </div>

      {/* Barra de ações da página */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <button
          type="button"
          onClick={addTargetFormula}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-700 hover:bg-stone-50"
        >
          <Plus className="h-4 w-4" /> Adicionar fórmula
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => calculateFormula()}
            disabled={selectedCount === 0}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            <CalculatorIcon className="h-4 w-4" /> Calcular selecionadas ({selectedCount})
          </button>
          {canSaveFormula && (
            <button
              type="button"
              onClick={saveToFormulasList}
              disabled={isSavingFormula || promptState.isOpen}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-stone-900 px-4 text-sm font-bold text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Beaker className="h-4 w-4" />
              {isSavingFormula
                ? 'Salvando batida…'
                : isSavedFormulaRevision
                  ? 'Atualizar batida'
                  : 'Salvar nova batida'}
            </button>
          )}
          {canSavePricing && pricingMode && (
            <button
              type="button"
              onClick={() => {
                if (saveProblem) {
                  showError(saveProblem);
                  return;
                }
                void savePricing();
              }}
              disabled={
                Boolean(isLocked) ||
                !hasValidExchangeRate ||
                isSavingPricing ||
                selectedCount === 0 ||
                (myRegions.orgHasRegions && myRegions.options.length === 0)
              }
              title={saveProblem || undefined}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-black text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              <Save className="h-4 w-4" />
              {isSavingPricing ? 'Salvando precificação…' : 'Salvar precificação'}
            </button>
          )}
        </div>
      </div>

      {profitabilityIndex >= 0 && calculations[profitabilityIndex].summary && (
        <BetaProfitabilityModal
          calc={calculations[profitabilityIndex]}
          calcIndex={profitabilityIndex}
          savedPricingId={calculator.savedPricingId}
          currentUser={currentUser}
          onClose={() => setProfitabilityCalcId(null)}
        />
      )}

      {currentComparisonFormula && (
        <FertigranPComparisonModal
          isOpen={isFertigranPModalOpen}
          onClose={() => setIsFertigranPModalOpen(false)}
          sourceCalculation={currentComparisonFormula}
          currentUser={currentUser}
          macros={macros}
          micros={micros}
          incompatibilityRules={incompatibilityRules}
          onApplyFertigranP={(newFormula) => {
            setCalculations((current) => [...current, { ...newFormula, id: `f_${Date.now()}` }]);
            showSuccess('Alternativa comparada adicionada como nova fórmula.');
          }}
        />
      )}
      <ProductPickerModal
        isOpen={isSettingsOpen}
        onClose={closeSettings}
        formula={calculations.find((calculation) => calculation.id === activeFormulaId) || null}
        globalMacros={macros}
        globalMicros={micros}
        isMaterialsLoading={isMaterialsLoading}
        hasNoMaterialsInDatabase={hasNoMaterialsInDatabase}
        protectedMaterialIds={protectedMaterialIds}
        currency={factors.priceListCurrency ?? 'BRL'}
        onConfirm={(updatedFormula) => {
          setCalculations((current) =>
            current.map((calculation) =>
              calculation.id === updatedFormula.id ? updatedFormula : calculation
            )
          );
        }}
      />
      <ConfirmDialog {...confirmState} onConfirm={handleConfirm} onCancel={handleCancel} />
      <PromptDialog
        isOpen={promptState.isOpen}
        title={promptState.title || 'Salvar Batida'}
        message={promptState.message || 'Dê um nome para esta Batida Salva:'}
        defaultValue={promptState.defaultValue}
        placeholder={promptState.placeholder}
        confirmLabel={promptState.confirmLabel || 'Salvar'}
        onConfirm={promptState.onConfirm}
        onCancel={() => setPromptState((previous) => ({ ...previous, isOpen: false }))}
      />
    </div>
  );
}

export type BetaCalculator = ReturnType<typeof useCalculator>;
