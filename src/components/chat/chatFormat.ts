import type { ChatConversation, ChatMessage, ChatPresenceStatus } from '../../types/chat.types';

/** Rótulos do status de presença (o banco guarda o código em inglês). */
export const STATUS_LABEL: Record<ChatPresenceStatus, string> = {
  available: 'Disponível',
  busy: 'Ocupado',
  away: 'Ausente',
  do_not_disturb: 'Não perturbe',
};

export const statusLabel = (status?: string | null) =>
  (status && STATUS_LABEL[status as ChatPresenceStatus]) || 'Disponível';

const diaLocal = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

/** "Hoje", "Ontem", dia da semana nesta semana ou a data. */
export function dayLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const dia = diaLocal(date);
  if (dia === diaLocal(now)) return 'Hoje';
  const ontem = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dia === diaLocal(ontem)) return 'Ontem';
  const seteDias = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  if (date >= seteDias) {
    const semana = date.toLocaleDateString('pt-BR', { weekday: 'long' });
    return semana.charAt(0).toUpperCase() + semana.slice(1);
  }
  return date.toLocaleDateString('pt-BR');
}

/** Hora (HH:MM) para a bolha. */
export const timeLabel = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';

/** Horário curto da lista: hora hoje, "Ontem", dia da semana ou dd/mm. */
export function listTimeLabel(iso?: string | null, now = new Date()): string {
  if (!iso) return '';
  const label = dayLabel(iso, now);
  if (label === 'Hoje') return timeLabel(iso);
  if (label === 'Ontem') return label;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(label)) return label.slice(0, 5);
  return label.slice(0, 3);
}

export type TimelineItem =
  | { type: 'day'; key: string; label: string }
  | { type: 'message'; key: string; message: ChatMessage; first: boolean; last: boolean };

const AGRUPAR_MS = 5 * 60 * 1000;

/** Mensagens com separador por dia e agrupadas por remetente (até 5 min entre elas). */
export function buildTimeline(messages: ChatMessage[], now = new Date()): TimelineItem[] {
  const items: TimelineItem[] = [];
  let diaAtual = '';
  messages.forEach((message, index) => {
    const dia = diaLocal(new Date(message.createdAt));
    if (dia !== diaAtual) {
      diaAtual = dia;
      items.push({ type: 'day', key: `dia-${dia}`, label: dayLabel(message.createdAt, now) });
    }
    const anterior = messages[index - 1];
    const proxima = messages[index + 1];
    const junta = (a?: ChatMessage, b?: ChatMessage) =>
      Boolean(
        a &&
        b &&
        a.senderId === b.senderId &&
        diaLocal(new Date(a.createdAt)) === diaLocal(new Date(b.createdAt)) &&
        Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) <= AGRUPAR_MS
      );
    items.push({
      type: 'message',
      key: message.id,
      message,
      first: !junta(anterior, message),
      last: !junta(message, proxima),
    });
  });
  return items;
}

export type TextPart = { text: string } | { url: string; text: string };

const LINK = /\b((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]])/gi;

/** Separa o texto em pedaços e links clicáveis (só http/https). */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let ultimo = 0;
  for (const match of text.matchAll(LINK)) {
    const inicio = match.index ?? 0;
    if (inicio > ultimo) parts.push({ text: text.slice(ultimo, inicio) });
    const bruto = match[0];
    const url = bruto.toLowerCase().startsWith('www.') ? `https://${bruto}` : bruto;
    parts.push({ url, text: bruto });
    ultimo = inicio + bruto.length;
  }
  if (ultimo < text.length) parts.push({ text: text.slice(ultimo) });
  return parts;
}

/** Figurinhas próprias do FertCalc (desenhadas na tela, sem imagens externas). */
export interface ChatSticker {
  id: string;
  emoji: string;
  text: string;
  /** Classes do fundo e do texto. */
  tone: string;
}

