import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../types';

const mocks = vi.hoisted(() => ({
  getOrCreateDirectChat: vi.fn(),
  getChatMessageReceipts: vi.fn(),
  getChatProfile: vi.fn(),
  createGroupChat: vi.fn(),
  deleteChatMessage: vi.fn(),
  editChatMessage: vi.fn(),
  listChatContacts: vi.fn(),
  listChatContactStatuses: vi.fn(),
  listChatConversations: vi.fn(),
  listChatGroupMembers: vi.fn(),
  listChatMessages: vi.fn(),
  listChatMessagesAfter: vi.fn(),
  listChatMessageReactions: vi.fn(),
  listChatMessageAttachments: vi.fn(),
  searchChatMessages: vi.fn(),
  markChatRead: vi.fn(),
  recordChatOperationMetric: vi.fn(),
  sendChatMessage: vi.fn(),
  renameGroupChat: vi.fn(),
  subscribeToChatMessages: vi.fn(),
  subscribeToChatReactions: vi.fn(),
  subscribeToChatAttachments: vi.fn(),
  subscribeToChatPresence: vi.fn(),
  subscribeToChatTyping: vi.fn(),
  subscribeToChatReads: vi.fn(),
  updateOwnChatProfile: vi.fn(),
  updateChatGroupMembers: vi.fn(),
  updateChatPreferences: vi.fn(),
  toggleChatMessageReaction: vi.fn(),
  sendChatMessageWithAttachments: vi.fn(),
  validateChatAttachmentFiles: vi.fn(),
  uploadOwnChatAvatar: vi.fn(),
  getChatPinnedMessage: vi.fn(),
  pinChatMessage: vi.fn(),
  notifyChatMentions: vi.fn(),
  getChatRecordSummary: vi.fn(),
  forwardChatMessage: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../services/chatService', () => ({
  getOrCreateDirectChat: mocks.getOrCreateDirectChat,
  getChatMessageReceipts: mocks.getChatMessageReceipts,
  getChatProfile: mocks.getChatProfile,
  createGroupChat: mocks.createGroupChat,
  deleteChatMessage: mocks.deleteChatMessage,
  editChatMessage: mocks.editChatMessage,
  listChatContacts: mocks.listChatContacts,
  listChatContactStatuses: mocks.listChatContactStatuses,
  listChatConversations: mocks.listChatConversations,
  listChatGroupMembers: mocks.listChatGroupMembers,
  listChatMessages: mocks.listChatMessages,
  listChatMessagesAfter: mocks.listChatMessagesAfter,
  listChatMessageReactions: mocks.listChatMessageReactions,
  listChatMessageAttachments: mocks.listChatMessageAttachments,
  searchChatMessages: mocks.searchChatMessages,
  markChatRead: mocks.markChatRead,
  recordChatOperationMetric: mocks.recordChatOperationMetric,
  sendChatMessage: mocks.sendChatMessage,
  getChatPinnedMessage: mocks.getChatPinnedMessage,
  pinChatMessage: mocks.pinChatMessage,
  notifyChatMentions: mocks.notifyChatMentions,
  getChatRecordSummary: mocks.getChatRecordSummary,
  forwardChatMessage: mocks.forwardChatMessage,
  renameGroupChat: mocks.renameGroupChat,
  subscribeToChatMessages: mocks.subscribeToChatMessages,
  subscribeToChatReactions: mocks.subscribeToChatReactions,
  subscribeToChatAttachments: mocks.subscribeToChatAttachments,
  subscribeToChatPresence: mocks.subscribeToChatPresence,
  subscribeToChatTyping: mocks.subscribeToChatTyping,
  subscribeToChatReads: mocks.subscribeToChatReads,
  updateOwnChatProfile: mocks.updateOwnChatProfile,
  updateChatGroupMembers: mocks.updateChatGroupMembers,
  updateChatPreferences: mocks.updateChatPreferences,
  toggleChatMessageReaction: mocks.toggleChatMessageReaction,
  sendChatMessageWithAttachments: mocks.sendChatMessageWithAttachments,
  validateChatAttachmentFiles: mocks.validateChatAttachmentFiles,
  uploadOwnChatAvatar: mocks.uploadOwnChatAvatar,
}));

vi.mock('../Toast', () => ({
  useToast: () => ({ showError: mocks.showError, showSuccess: mocks.showSuccess }),
}));

