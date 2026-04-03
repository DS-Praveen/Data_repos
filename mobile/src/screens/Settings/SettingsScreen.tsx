/**
 * Settings — BLE device scanner, connection management, user preferences.
 */

import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  Switch, Alert, FlatList,
} from 'react-native';
import { Device } from 'react-native-ble-plx';
import { useEnergyStore } from '../../store/useEnergyStore';
import * as Ble from '../../services/BleService';
import { colors, spacing, radii } from '../../config/theme';
import type { Mechanism } from '../../types';

export default function SettingsScreen() {
  const {
    peer, bleState, deviceId, prefs,
    reset, setBleState, setDeviceId, setPrefs,
  } = useEnergyStore();

  const [foundDevices, setFoundDevices] = useState<Device[]>([]);
  const [scanning, setScanning]         = useState(false);

  // ── BLE scan ────────────────────────────────────────────────────
  const handleScan = useCallback(async () => {
    const granted = await Ble.requestBlePermissions();
    if (!granted) { Alert.alert('Permissions', 'BLE permissions required'); return; }

    setFoundDevices([]);
    setScanning(true);

    Ble.startScan({
      onDeviceFound: (device) => {
        setFoundDevices((prev) => {
          if (prev.find((d) => d.id === device.id)) return prev;
          return [...prev, device];
        });
      },
      onStateChange: (s) => {
        setBleState(s);
        if (s === 'idle') setScanning(false);
      },
      onError: () => setScanning(false),
    });
  }, [setBleState]);

  const handleConnect = async (device: Device) => {
    Ble.stopScan();
    setScanning(false);
    setBleState('connecting');
    try {
      const d = await Ble.connectToDevice(device.id);
      setDeviceId(d.id);
      setBleState('connected');
    } catch {
      setBleState('error');
    }
  };

  const handleDisconnect = async () => {
    if (!deviceId) return;
    await Ble.disconnectDevice(deviceId).catch(() => {});
    setBleState('disconnected');
    setDeviceId(null);
  };

  const handleLogout = () => {
    Alert.alert('Reset Everything?', 'This clears all local data and disconnects BLE.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset', style: 'destructive',
        onPress: () => {
          if (deviceId) Ble.disconnectDevice(deviceId).catch(() => {});
          Ble.destroyManager();
          reset();
        },
      },
    ]);
  };

  const mechanisms: { key: Mechanism; label: string }[] = [
    { key: 'double_auction', label: 'Double Auction' },
    { key: 'mid_market_rate', label: 'Mid-Market Rate' },
    { key: 'supply_demand_ratio', label: 'Supply/Demand Ratio' },
  ];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* ── Profile section ─────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Profile</Text>
      <View style={styles.card}>
        <InfoRow label="Peer ID" value={peer?.id ?? '—'} mono />
        <InfoRow label="Name" value={peer?.name ?? '—'} />
        <InfoRow label="Role" value={peer?.role ?? '—'} />
        {peer?.role === 'prosumer' && (
          <>
            <InfoRow label="PV Capacity" value={`${peer.pvCapacityKw} kW`} />
            <InfoRow label="Battery" value={`${peer.batteryCapacityKwh} kWh`} />
          </>
        )}
      </View>

      {/* ── BLE section ─────────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Bluetooth</Text>
      <View style={styles.card}>
        <View style={styles.bleRow}>
          <View style={[styles.dot, bleState === 'connected' ? styles.dotOn : styles.dotOff]} />
          <Text style={styles.bleStatus}>
            {bleState === 'connected' ? `Connected (${deviceId?.slice(0, 8)}...)` : bleState}
          </Text>
        </View>

        {bleState === 'connected' ? (
          <TouchableOpacity style={styles.btnDanger} onPress={handleDisconnect}>
            <Text style={styles.btnDangerText}>Disconnect</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.btnPrimary, scanning && { opacity: 0.5 }]}
            onPress={handleScan}
            disabled={scanning}
          >
            <Text style={styles.btnPrimaryText}>{scanning ? 'Scanning...' : 'Scan for Meters'}</Text>
          </TouchableOpacity>
        )}

        {/* Found devices list */}
        {foundDevices.length > 0 && (
          <View style={styles.deviceList}>
            <Text style={styles.deviceListTitle}>Found Devices</Text>
            {foundDevices.map((d) => (
              <TouchableOpacity key={d.id} style={styles.deviceRow} onPress={() => handleConnect(d)}>
                <View>
                  <Text style={styles.deviceName}>{d.name || d.localName || 'Unknown'}</Text>
                  <Text style={styles.deviceId}>{d.id}</Text>
                </View>
                <Text style={styles.deviceRssi}>{d.rssi ?? '—'} dBm</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* ── Preferences ─────────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Preferences</Text>
      <View style={styles.card}>
        <PrefSwitch
          label="Auto-connect BLE"
          value={prefs.autoConnect}
          onToggle={(v) => setPrefs({ autoConnect: v })}
        />
        <PrefSwitch
          label="Notifications"
          value={prefs.notificationsEnabled}
          onToggle={(v) => setPrefs({ notificationsEnabled: v })}
        />

        <Text style={styles.prefLabel}>Default Mechanism</Text>
        <View style={styles.mechRow}>
          {mechanisms.map((m) => (
            <TouchableOpacity
              key={m.key}
              style={[styles.mechBtn, prefs.defaultMechanism === m.key && styles.mechBtnActive]}
              onPress={() => setPrefs({ defaultMechanism: m.key })}
            >
              <Text style={[styles.mechText, prefs.defaultMechanism === m.key && styles.mechTextActive]}>
                {m.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.prefLabel}>Round Duration</Text>
        <View style={styles.mechRow}>
          {[60, 180, 300, 600].map((sec) => (
            <TouchableOpacity
              key={sec}
              style={[styles.mechBtn, prefs.roundDurationSec === sec && styles.mechBtnActive]}
              onPress={() => setPrefs({ roundDurationSec: sec })}
            >
              <Text style={[styles.mechText, prefs.roundDurationSec === sec && styles.mechTextActive]}>
                {sec < 60 ? `${sec}s` : `${sec / 60}m`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* ── Danger zone ─────────────────────────────────────────── */}
      <Text style={styles.sectionTitle}>Danger Zone</Text>
      <TouchableOpacity style={styles.resetBtn} onPress={handleLogout}>
        <Text style={styles.resetText}>Reset All Data & Logout</Text>
      </TouchableOpacity>

      <Text style={styles.version}>P2P Energy v0.1.0</Text>
    </ScrollView>
  );
}

// ── Sub-components ───────────────────────────────────────────────────

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={infoStyles.row}>
      <Text style={infoStyles.label}>{label}</Text>
      <Text style={[infoStyles.value, mono && { fontFamily: 'monospace' }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}
const infoStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  label: { color: colors.textMuted, fontSize: 13 },
  value: { color: colors.textPrimary, fontSize: 13, fontWeight: '600', maxWidth: '60%' },
});

function PrefSwitch({ label, value, onToggle }: { label: string; value: boolean; onToggle: (v: boolean) => void }) {
  return (
    <View style={prefStyles.row}>
      <Text style={prefStyles.label}>{label}</Text>
      <Switch
        value={value} onValueChange={onToggle}
        trackColor={{ false: colors.border, true: colors.cyanDim }}
        thumbColor={value ? colors.cyan : colors.textMuted}
      />
    </View>
  );
}
const prefStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  label: { color: colors.textSecondary, fontSize: 14 },
});

// ── Main styles ──────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: 60 },

  sectionTitle: {
    color: colors.textMuted, fontSize: 11, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 0.8,
    marginTop: spacing.xl, marginBottom: spacing.sm,
  },

  card: {
    backgroundColor: colors.bgCard, borderRadius: radii.lg, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.border,
  },

  // BLE
  bleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotOn: { backgroundColor: colors.green },
  dotOff: { backgroundColor: colors.textMuted },
  bleStatus: { color: colors.textSecondary, fontSize: 13, flex: 1 },

  btnPrimary: {
    backgroundColor: colors.cyan, borderRadius: radii.md,
    paddingVertical: 12, alignItems: 'center',
  },
  btnPrimaryText: { color: colors.textInverse, fontWeight: '700', fontSize: 14 },
  btnDanger: {
    backgroundColor: colors.redDim, borderRadius: radii.md,
    paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.red,
  },
  btnDangerText: { color: colors.red, fontWeight: '700', fontSize: 14 },

  deviceList: { marginTop: spacing.lg },
  deviceListTitle: { color: colors.textMuted, fontSize: 11, fontWeight: '600', marginBottom: spacing.sm, textTransform: 'uppercase' },
  deviceRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  deviceName: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  deviceId: { color: colors.textMuted, fontSize: 10, fontFamily: 'monospace', marginTop: 2 },
  deviceRssi: { color: colors.textMuted, fontSize: 11, fontFamily: 'monospace' },

  // Preferences
  prefLabel: {
    color: colors.textMuted, fontSize: 11, fontWeight: '600',
    textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.sm,
  },
  mechRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  mechBtn: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: radii.sm,
    borderWidth: 1, borderColor: colors.border,
  },
  mechBtnActive: { borderColor: colors.cyan, backgroundColor: colors.cyanDim },
  mechText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  mechTextActive: { color: colors.cyan },

  // Reset
  resetBtn: {
    backgroundColor: colors.redDim, borderRadius: radii.md,
    paddingVertical: 14, alignItems: 'center',
    borderWidth: 1, borderColor: colors.red,
  },
  resetText: { color: colors.red, fontWeight: '700', fontSize: 14 },

  version: { color: colors.textMuted, textAlign: 'center', fontSize: 11, marginTop: spacing.xl },
});
