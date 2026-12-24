import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
  onOpenFolder,
  onQuickScanFolder,
  onManageFolder,
}: {
  item: RootFolderSummary;
  isRefundList: boolean;
  onOpenFolder: (folderId: string) => void;
  onQuickScanFolder: (folderId: string) => void;
  onManageFolder: (folder: FolderRecord) => void;
}) {
  const { folder, totalCount, subfolderCount, lastScanTime, dominantCourier, courierSummary } = item;

  // Universal big gradient folder card: Navy -> Deep Slate for Scans; Deep Slate -> Cool Indigo-Slate for Refund
  const gradientColors: [string, string, string] = isRefundList
    ? ['#1E293B', '#2C3552', '#3F4B6B']
    : ['#0F1D3A', '#1E293B', '#334155'];
  const cardBorderColor = isRefundList ? '#64748B' : '#475569';
  const iconBoxBg = isRefundList ? '#312E81' : '#1E3A5F';
  const iconColor = isRefundList ? '#A5B4FC' : '#34D399';
  const countColor = isRefundList ? '#A5B4FC' : '#34D399';
  const scanBtnBg = isRefundList ? '#6366F1' : '#10B981';
  const scanIconColor = isRefundList ? '#FFFFFF' : '#002113';
  const badgeBg = isRefundList ? 'rgba(99, 102, 241, 0.24)' : 'rgba(16, 185, 129, 0.20)';
  const badgeBorder = isRefundList ? 'rgba(165, 180, 252, 0.45)' : 'rgba(110, 231, 183, 0.40)';
  const badgeText = isRefundList ? '#E0E7FF' : '#D1FAE5';

  const summaryText =
    courierSummary.length > 0
      ? formatCompactCourierSummary(courierSummary)
      : totalCount > 0
      ? `${totalCount} item${totalCount === 1 ? '' : 's'}`
      : 'Empty';

  return (
    <Pressable
      onPress={() => onOpenFolder(folder.id)}
      onLongPress={() => onManageFolder(folder)}
      accessibilityRole="button"
      accessibilityLabel={`Open folder ${folder.name}`}
      style={({ pressed }) => [styles.gridCardPressable, pressed && styles.cardPressed]}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.folderGradientCard, { borderColor: cardBorderColor }]}
      >
        {/* Top Action Row: Icon Box | Quick Scan QR + Options */}
        <View style={styles.cardTopRow}>
          <View style={[styles.folderIconBox, { backgroundColor: iconBoxBg }]}>
            <MaterialIcons name="folder" size={20} color={iconColor} />
          </View>

          <View style={styles.cardTopActions}>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onQuickScanFolder(folder.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Scan into ${folder.name}`}
              style={({ pressed }) => [
                styles.quickScanCircle,
                { backgroundColor: scanBtnBg },
                pressed && styles.btnPressed,
              ]}
            >
              <MaterialIcons name="qr-code-scanner" size={16} color={scanIconColor} />
            </Pressable>

            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onManageFolder(folder);
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Folder options for ${folder.name}`}
              style={({ pressed }) => [styles.moreBtn, pressed && styles.btnPressed]}
            >
              <MaterialIcons name="more-vert" size={18} color="#CBD5E1" />
            </Pressable>
          </View>
        </View>

        {/* Middle: Name, Count, Mode / Courier Pills */}
        <View style={styles.cardMiddle}>
          <Text style={styles.folderTitle} numberOfLines={2}>
            {folder.name}
          </Text>

          <View style={styles.countRow}>
            <Text style={[styles.folderBigCount, { color: countColor }]}>
              {totalCount}
            </Text>
            <Text style={styles.countUnit}>
              {totalCount === 1 ? 'item' : 'items'}
            </Text>
            {subfolderCount > 0 ? (
              <View style={styles.subPill}>
                <Text style={styles.subPillText}>{subfolderCount} sub</Text>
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
                <Text style={[styles.modeBadgeText, { color: badgeText }]} numberOfLines={1}>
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
                <Text style={styles.modeBadgeNeutralText} numberOfLines={1}>
                  {COURIER_SHORT_LABELS[dominantCourier]}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Footer: Courier Breakdown + 12h Timestamp (NO Copy button) */}
        <View style={styles.cardFooter}>
          <Text style={styles.footerSummary} numberOfLines={1}>
            {summaryText}
          </Text>
          <Text style={styles.footerTime} numberOfLines={1}>
            {lastScanTime ?? '—'}
          </Text>
        </View>
      </LinearGradient>
    </Pressable>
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
  // Calm Indigo for Refund mode (no red warning tint); Emerald for Scans mode
  const accentColor = isRefundList ? '#4F46E5' : '#10B981';
  const dotColor = isRefundList ? '#6366F1' : '#10B981';
  const heroEyebrowColor = isRefundList ? '#E0E7FF' : '#10B981';
  const heroCtaText = isRefundList ? '#FFFFFF' : '#002113';
  const isSearching = rootSearch.trim().length > 0;
  const displayedMatches = searchMatchedParcels.slice(0, 25);
  const folderRows = chunkIntoPairs(folders);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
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
              <Text style={[styles.heroEyebrow, { color: heroEyebrowColor }]}>
                {isRefundList ? `RETURNS · ${todayLabel}` : `TODAY · ${todayLabel}`}
              </Text>
            </View>

            <View style={styles.heroCountRow}>
              <Text style={styles.heroCount}>{todayCount}</Text>
              <Text style={styles.heroCountUnit}>
                {isRefundList ? 'refunded / cancelled' : 'parcels scanned'}
                {todayCount === 0 && totalListCount > 0 ? ` · ${totalListCount} total` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.heroLastPill}>
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text style={styles.heroLastText}>
              {lastScanTime ? `Last ${lastScanTime}` : 'Ready'}
            </Text>
          </View>
        </View>

        <View style={styles.heroDividerRow}>
          <View style={styles.heroBatchCol}>
            <Text style={styles.heroBatchLabel}>
              {isRefundList ? 'Active return batch' : 'Active batch'}
            </Text>
            <Text style={styles.heroBatchName} numberOfLines={1}>
              {activeBatchName}
            </Text>
          </View>

          <Pressable
            onPress={onResumeScan}
            accessibilityRole="button"
            accessibilityLabel={isRefundList ? 'Scan Return' : 'Resume Scan'}
            style={({ pressed }) => [
              styles.heroCtaBtn,
              { backgroundColor: accentColor },
              pressed && styles.btnPressed,
            ]}
          >
            <MaterialIcons name="qr-code-scanner" size={16} color={heroCtaText} />
            <Text style={[styles.heroCtaText, { color: heroCtaText }]}>
              {isRefundList ? 'Scan Return' : 'Resume Scan'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Outlined Courier Count Summary Container Box (No Expansion, Read-Only Summary) */}
      <View style={styles.outlinedBox}>
        <View style={styles.boxHeader}>
          <Text style={styles.boxHeaderTitle}>
            {isRefundList
              ? 'Returns by Courier'
              : isTodayMix
              ? 'Today by Courier'
              : 'By Courier'}
          </Text>
          <Text style={styles.boxHeaderCount}>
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
                  <Text style={[styles.courierChipName, { color: brand.tintText }]}>
                    {courier}
                  </Text>
                  <Text style={[styles.courierChipCount, { color: brand.tintText }]}>
                    {count}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={styles.emptyMixHint}>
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
            <Text style={styles.boxHeaderTitle}>
              Matching records
            </Text>
            <Text style={styles.boxHeaderCount}>{searchMatchedParcels.length}</Text>
          </View>

          {displayedMatches.length === 0 ? (
            <Text style={styles.matchesEmpty}>No matching parcels found.</Text>
          ) : (
            <View>
              {displayedMatches.map((parcel, idx) => {
                const brand = COURIER_COLORS[parcel.courier];
                const isLast = idx === displayedMatches.length - 1;
                return (
                  <Pressable
                    key={parcel.id}
                    onPress={() => onOpenParcel(parcel.id)}
                    style={({ pressed }) => [
                      styles.matchRow,
                      !isLast && styles.matchRowBorder,
                      pressed && styles.rowPressed,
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

                    <Text style={styles.matchTime}>
                      {formatTime12h(parcel.scannedAt)}
                    </Text>
                  </Pressable>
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
              color={isRefundList ? '#4338CA' : '#006C49'}
            />
            <Text style={styles.foldersSectionTitle}>
              {isRefundList ? 'Return Folders' : 'Folders'}
            </Text>
            <Text style={styles.foldersTotalBadge}>{folders.length}</Text>
          </View>

          <Pressable
            onPress={onCreateFolder}
            accessibilityRole="button"
            accessibilityLabel="Create new folder"
            style={({ pressed }) => [
              styles.newFolderBtn,
              isRefundList ? styles.newFolderBtnRefund : styles.newFolderBtnScans,
              pressed && styles.btnPressed,
            ]}
          >
            <MaterialIcons
              name="create-new-folder"
              size={15}
              color={isRefundList ? '#3730A3' : '#065F46'}
            />
            <Text
              style={[
                styles.newFolderText,
                { color: isRefundList ? '#3730A3' : '#065F46' },
              ]}
            >
              New Folder
            </Text>
          </Pressable>
        </View>

        <View style={styles.folderGridWrap}>
          {folders.length === 0 ? (
            <View style={styles.emptyFoldersCard}>
              <View
                style={[
                  styles.emptyIconBox,
                  { backgroundColor: isRefundList ? '#EEF2FF' : '#ECFDF5' },
                ]}
              >
                <MaterialIcons
                  name="create-new-folder"
                  size={28}
                  color={isRefundList ? '#4338CA' : '#006C49'}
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
              <View key={leftItem.folder.id} style={styles.gridRow}>
                <RootFolderCard
                  item={leftItem}
                  isRefundList={isRefundList}
                  onOpenFolder={onOpenFolder}
                  onQuickScanFolder={onQuickScanFolder}
                  onManageFolder={onManageFolder}
                />
                {rightItem ? (
                  <RootFolderCard
                    item={rightItem}
                    isRefundList={isRefundList}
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
          <Pressable
            onPress={onOpenUnfiled}
            accessibilityRole="button"
            accessibilityLabel={isRefundList ? 'Open Unfiled Refunds' : 'Open Unfiled Scans'}
            style={({ pressed }) => [styles.unfiledRow, pressed && styles.cardPressed]}
          >
            <View style={styles.unfiledLeft}>
              <MaterialIcons name="inbox" size={20} color="#475569" />
              <Text style={styles.unfiledLabel}>
                {isRefundList ? 'Unfiled Refunds' : 'Unfiled Scans'}
              </Text>
            </View>
            <View style={styles.unfiledRight}>
              <Text style={styles.unfiledCount}>{unfiledCount}</Text>
              <MaterialIcons name="chevron-right" size={18} color="#475569" />
            </View>
          </Pressable>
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
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 112,
    gap: 14,
  },
  heroCard: {
    backgroundColor: '#0B0F14',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#273244',
    padding: 16,
    gap: 12,
  },
  heroTopRow: {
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
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  heroCtaText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    lineHeight: 18,
  },
  // Universal Outlined Containers
  outlinedBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    padding: 12,
    gap: 10,
  },
  foldersContainerBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    padding: 12,
    gap: 12,
  },
  boxHeader: {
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
  },
  foldersHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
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
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  newFolderBtnScans: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  newFolderBtnRefund: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  newFolderText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
  },
  folderGridWrap: {
    gap: 10,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  gridCardPressable: {
    flex: 1,
  },
  gridSpacer: {
    flex: 1,
  },
  folderGradientCard: {
    flex: 1,
    minHeight: 158,
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  folderIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  quickScanCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: {
    width: 24,
    height: 32,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMiddle: {
    gap: 5,
  },
  folderTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 14,
    lineHeight: 19,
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
    fontSize: 22,
    lineHeight: 26,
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
  },
  unfiledRow: {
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
  },
  unfiledCount: {
    fontFamily: 'JetBrainsMono_600SemiBold',
    fontSize: 12.5,
    lineHeight: 16,
    color: '#334155',
    fontVariant: ['tabular-nums'],
  },
  emptyFoldersCard: {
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
  cardPressed: {
    opacity: 0.9,
  },
  rowPressed: {
    backgroundColor: '#F8FAFC',
  },
  btnPressed: {
    opacity: 0.8,
  },
});
