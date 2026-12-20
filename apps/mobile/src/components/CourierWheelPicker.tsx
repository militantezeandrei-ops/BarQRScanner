import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { CourierCode, COURIER_COLORS, COURIERS } from '@scantrack/shared';

const ITEM_WIDTH = 104;
const WHEEL_WIDTH = ITEM_WIDTH * 3;
const WHEEL_HEIGHT = 54;

interface CourierWheelPickerProps {
  selectedCourier: CourierCode;
  onSelect: (courier: CourierCode) => void;
}

const WheelItem = React.memo(function WheelItem({
  courier,
  index,
  scrollX,
  isSelected,
  onPressItem,
}: {
  courier: CourierCode;
  index: number;
  scrollX: Animated.Value;
  isSelected: boolean;
  onPressItem: (index: number, courier: CourierCode) => void;
}) {
  const brand = COURIER_COLORS[courier];
  const inputRange = [
    (index - 2) * ITEM_WIDTH,
    (index - 1) * ITEM_WIDTH,
    index * ITEM_WIDTH,
    (index + 1) * ITEM_WIDTH,
    (index + 2) * ITEM_WIDTH,
  ];

  const scale = scrollX.interpolate({
    inputRange,
    outputRange: [0.72, 0.84, 1.06, 0.84, 0.72],
    extrapolate: 'clamp',
  });

  const opacity = scrollX.interpolate({
    inputRange,
    outputRange: [0, 0.54, 1, 0.54, 0],
    extrapolate: 'clamp',
  });

  const translateY = scrollX.interpolate({
    inputRange,
    outputRange: [6, 3, -2, 3, 6],
    extrapolate: 'clamp',
  });

  const handlePress = useCallback(() => {
    onPressItem(index, courier);
  }, [onPressItem, index, courier]);

  return (
    <Animated.View
      style={[
        styles.itemSlot,
        {
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`Select courier ${courier}`}
        style={[
          styles.pill,
          isSelected
            ? {
                backgroundColor: brand.bg,
                borderColor: 'rgba(255,255,255,0.45)',
              }
            : styles.inactivePill,
        ]}
      >
        {!isSelected ? (
          <View style={[styles.colorDot, { backgroundColor: brand.bg }]} />
        ) : null}
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[
            styles.pillText,
            isSelected
              ? { color: brand.text, fontFamily: 'Inter_700Bold' }
              : styles.inactivePillText,
          ]}
        >
          {courier}
        </Text>
      </Pressable>
    </Animated.View>
  );
});

export const CourierWheelPicker = React.memo(function CourierWheelPicker({
  selectedCourier,
  onSelect,
}: CourierWheelPickerProps) {
  const flatListRef = useRef<FlatList<CourierCode>>(null);
  const selectedIndex = Math.max(0, COURIERS.indexOf(selectedCourier));
  const scrollX = useRef(new Animated.Value(selectedIndex * ITEM_WIDTH)).current;
  const lastReportedIndexRef = useRef<number>(selectedIndex);
  const isUserScrollingRef = useRef(false);

  // Sync wheel position cleanly when courier changes externally or on mount
  useEffect(() => {
    const targetIdx = Math.max(0, COURIERS.indexOf(selectedCourier));
    if (targetIdx !== lastReportedIndexRef.current && !isUserScrollingRef.current) {
      lastReportedIndexRef.current = targetIdx;
      flatListRef.current?.scrollToOffset({
        offset: targetIdx * ITEM_WIDTH,
        animated: true,
      });
    }
  }, [selectedCourier]);

  const commitIndex = useCallback(
    (rawOffsetX: number) => {
      const idx = Math.round(rawOffsetX / ITEM_WIDTH);
      const clamped = Math.max(0, Math.min(COURIERS.length - 1, idx));
      if (clamped !== lastReportedIndexRef.current) {
        lastReportedIndexRef.current = clamped;
        const courier = COURIERS[clamped];
        onSelect(courier);
        Haptics.selectionAsync().catch(() => {});
      }
    },
    [onSelect]
  );

  const handlePressItem = useCallback(
    (index: number, courier: CourierCode) => {
      isUserScrollingRef.current = false;
      flatListRef.current?.scrollToOffset({
        offset: index * ITEM_WIDTH,
        animated: true,
      });
      if (index !== lastReportedIndexRef.current) {
        lastReportedIndexRef.current = index;
        onSelect(courier);
        Haptics.selectionAsync().catch(() => {});
      }
    },
    [onSelect]
  );

  const handleScroll = useRef(
    Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
      useNativeDriver: true,
    })
  ).current;

  const handleScrollBeginDrag = useCallback(() => {
    isUserScrollingRef.current = true;
  }, []);

  const handleMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      isUserScrollingRef.current = false;
      commitIndex(e.nativeEvent.contentOffset.x);
    },
    [commitIndex]
  );

  const handleScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const velocityX = Math.abs(e.nativeEvent.velocity?.x ?? 0);
      if (velocityX < 0.08) {
        isUserScrollingRef.current = false;
        commitIndex(e.nativeEvent.contentOffset.x);
      }
    },
    [commitIndex]
  );

  const getItemLayout = useCallback(
    (_data: ArrayLike<CourierCode> | null | undefined, index: number) => ({
      length: ITEM_WIDTH,
      offset: index * ITEM_WIDTH,
      index,
    }),
    []
  );

  const keyExtractor = useCallback((item: CourierCode) => item, []);

  const renderItem = useCallback(
    ({ item, index }: { item: CourierCode; index: number }) => (
      <WheelItem
        courier={item}
        index={index}
        scrollX={scrollX}
        isSelected={item === selectedCourier}
        onPressItem={handlePressItem}
      />
    ),
    [scrollX, selectedCourier, handlePressItem]
  );

  const activeBrand = COURIER_COLORS[selectedCourier];

  return (
    <View style={styles.container}>
      {/* Center game-style lock frame tinted in selected company's color */}
      <View
        pointerEvents="none"
        style={[
          styles.centerLockSlot,
          {
            borderColor: activeBrand.bg,
            shadowColor: activeBrand.bg,
          },
        ]}
      >
        <View style={[styles.tickTop, { backgroundColor: activeBrand.bg }]} />
        <View style={[styles.tickBottom, { backgroundColor: activeBrand.bg }]} />
      </View>

      <Animated.FlatList
        ref={flatListRef}
        data={COURIERS}
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        snapToInterval={ITEM_WIDTH}
        decelerationRate="fast"
        initialScrollIndex={selectedIndex}
        getItemLayout={getItemLayout}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        contentContainerStyle={styles.contentContainer}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={handleScrollBeginDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        onScrollEndDrag={handleScrollEndDrag}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: WHEEL_WIDTH,
    height: WHEEL_HEIGHT,
    overflow: 'hidden',
    alignSelf: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: 'rgba(11, 15, 20, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  contentContainer: {
    paddingHorizontal: ITEM_WIDTH,
    alignItems: 'center',
  },
  itemSlot: {
    width: ITEM_WIDTH,
    height: WHEEL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  pill: {
    width: '100%',
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  inactivePill: {
    backgroundColor: 'rgba(30, 41, 59, 0.65)',
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  colorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  pillText: {
    fontSize: 10.5,
    lineHeight: 13,
    textAlign: 'center',
  },
  inactivePillText: {
    color: 'rgba(248, 250, 252, 0.85)',
    fontFamily: 'Inter_600SemiBold',
  },
  centerLockSlot: {
    position: 'absolute',
    left: ITEM_WIDTH - 1,
    top: 4,
    width: ITEM_WIDTH + 2,
    height: WHEEL_HEIGHT - 8,
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 4,
  },
  tickTop: {
    position: 'absolute',
    top: -4,
    alignSelf: 'center',
    width: 14,
    height: 3,
    borderRadius: 2,
  },
  tickBottom: {
    position: 'absolute',
    bottom: -4,
    alignSelf: 'center',
    width: 14,
    height: 3,
    borderRadius: 2,
  },
});
