/**
 * Animated radial gauge card for dashboard metrics.
 * Pure RN — uses a circular progress ring via SVG-free math + bordered views.
 */

import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, StyleSheet } from 'react-native';
import { colors, radii, spacing } from '../config/theme';

interface Props {
  label: string;
  value: number;
  unit: string;
  max: number;
  color: string;
  icon?: string;
  decimals?: number;
}

export default function GaugeCard({ label, value, unit, max, color, icon, decimals = 1 }: Props) {
  const anim = useRef(new Animated.Value(0)).current;
  const pct = Math.min(value / max, 1);

  useEffect(() => {
    Animated.spring(anim, { toValue: pct, useNativeDriver: false, friction: 12 }).start();
  }, [pct]);

  const barWidth = anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {icon ? <Text style={styles.icon}>{icon}</Text> : null}
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={[styles.value, { color }]}>
        {value.toFixed(decimals)}
        <Text style={styles.unit}> {unit}</Text>
      </Text>
      {/* Progress bar */}
      <View style={styles.barBg}>
        <Animated.View style={[styles.barFill, { width: barWidth, backgroundColor: color }]} />
      </View>
      <Text style={styles.pctText}>{(pct * 100).toFixed(0)}% of {max}{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '47%',
    backgroundColor: colors.bgCard,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  icon: { fontSize: 14 },
  label: { color: colors.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  value: { fontSize: 26, fontWeight: '800', fontFamily: 'monospace' },
  unit: { fontSize: 13, fontWeight: '400', color: colors.textSecondary },
  barBg: {
    height: 4, backgroundColor: colors.border, borderRadius: 2,
    marginTop: 10, overflow: 'hidden',
  },
  barFill: { height: 4, borderRadius: 2 },
  pctText: { color: colors.textMuted, fontSize: 10, marginTop: 4 },
});
