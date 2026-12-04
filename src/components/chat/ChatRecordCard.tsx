import React, { useEffect, useState } from 'react';
import { FileText, Loader2, Truck } from 'lucide-react';
import { getChatRecordSummary, type ChatRecordSummary } from '../../services/chatService';
import type { RecordRef } from './chatFormat';

// Mesmo registro citado várias vezes na conversa: busca uma vez só.
const cache = new Map<string, Promise<ChatRecordSummary | null>>();

const loadRecord = (ref: RecordRef) => {
  const key = `${ref.kind}:${ref.numero}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      Promise.resolve()
        .then(() => getChatRecordSummary(ref.kind, ref.numero))
        .catch(() => null)
    );
  }
  return cache.get(key)!;
};

/** Cartão de uma carga (#CAR-…) ou pedido (#PV-…) citado na mensagem. */
export default function ChatRecordCard({
  recordRef,
  mine,
  onOpen,
}: {
  recordRef: RecordRef;
  mine: boolean;
  onOpen: (rota: string) => void;
}) {
  const [state, setState] = useState<ChatRecordSummary | null | 'loading'>('loading');

  useEffect(() => {
    let active = true;
    setState('loading');
    void loadRecord(recordRef).then((record) => active && setState(record));
    return () => {
      active = false;
    };
  }, [recordRef]);

  const isLoad = recordRef.kind === 'carregamento';
  const Icon = isLoad ? Truck : FileText;
  const box = mine
    ? 'bg-emerald-700/50 text-white'
    : isLoad
      ? 'bg-orange-50 ring-1 ring-orange-200 text-stone-800'
      : 'bg-emerald-50 ring-1 ring-emerald-200 text-stone-800';
  const iconBox = mine
    ? 'bg-white text-emerald-700'
    : isLoad
      ? 'bg-orange-500 text-white'
      : 'bg-emerald-600 text-white';

  return (
    <div className={`mt-2 flex items-center gap-3 rounded-xl p-2.5 ${box}`}>
      <span className={`shrink-0 rounded-lg p-2 ${iconBox}`}>
        <Icon className="h-4 w-4" />
      </span>
      {state === 'loading' ? (
        <Loader2 className="h-4 w-4 animate-spin opacity-60" />
      ) : state === null ? (
        <p className="text-xs opacity-80">
          {recordRef.token.slice(1)} não encontrado ou sem acesso.
        </p>
      ) : (
        <>
          <span className="min-w-0 flex-1 text-xs">
            <span className="block truncate font-black">
              {state.titulo} · {state.situacao}
            </span>
            <span className="block truncate opacity-80">{state.detalhe}</span>
          </span>
          <button
            type="button"
            onClick={() => onOpen(state.rota)}
            className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold underline-offset-2 hover:underline"
          >
            Abrir
          </button>
        </>
      )}
    </div>
  );
}
