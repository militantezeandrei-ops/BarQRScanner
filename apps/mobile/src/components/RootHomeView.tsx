import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CourierCode,
  COURIER_COLORS,
  FolderRecord,
  formatTime12h,
  ParcelRecord,
} from '@scantrack/shared';

export interface RootFolderSummary {
  folder: FolderRecord;
  totalCount: number;
  subfolderCount: number;
  lastScanTime: string | null;
  dominantCourier: CourierCode | null;
  courierSummary: Array<{ courier: CourierCode; count: number }>;
}

export interface RootHomeViewProps {
  isRefundList: boolean;
  todayLabel: string;
  todayCount: number;
  totalListCount: number;
  lastScanTime: string | null;
  activeBatchName: string;
  activeBatchFolderId: string | null;
  courierMix: Array<{ courier: CourierCode; count: number }>;
  isTodayMix: boolean;
  rootSearch: string;
  searchMatchedParcels: ParcelRecord[];
  onOpenParcel: (id: string) => void;
  folders: RootFolderSummary[];
  unfiledCount: number;
  onResumeScan: () => void;
  onCreateFolder: () => void;
  onOpenFolder: (folderId: string) => void;
  onQuickScanFolder: (folderId: string) => void;
  onManageFolder: (folder: FolderRecord) => void;
  onOpenUnfiled: () => void;
}

const COURIER_SHORT_LABELS: Record<CourierCode, string> = {
  'LEX/Lazada': 'LEX',
  'SPX/Shopee': 'SPX',
  'Flash Express': 'Flash',
  'J&T Express': 'J&T',
  XDE: 'XDE',
  'YTO Express': 'YTO',
  'J&T Cargo': 'Cargo',
  'Ninja Van': 'Ninja',
  'Drop Off': 'Drop Off',
};

function formatCompactCourierSummary(
  summary: Array<{ courier: CourierCode; count: number }>
): string {
  return summary
    .slice(0, 2)
    .map((entry) => `${entry.count} ${COURIER_SHORT_LABELS[entry.courier]}`)
    .join(' · ');
}

function chunkIntoPairs<T>(items: T[]): Array<[T, T | null]> {
  const rows: Array<[T, T | null]> = [];
  for (let i = 0; i < items.length; i += 2) {
    rows.push([items[i], items[i + 1] ?? null]);
  }
  return rows;
}