import ChatWidget from './ChatWidget';

const currentUser = {
  id: 'user-1',
  name: 'Usuário',
  role: 'user',
  organizationId: 'organization-1',
} as User;
const conversation = {
  conversationId: 'conversation-1',
  conversationType: 'direct' as const,
  conversationTitle: null,
  contactId: 'user-2',
  contactName: 'Maria',
  contactNickname: 'maria',
  contactRole: 'user',
  memberCount: 2,
  lastMessageBody: 'Mensagem anterior',
  lastMessageAt: '2026-09-23T10:00:00.000Z',
  unreadCount: 1,
};
const message = {
  id: 'message-1',
  conversationId: 'conversation-1',
  organizationId: 'organization-1',
  senderId: 'user-2',
  clientMessageId: 'client-1',
  body: 'Mensagem anterior',
  createdAt: '2026-09-23T10:00:00.000Z',
};

let onMessage: ((value: typeof message) => void) | undefined;
let onStatus: ((value: string) => void) | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  onMessage = undefined;
  onStatus = undefined;
  mocks.listChatConversations.mockResolvedValue([conversation]);
  mocks.listChatGroupMembers.mockResolvedValue([]);
  mocks.listChatMessages.mockResolvedValue([message]);
  mocks.listChatMessagesAfter.mockResolvedValue([]);
  mocks.listChatMessageReactions.mockResolvedValue([]);
  mocks.listChatMessageAttachments.mockResolvedValue([]);
  mocks.searchChatMessages.mockResolvedValue([]);
  mocks.listChatContacts.mockResolvedValue([]);
  mocks.listChatContactStatuses.mockResolvedValue({ statuses: {}, avatarUrls: {} });
  mocks.markChatRead.mockResolvedValue(undefined);
  mocks.deleteChatMessage.mockResolvedValue(undefined);
  mocks.editChatMessage.mockResolvedValue(undefined);
  mocks.getChatMessageReceipts.mockResolvedValue([]);
  mocks.getChatProfile.mockResolvedValue(null);
  mocks.subscribeToChatReads.mockReturnValue(vi.fn());
  mocks.subscribeToChatReactions.mockReturnValue(vi.fn());
  mocks.subscribeToChatAttachments.mockReturnValue(vi.fn());
  mocks.subscribeToChatPresence.mockReturnValue(vi.fn());
  mocks.subscribeToChatTyping.mockReturnValue({ sendTyping: vi.fn(), unsubscribe: vi.fn() });
  mocks.updateOwnChatProfile.mockResolvedValue(undefined);
  mocks.renameGroupChat.mockResolvedValue(undefined);
  mocks.updateChatGroupMembers.mockResolvedValue(undefined);
  mocks.updateChatPreferences.mockResolvedValue(undefined);
  mocks.toggleChatMessageReaction.mockResolvedValue(true);
  mocks.recordChatOperationMetric.mockResolvedValue(undefined);
  mocks.getChatPinnedMessage.mockResolvedValue(null);
  mocks.pinChatMessage.mockResolvedValue(undefined);
  mocks.notifyChatMentions.mockResolvedValue(undefined);
  mocks.getChatRecordSummary.mockResolvedValue(null);
  mocks.subscribeToChatMessages.mockImplementation(
    (_userId: string, messageCallback: typeof onMessage, statusCallback: typeof onStatus) => {
      onMessage = messageCallback;
      onStatus = statusCallback;
      return vi.fn();
    }
  );
});

afterEach(cleanup);

const openConversation = async () => {
  render(<ChatWidget currentUser={currentUser} />);
  fireEvent.click(screen.getByLabelText('Abrir chat interno'));
  await waitFor(() => expect(screen.getByText('Maria')).toBeDefined());
  fireEvent.click(screen.getByText('Maria'));
  await waitFor(() => expect(screen.getByText('Mensagem anterior')).toBeDefined());
};

