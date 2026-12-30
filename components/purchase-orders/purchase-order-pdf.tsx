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

export type PurchaseOrderPdfData = {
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
  date: string;
  status: string;
  supplier: {
    name: string;
    location: string | null;
    contactName: string | null;
    contactNumber: string | null;
    email: string | null;
    telephone: string | null;
    vat: string | null;
    quotationRef: string | null;
    quotationDate: string | null;
    invoiceNo: string | null;
  };
  order: {
    orderDate: string;
    mrNumber: string | null;
    orderedBy: string;
    projectName: string;
    projectCode: string;
    subject: string;
    deliverTo: string;
  };
  currency: string;
  lines: {
    lineNo: number;
    name: string;
    unit: string;
    quantity: string;
    unitPrice: string;
    total: string;
  }[];
  totals: {
    subtotal: string;
    discount: string;
    totalAfterDiscount: string;
    vatRate: string;
    vatAmount: string;
    /** Rounding adjustment after VAT, e.g. "-0.01"; null when there is none. */
    rounding: string | null;
    total: string;
    /** Grand total in words, so a line added by hand no longer matches. */
    totalInWords: string;
  };
  terms: string | null;
  preparedBy: string;
  generatedAt: string;
  /** Signature boxes from Settings › Signatures. */
  signatories: Signatory[];
};

const BORDER = "#d4d4d4";
const MUTED = "#525252";

// paddingTop + minHeight of the signature row below.
const SIGNATURES_HEIGHT = 16 + 120;
// Margin + one line of the "Grand total in words" strip.
const WORDS_HEIGHT = 8 + 20;

