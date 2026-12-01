import {
  AlertTriangle,
  BarChart3,
  Beaker,
  Bell,
  Building2,
  Map as MapIcon,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Handshake,
  ListChecks,
  CreditCard,
  Database,
  FlaskConical,
  FileEdit,
  History as HistoryIcon,
  LayoutDashboard,
  List,
  Package,
  Plus,
  Settings,
  ShieldCheck,
  Tag,
  Target,
  Truck,
  UserCheck,
  Users,
  Calculator as CalcIcon,
} from 'lucide-react';
import type { NavItem, User } from '../types';

export type ActiveModule =
  | 'pricing'
  | 'config'
  | 'managementReports'
  | 'expenses'
  | 'carregamento'
  | 'relatorios'
  | null;

const moduleByRoute: Record<string, Exclude<ActiveModule, null>> = {};

const registerRoutes = (module: Exclude<ActiveModule, null>, routes: string[]) => {
  routes.forEach((route) => {
    moduleByRoute[route] = module;
  });
};

registerRoutes('pricing', [
  'dashboard',
  'calculator',
  'simplified_calculator',
  'simplified_calculator_beta',
  'saved_formulas',
  'produtos_formulados',
  'history',
  'goals',
  'approvals',
  'reports',
  'pricingReport',
  'commissionReport',
  'pricingBySeller',
  'pricelists',
  'materials_macro',
  'materials_micro',
  'materials_brand',
  'products',
  'incompatibilities',
  'clients',
  'agents',
  'pedidos_venda',
]);
registerRoutes('config', [
  'branches',
  'regions',
  'settings',
  'users',
  'access_profiles',
  'alert_center',
]);
registerRoutes('managementReports', [
  'managementReports_dashboard',
  'managementReports_lancamentos',
  'managementReports_cadastros',
]);
registerRoutes('expenses', [
  'expenses',
  'expenses_lancamentos',
  'expenses_novo',
  'expenses_relatorios',
  'expenses_conferencia',
  'expenses_aprovacao',
  'expenses_categorias',
  'expenses_cartoes',
]);
registerRoutes('carregamento', [
  'carregamento_visao_geral',
  'carregamento_lista',
  'carregamento_cotacoes',
  'carregamento_solicitacao',
  'carregamento_liberacao',
  'carregamento_logistica',
  'carregamento_calendario',
  'carregamento_relatorios',
  'carregamento_transportadoras',
]);
registerRoutes('relatorios', ['relatorios']);

export const getActiveModule = (activeTab: string): ActiveModule =>
  moduleByRoute[activeTab] ?? null;

export const hasUserPermission = (user: User, permission: string): boolean => {
  if (user.role === 'master' || user.role === 'admin') return true;
  const permissions = user.permissions as Partial<Record<string, unknown>> | undefined;
  return Boolean(permissions?.[permission]);
};

interface NavigationBadgeCounts {
  pendingExpenses?: number;
  checkedExpenses?: number;
  carregamentoLiberacao?: number;
  cotacoesVendedores?: number;
  cotacoesTransportadoras?: number;
}

