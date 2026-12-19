import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  IslandNotificationType,
  useNotificationStore,
} from '../store/useNotificationStore';

type IconConfig = {
  name: React.ComponentProps<typeof MaterialIcons>['name'];
  color: string;
  bgColor: string;
  badgeBg: string;
  badgeText: string;
};

const ICON_MAP: Record<IslandNotificationType, IconConfig> = {
  success: {
    name: 'check-circle',
    color: '#10B981',
    bgColor: 'rgba(16, 185, 129, 0.16)',
    badgeBg: 'rgba(16, 185, 129, 0.18)',
    badgeText: '#10B981',
  },
  duplicate: {
    name: 'warning',
    color: '#EF4444',
    bgColor: 'rgba(239, 68, 68, 0.16)',
    badgeBg: 'rgba(239, 68, 68, 0.2)',
    badgeText: '#F87171',
  },
  sync: {
    name: 'cloud-done',
    color: '#10B981',
    bgColor: 'rgba(16, 185, 129, 0.16)',
    badgeBg: 'rgba(16, 185, 129, 0.18)',
    badgeText: '#10B981',
  },
  error: {
    name: 'error-outline',
    color: '#EF4444',
    bgColor: 'rgba(239, 68, 68, 0.16)',
    badgeBg: 'rgba(239, 68, 68, 0.2)',
    badgeText: '#F87171',
  },
  info: {
    name: 'notifications',
    color: '#38BDF8',
    bgColor: 'rgba(56, 189, 248, 0.16)',
    badgeBg: 'rgba(56, 189, 248, 0.18)',
    badgeText: '#38BDF8',
  },
};

export function DynamicIslandNotification() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const current = useNotificationStore((s) => s.current);
  const dismiss = useNotificationStore((s) => s.dismiss);

  const translateY = useRef(new Animated.Value(-40)).current;
  const scale = useRef(new Animated.Value(0.78)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!current) {
      translateY.setValue(-40);
      scale.setValue(0.78);
      opacity.setValue(0);
      return;
    }

    translateY.setValue(-40);
    scale.setValue(0.78);
    opacity.setValue(0);

    Animated.parallel([
      Animated.spring(translateY, {
        toValue: 0,
        damping: 18,
        stiffness: 240,
        mass: 0.8,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 16,
        stiffness: 260,
        mass: 0.8,
        useNativeDriver: true,
      }),
      Animated.spring(opacity, {
        toValue: 1,
        damping: 20,
        stiffness: 280,
        useNativeDriver: true,
      }),
    ]).start();
  }, [current, opacity, scale, translateY]);

  if (!current) {
    return null;
  }

  const config = ICON_MAP[current.type];

  const handlePress = () => {
    const route = current.actionRoute;
    dismiss();
    if (route) {
      router.push(route as never);
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top, 12) + 4,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.pill,
          {
            opacity,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        <Pressable
          onPress={handlePress}
          accessibilityRole="button"
          accessibilityLabel={current.title}
          className="flex-row items-center gap-2.5 flex-1 min-w-0 py-0.5"
        >
          <View
            style={[styles.iconBadge, { backgroundColor: config.bgColor }]}
          >
            <MaterialIcons name={config.name} size={18} color={config.color} />
          </View>

          <View className="flex-1 min-w-0">
            <Text
              className="font-medium text-xs text-dark-on-surface"
              numberOfLines={1}
            >
              {current.title}
            </Text>
            {current.subtitle ? (
              <Text
                className="font-mono text-[11px] text-dark-on-surface-variant"
                numberOfLines={1}
              >
                {current.subtitle}
              </Text>
            ) : null}
          </View>

          {current.badge ? (
            <View
              style={[styles.badge, { backgroundColor: config.badgeBg }]}
            >
              <Text
                className="font-mono text-[10px]"
                style={{ color: config.badgeText }}
              >
                {current.badge}
              </Text>
            </View>
          ) : null}
        </Pressable>

        <Pressable
          onPress={dismiss}
          accessibilityLabel="Dismiss notification"
          hitSlop={8}
          className="w-7 h-7 rounded-full items-center justify-center ml-1 active:opacity-70"
          style={styles.closeBtn}
        >
          <Text className="text-dark-on-surface-variant text-sm leading-none font-medium">
            ×
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 100,
    alignItems: 'center',
  },
  pill: {
    width: '100%',
    maxWidth: 380,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0B0F14',
    borderWidth: 1,
    borderColor: '#1E293B',
    borderRadius: 28,
    paddingHorizontal: 10,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 16,
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  closeBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
});