export const CHAT_STICKERS: ChatSticker[] = [
  {
    id: 'bom-dia',
    emoji: '☀️',
    text: 'Bom dia!',
    tone: 'from-amber-200 to-orange-300 text-orange-900',
  },
  {
    id: 'boa-tarde',
    emoji: '🌤️',
    text: 'Boa tarde!',
    tone: 'from-sky-200 to-amber-200 text-sky-900',
  },
  {
    id: 'boa-noite',
    emoji: '🌙',
    text: 'Boa noite!',
    tone: 'from-indigo-300 to-violet-400 text-indigo-950',
  },
  {
    id: 'valeu',
    emoji: '🙏',
    text: 'Valeu!',
    tone: 'from-emerald-200 to-teal-300 text-emerald-900',
  },
  {
    id: 'aprovado',
    emoji: '✅',
    text: 'Aprovado!',
    tone: 'from-green-300 to-emerald-400 text-green-950',
  },
  {
    id: 'carregado',
    emoji: '🚚',
    text: 'Carregado!',
    tone: 'from-orange-200 to-amber-300 text-orange-950',
  },
  {
    id: 'a-caminho',
    emoji: '🛣️',
    text: 'Já está a caminho',
    tone: 'from-stone-200 to-stone-300 text-stone-800',
  },
  {
    id: 'pedido-fechado',
    emoji: '🤝',
    text: 'Pedido fechado!',
    tone: 'from-emerald-300 to-lime-300 text-emerald-950',
  },
  {
    id: 'bora-vender',
    emoji: '💰',
    text: 'Bora vender!',
    tone: 'from-yellow-200 to-amber-300 text-amber-900',
  },
  {
    id: 'safra-boa',
    emoji: '🌾',
    text: 'Safra boa!',
    tone: 'from-lime-200 to-yellow-300 text-lime-900',
  },
  {
    id: 'meta-batida',
    emoji: '🎯',
    text: 'Meta batida!',
    tone: 'from-rose-200 to-red-300 text-red-900',
  },
  {
    id: 'parabens',
    emoji: '🎉',
    text: 'Parabéns!',
    tone: 'from-fuchsia-200 to-pink-300 text-fuchsia-900',
  },
  { id: 'urgente', emoji: '⚠️', text: 'Urgente!', tone: 'from-red-300 to-orange-300 text-red-950' },
  {
    id: 'verificando',
    emoji: '🔍',
    text: 'Vou verificar',
    tone: 'from-cyan-200 to-sky-300 text-cyan-900',
  },
  {
    id: 'ok',
    emoji: '👍',
    text: 'Ok, combinado',
    tone: 'from-blue-200 to-indigo-300 text-blue-900',
  },
  {
    id: 'cafe',
    emoji: '☕',
    text: 'Pausa pro café',
    tone: 'from-amber-300 to-yellow-700 text-amber-950',
  },
];

const STICKER_PREFIX = '[[figurinha:';
const STICKER_RE = /^\[\[figurinha:([a-z0-9-]+)\]\]$/;

export const stickerBody = (id: string) => `${STICKER_PREFIX}${id}]]`;

/** Figurinha da mensagem, se o texto for só a marcação de uma figurinha conhecida. */
export function stickerFromBody(body?: string | null): ChatSticker | null {
  const id = body?.trim().match(STICKER_RE)?.[1];
  return id ? (CHAT_STICKERS.find((sticker) => sticker.id === id) ?? null) : null;
}

/** Texto das mensagens que são só um áudio gravado. */
export const VOICE_BODY = '🎤 Áudio';

const FORWARD_RE = /^\[\[encaminhada:([^\]\n]{1,80})\]\]\n?/;

/** Mensagem encaminhada: guarda quem escreveu o original na primeira linha. */
export function forwardBody(originalSender: string, body: string): string {
  const inner = parseForwarded(body);
  const from =
    (inner.from ?? originalSender)
      .replace(/[\]\n]/g, ' ')
      .trim()
      .slice(0, 80) || 'Alguém';
  return `[[encaminhada:${from}]]\n${inner.body}`.slice(0, 4000);
}

/** Separa a marca de encaminhada (de quem era o original) do texto. */
export function parseForwarded(body?: string | null): { from: string | null; body: string } {
  const text = body ?? '';
  const match = text.match(FORWARD_RE);
  return match ? { from: match[1], body: text.slice(match[0].length) } : { from: null, body: text };
}

/** Texto curto para a lista de conversas, avisos e respostas. */
export function previewText(body?: string | null): string {
  if (!body) return '';
  const { from, body: inner } = parseForwarded(body);
  const sticker = stickerFromBody(inner);
  const text = sticker ? `${sticker.emoji} Figurinha` : inner;
  return from ? `↪ ${text}` : text;
}

export type ConversationFilter = 'todas' | 'nao-lidas' | 'grupos' | 'fixadas';

export function filterConversations(
  list: ChatConversation[],
  filter: ConversationFilter,
  search = ''
): ChatConversation[] {
  const termo = search.trim().toLocaleLowerCase('pt-BR');
  return list.filter((item) => {
    if (filter === 'nao-lidas' && item.unreadCount <= 0) return false;
    if (filter === 'grupos' && item.conversationType !== 'group') return false;
    if (filter === 'fixadas' && !item.pinnedAt) return false;
    if (!termo) return true;
    return [item.contactName, item.contactNickname, item.lastMessageBody]
      .filter(Boolean)
      .some((texto) => String(texto).toLocaleLowerCase('pt-BR').includes(termo));
  });
}

