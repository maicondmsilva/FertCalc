import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Link2, MessageCircle, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import type { Transportadora } from '../../types/carregamento';
import {
  alterarLoginTransportadora,
  criarLoginTransportadora,
  enderecoPortalTransportadora,
  listarLoginsTransportadora,
  mensagemAcessoTransportadora,
  redefinirSenhaTransportadora,
  type LoginTransportadora,
} from '../../services/transportadoraAccessService';
import { useToast } from '../Toast';
import { closeModalOnBackdrop } from '../../utils/modalUtils';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USUARIO = /^[a-z0-9][a-z0-9._-]{2,39}$/;

/** Sugestão de usuário: primeiro nome + nome curto da transportadora (sem acento). */
export function sugerirUsuario(nome: string, transportadora: string): string {
  const limpar = (texto: string) =>
    texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const primeiro = limpar(nome).split(' ')[0] || '';
  const empresa = limpar(transportadora).split(' ')[0] || '';
  return [primeiro, empresa].filter(Boolean).join('.').slice(0, 40);
}

/** Problema que impede criar o login (ou null). */
export function problemaNovoLogin(input: { nome: string; email: string; usuario: string }) {
  if (input.nome.trim().length < 2) return 'Informe o nome.';
  if (!EMAIL.test(input.email.trim())) return 'Informe um e-mail válido.';
  const usuario = input.usuario.trim().toLowerCase();
  if (usuario && !USUARIO.test(usuario))
    return 'Usuário: de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.';
  return null;
}

const dataHora = (valor?: string) =>
  valor
    ? new Date(valor).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'nunca entrou';

interface Acesso {
  nome: string;
  email: string;
  usuario?: string;
  senha: string;
  titulo: string;
}