export function getNavigationItems(
  activeModule: ActiveModule,
  hasPermission: (permission: string) => boolean,
  badges: NavigationBadgeCounts = {}
): NavItem[] {
  let items: NavItem[] = [];

  if (activeModule === 'pricing') {
    items = [
      { id: 'dashboard', label: 'Dashboard', icon: BarChart3, permission: 'dashboard' },
      { id: 'calculator', label: 'Calculadora', icon: CalcIcon, permission: 'calculator' },
      {
        id: 'simplified_calculator',
        label: 'Calculadora Simplificada',
        icon: CalcIcon,
        permission: 'simplified_calculator',
      },
      {
        id: 'simplified_calculator_beta',
        label: 'Calculadora Teste',
        icon: FlaskConical,
        permission: 'simplified_calculator_beta',
      },
      {
        id: 'saved_formulas',
        label: 'Batidas Salvas',
        icon: Beaker,
        permission: 'savedFormulas',
      },
      {
        id: 'produtos_formulados',
        label: 'Produtos Formulados',
        icon: Package,
        permission: 'produtosFormulados',
      },
      // Produtos, embalagens, marcas, nutrientes e incompatibilidade ficam em abas
      // dentro desta tela (as rotas antigas continuam abrindo a aba certa).
      {
        id: 'products',
        label: 'Cadastro de Matéria-Prima',
        icon: Database,
        permission: 'priceLists',
      },
      { id: 'pricelists', label: 'Lista de Preço', icon: Database, permission: 'priceLists' },
      { id: 'history', label: 'Precificações', icon: HistoryIcon, permission: 'history' },
      {
        id: 'pedidos_venda',
        label: 'Pedidos de Venda',
        icon: ClipboardList,
        permission: 'pedidosVenda',
      },
      { id: 'approvals', label: 'Aprovações', icon: ShieldCheck, permission: 'approvals' },
      { id: 'goals', label: 'Metas', icon: Target, permission: 'goals' },
      {
        id: 'reports',
        label: 'Relatórios',
        icon: BarChart3,
        permission: 'reports',
        type: 'parent',
        children: [
          {
            id: 'pricingReport',
            label: 'Relatório de Precificação',
            icon: BarChart3,
            permission: 'reports',
          },
          {
            id: 'commissionReport',
            label: 'Relatório de Comissão',
            icon: BarChart3,
            permission: 'reports',
          },
          {
            id: 'pricingBySeller',
            label: 'Precificação por Vendedor',
            icon: BarChart3,
            permission: 'pricingBySeller',
          },
        ],
      },
      { id: 'clients', label: 'Clientes', icon: Users, permission: 'clients' },
      { id: 'agents', label: 'Agentes', icon: UserCheck, permission: 'agents' },
    ];
  } else if (activeModule === 'config') {
    items = [
      { id: 'users', label: 'Usuários', icon: Users, permission: 'users' },
      {
        id: 'access_profiles',
        label: 'Perfis de Acesso',
        icon: ShieldCheck,
        permission: 'accessProfiles',
      },
      { id: 'branches', label: 'Filiais e Locais', icon: Building2, permission: 'branches' },
      { id: 'regions', label: 'Regiões', icon: MapIcon, permission: 'regions_manage' },
      { id: 'settings', label: 'Personalização', icon: Settings, permission: 'settings' },
      { id: 'alert_center', label: 'Central de Alertas', icon: Bell, permission: 'alertas' },
    ];
  } else if (activeModule === 'managementReports') {
    items = [
      {
        id: 'managementReports_group',
        label: 'RELATÓRIO DIÁRIO',
        icon: BarChart3,
        permission: 'managementReports',
        type: 'parent',
        children: [
          {
            id: 'managementReports_dashboard',
            label: 'Capa / Relatório',
            icon: LayoutDashboard,
            permission: 'managementReports',
          },
          {
            id: 'managementReports_lancamentos',
            label: 'Lançamentos',
            icon: FileEdit,
            permission: 'managementReports',
          },
          {
            id: 'managementReports_cadastros',
            label: 'Configurações',
            icon: Settings,
            permission: 'managementReports',
          },
        ],
      },
    ];
  } else if (activeModule === 'expenses') {
    items = [
      {
        id: 'expenses_lancamentos_group',
        label: 'Lançamentos',
        icon: CreditCard,
        permission: 'expenses',
        type: 'parent',
        children: [
          { id: 'expenses_lancamentos', label: 'Gastos', icon: List, permission: 'expenses' },
          { id: 'expenses_novo', label: 'Novo Gasto', icon: Plus, permission: 'expenses' },
          {
            id: 'expenses_relatorios',
            label: 'Relatórios',
            icon: BarChart3,
            permission: 'expenses',
          },
        ],
      },
      {
        id: 'expenses_workflow_group',
        label: 'Workflow',
        icon: ClipboardCheck,
        permission: 'expenses',
        type: 'parent',
        children: [
          {
            id: 'expenses_conferencia',
            label: 'Conferência',
            icon: ClipboardCheck,
            permission: 'expenses',
            badge: badges.pendingExpenses ?? 0,
          },
          {
            id: 'expenses_aprovacao',
            label: 'Aprovação',
            icon: CheckCircle2,
            permission: 'expenses',
            badge: badges.checkedExpenses ?? 0,
          },
        ],
      },
      {
        id: 'expenses_config_group',
        label: 'Configurações',
        icon: Settings,
        permission: 'expenses',
        type: 'parent',
        children: [
          { id: 'expenses_categorias', label: 'Categorias', icon: Tag, permission: 'expenses' },
          { id: 'expenses_cartoes', label: 'Cartões', icon: CreditCard, permission: 'expenses' },
        ],
      },
    ];
  } else if (activeModule === 'carregamento') {
    // Três grupos: o dia a dia (Operação), o frete (Fretes) e os números (Análise).
    items = [
      {
        id: 'carregamento_operacao',
        label: 'Operação',
        icon: Truck,
        permission: 'carregamento',
        type: 'parent',
        children: [
          {
            id: 'carregamento_visao_geral',
            label: 'Painel',
            icon: LayoutDashboard,
            permission: 'carregamento',
          },
          {
            id: 'carregamento_lista',
            label: 'Carregamentos',
            icon: ListChecks,
            permission: 'carregamento',
          },
          {
            id: 'carregamento_liberacao',
            label: 'Liberação',
            icon: CheckCircle2,
            permission: 'carregamento',
            badge: badges.carregamentoLiberacao ?? 0,
          },
          {
            id: 'carregamento_logistica',
            label: 'Logística e execução',
            icon: Truck,
            permission: 'carregamento',
          },
          {
            id: 'carregamento_calendario',
            label: 'Calendário',
            icon: Calendar,
            permission: 'carregamento',
          },
        ],
      },
      {
        id: 'carregamento_fretes',
        label: 'Fretes',
        icon: Handshake,
        permission: 'carregamento',
        type: 'parent',
        children: [
          {
            id: 'carregamento_solicitacao',
            label: 'Cotações dos vendedores',
            icon: ClipboardList,
            permission: 'carregamento',
            badge: badges.cotacoesVendedores ?? 0,
          },
          {
            id: 'carregamento_cotacoes',
            label: 'Cotações das transportadoras',
            icon: Handshake,
            permission: 'carregamento',
            badge: badges.cotacoesTransportadoras ?? 0,
          },
          {
            id: 'carregamento_transportadoras',
            label: 'Transportadoras',
            icon: Building2,
            permission: 'carregamento',
          },
        ],
      },
      {
        id: 'carregamento_analise',
        label: 'Análise',
        icon: BarChart3,
        permission: 'carregamento',
        type: 'parent',
        children: [
          {
            id: 'carregamento_relatorios',
            label: 'Relatórios',
            icon: BarChart3,
            permission: 'carregamento',
          },
        ],
      },
    ];
  } else if (activeModule === 'relatorios') {
    return [
      { id: 'relatorios', label: '📊 Relatórios', icon: BarChart3, permission: 'relatorios' },
    ];
  }

  return items.filter((item) => hasPermission(item.permission));
}
