import "server-only";

import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import {
  A4_WIDTH,
  PdfFooterImage,
  pdfFooterLayout,
} from "@/components/print/pdf-footer-image";

import type { PdfFooter, PdfImage } from "@/lib/pdf-images";
import type { Signatory } from "@/lib/signatories";
import type { MaterialRequestStatusValue } from "@/lib/validation/material-request";

export type MaterialRequestPdfData = {
  company: {
    name: string | null;
    address: string | null;
    vat: string | null;
    cr: string | null;
    phone: string | null;
    email: string | null;
    /** PNG or JPEG bytes (react-pdf does not support WebP). */
    logo: PdfImage | null;
    /** Uploaded print footer, drawn on every page. */
    footer: PdfFooter | null;
  };
  number: string;
  requestDate: string;
  status: MaterialRequestStatusValue;
  projectName: string;
  projectCode: string;
  department: string;
  category: string;
  supplier: string | null;
  createdBy: string;
  generatedAt: string;
  /** Signature boxes from Settings › Signatures. */
  signatories: Signatory[];
  lines: {
    lineNo: number;
    name: string;
    unit: string;
    quantity: string;
    remarks: string | null;
  }[];
};

const BORDER = "#d4d4d4";
const MUTED = "#525252";
// paddingTop + minHeight of the signature row, plus the "nothing follows" row.
const CLOSING_HEIGHT = 24 + 150 + 20;

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 56,
    paddingHorizontal: 36,
    fontSize: 9,
    fontFamily: "Helvetica",
    color: "#171717",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 12,
    borderBottomWidth: 1.5,
    borderBottomColor: "#171717",
  },
  company: { flexDirection: "row", gap: 10, maxWidth: "60%" },
  logo: { width: 65, height: 65, objectFit: "contain" },
  companyName: { fontSize: 13, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  muted: { color: MUTED },
  titleBlock: { alignItems: "flex-end" },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", letterSpacing: 1 },
  number: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 4 },
  info: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },
  infoCell: {
    width: "50%",
    flexDirection: "row",
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  infoLabel: { width: 65, color: MUTED },
  infoValue: { flex: 1, fontFamily: "Helvetica-Bold" },
  // Rows sit directly on the page (not inside one table box), so the last item
  // row can move to the next page together with the signature boxes.
  row: {
    flexDirection: "row",
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: BORDER,
  },
  headRow: { backgroundColor: "#f5f5f5", borderTopWidth: 1, marginTop: 14 },
  // Closes the item table, so nothing can be added under the last line.
  endRow: {
    paddingVertical: 4,
    textAlign: "center",
    fontFamily: "Helvetica-Oblique",
    color: MUTED,
    fontSize: 8,
  },
  th: {
    fontFamily: "Helvetica-Bold",
    paddingVertical: 5,
    paddingHorizontal: 5,
    textAlign: "center",
  },
  td: { paddingVertical: 5, paddingHorizontal: 5 },
  colSr: {
    width: 40,
    textAlign: "center",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  colName: { flex: 3, borderRightWidth: 1, borderRightColor: BORDER },
  colUnit: {
    width: 60,
    textAlign: "center",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  colQty: {
    width: 70,
    textAlign: "center",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  colRemarks: { flex: 2 },
  // Directly under the items on multi-page MRs; pinned to the bottom on one-page MRs.
  signatures: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 24,
  },
  signBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 8,
    minHeight: 150,
  },
  signTitle: { fontFamily: "Helvetica-Bold", fontSize: 10 },
  signName: { marginTop: 3, color: MUTED },
  signLine: {
    marginTop: "auto",
    color: MUTED,
    fontSize: 8,
  },
  // "Signature" above the line, "Date" below it on the left.
  signRule: { borderTopWidth: 1, borderTopColor: "#737373", marginTop: 1, marginBottom: 3 },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 36,
    right: 36,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: MUTED,
  },
});

function InfoCell({ label, value }: { label: string; value: string | null }) {
  return (
    <View style={styles.infoCell}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value || "—"}</Text>
    </View>
  );
}

function SignatureBox({ signatory }: { signatory: Signatory }) {
  return (
    <View style={styles.signBox} wrap={false}>
      <Text style={styles.signTitle}>{signatory.title || " "}</Text>
      {signatory.position && <Text style={styles.signName}>{signatory.position}</Text>}
      {signatory.name && <Text style={[styles.signName, { color: "#171717" }]}>{signatory.name}</Text>}
      <View style={styles.signLine}>
        <Text>Signature</Text>
        <View style={styles.signRule} />
        <Text>Date</Text>
      </View>
    </View>
  );
}

