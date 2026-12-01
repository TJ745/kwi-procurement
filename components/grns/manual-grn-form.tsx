"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type Control, Controller, useFieldArray, useFormState, useWatch } from "react-hook-form";

import { ChoiceField } from "@/components/forms/choice-field";
import { ComboboxField } from "@/components/forms/combobox-field";
import { DateField } from "@/components/forms/date-field";
import { TextField } from "@/components/forms/text-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ActionResult } from "@/lib/action-result";
import { formatQuantity } from "@/lib/format";
import { DELIVERY_METHODS, lineQuantities } from "@/lib/grn";
import {
  EMPTY_MANUAL_GRN_LINE,
  MAX_MANUAL_GRN_LINES,
  type ManualGrnInput,
  type ManualGrnLineInput,
  manualGrnSchema,
} from "@/lib/validation/grn";

type Option = { value: string; label: string };

type ManualGrnFormProps = {
  action: (input: ManualGrnInput) => Promise<ActionResult>;
  defaultValues: ManualGrnInput;
  options: {
    departments: Option[];
    projects: Option[];
    suppliers: (Option & { address: string })[];
  };
  /** Existing number when editing; new GRNs are numbered on save. */
  number?: string;
  nextNumberPreview?: string;
  cancelHref: string;
  dateFormat: string;
};

/**
 * A GRN against a PO made outside the system (e.g. in Excel): the PO and MR
 * references, project, supplier and every item are typed in. Short / Excess
 * compare Received with Ordered.
 */
