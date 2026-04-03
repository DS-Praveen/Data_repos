/**
 * Registration — role selection, PV capacity, battery capacity, POST /api/register.
 */

import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useEnergyStore } from '../../store/useEnergyStore';
import { registerPeer } from '../../services/ApiService';
import { colors, spacing, radii } from '../../config/theme';
import type { PeerRole } from '../../types';

export default function RegisterScreen() {
  const setPeer = useEnergyStore((s) => s.setPeer);

  const [name, setName]           = useState('');
  const [role, setRole]           = useState<PeerRole>('consumer');
  const [pvCap, setPvCap]         = useState('');
  const [batCap, setBatCap]       = useState('');
  const [loading, setLoading]     = useState(false);

  const handleRegister = async () => {
    if (!name.trim()) { Alert.alert('Error', 'Name is required'); return; }
    const id = `peer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const pvCapacityKw = parseFloat(pvCap) || 0;
    const batteryCapacityKwh = parseFloat(batCap) || 0;
    const capacityKw = pvCapacityKw; // generation capacity = PV

    setLoading(true);
    try {
      await registerPeer({ id, name: name.trim(), role, capacityKw, pvCapacityKw, batteryCapacityKwh });
      setPeer({ id, name: name.trim(), role, capacityKw, pvCapacityKw, batteryCapacityKwh });
    } catch (e: any) {
      Alert.alert('Registration failed', e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading}>Create Profile</Text>
        <Text style={styles.sub}>Set up your energy trading account</Text>

        {/* Name */}
        <Text style={styles.label}>Display Name</Text>
        <TextInput
          style={styles.input} value={name} onChangeText={setName}
          placeholder="e.g. Solar House #7" placeholderTextColor={colors.textMuted}
        />

        {/* Role */}
        <Text style={styles.label}>Role</Text>
        <View style={styles.roleRow}>
          {([
            { key: 'prosumer' as PeerRole, title: 'Prosumer', desc: 'Generate & consume' },
            { key: 'consumer' as PeerRole, title: 'Consumer', desc: 'Consume only' },
          ]).map((r) => (
            <TouchableOpacity
              key={r.key}
              style={[styles.roleCard, role === r.key && styles.roleCardActive]}
              onPress={() => setRole(r.key)}
            >
              <Text style={[styles.roleTitle, role === r.key && styles.roleTitleActive]}>
                {r.title}
              </Text>
              <Text style={styles.roleDesc}>{r.desc}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* PV Capacity — only for prosumers */}
        {role === 'prosumer' && (
          <>
            <Text style={styles.label}>PV Panel Capacity (kW)</Text>
            <TextInput
              style={styles.input} value={pvCap} onChangeText={setPvCap}
              keyboardType="numeric" placeholder="e.g. 5.0"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.label}>Battery Capacity (kWh)</Text>
            <TextInput
              style={styles.input} value={batCap} onChangeText={setBatCap}
              keyboardType="numeric" placeholder="e.g. 13.5"
              placeholderTextColor={colors.textMuted}
            />
          </>
        )}

        {/* Summary */}
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>Summary</Text>
          <Row left="Role" right={role} />
          {role === 'prosumer' && (
            <>
              <Row left="PV" right={`${parseFloat(pvCap) || 0} kW`} />
              <Row left="Battery" right={`${parseFloat(batCap) || 0} kWh`} />
            </>
          )}
        </View>

        {/* Submit */}
        <TouchableOpacity
          style={[styles.submit, loading && { opacity: 0.6 }]}
          onPress={handleRegister}
          disabled={loading}
        >
          {loading
            ? <ActivityIndicator color={colors.textInverse} />
            : <Text style={styles.submitText}>Register & Enter</Text>
          }
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Row({ left, right }: { left: string; right: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLeft}>{left}</Text>
      <Text style={styles.summaryRight}>{right}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, paddingTop: 60 },
  heading: { color: colors.cyan, fontSize: 26, fontWeight: '800' },
  sub: { color: colors.textSecondary, fontSize: 14, marginTop: 4, marginBottom: spacing.xl },

  label: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginTop: spacing.lg, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.6 },
  input: {
    backgroundColor: colors.bgInput, color: colors.textPrimary, borderRadius: radii.md,
    padding: 14, fontSize: 15, borderWidth: 1, borderColor: colors.border,
  },

  roleRow: { flexDirection: 'row', gap: spacing.md },
  roleCard: {
    flex: 1, padding: spacing.lg, borderRadius: radii.md,
    borderWidth: 1.5, borderColor: colors.border, alignItems: 'center',
  },
  roleCardActive: { borderColor: colors.cyan, backgroundColor: colors.cyanDim },
  roleTitle: { color: colors.textSecondary, fontSize: 15, fontWeight: '700' },
  roleTitleActive: { color: colors.cyan },
  roleDesc: { color: colors.textMuted, fontSize: 11, marginTop: 4 },

  summary: {
    backgroundColor: colors.bgCard, borderRadius: radii.md, padding: spacing.lg,
    marginTop: spacing.xl, borderWidth: 1, borderColor: colors.border,
  },
  summaryTitle: { color: colors.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', marginBottom: spacing.sm },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  summaryLeft: { color: colors.textSecondary, fontSize: 13 },
  summaryRight: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },

  submit: {
    marginTop: spacing.xl, backgroundColor: colors.cyan, borderRadius: radii.lg,
    paddingVertical: 16, alignItems: 'center',
  },
  submitText: { color: colors.textInverse, fontSize: 16, fontWeight: '700' },
});
