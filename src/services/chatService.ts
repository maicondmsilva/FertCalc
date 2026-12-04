import { supabase } from './supabase';
import type {
  ChatContact,
  ChatAttachment,
  ChatConversation,
  ChatGroupMember,
  ChatMessage,
  ChatMessageSearchResult,
  ChatMessageReceipt,
  ChatPresenceStatus,
  ChatProfile,
  ChatReactionSummary,
  ChatTypingEvent,
} from '../types/chat.types';

import { CARREGAMENTO_STATUS_LABEL } from '../utils/carregamentoReport';
import { STATUS_LABEL as PEDIDO_STATUS_LABEL } from '../components/pedidosVenda/pedidosVendaModel';

const CHAT_ATTACHMENT_BUCKET = 'chat-attachments';
const CHAT_ATTACHMENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  // Mensagens de voz (Chrome/Firefox gravam webm/ogg; Safari, mp4).
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/aac',
]);

export async function updateChatPreferences(
  conversationId: string,
  options: { archived?: boolean; mutedUntil?: string | null; pinned?: boolean }
): Promise<void> {
  const { error } = await supabase.rpc('update_chat_preferences', {
    p_conversation_id: conversationId,
    p_archived: options.archived ?? false,
    p_muted_until: options.mutedUntil ?? null,
    ...(options.pinned == null ? {} : { p_pinned: options.pinned }),
  });
  if (error) throw error;
}

export async function deleteChatConversation(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_chat_conversation', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export async function renameGroupChat(conversationId: string, name: string): Promise<void> {
  const { error } = await supabase.rpc('rename_group_chat', {
    p_conversation_id: conversationId,
    p_name: name,
  });
  if (error) throw error;
}

export async function listChatGroupMembers(conversationId: string): Promise<ChatGroupMember[]> {
  const { data, error } = await supabase.rpc('list_chat_group_members', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: row.user_id as string,
    name: row.name as string,
    nickname: row.nickname as string | null,
    role: row.role as string,
    participantRole: row.participant_role as ChatGroupMember['participantRole'],
    canManage: Boolean(row.can_manage),
  }));
}

export async function updateChatGroupMembers(
  conversationId: string,
  memberIds: string[]
): Promise<void> {
  const { error } = await supabase.rpc('update_chat_group_members', {
    p_conversation_id: conversationId,
    p_member_ids: memberIds,
  });
  if (error) throw error;
}

export async function searchChatMessages(
  search: string,
  conversationId?: string,
  limit = 50
): Promise<ChatMessageSearchResult[]> {
  const { data, error } = await supabase.rpc('search_chat_messages', {
    p_search: search,
    p_conversation_id: conversationId ?? null,
    p_limit: limit,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    conversationId: row.conversation_id as string,
    senderId: row.sender_id as string,
    body: row.body as string,
    createdAt: row.created_at as string,
  }));
}

export async function listChatContactStatuses(): Promise<{
  statuses: Record<string, ChatPresenceStatus>;
  avatarUrls: Record<string, string>;
}> {
  const { data, error } = await supabase.rpc('list_chat_contact_statuses');
  if (error) throw error;
  const rows = (data ?? []) as Record<string, unknown>[];
  const statuses = Object.fromEntries(
    rows.map((row) => [row.user_id as string, row.chat_status as ChatPresenceStatus])
  );
  const avatarUrls: Record<string, string> = {};
  await Promise.all(
    rows.map(async (row) => {
      const path = row.avatar_path as string | null;
      if (!path) return;
      const { data: signed } = await supabase.storage
        .from('chat-avatars')
        .createSignedUrl(path, 3600);
      if (signed?.signedUrl) avatarUrls[row.user_id as string] = signed.signedUrl;
    })
  );
  return { statuses, avatarUrls };
}

type ChatMessageRow = {
  id: string;
  conversation_id: string;
  organization_id: string;
  sender_id: string;
  client_message_id: string;
  body: string;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  reply_to_message_id?: string | null;
  reply_preview_body?: string | null;
  reply_preview_sender_name?: string | null;
};

const mapMessage = (row: ChatMessageRow): ChatMessage => ({
  id: row.id,
  conversationId: row.conversation_id,
  organizationId: row.organization_id,
  senderId: row.sender_id,
  clientMessageId: row.client_message_id,
  body: row.body,
  createdAt: row.created_at,
  editedAt: row.edited_at,
  deletedAt: row.deleted_at,
  replyToMessageId: row.reply_to_message_id,
  replyPreviewBody: row.reply_preview_body,
  replyPreviewSenderName: row.reply_preview_sender_name,
});

