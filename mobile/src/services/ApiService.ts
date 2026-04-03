/**
 * HTTP client for the FastAPI backend.
 */

import { API } from '../config/Config';
import type { Peer, Bid, Trade, ClearingResult, Mechanism } from '../types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API.BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

// ── Registration ─────────────────────────────────────────────────────

export function registerPeer(peer: Peer) {
  return request<{ status: string; peer_id: string }>('/api/register', {
    method: 'POST',
    body: JSON.stringify({
      id: peer.id,
      name: peer.name,
      role: peer.role,
      capacity_kw: peer.capacityKw,
    }),
  });
}

// ── Bids ─────────────────────────────────────────────────────────────

export function submitBid(bid: Bid) {
  return request<{ status: string }>('/api/bid', {
    method: 'POST',
    body: JSON.stringify({
      peer_id: bid.peerId,
      round: bid.round,
      side: bid.side,
      quantity_kw: bid.quantityKw,
      price: bid.price,
    }),
  });
}

// ── Clearing ─────────────────────────────────────────────────────────

export function clearRound(round: number, mechanism: Mechanism) {
  return request<ClearingResult & { trades_count: number }>('/api/clear', {
    method: 'POST',
    body: JSON.stringify({ round, mechanism }),
  });
}

// ── Results ──────────────────────────────────────────────────────────

export function getResults(round: number) {
  return request<ClearingResult>(`/api/results/${round}`);
}

export function getTrades(round?: number) {
  const qs = round !== undefined ? `?round=${round}` : '';
  return request<Trade[]>(`/api/trades${qs}`);
}

// ── WebSocket ────────────────────────────────────────────────────────

export function connectPriceWS(
  onMessage: (data: Record<string, unknown>) => void,
  onError?: (e: Event) => void,
): WebSocket {
  const ws = new WebSocket(API.WS_URL);
  ws.onmessage = (ev) => {
    try {
      onMessage(JSON.parse(ev.data));
    } catch { /* ignore malformed */ }
  };
  if (onError) ws.onerror = onError;
  return ws;
}
