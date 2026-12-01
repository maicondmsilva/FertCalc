import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.98.0';
import { corsHeaders } from '../_shared/cors.ts';

/**
 * Logins do portal da transportadora (Carregamento › Transportadoras).
 *  - criar: cria o usuário (nível Transportadora) já ligado à transportadora;
 *  - redefinir_senha: gera uma senha provisória nova.
 * Quem chama precisa ser admin ou ter a permissão transportadoras_logins.
 * Esta função só mexe em usuários do nível Transportadora da mesma empresa.
 * A senha provisória volta uma única vez na resposta e a troca é obrigatória
 * no primeiro acesso.
 */

type Payload = {
  acao?: 'criar' | 'redefinir_senha';
  transportadora_id?: string;
  nome?: string;
  email?: string;
  usuario?: string;
  user_id?: string;
};

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USUARIO = /^[a-z0-9][a-z0-9._-]{2,39}$/;

/** Senha provisória: 12 caracteres com maiúscula, minúscula, número e símbolo. */
function gerarSenha(): string {
  const grupos = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '#@$%&*!?'];
  const todos = grupos.join('');
  const sorteio = (limite: number) => {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0] % limite;
  };
  const letras = grupos.map((grupo) => grupo[sorteio(grupo.length)]);
  while (letras.length < 12) letras.push(todos[sorteio(todos.length)]);
  for (let i = letras.length - 1; i > 0; i -= 1) {
    const j = sorteio(i + 1);
    [letras[i], letras[j]] = [letras[j], letras[i]];
  }
  return letras.join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!req.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return json({ error: 'Content-Type must be application/json' }, 415);
  }
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Sessão expirada.' }, 401);

  try {
    const payload = (await req.json()) as Payload;
    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await admin.auth.getUser(authHeader.replace('Bearer ', ''));
    if (userError || !user) return json({ error: 'Sessão expirada.' }, 401);

    const { data: pode } = await caller.rpc('pode_gerenciar_logins_transportadora');
    if (!pode) return json({ error: 'Sem permissão para gerenciar logins das transportadoras.' }, 403);
    const { data: organizationId } = await caller.rpc('get_current_organization_id');
    if (!organizationId) return json({ error: 'Empresa não encontrada.' }, 403);

    if (payload.acao === 'criar') {
      const nome = payload.nome?.trim() ?? '';
      const email = payload.email?.trim().toLowerCase() ?? '';
      const usuario = payload.usuario?.trim().toLowerCase() ?? '';
      const transportadoraId = payload.transportadora_id ?? '';
      if (nome.length < 2 || nome.length > 120) return json({ error: 'Informe o nome.' }, 422);
      if (!EMAIL.test(email) || email.length > 254) return json({ error: 'E-mail inválido.' }, 422);
      if (usuario && !USUARIO.test(usuario)) {
        return json(
          { error: 'Usuário: de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.' },
          422
        );
      }
      if (!UUID.test(transportadoraId)) return json({ error: 'Transportadora inválida.' }, 422);

      const { data: transportadora } = await admin
        .from('transportadoras')
        .select('id, ativo')
        .eq('id', transportadoraId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!transportadora || !transportadora.ativo) {
        return json({ error: 'Transportadora não encontrada ou inativa.' }, 422);
      }
      if (usuario) {
        const { data: repetido } = await admin
          .from('app_users')
          .select('id')
          .ilike('nickname', usuario)
          .limit(1);
        if (repetido && repetido.length > 0) {
          return json({ error: 'Este usuário já está em uso. Escolha outro.' }, 422);
        }
      }

      const senha = gerarSenha();
      const { data: criado, error: createError } = await admin.auth.admin.createUser({
        email,
        password: senha,
        email_confirm: true,
        user_metadata: { name: nome, nickname: usuario || nome },
      });
      if (createError || !criado.user) {
        const mensagem = createError?.message?.toLowerCase() ?? '';
        if (mensagem.includes('already') || mensagem.includes('exists')) {
          return json({ error: 'Este e-mail já tem login no sistema.' }, 422);
        }
        return json({ error: 'Não foi possível criar o login.' }, 400);
      }
      const novoId = criado.user.id;
      const { error: perfilError } = await admin.from('app_users').insert({
        id: novoId,
        organization_id: organizationId,
        email,
        name: nome,
        nickname: usuario || '',
        role: 'transportadora',
        ativo: true,
        permissions: {},
        managed_user_ids: [],
        filiais_permitidas: [],
        requer_alteracao_senha: true,
        password: '',
      });
      if (perfilError) {
        await admin.auth.admin.deleteUser(novoId);
        return json({ error: 'Não foi possível salvar o login.' }, 500);
      }
      const { error: vinculoError } = await admin.from('transportadora_usuarios').upsert(
        {
          organization_id: organizationId,
          transportadora_id: transportadoraId,
          user_id: novoId,
          ativo: true,
          criado_por: user.id,
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (vinculoError) {
        await admin.from('app_users').delete().eq('id', novoId);
        await admin.auth.admin.deleteUser(novoId);
        return json({ error: 'Não foi possível ligar o login à transportadora.' }, 500);
      }
      return json({ user_id: novoId, senha_provisoria: senha }, 200);
    }

    if (payload.acao === 'redefinir_senha') {
      const userId = payload.user_id ?? '';
      if (!UUID.test(userId)) return json({ error: 'Login inválido.' }, 422);
      const { data: alvo } = await admin
        .from('app_users')
        .select('id')
        .eq('id', userId)
        .eq('organization_id', organizationId)
        .eq('role', 'transportadora')
        .maybeSingle();
      if (!alvo) return json({ error: 'Login de transportadora não encontrado.' }, 404);
      const senha = gerarSenha();
      const { error } = await admin.auth.admin.updateUserById(userId, { password: senha });
      if (error) return json({ error: 'Não foi possível redefinir a senha.' }, 400);
      await admin.from('app_users').update({ requer_alteracao_senha: true }).eq('id', userId);
      return json({ senha_provisoria: senha }, 200);
    }

    return json({ error: 'Ação inválida.' }, 422);
  } catch {
    return json({ error: 'Erro interno.' }, 500);
  }
});
