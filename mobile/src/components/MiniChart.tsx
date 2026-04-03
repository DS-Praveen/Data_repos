/**
 * Lightweight 24-hour sparkline chart drawn with pure RN views.
 * No SVG dependency — uses absolute-positioned bars.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, radii, spacing } from '../config/theme';

interface Props {
  data: number[];
  label: string;
  unit: string;
  color: string;
  height?: number;
}

export default function MiniChart({ data, label, unit, color, height = 100 }: Props) {
  const max = Math.max(...data, 0.001);
  const barCount = data.length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>{label}</Text>
        <Text style={[styles.current, { color }]}>
          {data.length > 0 ? data[data.length - 1].toFixed(1) : '—'} {unit}
        </Text>
      </View>
      <View style={[styles.chartArea, { height }]}>
        {data.map((v, i) => {
          const barH = Math.max((v / max) * height, 1);
          return (
            <View
              key={i}
              style={[
                styles.bar,
                {
                  height: barH,
                  backgroundColor: color,
                  opacity: 0.3 + (i / barCount) * 0.7,
                  flex: 1,
                },
              ]}
            />
          );
        })}
      </View>
      <View style={styles.xAxis}>
        <Text style={styles.xLabel}>24h ago</Text>
        <Text style={styles.xLabel}>12h</Text>
        <Text style={styles.xLabel}>Now</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.bgCard,
    borderRadius: radii.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: spacing.md,
  },
  label: { color: colors.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  current: { fontSize: 16, fontWeight: '700', fontFamily: 'monospace' },
  chartArea: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 1,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  bar: { borderRadius: 1, minWidth: 2 },
  xAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  xLabel: { color: colors.textMuted, fontSize: 9 },
});
