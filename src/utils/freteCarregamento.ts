import type { Carregamento } from '../types/carregamento';

/**
 * Frete do carregamento. O banco guarda o R$ por tonelada
 * (valor_frete_unitario) e o total previsto (valor_frete = R$/t × quantidade).
 * O frete pago é o R$/t vezes o que de fato foi carregado.
 */
const num = (value: unknown) => Number(value) || 0;

/** R$ por tonelada (0 sem frete informado). */
export function fretePorTonelada(item: Pick<Carregamento, 'valor_frete_unitario'>): number {
  return num(item.valor_frete_unitario);
}

/** Total previsto: R$/t × quantidade solicitada (sem o que foi cancelado). */
export function fretePrevisto(
  item: Pick<Carregamento, 'valor_frete_unitario' | 'quantidade_total' | 'quantidade_cancelada'>
): number {
  const toneladas = Math.max(0, num(item.quantidade_total) - num(item.quantidade_cancelada));
  return round2(fretePorTonelada(item) * toneladas);
}

/** Frete pago: R$/t × toneladas carregadas. */
export function fretePago(
  item: Pick<Carregamento, 'valor_frete_unitario' | 'quantidade_carregada'>
): number {
  return round2(fretePorTonelada(item) * num(item.quantidade_carregada));
}

/** Ainda a pagar: R$/t × saldo que falta carregar (carregamentos não cancelados). */
export function freteAPagar(
  item: Pick<
    Carregamento,
    | 'valor_frete_unitario'
    | 'quantidade_total'
    | 'quantidade_cancelada'
    | 'quantidade_carregada'
    | 'status'
  >
): number {
  if (item.status === 'cancelado' || item.status === 'carregado') return 0;
  const saldo = Math.max(
    0,
    num(item.quantidade_total) - num(item.quantidade_cancelada) - num(item.quantidade_carregada)
  );
  return round2(fretePorTonelada(item) * saldo);
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}
