/**
 * Bid screen — buy/sell toggle, quantity & price inputs, confirmation modal, submit.
 */

import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Alert, ScrollView, KeyboardAvoidingView, Platform, Modal,
} from 'react-native';
import { useEnergyStore } from '../../store/useEnergyStore';
import { submitBid } from '../../services/ApiService';
import { colors, spacing, radii } from '../../config/theme';
import { GRID } from '../../config/Config';
import type { BidSide } from '../../types';

export default function BidScreen() {
  const { peer, currentRound, addBid, meter } = useEnergyStore();

  const [side, setSide]           = useState<BidSide>('buy');
  const [quantity, setQuantity]   = useState('');
  const [price, setPrice]         = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const qty = parseFloat(quantity) || 0;
  const prc = parseFloat(price) || 0;
  const totalCost = qty * prc;
  const isBuy = side === 'buy';

  const validate = (): string | null => {
    if (!peer) return 'Register first';
    if (qty <= 0) return 'Enter a valid quantity';
    if (prc < 0) return 'Price cannot be negative';
    if (side === 'sell' && peer.role !== 'prosumer') return 'Only prosumers can sell';
    return null;
  };

  const handleReview = () => {
    const err = validate();
    if (err) { Alert.alert('Invalid', err); return; }
    setShowConfirm(true);
  };

  const handleConfirm = async () => {
    setShowConfirm(false);
    if (!peer) return;
    setSubmitting(true);
    try {
      await submitBid({ peerId: peer.id, round: currentRound, side, quantityKw: qty, price: prc });
      addBid({ peerId: peer.id, round: currentRound, side, quantityKw: qty, price: prc });
      Alert.alert('Bid Submitted', `${side.toUpperCase()} ${qty} kW @ ${GRID.CURRENCY_SYMBOL}${prc}`);
      setQuantity('');
      setPrice('');
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

        {/* ── Header ───────────────────────────────────────────── */}
        <Text style={styles.heading}>Place a Bid</Text>
        <Text style={styles.sub}>Round {currentRound}</Text>

        {/* ── Live meter hint ──────────────────────────────────── */}
        <View style={styles.meterHint}>
          <HintRow label="Current Power" value={`${meter.power.toFixed(0)} W`} />
          <HintRow label="SOC" value={`${meter.soc.toFixed(0)}%`} />
          <HintRow label="Relay" value={meter.relayState ? 'ON' : 'OFF'} />
        </View>

        {/* ── Side toggle ──────────────────────────────────────── */}
        <View style={styles.sideRow}>
          {(['buy', 'sell'] as BidSide[]).map((s) => {
            const active = side === s;
            const bg = active ? (s === 'buy' ? colors.greenDim : colors.redDim) : colors.bgCard;
            const border = active ? (s === 'buy' ? colors.green : colors.red) : colors.border;
            const textC = active ? (s === 'buy' ? colors.green : colors.red) : colors.textMuted;
            return (
              <TouchableOpacity
                key={s}
                style={[styles.sideBtn, { backgroundColor: bg, borderColor: border }]}
                onPress={() => setSide(s)}
              >
                <Text style={[styles.sideText, { color: textC }]}>{s.toUpperCase()}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── Inputs ───────────────────────────────────────────── */}
        <Text style={styles.label}>Quantity (kW)</Text>
        <TextInput
          style={styles.input} value={quantity} onChangeText={setQuantity}
          keyboardType="numeric" placeholder="e.g. 2.5"
          placeholderTextColor={colors.textMuted}
        />

        <Text style={styles.label}>Price ({GRID.CURRENCY_SYMBOL}/kW)</Text>
        <TextInput
          style={styles.input} value={price} onChangeText={setPrice}
          keyboardType="numeric" placeholder="e.g. 0.12"
          placeholderTextColor={colors.textMuted}
        />

        {/* ── Cost preview ─────────────────────────────────────── */}
        <View style={styles.costBox}>
          <Text style={styles.costLabel}>{isBuy ? 'Total Cost' : 'Revenue'}</Text>
          <Text style={[styles.costValue, { color: isBuy ? colors.red : colors.green }]}>
            {GRID.CURRENCY_SYMBOL}{totalCost.toFixed(4)}
          </Text>
        </View>

        {/* ── Submit ───────────────────────────────────────────── */}
        <TouchableOpacity
          style={[styles.submit, isBuy ? styles.submitBuy : styles.submitSell, submitting && { opacity: 0.5 }]}
          onPress={handleReview}
          disabled={submitting}
        >
          <Text style={styles.submitText}>
            {submitting ? 'Submitting...' : `Review ${side.toUpperCase()} Order`}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* ── Confirmation modal ─────────────────────────────────── */}
      <Modal visible={showConfirm} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirm Order</Text>
            <View style={styles.modalBody}>
              <ConfirmRow label="Side" value={side.toUpperCase()} color={isBuy ? colors.green : colors.red} />
              <ConfirmRow label="Quantity" value={`${qty} kW`} />
              <ConfirmRow label="Price" value={`${GRID.CURRENCY_SYMBOL}${prc} /kW`} />
              <ConfirmRow label={isBuy ? 'Total Cost' : 'Revenue'} value={`${GRID.CURRENCY_SYMBOL}${totalCost.toFixed(4)}`} />
              <ConfirmRow label="Round" value={String(currentRound)} />
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setShowConfirm(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalConfirm, isBuy ? styles.submitBuy : styles.submitSell]} onPress={handleConfirm}>
                <Text style={styles.submitText}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function HintRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={hintStyles.row}>
      <Text style={hintStyles.label}>{label}</Text>
      <Text style={hintStyles.value}>{value}</Text>
    </View>
  );
}
const hintStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: colors.textMuted, fontSize: 12 },
  value: { color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace' },
});

function ConfirmRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={confirmStyles.row}>
      <Text style={confirmStyles.label}>{label}</Text>
      <Text style={[confirmStyles.value, color ? { color } : null]}>{value}</Text>
    </View>
  );
}
const confirmStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  label: { color: colors.textSecondary, fontSize: 14 },
  value: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', fontFamily: 'monospace' },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, paddingBottom: 60 },

  heading: { color: colors.cyan, fontSize: 24, fontWeight: '800' },
  sub: { color: colors.textMuted, fontSize: 13, marginTop: 2, marginBottom: spacing.lg },

  meterHint: {
    backgroundColor: colors.bgCard, borderRadius: radii.md, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xl, gap: 6,
  },

  sideRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xl },
  sideBtn: {
    flex: 1, paddingVertical: 14, borderRadius: radii.md, alignItems: 'center',
    borderWidth: 1.5,
  },
  sideText: { fontSize: 16, fontWeight: '800', letterSpacing: 1 },

  label: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 },
  input: {
    backgroundColor: colors.bgInput, color: colors.textPrimary, borderRadius: radii.md,
    padding: 14, fontSize: 18, fontFamily: 'monospace', fontWeight: '600',
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg,
  },

  costBox: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: colors.bgCard, borderRadius: radii.md, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xl,
  },
  costLabel: { color: colors.textSecondary, fontSize: 14 },
  costValue: { fontSize: 22, fontWeight: '800', fontFamily: 'monospace' },

  submit: { borderRadius: radii.lg, paddingVertical: 16, alignItems: 'center' },
  submitBuy: { backgroundColor: colors.green },
  submitSell: { backgroundColor: colors.red },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: spacing.xl },
  modalCard: { backgroundColor: colors.bgCard, borderRadius: radii.xl, padding: spacing.xl, borderWidth: 1, borderColor: colors.border },
  modalTitle: { color: colors.textPrimary, fontSize: 20, fontWeight: '800', marginBottom: spacing.lg },
  modalBody: { marginBottom: spacing.xl },
  modalActions: { flexDirection: 'row', gap: spacing.md },
  modalCancel: { flex: 1, paddingVertical: 14, borderRadius: radii.md, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  modalCancelText: { color: colors.textSecondary, fontWeight: '600', fontSize: 15 },
  modalConfirm: { flex: 1, paddingVertical: 14, borderRadius: radii.md, alignItems: 'center' },
});
