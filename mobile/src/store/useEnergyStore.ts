/**
 * Zustand store — single source of truth for the entire app state.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  MeterReading,
  BleConnectionState,
  Peer,
  Bid,
  Trade,
  ClearingResult,
  WalletInfo,
  UserPreferences,
  OrderBookEntry,
} from '../types';

// ═══════════════════════════════════════════════════════════════════════

interface EnergyState {
  // ── BLE ─────────────────────────────────────────────────────────
  bleState: BleConnectionState;
  deviceId: string | null;
  meter: MeterReading;
  readingHistory: MeterReading[];          // last 120 readings (2 min @ 1 Hz)
  chartHistory: number[];                  // 24h power samples (up to 1440 @ 1/min)

  setBleState: (s: BleConnectionState) => void;
  setDeviceId: (id: string | null) => void;
  updateMeter: (partial: Partial<MeterReading>) => void;
  pushChartSample: (power: number) => void;

  // ── Peer ────────────────────────────────────────────────────────
  peer: Peer | null;
  isRegistered: boolean;
  setPeer: (p: Peer) => void;
  clearPeer: () => void;

  // ── Market ──────────────────────────────────────────────────────
  currentRound: number;
  roundEndTime: number;                    // epoch ms of round expiry
  bids: Bid[];
  buyBook: OrderBookEntry[];
  sellBook: OrderBookEntry[];
  trades: Trade[];
  clearingResult: ClearingResult | null;
  priceHistory: { round: number; price: number }[];

  setCurrentRound: (r: number) => void;
  setRoundEndTime: (t: number) => void;
  addBid: (b: Bid) => void;
  setOrderBooks: (buy: OrderBookEntry[], sell: OrderBookEntry[]) => void;
  setTrades: (t: Trade[]) => void;
  addTrades: (t: Trade[]) => void;
  setClearingResult: (r: ClearingResult | null) => void;
  pushPrice: (round: number, price: number) => void;

  // ── Wallet ──────────────────────────────────────────────────────
  wallet: WalletInfo;
  setWallet: (w: Partial<WalletInfo>) => void;

  // ── Preferences ────────────────────────────────────────────────
  prefs: UserPreferences;
  setPrefs: (p: Partial<UserPreferences>) => void;

  // ── Reset ───────────────────────────────────────────────────────
  reset: () => void;
}

// ═══════════════════════════════════════════════════════════════════════

const DEFAULT_METER: MeterReading = {
  voltage: 0, current: 0, power: 0, energy: 0, soc: 0,
  relayState: false, timestamp: 0,
};

const DEFAULT_WALLET: WalletInfo = { ethBalance: '0', etkBalance: '0', address: '' };

const DEFAULT_PREFS: UserPreferences = {
  autoConnect: true,
  notificationsEnabled: true,
  defaultMechanism: 'double_auction',
  roundDurationSec: 300,
};

const MAX_HISTORY = 120;
const MAX_CHART   = 1440;
const MAX_PRICES  = 100;

export const useEnergyStore = create<EnergyState>()(
  persist(
    (set) => ({
      // ── BLE ─────────────────────────────────────────────────────
      bleState: 'idle',
      deviceId: null,
      meter: { ...DEFAULT_METER },
      readingHistory: [],
      chartHistory: [],

      setBleState: (s) => set({ bleState: s }),
      setDeviceId: (id) => set({ deviceId: id }),
      updateMeter: (partial) =>
        set((state) => {
          const updated = { ...state.meter, ...partial };
          const history = [...state.readingHistory, updated].slice(-MAX_HISTORY);
          return { meter: updated, readingHistory: history };
        }),
      pushChartSample: (power) =>
        set((state) => ({
          chartHistory: [...state.chartHistory, power].slice(-MAX_CHART),
        })),

      // ── Peer ────────────────────────────────────────────────────
      peer: null,
      isRegistered: false,
      setPeer: (p) => set({ peer: p, isRegistered: true }),
      clearPeer: () => set({ peer: null, isRegistered: false }),

      // ── Market ──────────────────────────────────────────────────
      currentRound: 1,
      roundEndTime: 0,
      bids: [],
      buyBook: [],
      sellBook: [],
      trades: [],
      clearingResult: null,
      priceHistory: [],

      setCurrentRound: (r) => set({ currentRound: r }),
      setRoundEndTime: (t) => set({ roundEndTime: t }),
      addBid: (b) => set((s) => ({ bids: [...s.bids, b] })),
      setOrderBooks: (buy, sell) => set({ buyBook: buy, sellBook: sell }),
      setTrades: (t) => set({ trades: t }),
      addTrades: (t) => set((s) => ({ trades: [...s.trades, ...t] })),
      setClearingResult: (r) => set({ clearingResult: r }),
      pushPrice: (round, price) =>
        set((s) => ({
          priceHistory: [...s.priceHistory, { round, price }].slice(-MAX_PRICES),
        })),

      // ── Wallet ──────────────────────────────────────────────────
      wallet: { ...DEFAULT_WALLET },
      setWallet: (w) => set((s) => ({ wallet: { ...s.wallet, ...w } })),

      // ── Preferences ────────────────────────────────────────────
      prefs: { ...DEFAULT_PREFS },
      setPrefs: (p) => set((s) => ({ prefs: { ...s.prefs, ...p } })),

      // ── Reset ───────────────────────────────────────────────────
      reset: () =>
        set({
          bleState: 'idle', deviceId: null,
          meter: { ...DEFAULT_METER }, readingHistory: [], chartHistory: [],
          peer: null, isRegistered: false,
          currentRound: 1, roundEndTime: 0,
          bids: [], buyBook: [], sellBook: [],
          trades: [], clearingResult: null, priceHistory: [],
          wallet: { ...DEFAULT_WALLET },
          prefs: { ...DEFAULT_PREFS },
        }),
    }),
    {
      name: 'p2p-energy-store',
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist peer, prefs, and wallet address
      partialize: (s) => ({
        peer: s.peer,
        isRegistered: s.isRegistered,
        prefs: s.prefs,
        wallet: { address: s.wallet.address, ethBalance: '0', etkBalance: '0' },
      }),
    },
  ),
);