export function MaterialRequestPdf({
  data,
  pinSignatures = false,
}: {
  data: MaterialRequestPdfData;
  /**
   * Push the signature boxes to the bottom of the page. The route sets this
   * only when the MR fits on one page; on longer MRs they follow the items.
   */
  pinSignatures?: boolean;
}) {
  const { company } = data;
  const footer = pdfFooterLayout(company.footer, {
    pageWidth: A4_WIDTH.portrait,
    inset: 36,
  });
  const registration = [
    company.vat && `VAT: ${company.vat}`,
    company.cr && `CR: ${company.cr}`,
  ]
    .filter(Boolean)
    .join("   ");
  const contact = [company.phone, company.email].filter(Boolean).join("   ");

  return (
    <Document
      title={`Material Request ${data.number}`}
      author={company.name ?? undefined}
      creator="Procurement Management"
    >
      <Page
        size="A4"
        style={[styles.page, footer ? { paddingBottom: footer.padding } : {}]}
      >
        {/* Repeated on every page, so each page names its document. */}
        <View style={styles.header} fixed>
          <View style={styles.company}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML img */}
            {company.logo && <Image style={styles.logo} src={company.logo} />}
            <View>
              <Text style={styles.companyName}>
                {company.name ?? "Procurement Management"}
              </Text>
              {company.address && (
                <Text style={styles.muted}>{company.address}</Text>
              )}
              {registration && <Text style={styles.muted}>{registration}</Text>}
              {contact && <Text style={styles.muted}>{contact}</Text>}
            </View>
          </View>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>MATERIAL REQUEST</Text>
            <Text style={styles.number}>{data.number}</Text>
          </View>
        </View>

        <View style={styles.info}>
          <InfoCell label="Request date :" value={data.requestDate} />
          <InfoCell label="Project Name :" value={data.projectName} />
          <InfoCell label="Requested by :" value={data.department} />
          <InfoCell label="Project Code :" value={data.projectCode} />
          <InfoCell label="Supplier :" value={data.supplier} />
          <InfoCell label="Category :" value={data.category} />
        </View>

        {/* Column headings, repeated on every page the items continue on. */}
        <View style={[styles.row, styles.headRow]} fixed>
          <Text style={[styles.th, styles.colSr]}>Sr No</Text>
          <Text style={[styles.th, styles.colName]}>Material</Text>
          <Text style={[styles.th, styles.colUnit]}>Unit</Text>
          <Text style={[styles.th, styles.colQty]}>Quantity</Text>
          <Text style={[styles.th, styles.colRemarks]}>Remarks</Text>
        </View>
        {data.lines.map((line, index) => (
          <View
            key={line.lineNo}
            style={styles.row}
            wrap={false}
            // If the signature boxes would not fit after the last item, that
            // item moves with them, so the last page is never only signatures.
            minPresenceAhead={index === data.lines.length - 1 ? CLOSING_HEIGHT : undefined}
          >
            <Text style={[styles.td, styles.colSr]}>{line.lineNo}</Text>
            <Text style={[styles.td, styles.colName]}>{line.name}</Text>
            <Text style={[styles.td, styles.colUnit]}>{line.unit}</Text>
            <Text style={[styles.td, styles.colQty]}>{line.quantity}</Text>
            <Text style={[styles.td, styles.colRemarks]}>
              {line.remarks ?? ""}
            </Text>
          </View>
        ))}
        <View style={styles.row} wrap={false}>
          <Text style={[styles.endRow, { flex: 1 }]}>
            *** {data.lines.length} {data.lines.length === 1 ? "item" : "items"} · nothing follows ***
          </Text>
        </View>

        <View
          style={[styles.signatures, pinSignatures ? { marginTop: "auto" } : {}]}
          wrap={false}
        >
          {data.signatories.map((signatory, index) => (
            <SignatureBox key={index} signatory={signatory} />
          ))}
        </View>

        <PdfFooterImage layout={footer} />
        <View
          style={[styles.footer, footer ? { bottom: footer.textBottom } : {}]}
          fixed
        >
          <Text>
            {data.number} · Generated {data.generatedAt}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