export type ChatMetricOperation = 'message_send' | 'message_recovery' | 'realtime_connection';

export async function recordChatOperationMetric(
  operation: ChatMetricOperation,
  status: 'success' | 'error',
  durationMs?: number,
  details: Record<string, string | number | boolean | null> = {}
): Promise<void> {
  const { error } = await supabase.rpc('record_chat_operation_metric', {
    p_operation: operation,
    p_status: status,
    p_duration_ms: durationMs == null ? null : Math.max(0, Math.round(durationMs)),
    p_details: details,
  });
  if (error) throw error;
}

const observeChatOperation = (
  operation: ChatMetricOperation,
  status: 'success' | 'error',
  startedAt: number,
  details?: Record<string, string | number | boolean | null>
) => {
  void recordChatOperationMetric(operation, status, Date.now() - startedAt, details).catch(
    (error) => console.error('[Chat] Falha ao registrar métrica operacional:', error)
  );
};

export async function listChatContacts(search = '', limit = 20): Promise<ChatContact[]> {
  const { data, error } = await supabase.rpc('list_chat_contacts', {
    p_search: search || null,
    p_limit: limit,
  });
  if (error) throw error;
  return (data ?? []) as ChatContact[];
}

export async function listChatConversations(
  limit = 50,
  archived = false
): Promise<ChatConversation[]> {
  const { data, error } = await supabase.rpc('list_chat_conversations', {
    p_limit: limit,
    p_archived: archived,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    conversationId: row.conversation_id as string,
    conversationType: (row.conversation_type as 'direct' | 'group') ?? 'direct',
    conversationTitle: row.conversation_title as string | null,
    contactId: row.contact_id as string | null,
    contactName: row.contact_name as string,
    contactNickname: row.contact_nickname as string | null,
    contactRole: row.contact_role as string,
    memberCount: Number(row.member_count ?? 2),
    lastMessageBody: row.last_message_body as string | null,
    lastMessageSenderId: row.last_message_sender_id as string | null,
    lastMessageAt: row.last_message_at as string | null,
    unreadCount: Number(row.unread_count ?? 0),
    mutedUntil: row.muted_until as string | null,
    archivedAt: row.archived_at as string | null,
    pinnedAt: row.pinned_at as string | null,
  }));
}

export async function createGroupChat(name: string, memberIds: string[]): Promise<string> {
  const { data, error } = await supabase.rpc('create_group_chat', {
    p_name: name,
    p_member_ids: memberIds,
  });
  if (error) throw error;
  return data as string;
}

export async function getChatMessageReceipts(
  conversationId: string
): Promise<ChatMessageReceipt[]> {
  const { data, error } = await supabase.rpc('get_chat_message_receipts', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    messageId: row.message_id as string,
    readByCount: Number(row.read_by_count ?? 0),
    recipientCount: Number(row.recipient_count ?? 0),
    fullyRead: Boolean(row.fully_read),
  }));
}

export async function listChatMessageReactions(
  conversationId: string
): Promise<ChatReactionSummary[]> {
  const { data, error } = await supabase.rpc('list_chat_message_reactions', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    messageId: row.message_id as string,
    emoji: row.emoji as string,
    count: Number(row.reaction_count ?? 0),
    reactedByMe: Boolean(row.reacted_by_me),
  }));
}