export default function LoginsPortalModal({
  transportadora,
  onClose,
  onChange,
}: {
  transportadora: Transportadora;
  onClose: () => void;
  onChange?: () => void;
}) {
  const { showSuccess, showError } = useToast();
  const [logins, setLogins] = useState<LoginTransportadora[]>([]);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [usuario, setUsuario] = useState('');
  const [usuarioEditado, setUsuarioEditado] = useState(false);
  const [erro, setErro] = useState('');
  const [acesso, setAcesso] = useState<Acesso | null>(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      setLogins(await listarLoginsTransportadora(transportadora.id));
    } catch {
      showError('Não foi possível carregar os logins.');
    } finally {
      setLoading(false);
    }
  }, [showError, transportadora.id]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const endereco = enderecoPortalTransportadora();
  const mensagem = acesso ? mensagemAcessoTransportadora({ ...acesso, endereco }) : '';

  const criar = async (event: React.FormEvent) => {
    event.preventDefault();
    const problema = problemaNovoLogin({ nome, email, usuario });
    if (problema) {
      setErro(problema);
      return;
    }
    setErro('');
    setSalvando('novo');
    try {
      const { senha } = await criarLoginTransportadora({
        transportadoraId: transportadora.id,
        nome,
        email,
        usuario,
      });
      setAcesso({
        nome: nome.trim(),
        email: email.trim().toLowerCase(),
        usuario: usuario.trim().toLowerCase() || undefined,
        senha,
        titulo: 'Login criado — senha provisória',
      });
      setNome('');
      setEmail('');
      setUsuario('');
      setUsuarioEditado(false);
      await carregar();
      onChange?.();
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível criar o login.');
    } finally {
      setSalvando(null);
    }
  };

  const redefinir = async (login: LoginTransportadora) => {
    if (!window.confirm(`Gerar uma senha provisória nova para ${login.nome}?`)) return;
    setSalvando(login.userId);
    try {
      const { senha } = await redefinirSenhaTransportadora(login.userId);
      setAcesso({
        nome: login.nome,
        email: login.email,
        usuario: login.usuario,
        senha,
        titulo: `Senha nova de ${login.nome}`,
      });
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Não foi possível redefinir a senha.');
    } finally {
      setSalvando(null);
    }
  };

  const alterar = async (login: LoginTransportadora, acao: 'bloquear' | 'liberar' | 'remover') => {
    if (
      acao === 'remover' &&
      !window.confirm(`Remover o login de ${login.nome}? Ele não poderá mais entrar no portal.`)
    )
      return;
    setSalvando(login.userId);
    try {
      await alterarLoginTransportadora(login.userId, acao);
      showSuccess(
        acao === 'bloquear'
          ? 'Login bloqueado.'
          : acao === 'liberar'
            ? 'Login liberado.'
            : 'Login removido.'
      );
      await carregar();
      onChange?.();
    } catch {
      showError('Não foi possível alterar o login.');
    } finally {
      setSalvando(null);
    }
  };

  const copiar = async (texto: string, aviso: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      showSuccess(aviso);
    } catch {
      showError('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  };

  const inputClass =
    'mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(event) => closeModalOnBackdrop(event, onClose, salvando !== null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="logins-portal-titulo"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 p-5">
          <div>
            <h3 id="logins-portal-titulo" className="text-lg font-black text-stone-900">
              Logins do portal — {transportadora.nome}
            </h3>
            <p className="text-sm text-stone-500">
              Quem entra em /transportadora vê só as cotações desta transportadora.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {loading ? (
            <div className="flex justify-center py-6">
              <RefreshCw className="h-5 w-5 animate-spin text-stone-300" />
            </div>
          ) : logins.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 p-4 text-center text-sm text-stone-500">
              Nenhum login criado para esta transportadora.
            </p>
          ) : (
            <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
              {logins.map((login) => (
                <li
                  key={login.userId}
                  className="flex flex-wrap items-center justify-between gap-3 p-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-stone-900">
                      {login.nome}{' '}
                      <span
                        className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-black ${
                          login.liberado
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {login.liberado ? 'Liberado' : 'Bloqueado'}
                      </span>
                    </p>
                    <p className="truncate text-xs text-stone-500">
                      {login.email}
                      {login.usuario ? ` · usuário ${login.usuario}` : ''} · último acesso{' '}
                      {dataHora(login.ultimoAcesso)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={salvando !== null}
                      onClick={() => void redefinir(login)}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Redefinir senha
                    </button>
                    <button
                      type="button"
                      disabled={salvando !== null}
                      onClick={() => void alterar(login, login.liberado ? 'bloquear' : 'liberar')}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-bold disabled:opacity-50 ${
                        login.liberado
                          ? 'border border-stone-200 text-stone-700 hover:bg-stone-50'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {login.liberado ? 'Bloquear' : 'Liberar'}
                    </button>
                    <button
                      type="button"
                      disabled={salvando !== null}
                      onClick={() => void alterar(login, 'remover')}
                      aria-label={`Remover login de ${login.nome}`}
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={criar} className="rounded-xl border border-stone-200 p-4" noValidate>
            <h4 className="mb-3 font-black text-stone-900">Criar login</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-bold text-stone-600">
                Nome
                <input
                  value={nome}
                  onChange={(e) => {
                    setNome(e.target.value);
                    if (!usuarioEditado)
                      setUsuario(sugerirUsuario(e.target.value, transportadora.nome));
                  }}
                  className={inputClass}
                  autoComplete="off"
                />
              </label>
              <label className="text-xs font-bold text-stone-600">
                E-mail
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  autoComplete="off"
                />
              </label>
              <label className="text-xs font-bold text-stone-600">
                Usuário (opcional)
                <input
                  value={usuario}
                  onChange={(e) => {
                    setUsuario(e.target.value.toLowerCase());
                    setUsuarioEditado(true);
                  }}
                  className={inputClass}
                  autoComplete="off"
                  autoCapitalize="none"
                />
              </label>
            </div>
            <p className="mt-2 text-xs text-stone-500">
              A transportadora entra com o e-mail ou com o usuário. O e-mail é usado para recuperar
              a senha.
            </p>
            {erro && (
              <p role="alert" className="mt-2 text-sm font-bold text-red-700">
                {erro}
              </p>
            )}
            <div className="mt-3 flex justify-end">
              <button
                type="submit"
                disabled={salvando !== null || !transportadora.ativo}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> {salvando === 'novo' ? 'Criando…' : 'Criar login'}
              </button>
            </div>
            {!transportadora.ativo && (
              <p className="mt-2 text-xs text-amber-700">
                Ative a transportadora para criar logins.
              </p>
            )}
          </form>

          {acesso && (
            <section
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"
              aria-live="polite"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-black text-emerald-900">{acesso.titulo}</p>
                  <p className="text-xs text-emerald-800">
                    Aparece só agora. No primeiro acesso a transportadora cria a própria senha.
                  </p>
                </div>
                <p className="font-mono text-lg font-black tracking-wider text-stone-900">
                  {acesso.senha}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copiar(mensagem, 'Acesso copiado.')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  <Copy className="h-3.5 w-3.5" /> Copiar acesso
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => void copiar(endereco, 'Endereço copiado.')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  <Link2 className="h-3.5 w-3.5" /> Copiar endereço /transportadora
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
