import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

interface ImageActionIconProps {
  parcelId: string;
  hasImage?: boolean;
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  label?: string;
}

/**
 * Displays ONLY a crisp clickable icon (never renders the parcel image inline).
 * Tapping this icon opens the dedicated Full-Screen Parcel Image Viewer (/viewer/[id]).
 */
export function ImageActionIcon({
  parcelId,
  hasImage = true,
  variant = 'light',
  size = 'md',
  showLabel = false,
  label = 'View image',
}: ImageActionIconProps) {
  const router = useRouter();

  const dimensions =
    size === 'sm' ? 'w-10 h-10' : size === 'lg' ? 'w-14 h-14' : 'w-12 h-12';
  const iconSize = size === 'sm' ? 20 : size === 'lg' ? 26 : 22;

  const containerStyle =
    variant === 'dark'
      ? 'bg-dark-surface-container border border-dark-outline'
      : hasImage
      ? 'bg-emerald-tint border border-emerald/30'
      : 'bg-light-surface-container-low border border-light-outline-variant';

  const iconColor =
    variant === 'dark' ? '#10B981' : hasImage ? '#006C49' : '#94A3B8';

  const handlePress = () => {
    router.push({ pathname: '/viewer/[id]', params: { id: parcelId } });
  };

  if (showLabel) {
    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`View parcel image for ${parcelId}`}
        className={`flex-row items-center gap-2 px-3 py-2 rounded-md active:opacity-80 ${containerStyle}`}
      >
        <MaterialIcons name="photo-library" size={iconSize} color={iconColor} />
        <Text
          className={`font-medium text-xs ${
            variant === 'dark' ? 'text-dark-on-surface' : 'text-on-emerald-tint'
          }`}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`View parcel image for ${parcelId}`}
      className={`${dimensions} rounded-md items-center justify-center shrink-0 active:opacity-75 ${containerStyle}`}
    >
      <MaterialIcons name="image" size={iconSize} color={iconColor} />
      {hasImage && (
        <View className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-light-primary items-center justify-center border border-white">
          <MaterialIcons name="visibility" size={10} color="#FFFFFF" />
        </View>
      )}
    </Pressable>
  );
}
