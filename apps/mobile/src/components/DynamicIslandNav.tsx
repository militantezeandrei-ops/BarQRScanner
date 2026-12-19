import React from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useSyncStore } from '../store/useSyncStore';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type RouteMeta = {
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
};

const ROUTE_META: Record<string, RouteMeta> = {
  index: { label: 'Home', icon: 'home' },
  scanner: { label: 'Scan', icon: 'qr-code-scanner' },
  parcels: { label: 'Parcels', icon: 'inventory-2' },
  images: { label: 'Local', icon: 'photo-library' },
  profile: { label: 'Hub', icon: 'tune' },
};

export function DynamicIslandNav({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const pendingCount = useSyncStore((s) => s.pendingCount);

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
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const meta = ROUTE_META[route.name] ?? {
            label: descriptors[route.key]?.options.title ?? route.name,
            icon: 'circle' as const,
          };
          const isScanner = route.name === 'scanner';
          const showPendingDot = route.name === 'profile' && pendingCount > 0;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              LayoutAnimation.configureNext(
                LayoutAnimation.Presets.easeInEaseOut
              );
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={
                descriptors[route.key]?.options.tabBarAccessibilityLabel ??
                meta.label
              }
              onPress={onPress}
              onLongPress={onLongPress}
              className={
                isFocused
                  ? 'flex-row items-center justify-center gap-1.5 h-11 px-4 rounded-full bg-emerald'
                  : 'w-11 h-11 rounded-full items-center justify-center'
              }
              style={
                !isFocused && isScanner
                  ? styles.inactiveScannerRing
                  : !isFocused
                  ? styles.inactivePill
                  : undefined
              }
            >
              <View className="relative items-center justify-center">
                <MaterialIcons
                  name={meta.icon}
                  size={20}
                  color={isFocused ? '#002113' : isScanner ? '#10B981' : '#94A3B8'}
                />
                {showPendingDot ? <View style={styles.pendingDot} /> : null}
              </View>

              {isFocused ? (
                <Text
                  className="font-medium text-xs"
                  style={styles.activeLabel}
                  numberOfLines={1}
                >
                  {meta.label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 40,
  },
  island: {
    backgroundColor: 'rgba(11,15,20,0.96)',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 22,
    elevation: 18,
  },
  inactivePill: {
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  inactiveScannerRing: {
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderColor: 'rgba(16,185,129,0.55)',
    borderWidth: 1.5,
  },
  activeLabel: {
    color: '#002113',
  },
  pendingDot: {
    position: 'absolute',
    top: -2,
    right: -3,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
    borderWidth: 1,
    borderColor: '#0B0F14',
  },
});