/** Rascunho por conversa (só neste navegador). */
const draftKey = (userId: string, conversationId: string) =>
  `fertcalc-chat-draft:${userId}:${conversationId}`;

export function loadDraft(userId: string, conversationId: string): string {
  try {
    return window.localStorage.getItem(draftKey(userId, conversationId)) ?? '';
  } catch {
    return '';
  }
}

export function saveDraft(userId: string, conversationId: string, text: string): void {
  try {
    if (text.trim()) window.localStorage.setItem(draftKey(userId, conversationId), text);
    else window.localStorage.removeItem(draftKey(userId, conversationId));
  } catch {
    // Sem armazenamento (aba anônima): o rascunho só não fica guardado.
  }
}

/** Referências a registros do sistema citadas com # na mensagem. */
export type RecordRef = { kind: 'carregamento' | 'pedido'; numero: string; token: string };

const RECORD_RE = /#(CAR-\d{4}-\d{1,6}|PV-?\d{3,12})\b/gi;

export function extractRecordRefs(body: string, limit = 3): RecordRef[] {
  const refs: RecordRef[] = [];
  const seen = new Set<string>();
  for (const match of body.matchAll(RECORD_RE)) {
    const raw = match[1].toUpperCase();
    const ref: RecordRef = raw.startsWith('CAR-')
      ? { kind: 'carregamento', numero: raw, token: match[0] }
      : { kind: 'pedido', numero: raw.replace(/^PV-?/, ''), token: match[0] };
    const key = `${ref.kind}:${ref.numero}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push(ref);
    if (refs.length >= limit) break;
  }
  return refs;
}

export type RichPart =
  | { type: 'text'; text: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'mention'; text: string; userId: string }
  | { type: 'record'; text: string };

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Texto em pedaços: links, @menções de participantes e #CAR/#PV destacados. */
export function splitRichText(text: string, members: Record<string, string> = {}): RichPart[] {
  const names = Object.entries(members)
    .filter(([, name]) => name?.trim())
    .sort((a, b) => b[1].length - a[1].length);
  const patterns = [
    ...(names.length
      ? [`@(?:${names.map(([, name]) => escapeRe(name.trim())).join('|')})(?![\\p{L}\\d])`]
      : []),
    RECORD_RE.source,
  ];
  const tokenRe = new RegExp(patterns.join('|'), 'giu');
  const parts: RichPart[] = [];
  splitLinks(text).forEach((part) => {
    if ('url' in part) {
      parts.push({ type: 'link', text: part.text, url: part.url });
      return;
    }
    let last = 0;
    for (const match of part.text.matchAll(tokenRe)) {
      const start = match.index ?? 0;
      if (start > last) parts.push({ type: 'text', text: part.text.slice(last, start) });
      const token = match[0];
      if (token.startsWith('@')) {
        const member = names.find(
          ([, name]) =>
            name.trim().toLocaleLowerCase('pt-BR') === token.slice(1).toLocaleLowerCase('pt-BR')
        );
        parts.push(
          member
            ? { type: 'mention', text: token, userId: member[0] }
            : { type: 'text', text: token }
        );
      } else {
        parts.push({ type: 'record', text: token });
      }
      last = start + token.length;
    }
    if (last < part.text.length) parts.push({ type: 'text', text: part.text.slice(last) });
  });
  return parts;
}

/** Ids dos participantes mencionados (@Nome) no texto, sem a própria pessoa. */
export function mentionedUserIds(
  text: string,
  members: Record<string, string>,
  selfId: string
): string[] {
  return [
    ...new Set(
      splitRichText(text, members)
        .filter((part): part is Extract<RichPart, { type: 'mention' }> => part.type === 'mention')
        .map((part) => part.userId)
        .filter((id) => id !== selfId)
    ),
  ];
}

const semAcento = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

/** "@ma" sendo digitado antes do cursor: devolve o termo e onde começa o "@". */
export function mentionQueryAt(
  text: string,
  caret: number
): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const match = before.match(/(^|\s)@([\p{L}\d]*(?: [\p{L}\d]*)?)$/u);
  if (!match) return null;
  return { query: match[2], start: caret - match[2].length - 1 };
}

/** Participantes cujo nome começa (em qualquer palavra) pelo termo digitado. */
export function filterMentionCandidates(
  members: Record<string, string>,
  query: string,
  selfId: string
): Array<{ id: string; name: string }> {
  const termo = semAcento(query.trim());
  return Object.entries(members)
    .filter(([id, name]) => id !== selfId && name?.trim())
    .map(([id, name]) => ({ id, name: name.trim() }))
    .filter(
      ({ name }) =>
        !termo ||
        semAcento(name).startsWith(termo) ||
        semAcento(name)
          .split(/\s+/)
          .some((word) => word.startsWith(termo))
    )
    .slice(0, 6);
}
