import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useScannerStore } from '../store/useScannerStore';

type NavItemKey = 'scans' | 'scan' | 'refund';

interface NavPillButtonProps {
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  focused: boolean;
  isScan: boolean;
  isRefund: boolean;
  isRefundMode: boolean;
  showRefundDot: boolean;
  onPress: () => void;
}

const NavPillButton = React.memo(function NavPillButton({
  label,
  icon,
  focused,
  isScan,
  isRefund,
  isRefundMode,
  showRefundDot,
  onPress,
}: NavPillButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const didMountRef = useRef(false);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (focused) {
      scale.setValue(0.92);
      Animated.spring(scale, {
        toValue: 1,
        stiffness: 360,
        damping: 18,
        mass: 0.65,
        useNativeDriver: true,
      }).start();
    }
  }, [focused, scale]);

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.93,
      stiffness: 420,
      damping: 22,
      mass: 0.5,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      stiffness: 340,
      damping: 18,
      mass: 0.6,
      useNativeDriver: true,
    }).start();
  };

  const useRedFill = focused && (isRefund || (isScan && isRefundMode));
  const iconColor = focused
    ? useRedFill
      ? '#FFFFFF'
      : '#002113'
    : isScan
    ? isRefundMode
      ? '#EF4444'
      : '#10B981'
    : isRefund && isRefundMode
    ? '#FCA5A5'
    : '#CBD5E1';

  const labelColor = focused
    ? useRedFill
      ? '#FFFFFF'
      : '#002113'
    : isRefund && isRefundMode
    ? '#FCA5A5'
    : '#CBD5E1';

  if (isScan) {
    return (
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={focused ? { selected: true } : {}}
          accessibilityLabel={label}
          onPress={onPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          style={[
            styles.scanCenterBtn,
            focused
              ? useRedFill
                ? styles.activePillRed
                : styles.activePillEmerald
              : isRefundMode
              ? styles.inactiveRefundRing
              : styles.inactiveScannerRing,
          ]}
        >
          <MaterialIcons name={icon} size={23} color={iconColor} />
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={focused ? { selected: true } : {}}
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          styles.fixedTabPill,
          focused
            ? useRedFill
              ? styles.activePillRed
              : styles.activePillEmerald
            : isRefund && isRefundMode
            ? styles.inactiveRefundRing
            : styles.inactivePill,
        ]}
      >
        <View style={styles.iconWrap}>
          <MaterialIcons name={icon} size={19} color={iconColor} />
          {showRefundDot ? <View style={styles.refundDot} /> : null}
        </View>
        <Text
          allowFontScaling={false}
          style={[styles.tabLabel, { color: labelColor }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
});

export function DynamicIslandNav({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const activeListType = useScannerStore((s) => s.activeListType);
  const setActiveListType = useScannerStore((s) => s.setActiveListType);
  const refundCount = useScannerStore((s) => s.refundCount);

  const activeRouteName = state.routes[state.index]?.name ?? 'index';
  const isRefundMode = activeListType === 'refund';

  // Fixed-size 3-button bottom bar: Scans | Scan (centered QR) | Refund
  const items: Array<{
    key: NavItemKey;
    label: string;
    icon: React.ComponentProps<typeof MaterialIcons>['name'];
    focused: boolean;
    onPress: () => void;
  }> = [
    {
      key: 'scans',
      label: 'Scans',
      icon: 'table-chart',
      focused: activeRouteName === 'index' && !isRefundMode,
      onPress: () => {
        if (activeRouteName !== 'index' || isRefundMode) {
          setActiveListType('normal');
          navigation.navigate('index');
        }
      },
    },
    {
      key: 'scan',
      label: 'Scan',
      icon: 'qr-code-scanner',
      focused: activeRouteName === 'scanner',
      onPress: () => {
        if (activeRouteName !== 'scanner') {
          navigation.navigate('scanner');
        }
      },
    },
    {
      key: 'refund',
      label: 'Refund',
      icon: 'assignment-return',
      focused: activeRouteName === 'index' && isRefundMode,
      onPress: () => {
        if (activeRouteName !== 'index' || !isRefundMode) {
          setActiveListType('refund');
          navigation.navigate('index');
        }
      },
    },
  ];

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outer,
        {
          bottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      <View style={styles.island}>
        {items.map((item) => {
          const isScan = item.key === 'scan';
          const isRefund = item.key === 'refund';
          return (
            <NavPillButton
              key={item.key}
              label={item.label}
              icon={item.icon}
              focused={item.focused}
              isScan={isScan}
              isRefund={isRefund}
              isRefundMode={isRefundMode}
              showRefundDot={isRefund && !item.focused && refundCount > 0}
              onPress={item.onPress}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    zIndex: 40,
  },
  island: {
    backgroundColor: 'rgba(11,15,20,0.96)',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 22,
    elevation: 18,
  },
  fixedTabPill: {
    width: 98,
    height: 42,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  scanCenterBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activePillEmerald: {
    backgroundColor: '#10B981',
  },
  activePillRed: {
    backgroundColor: '#EF4444',
  },
  inactivePill: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  inactiveScannerRing: {
    backgroundColor: 'rgba(16,185,129,0.10)',
    borderColor: 'rgba(16,185,129,0.6)',
    borderWidth: 1.5,
  },
  inactiveRefundRing: {
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderColor: 'rgba(239,68,68,0.6)',
    borderWidth: 1.5,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
  refundDot: {
    position: 'absolute',
    top: -2,
    right: -3,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1,
    borderColor: '#0B0F14',
  },
});
