import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const servico = vi.hoisted(() => ({
  listarLoginsTransportadora: vi.fn(),
  criarLoginTransportadora: vi.fn(),
  alterarLoginTransportadora: vi.fn(),
  redefinirSenhaTransportadora: vi.fn(),
}));
vi.mock('../../../services/supabase', () => ({ supabase: {} }));
vi.mock('../../../services/authService', () => ({ postAdminFunction: vi.fn() }));
vi.mock('../../../services/transportadoraAccessService', async () => {
  const real = await vi.importActual<object>('../../../services/transportadoraAccessService');
  return { ...real, ...servico };
});
const toast = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }));
vi.mock('../../Toast', () => ({ useToast: () => toast }));

import LoginsPortalModal, { problemaNovoLogin, sugerirUsuario } from '../LoginsPortalModal';

const transportadora = { id: 't1', nome: 'Rodo Cerrado Transportes', ativo: true };

describe('Logins do portal', () => {
  it('sugere usuário e valida o formulário', () => {
    expect(sugerirUsuario('João Pereira', 'Rodo Cerrado')).toBe('joao.rodo');
    expect(problemaNovoLogin({ nome: 'Jo', email: 'x', usuario: '' })).toBe(
      'Informe um e-mail válido.'
    );
    expect(problemaNovoLogin({ nome: 'João', email: 'j@x.com', usuario: 'A B' })).toMatch(
      /Usuário/
    );
    expect(problemaNovoLogin({ nome: 'João', email: 'j@x.com', usuario: '' })).toBeNull();
  });

  it('lista, cria e mostra a senha provisória uma vez', async () => {
    servico.listarLoginsTransportadora.mockResolvedValue([
      { userId: 'u1', transportadoraId: 't1', nome: 'Marta', email: 'm@r.com', liberado: false },
    ]);
    servico.criarLoginTransportadora.mockResolvedValue({ senha: 'Kp7#mW2qLs9a' });
    render(<LoginsPortalModal transportadora={transportadora} onClose={() => undefined} />);
    expect(await screen.findByText('Bloqueado')).toBeTruthy();
    expect(screen.getByText('Liberar')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Carlos Souza' } });
    expect((screen.getByLabelText('Usuário (opcional)') as HTMLInputElement).value).toBe(
      'carlos.rodo'
    );
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'carlos@rodo.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Criar login/ }));
    await waitFor(() => expect(screen.getByText('Kp7#mW2qLs9a')).toBeTruthy());
    expect(servico.criarLoginTransportadora).toHaveBeenCalledWith({
      transportadoraId: 't1',
      nome: 'Carlos Souza',
      email: 'carlos@rodo.com',
      usuario: 'carlos.rodo',
    });
    expect(screen.getByRole('link', { name: /WhatsApp/ }).getAttribute('href')).toContain('wa.me');
  });
});
