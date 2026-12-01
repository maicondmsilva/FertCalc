import React, { useEffect, useState } from 'react';
import { getCompanyDisplayName } from '../utils/companyBranding';
import { ChevronDown, Home as HomeIcon, Leaf, LogOut, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AppSettings, NavItem, User } from '../types';
import type { ActiveModule } from '../navigation/appNavigation';

interface AppSidebarProps {
  activeModule: ActiveModule;
  activeTab: string;
  appSettings: AppSettings;
  currentUser: User;
  isExpanded: boolean;
  isMobileOpen: boolean;
  isStandalone: boolean;
  navItems: NavItem[];
  hasPermission: (permission: string) => boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
  onNavigate: (routeId: string, clearFormulaContext: boolean) => void;
}

const initiallyExpanded = new Set([
  'expenses_lancamentos_group',
  'carregamento_operacao',
  'carregamento_fretes',
  'carregamento_analise',
]);

/**
 * Aparência da barra lateral por módulo. Carregamento (laranja) e Precificação
 * (verde) usam a cor do módulo em degradê; os demais seguem a barra clara.
 */
interface TemaBarra {
  escuro: boolean;
  aside: string;
  borda: string;
  nomeEmpresa: string;
  inicio: string;
  titulo: string;
  grupo: string;
  item: string;
  itemAtivo: string;
  icone: string;
  iconeAtivo: string;
  contador: string;
  contadorAtivo: string;
  usuario: string;
  usuarioDetalhe: string;
  sair: string;
}

const TEMA_CLARO = (cor: 'emerald' | 'amber' | 'purple'): TemaBarra => ({
  escuro: false,
  aside: 'bg-white border-r border-stone-200',
  borda: 'border-stone-200',
  nomeEmpresa: 'text-emerald-700',
  inicio: 'text-stone-600 hover:bg-stone-50 hover:text-stone-900',
  titulo: 'text-[10px] font-black text-stone-400 uppercase tracking-[0.2em]',
  grupo: 'text-stone-600 hover:bg-stone-50 hover:text-stone-900',
  item: 'text-stone-600 hover:bg-stone-50 hover:text-stone-900',
  itemAtivo:
    cor === 'purple'
      ? 'bg-purple-50 text-purple-700 font-medium'
      : cor === 'amber'
        ? 'bg-amber-50 text-amber-700 font-medium'
        : 'bg-emerald-50 text-emerald-700 font-medium',
  icone: 'text-stone-400',
  iconeAtivo:
    cor === 'purple' ? 'text-purple-600' : cor === 'amber' ? 'text-amber-600' : 'text-emerald-600',
  contador: 'bg-amber-500 text-white',
  contadorAtivo: 'bg-amber-500 text-white',
  usuario: 'text-stone-800',
  usuarioDetalhe: 'text-stone-500',
  sair: 'text-stone-400 hover:text-red-500 hover:bg-red-50',
});

const temaEscuro = (cor: 'orange' | 'emerald'): TemaBarra => ({
  escuro: true,
  aside:
    cor === 'orange'
      ? 'bg-gradient-to-b from-orange-900 via-orange-800 to-orange-700 text-white'
      : 'bg-gradient-to-b from-emerald-950 via-emerald-900 to-emerald-800 text-white',
  borda: 'border-white/10',
  nomeEmpresa: 'text-white',
  inicio: 'bg-white/5 text-white/75 hover:bg-white/10 hover:text-white',
  titulo: 'text-[15px] font-black text-white',
  grupo: 'text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-white/55 hover:text-white',
  item: 'text-white/80 hover:bg-white/10 hover:text-white',
  itemAtivo: 'bg-white text-stone-900 font-bold shadow-lg shadow-black/15',
  icone: 'text-white/60',
  iconeAtivo: cor === 'orange' ? 'text-orange-600' : 'text-emerald-600',
  contador: cor === 'orange' ? 'bg-amber-200 text-orange-950' : 'bg-emerald-200 text-emerald-950',
  contadorAtivo: cor === 'orange' ? 'bg-orange-600 text-white' : 'bg-emerald-600 text-white',
  usuario: 'text-white',
  usuarioDetalhe: 'text-white/60',
  sair: 'text-white/60 hover:text-white hover:bg-white/10',
});

