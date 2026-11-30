import React, { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const COLORS = {
  background: "#0F172A",
  card: "#1E293B",
  accent: "#10B981",
  textPrimary: "#F8FAFC",
  textMuted: "#94A3B8",
  border: "#334155",
  danger: "#F43F5E",
  warning: "#F59E0B",
};

const HISTORY_KEY = "METROLOGY_INSPECTION_HISTORY";

function StatCard({ title, value, subtitle, accent }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statTitle}>{title}</Text>
      <Text style={[styles.statValue, accent ? { color: accent } : null]}>
        {value}
      </Text>
      <Text style={styles.statSubtitle}>{subtitle}</Text>
    </View>
  );
}

function InspectionCard({ item, onPress }) {
  const hasViolationData = Array.isArray(item.violations);
  const violationCount = hasViolationData ? item.violations.length : null;

  const status = !hasViolationData
    ? "Review Pending"
    : violationCount > 0
    ? "Violations Found"
    : "No Violations";

  const statusColor = !hasViolationData
    ? COLORS.warning
    : violationCount > 0
    ? COLORS.danger
    : COLORS.accent;

  return (
    <TouchableOpacity
      style={styles.inspectionCard}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <View style={styles.cardTopRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.productName} numberOfLines={1}>
            {item.productName || "Unnamed Product"}
          </Text>
          <Text style={styles.brandName}>
            {item.brand || "Brand not available"}
          </Text>
        </View>

        <View
          style={[
            styles.statusBadge,
            { borderColor: statusColor },
          ]}
        >
          <Text style={[styles.statusText, { color: statusColor }]}>
            {status}
          </Text>
        </View>
      </View>

      <View style={styles.cardDivider} />

      <View style={styles.cardBottomRow}>
        <View>
          <Text style={styles.metaLabel}>INSPECTION ID</Text>
          <Text style={styles.metaValue}>
            {item.inspectionId || "ID unavailable"}
          </Text>
        </View>

        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.metaLabel}>COMPLIANCE SCORE</Text>
          <Text style={styles.scoreValue}>
            {typeof item.complianceScore === "number"
              ? `${item.complianceScore}/100`
              : "Pending"}
          </Text>
        </View>
      </View>

      <Text style={styles.dateText}>
        {item.evidence?.timestamp
          ? new Date(item.evidence.timestamp).toLocaleString()
          : "Date unavailable"}
      </Text>
    </TouchableOpacity>
  );
}

export default function HistoryScreen({ navigation }) {
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useFocusEffect(
  useCallback(() => {
    const loadHistory = async () => {
      setLoading(true);

      try {
        const savedHistory = await AsyncStorage.getItem(HISTORY_KEY);
        const parsedHistory = savedHistory
          ? JSON.parse(savedHistory)
          : [];

        setHistory(Array.isArray(parsedHistory) ? parsedHistory : []);
      } catch (error) {
        console.log("Error loading inspection history:", error);
        setHistory([]);
      } finally {
        setLoading(false);
      }
    };

    loadHistory();
  }, [])
);

  const filteredHistory = history.filter((item) => {
    const query = search.toLowerCase();

    return (
      (item.productName || "").toLowerCase().includes(query) ||
      (item.brand || "").toLowerCase().includes(query) ||
      (item.inspectionId || "").toLowerCase().includes(query)
    );
  });

  const recordsWithViolationData = history.filter((item) =>
    Array.isArray(item.violations)
  );

  const scansWithViolations = recordsWithViolationData.filter(
    (item) => item.violations.length > 0
  );

  const violationPercentage =
    recordsWithViolationData.length > 0
      ? `${Math.round(
          (scansWithViolations.length / recordsWithViolationData.length) * 100
        )}%`
      : "—";

  const openInspection = (item) => {
    navigation.navigate("Scan", {
      screen: "Result",
      params: { scanResult: item },
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.heading}>Inspection History</Text>
          <Text style={styles.headerSubtitle}>
            Track and review your previous inspections
          </Text>
        </View>

        <View style={styles.statsContainer}>
          <StatCard
            title="Total Scans"
            value={history.length}
            subtitle="Recorded inspections"
          />

          <StatCard
            title="Violation %"
            value={violationPercentage}
            subtitle="Of records with violation data"
            accent={COLORS.danger}
          />

          <StatCard
            title="Offline Queue"
            value="—"
            subtitle="Not connected yet"
            accent={COLORS.warning}
          />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Past Inspections</Text>
          <Text style={styles.recordCount}>
            {filteredHistory.length} records
          </Text>
        </View>

        <View style={styles.searchContainer}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search product, brand or inspection ID"
            placeholderTextColor={COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        {loading ? (
          <ActivityIndicator
            size="large"
            color={COLORS.accent}
            style={{ marginTop: 35 }}
          />
        ) : filteredHistory.length > 0 ? (
          filteredHistory.map((item, index) => (
            <InspectionCard
              key={item.inspectionId || index.toString()}
              item={item}
              onPress={() => openInspection(item)}
            />
          ))
        ) : (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>📋</Text>
            <Text style={styles.emptyTitle}>
              {search ? "No matching inspections" : "No inspections yet"}
            </Text>
            <Text style={styles.emptyText}>
              {search
                ? "Try another product name, brand or inspection ID."
                : "Your completed inspections will appear here once they are saved."}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 35,
  },
  header: {
    marginBottom: 22,
  },
  heading: {
    color: COLORS.textPrimary,
    fontSize: 26,
    fontWeight: "800",
  },
  headerSubtitle: {
    color: COLORS.textMuted,
    fontSize: 14,
    marginTop: 6,
  },
  statsContainer: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 28,
  },
  statCard: {
    flex: 1,
    minHeight: 112,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
    justifyContent: "space-between",
  },
  statTitle: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  statValue: {
    color: COLORS.accent,
    fontSize: 23,
    fontWeight: "800",
    marginVertical: 5,
  },
  statSubtitle: {
    color: COLORS.textMuted,
    fontSize: 9,
    lineHeight: 13,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 13,
  },
  sectionTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: "700",
  },
  recordCount: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    marginBottom: 17,
  },
  searchIcon: {
    color: COLORS.textMuted,
    fontSize: 24,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 13,
    paddingVertical: 13,
  },
  inspectionCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 15,
    marginBottom: 13,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  productName: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  brandName: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 4,
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  statusText: {
    fontSize: 9,
    fontWeight: "700",
  },
  cardDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 13,
  },
  cardBottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  metaLabel: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: "700",
    marginBottom: 5,
  },
  metaValue: {
    color: COLORS.textPrimary,
    fontSize: 11,
  },
  scoreValue: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  dateText: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 12,
  },
  emptyContainer: {
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 45,
  },
  emptyIcon: {
    fontSize: 42,
    marginBottom: 15,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 8,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
});