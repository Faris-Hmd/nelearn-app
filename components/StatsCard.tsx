import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';

export interface StatCell {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string | number;
  iconColor?: string;
  valueColor?: string;
  fullWidth?: boolean;
  segments?: boolean[];
}

interface StatsCardProps {
  cells: StatCell[];
  isRTL: boolean;
}

export function StatsCard({ cells, isRTL }: StatsCardProps) {
  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  // Group cells into explicit rows (2 per row unless fullWidth) so FlatList
  // ListHeaderComponent measures wrapped heights accurately on Android Yoga.
  const rows: StatCell[][] = [];
  let pendingRow: StatCell[] = [];
  for (const cell of cells) {
    if (cell.fullWidth) {
      if (pendingRow.length > 0) {
        rows.push(pendingRow);
        pendingRow = [];
      }
      rows.push([cell]);
    } else {
      pendingRow.push(cell);
      if (pendingRow.length === 2) {
        rows.push(pendingRow);
        pendingRow = [];
      }
    }
  }
  if (pendingRow.length > 0) {
    rows.push(pendingRow);
  }

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.row}>
          {row.map((cell, idx) => (
            <View
              key={`${cell.label}-${idx}`}
              style={styles.cell}
            >
              <View style={styles.cellTop}>
                <View style={styles.iconBox}>
                  <Ionicons
                    name={cell.icon}
                    size={14}
                    color={cell.iconColor ?? Colors.brand}
                  />
                </View>
                <View style={styles.info}>
                  <Text style={[styles.label, dirStyle]} numberOfLines={1}>
                    {cell.label}
                  </Text>
                  <Text
                    style={[
                      styles.value,
                      dirStyle,
                      cell.valueColor ? { color: cell.valueColor } : undefined,
                    ]}
                    numberOfLines={1}
                  >
                    {cell.value}
                  </Text>
                </View>
              </View>

              {cell.segments && cell.segments.length > 0 && (
                <View style={styles.segmentsRow}>
                  {cell.segments.map((done, segIdx) => (
                    <View
                      key={segIdx}
                      style={[
                        styles.segmentDash,
                        { backgroundColor: done ? Colors.accent : Colors.border },
                      ]}
                    />
                  ))}
                </View>
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: Spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  cell: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 48,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    justifyContent: 'center',
  },
  cellTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    fontSize: 11,
    fontFamily: Fonts.semiBold,
    color: Colors.textSecondary,
  },
  value: {
    fontSize: 15,
    fontFamily: Fonts.extraBold,
    color: Colors.text,
    marginTop: 1,
  },
  segmentsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  segmentDash: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
});