export function temaDaBarra(activeModule: ActiveModule): TemaBarra {
  if (activeModule === 'carregamento') return temaEscuro('orange');
  if (activeModule === 'pricing') return temaEscuro('emerald');
  if (activeModule === 'expenses') return TEMA_CLARO('purple');
  return TEMA_CLARO('emerald');
}

const moduleTitle = (activeModule: ActiveModule) => {
  if (activeModule === 'pricing') return 'Precificação';
  if (activeModule === 'expenses') return 'Cartão Corporativo';
  if (activeModule === 'carregamento') return 'Carregamento';
  if (activeModule === 'relatorios') return 'Relatórios';
  return 'Configuração';
};

export default function AppSidebar({
  activeModule,
  activeTab,
  appSettings,
  currentUser,
  isExpanded,
  isMobileOpen,
  isStandalone,
  navItems,
  hasPermission,
  onCloseMobile,
  onLogout,
  onNavigate,
}: AppSidebarProps) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(initiallyExpanded);
  const tema = temaDaBarra(activeModule);

  useEffect(() => {
    const closeGroups = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('aside')) {
        setExpandedGroups((current) => {
          const next = new Set(current);
          next.delete('reports');
          next.delete('managementReports_group');
          return next;
        });
      }
    };
    window.document.addEventListener('mousedown', closeGroups);
    return () => window.document.removeEventListener('mousedown', closeGroups);
  }, []);

  useEffect(() => {
    const activeParent = navItems.find((item) =>
      item.children?.some((child) => child.id === activeTab)
    );
    if (activeParent) {
      setExpandedGroups((current) => new Set(current).add(activeParent.id));
    }
  }, [activeTab, navItems]);

  const toggleGroup = (id: string) => {
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const navigate = (event: React.MouseEvent, routeId: string, clear: boolean) => {
    if (event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    onCloseMobile();
    onNavigate(routeId, clear);
  };

  // No módulo de precificação o endereço do link abre a página sozinha (sem o menu
  // lateral). O clique normal continua navegando dentro do app; o botão direito →
  // "Abrir link em nova guia" (ou Ctrl/clique do meio) usa esse endereço.
  const linkTarget = (routeId: string) =>
    activeModule === 'pricing' ? `/${routeId}?standalone=true` : `/${routeId}`;

  return (
    <>
      {isMobileOpen && (
        <button
          type="button"
          aria-label="Fechar menu de navegação"
          className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`${tema.aside} flex flex-col transition-all duration-300 z-50
          ${isExpanded ? 'w-64' : 'w-20'}
          ${isMobileOpen ? 'fixed inset-y-0 left-0' : 'hidden md:flex relative'}
          ${!activeModule || isStandalone ? 'hidden' : ''}
        `}
      >
        <div className={`h-16 flex items-center justify-between border-b ${tema.borda} px-4`}>
          <div className="flex items-center overflow-hidden">
            {appSettings.companyLogo ? (
              <span
                className={`flex-shrink-0 ${tema.escuro ? 'rounded-xl bg-white p-1.5 shadow-sm' : ''}`}
              >
                <img src={appSettings.companyLogo} alt="Logo" className="h-7 w-auto" />
              </span>
            ) : (
              <Leaf
                className={`w-8 h-8 flex-shrink-0 ${tema.escuro ? 'text-white' : 'text-emerald-600'}`}
              />
            )}
            {isExpanded && getCompanyDisplayName(appSettings) && (
              <span
                className={`ml-2 text-lg font-bold ${tema.nomeEmpresa} truncate whitespace-nowrap`}
              >
                {getCompanyDisplayName(appSettings)}
              </span>
            )}
          </div>
          <button
            className={`md:hidden ${tema.escuro ? 'text-white/70 hover:text-white' : 'text-stone-400 hover:text-stone-600'}`}
            onClick={onCloseMobile}
            aria-label="Fechar menu"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className={`p-2 ${tema.escuro ? '' : 'border-b border-stone-100'}`}>
          <Link
            to="/"
            onClick={(event) => navigate(event, '', true)}
            className={`w-full flex items-center px-3 py-2 rounded-lg transition-colors ${tema.inicio}`}
            title={!isExpanded ? 'Voltar ao Início' : undefined}
          >
            <HomeIcon className={`w-5 h-5 flex-shrink-0 ${tema.icone}`} />
            {isExpanded && (
              <span className="ml-3 font-bold text-xs uppercase tracking-widest">Início</span>
            )}
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-1">
          {isExpanded && (
            <div className="px-3 mb-2">
              <p className={tema.titulo}>{moduleTitle(activeModule)}</p>
            </div>
          )}

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isGroupExpanded = expandedGroups.has(item.id);
            const activeColors = tema.itemAtivo;
            const iconColors = tema.iconeAtivo;

            if (item.type === 'parent') {
              return (
                <div key={item.id}>
                  <button
                    onClick={() => toggleGroup(item.id)}
                    className={`w-full flex items-center px-3 rounded-lg transition-colors ${
                      tema.escuro
                        ? `py-2 mt-2 ${tema.grupo}`
                        : `py-2.5 ${isGroupExpanded ? activeColors : tema.grupo}`
                    }`}
                    title={!isExpanded ? item.label : undefined}
                  >
                    <Icon
                      className={`flex-shrink-0 ${
                        tema.escuro
                          ? `w-4 h-4 ${isExpanded ? 'hidden' : 'text-white/70'}`
                          : `w-5 h-5 ${isGroupExpanded || isActive ? iconColors : tema.icone}`
                      }`}
                    />
                    {isExpanded && <span className="ml-3 truncate">{item.label}</span>}
                    {isExpanded && (
                      <ChevronDown
                        className={`w-4 h-4 ml-auto transition-transform ${isGroupExpanded ? 'rotate-180' : ''}`}
                      />
                    )}
                  </button>

                  {isGroupExpanded && isExpanded && (
                    <div className={`${tema.escuro ? '' : 'ml-6'} mt-1 space-y-1`}>
                      {item.children
                        ?.filter((child) => hasPermission(child.permission))
                        .map((child) => {
                          const ChildIcon = child.icon;
                          const isChildActive = activeTab === child.id;
                          return (
                            <div key={child.id} className="flex items-center gap-1">
                              <Link
                                to={linkTarget(child.id)}
                                onClick={(event) => navigate(event, child.id, true)}
                                className={`min-w-0 flex-1 flex items-center px-3 py-2.5 rounded-xl transition-colors ${isChildActive ? activeColors : tema.item}`}
                              >
                                <ChildIcon
                                  className={`w-5 h-5 flex-shrink-0 ${isChildActive ? iconColors : tema.icone}`}
                                />
                                <span className="ml-3 flex-1 leading-tight line-clamp-2">
                                  {child.label}
                                </span>
                                {(child.badge || 0) > 0 && (
                                  <span
                                    className={`ml-auto text-[10px] font-black rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1.5 ${isChildActive ? tema.contadorAtivo : tema.contador}`}
                                  >
                                    {child.badge}
                                  </span>
                                )}
                              </Link>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div key={item.id} className="flex items-center gap-1">
                <Link
                  to={linkTarget(item.id)}
                  onClick={(event) =>
                    navigate(
                      event,
                      item.id,
                      item.id !== 'calculator' && item.id !== 'simplified_calculator'
                    )
                  }
                  className={`min-w-0 flex-1 flex items-center px-3 py-2.5 rounded-xl transition-colors ${isActive ? activeColors : tema.item}`}
                  title={!isExpanded ? item.label : undefined}
                >
                  <Icon className={`w-5 h-5 flex-shrink-0 ${isActive ? iconColors : tema.icone}`} />
                  {isExpanded && <span className="ml-3 truncate">{item.label}</span>}
                </Link>
              </div>
            );
          })}
        </nav>

        <div className={`p-4 border-t ${tema.borda}`}>
          <div
            className={`flex items-center ${isExpanded ? 'justify-between' : 'justify-center flex-col gap-4'}`}
          >
            {isExpanded && (
              <div className="flex min-w-0 items-center gap-2.5 overflow-hidden">
                {tema.escuro && (
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-white/15 text-sm font-black text-white">
                    {(currentUser.name || '?').trim().charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <p className={`text-sm font-bold truncate ${tema.usuario}`}>{currentUser.name}</p>
                  <p className={`text-xs truncate ${tema.usuarioDetalhe}`}>
                    @{currentUser.nickname}
                  </p>
                </div>
              </div>
            )}
            <button
              onClick={onLogout}
              className={`p-2 rounded-lg transition-colors ${tema.sair}`}
              title="Sair"
              aria-label="Sair da conta"
            >
              <LogOut className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
