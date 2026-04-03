/**
 * Market — live clearing price, order book (buy / sell depth), round countdown,
 * price history sparkline, and WebSocket-driven updates.
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, FlatList, StyleSheet, RefreshControl,
} from 'react-native';
import { useEnergyStore } from '../../store/useEnergyStore';
import { getTrades, connectPriceWS } from '../../services/ApiService';
import MiniChart from '../../components/MiniChart';
import { colors, spacing, radii } from '../../config/theme';
import { GRID } from '../../config/Config';

export default function MarketScreen() {
  const {
    trades, setTrades, clearingResult, setClearingResult,
    currentRound, roundEndTime, buyBook, sellBook,
    priceHistory, pushPrice, setRoundEndTime,
  } = useEnergyStore();

  const [refreshing, setRefreshing] = useState(false);
  const [countdown, setCountdown]   = useState('--:--');

  // ── Countdown timer ─────────────────────────────────────────────
  useEffect(() => {
    const iv = setInterval(() => {
      const diff = Math.max(0, roundEndTime - Date.now());
      const min = Math.floor(diff / 60_000);
      const sec = Math.floor((diff % 60_000) / 1_000);
      setCountdown(`${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`);
    }, 500);
    return () => clearInterval(iv);
  }, [roundEndTime]);

  // ── Refresh trades ──────────────────────────────────────────────
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { setTrades(await getTrades(currentRound)); } catch { /* offline */ }
    setRefreshing(false);
  }, [currentRound, setTrades]);

  useEffect(() => { refresh(); }, [refresh]);

  // ── WebSocket ───────────────────────────────────────────────────
  useEffect(() => {
    const ws = connectPriceWS((data: any) => {
      if (data.event === 'clearing') {
        setClearingResult({
          round: data.round,
          mechanism: data.mechanism,
          clearingPrice: data.clearing_price,
          totalTradedKw: data.total_traded_kw,
          surplusKw: 0, deficitKw: 0,
          gridFeasible: data.grid?.feasible ?? true,
        });
        if (data.clearing_price != null) {
          pushPrice(data.round, data.clearing_price);
        }
        refresh();
      }
    });
    return () => ws.close();
  }, [setClearingResult, pushPrice, refresh]);

  const priceSeries = priceHistory.map((p) => p.price);

  return (
    <View style={styles.root}>
      {/* ── Top banner ─────────────────────────────────────────── */}
      <View style={styles.banner}>
        <View style={styles.bannerRow}>
          <View>
            <Text style={styles.bannerLabel}>Clearing Price</Text>
            <Text style={styles.bannerPrice}>
              {clearingResult?.clearingPrice != null
                ? `${GRID.CURRENCY_SYMBOL}${clearingResult.clearingPrice.toFixed(4)}`
                : '—'}
            </Text>
          </View>
          <View style={styles.countdownBox}>
            <Text style={styles.countdownLabel}>Round {currentRound}</Text>
            <Text style={styles.countdownValue}>{countdown}</Text>
          </View>
        </View>
        <View style={styles.bannerMeta}>
          <Pill
            label={clearingResult?.mechanism?.replace(/_/g, ' ') ?? '—'}
            color={colors.purple}
          />
          <Text style={styles.metaText}>
            Traded: {clearingResult?.totalTradedKw?.toFixed(2) ?? '0'} kW
          </Text>
          <Pill
            label={clearingResult?.gridFeasible ? 'Grid OK' : 'Violation'}
            color={clearingResult?.gridFeasible ? colors.green : colors.red}
          />
        </View>
      </View>

      {/* ── Price history chart ────────────────────────────────── */}
      {priceSeries.length > 1 && (
        <View style={styles.chartWrap}>
          <MiniChart data={priceSeries} label="Price History" unit={GRID.CURRENCY_SYMBOL} color={colors.cyan} height={80} />
        </View>
      )}

      {/* ── Order book ─────────────────────────────────────────── */}
      <View style={styles.bookContainer}>
        <View style={styles.bookColumn}>
          <Text style={[styles.bookHeader, { color: colors.green }]}>BUY</Text>
          {buyBook.length > 0 ? buyBook.map((e, i) => (
            <View key={`b-${i}`} style={styles.bookRow}>
              <Text style={[styles.bookPrice, { color: colors.green }]}>{GRID.CURRENCY_SYMBOL}{e.price.toFixed(4)}</Text>
              <Text style={styles.bookQty}>{e.totalQuantity.toFixed(1)}</Text>
              <DepthBar pct={e.totalQuantity / Math.max(...buyBook.map(b => b.totalQuantity), 1)} color={colors.greenDim} />
            </View>
          )) : <Text style={styles.emptyBook}>No bids</Text>}
        </View>

        <View style={styles.bookDivider} />

        <View style={styles.bookColumn}>
          <Text style={[styles.bookHeader, { color: colors.red }]}>SELL</Text>
          {sellBook.length > 0 ? sellBook.map((e, i) => (
            <View key={`s-${i}`} style={styles.bookRow}>
              <Text style={[styles.bookPrice, { color: colors.red }]}>{GRID.CURRENCY_SYMBOL}{e.price.toFixed(4)}</Text>
              <Text style={styles.bookQty}>{e.totalQuantity.toFixed(1)}</Text>
              <DepthBar pct={e.totalQuantity / Math.max(...sellBook.map(s => s.totalQuantity), 1)} color={colors.redDim} />
            </View>
          )) : <Text style={styles.emptyBook}>No asks</Text>}
        </View>
      </View>

      {/* ── Recent trades ──────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Recent Trades</Text>
      <FlatList
        data={trades.slice(-20).reverse()}
        keyExtractor={(t) => String(t.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.cyan} />}
        renderItem={({ item }) => (
          <View style={styles.tradeRow}>
            <Text style={styles.tradeQty}>{item.quantityKw.toFixed(2)} kW</Text>
            <Text style={styles.tradePrice}>{GRID.CURRENCY_SYMBOL}{item.price.toFixed(4)}</Text>
            <Text style={styles.tradeMech}>{item.mechanism.slice(0, 6)}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.emptyBook}>No trades yet</Text>}
        style={styles.tradeList}
      />
    </View>
  );
}

// ── Small helpers ────────────────────────────────────────────────────

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[pillStyles.pill, { borderColor: color }]}>
      <Text style={[pillStyles.text, { color }]}>{label}</Text>
    </View>
  );
}
const pillStyles = StyleSheet.create({
  pill: { borderWidth: 1, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 3 },
  text: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
});

function DepthBar({ pct, color }: { pct: number; color: string }) {
  return (
    <View style={depthStyles.bg}>
      <View style={[depthStyles.fill, { width: `${Math.min(pct, 1) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}
const depthStyles = StyleSheet.create({
  bg: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '100%', borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});

// ── Styles ───────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  banner: { backgroundColor: colors.bgCard, padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  bannerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  bannerLabel: { color: colors.textMuted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6 },
  bannerPrice: { color: colors.cyan, fontSize: 32, fontWeight: '800', fontFamily: 'monospace', marginTop: 2 },
  countdownBox: { alignItems: 'flex-end' },
  countdownLabel: { color: colors.textMuted, fontSize: 11, textTransform: 'uppercase' },
  countdownValue: { color: colors.amber, fontSize: 24, fontWeight: '800', fontFamily: 'monospace', marginTop: 2 },
  bannerMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  metaText: { color: colors.textSecondary, fontSize: 11, flex: 1 },

  chartWrap: { padding: spacing.lg, paddingBottom: 0 },

  // Order book
  bookContainer: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: 1 },
  bookColumn: { flex: 1 },
  bookDivider: { width: 1, backgroundColor: colors.border },
  bookHeader: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing.sm, textAlign: 'center' },
  bookRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5,
    paddingHorizontal: spacing.sm, position: 'relative', overflow: 'hidden', borderRadius: 4,
  },
  bookPrice: { fontSize: 12, fontFamily: 'monospace', fontWeight: '600', zIndex: 1 },
  bookQty: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace', zIndex: 1 },
  emptyBook: { color: colors.textMuted, textAlign: 'center', fontSize: 12, paddingVertical: spacing.lg },

  // Trades
  sectionTitle: {
    color: colors.textMuted, fontSize: 11, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 0.8,
    paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm,
  },
  tradeList: { flex: 1 },
  tradeRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 8, paddingHorizontal: spacing.lg,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  tradeQty: { color: colors.textPrimary, fontSize: 13, fontFamily: 'monospace', flex: 1 },
  tradePrice: { color: colors.cyan, fontSize: 13, fontFamily: 'monospace', flex: 1, textAlign: 'center' },
  tradeMech: { color: colors.textMuted, fontSize: 11, flex: 1, textAlign: 'right' },
});
