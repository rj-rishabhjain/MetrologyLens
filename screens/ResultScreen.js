
import React, { useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from "react-native";

import * as Print from "expo-print";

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

function InfoRow({ label, value }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>
        {value !== undefined && value !== null && value !== ""
          ? String(value)
          : "Not available"}
      </Text>
    </View>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function EditField({ label, value, onChangeText, keyboardType }) {
  return (
    <View style={styles.editField}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={String(value ?? "")}
        onChangeText={onChangeText}
        keyboardType={keyboardType || "default"}
        placeholder={`Enter ${label.toLowerCase()}`}
        placeholderTextColor={COLORS.textMuted}
      />
    </View>
  );
}

function ViolationCard({ violation }) {
  const severity = String(violation.severity || "").toLowerCase();

  const color =
    severity === "critical" || severity === "high"
      ? COLORS.danger
      : severity === "medium"
        ? COLORS.warning
        : COLORS.accent;

  return (
    <View style={[styles.violationCard, { borderLeftColor: color }]}>
      <Text style={[styles.violationCode, { color }]}>
        {violation.ruleCode || "Rule code unavailable"}
      </Text>

      <Text style={styles.value}>
        {violation.reason || "Reason not provided"}
      </Text>

      {violation.severity ? (
        <Text style={[styles.label, { color, marginTop: 6 }]}>
          {String(violation.severity).toUpperCase()}
        </Text>
      ) : null}
    </View>
  );
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export default function ResultScreen({ route }) {
  const scanResult = route?.params?.scanResult;

  const [manualOverride, setManualOverride] = useState(false);
  const [remarks, setRemarks] = useState(
  scanResult?.officerRemarks || ""
);

  const [editedData, setEditedData] = useState(() => ({
    productName: scanResult?.productName || "",
    brand: scanResult?.brand || "",
    mrp: String(scanResult?.mrp ?? ""),
    netQuantityValue: String(scanResult?.netQuantityValue ?? ""),
    netQuantityUnit: scanResult?.netQuantityUnit || "",
    manufacturerOrImporterName:
      scanResult?.manufacturerOrImporterName || "",
    manufacturerAddress: scanResult?.manufacturerAddress || "",
  }));

  if (!scanResult) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.center}>
          <Text style={styles.heading}>No scan result received</Text>
          <Text style={styles.muted}>
            Please run a demo scan first.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const visualAudit = scanResult.visualAudit;
  const evidence = scanResult.evidence;

  const score = scanResult.complianceScore;

  const hasScore =
    typeof score === "number" &&
    score >= 0 &&
    score <= 100;

  // Display only violations supplied by inspection data.
  const violations = Array.isArray(scanResult.violations)
    ? scanResult.violations
    : [];

  const updateField = (field, value) => {
    setEditedData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };
  const saveInspection = async () => {
  try {
    const savedHistory = await AsyncStorage.getItem(HISTORY_KEY);

    const history = savedHistory
      ? JSON.parse(savedHistory)
      : [];

    const updatedInspection = {
      ...scanResult,
      ...editedData,
      mrp:
        editedData.mrp.trim() === ""
          ? ""
          : Number(editedData.mrp),
      netQuantityValue:
        editedData.netQuantityValue.trim() === ""
          ? ""
          : Number(editedData.netQuantityValue),
      officerRemarks: remarks,
    };

    const existingIndex = history.findIndex(
      (item) =>
        item.inspectionId === scanResult.inspectionId
    );

    let updatedHistory;

    if (existingIndex !== -1) {
      updatedHistory = [...history];
      updatedHistory[existingIndex] = updatedInspection;
    } else {
      updatedHistory = [updatedInspection, ...history];
    }

    await AsyncStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(updatedHistory)
    );

    Alert.alert("Saved", "Inspection details and remarks have been saved.");

    return true;
  } catch (error) {
    console.log("Error saving inspection:", error);

    Alert.alert(
      "Save Error",
      error.message || "Could not save inspection details."
    );

    return false;
  }
};

const handleSaveChanges = async () => {
  const saved = await saveInspection();

  if (saved) {
    setManualOverride(false);
  }
};

  // Generate PDF using native print preview.
  const generatePDF = async () => {
    try {
      const html = `
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <style>
              body {
                font-family: Arial, sans-serif;
                padding: 24px;
                color: #1e293b;
              }

              h1 {
                color: #047857;
              }

              h2 {
                border-bottom: 1px solid #cbd5e1;
                padding-bottom: 6px;
              }

              .item {
                margin: 10px 0;
              }

              .label {
                color: #64748b;
                font-size: 12px;
              }

              .value {
                font-size: 14px;
                margin-top: 3px;
              }

              .violation {
                padding: 10px;
                border-left: 4px solid #f43f5e;
                margin: 10px 0;
                background: #f8fafc;
              }
            </style>
          </head>

          <body>
            <h1>MetrologyLens Inspection Report</h1>

            <p>
              Inspection ID:
              ${escapeHtml(scanResult.inspectionId)}
            </p>

            <h2>Compliance</h2>

            <p>
              ${
                hasScore
                  ? `Compliance Score: ${score}/100`
                  : "Compliance Score: Pending review"
              }
            </p>

            <h2>Product Details</h2>

            ${Object.entries(editedData)
              .map(
                ([key, value]) =>
                  `<div class="item">
                    <div class="label">${escapeHtml(key)}</div>
                    <div class="value">${escapeHtml(value)}</div>
                  </div>`
              )
              .join("")}

            <h2>Violations</h2>

            ${
              violations.length
                ? violations
                    .map(
                      (item) =>
                        `<div class="violation">
                          <strong>
                            ${escapeHtml(
                              item.ruleCode || "Rule code unavailable"
                            )}
                          </strong>
                          <p>
                            ${escapeHtml(
                              item.reason || "Reason not provided"
                            )}
                          </p>
                        </div>`
                    )
                    .join("")
                : "<p>No violation records were supplied in this inspection.</p>"
            }

            <h2>Officer Remarks</h2>

            <p>${escapeHtml(remarks || "No remarks entered.")}</p>

            <h2>Evidence</h2>

            <p>
              Timestamp:
              ${escapeHtml(evidence?.timestamp || "Unavailable")}
            </p>

            <p>
              SHA-256:
              ${escapeHtml(evidence?.sha256Hash || "Unavailable")}
            </p>

            <p style="margin-top:30px;color:#64748b;font-size:11px;">
              Generated using MetrologyLens.
            </p>
          </body>
        </html>
      `;

      // Open native Android/iOS print preview.
      // Select "Save as PDF" from the print dialog.
      await Print.printAsync({ html });

    } catch (error) {
      Alert.alert(
        "PDF Error",
        error.message || "Could not generate report."
      );
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >

        {/* Compliance Overview */}
        <View style={styles.statusCard}>
          <Text style={styles.cardTitle}>
            Compliance Overview
          </Text>

          <Text style={styles.score}>
            {hasScore ? `${score}/100` : "--/100"}
          </Text>

          <Text style={styles.pending}>
            {hasScore
              ? "Provided Compliance Score"
              : "PENDING REVIEW"}
          </Text>

          <Text style={styles.muted}>
            Inspection ID: {scanResult.inspectionId}
          </Text>
        </View>

        {/* Product Details */}
        <Section title="Product Details">

          {manualOverride ? (
            <>
              <EditField
                label="Product Name"
                value={editedData.productName}
                onChangeText={(v) =>
                  updateField("productName", v)
                }
              />

              <EditField
                label="Brand"
                value={editedData.brand}
                onChangeText={(v) =>
                  updateField("brand", v)
                }
              />

              <EditField
                label="MRP"
                value={editedData.mrp}
                onChangeText={(v) =>
                  updateField("mrp", v)
                }
                keyboardType="decimal-pad"
              />

              <EditField
                label="Net Quantity"
                value={editedData.netQuantityValue}
                onChangeText={(v) =>
                  updateField("netQuantityValue", v)
                }
                keyboardType="decimal-pad"
              />

              <EditField
                label="Quantity Unit"
                value={editedData.netQuantityUnit}
                onChangeText={(v) =>
                  updateField("netQuantityUnit", v)
                }
              />

              <EditField
                label="Manufacturer"
                value={editedData.manufacturerOrImporterName}
                onChangeText={(v) =>
                  updateField(
                    "manufacturerOrImporterName",
                    v
                  )
                }
              />

              <EditField
                label="Manufacturer Address"
                value={editedData.manufacturerAddress}
                onChangeText={(v) =>
                  updateField("manufacturerAddress", v)
                }
              />
            </>
          ) : (
            <>
              <InfoRow
                label="Product"
                value={editedData.productName}
              />

              <InfoRow
                label="Brand"
                value={editedData.brand}
              />

              <InfoRow
                label="Category"
                value={scanResult.category}
              />

              <InfoRow
                label="Country"
                value={scanResult.countryOfOrigin}
              />
            </>
          )}

          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={
  manualOverride
    ? handleSaveChanges
    : () => setManualOverride(true)
}
          >
            <Text style={styles.buttonText}>
              {manualOverride
                ? "Save Changes"
                : "✎ Manual Override"}
            </Text>
          </TouchableOpacity>
        </Section>

        {/* Pricing and Quantity */}
        <Section title="Pricing & Quantity">

          <InfoRow
            label="MRP"
            value={`₹${editedData.mrp}`}
          />

          <InfoRow
            label="MRP Description"
            value={scanResult.mrpIncludesTaxesText}
          />

          <InfoRow
            label="Net Quantity"
            value={`${editedData.netQuantityValue} ${editedData.netQuantityUnit}`}
          />

          <InfoRow
            label="Unit Sale Price"
            value={
              scanResult.unitSalePrice != null
                ? `₹${scanResult.unitSalePrice}`
                : null
            }
          />

          <InfoRow
            label="Manufacturing / Pack Date"
            value={scanResult.mfgOrPackDate}
          />
        </Section>

        {/* Manufacturer Details */}
        <Section title="Manufacturer Details">

          <InfoRow
            label="Name"
            value={editedData.manufacturerOrImporterName}
          />

          <InfoRow
            label="Address"
            value={editedData.manufacturerAddress}
          />

          <InfoRow
            label="Consumer Care"
            value={scanResult.consumerCareDetails}
          />
        </Section>

        {/* Violations */}
        <Section title="Violations">

          {violations.length > 0 ? (
            violations.map((item, index) => (
              <ViolationCard
                key={`${item.ruleCode || "rule"}-${index}`}
                violation={item}
              />
            ))
          ) : (
            <Text style={styles.muted}>
              No separate violation records were supplied
              for this inspection. Visual audit flags are
              displayed below and are not treated as
              confirmed legal violations.
            </Text>
          )}
        </Section>

        {/* Visual Audit */}
        <Section title="Visual Audit">

          <InfoRow
            label="Overlapping Sticker"
            value={
              visualAudit?.overlappingStickerDetected === true
                ? "Flagged"
                : visualAudit?.overlappingStickerDetected === false
                  ? "Not flagged"
                  : "Not available"
            }
          />

          <InfoRow
            label="Low Contrast / Illegible"
            value={
              visualAudit?.lowContrastOrIllegible === true
                ? "Flagged"
                : visualAudit?.lowContrastOrIllegible === false
                  ? "Not flagged"
                  : "Not available"
            }
          />

          <InfoRow
            label="Prohibited Qualifiers"
            value={
              visualAudit?.prohibitedQualifiersFound === true
                ? "Flagged"
                : visualAudit?.prohibitedQualifiersFound === false
                  ? "Not flagged"
                  : "Not available"
            }
          />

          <InfoRow
            label="Audit Confidence"
            value={
              visualAudit?.confidenceScore != null
                ? `${(
                    visualAudit.confidenceScore * 100
                  ).toFixed(0)}%`
                : null
            }
          />
        </Section>

        {/* Officer Remarks */}
        <Section title="Officer Remarks">

          <TextInput
            style={styles.remarksInput}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
            placeholder="Enter inspection remarks here..."
            placeholderTextColor={COLORS.textMuted}
            value={remarks}
            onChangeText={setRemarks}
          />
        </Section>
        <TouchableOpacity
  style={styles.secondaryButton}
  onPress={saveInspection}
  activeOpacity={0.8}
>
  <Text style={styles.buttonText}>
    Save Inspection
  </Text>
</TouchableOpacity>

        {/* Evidence */}
        <Section title="Evidence">

          <InfoRow
            label="GPS"
            value={
              evidence?.latitude != null &&
              evidence?.longitude != null
                ? `${evidence.latitude.toFixed(5)}, ${evidence.longitude.toFixed(5)}`
                : null
            }
          />

          <InfoRow
            label="Timestamp"
            value={evidence?.timestamp}
          />

          <InfoRow
            label="SHA-256"
            value={evidence?.sha256Hash}
          />
        </Section>

        {/* Generate PDF */}
        <TouchableOpacity
          style={styles.pdfButton}
          onPress={generatePDF}
          activeOpacity={0.8}
        >
          <Text style={styles.pdfButtonText}>
            Generate PDF Report
          </Text>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  scrollContent: {
    padding: 16,
    paddingBottom: 35,
  },

  statusCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    alignItems: "center",
  },

  score: {
    color: COLORS.accent,
    fontSize: 38,
    fontWeight: "800",
    marginVertical: 8,
  },

  pending: {
    color: COLORS.warning,
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 10,
  },

  card: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  cardTitle: {
    color: COLORS.accent,
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 14,
  },

  infoRow: {
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  label: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginBottom: 5,
  },

  value: {
    color: COLORS.textPrimary,
    fontSize: 14,
    lineHeight: 21,
  },

  muted: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },

  violationCard: {
    backgroundColor: COLORS.background,
    borderLeftWidth: 4,
    borderRadius: 8,
    padding: 13,
    marginBottom: 10,
  },

  violationCode: {
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 7,
  },

  editField: {
    marginBottom: 13,
  },

  input: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 9,
    padding: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
  },

  remarksInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    minHeight: 120,
    padding: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
  },

  secondaryButton: {
    backgroundColor: "#334155",
    borderRadius: 9,
    padding: 13,
    alignItems: "center",
    marginTop: 15,
  },

  buttonText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: "700",
  },

  pdfButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    padding: 17,
    alignItems: "center",
    marginTop: 5,
  },

  pdfButtonText: {
    color: "#052E24",
    fontSize: 15,
    fontWeight: "800",
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },

  heading: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: "700",
  },
});
