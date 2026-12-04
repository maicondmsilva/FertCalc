import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCheck,
  Download,
  Check,
  ChevronDown,
  FileText,
  Loader2,
  Forward,
  Maximize2,
  Mic,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Settings,
  Smile,
  SmilePlus,
  Sticker,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { User } from '../../types';
import type {
  ChatContact,
  ChatAttachment,
  ChatConversation,
  ChatGroupMember,
  ChatMessage,
  ChatMessageReceipt,
  ChatMessageSearchResult,
  ChatPresenceStatus,
  ChatProfile,
  ChatReactionSummary,
} from '../../types/chat.types';
import {
  createGroupChat,
  deleteChatConversation,
  deleteChatMessage,
  forwardChatMessage,
  editChatMessage,
  getChatMessageReceipts,
  getChatPinnedMessage,
  notifyChatMentions,
  pinChatMessage,
  type ChatPinnedMessage,
  getChatProfile,
  getOrCreateDirectChat,
  listChatContacts,
  listChatContactStatuses,
  listChatConversations,
  listChatGroupMembers,
  listChatMessages,
  listChatMessagesAfter,
  listChatMessageReactions,
  listChatMessageAttachments,
  searchChatMessages,
  markChatRead,
  recordChatOperationMetric,
  renameGroupChat,
  sendChatMessage,
  sendChatMessageWithAttachments,
  subscribeToChatAttachments,
  subscribeToChatPresence,
  subscribeToChatReads,
  subscribeToChatMessages,
  subscribeToChatReactions,
  subscribeToChatTyping,
  toggleChatMessageReaction,
  updateOwnChatProfile,
  updateChatGroupMembers,
  updateChatPreferences,
  uploadOwnChatAvatar,
  validateChatAttachmentFiles,
} from '../../services/chatService';
import { useToast } from '../Toast';
import ChatEmojiPicker from './ChatEmojiPicker';
import ChatRecordCard from './ChatRecordCard';
import ChatAudioPlayer from './ChatAudioPlayer';
import {
  MAX_VOICE_SECONDS,
  formatDuration,
  useVoiceRecorder,
  voiceRecordingSupported,
} from './useVoiceRecorder';
import { navigateInsideApp } from '../notifications/NotificationCard';
import {
  CHAT_STICKERS,
  buildTimeline,
  filterConversations,
  forwardBody,
  parseForwarded,
  VOICE_BODY,
  filterMentionCandidates,
  extractRecordRefs,
  mentionQueryAt,
  mentionedUserIds,
  splitRichText,
  listTimeLabel,
  loadDraft,
  previewText,
  saveDraft,
  splitLinks,
  statusLabel,
  stickerBody,
  stickerFromBody,
  timeLabel,
  type ConversationFilter,
} from './chatFormat';

interface ChatWidgetProps {
  currentUser: User;
}

const formatChatTime = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(value))
    : '';

const formatFileSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const mergeMessages = (current: ChatMessage[], incoming: ChatMessage[]) => {
  const byId = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort(
    (first, second) =>
      first.createdAt.localeCompare(second.createdAt) || first.id.localeCompare(second.id)
  );
};

const EMOJI_CATEGORIES = {
  recentes: [] as string[],
  rostos: [
    '😀',
    '😃',
    '😄',
    '😁',
    '😂',
    '🤣',
    '😊',
    '😍',
    '🤩',
    '😎',
    '🤔',
    '😮',
    '😢',
    '😭',
    '😡',
    '🥳',
    '😅',
    '😉',
    '🙃',
    '😴',
    '🤗',
    '🤯',
    '😬',
    '🙄',
  ],
  gestos: [
    '👍',
    '👎',
    '👏',
    '🙏',
    '💪',
    '🤝',
    '👌',
    '✌️',
    '🫶',
    '👋',
    '👉',
    '✅',
    '❌',
    '🤞',
    '🙌',
    '👀',
  ],
  trabalho: [
    '📦',
    '🚚',
    '💰',
    '📊',
    '📈',
    '📅',
    '📌',
    '💡',
    '⚠️',
    '🎯',
    '🔔',
    '✉️',
    '📝',
    '📎',
    '🧾',
    '⏰',
  ],
  natureza: [
    '🌱',
    '🌿',
    '🌾',
    '🌽',
    '🌻',
    '☘️',
    '🌧️',
    '☀️',
    '💧',
    '🌎',
    '🐄',
    '🚜',
    '🍃',
    '🌳',
    '⛅',
    '🌈',
  ],
  celebracao: [
    '🎉',
    '🎊',
    '🏆',
    '🌟',
    '❤️',
    '💚',
    '🔥',
    '💯',
    '🎁',
    '🥂',
    '🥳',
    '👑',
    '🎯',
    '🚀',
    '✨',
    '🍾',
  ],
} as const;

type EmojiCategory = keyof typeof EMOJI_CATEGORIES;
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '✅'];

/** Toque curto de mensagem nova (sem arquivo de áudio). */
function playChatSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const context = new AudioCtx();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, context.currentTime);
    oscillator.frequency.setValueAtTime(1175, context.currentTime + 0.09);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.25);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.26);
    oscillator.onended = () => void context.close();
  } catch {
    // Sem áudio liberado pelo navegador: segue sem som.
  }
}

