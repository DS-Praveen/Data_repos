/**
 * Dashboard — live BLE gauges for V / I / P / E / SOC / relay + 24h power chart.
 */

import React, { useEffect, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useEnergyStore } from '../../store/useEnergyStore';
import * as Ble from '../../services/BleService';
import GaugeCard from '../../components/GaugeCard';
import MiniChart from '../../components/MiniChart';
import { colors, spacing, radii } from '../../config/theme';

export default function DashboardScreen() {
  const {
    bleState, deviceId, meter, chartHistory,
    setBleState, setDeviceId, updateMeter, pushChartSample,
  } = useEnergyStore();

  // Push one chart sample per minute
  const lastChartPush = useRef(0);
  useEffect(() => {
    if (meter.timestamp - lastChartPush.current >= 60_000 && meter.power > 0) {
      pushChartSample(meter.power);
      lastChartPush.current = meter.timestamp;
    }
  }, [meter.timestamp, meter.power, pushChartSample]);

  // ── Scan + connect ──────────────────────────────────────────────
  const handleScan = useCallback(async () => {
    const granted = await Ble.requestBlePermissions();
    if (!granted) { setBleState('error'); return; }

    Ble.startScan({
      onDeviceFound: async (device) => {
        Ble.stopScan();
        setBleState('connecting');
        try {
          const d = await Ble.connectToDevice(device.id);
          setDeviceId(d.id);
          setBleState('connected');
        } catch {
          setBleState('error');
        }
      },
      onStateChange: setBleState,
      onError: () => setBleState('error'),
    });
  }, [setBleState, setDeviceId]);

  // ── Subscribe once connected ────────────────────────────────────
  useEffect(() => {
    if (bleState !== 'connected' || !deviceId) return;

    const subs = Ble.subscribeToMeter(
      deviceId,
      (partial) => updateMeter(partial),
      (err) => console.warn('[BLE]', err),
    );
    const disconnectSub = Ble.onDeviceDisconnected(deviceId, () => {
      setBleState('disconnected');
      setDeviceId(null);
    });

    return () => { subs.unsubscribeAll(); disconnectSub.remove(); };
  }, [bleState, deviceId, updateMeter, setBleState, setDeviceId]);

  // ── Relay toggle ────────────────────────────────────────────────
  const toggleRelay = async () => {
    if (!deviceId) return;
    await Ble.writeRelayState(deviceId, !meter.relayState);
    updateMeter({ relayState: !meter.relayState });
  };

  const isConnected = bleState === 'connected';

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {/* ── BLE status bar ──────────────────────────────────────── */}
      <View style={styles.statusBar}>
        <View style={[styles.dot, isConnected ? styles.dotOn : styles.dotOff]} />
        <Text style={styles.statusText}>
          {isConnected ? 'Meter connected' : bleState.replace('_', ' ')}
        </Text>
        {!isConnected && bleState !== 'scanning' && bleState !== 'connecting' && (
          <TouchableOpacity style={styles.scanBtn} onPress={handleScan}>
            <Text style={styles.scanBtnText}>Scan</Text>
          </TouchableOpacity>
        )}
        {bleState === 'scanning' && (
          <Text style={styles.scanningText}>Scanning...</Text>
        )}
      </View>

      {/* ── Relay control ───────────────────────────────────────── */}
      <TouchableOpacity
        style={[styles.relayBar, meter.relayState && styles.relayBarOn]}
        onPress={toggleRelay}
        disabled={!isConnected}
        activeOpacity={0.7}
      >
        <View style={styles.relayLeft}>
          <View style={[styles.relayDot, meter.relayState ? styles.relayDotOn : styles.relayDotOff]} />
          <Text style={styles.relayLabel}>Grid Relay</Text>
        </View>
        <Text style={[styles.relayValue, meter.relayState && { color: colors.green }]}>
          {meter.relayState ? 'ON' : 'OFF'}
        </Text>
      </TouchableOpacity>

      {/* ── Gauge grid ──────────────────────────────────────────── */}
      <View style={styles.gaugeGrid}>
        <GaugeCard label="Voltage"  value={meter.voltage}  unit="V"  max={260}  color={colors.cyan}   decimals={1} />
        <GaugeCard label="Current"  value={meter.current}  unit="A"  max={30}   color={colors.amber}  decimals={3} />
        <GaugeCard label="Power"    value={meter.power}    unit="W"  max={7000} color={colors.green}  decimals={1} />
        <GaugeCard label="Energy"   value={meter.energy}   unit="Wh" max={50000} color={colors.purple} decimals={1} />
        <GaugeCard label="SOC"      value={meter.soc}      unit="%"  max={100}  color={colors.cyan}   decimals={0} />
        <GaugeCard label="Relay"    value={meter.relayState ? 1 : 0} unit={meter.relayState ? 'ON' : 'OFF'} max={1} color={meter.relayState ? colors.green : colors.red} decimals={0} />
      </View>

      {/* ── 24h Power chart ─────────────────────────────────────── */}
      <MiniChart
        data={chartHistory.length > 0 ? chartHistory : [0]}
        label="Power (24h)"
        unit="W"
        color={colors.green}
        height={110}
      />

      {/* ── Quick stats ─────────────────────────────────────────── */}
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{meter.energy.toFixed(1)}</Text>
          <Text style={styles.statLabel}>Total Wh</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>
            {chartHistory.length > 0 ? Math.max(...chartHistory).toFixed(0) : '—'}
          </Text>
          <Text style={styles.statLabel}>Peak W</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>
            {chartHistory.length > 1
              ? (chartHistory.reduce((a, b) => a + b, 0) / chartHistory.length).toFixed(0)
              : '—'}
          </Text>
          <Text style={styles.statLabel}>Avg W</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: 40 },

  // Status bar
  statusBar: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotOn: { backgroundColor: colors.green },
  dotOff: { backgroundColor: colors.textMuted },
  statusText: { color: colors.textSecondary, fontSize: 13, flex: 1 },
  scanBtn: {
    backgroundColor: colors.cyan, borderRadius: radii.sm,
    paddingHorizontal: 16, paddingVertical: 7,
  },
  scanBtnText: { color: colors.textInverse, fontWeight: '700', fontSize: 12 },
  scanningText: { color: colors.amber, fontSize: 12 },

  // Relay bar
  relayBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: colors.bgCard, borderRadius: radii.md,
    padding: spacing.lg, marginBottom: spacing.lg,
    borderWidth: 1, borderColor: colors.border,
  },
  relayBarOn: { borderColor: colors.greenDim },
  relayLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  relayDot: { width: 12, height: 12, borderRadius: 6 },
  relayDotOn: { backgroundColor: colors.green },
  relayDotOff: { backgroundColor: colors.red },
  relayLabel: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
  relayValue: { color: colors.red, fontSize: 18, fontWeight: '800', fontFamily: 'monospace' },

  // Gauges
  gaugeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.lg },

  // Stats row
  statsRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
  statCard: {
    flex: 1, backgroundColor: colors.bgCard, borderRadius: radii.md,
    padding: spacing.lg, alignItems: 'center',
    borderWidth: 1, borderColor: colors.border,
  },
  statValue: { color: colors.textPrimary, fontSize: 20, fontWeight: '800', fontFamily: 'monospace' },
  statLabel: { color: colors.textMuted, fontSize: 10, marginTop: 4, textTransform: 'uppercase' },
});
