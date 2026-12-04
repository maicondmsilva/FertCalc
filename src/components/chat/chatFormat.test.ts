import { describe, expect, it } from 'vitest';
import type { ChatConversation, ChatMessage } from '../../types/chat.types';
import {
  forwardBody,
  parseForwarded,
  extractRecordRefs,
  filterMentionCandidates,
  mentionQueryAt,
  mentionedUserIds,
  splitRichText,
  buildTimeline,
  dayLabel,
  filterConversations,
  previewText,
  splitLinks,
  statusLabel,
  stickerBody,
  stickerFromBody,
} from './chatFormat';

const agora = new Date(2026, 11, 2, 15, 0);
const msg = (id: string, senderId: string, createdAt: Date): ChatMessage => ({
  id,
  senderId,
  createdAt: createdAt.toISOString(),
  conversationId: 'c',
  organizationId: 'o',
  clientMessageId: id,
  body: id,
});

describe('chatFormat', () => {
  it('rotula os dias como Hoje, Ontem, dia da semana ou data', () => {
    expect(dayLabel(new Date(2026, 11, 2, 8).toISOString(), agora)).toBe('Hoje');
    expect(dayLabel(new Date(2026, 11, 1, 23).toISOString(), agora)).toBe('Ontem');
    expect(dayLabel(new Date(2026, 10, 28, 9).toISOString(), agora)).toBe('Sábado');
    expect(dayLabel(new Date(2026, 9, 5, 9).toISOString(), agora)).toBe('05/10/2026');
  });

  it('separa por dia e agrupa mensagens seguidas da mesma pessoa', () => {
    const itens = buildTimeline(
      [
        msg('a', 'u1', new Date(2026, 11, 1, 10, 0)),
        msg('b', 'u1', new Date(2026, 11, 2, 9, 0)),
        msg('c', 'u1', new Date(2026, 11, 2, 9, 2)),
        msg('d', 'u2', new Date(2026, 11, 2, 9, 3)),
        msg('e', 'u2', new Date(2026, 11, 2, 9, 30)),
      ],
      agora
    );
    expect(itens.map((i) => (i.type === 'day' ? i.label : i.key))).toEqual([
      'Ontem',
      'a',
      'Hoje',
      'b',
      'c',
      'd',
      'e',
    ]);
    const porId = Object.fromEntries(
      itens.flatMap((i) => (i.type === 'message' ? [[i.key, [i.first, i.last]]] : []))
    );
    expect(porId.b).toEqual([true, false]);
    expect(porId.c).toEqual([false, true]);
    expect(porId.e).toEqual([true, true]);
  });

  it('transforma links em partes clicáveis, só http(s) e www', () => {
    expect(splitLinks('veja https://fertcalc.app/x, ok')).toEqual([
      { text: 'veja ' },
      { url: 'https://fertcalc.app/x', text: 'https://fertcalc.app/x' },
      { text: ', ok' },
    ]);
    expect(splitLinks('www.site.com.br')).toEqual([
      { url: 'https://www.site.com.br', text: 'www.site.com.br' },
    ]);
    expect(splitLinks('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
  });

  it('reconhece só figurinhas conhecidas', () => {
    expect(stickerFromBody(stickerBody('valeu'))?.text).toBe('Valeu!');
    expect(stickerFromBody('[[figurinha:inexistente]]')).toBeNull();
    expect(stickerFromBody('texto [[figurinha:valeu]]')).toBeNull();
    expect(previewText(stickerBody('carregado'))).toBe('🚚 Figurinha');
  });

  it('filtra conversas por não lidas, grupos, fixadas e busca', () => {
    const base = { contactRole: 'x', memberCount: 2, unreadCount: 0 } as const;
    const lista = [
      {
        ...base,
        conversationId: '1',
        conversationType: 'direct',
        contactName: 'Ana',
        unreadCount: 2,
      },
      { ...base, conversationId: '2', conversationType: 'group', contactName: 'Logística' },
      {
        ...base,
        conversationId: '3',
        conversationType: 'direct',
        contactName: 'Bruno',
        pinnedAt: 'x',
      },
    ] as ChatConversation[];
    const ids = (r: ChatConversation[]) => r.map((c) => c.conversationId);
    expect(ids(filterConversations(lista, 'nao-lidas'))).toEqual(['1']);
    expect(ids(filterConversations(lista, 'grupos'))).toEqual(['2']);
    expect(ids(filterConversations(lista, 'fixadas'))).toEqual(['3']);
    expect(ids(filterConversations(lista, 'todas', 'log'))).toEqual(['2']);
  });

  it('traduz o status de presença', () => {
    expect(statusLabel('do_not_disturb')).toBe('Não perturbe');
    expect(statusLabel(undefined)).toBe('Disponível');
  });

  it('acha #CAR e #PV citados (sem repetir, até 3)', () => {
    expect(extractRecordRefs('Ver #CAR-2026-0007 e #PV-627859, de novo #car-2026-0007')).toEqual([
      { kind: 'carregamento', numero: 'CAR-2026-0007', token: '#CAR-2026-0007' },
      { kind: 'pedido', numero: '627859', token: '#PV-627859' },
    ]);
    expect(extractRecordRefs('sem nada aqui CAR-2026-0007')).toEqual([]);
  });

  it('destaca @menção de participante, links e registros', () => {
    const membros = { u2: 'Maria Souza', u3: 'Carlos' };
    const partes = splitRichText('Oi @Maria Souza, veja #PV-108 em https://x.com', membros);
    expect(partes.map((p) => p.type)).toEqual([
      'text',
      'mention',
      'text',
      'record',
      'text',
      'link',
    ]);
    expect(splitRichText('@Fulano', membros)).toEqual([{ type: 'text', text: '@Fulano' }]);
    expect(mentionedUserIds('@Carlos e @Maria Souza e @Carlos', membros, 'u3')).toEqual(['u2']);
  });

  it('reconhece o @ sendo digitado e sugere participantes sem acento', () => {
    expect(mentionQueryAt('Oi @ma', 6)).toEqual({ query: 'ma', start: 3 });
    expect(mentionQueryAt('email@ma', 8)).toBeNull();
    const membros = { me: 'Eu', u2: 'Márcia Lima', u3: 'João Mattos' };
    expect(filterMentionCandidates(membros, 'ma', 'me').map((c) => c.id)).toEqual(['u2', 'u3']);
  });

  it('marca a mensagem encaminhada e mantém o autor original ao reencaminhar', () => {
    const body = forwardBody('Ana Souza', 'Carreta chega 7h');
    expect(parseForwarded(body)).toEqual({ from: 'Ana Souza', body: 'Carreta chega 7h' });
    expect(parseForwarded(forwardBody('Carlos', body)).from).toBe('Ana Souza');
    expect(previewText(body)).toBe('↪ Carreta chega 7h');
    expect(previewText(forwardBody('Ana', stickerBody('valeu')))).toBe('↪ 🙏 Figurinha');
    expect(parseForwarded('texto normal')).toEqual({ from: null, body: 'texto normal' });
  });
});
