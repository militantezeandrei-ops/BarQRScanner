import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

interface ImageActionIconProps {
  parcelId: string;
  hasImage?: boolean;
  variant?: 'light' | 'dark';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  label?: string;
}

/**
 * Displays ONLY a crisp clickable icon (never renders the parcel image inline).
 * - When a local photo exists: opens Full-Screen Viewer (/viewer/[id]).
 * - When no local photo exists: opens Scanner in manual capture mode for that row.
 */
export function ImageActionIcon({
  parcelId,
  hasImage = false,
  variant = 'light',
  size = 'md',
  showLabel = false,
  label,
}: ImageActionIconProps) {
  const router = useRouter();

  const dimensions =
    size === 'xs'
      ? 'w-[17px] h-[17px]'
      : size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
      ? 'w-14 h-14'
      : 'w-11 h-11';
  const iconSize = size === 'xs' ? 11 : size === 'sm' ? 18 : size === 'lg' ? 26 : 20;

  const containerStyle =
    variant === 'dark'
      ? 'bg-dark-surface-container border border-dark-outline'
      : hasImage
      ? 'bg-emerald-tint border border-emerald/30'
      : 'bg-light-surface-container-low border border-light-outline-variant';

  const iconColor =
    variant === 'dark' ? (hasImage ? '#10B981' : '#94A3B8') : hasImage ? '#006C49' : '#64748B';

  const resolvedLabel = label ?? (hasImage ? 'View photo' : 'Add photo');

  const handlePress = () => {
    if (hasImage) {
      router.push({ pathname: '/viewer/[id]', params: { id: parcelId } });
    } else {
      router.navigate({ pathname: '/(tabs)/scanner', params: { captureForId: parcelId } });
    }
  };

  if (showLabel) {
    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`${resolvedLabel} for ${parcelId}`}
        className={`flex-row items-center gap-2 px-3 py-2 rounded-md active:opacity-80 ${containerStyle}`}
      >
        <MaterialIcons
          name={hasImage ? 'photo-library' : 'add-a-photo'}
          size={iconSize}
          color={iconColor}
        />
        <Text
          className={`font-medium text-xs ${
            variant === 'dark'
              ? 'text-dark-on-surface'
              : hasImage
              ? 'text-on-emerald-tint'
              : 'text-light-on-surface'
          }`}
        >
          {resolvedLabel}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={size === 'xs' ? 6 : undefined}
      accessibilityRole="button"
      accessibilityLabel={`${resolvedLabel} for ${parcelId}`}
      className={`${dimensions} ${
        size === 'xs' ? 'rounded' : 'rounded-md'
      } items-center justify-center shrink-0 active:opacity-75 ${containerStyle}`}
    >
      <MaterialIcons
        name={hasImage ? 'image' : 'add-a-photo'}
        size={iconSize}
        color={iconColor}
      />
      {hasImage && size !== 'xs' ? (
        <View className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-light-primary items-center justify-center border border-white">
          <MaterialIcons name="visibility" size={9} color="#FFFFFF" />
        </View>
      ) : null}
    </Pressable>
  );
}
