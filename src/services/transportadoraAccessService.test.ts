import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, postAdminFunction } = vi.hoisted(() => ({
  rpc: vi.fn(),
  postAdminFunction: vi.fn(),
}));
vi.mock('./supabase', () => ({ supabase: { rpc } }));
vi.mock('./authService', () => ({ postAdminFunction }));

import {
  alterarLoginTransportadora,
  criarLoginTransportadora,
  listarLoginsTransportadora,
  mensagemAcessoTransportadora,
  redefinirSenhaTransportadora,
} from './transportadoraAccessService';

const resposta = (status: number, body: unknown) =>
  ({
    ok: status < 300,
    status,
    json: () => Promise.resolve(body),
  }) as unknown as globalThis.Response;

describe('logins do portal da transportadora', () => {
  beforeEach(() => {
    rpc.mockReset();
    postAdminFunction.mockReset();
  });

  it('lista os logins pela função do banco', async () => {
    rpc.mockResolvedValue({
      data: [
        {
          user_id: 'u1',
          transportadora_id: 't1',
          nome: 'João',
          email: 'joao@rodo.com',
          usuario: 'joao.rodo',
          liberado: true,
          ultimo_acesso: null,
        },
      ],
      error: null,
    });
    const logins = await listarLoginsTransportadora('t1');
    expect(rpc).toHaveBeenCalledWith('listar_logins_transportadora', { p_transportadora_id: 't1' });
    expect(logins[0]).toMatchObject({ userId: 'u1', usuario: 'joao.rodo', liberado: true });
    expect(logins[0].ultimoAcesso).toBeUndefined();
  });

  it('cria o login e devolve a senha provisória', async () => {
    postAdminFunction.mockResolvedValue(
      resposta(200, { user_id: 'n1', senha_provisoria: 'Abc#1234xyzQ' })
    );
    await expect(
      criarLoginTransportadora({
        transportadoraId: 't1',
        nome: ' Carlos ',
        email: 'Carlos@Rodo.com',
        usuario: 'Carlos.Rodo',
      })
    ).resolves.toEqual({ senha: 'Abc#1234xyzQ', userId: 'n1' });
    expect(postAdminFunction).toHaveBeenCalledWith('transportadora-logins', {
      acao: 'criar',
      transportadora_id: 't1',
      nome: 'Carlos',
      email: 'carlos@rodo.com',
      usuario: 'carlos.rodo',
    });
  });

  it('mostra o erro do servidor e trata sessão expirada', async () => {
    postAdminFunction.mockResolvedValueOnce(
      resposta(422, { error: 'Este e-mail já tem login no sistema.' })
    );
    await expect(redefinirSenhaTransportadora('u1')).rejects.toThrow('Este e-mail já tem login');
    postAdminFunction.mockResolvedValueOnce(null);
    await expect(redefinirSenhaTransportadora('u1')).rejects.toThrow('sessão expirou');
  });

  it('bloqueia pelo banco', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await alterarLoginTransportadora('u1', 'bloquear');
    expect(rpc).toHaveBeenCalledWith('alterar_login_transportadora', {
      p_user_id: 'u1',
      p_acao: 'bloquear',
    });
  });

  it('monta a mensagem de acesso', () => {
    const texto = mensagemAcessoTransportadora({
      nome: 'Carlos',
      email: 'carlos@rodo.com',
      usuario: 'carlos.rodo',
      senha: 'X',
      endereco: 'https://app/transportadora',
    });
    expect(texto).toContain('https://app/transportadora');
    expect(texto).toContain('carlos.rodo ou carlos@rodo.com');
    expect(texto).toContain('Senha provisória: X');
  });
});
