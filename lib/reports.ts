import "server-only";

import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays, format } from "date-fns";

import { Prisma } from "@/lib/generated/prisma/client";
import { VOID_GRN_STATUSES } from "@/lib/grn";
import { VOID_PAYMENT_REQUEST_STATUSES } from "@/lib/payment-request-options";
import { prisma } from "@/lib/prisma";
import { PROJECT_LABEL_SELECT, projectLabel } from "@/lib/projects";
import { type AuthContext, requirePermission } from "@/lib/session";

const ZERO = new Prisma.Decimal(0);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** POs that represent an amount owed / a commitment. */
const COMMITTED_PO = ["APPROVED", "ISSUED", "CLOSED"] as const;

export type DateRange = { from: string; to: string };

/** `?from=&to=` as calendar dates; defaults to 1 Jan of this year → today. */
export function parseDateRange(
  searchParams: Record<string, string | string[] | undefined>,
  settings: AuthContext["settings"],
): DateRange {
  const today = format(new TZDate(new Date(), settings.timeZone), "yyyy-MM-dd");
  const pick = (value: string | string[] | undefined) =>
    typeof value === "string" && ISO.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined;
  let from = pick(searchParams.from) ?? `${today.slice(0, 4)}-01-01`;
  let to = pick(searchParams.to) ?? today;
  if (from > to) [from, to] = [to, from];
  return { from, to };
}

const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const inRange = (range: DateRange) => ({ gte: asDate(range.from), lte: asDate(range.to) });
export const pickId = (value: string | string[] | undefined) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined;

/** Names only, for report filters. */
export async function reportFilterOptions() {
  await requirePermission("reports:view");
  const [suppliers, projects] = await Promise.all([
    prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.project.findMany({ orderBy: { code: "asc" }, select: PROJECT_LABEL_SELECT }),
  ]);
  return {
    suppliers: suppliers.map((s) => ({ value: s.id, label: s.name })),
    projects: projects.map((p) => ({ value: p.id, label: projectLabel(p) })),
  };
}

// --- Supplier statement of account ----------------------------------------

export type StatementRow = {
  key: string;
  date: Date;
  type: "Purchase order" | "Payment";
  reference: string;
  href: string;
  description: string;
  credit: Prisma.Decimal;
  debit: Prisma.Decimal;
  balance: Prisma.Decimal;
};

/**
 * Amount owed = approved/issued/closed POs (credit); payments = Paid payment
 * requests for the supplier (debit). Balance = credits − debits, per currency,
 * starting from the balance before the range.
 */
export async function supplierStatement(supplierId: string, range: DateRange) {
  await requirePermission("reports:view");
  const supplier = await prisma.supplier.findUnique({
    where: { id: supplierId },
    select: { id: true, name: true, address: true, vat: true, paymentTerm: true, creditDays: true },
  });
  if (!supplier) return null;

  const [orders, payments] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where: { supplierId, status: { in: [...COMMITTED_PO] }, orderDate: { lte: asDate(range.to) } },
      select: { id: true, number: true, orderDate: true, currency: true, total: true, category: { select: { name: true } } },
    }),
    prisma.paymentRequest.findMany({
      where: {
        status: "PAID",
        requestDate: { lte: asDate(range.to) },
        OR: [{ supplierId }, { purchaseOrder: { supplierId } }],
      },
      select: { id: true, number: true, requestDate: true, currency: true, amount: true, description: true, purchaseOrder: { select: { number: true } } },
    }),
  ]);

  type Entry = Omit<StatementRow, "balance"> & { currency: string };
  const entries: Entry[] = [
    ...orders.map((o) => ({
      key: `po-${o.id}`,
      date: o.orderDate,
      type: "Purchase order" as const,
      reference: o.number,
      href: `/purchase-orders/${o.id}`,
      description: o.category.name,
      credit: o.total,
      debit: ZERO,
      currency: o.currency,
    })),
    ...payments.map((p) => ({
      key: `pr-${p.id}`,
      date: p.requestDate,
      type: "Payment" as const,
      reference: p.number,
      href: `/payment-requests/${p.id}`,
      description: p.purchaseOrder ? `${p.description} (${p.purchaseOrder.number})` : p.description,
      credit: ZERO,
      debit: p.amount,
      currency: p.currency,
    })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime() || (a.type === b.type ? a.reference.localeCompare(b.reference) : a.type === "Purchase order" ? -1 : 1));

  const start = asDate(range.from).getTime();
  const currencies = [...new Set(entries.map((e) => e.currency))].sort();
  const sections = currencies.map((currency) => {
    const mine = entries.filter((e) => e.currency === currency);
    const opening = mine
      .filter((e) => e.date.getTime() < start)
      .reduce((sum, e) => sum.plus(e.credit).minus(e.debit), ZERO);
    let balance = opening;
    const rows: StatementRow[] = mine
      .filter((e) => e.date.getTime() >= start)
      .map((e) => {
        balance = balance.plus(e.credit).minus(e.debit);
        return { ...e, balance };
      });
    return {
      currency,
      opening,
      rows,
      totalCredit: rows.reduce((sum, r) => sum.plus(r.credit), ZERO),
      totalDebit: rows.reduce((sum, r) => sum.plus(r.debit), ZERO),
      closing: balance,
    };
  });
  return { supplier, sections };
}