export default function ChatWidget({ currentUser }: ChatWidgetProps) {
  const { showError, showSuccess } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [showContacts, setShowContacts] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [groupSettingsName, setGroupSettingsName] = useState('');
  const [groupSettingsMembers, setGroupSettingsMembers] = useState<ChatGroupMember[]>([]);
  const [groupSettingsContacts, setGroupSettingsContacts] = useState<ChatContact[]>([]);
  const [groupSettingsSelectedIds, setGroupSettingsSelectedIds] = useState<string[]>([]);
  const [loadingGroupSettings, setLoadingGroupSettings] = useState(false);
  const [savingGroupSettings, setSavingGroupSettings] = useState(false);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [search, setSearch] = useState('');
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [messageSearchResults, setMessageSearchResults] = useState<ChatMessageSearchResult[]>([]);
  const [searchingMessages, setSearchingMessages] = useState(false);
  const [selected, setSelected] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [messageActionId, setMessageActionId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingUserIds, setTypingUserIds] = useState<Set<string>>(new Set());
  const [contactStatuses, setContactStatuses] = useState<Record<string, ChatPresenceStatus>>({});
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});
  const [showEmojis, setShowEmojis] = useState(false);
  const [emojiCategory, setEmojiCategory] = useState<EmojiCategory>('rostos');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem('fertcalc-chat-recent-emojis') ?? '[]');
    } catch {
      return [];
    }
  });
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState<string | null>(null);
  const [reactions, setReactions] = useState<Record<string, ChatReactionSummary[]>>({});
  const [attachments, setAttachments] = useState<Record<string, ChatAttachment[]>>({});
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [draggingFile, setDraggingFile] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [confirmConversationDeletion, setConfirmConversationDeletion] = useState(false);
  const [deletingConversation, setDeletingConversation] = useState(false);
  const [receipts, setReceipts] = useState<Record<string, ChatMessageReceipt>>({});
  const [profile, setProfile] = useState<ChatProfile | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [ownStatus, setOwnStatus] = useState<ChatPresenceStatus>('available');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'recovering'>(
    'connecting'
  );
  const sendingRef = useRef(false);
  const recoveringRef = useRef(false);
  const isOpenRef = useRef(false);
  const selectedRef = useRef<ChatConversation | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingControllerRef = useRef<ReturnType<typeof subscribeToChatTyping> | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);
  const lastTypingBroadcastRef = useRef(0);
  const remoteTypingTimersRef = useRef<Map<string, number>>(new Map());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const keepScrollFromBottomRef = useRef<number | null>(null);
  const conversationsRef = useRef<ChatConversation[]>([]);
  const ownStatusRef = useRef<ChatPresenceStatus>('available');
  const [expanded, setExpanded] = useState(false);
  const [listFilter, setListFilter] = useState<ConversationFilter>('todas');
  const [listSearch, setListSearch] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [newBelow, setNewBelow] = useState(0);
  const [confirmDeleteMessageId, setConfirmDeleteMessageId] = useState<string | null>(null);
  const [emojiTab, setEmojiTab] = useState<'emojis' | 'figurinhas'>('emojis');
  const [showAllEmojis, setShowAllEmojis] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [pinned, setPinned] = useState<ChatPinnedMessage | null>(null);
  const [mention, setMention] = useState<{ query: string; start: number; index: number } | null>(
    null
  );
  const [globalResults, setGlobalResults] = useState<ChatMessageSearchResult[]>([]);
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null);
  const [forwardTargets, setForwardTargets] = useState<string[]>([]);
  const [forwardSearch, setForwardSearch] = useState('');
  const [sendingForward, setSendingForward] = useState(false);
  const [canRecordVoice] = useState(voiceRecordingSupported);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [notificationPermission, setNotificationPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  const unreadCount = useMemo(
    () =>
      conversations.reduce(
        (total, item) =>
          total +
          (item.mutedUntil && new Date(item.mutedUntil).getTime() > Date.now()
            ? 0
            : item.unreadCount),
        0
      ),
    [conversations]
  );

  const isMuted = (conversation: ChatConversation) =>
    Boolean(conversation.mutedUntil && new Date(conversation.mutedUntil).getTime() > Date.now());

  const avatarRing = (userId?: string | null) => {
    const status = userId ? contactStatuses[userId] : undefined;
    if (status === 'do_not_disturb' || status === 'busy') return 'ring-2 ring-red-500';
    if (status === 'away') return 'ring-2 ring-amber-400';
    if (userId && onlineUserIds.has(userId)) return 'ring-2 ring-emerald-500';
    return 'ring-2 ring-stone-300';
  };

  const refreshConversations = useCallback(async () => {
    try {
      const rows = await listChatConversations(50, showArchived);
      setConversations(rows);
      setSelected((current) => {
        if (!current) return current;
        return rows.find((item) => item.conversationId === current.conversationId) ?? current;
      });
    } catch (error) {
      console.error('[Chat] Falha ao carregar conversas:', error);
    } finally {
      setLoadingList(false);
    }
  }, [showArchived]);

  const handleToggleMute = async (conversation: ChatConversation) => {
    try {
      const mutedUntil = isMuted(conversation)
        ? null
        : new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
      await updateChatPreferences(conversation.conversationId, {
        archived: Boolean(conversation.archivedAt),
        mutedUntil,
      });
      setSelected((current) =>
        current?.conversationId === conversation.conversationId
          ? { ...current, mutedUntil }
          : current
      );
      await refreshConversations();
    } catch {
      showError('Não foi possível atualizar o silenciamento desta conversa.');
    }
  };

  const handleTogglePin = async (conversation: ChatConversation) => {
    try {
      const pinned = !conversation.pinnedAt;
      await updateChatPreferences(conversation.conversationId, {
        archived: Boolean(conversation.archivedAt),
        mutedUntil: conversation.mutedUntil,
        pinned,
      });
      setSelected((current) =>
        current?.conversationId === conversation.conversationId
          ? { ...current, pinnedAt: pinned ? new Date().toISOString() : null }
          : current
      );
      await refreshConversations();
    } catch {
      showError('Não foi possível atualizar a fixação desta conversa.');
    }
  };

  const handleArchiveConversation = async (conversation: ChatConversation) => {
    try {
      await updateChatPreferences(conversation.conversationId, {
        archived: true,
        mutedUntil: conversation.mutedUntil,
      });
      setSelected(null);
      selectedRef.current = null;
      await refreshConversations();
    } catch {
      showError('Não foi possível arquivar esta conversa.');
    }
  };

  const handleRestoreConversation = async (conversation: ChatConversation) => {
    try {
      await updateChatPreferences(conversation.conversationId, {
        archived: false,
        mutedUntil: conversation.mutedUntil,
      });
      await refreshConversations();
    } catch {
      showError('Não foi possível restaurar esta conversa.');
    }
  };

  const closeChat = useCallback(() => {
    setIsOpen(false);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  }, []);

  const reconcileSelectedConversation = useCallback(async () => {
    const conversation = selectedRef.current;
    const latestKnown = messagesRef.current.at(-1);
    if (!conversation || !latestKnown || recoveringRef.current) return;

    recoveringRef.current = true;
    setRealtimeStatus('recovering');
    const startedAt = Date.now();
    try {
      let cursor = { createdAt: latestKnown.createdAt, id: latestKnown.id };
      const recovered: ChatMessage[] = [];

      for (let page = 0; page < 10; page += 1) {
        const rows = await listChatMessagesAfter(conversation.conversationId, cursor, 100);
        recovered.push(...rows);
        if (rows.length < 100) break;
        const last = rows.at(-1);
        if (!last) break;
        cursor = { createdAt: last.createdAt, id: last.id };
      }

      if (recovered.length > 0) {
        setMessages((current) => mergeMessages(current, recovered));
        if (isOpenRef.current) await markChatRead(conversation.conversationId);
      }
      await refreshConversations();
      setRealtimeStatus('connected');
      void recordChatOperationMetric('message_recovery', 'success', Date.now() - startedAt, {
        recovered_count: recovered.length,
      }).catch((metricError) =>
        console.error('[Chat] Falha ao registrar métrica de recuperação:', metricError)
      );
    } catch (error) {
      console.error('[Chat] Falha ao reconciliar mensagens:', error);
      setRealtimeStatus('recovering');
      void recordChatOperationMetric('message_recovery', 'error', Date.now() - startedAt).catch(
        (metricError) =>
          console.error('[Chat] Falha ao registrar métrica de recuperação:', metricError)
      );
    } finally {
      recoveringRef.current = false;
    }
  }, [refreshConversations]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) window.setTimeout(() => panelRef.current?.focus(), 0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeChat();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [closeChat, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: Event) => {
      if (window.innerWidth < 640) return;
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) closeChat();
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [closeChat, isOpen]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  useEffect(() => {
    ownStatusRef.current = ownStatus;
  }, [ownStatus]);

  // Os links assinados de anexos e fotos valem 1 hora: renova enquanto a conversa está aberta.
  useEffect(() => {
    if (!isOpen || !selected) return;
    const conversationId = selected.conversationId;
    const timer = window.setInterval(
      () => {
        void refreshAttachments(conversationId);
      },
      45 * 60 * 1000
    );
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selected?.conversationId]);

  useEffect(() => {
    if (!currentUser.organizationId) return;
    return subscribeToChatPresence(
      currentUser.organizationId,
      currentUser.id,
      setOnlineUserIds,
      (status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'TRACK_ERROR') {
          setOnlineUserIds(new Set());
        }
      }
    );
  }, [currentUser.id, currentUser.organizationId]);

  // "Digitando" por conversa: só quem participa dela recebe.
  const selectedConversationId = selected?.conversationId;
  useEffect(() => {
    if (!selectedConversationId) return;
    const controller = subscribeToChatTyping(selectedConversationId, currentUser.id, (event) => {
      if (event.conversationId !== selectedRef.current?.conversationId) return;
      const existingTimer = remoteTypingTimersRef.current.get(event.userId);
      if (existingTimer) window.clearTimeout(existingTimer);
      setTypingUserIds((current) => {
        const next = new Set(current);
        if (event.isTyping) next.add(event.userId);
        else next.delete(event.userId);
        return next;
      });
      if (event.isTyping) {
        const timer = window.setTimeout(() => {
          setTypingUserIds((current) => {
            const next = new Set(current);
            next.delete(event.userId);
            return next;
          });
          remoteTypingTimersRef.current.delete(event.userId);
        }, 3000);
        remoteTypingTimersRef.current.set(event.userId, timer);
      }
    });
    typingControllerRef.current = controller;
    return () => {
      controller.unsubscribe();
      typingControllerRef.current = null;
      remoteTypingTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      remoteTypingTimersRef.current.clear();
    };
  }, [currentUser.id, selectedConversationId]);

  useEffect(() => {
    if (!showMessageSearch || !selected || messageSearch.trim().length < 2) {
      setMessageSearchResults([]);
      setSearchingMessages(false);
      return;
    }
    setSearchingMessages(true);
    let active = true;
    const conversationId = selected.conversationId;
    const timeout = window.setTimeout(() => {
      void searchChatMessages(messageSearch.trim(), conversationId, 20)
        .then((results) => {
          if (active) setMessageSearchResults(results);
        })
        .catch((error) => {
          if (!active) return;
          console.error('[Chat] Falha ao pesquisar mensagens:', error);
          showError('Não foi possível pesquisar as mensagens.');
        })
        .finally(() => {
          if (active) setSearchingMessages(false);
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [messageSearch, selected, showError, showMessageSearch]);

  // Busca em todas as conversas (lista lateral), a partir de 2 letras.
  useEffect(() => {
    const term = listSearch.trim();
    if (term.length < 2 || showArchived) {
      setGlobalResults([]);
      return;
    }
    let active = true;
    const timeout = window.setTimeout(() => {
      void searchChatMessages(term, undefined, 20)
        .then((results) => active && setGlobalResults(results))
        .catch((error) => console.error('[Chat] Falha na busca geral:', error));
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [listSearch, showArchived]);

  useEffect(() => {
    void listChatContactStatuses()
      .then(({ statuses, avatarUrls: urls }) => {
        setContactStatuses(statuses);
        setAvatarUrls(urls);
      })
      .catch((error) => console.error('[Chat] Falha ao carregar status dos contatos:', error));
  }, []);

  useEffect(() => {
    void getChatProfile(currentUser.id)
      .then((result) => {
        if (result) setOwnStatus(result.chatStatus);
      })
      .catch((error) => console.error('[Chat] Falha ao carregar o próprio status:', error));
  }, [currentUser.id]);

  const refreshReceipts = useCallback(async (conversationId: string) => {
    try {
      const rows = await getChatMessageReceipts(conversationId);
      setReceipts(Object.fromEntries(rows.map((receipt) => [receipt.messageId, receipt])));
    } catch (error) {
      console.error('[Chat] Falha ao atualizar recibos de leitura:', error);
    }
  }, []);

  const refreshReactions = useCallback(async (conversationId: string) => {
    try {
      const rows = await listChatMessageReactions(conversationId);
      setReactions(
        rows.reduce<Record<string, ChatReactionSummary[]>>((grouped, reaction) => {
          (grouped[reaction.messageId] ??= []).push(reaction);
          return grouped;
        }, {})
      );
    } catch (error) {
      console.error('[Chat] Falha ao atualizar reações:', error);
    }
  }, []);

  const refreshPinned = useCallback(async (conversationId: string) => {
    try {
      const result = await getChatPinnedMessage(conversationId);
      if (selectedRef.current?.conversationId === conversationId) setPinned(result);
    } catch (error) {
      console.error('[Chat] Falha ao carregar a mensagem fixada:', error);
    }
  }, []);

  const refreshAttachments = useCallback(async (conversationId: string) => {
    try {
      const rows = await listChatMessageAttachments(conversationId);
      setAttachments(
        rows.reduce<Record<string, ChatAttachment[]>>((grouped, attachment) => {
          (grouped[attachment.messageId] ??= []).push(attachment);
          return grouped;
        }, {})
      );
    } catch (error) {
      console.error('[Chat] Falha ao atualizar anexos:', error);
    }
  }, []);

  useEffect(
    () =>
      subscribeToChatReads((changedConversationId) => {
        const conversationId = selectedRef.current?.conversationId;
        if (!conversationId) return;
        if (changedConversationId && changedConversationId !== conversationId) return;
        void refreshReceipts(conversationId);
      }),
    [refreshReceipts]
  );

  useEffect(
    () =>
      subscribeToChatAttachments((messageId) => {
        const conversationId = selectedRef.current?.conversationId;
        if (!conversationId) return;
        if (messageId && !messagesRef.current.some((message) => message.id === messageId)) return;
        void refreshAttachments(conversationId);
      }),
    [refreshAttachments]
  );

  useEffect(
    () =>
      subscribeToChatReactions((messageId) => {
        const conversationId = selectedRef.current?.conversationId;
        if (!conversationId) return;
        if (messageId && !messagesRef.current.some((message) => message.id === messageId)) return;
        void refreshReactions(conversationId);
      }),
    [refreshReactions]
  );

  useEffect(() => {
    void refreshConversations();
    let previousStatus: string | null = null;
    return subscribeToChatMessages(
      currentUser.id,
      (message) => {
        const isNewFromOther =
          message.senderId !== currentUser.id &&
          !message.editedAt &&
          !message.deletedAt &&
          !messagesRef.current.some((item) => item.id === message.id) &&
          Date.now() - new Date(message.createdAt).getTime() < 2 * 60 * 1000;
        if (isNewFromOther) notifyIncoming(message);
        if (selectedRef.current?.conversationId === message.conversationId) {
          if (isNewFromOther && !stickToBottomRef.current) setNewBelow((count) => count + 1);
          if (message.body === '📎 Anexo' || isNewFromOther)
            window.setTimeout(() => void refreshAttachments(message.conversationId), 600);
          setMessages((current) => mergeMessages(current, [message]));
          if (message.senderId !== currentUser.id && isOpenRef.current) {
            void markChatRead(message.conversationId).then(refreshConversations);
          } else {
            void refreshConversations();
          }
        } else {
          void refreshConversations();
        }
      },
      (status) => {
        if (status === previousStatus) return;
        previousStatus = status;
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
          void recordChatOperationMetric('realtime_connection', 'success').catch((metricError) =>
            console.error('[Chat] Falha ao registrar métrica do tempo real:', metricError)
          );
          void refreshConversations();
          void reconcileSelectedConversation();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('recovering');
          void recordChatOperationMetric('realtime_connection', 'error', undefined, {
            status,
          }).catch((metricError) =>
            console.error('[Chat] Falha ao registrar métrica do tempo real:', metricError)
          );
        }
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id, reconcileSelectedConversation, refreshConversations]);

  useEffect(() => {
    const recover = () => {
      void refreshConversations();
      void reconcileSelectedConversation();
      const conversationId = selectedRef.current?.conversationId;
      if (conversationId) void refreshPinned(conversationId);
    };
    const recoverWhenVisible = () => {
      if (document.visibilityState === 'visible') recover();
    };

    window.addEventListener('online', recover);
    window.addEventListener('focus', recover);
    document.addEventListener('visibilitychange', recoverWhenVisible);
    return () => {
      window.removeEventListener('online', recover);
      window.removeEventListener('focus', recover);
      document.removeEventListener('visibilitychange', recoverWhenVisible);
    };
  }, [reconcileSelectedConversation, refreshConversations, refreshPinned]);

  useEffect(() => {
    if (!isOpen || !showContacts) return;
    const timeout = window.setTimeout(() => {
      void listChatContacts(search)
        .then(setContacts)
        .catch((error) => {
          console.error('[Chat] Falha ao buscar contatos:', error);
          showError('Não foi possível buscar os usuários do chat.');
        });
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [isOpen, search, showContacts, showError]);

  // Rola para o fim só se a pessoa já estava no fim; ao carregar as antigas, mantém a posição.
  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (container && keepScrollFromBottomRef.current !== null) {
      container.scrollTop = container.scrollHeight - keepScrollFromBottomRef.current;
      keepScrollFromBottomRef.current = null;
      return;
    }
    if (stickToBottomRef.current && typeof endRef.current?.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ block: 'end' });
    }
  }, [messages, loadingMessages]);

  const handleMessagesScroll = () => {
    const container = scrollRef.current;
    if (!container) return;
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 80;
    stickToBottomRef.current = nearBottom;
    if (nearBottom) setNewBelow(0);
  };

  const scrollToBottom = () => {
    stickToBottomRef.current = true;
    setNewBelow(0);
    if (typeof endRef.current?.scrollIntoView === 'function')
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  const notifyIncoming = (message: ChatMessage) => {
    const conversation = conversationsRef.current.find(
      (item) => item.conversationId === message.conversationId
    );
    if (conversation && isMuted(conversation)) return;
    if (ownStatusRef.current === 'do_not_disturb') return;
    const visible =
      document.visibilityState === 'visible' &&
      isOpenRef.current &&
      selectedRef.current?.conversationId === message.conversationId;
    if (visible) return;
    playChatSound();
    if (
      !('Notification' in window) ||
      window.Notification.permission !== 'granted' ||
      document.visibilityState === 'visible'
    )
      return;
    try {
      const notification = new window.Notification(conversation?.contactName || 'Nova mensagem', {
        body: previewText(message.body).slice(0, 140) || 'Nova mensagem',
        tag: `chat-${message.conversationId}`,
      });
      notification.onclick = () => {
        window.focus();
        setIsOpen(true);
        notification.close();
      };
    } catch {
      // Alguns navegadores (celular) só avisam pelo service worker.
    }
  };

  const requestNotifications = async () => {
    if (!('Notification' in window)) return;
    try {
      setNotificationPermission(await window.Notification.requestPermission());
    } catch {
      setNotificationPermission(window.Notification.permission);
    }
  };

  useEffect(() => {
    const composer = composerRef.current;
    if (!composer) return;
    composer.style.height = 'auto';
    composer.style.height = `${Math.min(composer.scrollHeight, 144)}px`;
    composer.style.overflowY = composer.scrollHeight > 144 ? 'auto' : 'hidden';
  }, [draft]);

  const handlePinMessage = async (messageId: string | null) => {
    const conversationId = selectedRef.current?.conversationId;
    if (!conversationId) return;
    try {
      await pinChatMessage(conversationId, messageId);
      await refreshPinned(conversationId);
    } catch {
      showError(
        messageId ? 'Não foi possível fixar a mensagem.' : 'Não foi possível desafixar a mensagem.'
      );
    }
  };

  const openConversation = async (target: ChatConversation) => {
    let conversation = target;
    // Arquivada: o banco só libera as mensagens de conversa ativa, então restaura ao abrir.
    if (conversation.archivedAt) {
      try {
        await updateChatPreferences(conversation.conversationId, {
          archived: false,
          mutedUntil: conversation.mutedUntil,
        });
        conversation = { ...conversation, archivedAt: null };
        setShowArchived(false);
      } catch {
        showError('Não foi possível abrir esta conversa arquivada.');
        return;
      }
    }
    const previous = selectedRef.current;
    if (previous) saveDraft(currentUser.id, previous.conversationId, draft);
    setDraft(loadDraft(currentUser.id, conversation.conversationId));
    stickToBottomRef.current = true;
    setNewBelow(0);
    setPendingFiles([]);
    setShowEmojis(false);
    setMemberNames(
      conversation.contactId ? { [conversation.contactId]: conversation.contactName } : {}
    );
    if (conversation.conversationType === 'group') {
      void listChatGroupMembers(conversation.conversationId)
        .then((members) =>
          setMemberNames(Object.fromEntries(members.map((member) => [member.id, member.name])))
        )
        .catch((error) => console.error('[Chat] Falha ao carregar participantes:', error));
    }
    setSelected(conversation);
    selectedRef.current = conversation;
    setMessages([]);
    setPinned(null);
    setMention(null);
    void refreshPinned(conversation.conversationId);
    setReplyingTo(null);
    setTypingUserIds(new Set());
    setShowMessageSearch(false);
    setMessageSearch('');
    messagesRef.current = [];
    setShowContacts(false);
    setLoadingMessages(true);
    try {
      const rows = await listChatMessages(conversation.conversationId);
      setMessages((current) => mergeMessages(current, [...rows].reverse()));
      setHasOlder(rows.length === 50);
      await markChatRead(conversation.conversationId);
      await refreshReceipts(conversation.conversationId);
      await refreshReactions(conversation.conversationId);
      await refreshAttachments(conversation.conversationId);
      await refreshConversations();
    } catch (error) {
      console.error('[Chat] Falha ao abrir conversa:', error);
      showError('Não foi possível carregar esta conversa.');
    } finally {
      setLoadingMessages(false);
    }
  };

  const startConversation = async (contact: ChatContact) => {
    try {
      const conversationId = await getOrCreateDirectChat(contact.id);
      const conversation: ChatConversation = {
        conversationId,
        conversationType: 'direct',
        conversationTitle: null,
        contactId: contact.id,
        contactName: contact.name,
        contactNickname: contact.nickname,
        contactRole: contact.role,
        memberCount: 2,
        unreadCount: 0,
      };
      await refreshConversations();
      await openConversation(conversation);
    } catch (error) {
      console.error('[Chat] Falha ao iniciar conversa:', error);
      showError('Não foi possível iniciar a conversa.');
    }
  };

  const handleCreateGroup = async () => {
    if (groupName.trim().length < 2 || groupMembers.length === 0) return;
    try {
      const conversationId = await createGroupChat(groupName.trim(), groupMembers);
      const conversation: ChatConversation = {
        conversationId,
        conversationType: 'group',
        conversationTitle: groupName.trim(),
        contactId: null,
        contactName: groupName.trim(),
        contactRole: 'group',
        memberCount: groupMembers.length + 1,
        unreadCount: 0,
      };
      setCreatingGroup(false);
      setGroupName('');
      setGroupMembers([]);
      await refreshConversations();
      await openConversation(conversation);
    } catch (error) {
      console.error('[Chat] Falha ao criar grupo:', error);
      showError('Não foi possível criar o grupo. Confira os participantes.');
    }
  };

  const openGroupSettings = async () => {
    if (!selected || selected.conversationType !== 'group') return;
    setShowGroupSettings(true);
    setLoadingGroupSettings(true);
    setGroupSettingsName(selected.contactName);
    try {
      const [members, availableContacts] = await Promise.all([
        listChatGroupMembers(selected.conversationId),
        listChatContacts('', 50),
      ]);
      setGroupSettingsMembers(members);
      setGroupSettingsContacts(availableContacts);
      setGroupSettingsSelectedIds(
        members.filter((member) => member.participantRole === 'member').map((member) => member.id)
      );
    } catch (error) {
      console.error('[Chat] Falha ao carregar configurações do grupo:', error);
      setShowGroupSettings(false);
      showError('Não foi possível carregar os participantes do grupo.');
    } finally {
      setLoadingGroupSettings(false);
    }
  };

  const saveGroupSettings = async () => {
    if (!selected || selected.conversationType !== 'group' || savingGroupSettings) return;
    const canManage = groupSettingsMembers.some((member) => member.canManage);
    if (!canManage) return;
    const normalizedName = groupSettingsName.trim();
    if (normalizedName.length < 2) {
      showError('Informe um nome com pelo menos 2 caracteres.');
      return;
    }
    setSavingGroupSettings(true);
    try {
      await renameGroupChat(selected.conversationId, normalizedName);
      await updateChatGroupMembers(selected.conversationId, groupSettingsSelectedIds);
      setSelected((current) =>
        current
          ? { ...current, conversationTitle: normalizedName, contactName: normalizedName }
          : current
      );
      selectedRef.current = selectedRef.current
        ? {
            ...selectedRef.current,
            conversationTitle: normalizedName,
            contactName: normalizedName,
          }
        : null;
      setShowGroupSettings(false);
      await refreshConversations();
    } catch (error) {
      console.error('[Chat] Falha ao salvar configurações do grupo:', error);
      showError('Não foi possível atualizar o grupo.');
    } finally {
      setSavingGroupSettings(false);
    }
  };

  const openProfile = async (userId: string) => {
    try {
      const result = await getChatProfile(userId);
      setProfile(result);
      setShowProfile(Boolean(result));
    } catch (error) {
      console.error('[Chat] Falha ao abrir perfil:', error);
      showError('Não foi possível carregar o perfil.');
    }
  };

  const changeOwnStatus = async (status: ChatPresenceStatus) => {
    const previous = ownStatus;
    setOwnStatus(status);
    try {
      await updateOwnChatProfile({ status });
    } catch {
      setOwnStatus(previous);
      showError('Não foi possível atualizar seu status.');
    }
  };

  const changeAvatar = async (file?: File) => {
    if (!file) return;
    try {
      const url = await uploadOwnChatAvatar(currentUser.id, file);
      setAvatarUrls((current) => ({ ...current, [currentUser.id]: url }));
      setProfile((current) => (current ? { ...current, avatarUrl: url } : current));
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Não foi possível atualizar a foto.');
    }
  };

  const loadOlder = async () => {
    const oldest = messages[0];
    if (!selected || !oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const rows = await listChatMessages(
        selected.conversationId,
        { createdAt: oldest.createdAt, id: oldest.id },
        50
      );
      const container = scrollRef.current;
      if (container) keepScrollFromBottomRef.current = container.scrollHeight - container.scrollTop;
      setMessages((current) => mergeMessages(current, [...rows].reverse()));
      setHasOlder(rows.length === 50);
    } catch {
      showError('Não foi possível carregar mensagens anteriores.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async () => {
    const body = draft.trim();
    if (!selected || (!body && pendingFiles.length === 0) || sendingRef.current) return;
    if (pendingFiles.length > 0 && !currentUser.organizationId) {
      showError('Não foi possível identificar a empresa para enviar os anexos.');
      return;
    }
    sendingRef.current = true;
    stickToBottomRef.current = true;
    saveDraft(currentUser.id, selected.conversationId, '');
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    void typingControllerRef.current?.sendTyping(selected.conversationId, false);
    setUploadingFiles(pendingFiles.length > 0);
    setDraft('');
    try {
      const saved = pendingFiles.length
        ? await sendChatMessageWithAttachments({
            conversationId: selected.conversationId,
            organizationId: currentUser.organizationId!,
            userId: currentUser.id,
            body,
            clientMessageId: crypto.randomUUID(),
            files: pendingFiles,
            replyToMessageId: replyingTo?.id,
          })
        : await sendChatMessage(selected.conversationId, body, crypto.randomUUID(), replyingTo?.id);
      setMessages((current) =>
        current.some((item) => item.id === saved.id) ? current : [...current, saved]
      );
      const mentioned = mentionedUserIds(body, memberNames, currentUser.id);
      if (mentioned.length > 0) {
        void notifyChatMentions(saved.id, mentioned).catch((error) =>
          console.error('[Chat] Falha ao avisar as menções:', error)
        );
      }
      setPendingFiles([]);
      setReplyingTo(null);
      await refreshAttachments(selected.conversationId);
      await refreshConversations();
    } catch (error) {
      console.error('[Chat] Falha ao enviar mensagem:', error);
      setDraft(body);
      saveDraft(currentUser.id, selected.conversationId, body);
      const errorMessage =
        typeof error === 'object' && error && 'message' in error ? String(error.message) : '';
      showError(
        errorMessage.includes('Limite de 30 mensagens')
          ? 'Limite de mensagens atingido. Aguarde um minuto para continuar.'
          : 'Não foi possível enviar a mensagem.'
      );
    } finally {
      sendingRef.current = false;
      setUploadingFiles(false);
    }
  };

  const handleDraftChange = (value: string) => {
    const nextValue = value.slice(0, 4000);
    setDraft(nextValue);
    if (!selected) return;
    saveDraft(currentUser.id, selected.conversationId, nextValue);
    const now = Date.now();
    if (nextValue && now - lastTypingBroadcastRef.current > 800) {
      lastTypingBroadcastRef.current = now;
      void typingControllerRef.current?.sendTyping(selected.conversationId, true);
    }
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => {
      void typingControllerRef.current?.sendTyping(selected.conversationId, false);
    }, 1200);
  };

  const revealSearchResult = async (result: ChatMessageSearchResult) => {
    const current = selectedRef.current;
    if (!current || result.conversationId !== current.conversationId) return;
    try {
      let combined = messagesRef.current;
      let attempts = 0;
      while (!combined.some((message) => message.id === result.id) && attempts < 10) {
        const oldest = combined[0];
        const page = await listChatMessages(
          current.conversationId,
          oldest ? { createdAt: oldest.createdAt, id: oldest.id } : undefined,
          50
        );
        if (page.length === 0) break;
        combined = mergeMessages([...page].reverse(), combined);
        attempts += 1;
        if (page.length < 50) break;
      }
      setMessages(combined);
      messagesRef.current = combined;
      setShowMessageSearch(false);
      window.requestAnimationFrame(() => {
        document
          .getElementById(`chat-message-${result.id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    } catch (error) {
      console.error('[Chat] Falha ao localizar mensagem:', error);
      showError('Não foi possível abrir a mensagem encontrada.');
    }
  };

  const addPendingFiles = (files: File[]) => {
    if (files.length === 0) return;
    const next = [...pendingFiles, ...files].slice(0, 5);
    try {
      validateChatAttachmentFiles(next);
      if (pendingFiles.length + files.length > 5)
        showError('Você pode enviar até 5 arquivos por mensagem.');
      setPendingFiles(next);
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Arquivo inválido.');
    }
  };

  const beginEditMessage = (message: ChatMessage) => {
    setEditingMessageId(message.id);
    setEditDraft(message.body);
  };

  const cancelEditMessage = () => {
    setEditingMessageId(null);
    setEditDraft('');
  };

  const handleEditMessage = async (messageId: string) => {
    const body = editDraft.trim();
    if (!body || messageActionId) return;
    setMessageActionId(messageId);
    try {
      const updated = await editChatMessage(messageId, body);
      setMessages((current) => mergeMessages(current, [updated]));
      cancelEditMessage();
      await refreshConversations();
    } catch (error) {
      const detail = error instanceof Error ? error.message : '';
      showError(
        detail.includes('15 minutos')
          ? 'O prazo de 15 minutos para editar esta mensagem terminou.'
          : 'Não foi possível editar a mensagem.'
      );
    } finally {
      setMessageActionId(null);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    setConfirmDeleteMessageId(null);
    if (messageActionId) return;
    setMessageActionId(messageId);
    try {
      const updated = await deleteChatMessage(messageId);
      setMessages((current) => mergeMessages(current, [updated]));
      if (editingMessageId === messageId) cancelEditMessage();
      await refreshConversations();
    } catch {
      showError('Não foi possível excluir a mensagem.');
    } finally {
      setMessageActionId(null);
    }
  };

  const handleDeleteConversation = async () => {
    if (!selected || deletingConversation) return;
    setDeletingConversation(true);
    try {
      await deleteChatConversation(selected.conversationId);
      setConfirmConversationDeletion(false);
      setSelected(null);
      selectedRef.current = null;
      setMessages([]);
      messagesRef.current = [];
      setAttachments({});
      setReactions({});
      setReceipts({});
      await refreshConversations();
    } catch (error) {
      console.error('[Chat] Falha ao excluir conversa:', error);
      showError('Não foi possível excluir a conversa.');
    } finally {
      setDeletingConversation(false);
    }
  };

  const rememberEmoji = (emoji: string) => {
    setRecentEmojis((current) => {
      const next = [emoji, ...current.filter((item) => item !== emoji)].slice(0, 18);
      window.localStorage.setItem('fertcalc-chat-recent-emojis', JSON.stringify(next));
      return next;
    });
  };

  const insertEmoji = (emoji: string) => {
    const composer = composerRef.current;
    const start = composer?.selectionStart ?? draft.length;
    const end = composer?.selectionEnd ?? draft.length;
    setDraft(`${draft.slice(0, start)}${emoji}${draft.slice(end)}`.slice(0, 4000));
    rememberEmoji(emoji);
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  /** Envia o áudio gravado como anexo (mesmas regras dos anexos). */
  const sendVoice = async (file: File) => {
    const conversation = selectedRef.current;
    if (!conversation || !currentUser.organizationId || sendingRef.current) return;
    sendingRef.current = true;
    stickToBottomRef.current = true;
    setUploadingFiles(true);
    try {
      const saved = await sendChatMessageWithAttachments({
        conversationId: conversation.conversationId,
        organizationId: currentUser.organizationId,
        userId: currentUser.id,
        body: VOICE_BODY,
        clientMessageId: crypto.randomUUID(),
        files: [file],
        replyToMessageId: replyingTo?.id,
      });
      setMessages((current) => mergeMessages(current, [saved]));
      setReplyingTo(null);
      await refreshAttachments(conversation.conversationId);
      await refreshConversations();
    } catch (error) {
      console.error('[Chat] Falha ao enviar áudio:', error);
      showError(
        error instanceof Error && error.message.includes('limite')
          ? error.message
          : 'Não foi possível enviar o áudio.'
      );
    } finally {
      sendingRef.current = false;
      setUploadingFiles(false);
    }
  };

  const recorder = useVoiceRecorder((file) => void sendVoice(file));

  const handleForward = async () => {
    if (!forwarding || forwardTargets.length === 0 || !currentUser.organizationId) return;
    setSendingForward(true);
    try {
      const original = parseForwarded(forwarding.body);
      const originalSender =
        original.from ??
        (forwarding.senderId === currentUser.id
          ? currentUser.name
          : memberNames[forwarding.senderId] || selected?.contactName || 'Alguém');
      const result = await forwardChatMessage({
        body: forwardBody(originalSender, forwarding.body),
        attachments: attachments[forwarding.id] ?? [],
        targetConversationIds: forwardTargets,
        organizationId: currentUser.organizationId,
        userId: currentUser.id,
      });
      if (result.failed > 0) {
        showError(`Não foi possível encaminhar para ${result.failed} conversa(s).`);
      }
      if (result.sent > 0) {
        showSuccess(`Mensagem encaminhada para ${result.sent} conversa(s).`);
      }
      setForwarding(null);
      await refreshConversations();
    } finally {
      setSendingForward(false);
    }
  };

  const sendSticker = async (stickerId: string) => {
    if (!selected || sendingRef.current) return;
    sendingRef.current = true;
    stickToBottomRef.current = true;
    setShowEmojis(false);
    try {
      const saved = await sendChatMessage(
        selected.conversationId,
        stickerBody(stickerId),
        crypto.randomUUID(),
        replyingTo?.id
      );
      setMessages((current) => mergeMessages(current, [saved]));
      setReplyingTo(null);
      await refreshConversations();
    } catch (error) {
      console.error('[Chat] Falha ao enviar figurinha:', error);
      showError('Não foi possível enviar a figurinha.');
    } finally {
      sendingRef.current = false;
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    try {
      await toggleChatMessageReaction(messageId, emoji);
      rememberEmoji(emoji);
      setReactionPickerMessageId(null);
      if (selected) await refreshReactions(selected.conversationId);
    } catch {
      showError('Não foi possível atualizar a reação.');
    }
  };

  const visibleConversations = filterConversations(conversations, listFilter, listSearch);
  const unreadConversations = conversations.filter((item) => item.unreadCount > 0).length;
  const timeline = buildTimeline(messages);
  const isGroup = selected?.conversationType === 'group';
  const conversationFiles = Object.values(attachments).flat();
  const iconButton =
    'flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-800';

  const renderAvatar = (
    conversation: Pick<ChatConversation, 'conversationType' | 'contactId' | 'contactName'>,
    size = 'h-11 w-11'
  ) => (
    <span
      className={`relative flex ${size} shrink-0 items-center justify-center rounded-full font-bold ${
        conversation.conversationType === 'group'
          ? 'bg-amber-100 text-amber-800'
          : `bg-emerald-100 text-emerald-800 ${avatarRing(conversation.contactId)}`
      }`}
    >
      {conversation.conversationType === 'group' ? (
        <Users className="h-5 w-5" />
      ) : conversation.contactId && avatarUrls[conversation.contactId] ? (
        <img
          src={avatarUrls[conversation.contactId]}
          alt=""
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        conversation.contactName.slice(0, 1).toUpperCase()
      )}
      {conversation.contactId && onlineUserIds.has(conversation.contactId) && (
        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
      )}
    </span>
  );

  const renderBody = (body: string, mine: boolean) =>
    splitRichText(body, memberNames).map((part, index) =>
      part.type === 'link' ? (
        <a
          key={index}
          href={part.url}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all underline underline-offset-2"
        >
          {part.text}
        </a>
      ) : part.type === 'mention' ? (
        <span
          key={index}
          className={`rounded px-1 font-bold ${
            part.userId === currentUser.id
              ? 'bg-amber-200 text-amber-950'
              : mine
                ? 'bg-white/25'
                : 'bg-sky-100 text-sky-800'
          }`}
        >
          {part.text}
        </span>
      ) : part.type === 'record' ? (
        <strong key={index} className="underline underline-offset-2">
          {part.text}
        </strong>
      ) : (
        <React.Fragment key={index}>{part.text}</React.Fragment>
      )
    );

  const mentionCandidates = mention
    ? filterMentionCandidates(memberNames, mention.query, currentUser.id)
    : [];

  const insertMention = (name: string) => {
    const composer = composerRef.current;
    if (!mention || !selected) return;
    const caret = composer?.selectionStart ?? draft.length;
    const next = `${draft.slice(0, mention.start)}@${name} ${draft.slice(caret)}`.slice(0, 4000);
    setDraft(next);
    saveDraft(currentUser.id, selected.conversationId, next);
    setMention(null);
    const position = mention.start + name.length + 2;
    window.requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(position, position);
    });
  };

  return (
    <div className="chat-trigger relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (isOpen ? closeChat() : setIsOpen(true))}
        className="relative flex h-10 w-10 items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-100 hover:text-emerald-700"
        aria-label="Abrir chat interno"
      >
        <MessageCircle className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-emerald-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          tabIndex={-1}
          className={`fixed z-[10000] flex overflow-hidden bg-white ${
            expanded
              ? 'inset-0 sm:inset-4 sm:rounded-3xl sm:border sm:border-stone-200 sm:shadow-2xl'
              : 'inset-0 sm:inset-auto sm:right-4 sm:top-16 sm:h-[min(760px,calc(100vh-5rem))] sm:w-[min(1040px,calc(100vw-2rem))] sm:rounded-3xl sm:border sm:border-stone-200 sm:shadow-2xl'
          }`}
          aria-label="Chat interno"
        >
          <aside
            className={`${selected && !showContacts ? 'hidden sm:flex' : 'flex'} w-full flex-col border-r border-stone-200 bg-stone-50/70 sm:w-[340px] sm:shrink-0`}
          >
            <div className="flex items-center gap-3 px-4 pb-3 pt-4">
              <button
                type="button"
                onClick={() => void openProfile(currentUser.id)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-600 font-bold text-white ${avatarRing(currentUser.id)}`}
                aria-label="Abrir meu perfil"
              >
                {avatarUrls[currentUser.id] ? (
                  <img
                    src={avatarUrls[currentUser.id]}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  currentUser.name.slice(0, 1).toUpperCase()
                )}
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="flex items-center gap-1.5 font-black text-stone-900">
                  Mensagens
                  <span
                    className={`h-2 w-2 rounded-full ${realtimeStatus === 'connected' ? 'bg-emerald-500' : 'animate-pulse bg-amber-500'}`}
                    title={realtimeStatus === 'connected' ? 'Em tempo real' : 'Reconectando...'}
                    aria-hidden
                  />
                  <span className="sr-only" aria-live="polite">
                    {realtimeStatus === 'connected' ? 'Em tempo real' : 'Reconectando...'}
                  </span>
                </h2>
                <div className="flex min-w-0 items-center gap-2">
                  <select
                    aria-label="Meu status no chat"
                    value={ownStatus}
                    onChange={(event) =>
                      void changeOwnStatus(event.target.value as ChatPresenceStatus)
                    }
                    className="max-w-32 bg-transparent text-xs font-semibold text-emerald-700 outline-none"
                  >
                    <option value="available">Disponível</option>
                    <option value="busy">Ocupado</option>
                    <option value="away">Ausente</option>
                    <option value="do_not_disturb">Não perturbe</option>
                  </select>
                  {realtimeStatus !== 'connected' && (
                    <span className="truncate text-[11px] text-amber-700" aria-hidden>
                      reconectando…
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowContacts(true);
                  setCreatingGroup(false);
                  setSearch('');
                }}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
                aria-label="Nova conversa"
              >
                <Plus className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                className={`hidden sm:flex ${iconButton}`}
                aria-label={expanded ? 'Reduzir chat' : 'Expandir chat'}
                title={expanded ? 'Reduzir' : 'Tela cheia'}
              >
                {expanded ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
              </button>
              <button
                type="button"
                onClick={closeChat}
                className={`${iconButton} sm:hidden`}
                aria-label="Fechar chat"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {notificationPermission === 'default' && (
              <button
                type="button"
                onClick={() => void requestNotifications()}
                className="mx-4 mb-2 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <Bell className="h-4 w-4 shrink-0" />
                Ativar avisos de mensagens novas neste navegador
              </button>
            )}

            {showContacts ? (
              <>
                <div className="border-b border-stone-200 px-4 pb-3">
                  <button
                    type="button"
                    onClick={() => setShowContacts(false)}
                    className="mb-3 flex items-center gap-2 text-sm font-semibold text-stone-600"
                  >
                    <ArrowLeft className="h-4 w-4" /> Conversas
                  </button>
                  <label className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-stone-200 focus-within:ring-emerald-400">
                    <Search className="h-4 w-4 text-stone-400" />
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none"
                      placeholder="Buscar nome ou usuário"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingGroup((value) => !value);
                      setGroupMembers([]);
                    }}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    <Users className="h-4 w-4" />{' '}
                    {creatingGroup ? 'Conversa individual' : 'Criar grupo'}
                  </button>
                  {creatingGroup && (
                    <input
                      aria-label="Nome do grupo"
                      value={groupName}
                      onChange={(event) => setGroupName(event.target.value.slice(0, 80))}
                      className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                      placeholder="Nome do grupo"
                    />
                  )}
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                  {contacts.map((contact) => (
                    <button
                      key={contact.id}
                      type="button"
                      onClick={() => {
                        if (!creatingGroup) return void startConversation(contact);
                        setGroupMembers((current) =>
                          current.includes(contact.id)
                            ? current.filter((id) => id !== contact.id)
                            : [...current, contact.id]
                        );
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-white"
                    >
                      {renderAvatar(
                        {
                          conversationType: 'direct',
                          contactId: contact.id,
                          contactName: contact.name,
                        },
                        'h-10 w-10'
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{contact.name}</span>
                        <span className="block truncate text-xs text-stone-500">
                          {contact.nickname || contact.role}
                        </span>
                      </span>
                      {creatingGroup && (
                        <span
                          className={`ml-auto flex h-5 w-5 items-center justify-center rounded border ${groupMembers.includes(contact.id) ? 'border-emerald-600 bg-emerald-600' : 'border-stone-300'}`}
                        >
                          {groupMembers.includes(contact.id) && (
                            <CheckCheck className="h-4 w-4 text-white" />
                          )}
                        </span>
                      )}
                    </button>
                  ))}
                  {contacts.length === 0 && (
                    <p className="p-6 text-center text-sm text-stone-500">
                      Nenhum usuário encontrado.
                    </p>
                  )}
                </div>
                {creatingGroup && (
                  <div className="border-t border-stone-200 p-3">
                    <button
                      type="button"
                      onClick={() => void handleCreateGroup()}
                      disabled={groupName.trim().length < 2 || groupMembers.length === 0}
                      className="w-full rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white disabled:bg-stone-300"
                    >
                      Criar grupo ({groupMembers.length})
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="space-y-2.5 px-4 pb-2">
                  <label className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-stone-200 focus-within:ring-emerald-400">
                    <Search className="h-4 w-4 text-stone-400" />
                    <input
                      value={listSearch}
                      onChange={(event) => setListSearch(event.target.value)}
                      aria-label="Buscar conversas"
                      className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none"
                      placeholder="Buscar conversas e mensagens"
                    />
                  </label>
                  {!showArchived && (
                    <div className="flex gap-1.5 overflow-x-auto text-xs font-bold" role="tablist">
                      {(
                        [
                          ['todas', 'Todas'],
                          [
                            'nao-lidas',
                            `Não lidas${unreadConversations ? ` ${unreadConversations}` : ''}`,
                          ],
                          ['grupos', 'Grupos'],
                          ['fixadas', 'Fixadas'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={listFilter === id}
                          onClick={() => setListFilter(id)}
                          className={`whitespace-nowrap rounded-full px-3 py-1.5 ${
                            listFilter === id
                              ? 'bg-stone-900 text-white'
                              : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
                  {loadingList ? (
                    <div className="flex justify-center p-8">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  ) : visibleConversations.length === 0 ? (
                    <div className="p-8 text-center text-sm text-stone-500">
                      <Users className="mx-auto mb-3 h-8 w-8 text-stone-300" />
                      {showArchived
                        ? 'Nenhuma conversa arquivada.'
                        : conversations.length === 0
                          ? 'Nenhuma conversa ainda.'
                          : 'Nenhuma conversa neste filtro.'}
                    </div>
                  ) : (
                    visibleConversations.map((conversation) => {
                      const active = selected?.conversationId === conversation.conversationId;
                      const unread = conversation.unreadCount > 0;
                      const mineLast = conversation.lastMessageSenderId === currentUser.id;
                      return (
                        <div
                          key={conversation.conversationId}
                          className={`flex items-center gap-1 rounded-2xl ${active ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'hover:bg-white'}`}
                        >
                          <button
                            type="button"
                            onClick={() => void openConversation(conversation)}
                            className="flex min-w-0 flex-1 items-center gap-3 p-2.5 text-left"
                          >
                            {renderAvatar(conversation)}
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2">
                                <span
                                  className={`truncate text-sm text-stone-900 ${unread ? 'font-black' : 'font-semibold'}`}
                                >
                                  {conversation.contactName}
                                </span>
                                <span
                                  className={`flex shrink-0 items-center gap-1 text-[11px] ${unread ? 'font-bold text-emerald-700' : 'text-stone-400'}`}
                                >
                                  {conversation.pinnedAt && (
                                    <Pin
                                      className="h-3 w-3 text-emerald-600"
                                      aria-label="Conversa fixada"
                                    />
                                  )}
                                  {isMuted(conversation) && (
                                    <BellOff className="h-3 w-3" aria-label="Conversa silenciada" />
                                  )}
                                  {listTimeLabel(conversation.lastMessageAt)}
                                </span>
                              </span>
                              <span className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs text-stone-500">
                                  {mineLast && conversation.lastMessageBody ? 'Você: ' : ''}
                                  {previewText(conversation.lastMessageBody) || 'Conversa iniciada'}
                                </span>
                                {unread && (
                                  <span className="rounded-full bg-emerald-600 px-1.5 text-[10px] font-bold text-white">
                                    {conversation.unreadCount}
                                  </span>
                                )}
                              </span>
                            </span>
                          </button>
                          {showArchived && (
                            <button
                              type="button"
                              onClick={() => void handleRestoreConversation(conversation)}
                              className={`mr-2 ${iconButton}`}
                              aria-label="Restaurar conversa"
                              title="Restaurar conversa"
                            >
                              <ArchiveRestore className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                  {globalResults.length > 0 && (
                    <div className="mt-3 border-t border-stone-200 pt-2">
                      <p className="px-2 pb-1 text-[11px] font-bold uppercase text-stone-400">
                        Mensagens
                      </p>
                      {globalResults.map((result) => {
                        const conversation = conversations.find(
                          (item) => item.conversationId === result.conversationId
                        );
                        if (!conversation) return null;
                        return (
                          <button
                            key={result.id}
                            type="button"
                            onClick={async () => {
                              await openConversation(conversation);
                              await revealSearchResult(result);
                            }}
                            className="w-full rounded-2xl px-3 py-2 text-left hover:bg-white"
                          >
                            <span className="flex items-center justify-between gap-2 text-sm">
                              <b className="truncate">{conversation.contactName}</b>
                              <span className="shrink-0 text-[11px] text-stone-400">
                                {listTimeLabel(result.createdAt)}
                              </span>
                            </span>
                            <span className="block truncate text-xs text-stone-600">
                              {previewText(result.body)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowArchived((value) => !value);
                    setSelected(null);
                    selectedRef.current = null;
                    setLoadingList(true);
                  }}
                  className="m-3 mt-0 flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold text-stone-500 hover:bg-stone-100"
                  aria-label={showArchived ? 'Ver conversas ativas' : 'Ver conversas arquivadas'}
                >
                  {showArchived ? (
                    <ArrowLeft className="h-4 w-4" />
                  ) : (
                    <Archive className="h-4 w-4" />
                  )}
                  {showArchived ? 'Voltar às conversas' : 'Conversas arquivadas'}
                </button>
              </>
            )}
          </aside>

          <div
            className={`${selected && !showContacts ? 'flex' : 'hidden sm:flex'} min-w-0 flex-1 flex-col`}
          >
            {selected ? (
              <>
                <header className="relative flex items-center gap-2 border-b border-stone-200 px-3 py-2.5 sm:px-4">
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className={`${iconButton} sm:hidden`}
                    aria-label="Voltar às conversas"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  {renderAvatar(selected, 'h-10 w-10')}
                  <button
                    type="button"
                    onClick={() =>
                      selected.contactId
                        ? void openProfile(selected.contactId)
                        : setShowDetails((value) => !value)
                    }
                    className="min-w-0 flex-1 text-left"
                    title={selected.contactId ? 'Ver perfil e dados de contato' : 'Ver detalhes'}
                  >
                    <h3 className="truncate font-black text-stone-900">{selected.contactName}</h3>
                    <p className="truncate text-xs text-stone-500">
                      {typingUserIds.size > 0
                        ? 'digitando…'
                        : isGroup
                          ? `${selected.memberCount} participantes`
                          : `${onlineUserIds.has(selected.contactId ?? '') ? 'Online' : 'Offline'} · ${selected.contactNickname || selected.contactRole}`}
                    </p>
                  </button>
                  {selected.archivedAt && (
                    <button
                      type="button"
                      onClick={() => void handleRestoreConversation(selected)}
                      className="hidden items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50 sm:flex"
                    >
                      <ArchiveRestore className="h-4 w-4" /> Restaurar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMessageSearch((value) => !value)}
                    className={`${iconButton} ${showMessageSearch ? 'bg-emerald-50 text-emerald-700' : ''}`}
                    aria-label="Pesquisar mensagens"
                    title="Pesquisar mensagens"
                  >
                    <Search className="h-5 w-5" />
                  </button>
                  {selected.contactId && (
                    <button
                      type="button"
                      onClick={() => void openProfile(selected.contactId!)}
                      className={`hidden sm:flex ${iconButton}`}
                      aria-label="Ver perfil"
                    >
                      <UserRound className="h-5 w-5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMoreMenu((value) => !value)}
                    className={`${iconButton} sm:hidden`}
                    aria-label="Mais opções"
                    aria-expanded={showMoreMenu}
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                  <div
                    onClick={() => setShowMoreMenu(false)}
                    className={`${showMoreMenu ? 'absolute right-2 top-full z-30 mt-1 flex rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-stone-200' : 'hidden'} gap-1 sm:static sm:mt-0 sm:flex sm:bg-transparent sm:p-0 sm:shadow-none sm:ring-0`}
                  >
                    {isGroup && (
                      <button
                        type="button"
                        onClick={() => void openGroupSettings()}
                        className={iconButton}
                        aria-label="Gerenciar grupo"
                        title="Gerenciar grupo"
                      >
                        <Settings className="h-5 w-5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(selected)}
                      className={`${iconButton} ${selected.pinnedAt ? 'bg-emerald-50 text-emerald-700' : ''}`}
                      aria-label={selected.pinnedAt ? 'Desafixar conversa' : 'Fixar conversa'}
                      title={selected.pinnedAt ? 'Desafixar conversa' : 'Fixar conversa'}
                    >
                      <Pin className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleMute(selected)}
                      className={`${iconButton} ${isMuted(selected) ? 'bg-amber-50 text-amber-700' : ''}`}
                      aria-label={
                        isMuted(selected) ? 'Ativar notificações' : 'Silenciar por 8 horas'
                      }
                      title={isMuted(selected) ? 'Ativar notificações' : 'Silenciar por 8 horas'}
                    >
                      {isMuted(selected) ? (
                        <BellOff className="h-5 w-5" />
                      ) : (
                        <Bell className="h-5 w-5" />
                      )}
                    </button>
                    {!selected.archivedAt && (
                      <button
                        type="button"
                        onClick={() => void handleArchiveConversation(selected)}
                        className={iconButton}
                        aria-label="Arquivar conversa"
                        title="Arquivar conversa"
                      >
                        <Archive className="h-5 w-5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmConversationDeletion(true)}
                      className={`${iconButton} hover:bg-red-50 hover:text-red-600`}
                      aria-label="Excluir conversa"
                      title="Excluir conversa"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDetails((value) => !value)}
                    className={`hidden xl:flex ${iconButton} ${showDetails ? 'bg-stone-100 text-stone-800' : ''}`}
                    aria-label={showDetails ? 'Ocultar detalhes' : 'Mostrar detalhes'}
                    title="Detalhes da conversa"
                  >
                    <FileText className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={closeChat}
                    className={`hidden sm:flex ${iconButton}`}
                    aria-label="Fechar chat"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </header>
                {pinned && (
                  <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
                    <Pin className="h-3.5 w-3.5 shrink-0" />
                    <button
                      type="button"
                      onClick={() =>
                        void revealSearchResult({
                          id: pinned.messageId,
                          conversationId: selected.conversationId,
                          senderId: pinned.senderId,
                          body: pinned.body,
                          createdAt: pinned.pinnedAt ?? '',
                        })
                      }
                      className="min-w-0 flex-1 truncate text-left"
                      title="Ir até a mensagem"
                    >
                      <b>Fixada{pinned.pinnedByName ? ` por ${pinned.pinnedByName}` : ''}:</b>{' '}
                      {previewText(pinned.body)}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePinMessage(null)}
                      className="rounded p-1 text-amber-700 hover:bg-amber-100"
                      aria-label="Desafixar mensagem"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                {showMessageSearch && (
                  <div className="relative border-b border-stone-200 bg-white p-3">
                    <label className="flex items-center gap-2 rounded-xl border border-stone-300 px-3 py-2">
                      <Search className="h-4 w-4 text-stone-400" />
                      <input
                        autoFocus
                        value={messageSearch}
                        onChange={(event) => setMessageSearch(event.target.value)}
                        className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none"
                        placeholder="Pesquisar nesta conversa"
                        aria-label="Pesquisar nesta conversa"
                      />
                      {searchingMessages && (
                        <Loader2 className="h-4 w-4 animate-spin text-stone-400" />
                      )}
                    </label>
                    {messageSearch.trim().length >= 2 && (
                      <div className="absolute left-3 right-3 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-stone-200 bg-white p-1 shadow-xl">
                        {!searchingMessages && messageSearchResults.length === 0 ? (
                          <p className="p-4 text-center text-sm text-stone-500">
                            Nenhuma mensagem encontrada.
                          </p>
                        ) : (
                          messageSearchResults.map((result) => (
                            <button
                              key={result.id}
                              type="button"
                              onClick={() => void revealSearchResult(result)}
                              className="w-full rounded-lg px-3 py-2 text-left hover:bg-stone-100"
                            >
                              <span className="block truncate text-sm text-stone-800">
                                {previewText(result.body)}
                              </span>
                              <span className="text-[10px] text-stone-400">
                                {formatChatTime(result.createdAt)}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex min-h-0 flex-1">
                  <div className="relative flex min-w-0 flex-1 flex-col">
                    <div
                      ref={scrollRef}
                      onScroll={handleMessagesScroll}
                      className="flex-1 overflow-y-auto bg-stone-50 bg-[radial-gradient(circle_at_1px_1px,#e7e5e4_1px,transparent_0)] bg-[length:18px_18px] px-3 py-4 sm:px-6"
                    >
                      {hasOlder && (
                        <button
                          type="button"
                          onClick={() => void loadOlder()}
                          disabled={loadingOlder}
                          className="mx-auto mb-4 block rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-700 shadow-sm ring-1 ring-stone-200 disabled:opacity-50"
                        >
                          {loadingOlder ? 'Carregando...' : 'Carregar mensagens anteriores'}
                        </button>
                      )}
                      {loadingMessages ? (
                        <div className="flex justify-center p-8">
                          <Loader2 className="h-5 w-5 animate-spin" />
                        </div>
                      ) : messages.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center text-center text-sm text-stone-500">
                          <span className="mb-2 text-4xl">👋</span>
                          Diga olá para {selected.contactName}!
                        </div>
                      ) : (
                        <div>
                          {timeline.map((item) => {
                            if (item.type === 'day')
                              return (
                                <div key={item.key} className="my-4 flex justify-center">
                                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-stone-500 shadow-sm ring-1 ring-stone-200">
                                    {item.label}
                                  </span>
                                </div>
                              );
                            const { message, first, last } = item;
                            const mine = message.senderId === currentUser.id;
                            const deleted = Boolean(message.deletedAt);
                            const forwarded = parseForwarded(message.body);
                            const sticker = deleted ? null : stickerFromBody(forwarded.body);
                            const canEdit =
                              mine &&
                              !deleted &&
                              !sticker &&
                              !forwarded.from &&
                              Date.now() - new Date(message.createdAt).getTime() <= 15 * 60 * 1000;
                            const receipt = receipts[message.id];
                            const senderName = memberNames[message.senderId];
                            const showSender = isGroup && !mine && first;
                            const bubble = sticker
                              ? 'bg-transparent'
                              : deleted
                                ? 'border border-stone-200 bg-stone-100 text-stone-500'
                                : mine
                                  ? `bg-emerald-600 text-white ${last ? 'rounded-br-md' : ''}`
                                  : `bg-white text-stone-800 ring-1 ring-stone-200 ${last ? 'rounded-bl-md' : ''}`;
                            return (
                              <div
                                key={message.id}
                                id={`chat-message-${message.id}`}
                                className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'} ${first ? 'mt-3' : 'mt-0.5'}`}
                              >
                                {isGroup && !mine && (
                                  <span className="w-8 shrink-0">
                                    {last && (
                                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-xs font-bold text-sky-800">
                                        {(senderName || '?').slice(0, 1).toUpperCase()}
                                      </span>
                                    )}
                                  </span>
                                )}
                                <div
                                  // Focável para mostrar as ações ao tocar no celular (sem hover).
                                  // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                                  tabIndex={0}
                                  className={`group relative max-w-[78%] rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 text-[14px] leading-snug ${sticker ? '' : 'px-3.5 py-2 shadow-sm'} ${bubble}`}
                                >
                                  {showSender && senderName && !sticker && (
                                    <p className="mb-0.5 text-xs font-bold text-sky-700">
                                      {senderName}
                                    </p>
                                  )}
                                  {!deleted && forwarded.from && (
                                    <p
                                      className={`mb-1 flex items-center gap-1 text-[11px] italic ${mine ? 'text-emerald-100' : 'text-stone-500'}`}
                                    >
                                      <Forward className="h-3 w-3" /> Encaminhada · original de{' '}
                                      {forwarded.from}
                                    </p>
                                  )}
                                  {editingMessageId === message.id ? (
                                    <div className="min-w-56 space-y-2">
                                      <textarea
                                        aria-label="Editar mensagem"
                                        value={editDraft}
                                        maxLength={4000}
                                        onChange={(event) => setEditDraft(event.target.value)}
                                        onKeyDown={(event) => {
                                          if (event.key === 'Escape') cancelEditMessage();
                                          if (event.key === 'Enter' && !event.shiftKey) {
                                            event.preventDefault();
                                            void handleEditMessage(message.id);
                                          }
                                        }}
                                        className="max-h-32 min-h-16 w-full resize-y rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-stone-900 outline-none"
                                      />
                                      <div className="flex justify-end gap-2 text-xs">
                                        <button
                                          type="button"
                                          onClick={cancelEditMessage}
                                          className="rounded px-2 py-1 text-stone-100 hover:bg-emerald-700"
                                        >
                                          Cancelar
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleEditMessage(message.id)}
                                          disabled={
                                            !editDraft.trim() || messageActionId === message.id
                                          }
                                          className="rounded bg-white px-2 py-1 font-semibold text-emerald-800 disabled:opacity-50"
                                        >
                                          Salvar
                                        </button>
                                      </div>
                                    </div>
                                  ) : sticker ? (
                                    <div
                                      className={`flex w-40 flex-col items-center justify-center rounded-3xl bg-gradient-to-br p-4 text-center shadow-md ${sticker.tone}`}
                                      role="img"
                                      aria-label={`Figurinha: ${sticker.text}`}
                                    >
                                      <span className="text-5xl leading-none">{sticker.emoji}</span>
                                      <span className="mt-2 text-base font-black leading-tight">
                                        {sticker.text}
                                      </span>
                                    </div>
                                  ) : (
                                    <>
                                      {(deleted ||
                                        !['📎 Anexo', VOICE_BODY].includes(forwarded.body)) && (
                                        <>
                                          {!deleted && message.replyPreviewBody && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                message.replyToMessageId &&
                                                document
                                                  .getElementById(
                                                    `chat-message-${message.replyToMessageId}`
                                                  )
                                                  ?.scrollIntoView({
                                                    behavior: 'smooth',
                                                    block: 'center',
                                                  })
                                              }
                                              className={`mb-1.5 block w-full rounded-lg border-l-4 px-2 py-1 text-left text-xs ${mine ? 'border-emerald-200 bg-emerald-700/40 text-emerald-50' : 'border-emerald-500 bg-stone-100 text-stone-600'}`}
                                              aria-label="Abrir mensagem citada"
                                            >
                                              <span className="block font-semibold">
                                                {message.replyPreviewSenderName ??
                                                  'Mensagem citada'}
                                              </span>
                                              <span className="block truncate">
                                                {previewText(message.replyPreviewBody)}
                                              </span>
                                            </button>
                                          )}
                                          <p
                                            className={`whitespace-pre-wrap break-words ${deleted ? 'italic' : ''}`}
                                          >
                                            {deleted
                                              ? 'Mensagem excluída'
                                              : renderBody(forwarded.body, mine)}
                                          </p>
                                          {!deleted &&
                                            extractRecordRefs(forwarded.body).map((recordRef) => (
                                              <ChatRecordCard
                                                key={recordRef.token}
                                                recordRef={recordRef}
                                                mine={mine}
                                                onOpen={(rota) => {
                                                  closeChat();
                                                  navigateInsideApp(rota);
                                                }}
                                              />
                                            ))}
                                        </>
                                      )}
                                      {!deleted && (attachments[message.id]?.length ?? 0) > 0 && (
                                        <div className="mt-2 space-y-1.5">
                                          {attachments[message.id].map((attachment) =>
                                            attachment.mimeType.startsWith('audio/') &&
                                            attachment.signedUrl ? (
                                              <ChatAudioPlayer
                                                key={attachment.id}
                                                id={attachment.id}
                                                src={attachment.signedUrl}
                                                mine={mine}
                                              />
                                            ) : attachment.mimeType.startsWith('image/') &&
                                              attachment.signedUrl ? (
                                              <a
                                                key={attachment.id}
                                                href={attachment.signedUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="block overflow-hidden rounded-lg border border-white/30 bg-white/10"
                                              >
                                                <img
                                                  src={attachment.signedUrl}
                                                  alt={attachment.fileName}
                                                  className="max-h-60 w-full object-cover"
                                                />
                                                <span className="block truncate px-2 py-1 text-xs">
                                                  {attachment.fileName}
                                                </span>
                                              </a>
                                            ) : (
                                              <a
                                                key={attachment.id}
                                                href={attachment.signedUrl ?? '#'}
                                                target="_blank"
                                                rel="noreferrer"
                                                className={`flex items-center gap-2 rounded-xl p-2 ${mine ? 'bg-emerald-700/40' : 'bg-stone-50 ring-1 ring-stone-200'}`}
                                              >
                                                <FileText className="h-7 w-7 shrink-0 text-red-500" />
                                                <span className="min-w-0 flex-1">
                                                  <span className="block truncate text-xs font-semibold">
                                                    {attachment.fileName}
                                                  </span>
                                                  <span className="block text-[10px] opacity-75">
                                                    {formatFileSize(attachment.sizeBytes)}
                                                  </span>
                                                </span>
                                                <Download className="h-4 w-4 shrink-0" />
                                              </a>
                                            )
                                          )}
                                        </div>
                                      )}
                                    </>
                                  )}
                                  {!deleted && editingMessageId !== message.id && (
                                    <div className="pointer-events-none absolute -top-3 right-2 z-10 flex gap-1 rounded-lg border border-stone-200 bg-white p-1 text-stone-600 opacity-0 shadow-md transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handlePinMessage(
                                            pinned?.messageId === message.id ? null : message.id
                                          )
                                        }
                                        className="rounded p-1 hover:bg-stone-100"
                                        aria-label={
                                          pinned?.messageId === message.id
                                            ? 'Desafixar mensagem'
                                            : 'Fixar mensagem no topo'
                                        }
                                      >
                                        <Pin className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setForwarding(message);
                                          setForwardTargets([]);
                                          setForwardSearch('');
                                        }}
                                        className="rounded p-1 hover:bg-stone-100"
                                        aria-label="Encaminhar mensagem"
                                      >
                                        <Forward className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReplyingTo(message);
                                          window.setTimeout(() => composerRef.current?.focus(), 0);
                                        }}
                                        className="rounded p-1 hover:bg-stone-100"
                                        aria-label="Responder mensagem"
                                      >
                                        <Reply className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setReactionPickerMessageId((current) =>
                                            current === message.id ? null : message.id
                                          )
                                        }
                                        className="rounded p-1 hover:bg-stone-100"
                                        aria-label="Reagir à mensagem"
                                      >
                                        <SmilePlus className="h-3.5 w-3.5" />
                                      </button>
                                      {canEdit && (
                                        <button
                                          type="button"
                                          onClick={() => beginEditMessage(message)}
                                          className="rounded p-1 hover:bg-stone-100"
                                          aria-label="Editar mensagem"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                      {mine && (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteMessageId(message.id)}
                                          disabled={messageActionId === message.id}
                                          className="rounded p-1 text-red-600 hover:bg-red-50 disabled:opacity-50"
                                          aria-label="Excluir mensagem"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                  {(last || sticker) && (
                                    <p
                                      className={`mt-1 flex items-center justify-end gap-1 text-right text-[10px] ${mine && !deleted && !sticker ? 'text-emerald-100' : 'text-stone-400'}`}
                                    >
                                      {timeLabel(message.createdAt)}
                                      {message.editedAt && !deleted && <span>editada</span>}
                                      {mine &&
                                        !deleted &&
                                        (receipt?.fullyRead ? (
                                          <CheckCheck
                                            className={`h-3.5 w-3.5 ${sticker ? 'text-sky-600' : 'text-sky-200'}`}
                                            aria-label="Lida"
                                          />
                                        ) : isGroup && (receipt?.readByCount ?? 0) > 0 ? (
                                          <span className="flex items-center gap-0.5">
                                            <CheckCheck className="h-3.5 w-3.5" aria-hidden />
                                            lida por {receipt?.readByCount}
                                          </span>
                                        ) : (
                                          <Check className="h-3.5 w-3.5" aria-label="Enviada" />
                                        ))}
                                    </p>
                                  )}
                                  {!deleted && (reactions[message.id]?.length ?? 0) > 0 && (
                                    <div className="mt-1.5 flex flex-wrap gap-1">
                                      {reactions[message.id].map((reaction) => (
                                        <button
                                          key={reaction.emoji}
                                          type="button"
                                          onClick={() =>
                                            void handleToggleReaction(message.id, reaction.emoji)
                                          }
                                          className={`rounded-full border px-1.5 py-0.5 text-xs ${reaction.reactedByMe ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-stone-200 bg-white text-stone-700'}`}
                                          aria-label={`${reaction.reactedByMe ? 'Remover' : 'Adicionar'} reação ${reaction.emoji}`}
                                        >
                                          {reaction.emoji} {reaction.count}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                  {reactionPickerMessageId === message.id && (
                                    <div
                                      className={`absolute bottom-full z-20 mb-2 flex flex-col gap-1 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xl ${mine ? 'right-0' : 'left-0'}`}
                                    >
                                      <div className="flex gap-1">
                                        {QUICK_REACTIONS.map((emoji) => (
                                          <button
                                            key={emoji}
                                            type="button"
                                            onClick={() =>
                                              void handleToggleReaction(message.id, emoji)
                                            }
                                            className="rounded-lg p-1 text-lg hover:bg-stone-100"
                                            aria-label={`Reagir com ${emoji}`}
                                          >
                                            {emoji}
                                          </button>
                                        ))}
                                        <button
                                          type="button"
                                          onClick={() => setShowAllEmojis((value) => !value)}
                                          className="rounded-lg px-2 text-xs font-bold text-stone-500 hover:bg-stone-100"
                                          aria-label="Mais reações"
                                        >
                                          <Plus className="h-4 w-4" />
                                        </button>
                                      </div>
                                      {showAllEmojis && (
                                        <ChatEmojiPicker
                                          onPick={(emoji) => {
                                            setShowAllEmojis(false);
                                            void handleToggleReaction(message.id, emoji);
                                          }}
                                        />
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                          {typingUserIds.size > 0 && (
                            <div
                              className="mt-3 flex items-center gap-2 text-xs font-medium text-emerald-700"
                              aria-live="polite"
                            >
                              <span className="flex gap-0.5 rounded-full bg-white px-2.5 py-2 shadow-sm ring-1 ring-stone-200">
                                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500" />
                                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:120ms]" />
                                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:240ms]" />
                              </span>
                              {selected.conversationType === 'direct'
                                ? `${selected.contactName} está digitando…`
                                : `${typingUserIds.size === 1 ? 'Uma pessoa está' : `${typingUserIds.size} pessoas estão`} digitando…`}
                            </div>
                          )}
                          <div ref={endRef} />
                        </div>
                      )}
                    </div>
                    {newBelow > 0 && (
                      <button
                        type="button"
                        onClick={scrollToBottom}
                        className="absolute bottom-36 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-lg"
                      >
                        <ChevronDown className="h-4 w-4" />
                        {newBelow} nova{newBelow > 1 ? 's' : ''} mensage{newBelow > 1 ? 'ns' : 'm'}
                      </button>
                    )}
                    <footer
                      className={`relative border-t bg-white p-3 ${draggingFile ? 'border-emerald-500 ring-2 ring-inset ring-emerald-400' : 'border-stone-200'}`}
                      onDragEnter={(event) => {
                        event.preventDefault();
                        setDraggingFile(true);
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node))
                          setDraggingFile(false);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        setDraggingFile(false);
                        addPendingFiles(Array.from(event.dataTransfer.files));
                      }}
                    >
                      {draggingFile && (
                        <div className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-emerald-50/95 text-sm font-bold text-emerald-800">
                          Solte os arquivos para anexar
                        </div>
                      )}
                      {pendingFiles.length > 0 && (
                        <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
                          {pendingFiles.map((file, index) => (
                            <div
                              key={`${file.name}-${file.size}-${index}`}
                              className="flex max-w-48 shrink-0 items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs"
                            >
                              <Paperclip className="h-4 w-4 shrink-0 text-emerald-700" />
                              <span className="min-w-0 flex-1 truncate">{file.name}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingFiles((current) =>
                                    current.filter((_, itemIndex) => itemIndex !== index)
                                  )
                                }
                                aria-label={`Remover ${file.name}`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {showEmojis && (
                        <div className="mb-2 rounded-2xl border border-stone-200 bg-white p-2 shadow-sm">
                          <div className="mb-2 flex items-center gap-1 border-b border-stone-100 pb-2">
                            {(
                              [
                                ['emojis', 'Emojis', Smile],
                                ['figurinhas', 'Figurinhas', Sticker],
                              ] as const
                            ).map(([id, label, Icon]) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => setEmojiTab(id)}
                                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${emojiTab === id ? 'bg-emerald-100 text-emerald-800' : 'text-stone-500 hover:bg-stone-100'}`}
                              >
                                <Icon className="h-4 w-4" /> {label}
                              </button>
                            ))}
                          </div>
                          {emojiTab === 'figurinhas' ? (
                            <div className="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
                              {CHAT_STICKERS.map((sticker) => (
                                <button
                                  key={sticker.id}
                                  type="button"
                                  onClick={() => void sendSticker(sticker.id)}
                                  className={`flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br p-2 text-center shadow-sm transition-transform hover:scale-105 ${sticker.tone}`}
                                  aria-label={`Enviar figurinha ${sticker.text}`}
                                >
                                  <span className="text-3xl leading-none">{sticker.emoji}</span>
                                  <span className="mt-1 text-[11px] font-black leading-tight">
                                    {sticker.text}
                                  </span>
                                </button>
                              ))}
                            </div>
                          ) : showAllEmojis && reactionPickerMessageId === null ? (
                            <div>
                              <button
                                type="button"
                                onClick={() => setShowAllEmojis(false)}
                                className="mb-2 flex items-center gap-1 text-xs font-bold text-stone-500"
                              >
                                <ArrowLeft className="h-3.5 w-3.5" /> Favoritos
                              </button>
                              <ChatEmojiPicker onPick={insertEmoji} />
                            </div>
                          ) : (
                            <>
                              <div className="mb-2 flex gap-1 overflow-x-auto pb-1">
                                {(Object.keys(EMOJI_CATEGORIES) as EmojiCategory[]).map(
                                  (category) => (
                                    <button
                                      key={category}
                                      type="button"
                                      onClick={() => setEmojiCategory(category)}
                                      disabled={
                                        category === 'recentes' && recentEmojis.length === 0
                                      }
                                      className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold capitalize ${emojiCategory === category ? 'bg-emerald-100 text-emerald-800' : 'text-stone-500 hover:bg-stone-100'} disabled:opacity-40`}
                                    >
                                      {category}
                                    </button>
                                  )
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReactionPickerMessageId(null);
                                    setShowAllEmojis(true);
                                  }}
                                  className="whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                                >
                                  Todos os emojis
                                </button>
                              </div>
                              <div className="grid max-h-40 grid-cols-8 gap-1 overflow-y-auto sm:grid-cols-10">
                                {(emojiCategory === 'recentes'
                                  ? recentEmojis
                                  : EMOJI_CATEGORIES[emojiCategory]
                                ).map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => insertEmoji(emoji)}
                                    className="rounded-lg p-1.5 text-xl hover:bg-stone-100"
                                    aria-label={`Adicionar ${emoji}`}
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                      {mention && mentionCandidates.length > 0 && (
                        <div
                          role="listbox"
                          aria-label="Mencionar participante"
                          className="mb-2 w-64 rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-stone-200"
                        >
                          <p className="px-2 py-1 text-[11px] font-bold uppercase text-stone-400">
                            Mencionar
                          </p>
                          {mentionCandidates.map((candidate, index) => (
                            <button
                              key={candidate.id}
                              type="button"
                              role="option"
                              aria-selected={index === mention.index}
                              onMouseDown={(event) => {
                                event.preventDefault();
                                insertMention(candidate.name);
                              }}
                              className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm ${index === mention.index ? 'bg-emerald-50' : 'hover:bg-stone-50'}`}
                            >
                              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                                {candidate.name.slice(0, 1).toUpperCase()}
                              </span>
                              <b className="truncate">{candidate.name}</b>
                            </button>
                          ))}
                        </div>
                      )}
                      {replyingTo && (
                        <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-emerald-500 bg-stone-100 px-3 py-2 text-xs text-stone-600">
                          <Reply className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <div className="min-w-0 flex-1">
                            <span className="block font-semibold text-emerald-700">
                              Respondendo à mensagem
                            </span>
                            <span className="block truncate">{previewText(replyingTo.body)}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setReplyingTo(null)}
                            className="rounded p-1 hover:bg-stone-200"
                            aria-label="Cancelar resposta"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                      {recorder.error && recorder.state !== 'recording' && (
                        <p className="mb-2 text-xs font-semibold text-red-700">{recorder.error}</p>
                      )}
                      {recorder.state === 'recording' ? (
                        <div
                          className="flex items-center gap-3 rounded-2xl bg-red-50 p-1.5 ring-1 ring-red-200"
                          role="status"
                          aria-label="Gravando mensagem de voz"
                        >
                          <button
                            type="button"
                            onClick={recorder.cancel}
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-red-600 hover:bg-red-100"
                            aria-label="Cancelar gravação"
                          >
                            <Trash2 className="h-5 w-5" />
                          </button>
                          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
                          <span className="font-mono text-sm font-bold text-red-700">
                            {formatDuration(recorder.seconds)}
                          </span>
                          <span className="ml-auto hidden text-xs text-red-700 sm:inline">
                            Gravando… máx. {MAX_VOICE_SECONDS / 60} min
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void recorder.stop().then((file) => file && void sendVoice(file))
                            }
                            className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 sm:ml-0"
                            aria-label="Enviar mensagem de voz"
                          >
                            <Send className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-end gap-1 rounded-2xl bg-stone-50 p-1.5 ring-1 ring-stone-200 focus-within:ring-emerald-400">
                          <input
                            ref={fileInputRef}
                            type="file"
                            multiple
                            className="sr-only"
                            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,text/csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                            onChange={(event) => {
                              addPendingFiles(Array.from(event.target.files ?? []));
                              event.target.value = '';
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className={iconButton}
                            aria-label="Anexar arquivos"
                          >
                            <Paperclip className="h-5 w-5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowEmojis((value) => !value)}
                            className={`${iconButton} ${showEmojis ? 'bg-emerald-100 text-emerald-700' : ''}`}
                            aria-label="Escolher emoji"
                          >
                            <Smile className="h-5 w-5" />
                          </button>
                          <textarea
                            ref={composerRef}
                            aria-label="Mensagem do chat"
                            value={draft}
                            onChange={(event) => {
                              handleDraftChange(event.target.value);
                              const found = mentionQueryAt(
                                event.target.value,
                                event.target.selectionStart ?? event.target.value.length
                              );
                              setMention(found ? { ...found, index: 0 } : null);
                            }}
                            onKeyDown={(event) => {
                              if (mention && mentionCandidates.length > 0) {
                                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                                  event.preventDefault();
                                  const step = event.key === 'ArrowDown' ? 1 : -1;
                                  setMention({
                                    ...mention,
                                    index:
                                      (mention.index + step + mentionCandidates.length) %
                                      mentionCandidates.length,
                                  });
                                  return;
                                }
                                if (event.key === 'Enter' || event.key === 'Tab') {
                                  event.preventDefault();
                                  insertMention(mentionCandidates[mention.index].name);
                                  return;
                                }
                                if (event.key === 'Escape') {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  setMention(null);
                                  return;
                                }
                              }
                              if (event.key === 'Enter' && !event.shiftKey) {
                                event.preventDefault();
                                void handleSend();
                              }
                            }}
                            rows={1}
                            className="max-h-36 min-h-9 flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm leading-5 outline-none transition-[height]"
                            placeholder="Mensagem"
                          />
                          {canRecordVoice && !draft.trim() && pendingFiles.length === 0 && (
                            <button
                              type="button"
                              onClick={() => void recorder.start()}
                              disabled={uploadingFiles}
                              className={iconButton}
                              aria-label="Gravar mensagem de voz"
                              title="Gravar mensagem de voz"
                            >
                              <Mic className="h-5 w-5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleSend()}
                            disabled={
                              (!draft.trim() && pendingFiles.length === 0) || uploadingFiles
                            }
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 disabled:bg-stone-300"
                            aria-label="Enviar mensagem"
                          >
                            {uploadingFiles ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Send className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      )}
                      {(uploadingFiles || draft.length > 3500) && (
                        <p className="mt-1 text-right text-[10px] text-stone-400">
                          {uploadingFiles
                            ? `Enviando ${pendingFiles.length} arquivo(s)...`
                            : `${draft.length}/4000`}
                        </p>
                      )}
                    </footer>
                  </div>
                  {showDetails && (
                    <aside className="hidden w-64 shrink-0 overflow-y-auto border-l border-stone-200 p-4 xl:block">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-black text-stone-900">Detalhes</p>
                        <button
                          type="button"
                          onClick={() => setShowDetails(false)}
                          aria-label="Fechar detalhes"
                          className="rounded p-1 text-stone-400 hover:bg-stone-100"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {isGroup && Object.keys(memberNames).length > 0 && (
                        <>
                          <p className="mt-4 text-[11px] font-bold uppercase text-stone-400">
                            Participantes
                          </p>
                          {Object.entries(memberNames).map(([id, name]) => (
                            <div key={id} className="mt-2 flex items-center gap-2">
                              {renderAvatar(
                                { conversationType: 'direct', contactId: id, contactName: name },
                                'h-8 w-8 text-xs'
                              )}
                              <span className="truncate text-xs font-semibold">
                                {id === currentUser.id ? 'Você' : name}
                              </span>
                            </div>
                          ))}
                        </>
                      )}
                      <p className="mt-5 text-[11px] font-bold uppercase text-stone-400">
                        Arquivos
                      </p>
                      {conversationFiles.length === 0 ? (
                        <p className="mt-2 text-xs text-stone-400">Nenhum arquivo enviado.</p>
                      ) : (
                        conversationFiles.map((file) => (
                          <a
                            key={file.id}
                            href={file.signedUrl ?? '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 flex items-center gap-2 rounded-lg bg-stone-50 p-2 text-xs hover:bg-stone-100"
                          >
                            <FileText className="h-4 w-4 shrink-0 text-stone-400" />
                            <span className="truncate">{file.fileName}</span>
                          </a>
                        ))
                      )}
                    </aside>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center bg-stone-50 text-center text-sm text-stone-500">
                <span className="mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-100 text-emerald-700">
                  <MessageCircle className="h-8 w-8" />
                </span>
                <p className="font-bold text-stone-700">Suas conversas</p>
                <p>Escolha uma conversa ou comece uma nova.</p>
                <button
                  type="button"
                  onClick={closeChat}
                  className={`absolute right-3 top-3 hidden sm:flex ${iconButton}`}
                  aria-label="Fechar chat"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            )}
          </div>
          {forwarding && (
            <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
              <button
                type="button"
                className="absolute inset-0 cursor-default bg-black/40"
                onClick={() => !sendingForward && setForwarding(null)}
                aria-label="Fechar encaminhar"
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="forward-title"
                className="relative flex max-h-[85%] w-full max-w-sm flex-col rounded-2xl bg-white p-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 id="forward-title" className="font-black text-stone-900">
                    Encaminhar mensagem
                  </h3>
                  <button
                    type="button"
                    onClick={() => setForwarding(null)}
                    disabled={sendingForward}
                    aria-label="Fechar encaminhar"
                    className="rounded p-1 text-stone-400 hover:bg-stone-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2 line-clamp-2 rounded-xl bg-stone-50 p-2 text-xs text-stone-600 ring-1 ring-stone-200">
                  {previewText(forwarding.body) || 'Anexo'}
                </p>
                <label className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 ring-1 ring-stone-200 focus-within:ring-emerald-400">
                  <Search className="h-4 w-4 text-stone-400" />
                  <input
                    value={forwardSearch}
                    onChange={(event) => setForwardSearch(event.target.value)}
                    placeholder="Buscar conversa"
                    aria-label="Buscar conversa para encaminhar"
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </label>
                <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
                  {filterConversations(conversations, 'todas', forwardSearch).map((item) => {
                    const checked = forwardTargets.includes(item.conversationId);
                    return (
                      <label
                        key={item.conversationId}
                        className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-stone-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setForwardTargets((current) =>
                              checked
                                ? current.filter((id) => id !== item.conversationId)
                                : [...current, item.conversationId]
                            )
                          }
                          className="h-4 w-4 accent-emerald-600"
                        />
                        {renderAvatar(item, 'h-8 w-8 text-xs')}
                        <span className="truncate text-sm font-semibold">{item.contactName}</span>
                      </label>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => void handleForward()}
                  disabled={forwardTargets.length === 0 || sendingForward}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2 text-sm font-bold text-white disabled:bg-stone-300"
                >
                  {sendingForward && <Loader2 className="h-4 w-4 animate-spin" />}
                  {forwardTargets.length > 1
                    ? `Encaminhar para ${forwardTargets.length} conversas`
                    : 'Encaminhar'}
                </button>
              </div>
            </div>
          )}
          {confirmDeleteMessageId && (
            <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
              <button
                type="button"
                className="absolute inset-0 cursor-default bg-black/40"
                onClick={() => setConfirmDeleteMessageId(null)}
                aria-label="Cancelar exclusão da mensagem"
              />
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-message-title"
                className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
              >
                <h3 id="delete-message-title" className="text-lg font-bold text-stone-900">
                  Excluir esta mensagem?
                </h3>
                <p className="mt-2 text-sm text-stone-600">
                  Ela será apagada para todos da conversa.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMessageId(null)}
                    className="rounded-xl px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMessage(confirmDeleteMessageId)}
                    className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
                  >
                    Excluir para todos
                  </button>
                </div>
              </div>
            </div>
          )}
          {showGroupSettings && selected?.conversationType === 'group' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-4">
              <button
                type="button"
                className="absolute inset-0 cursor-default bg-black/40"
                onClick={() => !savingGroupSettings && setShowGroupSettings(false)}
                aria-label="Fechar configurações do grupo"
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="group-settings-title"
                className="relative flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-stone-200 p-4">
                  <div>
                    <h3 id="group-settings-title" className="font-bold text-stone-900">
                      Gerenciar grupo
                    </h3>
                    <p className="text-xs text-stone-500">Nome e participantes da conversa</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGroupSettings(false)}
                    disabled={savingGroupSettings}
                    aria-label="Fechar configurações do grupo"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                {loadingGroupSettings ? (
                  <div className="flex justify-center p-10">
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                  </div>
                ) : (
                  <>
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                      <label className="block text-sm font-semibold text-stone-700">
                        Nome do grupo
                        <input
                          value={groupSettingsName}
                          maxLength={80}
                          disabled={!groupSettingsMembers.some((member) => member.canManage)}
                          onChange={(event) => setGroupSettingsName(event.target.value)}
                          className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 font-normal outline-none focus:border-emerald-500 disabled:bg-stone-100"
                        />
                      </label>
                      <div>
                        <p className="mb-2 text-sm font-semibold text-stone-700">Participantes</p>
                        <div className="space-y-1">
                          {groupSettingsMembers
                            .filter((member) => member.participantRole !== 'member')
                            .map((member) => (
                              <div
                                key={member.id}
                                className="flex items-center gap-3 rounded-xl bg-stone-50 p-3"
                              >
                                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-700">
                                  {member.name.slice(0, 1).toUpperCase()}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-semibold">
                                    {member.name}
                                  </span>
                                  <span className="text-xs text-stone-500">
                                    {member.participantRole === 'owner'
                                      ? 'Proprietário'
                                      : 'Administrador'}
                                  </span>
                                </span>
                                <span className="text-xs font-semibold text-stone-400">
                                  Protegido
                                </span>
                              </div>
                            ))}
                          {groupSettingsContacts
                            .filter(
                              (contact) =>
                                !groupSettingsMembers.some(
                                  (member) =>
                                    member.id === contact.id && member.participantRole !== 'member'
                                )
                            )
                            .map((contact) => {
                              const checked = groupSettingsSelectedIds.includes(contact.id);
                              const canManage = groupSettingsMembers.some(
                                (member) => member.canManage
                              );
                              return (
                                <label
                                  key={contact.id}
                                  className="flex cursor-pointer items-center gap-3 rounded-xl p-3 hover:bg-stone-50"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!canManage}
                                    onChange={() =>
                                      setGroupSettingsSelectedIds((current) =>
                                        checked
                                          ? current.filter((id) => id !== contact.id)
                                          : [...current, contact.id]
                                      )
                                    }
                                    className="h-4 w-4 accent-emerald-600"
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold">
                                      {contact.name}
                                    </span>
                                    <span className="block truncate text-xs text-stone-500">
                                      {contact.nickname || contact.role}
                                    </span>
                                  </span>
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 border-t border-stone-200 p-4">
                      <button
                        type="button"
                        onClick={() => setShowGroupSettings(false)}
                        disabled={savingGroupSettings}
                        className="rounded-xl px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100"
                      >
                        Cancelar
                      </button>
                      {groupSettingsMembers.some((member) => member.canManage) && (
                        <button
                          type="button"
                          onClick={() => void saveGroupSettings()}
                          disabled={savingGroupSettings || groupSettingsName.trim().length < 2}
                          className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:bg-stone-300"
                        >
                          {savingGroupSettings && <Loader2 className="h-4 w-4 animate-spin" />}
                          Salvar grupo
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
          {confirmConversationDeletion && selected && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-4">
              <button
                type="button"
                className="absolute inset-0 cursor-default bg-black/40"
                onClick={() => !deletingConversation && setConfirmConversationDeletion(false)}
                aria-label="Cancelar exclusão da conversa"
              />
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-conversation-title"
                className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-600">
                  <Trash2 className="h-5 w-5" />
                </div>
                <h3
                  id="delete-conversation-title"
                  className="mt-4 text-lg font-bold text-stone-900"
                >
                  Excluir esta conversa?
                </h3>
                <p className="mt-2 text-sm leading-5 text-stone-600">
                  Ela será removida somente para você. Os outros participantes continuarão com o
                  histórico. Se chegar uma nova mensagem, a conversa reaparecerá sem as mensagens
                  anteriores.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmConversationDeletion(false)}
                    disabled={deletingConversation}
                    className="rounded-xl px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConversation()}
                    disabled={deletingConversation}
                    className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:bg-red-300"
                  >
                    {deletingConversation && <Loader2 className="h-4 w-4 animate-spin" />}
                    Excluir conversa
                  </button>
                </div>
              </div>
            </div>
          )}
          {showProfile && profile && (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
              <button
                type="button"
                className="absolute inset-0 cursor-default bg-black/30"
                onClick={() => setShowProfile(false)}
                aria-label="Fechar perfil"
              />
              <div className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-lg font-bold text-emerald-700">
                      {profile.avatarUrl ? (
                        <img
                          src={profile.avatarUrl}
                          alt=""
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        profile.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <div>
                      <h3 className="font-bold text-stone-900">{profile.name}</h3>
                      <p className="text-xs text-stone-500">{profile.jobTitle || profile.role}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowProfile(false)}
                    aria-label="Fechar perfil"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <dl className="mt-5 space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold uppercase text-stone-400">E-mail</dt>
                    <dd>{profile.email}</dd>
                  </div>
                  {profile.phone && (
                    <div>
                      <dt className="text-xs font-semibold uppercase text-stone-400">Telefone</dt>
                      <dd>{profile.phone}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs font-semibold uppercase text-stone-400">Status</dt>
                    <dd>
                      {onlineUserIds.has(profile.id) ? 'Online' : 'Offline'} ·{' '}
                      {profile.chatStatusMessage || statusLabel(profile.chatStatus)}
                    </dd>
                  </div>
                </dl>
                {profile.id === currentUser.id && (
                  <label className="mt-5 block cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-center text-sm font-bold text-white hover:bg-emerald-700">
                    Escolher foto
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(event) => void changeAvatar(event.target.files?.[0])}
                    />
                  </label>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
