import { z } from "zod";

import { DELIVERY_METHODS } from "@/lib/grn";
import { isoDate } from "@/lib/validation/material-request";

// Shared by the client form and the Server Actions.

const text = (label: string, max: number) =>
  z.string().trim().max(max, `${label} must be at most ${max} characters.`);

/** 0 or more, up to 2 decimals (kept as text to stay exact). */
const qty = (label: string) =>
  z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, `${label}: enter a number with up to 2 decimals.`);

export const grnLineSchema = z
  .object({
    purchaseOrderLineId: z.string().min(1).max(64),
    itemCode: text("Item code", 50),
    departmentId: z.string().min(1, "Select a department.").max(64),
    receivedQty: qty("Received"),
    rejectedQty: qty("Rejected"),
  })
  .refine((line) => Number(line.rejectedQty) <= Number(line.receivedQty), {
    path: ["rejectedQty"],
    message: "Rejected can't exceed received.",
  });

export const grnSchema = z
  .object({
    receiptDate: isoDate,
    departmentId: z.string().min(1, "Select a department.").max(64),
    supplierName: text("Supplier name", 200).min(1, "Supplier name is required."),
    supplierAddress: text("Address", 500),
    invoiceNo: text("Invoice No", 100),
    deliveryNote: z.boolean(),
    deliveredBy: z.enum(DELIVERY_METHODS.map((option) => option.value), { message: "Select how it was delivered." }),
    remarks: text("Remarks", 2000),
    lines: z.array(grnLineSchema).min(1).max(200),
  })
  .refine((value) => value.lines.some((line) => Number(line.receivedQty) > 0), {
    path: ["lines"],
    message: "Enter a received quantity for at least one item.",
  });

export type GrnLineInput = z.infer<typeof grnLineSchema>;
export type GrnInput = z.infer<typeof grnSchema>;

// Manual GRN: against a PO made outside the system (e.g. in Excel), so the
// references, project and every item are typed in.

export const manualGrnLineSchema = z
  .object({
    itemCode: text("Item code", 50),
    description: text("Item description", 300).min(1, "Item description is required."),
    unit: text("Unit", 30).min(1, "Unit is required."),
    departmentId: z.string().min(1, "Select a department.").max(64),
    orderedQty: qty("Ordered"),
    receivedQty: qty("Received"),
    rejectedQty: qty("Rejected"),
  })
  .refine((line) => Number(line.rejectedQty) <= Number(line.receivedQty), {
    path: ["rejectedQty"],
    message: "Rejected can't exceed received.",
  });

export const MAX_MANUAL_GRN_LINES = 200;

export const manualGrnSchema = z
  .object({
    receiptDate: isoDate,
    poRef: text("PO Ref", 50).min(1, "PO Ref is required."),
    mrRef: text("MR Ref", 50),
    projectId: z.string().min(1, "Select a project.").max(64),
    departmentId: z.string().min(1, "Select a department.").max(64),
    // Form helper only: picking a supplier fills the name and address (not stored).
    supplierId: z.string().max(64),
    supplierName: text("Supplier name", 200).min(1, "Supplier name is required."),
    supplierAddress: text("Address", 500),
    invoiceNo: text("Invoice No", 100),
    deliveryNote: z.boolean(),
    deliveredBy: z.enum(DELIVERY_METHODS.map((option) => option.value), { message: "Select how it was delivered." }),
    remarks: text("Remarks", 2000),
    lines: z
      .array(manualGrnLineSchema)
      .min(1, "Add at least one item.")
      .max(MAX_MANUAL_GRN_LINES, `At most ${MAX_MANUAL_GRN_LINES} items.`),
  })
  .refine((value) => value.lines.some((line) => Number(line.receivedQty) > 0), {
    path: ["lines"],
    message: "Enter a received quantity for at least one item.",
  });

export type ManualGrnLineInput = z.infer<typeof manualGrnLineSchema>;
export type ManualGrnInput = z.infer<typeof manualGrnSchema>;

export const EMPTY_MANUAL_GRN_LINE = {
  itemCode: "",
  description: "",
  unit: "",
  orderedQty: "",
  receivedQty: "",
  rejectedQty: "0",
} satisfies Omit<ManualGrnLineInput, "departmentId">;