// --- Materials used in projects ---------------------------------------------

/** Accepted quantities on approved GRNs, per project and item. */
export async function projectMaterials(range: DateRange, projectId?: string) {
  await requirePermission("reports:view");
  const lines = await prisma.goodsReceiptLine.findMany({
    where: {
      acceptedQty: { gt: 0 },
      goodsReceipt: { status: "APPROVED", receiptDate: inRange(range), ...(projectId && { projectId }) },
    },
    select: {
      description: true,
      unit: true,
      itemCode: true,
      acceptedQty: true,
      goodsReceipt: { select: { id: true, receiptDate: true, project: { select: { id: true, code: true, name: true, client: true } } } },
    },
  });
  type Item = { description: string; unit: string; itemCodes: Set<string>; accepted: Prisma.Decimal; grns: Set<string>; last: Date };
  const projects = new Map<string, { code: string; label: string; items: Map<string, Item> }>();
  for (const line of lines) {
    const { project } = line.goodsReceipt;
    const entry = projects.get(project.id) ?? { code: project.code, label: projectLabel(project), items: new Map() };
    projects.set(project.id, entry);
    const key = `${line.description.toLowerCase()}|${line.unit.toLowerCase()}`;
    const item = entry.items.get(key) ?? { description: line.description, unit: line.unit, itemCodes: new Set(), accepted: ZERO, grns: new Set(), last: line.goodsReceipt.receiptDate };
    item.accepted = item.accepted.plus(line.acceptedQty);
    item.grns.add(line.goodsReceipt.id);
    if (line.itemCode) item.itemCodes.add(line.itemCode);
    if (line.goodsReceipt.receiptDate > item.last) item.last = line.goodsReceipt.receiptDate;
    entry.items.set(key, item);
  }
  return [...projects.entries()]
    .map(([id, p]) => ({
      id,
      code: p.code,
      label: p.label,
      items: [...p.items.values()]
        .map((i) => ({ ...i, itemCodes: [...i.itemCodes].join(", "), grnCount: i.grns.size }))
        .sort((a, b) => a.description.localeCompare(b.description)),
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

// --- Pending deliveries ------------------------------------------------------

/** Approved/issued PO lines with quantity still outstanding. */
export async function pendingDeliveries(filters: { supplierId?: string; projectId?: string }) {
  await requirePermission("reports:view");
  const orderWhere: Prisma.PurchaseOrderWhereInput = {
    status: { in: ["APPROVED", "ISSUED"] },
    ...(filters.supplierId && { supplierId: filters.supplierId }),
    ...(filters.projectId && { projectId: filters.projectId }),
  };
  const [lines, accepted] = await Promise.all([
    prisma.purchaseOrderLine.findMany({
      where: { purchaseOrder: orderWhere },
      orderBy: [{ purchaseOrder: { orderDate: "asc" } }, { lineNo: "asc" }],
      select: {
        id: true,
        name: true,
        unit: true,
        quantity: true,
        purchaseOrder: { select: { id: true, number: true, orderDate: true, supplierName: true, project: { select: { code: true, name: true, client: true } } } },
      },
    }),
    prisma.goodsReceiptLine.groupBy({
      by: ["purchaseOrderLineId"],
      where: { goodsReceipt: { status: { notIn: [...VOID_GRN_STATUSES] }, purchaseOrder: orderWhere } },
      _sum: { acceptedQty: true },
    }),
  ]);
  const received = new Map(accepted.map((row) => [row.purchaseOrderLineId, row._sum.acceptedQty ?? ZERO]));
  return lines
    .map((line) => {
      const got = received.get(line.id) ?? ZERO;
      return { ...line, received: got, outstanding: line.quantity.minus(got) };
    })
    .filter((line) => line.outstanding.greaterThan(0));
}

// --- Payments summary ----------------------------------------------------------

type Totals = Map<string, { count: number; amounts: Map<string, Prisma.Decimal> }>;

function addTo(totals: Totals, key: string, currency: string, amount: Prisma.Decimal) {
  const entry = totals.get(key) ?? { count: 0, amounts: new Map() };
  entry.count += 1;
  entry.amounts.set(currency, (entry.amounts.get(currency) ?? ZERO).plus(amount));
  totals.set(key, entry);
}

const toRows = (totals: Totals) =>
  [...totals.entries()].map(([key, value]) => ({
    key,
    count: value.count,
    amounts: [...value.amounts.entries()].sort(([a], [b]) => a.localeCompare(b)),
  }));

/** Payment requests in the range, totalled by status, priority, project and payee. */
export async function paymentsSummary(range: DateRange) {
  await requirePermission("reports:view");
  const requests = await prisma.paymentRequest.findMany({
    where: { requestDate: inRange(range) },
    select: { status: true, priority: true, currency: true, amount: true, inFavorOf: true, project: { select: { code: true, name: true, client: true } } },
  });
  const byStatus: Totals = new Map();
  const byPriority: Totals = new Map();
  const byProject: Totals = new Map();
  const byPayee: Totals = new Map();
  for (const r of requests) {
    addTo(byStatus, r.status, r.currency, r.amount);
    addTo(byPriority, r.priority, r.currency, r.amount);
    addTo(byProject, projectLabel(r.project), r.currency, r.amount);
    addTo(byPayee, r.inFavorOf, r.currency, r.amount);
  }
  return {
    count: requests.length,
    byStatus: toRows(byStatus),
    byPriority: toRows(byPriority),
    byProject: toRows(byProject).sort((a, b) => a.key.localeCompare(b.key)),
    byPayee: toRows(byPayee).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)),
  };
}

// --- Spend by project & category ----------------------------------------------

/** Approved/issued/closed PO totals in the range, per project and per category. */
export async function spendSummary(range: DateRange) {
  await requirePermission("reports:view");
  const orders = await prisma.purchaseOrder.findMany({
    where: { status: { in: [...COMMITTED_PO] }, orderDate: inRange(range) },
    select: { currency: true, total: true, project: { select: { code: true, name: true, client: true } }, category: { select: { name: true } } },
  });
  const byProject: Totals = new Map();
  const byCategory: Totals = new Map();
  const overall: Totals = new Map();
  for (const o of orders) {
    addTo(byProject, projectLabel(o.project), o.currency, o.total);
    addTo(byCategory, o.category.name, o.currency, o.total);
    addTo(overall, "All", o.currency, o.total);
  }
  return {
    count: orders.length,
    overall: toRows(overall)[0]?.amounts ?? [],
    byProject: toRows(byProject).sort((a, b) => a.key.localeCompare(b.key)),
    byCategory: toRows(byCategory).sort((a, b) => a.key.localeCompare(b.key)),
  };
}

// --- MRs awaiting a PO ----------------------------------------------------------

/** Approved material requests with no purchase order, oldest first. */
export async function mrsAwaitingPo(settings: AuthContext["settings"]) {
  await requirePermission("reports:view");
  const requests = await prisma.materialRequest.findMany({
    where: { status: "APPROVED", purchaseOrder: null },
    orderBy: { requestDate: "asc" },
    select: {
      id: true,
      number: true,
      requestDate: true,
      project: { select: { code: true, name: true, client: true } },
      department: { select: { name: true } },
      category: { select: { name: true } },
      _count: { select: { lines: true } },
    },
  });
  const today = asDate(format(new TZDate(new Date(), settings.timeZone), "yyyy-MM-dd"));
  return requests.map((r) => ({ ...r, ageDays: differenceInCalendarDays(today, r.requestDate) }));
}

// --- PO tracker -----------------------------------------------------------------

export const PO_TRACKER_COMPLETION = { complete: "Complete", open: "Not complete", cancelled: "Cancelled" } as const;
export type PoTrackerCompletion = keyof typeof PO_TRACKER_COMPLETION;

export function pickCompletion(value: string | string[] | undefined): PoTrackerCompletion | undefined {
  return typeof value === "string" && value in PO_TRACKER_COMPLETION ? (value as PoTrackerCompletion) : undefined;
}

export const PO_TRACKER_PR = { with: "With payment request", without: "Without payment request" } as const;
export type PoTrackerPr = keyof typeof PO_TRACKER_PR;

export function pickTrackerPr(value: string | string[] | undefined): PoTrackerPr | undefined {
  return typeof value === "string" && value in PO_TRACKER_PR ? (value as PoTrackerPr) : undefined;
}

/** Purchase orders listed in the tracker when they have no payment request yet. */
const TRACKED_PO_STATUSES = ["SUBMITTED", "APPROVED", "ISSUED", "CLOSED", "CANCELLED"] as const;

const TRACKER_PO_SELECT = {
  id: true,
  number: true,
  status: true,
  total: true,
  currency: true,
  invoiceNo: true,
  supplierName: true,
  notes: true,
  materialRequest: { select: { id: true, number: true } },
  goodsReceipts: {
    where: { status: { notIn: [...VOID_GRN_STATUSES] } },
    orderBy: { number: "asc" },
    select: { id: true, number: true, deliveryNote: true, invoiceNo: true },
  },
} satisfies Prisma.PurchaseOrderSelect;

/** Distinct, non-empty invoice numbers. */
function distinctInvoiceNos(values: (string | null | undefined)[]) {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

/**
 * One row per payment request (rejected ones left out), with its PO, MR, GRNs
 * and Finance dates, plus one row per purchase order (by order date) that has
 * no payment request yet. A PO is Complete once the invoices submitted to
 * Finance cover its total; a request without a PO once its own invoice is. A
 * cancelled request, or one against a cancelled PO, is listed as Cancelled and
 * left out of the totals. Invoice numbers are collected from the request, its
 * PO and the PO's GRNs.
 */
export async function poTracker(
  range: DateRange,
  filters: { projectId?: string; supplierId?: string; completion?: PoTrackerCompletion; pr?: PoTrackerPr },
) {
  await requirePermission("reports:view");
  const { projectId, supplierId, completion, pr } = filters;
  const live = { notIn: [...VOID_PAYMENT_REQUEST_STATUSES] };
  const requests = pr === "without" ? [] : await prisma.paymentRequest.findMany({
    where: {
      status: { not: "REJECTED" },
      requestDate: inRange(range),
      ...(projectId && { projectId }),
      ...(supplierId && { OR: [{ supplierId }, { purchaseOrder: { supplierId } }] }),
    },
    orderBy: [{ requestDate: "asc" }, { number: "asc" }],
    select: {
      id: true,
      number: true,
      status: true,
      requestDate: true,
      amount: true,
      currency: true,
      inFavorOf: true,
      invoiceNo: true,
      claimNo: true,
      financeSubmittedOn: true,
      invoiceSubmittedOn: true,
      trackerRemarks: true,
      supplier: { select: { name: true } },
      project: { select: { code: true, name: true, client: true } },
      purchaseOrder: {
        select: {
          ...TRACKER_PO_SELECT,
          paymentRequests: { where: { status: live }, select: { amount: true, invoiceSubmittedOn: true } },
        },
      },
    },
  });

  // Orders with no payment request at all (rejected ones don't count), by order date.
  const ordersWithoutPr = pr === "with" ? [] : await prisma.purchaseOrder.findMany({
    where: {
      status: { in: [...TRACKED_PO_STATUSES] },
      orderDate: inRange(range),
      paymentRequests: { none: { status: { not: "REJECTED" } } },
      ...(projectId && { projectId }),
      ...(supplierId && { supplierId }),
    },
    orderBy: [{ orderDate: "asc" }, { number: "asc" }],
    select: {
      ...TRACKER_PO_SELECT,
      orderDate: true,
      project: { select: { code: true, name: true, client: true } },
    },
  });

  const requestRows = requests.map((request) => {
    const po = request.purchaseOrder;
    const invoicedToFinance = po
      ? po.paymentRequests.filter((p) => p.invoiceSubmittedOn).reduce((sum, p) => sum.plus(p.amount), ZERO)
      : ZERO;
    const cancelled = request.status === "CANCELLED" || po?.status === "CANCELLED";
    const complete = !cancelled && (po ? invoicedToFinance.gte(po.total) : request.invoiceSubmittedOn !== null);
    return {
      key: request.id,
      date: request.requestDate,
      paymentRequest: { id: request.id, number: request.number },
      amount: request.amount as Prisma.Decimal | null,
      currency: request.currency,
      requestDate: request.requestDate as Date | null,
      claimNo: request.claimNo,
      financeSubmittedOn: request.financeSubmittedOn,
      invoiceSubmittedOn: request.invoiceSubmittedOn,
      project: request.project,
      purchaseOrder: po,
      supplierName: po?.supplierName ?? request.supplier?.name ?? request.inFavorOf,
      grns: po?.goodsReceipts ?? [],
      deliveryNote: (po?.goodsReceipts ?? []).some((grn) => grn.deliveryNote),
      // The invoice may be recorded on the request, its PO or a GRN; list each distinct number.
      invoiceNos: distinctInvoiceNos([request.invoiceNo, po?.invoiceNo, ...(po?.goodsReceipts ?? []).map((g) => g.invoiceNo)]),
      // The request's tracker remarks, then the PO's internal notes.
      remarks: [request.trackerRemarks, po?.notes].map((value) => value?.trim()).filter(Boolean).join("\n"),
      complete,
      cancelled,
    };
  });

  const orderRows = ordersWithoutPr.map((po) => ({
    key: `po-${po.id}`,
    date: po.orderDate,
    paymentRequest: null,
    amount: null,
    currency: po.currency,
    requestDate: null,
    claimNo: null,
    financeSubmittedOn: null,
    invoiceSubmittedOn: null,
    project: po.project,
    purchaseOrder: po,
    supplierName: po.supplierName,
    grns: po.goodsReceipts,
    deliveryNote: po.goodsReceipts.some((grn) => grn.deliveryNote),
    invoiceNos: distinctInvoiceNos([po.invoiceNo, ...po.goodsReceipts.map((g) => g.invoiceNo)]),
    remarks: po.notes?.trim() ?? "",
    // Nothing has been requested for payment, so the order can't be complete yet.
    complete: false,
    cancelled: po.status === "CANCELLED",
  }));

  const rows = [...requestRows, ...orderRows]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .filter((row) => {
      if (completion === "cancelled") return row.cancelled;
      if (completion === "complete") return row.complete;
      if (completion === "open") return !row.complete && !row.cancelled;
      return true;
    });

  // Cancelled rows are listed but not counted.
  const totals = new Map<string, Prisma.Decimal>();
  for (const row of rows) {
    if (!row.cancelled && row.amount) totals.set(row.currency, (totals.get(row.currency) ?? ZERO).plus(row.amount));
  }
  // Each listed PO counted once, even when several payment requests are raised against it.
  const poTotals = new Map<string, Prisma.Decimal>();
  const countedPos = new Set<string>();
  for (const row of rows) {
    const po = row.purchaseOrder;
    // A cancelled PO is left out; a live PO still counts when one of its requests was cancelled.
    if (!po || po.status === "CANCELLED" || countedPos.has(po.id)) continue;
    countedPos.add(po.id);
    poTotals.set(po.currency, (poTotals.get(po.currency) ?? ZERO).plus(po.total));
  }
  return {
    rows,
    totals: [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)),
    poTotals: [...poTotals.entries()].sort(([a], [b]) => a.localeCompare(b)),
    poCount: countedPos.size,
    requestCount: rows.filter((row) => row.paymentRequest).length,
    withoutPrCount: rows.filter((row) => !row.paymentRequest).length,
    completeCount: rows.filter((row) => row.complete).length,
    cancelledCount: rows.filter((row) => row.cancelled).length,
  };
}
