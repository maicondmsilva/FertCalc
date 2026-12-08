import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RawMaterial,
  PricingFactors,
  PricingRecord,
  Branch,
  PriceList,
  PriceListCurrency,
  Client,
  Agent,
  User as AppUser,
  AppSettings,
  PricingHistoryEntry,
  TargetFormula,
  IncompatibilityRule,
  SavedFormula,
} from '../types';
import {
  getClients,
  getAgents,
  getBranches,
  getPriceLists,
  getIncompatibilityRules,
  createPricingRecord,
  updatePricingRecord,
  getSavedFormulas,
  createNotification,
  getUsers,
  getManagersOfUser,
  getCompatibilityCategories,
  getMacroMaterials,
  getMicroMaterials,
  getAppSettings,
} from '../services/db';
import { useToast } from '../components/Toast';
import { formatGuarantee, formatNPK } from '../utils/formatters';
import {
  addProdutoLivre,
  applyCalculationModeChange,
  applyProdutosLivresToMaterials,
  CalculationMode,
  DEFAULT_CALCULATION_MODE,
  getCalculationMode,
  isProdutoLivreAvailable,
  removeProdutoLivre,
  updateProdutoLivre,
} from '../utils/calculationMode';
import { useCalculatorSettings } from './useCalculatorSettings';
import { notifyPricingCreated, notifyPricingEdited } from '../services/notificationService';
import { useConfirm } from './useConfirm';
import { getLocaisAtivos } from '../services/locaisCarregamentoService';
import { LocalCarregamento } from '../types/carregamento';
import { getProdutoFormuladoBySavedFormulaId } from '../services/produtosFormuladosService';
import { addHistoricoPrecos } from '../services/historicoPrecoService';
import {
  applyFreeCompositionSummary,
  calculateTargetFormula,
  calculatePricingSummary,
  formatOptimizationDiagnostics,
  hasFormulaTarget,
} from '../domain/pricing-engine';
import { getCalculationSaveBlockReason, validatePricingForSave } from '../utils/pricingValidation';
import { applyCategoryFilter, belongsToCategory } from '../utils/categoryFilter';
import {
  getPriceListCurrencySnapshot,
  hasValidPricingExchangeRate,
  listCurrencies,
  listHasCurrency,
  projectPriceList,
} from '../utils/priceListCurrency';
import {
  stripTemporaryMaterialPrices,
  withOfficialListPrice,
} from '../utils/temporaryMaterialPrice';
import { isExtraProductAvailableAtLocation } from '../utils/extraProductAvailability';
import { resetCalculationForPriceList } from '../utils/priceListSelection';
import {
  buildGuaranteeAuthorizationAuditMetadata,
  canAuthorizeGuaranteeDivergence,
  getGuaranteeDivergences,
} from '../utils/guaranteeAuthorization';
import { logAudit } from '../services/auditService';
import { createGuaranteeAuthorizationFingerprint } from '../utils/guaranteeAuthorizationFingerprint';
import {
  consumeGuaranteeAuthorizationRequest,
  createGuaranteeAuthorizationRequest,
  findApprovedGuaranteeAuthorizationRequest,
  getMyGuaranteeAuthorizationRequests,
  subscribeToMyGuaranteeAuthorizationRequests,
  type GuaranteeAuthorizationRequest,
} from '../services/guaranteeAuthorizationRequestService';
import { saveFormulaWithProduct } from '../services/savedFormulaService';
import { getSavedFormulaCompositionKey } from '../utils/savedFormulaWorkflow';
import { setCalculationBatchSelection } from '../utils/calculationSelection';
import { getNutrientes } from '../services/nutrientesService';

/** Proposta aceita pelo cliente: vira uma precificação já preenchida. */
export interface CalculatorProposalDraft {
  key: string;
  formulas: Array<{
    formula: SavedFormula;
    tons: number;
    /** Condições comerciais gravadas na proposta para este produto. */
    factors?: Partial<PricingFactors>;
    /** Preço por tonelada enviado ao cliente (para conferir divergência). */
    expectedPrice?: number;
  }>;
  /** Câmbio usado na proposta (lista em dólar). */
  appliedExchangeRate?: number;
  clientId?: string;
  regionId?: string;
  loadingLocationId?: string;
  priceListId?: string;
  priceListCurrency?: PriceListCurrency;
}

/** Id das fórmulas abertas a partir de uma proposta (para comparar com o preço enviado). */
export const proposalCalculationId = (index: number) => `proposta_${index}`;

interface UseCalculatorProps {
  initialProposal?: CalculatorProposalDraft | null;
  initialData?: PricingRecord | null;
  initialFormulaToLoad?: SavedFormula | null;
  initialBranchId?: string;
  initialLoadingLocationId?: string;
  initialPriceListId?: string;
  /** Moeda da lista ao abrir a partir de uma batida salva. */
  initialPriceListCurrency?: PriceListCurrency;
  onClearEditing?: () => void;
  onSaveSuccess?: (record: PricingRecord) => void;
  onSavedFormulaSuccess?: () => void;
  currentUser: AppUser;
}

const DEFAULT_BRANCH_NAME = 'FERTIGRAN UBERABA';
const DEFAULT_LOCAL_NAME = 'CARREGAMENTO UBERABA';
const PURE_PRODUCT_WEIGHT = 1000;

/** Fonte de NPK do micro conforme o cadastro; sem cadastro, mantém o que veio da lista. */
const catalogNpk = (material?: { n?: number; p?: number; k?: number }) =>
  material
    ? { n: Number(material.n) || 0, p: Number(material.p) || 0, k: Number(material.k) || 0 }
    : {};

