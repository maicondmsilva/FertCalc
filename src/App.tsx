/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import AppAccessGate from './app/AppAccessGate';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuthSession } from './hooks/useAuthSession';
import { useAppRoute } from './hooks/useAppRoute';
import NativeConnectionBanner from './components/NativeConnectionBanner';
import { AuthPortalContext } from './components/auth/AuthLayout';

const AuthenticatedApp = React.lazy(() => import('./app/AuthenticatedApp'));
const PropostaPublicaPage = React.lazy(() => import('./components/propostas/PropostaPublicaPage'));
const VerificacaoAssinaturaPage = React.lazy(
  () => import('./components/propostas/VerificacaoAssinaturaPage')
);

/** /proposta/<código>: página do cliente, sem login e sem o restante do sistema. */
function propostaToken(pathname: string): string {
  const [, prefixo, token] = pathname.split('/');
  return prefixo === 'proposta' && token ? decodeURIComponent(token) : '';
}

/** /verificar/<código>: conferência pública da assinatura do comprovante. */
function codigoVerificacao(pathname: string): string {
  const [, prefixo, codigo] = pathname.split('/');
  return prefixo === 'verificar' && codigo ? decodeURIComponent(codigo) : '';
}

export default function App() {
  const { pathname } = useLocation();
  const token = propostaToken(pathname);
  const codigo = codigoVerificacao(pathname);
  if (codigo) {
    return (
      <React.Suspense
        fallback={
          <div
            role="status"
            className="flex min-h-screen items-center justify-center text-stone-500"
          >
            Verificando...
          </div>
        }
      >
        <VerificacaoAssinaturaPage codigo={codigo} />
      </React.Suspense>
    );
  }
  if (token) {
    return (
      <React.Suspense
        fallback={
          <div
            role="status"
            className="flex min-h-screen items-center justify-center text-stone-500"
          >
            Abrindo a proposta...
          </div>
        }
      >
        <PropostaPublicaPage token={token} />
      </React.Suspense>
    );
  }
  return <MainApp />;
}

/** /transportadora: endereço próprio do portal das transportadoras. */
export const isPortalTransportadora = (pathname: string) =>
  pathname === '/transportadora' || pathname.startsWith('/transportadora/');

function MainApp() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const portal = isPortalTransportadora(pathname);
  const { activeModule, activeTab, isPasswordReset, isStandalone } = useAppRoute();
  const navigateHome = React.useCallback(
    () => navigate(portal ? '/transportadora' : '/'),
    [navigate, portal]
  );
  const { currentUser, restoring, login, logout, updateCurrentUser } = useAuthSession(navigateHome);

  // Cada um no seu endereço: transportadora em /transportadora, equipe no sistema.
  const ehTransportadora = currentUser?.role === 'transportadora';
  React.useEffect(() => {
    if (!currentUser) return;
    if (ehTransportadora && !portal) navigate('/transportadora', { replace: true });
    if (!ehTransportadora && portal) navigate('/', { replace: true });
  }, [currentUser, ehTransportadora, navigate, portal]);

  return (
    <AuthPortalContext.Provider value={portal}>
      <NativeConnectionBanner />
      <AppAccessGate
        currentUser={currentUser}
        restoring={restoring}
        isPasswordReset={isPasswordReset}
        onLogin={login}
        onPasswordChanged={updateCurrentUser}
        onLogout={logout}
      >
        {(authenticatedUser) => (
          <React.Suspense
            fallback={
              <div
                role="status"
                className="flex min-h-screen items-center justify-center text-stone-500"
              >
                Carregando aplicação...
              </div>
            }
          >
            <AuthenticatedApp
              activeModule={activeModule}
              activeTab={activeTab}
              currentUser={authenticatedUser}
              isStandalone={isStandalone}
              onLogout={logout}
            />
          </React.Suspense>
        )}
      </AppAccessGate>
    </AuthPortalContext.Provider>
  );
}