export async function listChatMessageAttachments(
  conversationId: string
): Promise<ChatAttachment[]> {
  const { data, error } = await supabase.rpc('list_chat_message_attachments', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  return Promise.all(
    ((data ?? []) as Record<string, unknown>[]).map(async (row) => {
      const storagePath = row.storage_path as string;
      const { data: signed } = await supabase.storage
        .from(CHAT_ATTACHMENT_BUCKET)
        .createSignedUrl(storagePath, 3600);
      return {
        id: row.id as string,
        messageId: row.message_id as string,
        fileName: row.file_name as string,
        mimeType: row.mime_type as string,
        sizeBytes: Number(row.size_bytes),
        storagePath,
        signedUrl: signed?.signedUrl ?? null,
      };
    })
  );
}

export function validateChatAttachmentFiles(files: File[]): void {
  if (files.length < 1 || files.length > 5) throw new Error('Selecione de 1 a 5 arquivos.');
  for (const file of files) {
    if (file.size < 1 || file.size > 20 * 1024 * 1024)
      throw new Error(`${file.name}: o limite é 20 MB.`);
    if (!CHAT_ATTACHMENT_TYPES.has(file.type))
      throw new Error(`${file.name}: tipo de arquivo não permitido.`);
  }
}

export async function sendChatMessageWithAttachments(input: {
  conversationId: string;
  organizationId: string;
  userId: string;
  body: string;
  clientMessageId: string;
  files: File[];
  replyToMessageId?: string | null;
}): Promise<ChatMessage> {
  validateChatAttachmentFiles(input.files);
  const uploadedPaths: string[] = [];
  try {
    const attachments = [];
    for (const file of input.files) {
      const extension = file.name.includes('.')
        ? `.${file.name.split('.').pop()!.toLowerCase()}`
        : '';
      const storagePath = `${input.organizationId}/${input.conversationId}/${input.userId}/${crypto.randomUUID()}${extension}`;
      const { error } = await supabase.storage
        .from(CHAT_ATTACHMENT_BUCKET)
        .upload(storagePath, file, {
          upsert: false,
          contentType: file.type,
        });
      if (error) throw error;
      uploadedPaths.push(storagePath);
      attachments.push({
        storage_path: storagePath,
        file_name: file.name.slice(0, 255),
        mime_type: file.type,
        size_bytes: file.size,
      });
    }
    const { data, error } = await supabase.rpc(
      input.replyToMessageId
        ? 'send_chat_reply_with_attachments'
        : 'send_chat_message_with_attachments',
      {
        p_conversation_id: input.conversationId,
        p_body: input.body,
        p_client_message_id: input.clientMessageId,
        p_attachments: attachments,
        ...(input.replyToMessageId ? { p_reply_to_message_id: input.replyToMessageId } : {}),
      }
    );
    if (error) throw error;
    return mapMessage(data as ChatMessageRow);
  } catch (error) {
    if (uploadedPaths.length) {
      await supabase.storage.from(CHAT_ATTACHMENT_BUCKET).remove(uploadedPaths);
    }
    throw error;
  }
}

/**
 * Encaminha uma mensagem para outras conversas. Os anexos são copiados para a
 * pasta da conversa de destino (quem está lá precisa conseguir abrir) e a
 * mensagem é enviada pelas mesmas funções do banco que validam o acesso.
 */
export async function forwardChatMessage(input: {
  body: string;
  attachments: Pick<ChatAttachment, 'storagePath' | 'fileName' | 'mimeType' | 'sizeBytes'>[];
  targetConversationIds: string[];
  organizationId: string;
  userId: string;
}): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (const conversationId of input.targetConversationIds) {
    const copiedPaths: string[] = [];
    try {
      const attachments = [];
      for (const attachment of input.attachments) {
        const extension = attachment.storagePath.includes('.')
          ? `.${attachment.storagePath.split('.').pop()}`
          : '';
        const target = `${input.organizationId}/${conversationId}/${input.userId}/${crypto.randomUUID()}${extension}`;
        const { error } = await supabase.storage
          .from(CHAT_ATTACHMENT_BUCKET)
          .copy(attachment.storagePath, target);
        if (error) throw error;
        copiedPaths.push(target);
        attachments.push({
          storage_path: target,
          file_name: attachment.fileName,
          mime_type: attachment.mimeType,
          size_bytes: attachment.sizeBytes,
        });
      }
      const { error } = attachments.length
        ? await supabase.rpc('send_chat_message_with_attachments', {
            p_conversation_id: conversationId,
            p_body: input.body,
            p_client_message_id: crypto.randomUUID(),
            p_attachments: attachments,
          })
        : await supabase.rpc('send_chat_message', {
            p_conversation_id: conversationId,
            p_body: input.body,
            p_client_message_id: crypto.randomUUID(),
          });
      if (error) throw error;
      sent += 1;
    } catch (error) {
      console.error('[Chat] Falha ao encaminhar:', error);
      if (copiedPaths.length) {
        await supabase.storage.from(CHAT_ATTACHMENT_BUCKET).remove(copiedPaths);
      }
      failed += 1;
    }
  }
  return { sent, failed };
}

