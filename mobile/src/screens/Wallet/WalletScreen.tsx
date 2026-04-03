/**
 * Wallet — ERC-20 ETK balance, ETH balance, address QR code, token activity.
 */

import React, { useCallback, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  RefreshControl, Share, Clipboard,
} from 'react-native';
import { useEnergyStore } from '../../store/useEnergyStore';
import { colors, spacing, radii } from '../../config/theme';
import { GRID } from '../../config/Config';

export default function WalletScreen() {
  const { peer, wallet, bids, trades } = useEnergyStore();
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  // Compute totals
  const totalBought = trades
    .filter((t) => t.buyerId === peer?.id)
    .reduce((s, t) => s + t.quantityKw, 0);
  const totalSold = trades
    .filter((t) => t.sellerId === peer?.id)
    .reduce((s, t) => s + t.quantityKw, 0);
  const totalSpent = trades
    .filter((t) => t.buyerId === peer?.id)
    .reduce((s, t) => s + t.quantityKw * t.price, 0);
  const totalEarned = trades
    .filter((t) => t.sellerId === peer?.id)
    .reduce((s, t) => s + t.quantityKw * t.price, 0);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    // In production, fetch balances from ethers.js provider here
    await new Promise((r) => setTimeout(r, 500));
    setRefreshing(false);
  }, []);

  const copyAddress = () => {
    if (!wallet.address) return;
    Clipboard.setString(wallet.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareAddress = () => {
    if (!wallet.address) return;
    Share.share({ message: wallet.address });
  };

  const shortAddr = wallet.address
    ? `${wallet.address.slice(0, 8)}...${wallet.address.slice(-6)}`
    : 'Not connected';

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.cyan} />}
    >
      {/* ── Balance cards ──────────────────────────────────────── */}
      <View style={styles.balanceCard}>
        <Text style={styles.balLabel}>EnergyToken (ETK)</Text>
        <Text style={styles.balValue}>{parseFloat(wallet.etkBalance).toFixed(2)}</Text>
        <Text style={styles.balSub}>ERC-20 on Ganache</Text>
      </View>

      <View style={[styles.balanceCard, { borderColor: colors.purpleDim }]}>
        <Text style={styles.balLabel}>Ethereum (ETH)</Text>
        <Text style={[styles.balValue, { color: colors.purple }]}>
          {parseFloat(wallet.ethBalance).toFixed(4)}
        </Text>
        <Text style={styles.balSub}>Gas for transactions</Text>
      </View>

      {/* ── Address + QR placeholder ───────────────────────────── */}
      <View style={styles.addressCard}>
        <Text style={styles.addrLabel}>Wallet Address</Text>

        {/* QR placeholder — a styled bordered box representing QR */}
        <View style={styles.qrBox}>
          <View style={styles.qrInner}>
            {/* Grid pattern to simulate QR */}
            {[0, 1, 2, 3, 4].map((row) => (
              <View key={row} style={styles.qrRow}>
                {[0, 1, 2, 3, 4].map((col) => (
                  <View
                    key={col}
                    style={[
                      styles.qrCell,
                      (row + col) % 2 === 0 && styles.qrCellFilled,
                      (row === 0 && col === 0) && styles.qrCellCorner,
                      (row === 0 && col === 4) && styles.qrCellCorner,
                      (row === 4 && col === 0) && styles.qrCellCorner,
                    ]}
                  />
                ))}
              </View>
            ))}
          </View>
          <Text style={styles.qrNote}>
            Install react-native-qrcode-svg for real QR
          </Text>
        </View>

        <Text style={styles.addrMono}>{shortAddr}</Text>
        <View style={styles.addrActions}>
          <TouchableOpacity style={styles.addrBtn} onPress={copyAddress}>
            <Text style={styles.addrBtnText}>{copied ? 'Copied!' : 'Copy'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.addrBtn} onPress={shareAddress}>
            <Text style={styles.addrBtnText}>Share</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Stats summary ──────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Trading Summary</Text>
      <View style={styles.statsGrid}>
        <StatCard label="Bought" value={`${totalBought.toFixed(1)} kW`} color={colors.green} />
        <StatCard label="Sold" value={`${totalSold.toFixed(1)} kW`} color={colors.red} />
        <StatCard label="Spent" value={`${GRID.CURRENCY_SYMBOL}${totalSpent.toFixed(2)}`} color={colors.amber} />
        <StatCard label="Earned" value={`${GRID.CURRENCY_SYMBOL}${totalEarned.toFixed(2)}`} color={colors.cyan} />
      </View>

      {/* ── Recent activity ────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Recent Activity</Text>
      {bids.slice(-10).reverse().map((b, i) => (
        <View key={`bid-${i}`} style={styles.actRow}>
          <View style={[styles.actDot, { backgroundColor: b.side === 'buy' ? colors.green : colors.red }]} />
          <Text style={styles.actText}>
            {b.side.toUpperCase()} {b.quantityKw} kW @ {GRID.CURRENCY_SYMBOL}{b.price}
          </Text>
          <Text style={styles.actRound}>R{b.round}</Text>
        </View>
      ))}
      {bids.length === 0 && <Text style={styles.emptyText}>No activity yet</Text>}
    </ScrollView>
  );
}

function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={statStyles.card}>
      <Text style={[statStyles.value, { color }]}>{value}</Text>
      <Text style={statStyles.label}>{label}</Text>
    </View>
  );
}
const statStyles = StyleSheet.create({
  card: {
    width: '47%', backgroundColor: colors.bgCard, borderRadius: radii.md,
    padding: spacing.lg, alignItems: 'center',
    borderWidth: 1, borderColor: colors.border,
  },
  value: { fontSize: 20, fontWeight: '800', fontFamily: 'monospace' },
  label: { color: colors.textMuted, fontSize: 10, marginTop: 4, textTransform: 'uppercase' },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: 60 },

  // Balance cards
  balanceCard: {
    backgroundColor: colors.bgCard, borderRadius: radii.xl, padding: spacing.xl,
    borderWidth: 1, borderColor: colors.cyanDim, alignItems: 'center', marginBottom: spacing.md,
  },
  balLabel: { color: colors.textMuted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8 },
  balValue: { color: colors.cyan, fontSize: 40, fontWeight: '800', fontFamily: 'monospace', marginVertical: 4 },
  balSub: { color: colors.textMuted, fontSize: 11 },

  // Address
  addressCard: {
    backgroundColor: colors.bgCard, borderRadius: radii.lg, padding: spacing.xl,
    borderWidth: 1, borderColor: colors.border, alignItems: 'center', marginBottom: spacing.xl,
  },
  addrLabel: { color: colors.textMuted, fontSize: 11, textTransform: 'uppercase', marginBottom: spacing.md },
  qrBox: {
    width: 140, height: 140, backgroundColor: '#fff', borderRadius: radii.sm,
    justifyContent: 'center', alignItems: 'center', marginBottom: spacing.md,
    padding: 10,
  },
  qrInner: { gap: 4 },
  qrRow: { flexDirection: 'row', gap: 4 },
  qrCell: { width: 20, height: 20, backgroundColor: '#e0e0e0', borderRadius: 2 },
  qrCellFilled: { backgroundColor: '#333' },
  qrCellCorner: { backgroundColor: '#000' },
  qrNote: { position: 'absolute', bottom: 2, fontSize: 6, color: '#999' },
  addrMono: { color: colors.textPrimary, fontFamily: 'monospace', fontSize: 13, marginBottom: spacing.md },
  addrActions: { flexDirection: 'row', gap: spacing.md },
  addrBtn: {
    backgroundColor: colors.bgCardAlt, borderRadius: radii.sm,
    paddingHorizontal: 20, paddingVertical: 8, borderWidth: 1, borderColor: colors.border,
  },
  addrBtnText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },

  // Stats
  sectionTitle: {
    color: colors.textMuted, fontSize: 11, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: spacing.md,
  },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.xl },

  // Activity
  actRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  actDot: { width: 8, height: 8, borderRadius: 4 },
  actText: { color: colors.textSecondary, fontSize: 13, flex: 1 },
  actRound: { color: colors.textMuted, fontSize: 11, fontFamily: 'monospace' },
  emptyText: { color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.xl },
});
