/**
 * Onboarding carousel — 3 slides introducing the P2P energy trading platform.
 */

import React, { useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  Dimensions, NativeSyntheticEvent, NativeScrollEvent,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../types';
import { colors, spacing, radii } from '../../config/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Onboard'>;

const { width } = Dimensions.get('window');

const SLIDES = [
  {
    icon: '\u26A1',      // lightning
    title: 'Peer-to-Peer\nEnergy Trading',
    body: 'Trade renewable energy directly with your neighbours — no middleman. Powered by smart metering, blockchain settlement, and real-time grid simulation.',
  },
  {
    icon: '\uD83D\uDD0B', // battery
    title: 'Smart Metering\nvia BLE',
    body: 'Your ESP32 energy meter streams voltage, current, power, and battery SOC in real time over Bluetooth Low Energy. Relay control at your fingertips.',
  },
  {
    icon: '\uD83D\uDCB0', // money bag
    title: 'Blockchain\nSettlement',
    body: 'Every trade is settled on-chain with EnergyToken (ETK). Transparent, auditable, and tamper-proof. Demand-response rewards included.',
  },
];

export default function OnboardScreen({ navigation }: Props) {
  const listRef = useRef<FlatList>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / width);
    setActiveIdx(idx);
  };

  const goNext = () => {
    if (activeIdx < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: activeIdx + 1 });
    } else {
      navigation.navigate('Register');
    }
  };

  return (
    <View style={styles.root}>
      <FlatList
        ref={listRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyExtractor={(_, i) => String(i)}
        renderItem={({ item }) => (
          <View style={styles.slide}>
            <Text style={styles.slideIcon}>{item.icon}</Text>
            <Text style={styles.slideTitle}>{item.title}</Text>
            <Text style={styles.slideBody}>{item.body}</Text>
          </View>
        )}
      />

      {/* Dots */}
      <View style={styles.dots}>
        {SLIDES.map((_, i) => (
          <View key={i} style={[styles.dot, i === activeIdx && styles.dotActive]} />
        ))}
      </View>

      {/* Action buttons */}
      <View style={styles.actions}>
        {activeIdx < SLIDES.length - 1 ? (
          <>
            <TouchableOpacity onPress={() => navigation.navigate('Register')}>
              <Text style={styles.skipText}>Skip</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.nextBtn} onPress={goNext}>
              <Text style={styles.nextBtnText}>Next</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity style={styles.getStartedBtn} onPress={goNext}>
            <Text style={styles.getStartedText}>Get Started</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  slide: { width, paddingHorizontal: spacing.xxl, justifyContent: 'center', flex: 1 },
  slideIcon: { fontSize: 56, textAlign: 'center', marginBottom: spacing.xl },
  slideTitle: {
    color: colors.cyan, fontSize: 28, fontWeight: '800',
    textAlign: 'center', lineHeight: 36, marginBottom: spacing.lg,
  },
  slideBody: {
    color: colors.textSecondary, fontSize: 15, textAlign: 'center',
    lineHeight: 23, paddingHorizontal: spacing.sm,
  },
  dots: {
    flexDirection: 'row', justifyContent: 'center',
    gap: spacing.sm, marginBottom: spacing.xl,
  },
  dot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: colors.textMuted,
  },
  dotActive: { backgroundColor: colors.cyan, width: 24 },
  actions: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: spacing.xxl, paddingBottom: 48,
  },
  skipText: { color: colors.textMuted, fontSize: 15 },
  nextBtn: {
    backgroundColor: colors.bgCard, borderRadius: radii.full,
    paddingHorizontal: 28, paddingVertical: 12,
    borderWidth: 1, borderColor: colors.cyan,
  },
  nextBtnText: { color: colors.cyan, fontWeight: '600', fontSize: 15 },
  getStartedBtn: {
    flex: 1, backgroundColor: colors.cyan, borderRadius: radii.lg,
    paddingVertical: 16, alignItems: 'center',
  },
  getStartedText: { color: colors.textInverse, fontWeight: '700', fontSize: 16 },
});
