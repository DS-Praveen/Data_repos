import React from 'react';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import type { RootStackParamList, TabParamList } from '../types';
import { useEnergyStore } from '../store/useEnergyStore';
import { colors } from '../config/theme';

import OnboardScreen from '../screens/Onboard/OnboardScreen';
import RegisterScreen from '../screens/Onboard/RegisterScreen';
import DashboardScreen from '../screens/Dashboard/DashboardScreen';
import MarketScreen from '../screens/Market/MarketScreen';
import BidScreen from '../screens/Bid/BidScreen';
import WalletScreen from '../screens/Wallet/WalletScreen';
import TradeHistoryScreen from '../screens/TradeHistory/TradeHistoryScreen';
import SettingsScreen from '../screens/Settings/SettingsScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const DarkTheme = {
  ...DefaultTheme,
  dark: true,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.cyan,
    background: colors.bg,
    card: colors.bgTab,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.cyan,
  },
};

// Tab labels with Unicode icons (no vector-icon dependency needed)
const TAB_CONFIG: Record<keyof TabParamList, { label: string; icon: string }> = {
  Dashboard:    { label: 'Home',    icon: '\u26A1' },  // lightning
  Market:       { label: 'Market',  icon: '\uD83D\uDCC8' },  // chart up
  Bid:          { label: 'Bid',     icon: '\uD83D\uDCB1' },  // money
  Wallet:       { label: 'Wallet',  icon: '\uD83D\uDCB3' },  // credit card
  TradeHistory: { label: 'History', icon: '\uD83D\uDCCB' },  // clipboard
  Settings:     { label: 'Config',  icon: '\u2699' },         // gear
};

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: colors.bgTab },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        tabBarStyle: {
          backgroundColor: colors.bgTab,
          borderTopColor: colors.border,
          height: 60,
          paddingBottom: 6,
        },
        tabBarActiveTintColor: colors.cyan,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabel: TAB_CONFIG[route.name].label,
        tabBarIcon: ({ color }) => (
          // Render the unicode icon as the tab icon
          <>{/* React Native Text as icon */}</>
        ),
        // Use tabBarLabel only (icon via label prefix)
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      })}
    >
      <Tab.Screen name="Dashboard"    component={DashboardScreen}    options={{ title: 'Dashboard' }} />
      <Tab.Screen name="Market"       component={MarketScreen}       options={{ title: 'Market' }} />
      <Tab.Screen name="Bid"          component={BidScreen}          options={{ title: 'Place Bid' }} />
      <Tab.Screen name="Wallet"       component={WalletScreen}       options={{ title: 'Wallet' }} />
      <Tab.Screen name="TradeHistory" component={TradeHistoryScreen} options={{ title: 'Trade History' }} />
      <Tab.Screen name="Settings"     component={SettingsScreen}     options={{ title: 'Settings' }} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  const isRegistered = useEnergyStore((s) => s.isRegistered);

  return (
    <NavigationContainer theme={DarkTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!isRegistered ? (
          <>
            <Stack.Screen name="Onboard" component={OnboardScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
          </>
        ) : (
          <Stack.Screen name="Main" component={MainTabs} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
