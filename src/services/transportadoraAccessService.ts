import { supabase } from './supabase';
import { postAdminFunction } from './authService';

/** Login do portal da transportadora (Carregamento › Transportadoras). */
export interface LoginTransportadora {
  userId: string;
  transportadoraId: string;
  nome: string;
  email: string;
  usuario?: string;
  liberado: boolean;
  criadoEm?: string;
  ultimoAcesso?: string;
  criadoPorNome?: string;
}

const SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.';

/** Logins do portal; sem transportadora, de todas (para os contadores da lista). */
export async function listarLoginsTransportadora(
  transportadoraId?: string
): Promise<LoginTransportadora[]> {
  const { data, error } = await supabase.rpc('listar_logins_transportadora', {
    p_transportadora_id: transportadoraId ?? null,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    userId: row.user_id as string,
    transportadoraId: row.transportadora_id as string,
    nome: (row.nome as string) || '',
    email: (row.email as string) || '',
    usuario: (row.usuario as string | null) || undefined,
    liberado: Boolean(row.liberado),
    criadoEm: (row.criado_em as string | null) || undefined,
    ultimoAcesso: (row.ultimo_acesso as string | null) || undefined,
    criadoPorNome: (row.criado_por_nome as string | null) || undefined,
  }));
}

/** Quem pode ver e mexer nos logins (admin ou permissão transportadoras_logins). */
export async function podeGerenciarLoginsTransportadora(): Promise<boolean> {
  const { data, error } = await supabase.rpc('pode_gerenciar_logins_transportadora');
  return !error && Boolean(data);
}

async function chamarFuncao(
  body: Record<string, unknown>
): Promise<{ senha: string; userId?: string }> {
  const response = await postAdminFunction('transportadora-logins', body);
  if (!response) throw new Error(SESSAO_EXPIRADA);
  const resposta = (await response.json().catch(() => ({}))) as {
    error?: string;
    senha_provisoria?: string;
    user_id?: string;
  };
  if (!response.ok || !resposta.senha_provisoria) {
    throw new Error(resposta.error || 'Não foi possível concluir. Tente novamente.');
  }
  return { senha: resposta.senha_provisoria, userId: resposta.user_id };
}

/** Cria o login já ligado à transportadora. Devolve a senha provisória (mostrada uma vez). */
export function criarLoginTransportadora(input: {
  transportadoraId: string;
  nome: string;
  email: string;
  usuario?: string;
}) {
  return chamarFuncao({
    acao: 'criar',
    transportadora_id: input.transportadoraId,
    nome: input.nome.trim(),
    email: input.email.trim().toLowerCase(),
    usuario: input.usuario?.trim().toLowerCase() || undefined,
  });
}

/** Gera uma senha provisória nova (troca obrigatória no próximo acesso). */
export function redefinirSenhaTransportadora(userId: string) {
  return chamarFuncao({ acao: 'redefinir_senha', user_id: userId });
}

export async function alterarLoginTransportadora(
  userId: string,
  acao: 'bloquear' | 'liberar' | 'remover'
): Promise<void> {
  const { error } = await supabase.rpc('alterar_login_transportadora', {
    p_user_id: userId,
    p_acao: acao,
  });
  if (error) throw error;
}

/** Endereço público da tela de login das transportadoras. */
export function enderecoPortalTransportadora(origin = globalThis.location?.origin ?? ''): string {
  return `${origin}/transportadora`;
}

/** Texto para enviar à transportadora (copiar ou WhatsApp). */
export function mensagemAcessoTransportadora(input: {
  nome: string;
  email: string;
  usuario?: string;
  senha: string;
  endereco: string;
}): string {
  return [
    `Olá, ${input.nome}! Seu acesso ao portal de cotações de frete:`,
    `Endereço: ${input.endereco}`,
    `Login: ${input.usuario ? `${input.usuario} ou ${input.email}` : input.email}`,
    `Senha provisória: ${input.senha}`,
    'No primeiro acesso você vai criar a sua própria senha.',
  ].join('\n');
}