export function useCalculator({
  initialProposal,
  initialData,
  initialFormulaToLoad,
  initialBranchId,
  initialLoadingLocationId,
  initialPriceListId,
  initialPriceListCurrency,
  onClearEditing,
  onSaveSuccess,
  onSavedFormulaSuccess,
  currentUser,
}: UseCalculatorProps) {
  const { showSuccess, showError } = useToast();
  const { confirmState, confirm, handleConfirm, handleCancel } = useConfirm();

  // Prompt dialog state for naming saved formulas
  const [promptState, setPromptState] = useState<{
    isOpen: boolean;
    defaultValue: string;
    title?: string;
    message?: string;
    placeholder?: string;
    confirmLabel?: string;
    onConfirm: (v: string) => void | Promise<void>;
  }>({ isOpen: false, defaultValue: '', onConfirm: () => {} });

  const { isSettingsOpen, activeFormulaId, openSettings, closeSettings } = useCalculatorSettings();
  const [status, setStatus] = useState<'Em Andamento' | 'Fechada' | 'Perdida'>('Em Andamento');

  const [isFertigranPModalOpen, setIsFertigranPModalOpen] = useState(false);
  const [currentComparisonFormula, setCurrentComparisonFormula] = useState<TargetFormula | null>(
    null
  );

  const [isProfitabilityModalOpen, setIsProfitabilityModalOpen] = useState(false);
  const [profitabilityTargetCalc, setProfitabilityTargetCalc] = useState<TargetFormula | null>(
    null
  );
  const [profitabilityTargetIndex, setProfitabilityTargetIndex] = useState<number>(0);
  const [savedPricingId, setSavedPricingId] = useState<string | undefined>(
    initialData?.id || undefined
  );
  const [isSavingPricing, setIsSavingPricing] = useState(false);
  const [isSavingFormula, setIsSavingFormula] = useState(false);
  const [myGuaranteeRequests, setMyGuaranteeRequests] = useState<GuaranteeAuthorizationRequest[]>(
    []
  );
  const [isLoadingGuaranteeRequests, setIsLoadingGuaranteeRequests] = useState(false);
  const [guaranteeRequestsError, setGuaranteeRequestsError] = useState(false);
  const pricingSaveInFlightRef = useRef(false);
  const formulaSaveInFlightRef = useRef(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [priceLists, setPriceLists] = useState<PriceList[]>([]);
  const [locaisCarregamento, setLocaisCarregamento] = useState<LocalCarregamento[]>([]);
  const [locaisLoaded, setLocaisLoaded] = useState(false);
  const [availableClients, setAvailableClients] = useState<Client[]>([]);
  const [availableAgents, setAvailableAgents] = useState<Agent[]>([]);

  const [clientSearch, setClientSearch] = useState('');
  const [agentSearch, setAgentSearch] = useState('');
  const [showClientResults, setShowClientResults] = useState(false);
  const [showAgentResults, setShowAgentResults] = useState(false);

  const [macros, setMacros] = useState<RawMaterial[]>([]);
  const [micros, setMicros] = useState<RawMaterial[]>([]);
  const [catalogMacros, setCatalogMacros] = useState<Awaited<ReturnType<typeof getMacroMaterials>>>(
    []
  );
  const [catalogMicros, setCatalogMicros] = useState<Awaited<ReturnType<typeof getMicroMaterials>>>(
    []
  );
  const [isMaterialsLoading, setIsMaterialsLoading] = useState<boolean>(true);
  const [materialsLoadError, setMaterialsLoadError] = useState<boolean>(false);
  const [incompatibilityRules, setIncompatibilityRules] = useState<IncompatibilityRule[]>([]);
  const [compCategories, setCompCategories] = useState<any[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    companyName: 'FertCalc Pro',
    companyLogo: '',
    defaultFactorBRL: 0.8,
    defaultFactorUSD: 0,
  });

  const isLocked = initialData && initialData.status !== 'Em Andamento';

  const [factors, setFactors] = useState<PricingFactors>({
    targetFormula: '',
    factor: 0.8,
    discount: 0,
    margin: 0,
    freight: 0,
    tipoFrete: 'CIF',
    taxRate: 0,
    commission: 0,
    monthlyInterestRate: 0,
    dueDate: '',
    exemptCurrentMonth: false,
    interestStartDate: '',
    client: { id: '', code: '', name: '', document: '' },
    agent: { id: '', code: '', name: '', document: '' },
    branchId: '',
    priceListId: '',
    totalTons: 0,
  });

  const [calculations, setCalculations] = useState<TargetFormula[]>([]);
  const [formulaProductSelections, setFormulaProductSelections] = useState<Record<string, string>>(
    {}
  );
  const [formulaProductSnapshots, setFormulaProductSnapshots] = useState<
    Record<string, { formula: string; macros: RawMaterial[]; micros: RawMaterial[] }>
  >({});
  const hasAppliedInitialDefaults = useRef(false);
  // Chave "lista:moeda" da última lista aplicada (a mesma lista pode ser usada em R$ ou US$).
  const currencySnapshotPriceListId = useRef(
    initialData?.factors.priceListCurrency
      ? `${initialData.factors.priceListId}:${initialData.factors.priceListCurrency}`
      : ''
  );
  const priceListResetRequested = useRef<string>('');

  const getProductFormulaLabel = (material?: RawMaterial | null) => {
    if (!material) return '';

    if (material.type === 'macro') {
      return `${Number(material.n || 0)}-${Number(material.p || 0)}-${Number(material.k || 0)}`;
    }

    const guarantees = (material.microGuarantees || [])
      .filter((item) => Number(item.value) > 0)
      .map((item) => `${item.name} ${Number(item.value).toFixed(2)}%`);

    return guarantees.length > 0 ? guarantees.join(' + ') : material.name;
  };

  const refreshMyGuaranteeRequests = useCallback(async () => {
    setIsLoadingGuaranteeRequests(true);
    setGuaranteeRequestsError(false);
    try {
      setMyGuaranteeRequests(await getMyGuaranteeAuthorizationRequests(currentUser.id));
    } catch (error) {
      console.error('[useCalculator] Falha ao carregar solicitações de garantias:', error);
      setGuaranteeRequestsError(true);
    } finally {
      setIsLoadingGuaranteeRequests(false);
    }
  }, [currentUser.id]);

  // ─── Effects ──────────────────────────────────────────────

  // Cadastro de nutrientes: o cálculo passa a reconhecer siglas, nomes e nomes
  // alternativos cadastrados (ex.: um micro novo) como o mesmo nutriente.
  useEffect(() => {
    getNutrientes().catch((error) => console.error('[calculadora] nutrientes:', error));
  }, []);

  useEffect(() => {
    if (initialData) {
      setMacros(initialData.macros);
      setMicros(initialData.micros);
      setFactors(initialData.factors);
      const validStatus = (['Em Andamento', 'Fechada', 'Perdida'] as const).includes(
        initialData.status as any
      )
        ? (initialData.status as 'Em Andamento' | 'Fechada' | 'Perdida')
        : 'Em Andamento';
      setStatus(validStatus);
      setClientSearch(initialData.factors.client.name);
      setAgentSearch(initialData.factors.agent.name);
      setCalculations(initialData.calculations || []);
      setFormulaProductSelections({});
      setFormulaProductSnapshots({});
      hasAppliedInitialDefaults.current = true;
    }
  }, [initialData]);

  useEffect(() => {
    if (initialFormulaToLoad) {
      setMacros(initialFormulaToLoad.macros);
      setMicros(initialFormulaToLoad.micros);
      setFactors((prev) => ({
        ...prev,
        targetFormula: initialFormulaToLoad.targetFormula,
        branchId: initialBranchId || prev.branchId,
        local_carregamento_id: initialLoadingLocationId || prev.local_carregamento_id,
        priceListId: initialPriceListId || prev.priceListId,
        priceListCurrency: initialPriceListCurrency || prev.priceListCurrency,
      }));
      setCalculations([
        {
          id: `f_${Date.now()}`,
          savedFormulaId: initialFormulaToLoad.id,
          formula: initialFormulaToLoad.targetFormula,
          selected: true,
          category: initialFormulaToLoad.category ?? 'all',
          targetCa: initialFormulaToLoad.targetCa,
          targetS: initialFormulaToLoad.targetS,
          targetMicros: initialFormulaToLoad.targetMicros,
          modo_calculo: DEFAULT_CALCULATION_MODE,
          produtos_livres: [],
          factors: {
            ...factors,
            targetFormula: initialFormulaToLoad.targetFormula,
            branchId: initialBranchId || factors.branchId,
            local_carregamento_id: initialLoadingLocationId || factors.local_carregamento_id,
            priceListId: initialPriceListId || factors.priceListId,
            priceListCurrency: initialPriceListCurrency || factors.priceListCurrency,
          },
          macros: initialFormulaToLoad.macros,
          micros: initialFormulaToLoad.micros,
        },
      ]);
      setFormulaProductSelections({});
      setFormulaProductSnapshots({});
    }
  }, [
    initialFormulaToLoad,
    initialBranchId,
    initialLoadingLocationId,
    initialPriceListId,
    initialPriceListCurrency,
  ]);

  // Proposta aceita: uma fórmula por produto aceito, com as toneladas do cliente.
  useEffect(() => {
    if (!initialProposal || initialProposal.formulas.length === 0) return;
    const shared = {
      local_carregamento_id: initialProposal.loadingLocationId,
      priceListId: initialProposal.priceListId,
      priceListCurrency: initialProposal.priceListCurrency,
      regionId: initialProposal.regionId,
      appliedExchangeRate: initialProposal.appliedExchangeRate,
      exchangeRateSource: initialProposal.appliedExchangeRate ? ('manual' as const) : undefined,
    };
    const defined = Object.fromEntries(
      Object.entries(shared).filter(([, value]) => value !== undefined && value !== '')
    );
    setFactors((prev) => ({ ...prev, ...defined }));
    setCalculations(
      initialProposal.formulas.map(({ formula, tons, factors: itemFactors }, index) => ({
        id: proposalCalculationId(index),
        savedFormulaId: formula.id,
        formula: formula.targetFormula,
        selected: true,
        category: formula.category ?? 'all',
        targetCa: formula.targetCa,
        targetS: formula.targetS,
        targetMicros: formula.targetMicros,
        modo_calculo: DEFAULT_CALCULATION_MODE,
        produtos_livres: [],
        factors: {
          ...factors,
          ...defined,
          ...(itemFactors || {}),
          targetFormula: formula.targetFormula,
          totalTons: tons,
        },
        macros: formula.macros,
        micros: formula.micros,
      }))
    );
    setFormulaProductSelections({});
    setFormulaProductSnapshots({});
    // Só quando chega uma proposta nova.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProposal?.key]);

  const proposalClientApplied = useRef<string | null>(null);

  // Cliente da proposta: aplicado quando a lista de clientes chega.
  useEffect(() => {
    if (!initialProposal?.clientId || proposalClientApplied.current === initialProposal.key) return;
    const client = availableClients.find((item) => item.id === initialProposal.clientId);
    if (!client) return;
    proposalClientApplied.current = initialProposal.key;
    setFactors((prev) => ({ ...prev, client }));
    setCalculations((current) =>
      current.map((calculation) => ({
        ...calculation,
        factors: { ...calculation.factors, client },
      }))
    );
    setClientSearch(client.name);
  }, [initialProposal, availableClients]);

  useEffect(() => {
    const loadData = async () => {
      setIsMaterialsLoading(true);
      setMaterialsLoadError(false);
      try {
        const [
          savedBranches,
          savedLists,
          savedClients,
          savedAgents,
          savedRules,
          savedCategories,
          savedCatalogMacros,
          savedCatalogMicros,
          savedAppSettings,
        ] = await Promise.all([
          getBranches(),
          getPriceLists(),
          getClients(),
          getAgents(),
          getIncompatibilityRules(),
          getCompatibilityCategories(),
          getMacroMaterials(),
          getMicroMaterials(),
          getAppSettings(),
        ]);
        setBranches(savedBranches);
        setPriceLists(savedLists);
        setAvailableClients(savedClients);
        setAvailableAgents(savedAgents);
        setIncompatibilityRules(savedRules);
        setCompCategories(savedCategories);
        setCatalogMacros(savedCatalogMacros);
        setCatalogMicros(savedCatalogMicros);
        if (savedAppSettings) setAppSettings(savedAppSettings);
      } catch (error) {
        console.error('[useCalculator] Falha ao carregar dados da calculadora:', error);
        showError(
          'Não foi possível carregar filiais, listas de preço e cadastros iniciais da calculadora.'
        );
        setMaterialsLoadError(true);
        setBranches([]);
        setPriceLists([]);
        setAvailableClients([]);
        setAvailableAgents([]);
        setIncompatibilityRules([]);
        setCompCategories([]);
        setCatalogMacros([]);
        setCatalogMicros([]);
      } finally {
        setIsMaterialsLoading(false);
      }
    };
    loadData();
  }, []);

  useEffect(() => {
    void refreshMyGuaranteeRequests();
    return subscribeToMyGuaranteeAuthorizationRequests(currentUser.id, () => {
      void refreshMyGuaranteeRequests();
    });
  }, [currentUser.id, refreshMyGuaranteeRequests]);

  const [currency, setCurrency] = useState<'BRL' | 'USD'>('BRL');

  // Load locais de carregamento (all active, independent of branch)
  useEffect(() => {
    getLocaisAtivos()
      .then(setLocaisCarregamento)
      .catch((error) => {
        console.error('[useCalculator] Falha ao carregar locais de carregamento:', error);
        setLocaisCarregamento([]);
        showError(
          'Não foi possível carregar os locais de carregamento. Recarregue a página ou tente novamente.'
        );
      })
      .finally(() => setLocaisLoaded(true));
  }, []);

  useEffect(() => {
    const shouldSkipInitialDefaults =
      !!initialData || hasAppliedInitialDefaults.current || isMaterialsLoading || !locaisLoaded;

    // Defaults are applied only once on the first fresh calculator open.
    if (shouldSkipInitialDefaults) {
      return;
    }

    const defaultBranch = branches.find((branch) => branch.name === DEFAULT_BRANCH_NAME);
    const defaultLocal = locaisCarregamento.find((local) => local.nome === DEFAULT_LOCAL_NAME);
    const selectedLocalId = initialLoadingLocationId || defaultLocal?.id || '';
    const latestPriceList = priceLists
      .filter(
        (list) =>
          !list.arquivadoEm && (!selectedLocalId || list.local_carregamento_id === selectedLocalId)
      )
      .slice()
      .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime())[0];

    setFactors((prev) => ({
      ...prev,
      branchId: prev.branchId || initialBranchId || defaultBranch?.id || '',
      local_carregamento_id: prev.local_carregamento_id || selectedLocalId || undefined,
      priceListId: prev.priceListId || initialPriceListId || latestPriceList?.id || '',
    }));

    hasAppliedInitialDefaults.current = true;
  }, [
    branches,
    initialBranchId,
    initialData,
    initialLoadingLocationId,
    initialPriceListId,
    isMaterialsLoading,
    locaisCarregamento,
    locaisLoaded,
    priceLists,
  ]);

  // Update prices when list changes
  useEffect(() => {
    if (factors.priceListId) {
      const rawList = priceLists.find((l) => l.id === factors.priceListId);
      if (rawList) {
        // A lista é lida na moeda escolhida (preços e produtos daquela moeda).
        const requestedCurrency = factors.priceListCurrency ?? 'BRL';
        const listCurrency = listHasCurrency(rawList, requestedCurrency)
          ? requestedCurrency
          : (listCurrencies(rawList)[0] ?? 'BRL');
        // Produtos da lista sem preço nesta moeda também aparecem (zerados).
        const selectedList = projectPriceList(rawList, listCurrency, { includeUnpriced: true });
        const snapshotKey = `${selectedList.id}:${listCurrency}`;
        const currencySnapshot = getPriceListCurrencySnapshot(selectedList);
        const defaultFactor =
          currencySnapshot.priceListCurrency === 'USD'
            ? (appSettings.defaultFactorUSD ?? 0)
            : (appSettings.defaultFactorBRL ?? 0.8);
        const shouldRefreshCurrencySnapshot = currencySnapshotPriceListId.current !== snapshotKey;
        const shouldResetProducts = priceListResetRequested.current === selectedList.id;
        if (shouldRefreshCurrencySnapshot) {
          currencySnapshotPriceListId.current = snapshotKey;
          setFactors((previousFactors) => ({
            ...previousFactors,
            ...currencySnapshot,
            ...(!initialData ? { factor: defaultFactor } : {}),
          }));
        }
        const canViewExtraProducts =
          currentUser.role === 'master' ||
          currentUser.role === 'admin' ||
          currentUser.permissions?.calculator_extraProducts === true;
        const listedMacroIds = new Set(selectedList.macros.map((material) => material.id));
        const listedMicroIds = new Set(selectedList.micros.map((material) => material.id));
        const extraMacros = canViewExtraProducts
          ? catalogMacros.filter(
              (material) =>
                material.ativo !== false &&
                isExtraProductAvailableAtLocation(material, factors.local_carregamento_id) &&
                !listedMacroIds.has(material.id)
            )
          : [];
        const extraMicros = canViewExtraProducts
          ? catalogMicros.filter(
              (material) =>
                material.ativo !== false &&
                isExtraProductAvailableAtLocation(material, factors.local_carregamento_id) &&
                !listedMicroIds.has(material.id)
            )
          : [];
        // Macros da Linha Diferenciada chegam desmarcadas por padrão
        const newMacros = [
          ...selectedList.macros
            .filter((material) => {
              const catalogMaterial = catalogMacros.find((item) => item.id === material.id);
              return catalogMaterial?.ativo !== false;
            })
            .map((material) => ({
              ...withOfficialListPrice(material),
              isOutsidePriceList: false,
              // Sem preço chega desmarcado: com custo zero o cálculo o escolheria "de graça".
              selected: !material.isPremiumLine && !material.isMissingListPrice,
              quantity: 0,
              minQuantity:
                catalogMacros.find((item) => item.id === material.id)?.minQuantity ??
                material.minQuantity ??
                0,
              maxQuantity:
                catalogMacros.find((item) => item.id === material.id)?.maxQuantity ??
                material.maxQuantity ??
                0,
              minQty:
                catalogMacros.find((item) => item.id === material.id)?.minQuantity !== undefined
                  ? catalogMacros.find((item) => item.id === material.id)?.minQuantity || 0
                  : material.minQuantity !== undefined
                    ? material.minQuantity
                    : material.type === 'macro' &&
                        !material.name.toLowerCase().includes('enchimento')
                      ? 50
                      : material.minQty || 0,
              maxQty:
                catalogMacros.find((item) => item.id === material.id)?.maxQuantity ??
                material.maxQuantity ??
                material.maxQty ??
                0,
            })),
          ...extraMacros.map((m) => ({
            ...m,
            type: 'macro' as const,
            price: 0,
            selected: false,
            quantity: 0,
            minQty: m.minQuantity || 0,
            maxQty: m.maxQuantity || 0,
            isOutsidePriceList: true,
          })),
        ];
        // Micros chegam sempre desmarcados — usuário escolhe quais usar
        const newMicros = [
          ...selectedList.micros
            .filter((material) => {
              const catalogMaterial = catalogMicros.find((item) => item.id === material.id);
              return catalogMaterial?.ativo !== false;
            })
            .map((material) => ({
              ...withOfficialListPrice(material),
              // NPK do micro vem sempre do cadastro (listas antigas guardaram 0).
              ...catalogNpk(catalogMicros.find((item) => item.id === material.id)),
              isOutsidePriceList: false,
              selected: false,
              quantity: 0,
              minQuantity:
                catalogMicros.find((item) => item.id === material.id)?.minQuantity ??
                material.minQuantity ??
                0,
              maxQuantity:
                catalogMicros.find((item) => item.id === material.id)?.maxQuantity ??
                material.maxQuantity ??
                0,
              minQty:
                catalogMicros.find((item) => item.id === material.id)?.minQuantity !== undefined
                  ? catalogMicros.find((item) => item.id === material.id)?.minQuantity || 0
                  : material.minQuantity !== undefined
                    ? material.minQuantity
                    : material.minQty || 0,
              maxQty:
                catalogMicros.find((item) => item.id === material.id)?.maxQuantity ??
                material.maxQuantity ??
                material.maxQty ??
                0,
            })),
          ...extraMicros.map((m) => ({
            ...m,
            type: 'micro' as const,
            price: 0,
            n: Number(m.n) || 0,
            p: Number(m.p) || 0,
            k: Number(m.k) || 0,
            s: 0,
            ca: 0,
            selected: false,
            quantity: 0,
            minQty: m.minQuantity || 0,
            maxQty: m.maxQuantity || 0,
            isOutsidePriceList: true,
          })),
        ];

        setMacros(newMacros);
        setMicros(newMicros);
        setCurrency(selectedList.currency || 'BRL');

        setCalculations((prevCalculations) =>
          prevCalculations.map((calc) => {
            if (shouldResetProducts) {
              return resetCalculationForPriceList(
                calc,
                newMacros,
                newMicros,
                selectedList.id,
                currencySnapshot,
                defaultFactor
              );
            }

            if (!calc.selected) {
              return shouldRefreshCurrencySnapshot
                ? {
                    ...calc,
                    factors: {
                      ...calc.factors,
                      ...currencySnapshot,
                      ...(!initialData ? { factor: defaultFactor } : {}),
                    },
                    summary: undefined,
                  }
                : calc;
            }

            const updatedCalcMacros = newMacros.map((newP) => {
              const savedP = calc.macros.find((s) => s.id === newP.id);
              if (savedP) {
                return {
                  ...newP,
                  selected: savedP.selected,
                  quantity: savedP.quantity,
                  minQty: savedP.minQty,
                  maxQty: savedP.maxQty,
                };
              }
              return { ...newP, selected: false, quantity: 0, minQty: 0, maxQty: 0 };
            });

            const updatedCalcMicros = newMicros.map((newP) => {
              const savedP = calc.micros.find((s) => s.id === newP.id);
              if (savedP) {
                return {
                  ...newP,
                  selected: savedP.selected,
                  quantity: savedP.quantity,
                  minQty: savedP.minQty,
                  maxQty: savedP.maxQty,
                };
              }
              return { ...newP, selected: false, quantity: 0, minQty: 0, maxQty: 0 };
            });

            return {
              ...calc,
              factors: shouldRefreshCurrencySnapshot
                ? {
                    ...calc.factors,
                    ...currencySnapshot,
                    ...(!initialData ? { factor: defaultFactor } : {}),
                  }
                : calc.factors,
              macros: updatedCalcMacros,
              micros: updatedCalcMicros,
            };
          })
        );
        if (shouldResetProducts) {
          priceListResetRequested.current = '';
          setFormulaProductSelections({});
          setFormulaProductSnapshots({});
        }
      }
    }
  }, [
    catalogMacros,
    catalogMicros,
    appSettings.defaultFactorBRL,
    appSettings.defaultFactorUSD,
    currentUser,
    factors.local_carregamento_id,
    factors.priceListId,
    factors.priceListCurrency,
    initialData,
    priceLists,
  ]);

  // ─── Handlers ─────────────────────────────────────────────

  const [expandedCalc, setExpandedCalc] = useState<string | null>(null);
  const [microsInGear, setMicrosInGear] = useState<boolean>(true);

  const restoreGuaranteeAuthorizationRequest = (
    request: GuaranteeAuthorizationRequest
  ): boolean => {
    const snapshot = request.pricingSnapshot;
    if (
      !snapshot?.factors ||
      !Array.isArray(snapshot.macros) ||
      !Array.isArray(snapshot.micros) ||
      !Array.isArray(snapshot.calculations) ||
      snapshot.calculations.length === 0
    ) {
      showError('A composição desta solicitação está incompleta e não pode ser restaurada.');
      return false;
    }

    setMacros(snapshot.macros);
    setMicros(snapshot.micros);
    setFactors(snapshot.factors);
    setCalculations(snapshot.calculations);
    setStatus(
      snapshot.status === 'Fechada' || snapshot.status === 'Perdida'
        ? snapshot.status
        : 'Em Andamento'
    );
    setClientSearch(snapshot.factors.client?.name || '');
    setAgentSearch(snapshot.factors.agent?.name || '');
    setFormulaProductSelections({});
    setFormulaProductSnapshots({});
    setSavedPricingId(undefined);
    setExpandedCalc(snapshot.calculations[0]?.id || null);
    hasAppliedInitialDefaults.current = true;
    showSuccess(
      request.status === 'approved'
        ? 'Composição autorizada restaurada. Revise os dados e salve a precificação.'
        : 'Composição da solicitação restaurada para revisão.'
    );
    return true;
  };
  const hasNoMaterialsInDatabase =
    !isMaterialsLoading &&
    !materialsLoadError &&
    (priceLists.length === 0 ||
      priceLists.every((list) => (list.macros?.length || 0) + (list.micros?.length || 0) === 0));

  const handleMacroChange = (
    id: string,
    field: keyof RawMaterial,
    value: string | number | boolean
  ) => {
    const nextMacros = macros.map((m) => (m.id === id ? { ...m, [field]: value } : m));
    setMacros(nextMacros);

    setCalculations((prev) =>
      prev.map((calc) => {
        const updatedCalcMacros = (calc.macros.length > 0 ? calc.macros : nextMacros).map((m) =>
          m.id === id ? { ...m, [field]: value } : m
        );
        if (hasFormulaTarget(calc.formula)) {
          return {
            ...calc,
            macros: updatedCalcMacros,
          };
        }
        return applyFreeCompositionSummary(calc, updatedCalcMacros, calc.micros);
      })
    );
  };

  const handleMicroChange = (
    id: string,
    field: keyof RawMaterial,
    value: string | number | boolean
  ) => {
    const nextMicros = micros.map((m) => (m.id === id ? { ...m, [field]: value } : m));
    setMicros(nextMicros);

    setCalculations((prev) =>
      prev.map((calc) => {
        const updatedCalcMicros = (calc.micros.length > 0 ? calc.micros : nextMicros).map((m) =>
          m.id === id ? { ...m, [field]: value } : m
        );
        if (hasFormulaTarget(calc.formula)) {
          return {
            ...calc,
            micros: updatedCalcMicros,
          };
        }
        return applyFreeCompositionSummary(calc, calc.macros, updatedCalcMicros);
      })
    );
  };

  /**
   * Troca a moeda da lista (R$ ou US$): a calculadora passa a usar os preços e
   * os produtos daquela moeda. Os produtos das fórmulas são recarregados.
   */
  const setPriceListCurrency = (currency: PriceListCurrency) => {
    if ((factors.priceListCurrency ?? 'BRL') === currency) return;
    if (factors.priceListId) priceListResetRequested.current = factors.priceListId;
    setFactors((previous) => ({ ...previous, priceListCurrency: currency }));
  };

  const handleFactorChange = (field: keyof PricingFactors, value: string | number | boolean) => {
    if (field === 'priceListId') {
      priceListResetRequested.current = String(value || '');
    }
    setFactors((previous) => ({ ...previous, [field]: value }));
  };

  const addMacro = () => {
    setMacros([
      ...macros,
      {
        id: Date.now().toString(),
        type: 'macro',
        name: '',
        price: 0,
        n: 0,
        p: 0,
        k: 0,
        s: 0,
        ca: 0,
        microGuarantees: [],
        minQty: 50,
        maxQty: 1000,
        selected: true,
        quantity: 0,
      },
    ]);
  };

  const addMicro = () => {
    setMicros([
      ...micros,
      {
        id: Date.now().toString(),
        type: 'micro',
        name: '',
        price: 0,
        n: 0,
        p: 0,
        k: 0,
        s: 0,
        ca: 0,
        microGuarantees: [],
        minQty: 0,
        maxQty: 1000,
        selected: true,
        quantity: 0,
      },
    ]);
  };

  const removeMacro = (id: string) => setMacros(macros.filter((m) => m.id !== id));
  const removeMicro = (id: string) => setMicros(micros.filter((m) => m.id !== id));

  const calculateSummary = calculatePricingSummary;

  const calculateFormula = (targetFormulaId?: string) => {
    const formulasToCalculate = targetFormulaId
      ? calculations.filter((c) => c.id === targetFormulaId)
      : calculations.filter((c) => c.selected);

    if (formulasToCalculate.length === 0 && !targetFormulaId) {
      showError('Selecione ao menos uma fórmula para calcular.');
      return;
    }

    const formulaWithoutExchangeRate = formulasToCalculate.find(
      (calculation) => !hasValidPricingExchangeRate(calculation.factors)
    );
    if (formulaWithoutExchangeRate) {
      showError('Informe um câmbio maior que zero antes de calcular uma lista em dólar.');
      return;
    }

    const updatedCalculations = [...calculations];

    formulasToCalculate.forEach((calc) => {
      const result = calculateTargetFormula({
        calculation: calc,
        defaultMacros: macros,
        defaultMicros: micros,
        microsInGear,
        incompatibilityRules,
      });
      const calcIndex = updatedCalculations.findIndex((item) => item.id === calc.id);
      if (calcIndex !== -1) updatedCalculations[calcIndex] = result.calculation;

      if (result.issue?.code === 'EMPTY_FREE_PRODUCTS') {
        showError('Adicione ao menos um produto livre com quantidade em kg para calcular.');
      } else if (result.issue?.code === 'UNKNOWN_FREE_PRODUCT') {
        showError(
          `Produto livre (${result.issue.productId}) não foi encontrado na lista de preço atual.`
        );
      } else if (result.issue?.code === 'MISSING_MICRO_TARGET_SOURCE') {
        showError(
          `Selecione em Produtos uma matéria-prima que forneça: ${result.issue.micronutrients.join(', ')}.`
        );
      } else if (result.issue?.code === 'INFEASIBLE_FORMULA') {
        showError(
          `A formulação ${result.issue.formula} não fecha. ${formatOptimizationDiagnostics(result.issue.diagnostics)}`
        );
      }
    });

    setCalculations(updatedCalculations);
  };

  const addTargetFormula = () => {
    const newCalc: TargetFormula = {
      id: Date.now().toString(),
      formula: '',
      selected: true,
      modo_calculo: DEFAULT_CALCULATION_MODE,
      produtos_livres: [],
      factors: { ...factors },
      macros: [...macros],
      micros: [...micros],
    };
    setCalculations([...calculations, newCalc]);
  };

  const removeTargetFormula = (id: string) => {
    setCalculations(calculations.filter((c) => c.id !== id));
  };

  const updateCalculation = (
    id: string,
    field: keyof TargetFormula,
    value: TargetFormula[keyof TargetFormula]
  ) => {
    if (field === 'selected' && typeof value === 'boolean') {
      setCalculations((previous) => setCalculationBatchSelection(previous, id, value));
      return;
    }

    setCalculations(
      calculations.map((c) => {
        if (c.id === id) {
          let updatedFormula = {
            ...c,
            [field]: value,
            approximation: undefined,
            notClosed: undefined,
            arredondamento: undefined,
          };

          // Troca de filtro: aplica a categoria à lista DESTA fórmula, mantendo
          // mínimo/máximo, preços temporários, personalizadas e os produtos
          // fixados à mão (📌). Mesma regra usada pela comparação.
          if (field === 'category') {
            const category = value as string;
            updatedFormula.macros = applyCategoryFilter({
              current: c.macros.length > 0 ? c.macros : macros,
              catalog: macros,
              category,
              type: 'macro',
            });
            updatedFormula.micros = applyCategoryFilter({
              current: c.micros.length > 0 ? c.micros : micros,
              catalog: micros,
              category,
              type: 'micro',
            });

            // Lista padrão para fórmulas novas (como antes): só a categoria do cadastro.
            setMacros(
              macros.map((m) => ({ ...m, selected: belongsToCategory(m, category, 'macro') }))
            );
            setMicros(
              micros.map((m) => ({ ...m, selected: belongsToCategory(m, category, 'micro') }))
            );
          }

          if (!hasFormulaTarget(updatedFormula.formula)) {
            return applyFreeCompositionSummary(
              updatedFormula,
              updatedFormula.macros.length > 0 ? updatedFormula.macros : macros,
              updatedFormula.micros.length > 0 ? updatedFormula.micros : micros
            );
          }

          return { ...updatedFormula, summary: undefined, approximation: undefined };
        }
        return c;
      })
    );
  };

  const applyFormulaApproximation = (id: string) => {
    const selectedApproximation = calculations.find(
      (calculation) => calculation.id === id
    )?.approximation;
    if (!selectedApproximation) return;
    setCalculations((previous) =>
      previous.map((calculation) => {
        if (calculation.id !== id || !calculation.approximation) return calculation;
        const approximation = calculation.approximation;
        return {
          ...calculation,
          formula: approximation.suggestedFormula,
          macros: approximation.macros,
          micros: approximation.micros,
          summary: approximation.summary,
          targetCa:
            Number(calculation.targetCa) > 0
              ? approximation.summary.resultingCa
              : calculation.targetCa,
          targetS:
            Number(calculation.targetS) > 0
              ? approximation.summary.resultingS
              : calculation.targetS,
          targetMicros: {
            ...(calculation.targetMicros || {}),
            ...approximation.targetMicros,
          },
          approximation: undefined,
          notClosed: undefined,
          arredondamento: undefined,
        };
      })
    );
    showSuccess(`Sugestão ${selectedApproximation.suggestedFormula} aplicada à fórmula.`);
  };

  const setCalculationProduct = (calcId: string, productId?: string) => {
    setCalculations((prev) =>
      prev.map((calc) => {
        if (calc.id !== calcId) return calc;

        if (!productId) {
          const snapshot = formulaProductSnapshots[calcId];
          if (!snapshot) return calc;

          return {
            ...calc,
            formula: snapshot.formula,
            macros: snapshot.macros,
            micros: snapshot.micros,
            summary: calculateSummary(snapshot.macros, snapshot.micros, calc.factors),
          };
        }

        const availableMacros = calc.macros.length > 0 ? calc.macros : macros;
        const availableMicros = calc.micros.length > 0 ? calc.micros : micros;
        const selectedProduct = [...availableMacros, ...availableMicros].find(
          (material) => material.id === productId
        );

        if (!selectedProduct) {
          showError(
            'O produto selecionado não está disponível na lista de preço atual. Verifique a lista selecionada ou escolha outro produto.'
          );
          return calc;
        }

        const nextMacros = availableMacros.map((material) => ({
          ...material,
          selected: selectedProduct.type === 'macro' && material.id === selectedProduct.id,
          quantity: material.id === selectedProduct.id ? PURE_PRODUCT_WEIGHT : 0,
          minQty: material.id === selectedProduct.id ? PURE_PRODUCT_WEIGHT : material.minQty,
          maxQty: material.id === selectedProduct.id ? PURE_PRODUCT_WEIGHT : material.maxQty,
        }));

        const nextMicros = availableMicros.map((material) => ({
          ...material,
          selected: selectedProduct.type === 'micro' && material.id === selectedProduct.id,
          quantity: material.id === selectedProduct.id ? PURE_PRODUCT_WEIGHT : 0,
          minQty: material.id === selectedProduct.id ? PURE_PRODUCT_WEIGHT : material.minQty,
          maxQty: material.id === selectedProduct.id ? PURE_PRODUCT_WEIGHT : material.maxQty,
        }));

        return {
          ...calc,
          macros: nextMacros,
          micros: nextMicros,
          summary: calculateSummary(nextMacros, nextMicros, calc.factors),
        };
      })
    );

    if (productId) {
      const currentCalc = calculations.find((calc) => calc.id === calcId);
      if (currentCalc && !formulaProductSelections[calcId]) {
        setFormulaProductSnapshots((prev) => ({
          ...prev,
          [calcId]: {
            formula: currentCalc.formula,
            macros: currentCalc.macros.length > 0 ? currentCalc.macros : macros,
            micros: currentCalc.micros.length > 0 ? currentCalc.micros : micros,
          },
        }));
      }

      setFormulaProductSelections((prev) => ({
        ...prev,
        [calcId]: productId,
      }));
      return;
    }

    setFormulaProductSelections((prev) => {
      const next = { ...prev };
      delete next[calcId];
      return next;
    });
    setFormulaProductSnapshots((prev) => {
      const next = { ...prev };
      delete next[calcId];
      return next;
    });
  };

  const setCalculationMode = (calcId: string, mode: CalculationMode) => {
    setCalculations((prev) =>
      prev.map((calc) => {
        if (calc.id !== calcId) return calc;

        const availableMacros = calc.macros.length > 0 ? calc.macros : macros;
        const availableMicros = calc.micros.length > 0 ? calc.micros : micros;
        const nextCalc = applyCalculationModeChange(calc, mode, availableMacros, availableMicros);

        return {
          ...nextCalc,
          summary: calculateSummary(nextCalc.macros, nextCalc.micros, calc.factors),
        };
      })
    );

    setFormulaProductSelections((prev) => {
      const next = { ...prev };
      delete next[calcId];
      return next;
    });

    setFormulaProductSnapshots((prev) => {
      const next = { ...prev };
      delete next[calcId];
      return next;
    });
  };

  const addProdutoLivreToCalculation = (calcId: string, productId: string) => {
    setCalculations((prev) =>
      prev.map((calc) => {
        if (calc.id !== calcId) return calc;

        const products = calc.produtos_livres || [];
        const availableMaterials = [...(calc.macros || []), ...(calc.micros || [])];
        if (!availableMaterials.some((material) => material.id === productId)) {
          showError('Produto não encontrado na lista de preço atual.');
          return calc;
        }
        if (!isProdutoLivreAvailable(productId, availableMaterials, products)) {
          return calc;
        }

        return {
          ...calc,
          produtos_livres: addProdutoLivre(products, productId),
        };
      })
    );
  };

  const updateProdutoLivreQuantity = (calcId: string, productId: string, quantity: number) => {
    setCalculations((prev) =>
      prev.map((calc) => {
        if (calc.id !== calcId) return calc;
        return {
          ...calc,
          produtos_livres: updateProdutoLivre(calc.produtos_livres || [], productId, quantity),
        };
      })
    );
  };

  const removeProdutoLivreFromCalculation = (calcId: string, productId: string) => {
    setCalculations((prev) =>
      prev.map((calc) => {
        if (calc.id !== calcId) return calc;
        return {
          ...calc,
          produtos_livres: removeProdutoLivre(calc.produtos_livres || [], productId),
        };
      })
    );
  };

  const handleCalcMicroChange = (
    calcId: string,
    microId: string,
    field: keyof RawMaterial,
    value: string | number | boolean
  ) => {
    setCalculations(
      calculations.map((c) => {
        if (c.id === calcId) {
          const updated = {
            ...c,
            micros: c.micros.map((m) => (m.id === microId ? { ...m, [field]: value } : m)),
          };
          if (!hasFormulaTarget(updated.formula)) {
            return applyFreeCompositionSummary(updated, updated.macros, updated.micros);
          }
          return updated;
        }
        return c;
      })
    );
  };

  const updateCalculationFactors = (
    id: string,
    field: keyof PricingFactors,
    value: string | number | boolean
  ) => {
    setCalculations((prev) =>
      prev.map((c) => {
        if (c.id === id) {
          const newFactors = { ...c.factors, [field]: value };
          return {
            ...c,
            factors: newFactors,
            // Sem resumo a fórmula ainda não foi calculada: não inventa um preço
            // com as quantidades de um cálculo anterior.
            summary: c.summary ? calculateSummary(c.macros, c.micros, newFactors) : undefined,
          };
        }
        return c;
      })
    );
  };

  const getDetailedFormulaName = (
    formulaName: string,
    macs: RawMaterial[],
    mics: RawMaterial[],
    resultingMicros: Record<string, number>,
    targetCa?: number,
    targetS?: number,
    resultingCa?: number,
    resultingS?: number
  ) => {
    const baseFormula = formulaName.split(' C/')[0].split(' + ')[0];
    const suffixes: string[] = [];
    macs.forEach((m) => {
      if (m.quantity > 0 && m.formulaSuffix) {
        const cleanSuffix = m.formulaSuffix.replace(/^[Cc]\/\s*/, '').trim();
        if (cleanSuffix) suffixes.push(cleanSuffix);
      }
    });
    mics.forEach((m) => {
      if (m.quantity > 0 && m.formulaSuffix) {
        const cleanSuffix = m.formulaSuffix.replace(/^[Cc]\/\s*/, '').trim();
        if (cleanSuffix) suffixes.push(cleanSuffix);
      }
    });
    const caParts: string[] = [];
    if ((targetCa || 0) > 0 && (resultingCa || 0) > 0)
      caParts.push(`CA: ${formatGuarantee(resultingCa!)}%`);
    if ((targetS || 0) > 0 && (resultingS || 0) > 0)
      caParts.push(`S: ${formatGuarantee(resultingS!)}%`);

    let caStr = '';
    if (caParts.length > 0) {
      caStr = ` + ${caParts.join(' + ')}`;
    }

    const microParts = Object.entries(resultingMicros || {})
      .filter(([_, val]) => (val as number) > 0)
      .map(([name, val]) => `${name}: ${formatGuarantee(val as number)}%`);

    let microStr = '';
    if (microParts.length > 0) {
      microStr = ` + ${microParts.join(' + ')}`;
    }

    let finalName = baseFormula;

    if (suffixes.length > 0) {
      finalName += ` C/ ${Array.from(new Set(suffixes)).join(' + ')}`;
    }

    if (caStr) {
      finalName += caStr;
    }

    if (microStr) {
      finalName += microStr;
    }

    return finalName;
  };

  // ─── Save functions ───────────────────────────────────────

  const performSavePricing = async (
    overrideJustification?: string,
    approvedGuaranteeRequest?: GuaranteeAuthorizationRequest,
    approvedCompositionHash?: string
  ) => {
    if (isLocked) {
      showError('Esta precificação está finalizada e não pode ser alterada.');
      return;
    }
    if (!factors?.client?.id) {
      showError('Não é possível salvar precificação sem cliente.');
      return;
    }

    // Valida antes de recalcular o resumo: uma fórmula alterada e não calculada
    // (sem resumo) ou que não fechou não pode ser salva.
    const blockedCalculation = calculations
      .filter((calculation) => calculation.selected)
      .map(getCalculationSaveBlockReason)
      .find(Boolean);
    if (blockedCalculation) {
      showError(blockedCalculation);
      return;
    }

    const historyEntry: PricingHistoryEntry = {
      date: new Date().toISOString(),
      userId: currentUser.id,
      userName: currentUser.name,
      action: initialData ? `Editada - Status: ${status}` : 'Criada',
    };

    const updatedCalculations = calculations.map((c) => {
      const mode = getCalculationMode(c);
      const calculationFactors = c.factors || factors;
      const currentMacros = c.macros && c.macros.length > 0 ? c.macros : macros;
      const currentMicros = c.micros && c.micros.length > 0 ? c.micros : micros;
      const produtosLivres = (c.produtos_livres || []).filter((item) => Number(item.quantity) > 0);
      const materialsInCalculation =
        mode === 'produtos_livres'
          ? applyProdutosLivresToMaterials(produtosLivres, currentMacros, currentMicros)
          : { nextMacros: currentMacros, nextMicros: currentMicros };
      const summary = calculateSummary(
        materialsInCalculation.nextMacros,
        materialsInCalculation.nextMicros,
        calculationFactors
      );
      const selectedProduct = formulaProductSelections[c.id]
        ? [...materialsInCalculation.nextMacros, ...materialsInCalculation.nextMicros].find(
            (material) => material.id === formulaProductSelections[c.id]
          )
        : undefined;
      const formulaName =
        mode === 'produtos_livres'
          ? summary.totalWeight > 0
            ? formatNPK(
                c.formula || '0-0-0',
                summary.resultingN,
                summary.resultingP,
                summary.resultingK
              )
            : c.formula || 'Produtos Livres'
          : selectedProduct
            ? getProductFormulaLabel(selectedProduct)
            : c.formula;

      const EMPTY_SUMMARY = {
        totalWeight: 0,
        baseCost: 0,
        basePrice: 0,
        interestValue: 0,
        taxValue: 0,
        commissionValue: 0,
        freightValue: 0,
        finalPrice: 0,
        totalSaleValue: 0,
        resultingN: 0,
        resultingP: 0,
        resultingK: 0,
        resultingS: 0,
        resultingCa: 0,
        resultingMicros: {},
      };
      const resolvedSummary = summary ?? EMPTY_SUMMARY;

      return {
        ...c,
        factors: calculationFactors,
        macros: materialsInCalculation.nextMacros,
        micros: materialsInCalculation.nextMicros,
        summary: resolvedSummary,
        modo_calculo: mode,
        formula: getDetailedFormulaName(
          formulaName,
          materialsInCalculation.nextMacros,
          materialsInCalculation.nextMicros,
          resolvedSummary.resultingMicros,
          c.targetCa,
          c.targetS,
          resolvedSummary.resultingCa,
          resolvedSummary.resultingS
        ),
      };
    });
    const validation = validatePricingForSave(updatedCalculations, factors.agent);
    if (!validation.valid) {
      showError(validation.message || 'Revise os dados da precificação antes de salvar.');
      return;
    }

    let selectedCalculations: TargetFormula[] = updatedCalculations.filter(
      (calculation) => calculation.selected
    );
    const guaranteeDivergences = getGuaranteeDivergences(selectedCalculations);
    if (guaranteeDivergences.length > 0 && !overrideJustification?.trim()) {
      if (!canAuthorizeGuaranteeDivergence(currentUser)) {
        let compositionHash: string;
        try {
          compositionHash = await createGuaranteeAuthorizationFingerprint(
            selectedCalculations,
            guaranteeDivergences
          );
          const approvedRequest = await findApprovedGuaranteeAuthorizationRequest(compositionHash);
          if (approvedRequest) {
            await performSavePricing(
              approvedRequest.reviewReason || approvedRequest.requestReason,
              approvedRequest,
              compositionHash
            );
            return;
          }
        } catch (lookupError: any) {
          showError(
            `Não foi possível verificar as autorizações desta composição: ${lookupError?.message || 'tente novamente.'}`
          );
          return;
        }

        const affected = Array.from(
          new Set(guaranteeDivergences.map((item) => `${item.formula}: ${item.nutrient}`))
        ).join(', ');
        setPromptState({
          isOpen: true,
          defaultValue: '',
          title: 'Solicitar autorização ao supervisor',
          message: `Existem garantias divergentes (${affected}). Informe o motivo comercial ou técnico para enviar a solicitação.`,
          placeholder: 'Motivo da solicitação',
          confirmLabel: 'Enviar solicitação',
          onConfirm: async (reason: string) => {
            setPromptState((previous) => ({ ...previous, isOpen: false }));
            if (!currentUser.organizationId) {
              showError('Seu usuário não possui uma organização válida para enviar a solicitação.');
              return;
            }
            try {
              const request = await createGuaranteeAuthorizationRequest({
                organizationId: currentUser.organizationId,
                requesterId: currentUser.id,
                requesterName: currentUser.name,
                clientId: factors.client?.id,
                clientName: factors.client?.name,
                compositionHash,
                pricingSnapshot: {
                  userId: currentUser.id,
                  userName: currentUser.name,
                  userCode: currentUser.nickname,
                  date: initialData?.date || new Date().toISOString(),
                  status,
                  macros,
                  micros,
                  factors,
                  calculations: selectedCalculations,
                },
                divergences: guaranteeDivergences,
                requestReason: reason,
              });

              const managersList = await getManagersOfUser(currentUser.id);
              const users = await getUsers();
              const authorizedReviewers = users.filter(
                (user) =>
                  user.role === 'master' ||
                  user.role === 'admin' ||
                  (user.permissions as any)?.calculator_overrideGuaranteeDivergence === true
              );
              const recipientIds = new Set([
                ...managersList.map((manager) => manager.id),
                ...authorizedReviewers.map((user) => user.id),
              ]);
              await Promise.allSettled(
                Array.from(recipientIds)
                  .filter((userId) => userId !== currentUser.id)
                  .map((userId) =>
                    createNotification({
                      userId,
                      title: 'Autorização de garantias solicitada',
                      message: `${currentUser.name} solicitou autorização para ${factors.client?.name || 'cliente não informado'} (${guaranteeDivergences.length} divergência(s)).`,
                      date: new Date().toISOString(),
                      read: false,
                      type: 'pricing_approval',
                      dataId: request.id,
                    })
                  )
              );
              await refreshMyGuaranteeRequests();
              showSuccess('Solicitação enviada aos responsáveis. A composição foi preservada.');
            } catch (requestError: any) {
              if (requestError?.code === '23505') {
                showError('Já existe uma solicitação pendente para esta mesma composição.');
                return;
              }
              showError(
                `Não foi possível enviar a solicitação: ${requestError?.message || 'tente novamente.'}`
              );
            }
          },
        });
        return;
      }

      const preview = guaranteeDivergences
        .slice(0, 5)
        .map(
          (item) =>
            `${item.formula} · ${item.nutrient}: ${item.calculated.toFixed(2)}% (alvo ${item.target.toFixed(2)}%)`
        )
        .join(' | ');
      setPromptState({
        isOpen: true,
        defaultValue: '',
        title: 'Autorizar garantias divergentes',
        message: `${preview}${guaranteeDivergences.length > 5 ? ` e mais ${guaranteeDivergences.length - 5}` : ''}. Informe a justificativa para continuar.`,
        placeholder: 'Motivo da autorização',
        confirmLabel: 'Autorizar e salvar',
        onConfirm: async (justification: string) => {
          setPromptState((previous) => ({ ...previous, isOpen: false }));
          await savePricing(justification);
        },
      });
      return;
    }

    const authorizationTimestamp = new Date().toISOString();
    selectedCalculations = selectedCalculations.map((calculation) => {
      const divergences = guaranteeDivergences.filter((item) => item.formulaId === calculation.id);
      return {
        ...calculation,
        guaranteeDivergenceAuthorization:
          divergences.length > 0 && overrideJustification?.trim()
            ? {
                authorizedByUserId: approvedGuaranteeRequest?.reviewedBy || currentUser.id,
                authorizedByUserName: approvedGuaranteeRequest?.reviewedByName || currentUser.name,
                authorizedAt: approvedGuaranteeRequest?.reviewedAt || authorizationTimestamp,
                justification:
                  approvedGuaranteeRequest?.reviewReason || overrideJustification.trim(),
                divergences: divergences.map(({ nutrient, target, calculated }) => ({
                  nutrient,
                  target,
                  calculated,
                })),
              }
            : undefined,
      };
    });
    if (guaranteeDivergences.length > 0) {
      const authorizationUserName = approvedGuaranteeRequest?.reviewedByName || currentUser.name;
      const authorizationReason =
        approvedGuaranteeRequest?.reviewReason || overrideJustification!.trim();
      historyEntry.action += ` · Divergência de garantias autorizada por ${authorizationUserName}: ${authorizationReason}`;
    }
    if (initialData?.approvalStatus === 'Aprovada') {
      historyEntry.action += ' · Aprovação anterior cancelada; voltou para aprovação';
    }
    const selectedCalculation = selectedCalculations[0];

    // Merge global factors with selected calculation's factors (CIF/FOB, freight)
    const mergedFactors = {
      ...factors,
      // Override with selected calculation's freight settings if available
      ...(selectedCalculation?.factors?.tipoFrete && {
        tipoFrete: selectedCalculation.factors.tipoFrete,
      }),
      ...(selectedCalculation?.factors?.freight !== undefined && {
        freight: selectedCalculation.factors.freight,
      }),
    };

    const record: PricingRecord = {
      id: initialData?.id || '',
      modo_calculo: selectedCalculation
        ? getCalculationMode(selectedCalculation)
        : DEFAULT_CALCULATION_MODE,
      userId: currentUser.id,
      userName: currentUser.name,
      userCode: currentUser.nickname,
      date: initialData?.date || new Date().toISOString(),
      status,
      // Salvar de novo uma precificação aprovada ou reprovada a devolve para
      // aprovação (o banco aplica a mesma regra).
      approvalStatus: 'Pendente',
      macros,
      micros,
      factors: mergedFactors,
      rejectionObservation:
        initialData?.approvalStatus === 'Reprovada' ? '' : initialData?.rejectionObservation,
      summary: selectedCalculation?.summary || {
        totalWeight: 0,
        baseCost: 0,
        basePrice: 0,
        interestValue: 0,
        taxValue: 0,
        commissionValue: 0,
        freightValue: 0,
        finalPrice: 0,
        totalSaleValue: 0,
        resultingN: 0,
        resultingP: 0,
        resultingK: 0,
        resultingS: 0,
        resultingCa: 0,
        resultingMicros: {},
      },
      calculations: selectedCalculations,
      history: [...(initialData?.history || []), historyEntry],
      // Região: só no cadastro; depois muda apenas pela transferência de região.
      regionId: initialData ? undefined : mergedFactors.regionId || undefined,
    };

    // === BLOCO 1: Apenas o save no banco ===
    let savedRecord: PricingRecord;
    const wasApproved = initialData?.approvalStatus === 'Aprovada';
    const wasRejected = initialData?.approvalStatus === 'Reprovada';

    try {
      if (initialData) {
        await updatePricingRecord(initialData.id, record);
        savedRecord = { ...record, id: initialData.id };
      } else {
        savedRecord = await createPricingRecord(record);
      }
    } catch (error: any) {
      const msg =
        error?.message || error?.error_description || 'Verifique os dados e tente novamente.';
      showError(`Erro ao salvar precificação: ${msg}`);
      console.error('[savePricing] Erro no Supabase:', error);
      return;
    }

    if (guaranteeDivergences.length > 0 && overrideJustification?.trim()) {
      await logAudit({
        user_id: currentUser.id,
        user_name: currentUser.name,
        action: 'pricing.guarantee_divergence_authorized',
        entity_type: 'pricing_record',
        entity_id: savedRecord.id,
        metadata: {
          client_id: factors.client?.id,
          client_name: factors.client?.name,
          operation: initialData ? 'update' : 'create',
          ...buildGuaranteeAuthorizationAuditMetadata(selectedCalculations),
        },
      });
    }

    let approvalConsumptionFailed = false;
    if (approvedGuaranteeRequest && approvedCompositionHash) {
      try {
        await consumeGuaranteeAuthorizationRequest(
          approvedGuaranteeRequest.id,
          approvedCompositionHash,
          savedRecord.id
        );
        await refreshMyGuaranteeRequests();
      } catch (consumptionError) {
        approvalConsumptionFailed = true;
        console.error(
          '[savePricing] A precificação foi salva, mas a autorização não pôde ser consumida:',
          consumptionError
        );
      }
    }

    // Histórico e notificações são independentes entre si. Executá-los em
    // paralelo reduz o tempo em que o botão permanece bloqueado sem alterar a
    // ordem nem as regras do cálculo gravado.
    const historyTask = (async () => {
      try {
        const historyEntries = (
          await Promise.all(
            selectedCalculations.map(async (calculation) => {
              const savedFormulaId =
                calculation.savedFormulaId ||
                (selectedCalculations.length === 1 ? initialFormulaToLoad?.id : undefined);
              if (!savedFormulaId || !calculation.summary) return null;

              const product = await getProdutoFormuladoBySavedFormulaId(savedFormulaId);
              if (!product) return null;

              const calculationFactors = calculation.factors || mergedFactors;
              const loadingLocationId =
                calculationFactors.local_carregamento_id || mergedFactors.local_carregamento_id;
              const priceListId = calculationFactors.priceListId || mergedFactors.priceListId;
              const loadingLocation = locaisCarregamento.find(
                (location) => location.id === loadingLocationId
              );
              const priceList = priceLists.find((list) => list.id === priceListId);

              return {
                produto_formulado_id: product.id,
                saved_formula_id: savedFormulaId,
                organization_id: currentUser.organizationId,
                pricing_id: savedRecord.id,
                local_carregamento_id: loadingLocationId,
                local_carregamento_nome: loadingLocation?.nome,
                price_list_id: priceListId,
                price_list_name: priceList?.name,
                formula_nome: calculation.formula,
                preco_base: calculation.summary.baseCost,
                preco_final: calculation.summary.finalPrice,
                moeda: calculationFactors.priceListCurrency || 'BRL',
                taxa_cambio:
                  calculationFactors.appliedExchangeRate ||
                  calculationFactors.priceListExchangeRate,
                preco_final_brl:
                  calculationFactors.priceListCurrency === 'USD'
                    ? calculation.summary.finalPriceBRL
                    : calculation.summary.finalPrice,
                quantidade_tons: calculationFactors.totalTons,
                valor_total: calculation.summary.totalSaleValue,
                fatores_comerciais: {
                  factor: calculationFactors.factor,
                  discount: calculationFactors.discount,
                  freight: calculationFactors.freight,
                  tipoFrete: calculationFactors.tipoFrete,
                  taxRate: calculationFactors.taxRate,
                  commission: calculationFactors.commission,
                  monthlyInterestRate: calculationFactors.monthlyInterestRate,
                  dueDate: calculationFactors.dueDate,
                  interestStartDate: calculationFactors.interestStartDate,
                  exemptCurrentMonth: calculationFactors.exemptCurrentMonth,
                  jurosElevado: calculationFactors.jurosElevado || undefined,
                  paymentCondition: calculationFactors.paymentCondition,
                  dataCarregamento: calculationFactors.dataCarregamento,
                  ddfDias: calculationFactors.ddfDias,
                  embalagem_id: calculationFactors.embalagem_id,
                  embalagem_nome: calculationFactors.embalagem_nome,
                  embalagem_valor: calculationFactors.embalagem_valor,
                  embalagem_ajuste: calculationFactors.embalagem_ajuste,
                },
                origem: 'precificacao' as const,
                registrado_por: currentUser.name,
              };
            })
          )
        ).filter((entry): entry is NonNullable<typeof entry> => entry !== null);

        await addHistoricoPrecos(historyEntries);
      } catch (historyError) {
        console.warn('[savePricing] Failed to record formulated price history:', historyError);
      }
    })();

    // === BLOCO 2: Notificações — falha silenciosa, não bloqueia o sucesso ===
    const notificationTask = (async () => {
      try {
        if (initialData) {
          await notifyPricingEdited(savedRecord, currentUser);

          if (wasApproved || wasRejected) {
            const managersList = await getManagersOfUser(currentUser.id);
            const approversList = await getUsers();
            const masterAdmins = approversList.filter(
              (u) =>
                u.role === 'master' ||
                u.role === 'admin' ||
                (u.permissions as any)?.approvals_canApprove === true
            );

            const notifyIds = new Set([
              ...managersList.map((m) => m.id),
              ...masterAdmins.map((a) => a.id),
            ]);

            await Promise.all(
              [...notifyIds].map((targetId) =>
                createNotification({
                  userId: targetId,
                  title: wasApproved
                    ? 'Precificação Aprovada Alterada'
                    : 'Reenvio de Precificação Reprovada',
                  message: wasApproved
                    ? `${currentUser.name} alterou a precificação aprovada para ${factors.client.name}. Revisão necessária para nova aprovação.`
                    : `${currentUser.name} corrigiu e reenviou a precificação de ${factors.client.name} que havia sido reprovada.`,
                  date: new Date().toISOString(),
                  read: false,
                  type: 'pricing_approval',
                  dataId: initialData.id,
                })
              )
            );
          }
        } else {
          await notifyPricingCreated(savedRecord, currentUser);

          const managersList = await getManagersOfUser(currentUser.id);
          const approversList = await getUsers();
          const masterAdmins = approversList.filter(
            (u) =>
              u.role === 'master' ||
              u.role === 'admin' ||
              (u.permissions as any)?.approvals_canApprove === true
          );

          const notifyIds = new Set([
            ...managersList.map((m) => m.id),
            ...masterAdmins.map((a) => a.id),
          ]);

          await Promise.all(
            [...notifyIds].map((targetId) =>
              createNotification({
                userId: targetId,
                title: 'Nova Precificação Pendente',
                message: `${currentUser.name} gerou uma nova precificação para ${factors.client.name} que requer aprovação.`,
                date: new Date().toISOString(),
                read: false,
                type: 'pricing_approval',
                dataId: savedRecord.id,
              })
            )
          );
        }
      } catch (notifError) {
        console.warn('[savePricing] Falha ao enviar notificações (não crítico):', notifError);
        // Não propaga — save já foi bem-sucedido
      }
    })();

    await Promise.all([historyTask, notificationTask]);

    // === BLOCO 3: Sucesso sempre chegará aqui ===
    showSuccess(
      `Precificação ${wasApproved || wasRejected ? 'atualizada' : 'salva'} com sucesso!${wasApproved || wasRejected ? ' Notificação enviada aos gerentes.' : ''}${approvalConsumptionFailed ? ' Atenção: não foi possível finalizar o vínculo da autorização; contate o administrador.' : ''}`
    );
    setClientSearch('');
    setAgentSearch('');
    setSavedPricingId(savedRecord.id);
    if (onClearEditing) onClearEditing();
    if (onSaveSuccess) onSaveSuccess(savedRecord);
  };

  const savePricing = async (overrideJustification?: string) => {
    if (pricingSaveInFlightRef.current) return;

    pricingSaveInFlightRef.current = true;
    setIsSavingPricing(true);
    try {
      await performSavePricing(overrideJustification);
    } finally {
      pricingSaveInFlightRef.current = false;
      setIsSavingPricing(false);
    }
  };

  const saveToFormulasList = async () => {
    if (formulaSaveInFlightRef.current || isSavingFormula || promptState.isOpen) return;

    const selectedCalc = calculations.find((c) => c.selected);
    if (!selectedCalc) {
      showError('Calcule e selecione uma fórmula para salvar a batida.');
      return;
    }
    const batidaBlock = getCalculationSaveBlockReason(selectedCalc);
    if (batidaBlock) {
      showError(batidaBlock);
      return;
    }
    // Batida é reaproveitada depois: produto fora do cadastro deixaria a batida quebrada.
    const customUsed = [...(selectedCalc.macros || []), ...(selectedCalc.micros || [])].filter(
      (material) => material.isCustomMaterial && Number(material.quantity) > 0
    );
    if (customUsed.length > 0) {
      showError(
        `A batida usa matéria-prima personalizada (${customUsed
          .map((material) => material.name)
          .join(', ')}), que não está no cadastro. Ela pode ser salva como precificação; para ` +
          'salvar como batida, cadastre o produto em Cadastro de Matéria-Prima.'
      );
      return;
    }

    const isRevision = initialFormulaToLoad?.isRevisionFromSavedFormula === true;
    const defaultName = isRevision
      ? initialFormulaToLoad.name
      : getDetailedFormulaName(
          selectedCalc.formula,
          selectedCalc.macros,
          selectedCalc.micros,
          selectedCalc.summary?.resultingMicros
        );

    setPromptState({
      isOpen: true,
      title: isRevision ? 'Atualizar Batida' : 'Salvar Nova Batida',
      message: isRevision
        ? 'Altere a descrição, se necessário, e confirme a atualização:'
        : 'Dê uma descrição para esta nova batida:',
      confirmLabel: isRevision ? 'Atualizar' : 'Salvar',
      defaultValue: defaultName,
      onConfirm: async (name: string) => {
        if (formulaSaveInFlightRef.current) return;

        formulaSaveInFlightRef.current = true;
        setIsSavingFormula(true);
        setPromptState((prev) => ({ ...prev, isOpen: false }));
        try {
          const normalizedName = name.trim();
          if (!normalizedName) {
            showError('Informe uma descrição para a batida.');
            return;
          }

          const formulaPayload = {
            name: normalizedName,
            targetFormula: selectedCalc.formula,
            category: selectedCalc.category ?? 'all',
            targetCa: selectedCalc.targetCa,
            targetS: selectedCalc.targetS,
            targetMicros: selectedCalc.targetMicros,
            // Personalizadas não estão no cadastro: não entram na batida.
            macros: stripTemporaryMaterialPrices(
              (selectedCalc.macros || macros).filter((material) => !material.isCustomMaterial)
            ),
            micros: stripTemporaryMaterialPrices(
              (selectedCalc.micros || micros).filter((material) => !material.isCustomMaterial)
            ),
          };

          if (isRevision && initialFormulaToLoad) {
            await saveFormulaWithProduct({ id: initialFormulaToLoad.id, ...formulaPayload });
            showSuccess('Batida atualizada com sucesso!');
            onSavedFormulaSuccess?.();
            return;
          }

          const existing = await getSavedFormulas();
          const currentCompositionKey = getSavedFormulaCompositionKey(formulaPayload);
          const duplicate = existing.find(
            (formula) => getSavedFormulaCompositionKey(formula) === currentCompositionKey
          );

          if (duplicate) {
            const ok = await confirm({
              title: 'Batida Duplicada',
              message: `Já existe a batida "${duplicate.name}" com a mesma composição. Atualize a existente ou salve uma nova cópia com outra descrição.`,
              confirmLabel: 'Atualizar',
              cancelLabel: 'Salvar como nova',
              variant: 'warning',
            });
            if (ok) {
              await saveFormulaWithProduct({ id: duplicate.id, ...formulaPayload });
              showSuccess('Batida existente atualizada com sucesso!');
              onSavedFormulaSuccess?.();
              return;
            }
          }

          if (
            existing.some(
              (f) =>
                f.userId === currentUser.id &&
                f.name.trim().toLowerCase() === normalizedName.toLowerCase()
            )
          ) {
            showError('Você já possui uma fórmula salva com esse nome. Escolha outro nome.');
            return;
          }

          await saveFormulaWithProduct(formulaPayload);
          showSuccess('Batida salva com sucesso nas suas Fórmulas!');
          onSavedFormulaSuccess?.();
        } catch (error: unknown) {
          const e = error as { message?: string; error_description?: string };
          const msg = e?.message || e?.error_description || 'Tente novamente.';
          showError(`Erro ao salvar batida: ${msg}`);
        } finally {
          formulaSaveInFlightRef.current = false;
          setIsSavingFormula(false);
        }
      },
    });
  };

  // ─── Return ───────────────────────────────────────────────

  // Listas arquivadas somem dos seletores; a que já está em uso continua visível.
  const selectablePriceLists = useMemo(() => {
    const inUse = new Set(
      [
        factors.priceListId,
        ...calculations.map((calculation) => calculation.factors?.priceListId),
      ].filter(Boolean)
    );
    return priceLists.filter((list) => !list.arquivadoEm || inUse.has(list.id));
  }, [priceLists, factors.priceListId, calculations]);

  return {
    // Confirm dialog
    confirmState,
    confirm,
    handleConfirm,
    handleCancel,

    // Prompt dialog
    promptState,
    setPromptState,

    // Calculator settings
    isSettingsOpen,
    activeFormulaId,
    openSettings,
    closeSettings,

    // Status
    status,
    setStatus,

    // Fertigran P modal
    isFertigranPModalOpen,
    setIsFertigranPModalOpen,
    currentComparisonFormula,
    setCurrentComparisonFormula,

    // Profitability modal
    isProfitabilityModalOpen,
    setIsProfitabilityModalOpen,
    profitabilityTargetCalc,
    setProfitabilityTargetCalc,
    profitabilityTargetIndex,
    setProfitabilityTargetIndex,

    // Saved pricing
    savedPricingId,
    setSavedPricingId,

    // Guarantee authorization requests
    myGuaranteeRequests,
    isLoadingGuaranteeRequests,
    guaranteeRequestsError,
    refreshMyGuaranteeRequests,
    restoreGuaranteeAuthorizationRequest,

    // Lookup data
    branches,
    priceLists: selectablePriceLists,
    setPriceListCurrency,
    locaisCarregamento,
    availableClients,
    availableAgents,

    // Search
    clientSearch,
    setClientSearch,
    agentSearch,
    setAgentSearch,
    showClientResults,
    setShowClientResults,
    showAgentResults,
    setShowAgentResults,

    // Materials
    macros,
    setMacros,
    micros,
    setMicros,
    catalogMacros,
    catalogMicros,
    incompatibilityRules,
    compCategories,
    isMaterialsLoading,
    hasNoMaterialsInDatabase,

    // Locked state
    isLocked,

    // Factors
    factors,
    setFactors,

    // Calculations
    calculations,
    setCalculations,
    formulaProductSelections,

    // Currency
    currency,

    // Expanded calc / micros gear
    expandedCalc,
    setExpandedCalc,
    microsInGear,
    setMicrosInGear,

    // Handlers
    handleMacroChange,
    handleMicroChange,
    handleFactorChange,
    addMacro,
    addMicro,
    removeMacro,
    removeMicro,
    calculateFormula,
    applyFormulaApproximation,
    calculateSummary,
    addTargetFormula,
    removeTargetFormula,
    updateCalculation,
    setCalculationMode,
    setCalculationProduct,
    addProdutoLivreToCalculation,
    updateProdutoLivreQuantity,
    removeProdutoLivreFromCalculation,
    handleCalcMicroChange,
    updateCalculationFactors,
    getDetailedFormulaName,

    // Save functions
    isSavingPricing,
    isSavingFormula,
    savePricing,
    saveToFormulasList,
  };
}
