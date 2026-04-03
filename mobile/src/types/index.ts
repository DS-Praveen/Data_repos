// ── BLE meter readings ───────────────────────────────────────────────
export interface MeterReading {
  voltage: number;
  current: number;
  power: number;
  energy: number;
  soc: number;
  relayState: boolean;
  timestamp: number;
}

// ── Peer / registration ──────────────────────────────────────────────
export type PeerRole = 'prosumer' | 'consumer';

export interface Peer {
  id: string;
  name: string;
  role: PeerRole;
  capacityKw: number;
  pvCapacityKw: number;
  batteryCapacityKwh: number;
}

// ── Bids & trades ────────────────────────────────────────────────────
export type BidSide = 'buy' | 'sell';
export type Mechanism = 'double_auction' | 'mid_market_rate' | 'supply_demand_ratio';

export interface Bid {
  peerId: string;
  round: number;
  side: BidSide;
  quantityKw: number;
  price: number;
}

export interface Trade {
  id: number;
  round: number;
  buyerId: string;
  sellerId: string;
  quantityKw: number;
  price: number;
  mechanism: string;
}

export interface ClearingResult {
  round: number;
  mechanism: string;
  clearingPrice: number | null;
  totalTradedKw: number;
  surplusKw: number;
  deficitKw: number;
  gridFeasible: boolean;
}

// ── Order book (derived from bids) ───────────────────────────────────
export interface OrderBookEntry {
  price: number;
  totalQuantity: number;
  count: number;
}

// ── Wallet ───────────────────────────────────────────────────────────
export interface WalletInfo {
  ethBalance: string;
  etkBalance: string;
  address: string;
}

// ── Preferences ──────────────────────────────────────────────────────
export interface UserPreferences {
  autoConnect: boolean;
  notificationsEnabled: boolean;
  defaultMechanism: Mechanism;
  roundDurationSec: number;
}

// ── BLE connection state ─────────────────────────────────────────────
export type BleConnectionState =
  | 'idle'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

// ── Navigation types ─────────────────────────────────────────────────
export type RootStackParamList = {
  Onboard: undefined;
  Register: undefined;
  Main: undefined;
};

export type TabParamList = {
  Dashboard: undefined;
  Market: undefined;
  Bid: undefined;
  Wallet: undefined;
  TradeHistory: undefined;
  Settings: undefined;
};