export async function toggleChatMessageReaction(
  messageId: string,
  emoji: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc('toggle_chat_message_reaction', {
    p_message_id: messageId,
    p_emoji: emoji,
  });
  if (error) throw error;
  return Boolean(data);
}

export async function getChatProfile(userId: string): Promise<ChatProfile | null> {
  const { data, error } = await supabase.rpc('get_chat_profile', { p_user_id: userId });
  if (error) throw error;
  const row = (data?.[0] ?? null) as Record<string, unknown> | null;
  if (!row) return null;
  const avatarPath = row.avatar_path as string | null;
  const avatarUrl = avatarPath
    ? (await supabase.storage.from('chat-avatars').createSignedUrl(avatarPath, 3600)).data
        ?.signedUrl
    : null;
  return {
    id: row.id as string,
    name: row.name as string,
    nickname: row.nickname as string | null,
    email: row.email as string,
    phone: row.phone as string | null,
    jobTitle: row.job_title as string | null,
    role: row.role as string,
    chatStatus: row.chat_status as ChatPresenceStatus,
    chatStatusMessage: row.chat_status_message as string | null,
    avatarPath,
    avatarUrl,
  };
}

export async function uploadOwnChatAvatar(userId: string, file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) throw new Error('A foto deve possuir no máximo 2 MB.');
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Use uma imagem PNG, JPG ou WEBP.');
  }
  const path = `${userId}/avatar.${extension}`;
  const { error: uploadError } = await supabase.storage.from('chat-avatars').upload(path, file, {
    upsert: true,
    contentType: file.type,
  });
  if (uploadError) throw uploadError;
  const { error } = await supabase.rpc('set_own_chat_avatar', { p_avatar_path: path });
  if (error) throw error;
  const { data } = await supabase.storage.from('chat-avatars').createSignedUrl(path, 3600);
  if (!data?.signedUrl) throw new Error('Não foi possível carregar a foto enviada.');
  return data.signedUrl;
}

export async function updateOwnChatProfile(input: {
  phone?: string | null;
  jobTitle?: string | null;
  status: ChatPresenceStatus;
  statusMessage?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc('update_own_chat_profile', {
    p_phone: input.phone ?? null,
    p_job_title: input.jobTitle ?? null,
    p_chat_status: input.status,
    p_chat_status_message: input.statusMessage ?? null,
  });
  if (error) throw error;
}

export function subscribeToChatPresence(
  organizationId: string,
  userId: string,
  callback: (onlineUserIds: Set<string>) => void,
  onStatus?: (status: string) => void
) {
  const channel = supabase.channel(`chat-presence:${organizationId}`, {
    config: { private: true, presence: { key: userId } },
  });
  channel.on('presence', { event: 'sync' }, () => {
    const onlineIds = new Set<string>();
    Object.entries(channel.presenceState()).forEach(([presenceKey, presences]) => {
      presences.forEach((presence) => {
        const publishedUserId = (presence as { user_id?: unknown }).user_id;
        if (typeof publishedUserId === 'string' && publishedUserId) onlineIds.add(publishedUserId);
      });
      if (presenceKey) onlineIds.add(presenceKey);
    });
    callback(onlineIds);
  });
  channel.subscribe(async (status) => {
    onStatus?.(status);
    if (status === 'SUBSCRIBED') {
      const trackStatus = await channel.track({
        user_id: userId,
        online_at: new Date().toISOString(),
      });
      if (trackStatus !== 'ok') onStatus?.('TRACK_ERROR');
    }
  });
  return () => {
    void channel.untrack();
    void supabase.removeChannel(channel);
  };
}

/** "Digitando" só entre quem participa da conversa (canal por conversa). */
export function subscribeToChatTyping(
  conversationId: string,
  currentUserId: string,
  callback: (event: ChatTypingEvent) => void
) {
  let subscribed = false;
  const channel = supabase.channel(`chat-typing:${conversationId}`, {
    config: { private: true },
  });
  channel
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      const event = payload as Partial<ChatTypingEvent>;
      if (
        event.conversationId === conversationId &&
        typeof event.userId === 'string' &&
        event.userId !== currentUserId &&
        typeof event.isTyping === 'boolean'
      ) {
        callback(event as ChatTypingEvent);
      }
    })
    .subscribe((status) => {
      subscribed = status === 'SUBSCRIBED';
    });

  return {
    sendTyping: async (targetConversationId: string, isTyping: boolean) => {
      if (!subscribed || targetConversationId !== conversationId) return 'not_subscribed';
      return channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { conversationId, userId: currentUserId, isTyping },
      });
    },
    unsubscribe: () => void supabase.removeChannel(channel),
  };
}

