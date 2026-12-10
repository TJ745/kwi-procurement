import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";

/** Payment requests whose edits can be saved as a new revision (R1, R2…). */
export const REVISABLE_PAYMENT_REQUEST_STATUSES = ["APPROVED", "PAID"] as const;

/** What a saved version keeps besides the request's own fields: its project, PO number and creator. */
export const PR_DOCUMENT_INCLUDE = {
  project: { select: { code: true, name: true, client: true } },
  purchaseOrder: { select: { number: true } },
  createdBy: { select: { name: true } },
} satisfies Prisma.PaymentRequestInclude;

export type PaymentRequestDocument = Prisma.PaymentRequestGetPayload<{ include: typeof PR_DOCUMENT_INCLUDE }>;

const DATE_FIELDS = ["requestDate", "createdAt", "updatedAt"] as const;
const OPTIONAL_DATE_FIELDS = ["financeSubmittedOn", "invoiceSubmittedOn"] as const;

/** JSON copy of the request: the amount becomes an exact string and dates ISO strings. */
export function toSnapshot(request: PaymentRequestDocument): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(request));
}

/** Rebuilds a saved request with real Decimal and Date values, so it renders like the live one. */
export function fromSnapshot(snapshot: Prisma.JsonValue): PaymentRequestDocument {
  const request = structuredClone(snapshot) as Record<string, unknown>;
  for (const key of DATE_FIELDS) request[key] = new Date(request[key] as string);
  for (const key of OPTIONAL_DATE_FIELDS) {
    if (typeof request[key] === "string") request[key] = new Date(request[key] as string);
  }
  request.amount = new Prisma.Decimal(request.amount as string);
  return request as unknown as PaymentRequestDocument;
}

/**
 * Request fields a revision can change, restored by undoing it. The status,
 * PO link and Finance tracking (dates, remarks) stay as they are.
 */
export const REVISED_FIELDS = [
  "number",
  "revision",
  "requestDate",
  "projectId",
  "supplierId",
  "inFavorOf",
  "description",
  "items",
  "otherDetails",
  "paymentType",
  "priority",
  "currency",
  "amount",
  "invoiceNo",
  "quotationNo",
  "claimNo",
  "note",
] as const;
