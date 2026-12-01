import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GrnForm } from "@/components/grns/grn-form";
import { ManualGrnForm } from "@/components/grns/manual-grn-form";
import { PageHeader } from "@/components/page-header";
import { updateGrn, updateManualGrn } from "@/lib/actions/grns";
import { getGrn, getGrnOptions, getManualGrnOptions, getPurchaseOrderForGrn } from "@/lib/data/grns";
import { toIsoDate } from "@/lib/format";
import { requirePermission } from "@/lib/session";
import { projectName } from "@/lib/projects";

export const metadata: Metadata = { title: "Edit GRN" };

export default async function Page({ params }: PageProps<"/grn/[id]/edit">) {
  const { settings } = await requirePermission("grns:edit");
  const { id } = await params;
  const grn = await getGrn(id);
  if (!grn) notFound();

  if (!grn.purchaseOrderId) {
    const manualOptions = await getManualGrnOptions();
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={`Edit ${grn.number}`} description="Update the delivery details and received items." />
        <ManualGrnForm
          key={grn.updatedAt.getTime()}
          action={updateManualGrn.bind(null, grn.id)}
          options={manualOptions}
          number={grn.number}
          dateFormat={settings.dateFormat}
          cancelHref={`/grn/${grn.id}`}
          defaultValues={{
            receiptDate: toIsoDate(grn.receiptDate),
            poRef: grn.poRef ?? "",
            mrRef: grn.mrRef ?? "",
            projectId: grn.projectId,
            departmentId: grn.departmentId,
            supplierId: manualOptions.suppliers.find((option) => option.label === grn.supplierName)?.value ?? "",
            supplierName: grn.supplierName,
            supplierAddress: grn.supplierAddress ?? "",
            invoiceNo: grn.invoiceNo ?? "",
            deliveryNote: grn.deliveryNote,
            deliveredBy: grn.deliveredBy,
            remarks: grn.remarks ?? "",
            lines: grn.lines.map((line) => ({
              itemCode: line.itemCode ?? "",
              description: line.description,
              unit: line.unit,
              departmentId: line.departmentId,
              orderedQty: line.orderedQty.toString(),
              receivedQty: line.receivedQty.toString(),
              rejectedQty: line.rejectedQty.toString(),
            })),
          }}
        />
      </div>
    );
  }

  const options = await getGrnOptions();
  // Outstanding quantities exclude this GRN, so its own receipts can be re-entered.
  const source = await getPurchaseOrderForGrn(grn.purchaseOrderId, grn.id);
  if (!source) notFound();
  const saved = new Map(grn.lines.map((line) => [line.purchaseOrderLineId, line]));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Edit ${grn.number}`} description="Update the delivery details and received quantities." />
      <GrnForm
        // Remount when the GRN changed since this page was last shown.
        key={grn.updatedAt.getTime()}
        action={updateGrn.bind(null, grn.id)}
        departments={options.departments}
        sourceLines={source.lines}
        dateFormat={settings.dateFormat}
        cancelHref={`/grn/${grn.id}`}
        header={{
          number: grn.number,
          poNumber: source.number,
          mrNumber: source.materialRequest?.number ?? null,
          projectName: projectName(grn.project),
          projectCode: grn.project.code,
        }}
        defaultValues={{
          receiptDate: toIsoDate(grn.receiptDate),
          departmentId: grn.departmentId,
          supplierName: grn.supplierName,
          supplierAddress: grn.supplierAddress ?? "",
          invoiceNo: grn.invoiceNo ?? "",
          deliveryNote: grn.deliveryNote,
          deliveredBy: grn.deliveredBy,
          remarks: grn.remarks ?? "",
          lines: source.lines.map((line) => {
            const existing = saved.get(line.purchaseOrderLineId);
            return {
              purchaseOrderLineId: line.purchaseOrderLineId,
              itemCode: existing?.itemCode ?? "",
              departmentId: existing?.departmentId ?? grn.departmentId,
              receivedQty: existing?.receivedQty.toString() ?? "0",
              rejectedQty: existing?.rejectedQty.toString() ?? "0",
            };
          }),
        }}
      />
    </div>
  );
}