export interface ChatPinnedMessage {
  messageId: string;
  body: string;
  senderId: string;
  senderName: string | null;
  pinnedByName: string | null;
  pinnedAt: string | null;
}

/** Fixa (ou, com null, desafixa) uma mensagem no topo da conversa. */
export async function pinChatMessage(
  conversationId: string,
  messageId: string | null
): Promise<void> {
  const { error } = await supabase.rpc('pin_chat_message', {
    p_conversation_id: conversationId,
    p_message_id: messageId,
  });
  if (error) throw error;
}

export async function getChatPinnedMessage(
  conversationId: string
): Promise<ChatPinnedMessage | null> {
  const { data, error } = await supabase.rpc('get_chat_pinned_message', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  const row = ((data ?? []) as Record<string, unknown>[])[0];
  if (!row) return null;
  return {
    messageId: row.message_id as string,
    body: row.body as string,
    senderId: row.sender_id as string,
    senderName: (row.sender_name as string) || null,
    pinnedByName: (row.pinned_by_name as string) || null,
    pinnedAt: (row.pinned_at as string) || null,
  };
}

/** Avisa no sino quem foi mencionado (@) na mensagem que acabou de ser enviada. */
export async function notifyChatMentions(messageId: string, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  const { error } = await supabase.rpc('notify_chat_mentions', {
    p_message_id: messageId,
    p_user_ids: userIds.slice(0, 20),
  });
  if (error) throw error;
}

/** Linha alterada (nova ou, na exclusão, a antiga) de um evento do tempo real. */
const changedRow = (payload: { new?: unknown; old?: unknown }) =>
  ((payload.new && Object.keys(payload.new as object).length ? payload.new : payload.old) ??
    {}) as Record<string, unknown>;

export function subscribeToChatReads(callback: (conversationId?: string) => void) {
  const channel = supabase
    .channel('chat-read-receipts')
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'chat_participants' },
      (payload) => callback(changedRow(payload).conversation_id as string | undefined)
    )
    .subscribe();
  return () => void supabase.removeChannel(channel);
}

export function subscribeToChatReactions(callback: (messageId?: string) => void) {
  const channel = supabase
    .channel('chat-message-reactions')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_message_reactions' },
      (payload) => callback(changedRow(payload).message_id as string | undefined)
    )
    .subscribe();
  return () => void supabase.removeChannel(channel);
}

export function subscribeToChatAttachments(callback: (messageId?: string) => void) {
  const channel = supabase
    .channel('chat-message-attachments')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_message_attachments' },
      (payload) => callback(changedRow(payload).message_id as string | undefined)
    )
    .subscribe();
  return () => void supabase.removeChannel(channel);
}

export async function getOrCreateDirectChat(targetUserId: string): Promise<string> {
  const { data, error } = await supabase.rpc('get_or_create_direct_chat', {
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
  return data as string;
}

export async function listChatMessages(
  conversationId: string,
  cursor?: { createdAt: string; id: string },
  limit = 50
): Promise<ChatMessage[]> {
  const { data, error } = await supabase.rpc('get_chat_messages', {
    p_conversation_id: conversationId,
    p_before_created_at: cursor?.createdAt ?? null,
    p_before_id: cursor?.id ?? null,
    p_limit: limit,
  });
  if (error) throw error;
  return ((data ?? []) as ChatMessageRow[]).map(mapMessage);
}

export async function listChatMessagesAfter(
  conversationId: string,
  cursor: { createdAt: string; id: string },
  limit = 100
): Promise<ChatMessage[]> {
  const { data, error } = await supabase.rpc('get_chat_messages_after', {
    p_conversation_id: conversationId,
    p_after_created_at: cursor.createdAt,
    p_after_id: cursor.id,
    p_limit: limit,
  });
  if (error) throw error;
  return ((data ?? []) as ChatMessageRow[]).map(mapMessage);
}

export async function sendChatMessage(
  conversationId: string,
  body: string,
  clientMessageId: string,
  replyToMessageId?: string | null
): Promise<ChatMessage> {
  const startedAt = Date.now();
  try {
    const { data, error } = await supabase.rpc(
      replyToMessageId ? 'send_chat_reply' : 'send_chat_message',
      {
        p_conversation_id: conversationId,
        p_body: body,
        p_client_message_id: clientMessageId,
        ...(replyToMessageId ? { p_reply_to_message_id: replyToMessageId } : {}),
      }
    );
    if (error) throw error;
    observeChatOperation('message_send', 'success', startedAt);
    return mapMessage(data as ChatMessageRow);
  } catch (error) {
    observeChatOperation('message_send', 'error', startedAt, {
      code: typeof error === 'object' && error && 'code' in error ? String(error.code) : 'unknown',
    });
    throw error;
  }
}

export async function editChatMessage(messageId: string, body: string): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('edit_chat_message', {
    p_message_id: messageId,
    p_body: body,
  });
  if (error) throw error;
  return mapMessage(data as ChatMessageRow);
}

export async function deleteChatMessage(messageId: string): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('delete_chat_message', {
    p_message_id: messageId,
  });
  if (error) throw error;
  return mapMessage(data as ChatMessageRow);
}