const s = StyleSheet.create({
  page: {
    paddingTop: 32,
    paddingBottom: 52,
    paddingHorizontal: 32,
    fontSize: 8.5,
    fontFamily: "Helvetica",
    color: "#171717",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingBottom: 10,
    borderBottomWidth: 1.5,
    borderBottomColor: "#171717",
  },
  company: { flexDirection: "row", gap: 10, maxWidth: "60%" },
  logo: { width: 65, height: 65, objectFit: "contain" },
  companyName: {
    fontSize: 12.5,
    fontFamily: "Helvetica-Bold",
    marginBottom: 3,
  },
  muted: { color: MUTED },
  titleBlock: { alignItems: "flex-end" },
  title: { fontSize: 14, fontFamily: "Helvetica-Bold", letterSpacing: 1 },
  bold: { fontFamily: "Helvetica-Bold" },
  panels: { flexDirection: "row", gap: 10, marginTop: 12 },
  panel: { flex: 1, borderWidth: 1, borderColor: BORDER },
  panelTitle: {
    fontFamily: "Helvetica-Bold",
    backgroundColor: "#f5f5f5",
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  kv: { flexDirection: "row", paddingVertical: 2.5, paddingHorizontal: 6 },
  kvLabel: { width: 82, color: MUTED },
  kvValue: { flex: 1 },
  table: { marginTop: 12, borderWidth: 1, borderColor: BORDER },
  row: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headRow: { backgroundColor: "#f5f5f5" },
  th: {
    fontFamily: "Helvetica-Bold",
    paddingVertical: 4,
    paddingHorizontal: 4,
    textAlign: "center",
  },
  td: { paddingVertical: 4, paddingHorizontal: 4 },
  cSr: {
    width: 30,
    textAlign: "center",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  cName: { flex: 4, borderRightWidth: 1, borderRightColor: BORDER },
  cUnit: {
    width: 44,
    textAlign: "center",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  cQty: {
    width: 52,
    textAlign: "center",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  cPrice: {
    width: 66,
    textAlign: "right",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  cTotal: { width: 80, textAlign: "right" },
  intro: { marginTop: 10 },
  // Terms (left) and totals (right) side by side.
  summary: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 8,
  },
  totals: {
    width: 220,
    marginLeft: "auto",
    borderWidth: 1,
    borderColor: BORDER,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
    paddingHorizontal: 6,
  },
  grandRow: {
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: BORDER,
    backgroundColor: "#f5f5f5",
  },
  terms: { flex: 1, borderWidth: 1, borderColor: BORDER },
  termsBody: { padding: 6, lineHeight: 0.7 },
  // Closes the item table, so nothing can be added under the last line.
  endRow: {
    paddingVertical: 4,
    textAlign: "center",
    fontFamily: "Helvetica-Oblique",
    color: MUTED,
    fontSize: 7.5,
  },
  words: {
    flexDirection: "row",
    marginTop: 8,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  // Directly under the totals on multi-page POs; pinned to the bottom on one-page POs.
  signatures: {
    flexDirection: "row",
    gap: 14,
    paddingTop: 16,
  },
  signBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 8,
    minHeight: 120,
  },
  signTitle: { fontFamily: "Helvetica-Bold", fontSize: 10 },
  signLine: {
    marginTop: "auto",
    color: MUTED,
    fontSize: 7.5,
  },
  // "Signature" above the line, "Date" below it on the left.
  signRule: {
    borderTopWidth: 1,
    borderTopColor: "#737373",
    marginTop: 1,
    marginBottom: 3,
  },
  footer: {
    position: "absolute",
    bottom: 22,
    left: 32,
    right: 32,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: MUTED,
  },
});

function KV({
  label,
  value,
  strong,
  large,
}: {
  label: string;
  value: string | null;
  /** Prints the value (not the label) in bold. */
  strong?: boolean;
  /** Prints the value a little larger. */
  large?: boolean;
}) {
  return (
    <View style={s.kv}>
      <Text style={s.kvLabel}>{label}</Text>
      <Text
        style={[s.kvValue, strong ? s.bold : {}, large ? { fontSize: 10 } : {}]}
      >
        {value || "—"}
      </Text>
    </View>
  );
}

// Matches "Payment terms: …", also when numbered ("1. Payment Terms: …").
const PAYMENT_TERMS_LINE = /^(\s*(?:\d+[.)]\s*)?payment\s+terms?\s*:)(.*)$/i;

/** Terms text, with the value of a "Payment terms:" line in bold. */
function TermsText({ terms }: { terms: string }) {
  const lines = terms.split(/\r?\n/);
  return (
    <Text style={s.termsBody}>
      {lines.map((line, index) => {
        const match = PAYMENT_TERMS_LINE.exec(line);
        const end = index < lines.length - 1 ? "\n" : "";
        return match ? (
          <Text key={index}>
            {match[1]}
            <Text style={s.bold}>{match[2]}</Text>
            {end}
          </Text>
        ) : (
          <Text key={index}>{line + end}</Text>
        );
      })}
    </Text>
  );
}

function SignatureBox({ signatory }: { signatory: Signatory }) {
  return (
    <View style={s.signBox} wrap={false}>
      <Text style={s.signTitle}>{signatory.title || " "}</Text>
      {signatory.position && (
        <Text style={[s.muted, { marginTop: 3 }]}>{signatory.position}</Text>
      )}
      {signatory.name && <Text style={{ marginTop: 2 }}>{signatory.name}</Text>}
      <View style={s.signLine}>
        <Text>Signature</Text>
        <View style={s.signRule} />
        <Text>Date</Text>
      </View>
    </View>
  );
}

export function PurchaseOrderPdf({
  data,
  pinSignatures = false,
}: {
  data: PurchaseOrderPdfData;
  /**
   * Push the signature boxes to the bottom of the page. The route sets this
   * only when the PO fits on one page; on longer POs they follow the totals.
   */
  pinSignatures?: boolean;
}) {
  const { company, supplier, order, totals } = data;
  const footer = pdfFooterLayout(company.footer, {
    pageWidth: A4_WIDTH.portrait,
    inset: 32,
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
      title={`Purchase Order ${data.number}`}
      author={company.name ?? undefined}
      creator="Procurement Management"
    >
      <Page
        size="A4"
        style={[s.page, footer ? { paddingBottom: footer.padding } : {}]}
      >
        {/* Repeated on every page, so each page names its document. */}
        <View style={s.header} fixed>
          <View style={s.company}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML img */}
            {company.logo && <Image style={s.logo} src={company.logo} />}
            <View>
              <Text style={s.companyName}>
                {company.name ?? "Procurement Management"}
              </Text>
              {company.address && (
                <Text style={s.muted}>{company.address}</Text>
              )}
              {registration && <Text style={s.muted}>{registration}</Text>}
              {contact && <Text style={s.muted}>{contact}</Text>}
            </View>
          </View>
          <View style={s.titleBlock}>
            <Text style={s.title}>PURCHASE ORDER</Text>
            <Text style={[s.bold, { fontSize: 11, marginTop: 4 }]}>
              {data.number}
            </Text>
            <Text style={[s.muted, { marginTop: 2 }]}>
              Date: {data.date}
            </Text>{" "}
          </View>
        </View>

        <View style={s.panels}>
          <View style={s.panel}>
            <Text style={s.panelTitle}>To</Text>
            <KV label="Company" value={supplier.name} strong large />
            <KV label="Location" value={supplier.location} />
            <KV label="Contact person" value={supplier.contactName} />
            <KV label="Contact Number" value={supplier.contactNumber} />
            <KV label="Email" value={supplier.email} />
            <KV label="Tel" value={supplier.telephone} />
            <KV label="VAT number" value={supplier.vat} />
            <KV label="Quotation ref" value={supplier.quotationRef} strong />
            <KV label="Invoice No" value={supplier.invoiceNo} strong />
          </View>
          <View style={s.panel}>
            <Text style={s.panelTitle}>Purchase order data</Text>
            <KV label="Order date" value={order.orderDate} strong />
            <KV label="MR number" value={order.mrNumber} strong />
            <KV label="Ordered by" value={order.orderedBy} strong />
            <KV label="Project name" value={order.projectName} strong />
            <KV label="Project code" value={order.projectCode} strong />
            <KV label="Subject" value={order.subject} strong />
            <KV label="Deliver to" value={order.deliverTo} strong />
          </View>
        </View>

        <Text style={s.intro}>
          With reference to above mentioned subject & your above Quotation Ref{" "}
          <Text style={s.bold}>{supplier.quotationRef || "—"}</Text>, Dated{" "}
          <Text style={s.bold}>{supplier.quotationDate || "—"}</Text>, we hereby
          confirmed the order for the{" "}
          <Text style={s.bold}>{order.subject}</Text> as follows:
        </Text>

        <View style={s.table}>
          <View style={[s.row, s.headRow]} fixed>
            <Text style={[s.th, s.cSr]}>Sr No</Text>
            <Text style={[s.th, s.cName]}>Description & Brand Name</Text>
            <Text style={[s.th, s.cUnit]}>Unit</Text>
            <Text style={[s.th, s.cQty]}>Quantity</Text>
            <Text style={[s.th, s.cPrice]}>Unit price</Text>
            <Text style={[s.th, s.cTotal]}>Total</Text>
          </View>
          {data.lines.map((line) => (
            <View key={line.lineNo} style={s.row} wrap={false}>
              <Text style={[s.td, s.cSr]}>{line.lineNo}</Text>
              <Text style={[s.td, s.cName]}>{line.name}</Text>
              <Text style={[s.td, s.cUnit]}>{line.unit}</Text>
              <Text style={[s.td, s.cQty]}>{line.quantity}</Text>
              <Text style={[s.td, s.cPrice]}>{line.unitPrice}</Text>
              <Text style={[s.td, s.cTotal, s.bold]}>{line.total}</Text>
            </View>
          ))}
          <Text style={s.endRow} wrap={false}>
            *** {data.lines.length} {data.lines.length === 1 ? "item" : "items"}{" "}
            · nothing follows ***
          </Text>
        </View>

        {/* If the amount in words and the signature boxes would not fit after
            the totals, move the totals with them, so the last page is never
            only signatures. */}
        <View style={s.summary} minPresenceAhead={WORDS_HEIGHT + SIGNATURES_HEIGHT}>
          {data.terms && (
            <View style={s.terms}>
              <Text style={s.panelTitle}>Terms & Conditions</Text>
              <TermsText terms={data.terms} />
            </View>
          )}
          <View style={s.totals} wrap={false}>
            <View style={s.totalRow}>
              <Text style={s.muted}>Subtotal</Text>
              <Text style={s.bold}>{totals.subtotal}</Text>
            </View>
            <View style={s.totalRow}>
              <Text style={s.muted}>Discount</Text>
              <Text>- {totals.discount}</Text>
            </View>
            <View style={s.totalRow}>
              <Text style={s.muted}>Total After Discount</Text>
              <Text style={s.bold}>{totals.totalAfterDiscount}</Text>
            </View>
            <View style={s.totalRow}>
              <Text style={s.muted}>VAT ({totals.vatRate}%)</Text>
              <Text>{totals.vatAmount}</Text>
            </View>
            {totals.rounding && (
              <View style={s.totalRow}>
                <Text style={s.muted}>Rounding</Text>
                <Text>{totals.rounding}</Text>
              </View>
            )}
            <View style={[s.totalRow, s.grandRow]}>
              <Text style={s.bold}>Grand total ({data.currency})</Text>
              <Text style={[s.bold, { fontSize: 11 }]}>{totals.total}</Text>
            </View>
          </View>
        </View>

        <View style={s.words} wrap={false}>
          <Text style={[s.muted, { width: 120 }]}>
            Grand total in words ({data.currency})
          </Text>
          <Text style={[s.bold, { flex: 1 }]}>{totals.totalInWords}</Text>
        </View>

        <View
          style={[s.signatures, pinSignatures ? { marginTop: "auto" } : {}]}
          wrap={false}
        >
          {data.signatories.map((signatory, index) => (
            <SignatureBox key={index} signatory={signatory} />
          ))}
        </View>

        <PdfFooterImage layout={footer} />
        <View
          style={[s.footer, footer ? { bottom: footer.textBottom } : {}]}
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