const RootFolderCard = React.memo(function RootFolderCard({
  item,
  isRefundList,
  isCompact,
  onOpenFolder,
  onQuickScanFolder,
  onManageFolder,
}: {
  item: RootFolderSummary;
  isRefundList: boolean;
  isCompact: boolean;
  onOpenFolder: (folderId: string) => void;
  onQuickScanFolder: (folderId: string) => void;
  onManageFolder: (folder: FolderRecord) => void;
}) {
  const { folder, totalCount, subfolderCount, lastScanTime, dominantCourier, courierSummary } = item;

  // Universal big gradient folder card: Deep Slate Gray for Scans; Deep Navy Blue for Refund
  const gradientColors: [string, string, string] = isRefundList
    ? ['#0B1F4B', '#142E66', '#1E3A8A']
    : ['#1E293B', '#283548', '#334155'];
  const cardBorderColor = isRefundList ? '#3B82F6' : '#475569';
  const iconBoxBg = isRefundList ? '#1D4ED8' : '#0F2937';
  const iconColor = isRefundList ? '#93C5FD' : '#34D399';
  const countColor = isRefundList ? '#93C5FD' : '#34D399';
  const scanBtnBg = isRefundList ? '#2563EB' : '#10B981';
  const scanIconColor = isRefundList ? '#FFFFFF' : '#002113';
  const badgeBg = isRefundList ? 'rgba(59, 130, 246, 0.25)' : 'rgba(16, 185, 129, 0.20)';
  const badgeBorder = isRefundList ? 'rgba(147, 197, 253, 0.50)' : 'rgba(110, 231, 183, 0.40)';
  const badgeText = isRefundList ? '#DBEAFE' : '#D1FAE5';

  const iconBoxSize = isCompact ? 32 : 36;
  const scanBtnSize = isCompact ? 30 : 32;

  const summaryText =
    courierSummary.length > 0
      ? formatCompactCourierSummary(courierSummary)
      : totalCount > 0
      ? `${totalCount} item${totalCount === 1 ? '' : 's'}`
      : 'Empty';

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={() => onOpenFolder(folder.id)}
      onLongPress={() => onManageFolder(folder)}
      accessibilityRole="button"
      accessibilityLabel={`Open folder ${folder.name}`}
      style={styles.gridCardPressable}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.folderGradientCard,
          {
            borderColor: cardBorderColor,
            minHeight: isCompact ? 152 : 166,
            padding: isCompact ? 10 : 12,
          },
        ]}
      >
        {/* Top Action Row: Icon Box | Quick Scan QR + Options */}
        <View style={styles.cardTopRow}>
          <View
            style={[
              styles.folderIconBox,
              {
                width: iconBoxSize,
                height: iconBoxSize,
                backgroundColor: iconBoxBg,
              },
            ]}
          >
            <MaterialIcons name="folder" size={isCompact ? 18 : 20} color={iconColor} />
          </View>

          <View style={styles.cardTopActions}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={(e) => {
                e.stopPropagation();
                onQuickScanFolder(folder.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Scan into ${folder.name}`}
              style={[
                styles.quickScanCircle,
                {
                  width: scanBtnSize,
                  height: scanBtnSize,
                  borderRadius: scanBtnSize / 2,
                  backgroundColor: scanBtnBg,
                },
              ]}
            >
              <MaterialIcons name="qr-code-scanner" size={isCompact ? 15 : 16} color={scanIconColor} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={(e) => {
                e.stopPropagation();
                onManageFolder(folder);
              }}
              hitSlop={{ top: 6, right: 6, bottom: 6, left: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Folder options for ${folder.name}`}
              style={styles.moreBtn}
            >
              <MaterialIcons name="more-vert" size={18} color="#CBD5E1" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Middle: Name, Count, Mode / Courier Pills */}
        <View style={styles.cardMiddle}>
          <Text
            style={[
              styles.folderTitle,
              { fontSize: isCompact ? 13 : 14, lineHeight: isCompact ? 17 : 19 },
            ]}
            numberOfLines={2}
            maxFontSizeMultiplier={1.15}
          >
            {folder.name}
          </Text>

          <View style={styles.countRow}>
            <Text
              allowFontScaling={false}
              style={[
                styles.folderBigCount,
                {
                  color: countColor,
                  fontSize: isCompact ? 20 : 22,
                  lineHeight: isCompact ? 24 : 26,
                },
              ]}
            >
              {totalCount}
            </Text>
            <Text allowFontScaling={false} style={styles.countUnit}>
              {totalCount === 1 ? 'item' : 'items'}
            </Text>
            {subfolderCount > 0 ? (
              <View style={styles.subPill}>
                <Text allowFontScaling={false} style={styles.subPillText}>
                  {subfolderCount} sub
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.badgeRow}>
            {folder.anyCourier ? (
              <View
                style={[
                  styles.modeBadge,
                  { backgroundColor: badgeBg, borderColor: badgeBorder },
                ]}
              >
                <MaterialIcons name="bolt" size={11} color={badgeText} />
                <Text
                  allowFontScaling={false}
                  style={[styles.modeBadgeText, { color: badgeText }]}
                  numberOfLines={1}
                >
                  Any Courier
                </Text>
              </View>
            ) : dominantCourier ? (
              <View
                style={[
                  styles.modeBadge,
                  { backgroundColor: 'rgba(15, 23, 42, 0.55)', borderColor: '#475569' },
                ]}
              >
                <View
                  style={[
                    styles.courierTinyDot,
                    { backgroundColor: COURIER_COLORS[dominantCourier].bg },
                  ]}
                />
                <Text
                  allowFontScaling={false}
                  style={styles.modeBadgeNeutralText}
                  numberOfLines={1}
                >
                  {COURIER_SHORT_LABELS[dominantCourier]}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Footer: Courier Breakdown + 12h Timestamp (NO Copy button) */}
        <View style={styles.cardFooter}>
          <Text
            allowFontScaling={false}
            style={styles.footerSummary}
            numberOfLines={1}
          >
            {summaryText}
          </Text>
          <Text
            allowFontScaling={false}
            style={styles.footerTime}
            numberOfLines={1}
          >
            {lastScanTime ?? '—'}
          </Text>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
});

export function RootHomeView({
  isRefundList,
  todayLabel,
  todayCount,
  totalListCount,
  lastScanTime,
  activeBatchName,
  courierMix,
  isTodayMix,
  rootSearch,
  searchMatchedParcels,
  onOpenParcel,
  folders,
  unfiledCount,
  onResumeScan,
  onCreateFolder,
  onOpenFolder,
  onQuickScanFolder,
  onManageFolder,
  onOpenUnfiled,
}: RootHomeViewProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompact = width < 380;
  const isWide = width >= 680;

  // True Navy Blue for Refund mode (no purple, no red warning tint); Emerald for Scans mode
  const accentColor = isRefundList ? '#1D4ED8' : '#10B981';
  const dotColor = isRefundList ? '#3B82F6' : '#10B981';
  const heroEyebrowColor = isRefundList ? '#93C5FD' : '#10B981';
  const heroCtaText = isRefundList ? '#FFFFFF' : '#002113';
  const isSearching = rootSearch.trim().length > 0;
  const displayedMatches = searchMatchedParcels.slice(0, 25);
  const folderRows = chunkIntoPairs(folders);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: isCompact ? 12 : 14,
          paddingBottom: Math.max(insets.bottom, 12) + 108,
        },
        isWide && styles.wideContent,
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Today's Pulse Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroStatCol}>
            <View style={styles.heroEyebrowRow}>
              {isRefundList ? (
                <View style={[styles.dot, { backgroundColor: dotColor }]} />
              ) : null}
              <Text
                maxFontSizeMultiplier={1.15}
                style={[styles.heroEyebrow, { color: heroEyebrowColor }]}
              >
                {isRefundList ? `RETURNS · ${todayLabel}` : `TODAY · ${todayLabel}`}
              </Text>
            </View>

            <View style={styles.heroCountRow}>
              <Text allowFontScaling={false} style={styles.heroCount}>
                {todayCount}
              </Text>
              <Text maxFontSizeMultiplier={1.15} style={styles.heroCountUnit}>
                {isRefundList ? 'refunded / cancelled' : 'parcels scanned'}
                {todayCount === 0 && totalListCount > 0 ? ` · ${totalListCount} total` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.heroLastPill}>
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text allowFontScaling={false} style={styles.heroLastText}>
              {lastScanTime ? `Last ${lastScanTime}` : 'Ready'}
            </Text>
          </View>
        </View>

        <View style={styles.heroDividerRow}>
          <View style={styles.heroBatchCol}>
            <Text maxFontSizeMultiplier={1.15} style={styles.heroBatchLabel}>
              {isRefundList ? 'Active return batch' : 'Active batch'}
            </Text>
            <Text
              maxFontSizeMultiplier={1.15}
              style={styles.heroBatchName}
              numberOfLines={1}
            >
              {activeBatchName}
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.82}
            onPress={onResumeScan}
            accessibilityRole="button"
            accessibilityLabel={isRefundList ? 'Scan Return' : 'Resume Scan'}
            style={[
              styles.heroCtaBtn,
              {
                backgroundColor: accentColor,
                paddingHorizontal: isCompact ? 13 : 16,
              },
            ]}
          >
            <MaterialIcons name="qr-code-scanner" size={16} color={heroCtaText} />
            <Text
              allowFontScaling={false}
              style={[styles.heroCtaText, { color: heroCtaText }]}
              numberOfLines={1}
            >
              {isRefundList ? 'Scan Return' : 'Resume Scan'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Outlined Courier Count Summary Container Box (No Expansion, Read-Only Summary) */}
      <View style={styles.outlinedBox}>
        <View style={styles.boxHeader}>
          <Text maxFontSizeMultiplier={1.15} style={styles.boxHeaderTitle}>
            {isRefundList
              ? 'Returns by Courier'
              : isTodayMix
              ? 'Today by Courier'
              : 'By Courier'}
          </Text>
          <Text allowFontScaling={false} style={styles.boxHeaderCount}>
            {courierMix.length} {isRefundList ? 'couriers' : 'active'}
          </Text>
        </View>

        {courierMix.length > 0 ? (
          <View style={styles.courierWrapGrid}>
            {courierMix.map(({ courier, count }) => {
              const brand = COURIER_COLORS[courier];
              return (
                <View
                  key={courier}
                  style={[
                    styles.courierSummaryPill,
                    {
                      backgroundColor: brand.tintBg,
                      borderColor: brand.tintBorder,
                    },
                  ]}
                >
                  <View style={[styles.courierDot, { backgroundColor: brand.bg }]} />
                  <Text
                    allowFontScaling={false}
                    style={[styles.courierChipName, { color: brand.tintText }]}
                  >
                    {courier}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[styles.courierChipCount, { color: brand.tintText }]}
                  >
                    {count}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <Text maxFontSizeMultiplier={1.15} style={styles.emptyMixHint}>
            {isRefundList
              ? 'No returns recorded yet. Tap Scan Return to start.'
              : 'No scans recorded yet. Tap Resume Scan to start.'}
          </Text>
        )}
      </View>

      {/* Search Matching Records Card (Shown ONLY when typing in top search bar) */}
      {isSearching ? (
        <View style={styles.outlinedBox}>
          <View style={styles.boxHeader}>
            <Text maxFontSizeMultiplier={1.15} style={styles.boxHeaderTitle}>
              Matching records
            </Text>
            <Text allowFontScaling={false} style={styles.boxHeaderCount}>
              {searchMatchedParcels.length}
            </Text>
          </View>

          {displayedMatches.length === 0 ? (
            <Text style={styles.matchesEmpty}>No matching parcels found.</Text>
          ) : (
            <View>
              {displayedMatches.map((parcel, idx) => {
                const brand = COURIER_COLORS[parcel.courier];
                const isLast = idx === displayedMatches.length - 1;
                return (
                  <TouchableOpacity
                    key={parcel.id}
                    activeOpacity={0.78}
                    onPress={() => onOpenParcel(parcel.id)}
                    style={[
                      styles.matchRow,
                      !isLast && styles.matchRowBorder,
                    ]}
                  >
                    <View style={styles.matchMain}>
                      <Text style={styles.matchCode} numberOfLines={1} ellipsizeMode="middle">
                        {parcel.trackingNumber}
                      </Text>
                      <View style={styles.matchMetaRow}>
                        <View
                          style={[
                            styles.matchCourierBadge,
                            { backgroundColor: brand.tintBg },
                          ]}
                        >
                          <Text
                            allowFontScaling={false}
                            style={[styles.matchCourierText, { color: brand.tintText }]}
                            numberOfLines={1}
                          >
                            {COURIER_SHORT_LABELS[parcel.courier]}
                          </Text>
                        </View>
                        <Text style={styles.matchFolder} numberOfLines={1}>
                          {parcel.folderName || 'Unfiled'}
                        </Text>
                      </View>
                    </View>

                    <Text allowFontScaling={false} style={styles.matchTime}>
                      {formatTime12h(parcel.scannedAt)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {/* Universal Outlined Folders Container Box (Same design for Scans & Refund) */}
      <View style={styles.foldersContainerBox}>
        <View style={styles.boxHeader}>
          <View style={styles.foldersHeaderLeft}>
            <MaterialIcons
              name={isRefundList ? 'assignment-return' : 'folder'}
              size={18}
              color={isRefundList ? '#1E3A8A' : '#006C49'}
            />
            <Text maxFontSizeMultiplier={1.15} style={styles.foldersSectionTitle}>
              {isRefundList ? 'Return Folders' : 'Folders'}
            </Text>
            <Text allowFontScaling={false} style={styles.foldersTotalBadge}>
              {folders.length}
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.82}
            onPress={onCreateFolder}
            accessibilityRole="button"
            accessibilityLabel="Create new folder"
            style={[
              styles.newFolderBtn,
              isRefundList ? styles.newFolderBtnRefund : styles.newFolderBtnScans,
            ]}
          >
            <MaterialIcons
              name="create-new-folder"
              size={15}
              color={isRefundList ? '#1E3A8A' : '#065F46'}
            />
            <Text
              allowFontScaling={false}
              style={[
                styles.newFolderText,
                { color: isRefundList ? '#1E3A8A' : '#065F46' },
              ]}
              numberOfLines={1}
            >
              New Folder
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.folderGridWrap}>
          {folders.length === 0 ? (
            <View style={styles.emptyFoldersCard}>
              <View
                style={[
                  styles.emptyIconBox,
                  { backgroundColor: isRefundList ? '#EFF6FF' : '#ECFDF5' },
                ]}
              >
                <MaterialIcons
                  name="create-new-folder"
                  size={28}
                  color={isRefundList ? '#1E3A8A' : '#006C49'}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {isSearching ? 'No matching folders' : 'No folders yet'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {isSearching
                  ? 'Try a different search keyword.'
                  : 'Tap New Folder to create a batch folder. Open any folder to view its records table.'}
              </Text>
            </View>
          ) : (
            folderRows.map(([leftItem, rightItem]) => (
              <View
                key={leftItem.folder.id}
                style={[styles.gridRow, { gap: isCompact ? 8 : 10 }]}
              >
                <RootFolderCard
                  item={leftItem}
                  isRefundList={isRefundList}
                  isCompact={isCompact}
                  onOpenFolder={onOpenFolder}
                  onQuickScanFolder={onQuickScanFolder}
                  onManageFolder={onManageFolder}
                />
                {rightItem ? (
                  <RootFolderCard
                    item={rightItem}
                    isRefundList={isRefundList}
                    isCompact={isCompact}
                    onOpenFolder={onOpenFolder}
                    onQuickScanFolder={onQuickScanFolder}
                    onManageFolder={onManageFolder}
                  />
                ) : (
                  <View style={styles.gridSpacer} />
                )}
              </View>
            ))
          )}

          {/* Unfiled Shortcut Row inside universal container */}
          <TouchableOpacity
            activeOpacity={0.82}
            onPress={onOpenUnfiled}
            accessibilityRole="button"
            accessibilityLabel={isRefundList ? 'Open Unfiled Refunds' : 'Open Unfiled Scans'}
            style={styles.unfiledRow}
          >
            <View style={styles.unfiledLeft}>
              <MaterialIcons name="inbox" size={20} color="#475569" />
              <Text maxFontSizeMultiplier={1.15} style={styles.unfiledLabel}>
                {isRefundList ? 'Unfiled Refunds' : 'Unfiled Scans'}
              </Text>
            </View>
            <View style={styles.unfiledRight}>
              <Text allowFontScaling={false} style={styles.unfiledCount}>
                {unfiledCount}
              </Text>
              <MaterialIcons name="chevron-right" size={18} color="#475569" />
            </View>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  content: {
    paddingTop: 14,
    gap: 14,
  },
  wideContent: {
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: {
    width: '100%',
    backgroundColor: '#0B0F14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#273244',
    padding: 16,
    gap: 12,
  },
  heroTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroStatCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  heroEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroEyebrow: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  heroCountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroCount: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: '#F8FAFC',
    fontVariant: ['tabular-nums'],
  },
  heroCountUnit: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 16,
    color: '#94A3B8',
  },
  heroLastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#1A222E',
    borderWidth: 1,
    borderColor: '#273244',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  heroLastText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11.5,
    lineHeight: 15,
    color: '#CBD5E1',
    fontVariant: ['tabular-nums'],
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  heroDividerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#273244',
  },
  heroBatchCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  heroBatchLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 16,
    color: '#94A3B8',
  },
  heroBatchName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    lineHeight: 18,
    color: '#F8FAFC',
  },
  heroCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    paddingVertical: 9,
    flexShrink: 0,
  },
  heroCtaText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    lineHeight: 18,
  },
  // Universal Outlined Containers
  outlinedBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    padding: 12,
    gap: 10,
  },
  foldersContainerBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    padding: 12,
    gap: 12,
  },
  boxHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  boxHeaderTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 13,
    lineHeight: 18,
    color: '#0F172A',
  },
  boxHeaderCount: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontSize: 12,
    lineHeight: 16,
    color: '#475569',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  courierWrapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  courierSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  courierDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  courierChipName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
  },
  courierChipCount: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
    fontVariant: ['tabular-nums'],
  },
  emptyMixHint: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 16,
    color: '#64748B',
  },
  matchesEmpty: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    color: '#64748B',
    paddingVertical: 10,
    textAlign: 'center',
  },
  matchRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 9,
  },
  matchRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  matchMain: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  matchCode: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontSize: 12.5,
    color: '#0F172A',
  },
  matchMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  matchCourierBadge: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  matchCourierText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
  },
  matchFolder: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11.5,
    color: '#475569',
    flex: 1,
  },
  matchTime: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11.5,
    color: '#475569',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  foldersHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  foldersSectionTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
    color: '#0F172A',
  },
  foldersTotalBadge: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontSize: 11.5,
    color: '#475569',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1,
    fontVariant: ['tabular-nums'],
  },
  newFolderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    flexShrink: 0,
  },
  newFolderBtnScans: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  newFolderBtnRefund: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  newFolderText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
  },
  folderGridWrap: {
    width: '100%',
    gap: 10,
  },
  gridRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  gridCardPressable: {
    flex: 1,
    minWidth: 0,
  },
  gridSpacer: {
    flex: 1,
    minWidth: 0,
  },
  folderGradientCard: {
    width: '100%',
    flex: 1,
    borderRadius: 16,
    borderWidth: 1.5,
    overflow: 'hidden',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  folderIconBox: {
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  quickScanCircle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: {
    width: 24,
    height: 30,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMiddle: {
    gap: 5,
  },
  folderTitle: {
    fontFamily: 'Inter_700Bold',
    color: '#F8FAFC',
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 5,
  },
  folderBigCount: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontVariant: ['tabular-nums'],
  },
  countUnit: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: '#CBD5E1',
  },
  subPill: {
    backgroundColor: 'rgba(148, 163, 184, 0.22)',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
    marginLeft: 'auto',
  },
  subPillText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 10,
    color: '#E2E8F0',
    fontVariant: ['tabular-nums'],
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    minHeight: 20,
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  modeBadgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    lineHeight: 13,
  },
  modeBadgeNeutralText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    lineHeight: 13,
    color: '#E2E8F0',
  },
  courierTinyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  cardFooter: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.24)',
  },
  footerSummary: {
    flex: 1,
    minWidth: 0,
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 10,
    color: '#CBD5E1',
    fontVariant: ['tabular-nums'],
  },
  footerTime: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 10,
    color: '#E2E8F0',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  unfiledRow: {
    width: '100%',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  unfiledLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  unfiledLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    lineHeight: 18,
    color: '#0F172A',
  },
  unfiledRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  unfiledCount: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontSize: 12.5,
    lineHeight: 16,
    color: '#334155',
    fontVariant: ['tabular-nums'],
  },
  emptyFoldersCard: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 15,
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 18,
    color: '#475569',
    textAlign: 'center',
  },
});
