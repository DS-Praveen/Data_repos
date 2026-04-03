/**
 * Trade History — sortable table, aggregate stats, CSV export.
 */

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  RefreshControl, Alert, Share,
} from 'react-native';
import { useEnergyStore } from '../../store/useEnergyStore';
import { getTrades } from '../../services/ApiService';
import { colors, spacing, radii } from '../../config/theme';
import { GRID } from '../../config/Config';
import type { Trade } from '../../types';

type SortKey = 'round' | 'quantityKw' | 'price';
type SortDir = 'asc' | 'desc';

export default function TradeHistoryScreen() {
  const { peer, trades, setTrades } = useEnergyStore();
  const [refreshing, setRefreshing] = useState(false);
  const [sortKey, setSortKey]   = useState<SortKey>('round');
  const [sortDir, setSortDir]   = useState<SortDir>('desc');
  const [filter, setFilter]     = useState<'all' | 'buy' | 'sell'>('all');

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { setTrades(await getTrades()); } catch { /* offline */ }
    setRefreshing(false);
  }, [setTrades]);

  useEffect(() => { refresh(); }, [refresh]);

  // ── Filter + sort ───────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = [...trades];
    if (filter === 'buy')  list = list.filter((t) => t.buyerId === peer?.id);
    if (filter === 'sell') list = list.filter((t) => t.sellerId === peer?.id);
    list.sort((a, b) => {
      const va = a[sortKey], vb = b[sortKey];
      return sortDir === 'asc' ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
    });
    return list;
  }, [trades, filter, sortKey, sortDir, peer]);

  // ── Stats ───────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const count = filtered.length;
    const totalKw = filtered.reduce((s, t) => s + t.quantityKw, 0);
    const totalValue = filtered.reduce((s, t) => s + t.quantityKw * t.price, 0);
    const avgPrice = count > 0 ? totalValue / totalKw : 0;
    const maxPrice = count > 0 ? Math.max(...filtered.map((t) => t.price)) : 0;
    const minPrice = count > 0 ? Math.min(...filtered.map((t) => t.price)) : 0;
    return { count, totalKw, totalValue, avgPrice, maxPrice, minPrice };
  }, [filtered]);

  // ── Column header tap ───────────────────────────────────────────
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('desc'); }
  };

  // ── CSV export ──────────────────────────────────────────────────
  const exportCSV = async () => {
    const header = 'id,round,buyer_id,seller_id,quantity_kw,price,mechanism\n';
    const rows = filtered
      .map((t) => `${t.id},${t.round},${t.buyerId},${t.sellerId},${t.quantityKw},${t.price},${t.mechanism}`)
      .join('\n');
    const csv = header + rows;
    try {
      await Share.share({ message: csv, title: 'trade_history.csv' });
    } catch {
      Alert.alert('Export failed');
    }
  };

  const arrow = (key: SortKey) => sortKey === key ? (sortDir === 'asc' ? ' \u25B2' : ' \u25BC') : '';

  return (
    <View style={styles.root}>
      {/* ── Stats bar ──────────────────────────────────────────── */}
      <View style={styles.statsBar}>
        <MiniStat label="Trades" value={String(stats.count)} />
        <MiniStat label="Volume" value={`${stats.totalKw.toFixed(1)} kW`} />
        <MiniStat label="Avg Price" value={`${GRID.CURRENCY_SYMBOL}${stats.avgPrice.toFixed(4)}`} />
        <MiniStat label="Range" value={`${stats.minPrice.toFixed(3)}-${stats.maxPrice.toFixed(3)}`} />
      </View>

      {/* ── Filter + export ────────────────────────────────────── */}
      <View style={styles.toolbar}>
        {(['all', 'buy', 'sell'] as const).map((f) => (
          <TouchableOpacity
            key={f}
            style={[styles.filterBtn, filter === f && styles.filterBtnActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
              {f.toUpperCase()}
            </Text>
          </TouchableOpacity>
        ))}
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={styles.exportBtn} onPress={exportCSV}>
          <Text style={styles.exportText}>CSV</Text>
        </TouchableOpacity>
      </View>

      {/* ── Table header ───────────────────────────────────────── */}
      <View style={styles.tableHeader}>
        <TouchableOpacity style={styles.thCell} onPress={() => toggleSort('round')}>
          <Text style={styles.thText}>R{arrow('round')}</Text>
        </TouchableOpacity>
        <Text style={[styles.thText, { flex: 2 }]}>Buyer / Seller</Text>
        <TouchableOpacity style={styles.thCell} onPress={() => toggleSort('quantityKw')}>
          <Text style={styles.thText}>kW{arrow('quantityKw')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.thCell} onPress={() => toggleSort('price')}>
          <Text style={styles.thText}>Price{arrow('price')}</Text>
        </TouchableOpacity>
      </View>

      {/* ── Table body ─────────────────────────────────────────── */}
      <FlatList
        data={filtered}
        keyExtractor={(t) => String(t.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.cyan} />}
        renderItem={({ item, index }) => {
          const isMine = item.buyerId === peer?.id || item.sellerId === peer?.id;
          const rowBg = index % 2 === 0 ? colors.bg : colors.bgCard;
          return (
            <View style={[styles.row, { backgroundColor: rowBg }, isMine && styles.rowMine]}>
              <Text style={[styles.cell, styles.cellSmall]}>{item.round}</Text>
              <View style={{ flex: 2 }}>
                <Text style={styles.cellId} numberOfLines={1}>
                  {item.buyerId === peer?.id ? 'You' : item.buyerId.slice(0, 10)}
                </Text>
                <Text style={[styles.cellId, { color: colors.textMuted }]} numberOfLines={1}>
                  {item.sellerId === peer?.id ? 'You' : item.sellerId.slice(0, 10)}
                </Text>
              </View>
              <Text style={[styles.cell, styles.cellSmall]}>{item.quantityKw.toFixed(2)}</Text>
              <Text style={[styles.cell, styles.cellSmall, { color: colors.cyan }]}>
                {GRID.CURRENCY_SYMBOL}{item.price.toFixed(4)}
              </Text>
            </View>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No trades found</Text>}
      />
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={miniStyles.box}>
      <Text style={miniStyles.value}>{value}</Text>
      <Text style={miniStyles.label}>{label}</Text>
    </View>
  );
}
const miniStyles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center' },
  value: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', fontFamily: 'monospace' },
  label: { color: colors.textMuted, fontSize: 9, textTransform: 'uppercase', marginTop: 2 },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  statsBar: {
    flexDirection: 'row', backgroundColor: colors.bgCard,
    padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border,
  },

  toolbar: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  },
  filterBtn: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: radii.full,
    borderWidth: 1, borderColor: colors.border,
  },
  filterBtnActive: { borderColor: colors.cyan, backgroundColor: colors.cyanDim },
  filterText: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
  filterTextActive: { color: colors.cyan },
  exportBtn: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: radii.sm,
    backgroundColor: colors.bgCardAlt, borderWidth: 1, borderColor: colors.border,
  },
  exportText: { color: colors.amber, fontSize: 11, fontWeight: '700' },

  tableHeader: {
    flexDirection: 'row', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  thCell: { flex: 1 },
  thText: { color: colors.textMuted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },

  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 10, paddingHorizontal: spacing.lg,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  rowMine: { borderLeftWidth: 3, borderLeftColor: colors.cyan },
  cell: { color: colors.textPrimary, fontSize: 12, fontFamily: 'monospace' },
  cellSmall: { flex: 1 },
  cellId: { color: colors.textSecondary, fontSize: 11 },

  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 60, fontSize: 14 },
});