export function ManualGrnForm({
  action,
  defaultValues,
  options,
  number,
  nextNumberPreview,
  cancelHref,
  dateFormat,
}: ManualGrnFormProps) {
  const router = useRouter();
  const { form, onSubmit } = useActionForm({
    schema: manualGrnSchema,
    defaultValues,
    action,
    onSuccess: (result) => {
      // Pages stay mounted in the background between visits; start clean.
      form.reset();
      router.push(result.id ? `/grn/${result.id}` : "/grn");
    },
  });
  const { control, setValue, getValues } = form;
  const lines = useFieldArray({ control, name: "lines" });
  const watched = useWatch({ control, name: "lines" });
  const isSubmitting = form.formState.isSubmitting;
  const linesError = form.formState.errors.lines?.root ?? form.formState.errors.lines;

  function onSupplierSelect(id: string) {
    const supplier = options.suppliers.find((option) => option.value === id);
    if (!supplier) return;
    setValue("supplierName", supplier.label, { shouldDirty: true, shouldValidate: true });
    setValue("supplierAddress", supplier.address, { shouldDirty: true });
  }

  function addLine() {
    lines.append(
      { ...EMPTY_MANUAL_GRN_LINE, departmentId: getValues("departmentId") || options.departments[0]?.value || "" },
      { focusName: `lines.${lines.fields.length}.description` },
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Goods received note</CardTitle>
          <CardDescription>
            For a purchase order made outside the system (e.g. in Excel). Type its PO and MR numbers as they appear on the
            paper copy.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Field>
              <FieldLabel>GRN Number</FieldLabel>
              <div className="flex min-h-8 items-center rounded-lg border border-dashed bg-muted/40 px-2.5 py-1 text-sm">
                {number ? (
                  <span className="font-mono font-medium">{number}</span>
                ) : (
                  <span className="text-muted-foreground">
                    Assigned on save{nextNumberPreview ? ` (next: ${nextNumberPreview})` : ""}
                  </span>
                )}
              </div>
            </Field>
            <DateField control={control} name="receiptDate" label="Date" displayFormat={dateFormat} required />
            <TextField control={control} name="poRef" label="PO Ref" required autoComplete="off" />
            <TextField control={control} name="mrRef" label="MR Ref" autoComplete="off" />
            <div className="md:col-span-2">
              <ComboboxField control={control} name="projectId" label="Project" options={options.projects} placeholder="Search projects" required />
            </div>
            <ComboboxField control={control} name="departmentId" label="Ordered by (Department)" options={options.departments} placeholder="Search departments" required />
            <TextField control={control} name="invoiceNo" label="Invoice No" autoComplete="off" />
            <Controller
              control={control}
              name="deliveryNote"
              render={({ field }) => (
                <Field orientation="horizontal" className="self-end pb-1.5">
                  <Checkbox
                    id="grn-delivery-note"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <FieldLabel htmlFor="grn-delivery-note">Delivery note received</FieldLabel>
                </Field>
              )}
            />
            <div className="md:col-span-2 lg:col-span-3">
              <ChoiceField control={control} name="deliveredBy" label="Delivered by" options={DELIVERY_METHODS} />
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>From (supplier)</CardTitle>
          <CardDescription>Choosing a supplier fills in its name and address; you can adjust them.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <ComboboxField control={control} name="supplierId" label="Supplier" options={options.suppliers} placeholder="Search suppliers" onSelect={onSupplierSelect} />
            </div>
            <TextField control={control} name="supplierName" label="Supplier name" required autoComplete="off" />
            <TextField control={control} name="supplierAddress" label="Address" multiline />
          </FieldGroup>
        </CardContent>
      </Card>

      <Card className="gap-0">
        <CardHeader className="border-b pb-4">
          <CardTitle>Items</CardTitle>
          <CardDescription>
            Type each item as on the purchase order. Short and Excess compare Received with Ordered; Accepted = Received −
            Rejected.
          </CardDescription>
          <CardAction>
            <Button type="button" variant="outline" size="sm" disabled={lines.fields.length >= MAX_MANUAL_GRN_LINES} onClick={addLine}>
              <Plus />
              Add item
            </Button>
          </CardAction>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[78rem] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <Th className="w-12 pl-4">Sr No</Th>
                <Th className="w-28">Item code</Th>
                <Th>Item description *</Th>
                <Th className="w-40">Dept</Th>
                <Th className="w-20">Unit *</Th>
                <Th className="w-24">Ordered *</Th>
                <Th className="w-24">Received *</Th>
                <Th className="w-20 text-right">Short</Th>
                <Th className="w-20 text-right">Excess</Th>
                <Th className="w-24">Rejected</Th>
                <Th className="w-24 text-right">Accepted</Th>
                <Th className="w-12 pr-4">
                  <span className="sr-only">Remove</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {lines.fields.map((line, index) => {
                const values = watched?.[index];
                const quantities = lineQuantities(values?.orderedQty ?? "", values?.receivedQty ?? "", values?.rejectedQty ?? "");
                return (
                  <tr key={line.id} className="border-b align-top last:border-0">
                    <Td className="pt-3.5 pl-4 tabular-nums">{index + 1}</Td>
                    <Td>
                      <LineInput control={control} index={index} field="itemCode" label="Item code" />
                    </Td>
                    <Td>
                      <LineInput control={control} index={index} field="description" label="Item description" />
                    </Td>
                    <Td>
                      <Controller
                        control={control}
                        name={`lines.${index}.departmentId`}
                        render={({ field }) => (
                          <NativeSelect {...field} aria-label={`Dept, line ${index + 1}`} className="w-full">
                            {options.departments.map((option) => (
                              <NativeSelectOption key={option.value} value={option.value}>
                                {option.label}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        )}
                      />
                    </Td>
                    <Td>
                      <LineInput control={control} index={index} field="unit" label="Unit" />
                    </Td>
                    <Td>
                      <LineInput control={control} index={index} field="orderedQty" label="Ordered" numeric />
                    </Td>
                    <Td>
                      <LineInput control={control} index={index} field="receivedQty" label="Received" numeric />
                    </Td>
                    <Computed value={quantities.short} warn />
                    <Computed value={quantities.excess} warn />
                    <Td>
                      <LineInput control={control} index={index} field="rejectedQty" label="Rejected" numeric />
                    </Td>
                    <Computed value={quantities.accepted} className="font-medium" />
                    <Td className="pr-4">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove line ${index + 1}`}
                        disabled={lines.fields.length === 1}
                        onClick={() => lines.remove(index)}
                      >
                        <Trash2 />
                      </Button>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {linesError?.message && (
          <p role="alert" className="px-4 py-3 text-sm text-destructive">
            {linesError.message}
          </p>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Remarks</CardTitle>
        </CardHeader>
        <CardContent>
          <TextField control={control} name="remarks" label="Remarks" multiline />
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />}
          {isSubmitting ? "Saving…" : "Save GRN"}
        </Button>
      </div>
    </form>
  );
}

function Th({ className, children }: { className?: string; children: React.ReactNode }) {
  return <th className={`px-2 py-2 font-medium ${className ?? ""}`}>{children}</th>;
}

function Td({ className, children }: { className?: string; children: React.ReactNode }) {
  return <td className={`px-2 py-2 ${className ?? ""}`}>{children}</td>;
}

function Computed({ value, warn, className }: { value: string; warn?: boolean; className?: string }) {
  const nonZero = Number(value) > 0;
  return (
    <Td
      className={`pt-3.5 text-right tabular-nums ${warn && nonZero ? "text-amber-700 dark:text-amber-400" : ""} ${!nonZero ? "text-muted-foreground" : ""} ${className ?? ""}`}
    >
      {formatQuantity(value)}
    </Td>
  );
}

type LineField = Exclude<keyof ManualGrnLineInput, "departmentId">;

function LineInput({
  control,
  index,
  field: key,
  label,
  numeric,
}: {
  control: Control<ManualGrnInput>;
  index: number;
  field: LineField;
  label: string;
  numeric?: boolean;
}) {
  const name = `lines.${index}.${key}` as const;
  const { errors } = useFormState({ control, name });
  const error = errors.lines?.[index]?.[key];
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <div className="flex flex-col gap-1">
          <Input
            {...field}
            aria-label={`${label}, line ${index + 1}`}
            inputMode={numeric ? "decimal" : undefined}
            autoComplete="off"
            aria-invalid={Boolean(error)}
            className={numeric ? "text-right tabular-nums" : undefined}
          />
          {error?.message && (
            <p role="alert" className="text-xs text-destructive">
              {error.message}
            </p>
          )}
        </div>
      )}
    />
  );
}
