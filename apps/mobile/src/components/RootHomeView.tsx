import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  CourierCode,
  COURIER_COLORS,
  FolderRecord,
  formatTimeHms,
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
  selectedRootCourier: CourierCode | null;
  onToggleRootCourier: (courier: CourierCode) => void;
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
  onCopyFolder: (folder: FolderRecord) => void;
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

function formatCourierSummary(
  summary: Array<{ courier: CourierCode; count: number }>
): string {
  return summary
    .slice(0, 4)
    .map((entry) => `${entry.count} ${COURIER_SHORT_LABELS[entry.courier]}`)
    .join(' · ');
}

const RootFolderCard = React.memo(function RootFolderCard({
  item,
  isRefundList,
  onOpenFolder,
  onQuickScanFolder,
  onManageFolder,
  onCopyFolder,
}: {
  item: RootFolderSummary;
  isRefundList: boolean;
  onOpenFolder: (folderId: string) => void;
  onQuickScanFolder: (folderId: string) => void;
  onManageFolder: (folder: FolderRecord) => void;
  onCopyFolder: (folder: FolderRecord) => void;
}) {
  const { folder, totalCount, subfolderCount, lastScanTime, dominantCourier, courierSummary } = item;

  let iconBg = '#ECFDF5';
  let iconColor = '#065F46';
  if (isRefundList) {
    iconBg = '#FEF2F2';
    iconColor = '#991B1B';
  } else if (!folder.anyCourier && dominantCourier) {
    const brand = COURIER_COLORS[dominantCourier];
    iconBg = brand.tintBg;
    iconColor = brand.tintText;
  } else if (folder.anyCourier) {
    iconBg = '#F1F5F9';
    iconColor = '#475569';
  }

  const scanBtnBg = isRefundList ? '#DC2626' : '#006C49';
  const countColor = isRefundList ? '#DC2626' : '#006C49';
  const showRefundFooter = isRefundList && totalCount > 0;
  const dominantBrand = dominantCourier ? COURIER_COLORS[dominantCourier] : null;

  return (
    <Pressable
      onPress={() => onOpenFolder(folder.id)}
      onLongPress={() => onManageFolder(folder)}
      accessibilityRole="button"
      accessibilityLabel={`Open folder ${folder.name}`}
      style={({ pressed }) => [styles.folderCard, pressed && styles.cardPressed]}
    >
      <View style={styles.folderCardTopRow}>
        <View style={styles.folderCardLeft}>
          <View style={[styles.folderIconBox, { backgroundColor: iconBg }]}>
            <MaterialIcons name="folder" size={21} color={iconColor} />
          </View>

          <View style={styles.folderInfo}>
            <View style={styles.folderTitleRow}>
              <Text style={styles.folderTitle} numberOfLines={1}>
                {folder.name}
              </Text>
              <Text style={[styles.folderCount, { color: countColor }]}>
                {totalCount}
              </Text>
            </View>

            <View style={styles.folderMetaRow}>
              {folder.anyCourier ? (
                <View
                  style={[
                    styles.metaPill,
                    isRefundList ? styles.metaPillRefundSoft : styles.metaPillEmeraldSoft,
                  ]}
                >
                  <MaterialIcons
                    name="bolt"
                    size={12}
                    color={isRefundList ? '#991B1B' : '#065F46'}
                  />
                  <Text
                    style={[
                      styles.metaPillText,
                      { color: isRefundList ? '#991B1B' : '#065F46' },
                    ]}
                  >
                    Any Courier
                  </Text>
                </View>
              ) : dominantCourier && dominantBrand ? (
                <View
                  style={[
                    styles.metaPill,
                    { backgroundColor: dominantBrand.tintBg },
                  ]}
                >
                  <Text
                    style={[styles.metaPillText, { color: dominantBrand.tintText }]}
                    numberOfLines={1}
                  >
                    {dominantCourier}
                  </Text>
                </View>
              ) : null}

              {subfolderCount > 0 ? (
                <View style={[styles.metaPill, styles.metaPillNeutral]}>
                  <Text style={[styles.metaPillText, styles.metaPillNeutralText]}>
                    {subfolderCount} sub
                  </Text>
                </View>
              ) : null}

              {lastScanTime ? (
                <Text style={styles.folderTime}>{lastScanTime}</Text>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.folderCardActions}>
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
            <MaterialIcons name="qr-code-scanner" size={18} color="#FFFFFF" />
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
            <MaterialIcons name="more-vert" size={19} color="#475569" />
          </Pressable>
        </View>
      </View>

      {showRefundFooter ? (
        <View style={styles.folderFooter}>
          <Text style={styles.footerSummary} numberOfLines={1}>
            {courierSummary.length > 0
              ? formatCourierSummary(courierSummary)
              : `${totalCount} item${totalCount === 1 ? '' : 's'}`}
          </Text>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onCopyFolder(folder);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Copy ${totalCount} codes from ${folder.name}`}
            style={({ pressed }) => [styles.copyPill, pressed && styles.btnPressed]}
          >
            <MaterialIcons name="content-copy" size={13} color="#0F172A" />
            <Text style={styles.copyPillText}>Copy {totalCount}</Text>
          </Pressable>
        </View>
      ) : null}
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
  selectedRootCourier,
  onToggleRootCourier,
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
  onCopyFolder,
  onOpenUnfiled,
}: RootHomeViewProps) {
  const accentColor = isRefundList ? '#DC2626' : '#10B981';
  const heroCtaText = isRefundList ? '#FFFFFF' : '#002113';
  const showMatches = rootSearch.trim().length > 0 || selectedRootCourier !== null;
  const displayedMatches = searchMatchedParcels.slice(0, 25);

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
                <View style={[styles.dot, { backgroundColor: '#DC2626' }]} />
              ) : null}
              <Text
                style={[
                  styles.heroEyebrow,
                  { color: isRefundList ? '#FEF2F2' : '#10B981' },
                ]}
              >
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
            <View style={[styles.dot, { backgroundColor: accentColor }]} />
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

      {/* Today's Courier Mix Strip */}
      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.courierSectionTitle}>
            {isRefundList
              ? 'Returns by Courier'
              : isTodayMix
              ? 'Today by Courier'
              : 'By Courier'}
          </Text>
          <Text style={styles.courierSectionCount}>
            {courierMix.length} {isRefundList ? 'couriers' : 'active'}
          </Text>
        </View>

        {courierMix.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.courierStripContent}
          >
            {courierMix.map(({ courier, count }) => {
              const brand = COURIER_COLORS[courier];
              const isSelected = selectedRootCourier === courier;
              return (
                <Pressable
                  key={courier}
                  onPress={() => onToggleRootCourier(courier)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  style={({ pressed }) => [
                    styles.courierChip,
                    {
                      backgroundColor: brand.tintBg,
                      borderColor: isSelected ? brand.bg : '#E2E8F0',
                      borderWidth: isSelected ? 1.5 : 1,
                    },
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Text style={[styles.courierChipName, { color: brand.tintText }]}>
                    {courier}
                  </Text>
                  <Text style={[styles.courierChipCount, { color: brand.tintText }]}>
                    {count}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <Text style={styles.emptyMixHint}>
            {isRefundList
              ? 'No returns recorded yet. Tap Scan Return to start.'
              : 'No scans recorded yet. Tap Resume Scan to start.'}
          </Text>
        )}
      </View>

      {/* Search / Courier-Filtered Matching Records Card */}
      {showMatches ? (
        <View style={styles.matchesCard}>
          <View style={styles.matchesHeader}>
            <Text style={styles.matchesTitle}>
              Matching records ({searchMatchedParcels.length})
            </Text>
            {selectedRootCourier ? (
              <Pressable
                onPress={() => onToggleRootCourier(selectedRootCourier)}
                hitSlop={6}
                style={styles.clearFilterPill}
              >
                <Text style={styles.clearFilterText}>{selectedRootCourier} ×</Text>
              </Pressable>
            ) : null}
          </View>

          {displayedMatches.length === 0 ? (
            <Text style={styles.matchesEmpty}>No matching parcels found.</Text>
          ) : (
            displayedMatches.map((parcel, idx) => {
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
                    {formatTimeHms(parcel.scannedAt).slice(0, 5)}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>
      ) : null}

      {/* Folders / Return Folders Section */}
      <View style={styles.foldersSection}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.foldersSectionTitle}>
            {isRefundList ? 'Return Folders' : 'Folders'}
          </Text>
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
              color={isRefundList ? '#991B1B' : '#065F46'}
            />
            <Text
              style={[
                styles.newFolderText,
                { color: isRefundList ? '#991B1B' : '#065F46' },
              ]}
            >
              New Folder
            </Text>
          </Pressable>
        </View>

        <View style={styles.folderList}>
          {folders.length === 0 && unfiledCount === 0 ? (
            <View style={styles.emptyFoldersCard}>
              <View
                style={[
                  styles.emptyIconBox,
                  { backgroundColor: isRefundList ? '#FEF2F2' : '#ECFDF5' },
                ]}
              >
                <MaterialIcons
                  name="create-new-folder"
                  size={28}
                  color={isRefundList ? '#DC2626' : '#006C49'}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {showMatches ? 'No matching folders' : 'No folders yet'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {showMatches
                  ? 'Try a different search or clear the active courier filter.'
                  : 'Tap New Folder to organize scans into batches. Open any folder to view its records table.'}
              </Text>
            </View>
          ) : (
            folders.map((item) => (
              <RootFolderCard
                key={item.folder.id}
                item={item}
                isRefundList={isRefundList}
                onOpenFolder={onOpenFolder}
                onQuickScanFolder={onQuickScanFolder}
                onManageFolder={onManageFolder}
                onCopyFolder={onCopyFolder}
              />
            ))
          )}

          {/* Unfiled Shortcut Row */}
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
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 108,
    gap: 16,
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
    gap: 12,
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
    fontSize: 12,
    lineHeight: 16,
    color: '#94A3B8',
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
  section: {
    gap: 8,
  },
  foldersSection: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  courierSectionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
  },
  courierSectionCount: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
    lineHeight: 16,
    color: '#475569',
    fontVariant: ['tabular-nums'],
  },
  courierStripContent: {
    gap: 8,
    paddingBottom: 2,
  },
  courierChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  courierChipName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
  },
  courierChipCount: {
    fontFamily: 'JetBrainsMono_500Medium',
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
  matchesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  matchesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 8,
  },
  matchesTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#0F172A',
  },
  clearFilterPill: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  clearFilterText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: '#475569',
  },
  matchesEmpty: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    color: '#64748B',
    paddingVertical: 12,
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
    color: '#64748B',
    fontVariant: ['tabular-nums'],
  },
  foldersSectionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
    color: '#0F172A',
  },
  newFolderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  newFolderBtnScans: {
    backgroundColor: '#ECFDF5',
  },
  newFolderBtnRefund: {
    backgroundColor: '#FEF2F2',
  },
  newFolderText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
  },
  folderList: {
    gap: 12,
  },
  folderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    gap: 12,
  },
  folderCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  folderCardLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  folderIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  folderInfo: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  folderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  folderTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.1,
    color: '#0F172A',
    flexShrink: 1,
  },
  folderCount: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  folderMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  metaPillEmeraldSoft: {
    backgroundColor: '#ECFDF5',
  },
  metaPillRefundSoft: {
    backgroundColor: '#FEF2F2',
  },
  metaPillNeutral: {
    backgroundColor: '#F1F5F9',
  },
  metaPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    lineHeight: 14,
  },
  metaPillNeutralText: {
    color: '#475569',
  },
  folderTime: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
    lineHeight: 16,
    color: '#475569',
    fontVariant: ['tabular-nums'],
  },
  folderCardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  quickScanCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: {
    width: 30,
    height: 36,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  footerSummary: {
    flex: 1,
    minWidth: 0,
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 16,
    color: '#475569',
  },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  copyPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    lineHeight: 14,
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
  },
  unfiledRow: {
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  unfiledLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
    gap: 8,
  },
  unfiledCount: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
    lineHeight: 16,
    color: '#475569',
    fontVariant: ['tabular-nums'],
  },
  emptyFoldersCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconBox: {
    width: 56,
    height: 56,
    borderRadius: 16,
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
    opacity: 0.92,
  },
  rowPressed: {
    backgroundColor: '#F8FAFC',
  },
  btnPressed: {
    opacity: 0.82,
  },
});