export async function markChatRead(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_chat_read', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export function subscribeToChatMessages(
  userId: string,
  callback: (message: ChatMessage) => void,
  onStatus?: (status: string) => void
) {
  let intentionallyClosed = false;
  const channel = supabase
    .channel(`chat-messages:${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_messages' },
      (payload) => callback(mapMessage(payload.new as ChatMessageRow))
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'chat_messages' },
      (payload) => callback(mapMessage(payload.new as ChatMessageRow))
    )
    .subscribe((status) => {
      if (status === 'CLOSED' && intentionallyClosed) return;
      onStatus?.(status);
    });

  return () => {
    intentionallyClosed = true;
    void supabase.removeChannel(channel);
  };
}

export interface ChatRecordSummary {
  titulo: string;
  situacao: string;
  detalhe: string;
  rota: string;
}

const recordTons = (valor: unknown) =>
  `${(Number(valor) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} t`;

/** Resumo de uma carga ou pedido citado no chat (respeita o acesso de quem vê). */
export async function getChatRecordSummary(
  kind: 'carregamento' | 'pedido',
  numero: string
): Promise<ChatRecordSummary | null> {
  if (kind === 'carregamento') {
    const { data, error } = await supabase
      .from('carregamentos')
      .select(
        `numero_carregamento, status, quantidade_total, quantidade_carregada, cliente_nome,
         pedidos_venda!carregamentos_pedido_venda_id_fkey(cliente_nome_novo, cidade_entrega, estado_entrega)`
      )
      .eq('numero_carregamento', numero)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as Record<string, unknown>;
    const pedido = (row.pedidos_venda ?? {}) as Record<string, unknown>;
    const cliente = (pedido.cliente_nome_novo as string) || (row.cliente_nome as string) || '';
    const destino = [pedido.cidade_entrega, pedido.estado_entrega].filter(Boolean).join('/');
    return {
      titulo: String(row.numero_carregamento),
      situacao:
        CARREGAMENTO_STATUS_LABEL[row.status as keyof typeof CARREGAMENTO_STATUS_LABEL] ??
        String(row.status ?? ''),
      detalhe: [
        cliente,
        `${recordTons(row.quantidade_carregada)} de ${recordTons(row.quantidade_total)}`,
        destino,
      ]
        .filter(Boolean)
        .join(' · '),
      rota: `/carregamento_lista?busca=${encodeURIComponent(String(row.numero_carregamento))}`,
    };
  }
  const { data, error } = await supabase
    .from('pedidos_venda')
    .select('numero_pedido, status, cliente_nome_novo, saldo_disponivel, quantidade_real')
    .eq('numero_pedido', numero)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    titulo: `Pedido ${row.numero_pedido}`,
    situacao:
      PEDIDO_STATUS_LABEL[row.status as keyof typeof PEDIDO_STATUS_LABEL] ??
      String(row.status ?? ''),
    detalhe: [row.cliente_nome_novo as string, `saldo ${recordTons(row.saldo_disponivel)}`]
      .filter(Boolean)
      .join(' · '),
    rota: `/pedidos_venda?busca=${encodeURIComponent(String(row.numero_pedido))}`,
  };
}