describe('ChatWidget resiliente', () => {
  it('expõe diálogo acessível, fecha com Escape e devolve o foco ao acionador', async () => {
    render(<ChatWidget currentUser={currentUser} />);
    const trigger = screen.getByLabelText('Abrir chat interno');
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Chat interno' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('recupera mensagens posteriores ao cursor quando o tempo real reconecta', async () => {
    await openConversation();

    act(() => onStatus?.('SUBSCRIBED'));
    act(() => onStatus?.('SUBSCRIBED'));

    await waitFor(() =>
      expect(mocks.listChatMessagesAfter).toHaveBeenCalledWith(
        'conversation-1',
        { createdAt: message.createdAt, id: message.id },
        100
      )
    );
    expect(screen.getByText('Em tempo real')).toBeDefined();
    expect(mocks.recordChatOperationMetric).toHaveBeenCalledWith('realtime_connection', 'success');
    expect(
      mocks.recordChatOperationMetric.mock.calls.filter(
        ([operation]) => operation === 'realtime_connection'
      )
    ).toHaveLength(1);
  });

  it('pesquisa mensagens dentro da conversa selecionada', async () => {
    mocks.searchChatMessages.mockResolvedValue([
      {
        id: 'message-1',
        conversationId: 'conversation-1',
        senderId: 'user-2',
        body: 'Mensagem encontrada',
        createdAt: message.createdAt,
      },
    ]);
    await openConversation();

    fireEvent.click(screen.getByLabelText('Pesquisar mensagens'));
    fireEvent.change(screen.getByLabelText('Pesquisar nesta conversa'), {
      target: { value: 'encontrada' },
    });

    expect(await screen.findByText('Mensagem encontrada')).toBeDefined();
    expect(mocks.searchChatMessages).toHaveBeenCalledWith('encontrada', 'conversation-1', 20);
  });

  it('mostra quando outro participante está digitando', async () => {
    await openConversation();
    const typingCallback = mocks.subscribeToChatTyping.mock.calls[0][2];

    act(() =>
      typingCallback({ conversationId: 'conversation-1', userId: 'user-2', isTyping: true })
    );

    expect(screen.getByText('Maria está digitando…')).toBeDefined();
  });

  it('permite ao proprietário renomear o grupo e atualizar participantes', async () => {
    const groupConversation = {
      ...conversation,
      conversationType: 'group' as const,
      conversationTitle: 'Equipe antiga',
      contactId: null,
      contactName: 'Equipe antiga',
      contactRole: 'group',
      memberCount: 2,
    };
    mocks.listChatConversations.mockResolvedValue([groupConversation]);
    mocks.listChatGroupMembers.mockResolvedValue([
      {
        id: 'user-1',
        name: 'Usuário',
        nickname: null,
        role: 'user',
        participantRole: 'owner',
        canManage: true,
      },
      {
        id: 'user-2',
        name: 'Maria',
        nickname: 'maria',
        role: 'user',
        participantRole: 'member',
        canManage: true,
      },
    ]);
    mocks.listChatContacts.mockResolvedValue([
      { id: 'user-2', name: 'Maria', nickname: 'maria', role: 'user' },
      { id: 'user-3', name: 'João', nickname: 'joao', role: 'user' },
    ]);

    render(<ChatWidget currentUser={currentUser} />);
    fireEvent.click(screen.getByLabelText('Abrir chat interno'));
    fireEvent.click(await screen.findByText('Equipe antiga'));
    fireEvent.click(await screen.findByLabelText('Gerenciar grupo'));
    const nameInput = await screen.findByDisplayValue('Equipe antiga');
    fireEvent.change(nameInput, { target: { value: 'Equipe nova' } });
    fireEvent.click(screen.getByText('João'));
    fireEvent.click(screen.getByText('Salvar grupo'));

    await waitFor(() =>
      expect(mocks.renameGroupChat).toHaveBeenCalledWith('conversation-1', 'Equipe nova')
    );
    expect(mocks.updateChatGroupMembers).toHaveBeenCalledWith('conversation-1', [
      'user-2',
      'user-3',
    ]);
  });

  it('não marca mensagem como lida quando o painel está fechado', async () => {
    await openConversation();
    mocks.markChatRead.mockClear();
    fireEvent.click(screen.getAllByLabelText('Fechar chat')[0]);

    act(() =>
      onMessage?.({
        ...message,
        id: 'message-2',
        clientMessageId: 'client-2',
        body: 'Mensagem com painel fechado',
        createdAt: '2026-09-23T10:01:00.000Z',
      })
    );

    await waitFor(() => expect(mocks.listChatConversations).toHaveBeenCalled());
    expect(mocks.markChatRead).not.toHaveBeenCalled();
  });

  it('permite editar uma mensagem própria e mostra o marcador editada', async () => {
    const ownMessage = {
      ...message,
      senderId: currentUser.id,
      createdAt: new Date().toISOString(),
    };
    mocks.listChatMessages.mockResolvedValue([ownMessage]);
    mocks.editChatMessage.mockResolvedValue({
      ...ownMessage,
      body: 'Texto corrigido',
      editedAt: '2026-09-23T10:01:00.000Z',
    });
    await openConversation();

    fireEvent.click(screen.getByLabelText('Editar mensagem'));
    fireEvent.change(screen.getByLabelText('Editar mensagem'), {
      target: { value: 'Texto corrigido' },
    });
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() =>
      expect(mocks.editChatMessage).toHaveBeenCalledWith('message-1', 'Texto corrigido')
    );
    expect(await screen.findByText('Texto corrigido')).toBeDefined();
    expect(screen.getByText('editada')).toBeDefined();
  });

  it('mantém o espaço da mensagem depois da exclusão', async () => {
    const ownMessage = { ...message, senderId: currentUser.id };
    mocks.listChatMessages.mockResolvedValue([ownMessage]);
    mocks.deleteChatMessage.mockResolvedValue({
      ...ownMessage,
      body: '',
      deletedAt: '2026-09-23T10:01:00.000Z',
    });
    await openConversation();

    fireEvent.click(screen.getByLabelText('Excluir mensagem'));
    expect(mocks.deleteChatMessage).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText('Excluir para todos'));

    await waitFor(() => expect(mocks.deleteChatMessage).toHaveBeenCalledWith('message-1'));
    expect(await screen.findByText('Mensagem excluída')).toBeDefined();
  });

  it('permite responder uma mensagem e exibe a citação salva', async () => {
    mocks.sendChatMessage.mockResolvedValue({
      ...message,
      id: 'message-2',
      senderId: currentUser.id,
      clientMessageId: 'client-2',
      body: 'Resposta contextual',
      replyToMessageId: 'message-1',
      replyPreviewBody: 'Mensagem anterior',
      replyPreviewSenderName: 'Maria',
    });
    await openConversation();

    fireEvent.click(screen.getByLabelText('Responder mensagem'));
    expect(screen.getByText('Respondendo à mensagem')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Mensagem do chat'), {
      target: { value: 'Resposta contextual' },
    });
    fireEvent.click(screen.getByLabelText('Enviar mensagem'));

    await waitFor(() =>
      expect(mocks.sendChatMessage).toHaveBeenCalledWith(
        'conversation-1',
        'Resposta contextual',
        expect.any(String),
        'message-1'
      )
    );
    const quote = await screen.findByLabelText('Abrir mensagem citada');
    expect(quote.textContent).toContain('Maria');
    expect(quote.textContent).toContain('Mensagem anterior');
  });

  it('silencia e arquiva uma conversa individualmente', async () => {
    await openConversation();

    fireEvent.click(screen.getByLabelText('Silenciar por 8 horas'));
    await waitFor(() =>
      expect(mocks.updateChatPreferences).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({ archived: false, mutedUntil: expect.any(String) })
      )
    );

    fireEvent.click(screen.getByLabelText('Arquivar conversa'));
    await waitFor(() =>
      expect(mocks.updateChatPreferences).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({ archived: true })
      )
    );
  });

  it('permite fixar e desafixar uma conversa', async () => {
    await openConversation();
    mocks.listChatConversations.mockResolvedValue([
      { ...conversation, pinnedAt: '2026-09-25T12:00:00.000Z' },
    ]);

    fireEvent.click(screen.getByLabelText('Fixar conversa'));
    await waitFor(() =>
      expect(mocks.updateChatPreferences).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({ pinned: true })
      )
    );

    mocks.listChatConversations.mockResolvedValue([conversation]);
    fireEvent.click(screen.getByLabelText('Desafixar conversa'));
    await waitFor(() =>
      expect(mocks.updateChatPreferences).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({ pinned: false })
      )
    );
  });

  it('lista e restaura conversas arquivadas', async () => {
    const archivedConversation = {
      ...conversation,
      archivedAt: '2026-09-25T10:00:00.000Z',
    };
    mocks.listChatConversations.mockImplementation((_limit: number, archived: boolean) =>
      Promise.resolve(archived ? [archivedConversation] : [conversation])
    );

    render(<ChatWidget currentUser={currentUser} />);
    fireEvent.click(screen.getByLabelText('Abrir chat interno'));
    fireEvent.click(await screen.findByLabelText('Ver conversas arquivadas'));
    expect(await screen.findByText('Maria')).toBeDefined();
    fireEvent.click(screen.getByLabelText('Restaurar conversa').closest('button')!);

    await waitFor(() =>
      expect(mocks.updateChatPreferences).toHaveBeenCalledWith('conversation-1', {
        archived: false,
        mutedUntil: undefined,
      })
    );
  });

  it('expande o campo de digitação e oferece emojis por categoria', async () => {
    await openConversation();
    const composer = screen.getByLabelText('Mensagem do chat') as HTMLTextAreaElement;
    Object.defineProperty(composer, 'scrollHeight', { configurable: true, value: 120 });

    fireEvent.change(composer, { target: { value: 'Linha 1\nLinha 2\nLinha 3' } });
    await waitFor(() => expect(composer.style.height).toBe('120px'));

    fireEvent.click(screen.getByLabelText('Escolher emoji'));
    fireEvent.click(screen.getByLabelText('Adicionar 😃'));
    expect(composer.value).toContain('😃');
  });

  it('permite reagir e atualiza os totais da conversa', async () => {
    mocks.listChatMessageReactions
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { messageId: 'message-1', emoji: '👍', count: 1, reactedByMe: true },
      ]);
    await openConversation();

    fireEvent.click(screen.getByLabelText('Reagir à mensagem'));
    fireEvent.click(screen.getByLabelText('Reagir com 👍'));

    await waitFor(() =>
      expect(mocks.toggleChatMessageReaction).toHaveBeenCalledWith('message-1', '👍')
    );
    expect(await screen.findByText('👍 1')).toBeDefined();
  });

  it('permite selecionar e remover um arquivo antes do envio', async () => {
    await openConversation();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['relatório'], 'relatorio.pdf', { type: 'application/pdf' });

    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText('relatorio.pdf')).toBeDefined();
    fireEvent.click(screen.getByLabelText('Remover relatorio.pdf'));
    expect(screen.queryByText('relatorio.pdf')).toBeNull();
  });

  it('envia uma figurinha e mostra a figurinha na conversa', async () => {
    mocks.sendChatMessage.mockResolvedValue({
      ...message,
      id: 'message-2',
      senderId: currentUser.id,
      body: '[[figurinha:valeu]]',
    });
    await openConversation();
    fireEvent.click(screen.getByLabelText('Escolher emoji'));
    fireEvent.click(screen.getByText('Figurinhas'));
    fireEvent.click(screen.getByLabelText('Enviar figurinha Valeu!'));
    await waitFor(() =>
      expect(mocks.sendChatMessage).toHaveBeenCalledWith(
        'conversation-1',
        '[[figurinha:valeu]]',
        expect.any(String),
        undefined
      )
    );
    expect(await screen.findByLabelText('Figurinha: Valeu!')).toBeDefined();
  });

  it('confirma a exclusão dentro do chat e permite cancelar', async () => {
    mocks.listChatMessages.mockResolvedValue([{ ...message, senderId: currentUser.id }]);
    await openConversation();
    fireEvent.click(screen.getByLabelText('Excluir mensagem'));
    fireEvent.click(screen.getByText('Cancelar'));
    expect(screen.queryByText('Excluir para todos')).toBeNull();
    expect(mocks.deleteChatMessage).not.toHaveBeenCalled();
  });

  it('menciona com @, destaca o nome e avisa a pessoa mencionada', async () => {
    mocks.sendChatMessage.mockResolvedValue({
      ...message,
      id: 'message-9',
      senderId: currentUser.id,
      body: 'Oi @Maria confere?',
    });
    await openConversation();
    const composer = screen.getByLabelText('Mensagem do chat') as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: 'Oi @Ma', selectionStart: 6 } });
    fireEvent.mouseDown(await screen.findByRole('option', { name: /Maria/ }));
    expect(composer.value).toBe('Oi @Maria ');
    fireEvent.change(composer, { target: { value: 'Oi @Maria confere?' } });
    fireEvent.click(screen.getByLabelText('Enviar mensagem'));
    await waitFor(() =>
      expect(mocks.notifyChatMentions).toHaveBeenCalledWith('message-9', ['user-2'])
    );
    expect((await screen.findByText('@Maria')).className).toContain('rounded');
  });

  it('fixa uma mensagem e mostra a faixa no topo', async () => {
    await openConversation();
    mocks.getChatPinnedMessage.mockResolvedValue({
      messageId: 'message-1',
      body: 'Mensagem anterior',
      senderId: 'user-2',
      senderName: 'Maria',
      pinnedByName: 'Ana',
      pinnedAt: '2026-09-23T10:05:00.000Z',
    });
    fireEvent.click(screen.getByLabelText('Fixar mensagem no topo'));
    await waitFor(() =>
      expect(mocks.pinChatMessage).toHaveBeenCalledWith('conversation-1', 'message-1')
    );
    expect(await screen.findByText(/Fixada por Ana/)).toBeDefined();
    fireEvent.click(screen.getAllByLabelText('Desafixar mensagem')[0]);
    await waitFor(() => expect(mocks.pinChatMessage).toHaveBeenCalledWith('conversation-1', null));
  });

  it('mostra o cartão da carga citada com #CAR', async () => {
    mocks.listChatMessages.mockResolvedValue([{ ...message, body: 'Chegou a #CAR-2026-0007' }]);
    mocks.getChatRecordSummary.mockResolvedValue({
      titulo: 'CAR-2026-0007',
      situacao: 'Em carregamento',
      detalhe: 'Agro Silva · 10 t de 35 t',
      rota: '/carregamento_lista?busca=CAR-2026-0007',
    });
    render(<ChatWidget currentUser={currentUser} />);
    fireEvent.click(screen.getByLabelText('Abrir chat interno'));
    fireEvent.click(await screen.findByText('Maria'));
    expect(await screen.findByText('CAR-2026-0007 · Em carregamento')).toBeDefined();
    expect(mocks.getChatRecordSummary).toHaveBeenCalledWith('carregamento', 'CAR-2026-0007');
  });

  it('encaminha uma mensagem para outras conversas', async () => {
    const outra = {
      ...conversation,
      conversationId: 'conversation-2',
      contactId: 'user-3',
      contactName: 'João',
      lastMessageBody: 'Oi',
    };
    mocks.listChatConversations.mockResolvedValue([conversation, outra]);
    mocks.forwardChatMessage.mockResolvedValue({ sent: 1, failed: 0 });
    await openConversation();
    fireEvent.click(screen.getByLabelText('Encaminhar mensagem'));
    const dialog = await screen.findByRole('dialog', { name: 'Encaminhar mensagem' });
    fireEvent.click(within(dialog).getByText('João'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Encaminhar' }));
    await waitFor(() =>
      expect(mocks.forwardChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          body: '[[encaminhada:Maria]]\nMensagem anterior',
          targetConversationIds: ['conversation-2'],
        })
      )
    );
    await waitFor(() =>
      expect(mocks.showSuccess).toHaveBeenCalledWith('Mensagem encaminhada para 1 conversa(s).')
    );
  });

  it('mostra o selo de encaminhada e o player de áudio', async () => {
    mocks.listChatMessages.mockResolvedValue([
      { ...message, body: '[[encaminhada:Ana Souza]]\nCarreta chega 7h' },
      { ...message, id: 'message-audio', body: '🎤 Áudio', createdAt: '2026-09-23T10:01:00.000Z' },
    ]);
    mocks.listChatMessageAttachments.mockResolvedValue([
      {
        id: 'att-1',
        messageId: 'message-audio',
        fileName: 'audio.webm',
        mimeType: 'audio/webm',
        sizeBytes: 1000,
        storagePath: 'x',
        signedUrl: 'https://exemplo/audio.webm',
      },
    ]);
    render(<ChatWidget currentUser={currentUser} />);
    fireEvent.click(screen.getByLabelText('Abrir chat interno'));
    fireEvent.click(await screen.findByText('Maria'));
    expect(await screen.findByText(/Encaminhada · original de/)).toBeDefined();
    expect(screen.getByText('Carreta chega 7h')).toBeDefined();
    expect(await screen.findByLabelText('Ouvir áudio')).toBeDefined();
    expect(screen.queryByText('🎤 Áudio')).toBeNull();
  });
});
