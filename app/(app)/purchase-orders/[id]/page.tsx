import { ArrowLeft, FileText, PackageCheck, Pencil, Printer, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DeleteButton } from "@/components/master-data/delete-button";
import { UndoRevisionButton } from "@/components/purchase-orders/undo-revision-button";
import { StatusBadge } from "@/components/status/status-badge";
import { StatusMenu } from "@/components/status/status-menu";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  deletePurchaseOrderFromDetail,
  setPurchaseOrderStatus,
  undoPurchaseOrderRevision,
} from "@/lib/actions/purchase-orders";
import { listGrnsForPurchaseOrder } from "@/lib/data/grns";
import { getPurchaseOrderBalance, listPaymentRequestsForPurchaseOrder } from "@/lib/data/payment-requests";
import { getPurchaseOrder } from "@/lib/data/purchase-orders";
import { formatQuantity } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { GRN_STATUS_LABELS, RECEIVABLE_PO_STATUSES } from "@/lib/grn";
import {
  PAYABLE_PO_STATUSES,
  PAYMENT_REQUEST_STATUS_LABELS,
} from "@/lib/payment-request-options";
import { requirePermission } from "@/lib/session";
import {
  LOCKED_PURCHASE_ORDER_STATUSES,
  PURCHASE_ORDER_STATUSES,
  PURCHASE_ORDER_STATUS_LABELS,
  REVISABLE_PURCHASE_ORDER_STATUSES,
} from "@/lib/validation/purchase-order";
import { projectName } from "@/lib/projects";

export const metadata: Metadata = { title: "Purchase order" };

function Detail({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1 ${className ?? ""}`}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm wrap-break-word whitespace-pre-line">
        {value || <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

export default async function Page({ params }: PageProps<"/purchase-orders/[id]">) {
  const { can, formatDate } = await requirePermission("purchase_orders:view");
  const { id } = await params;
  const order = await getPurchaseOrder(id);
  if (!order) notFound();
  const [payments, balance, receipts] = await Promise.all([
    listPaymentRequestsForPurchaseOrder(order.id),
    getPurchaseOrderBalance(order.id),
    listGrnsForPurchaseOrder(order.id),
  ]);
  const canReceive =
    (RECEIVABLE_PO_STATUSES as readonly string[]).includes(order.status) && can("grns:create");
  const payable = (PAYABLE_PO_STATUSES as readonly string[]).includes(order.status);
  const canRequestPayment =
    payable && can("payment_requests:create") && balance !== null && Number(balance.remaining) > 0;
  const locked = LOCKED_PURCHASE_ORDER_STATUSES.includes(order.status);
  const revisable = REVISABLE_PURCHASE_ORDER_STATUSES.includes(order.status);
  const money = (value: { toString(): string }) => formatMoney(value, order.currency);

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/purchase-orders"
        className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 w-fit" })}
      >
        <ArrowLeft />
        Back to purchase orders
      </Link>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">{order.number}</h1>
            <StatusBadge status={order.status} label={PURCHASE_ORDER_STATUS_LABELS[order.status]} />
          </div>
          <p className="text-sm text-muted-foreground">
            {order.category.name} · Created by {order.createdBy.name} on {formatDate.dateTime(order.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/purchase-orders/${order.id}/pdf`}
            target="_blank"
            rel="noopener"
            className={buttonVariants({ variant: "outline" })}
          >
            <Printer />
            Print PDF
          </a>
          {can("purchase_orders:status") && (
            <StatusMenu
              status={order.status}
              statuses={PURCHASE_ORDER_STATUSES}
              labels={PURCHASE_ORDER_STATUS_LABELS}
              action={setPurchaseOrderStatus.bind(null, order.id)}
            />
          )}
          {canReceive && (
            <Link href={`/grn/new?po=${order.id}`} className={buttonVariants({ variant: "outline" })}>
              <PackageCheck />
              Create GRN
            </Link>
          )}
          {canRequestPayment && (
            <Link href={`/payment-requests/new?po=${order.id}`} className={buttonVariants()}>
              <Wallet />
              Create payment request
            </Link>
          )}
          {can("purchase_orders:edit") && (
            <Link href={`/purchase-orders/${order.id}/edit`} className={buttonVariants({ variant: "outline" })}>
              <Pencil />
              {revisable ? "Edit / Revise" : "Edit"}
            </Link>
          )}
          {can("purchase_orders:delete") && !locked && (
            <DeleteButton
              variant="button"
              entityLabel="purchase order"
              itemLabel={order.number}
              action={deletePurchaseOrderFromDetail.bind(null, order.id)}
              redirectTo="/purchase-orders"
            />
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Purchase order data</CardTitle>
            {locked && (
              <CardDescription>
                {PURCHASE_ORDER_STATUS_LABELS[order.status]} purchase orders cannot be deleted.
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Detail label="Order date" value={formatDate.calendarDate(order.orderDate)} />
              <Detail
                label="MR Number"
                value={
                  order.materialRequest &&
                  (can("material_requests:view") ? (
                    <Link
                      href={`/material-requests/${order.materialRequest.id}`}
                      className="font-mono font-medium underline-offset-4 hover:underline"
                    >
                      {order.materialRequest.number}
                    </Link>
                  ) : (
                    <span className="font-mono">{order.materialRequest.number}</span>
                  ))
                }
              />
              <Detail label="Ordered by (Department)" value={order.department.name} />
              <Detail label="Project name" value={projectName(order.project)} />
              <Detail label="Project code" value={order.project.code} />
              <Detail label="Subject" value={order.category.name} className="sm:col-span-2" />
              <Detail label="Deliver to" value={order.deliverTo} className="sm:col-span-2" />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>To (supplier)</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Detail label="Company name" value={order.supplierName} />
              <Detail label="VAT number" value={order.supplierVat} />
              <Detail label="Location" value={order.supplierAddress} className="sm:col-span-2" />
              <Detail label="Contact person" value={order.supplierContactName} />
              <Detail label="Contact number" value={order.supplierContactNumber} />
              <Detail label="Email" value={order.supplierEmail} />
              <Detail label="Tel" value={order.supplierTelephone} />
              <Detail label="Quotation reference" value={order.quotationRef} />
              <Detail
                label="Quotation date"
                value={order.quotationDate ? formatDate.calendarDate(order.quotationDate) : null}
              />
              <Detail label="Invoice No" value={order.invoiceNo} />
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 pb-0">
        <CardHeader className="border-b">
          <CardTitle>Items</CardTitle>
          <CardDescription>
            {order.lines.length} line{order.lines.length === 1 ? "" : "s"} · amounts in {order.currency}
          </CardDescription>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16 pl-4">Sr No</TableHead>
              <TableHead>Name</TableHead>
              <TableHead className="w-24">Unit</TableHead>
              <TableHead className="w-24 text-right">Quantity</TableHead>
              <TableHead className="w-32 text-right">Unit price</TableHead>
              <TableHead className="w-36 pr-4 text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell className="pl-4 tabular-nums">{line.lineNo}</TableCell>
                <TableCell className="whitespace-normal">{line.name}</TableCell>
                <TableCell>{line.unit}</TableCell>
                <TableCell className="text-right tabular-nums">{formatQuantity(line.quantity)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(line.unitPrice, order.currency, false)}</TableCell>
                <TableCell className="pr-4 text-right tabular-nums">{formatMoney(line.total, order.currency, false)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <dl className="ml-auto flex w-full max-w-sm flex-col gap-1.5 border-t p-4 text-sm tabular-nums">
          <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Discount</dt><dd>− {money(order.discount)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">VAT ({order.vatRate.toString()}%)</dt><dd>{money(order.vatAmount)}</dd></div>
          {!order.rounding.isZero() && (
            <div className="flex justify-between"><dt className="text-muted-foreground">Rounding</dt><dd>{money(order.rounding)}</dd></div>
          )}
          <div className="mt-1 flex justify-between border-t pt-2 text-base font-semibold"><dt>Grand total</dt><dd>{money(order.total)}</dd></div>
        </dl>
      </Card>

      {can("grns:view") && (
        <Card>
          <CardHeader>
            <CardTitle>Goods received notes</CardTitle>
            {!(RECEIVABLE_PO_STATUSES as readonly string[]).includes(order.status) && (
              <CardDescription>Goods can be received once the order is approved or issued.</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            {receipts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No goods received yet.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {receipts.map((receipt) => (
                  <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <Link href={`/grn/${receipt.id}`} className="font-mono text-sm font-medium underline-offset-4 hover:underline">
                      {receipt.number}
                    </Link>
                    <span className="text-sm text-muted-foreground">{formatDate.calendarDate(receipt.receiptDate)}</span>
                    <StatusBadge status={receipt.status} label={GRN_STATUS_LABELS[receipt.status]} />
                    <span className="text-sm text-muted-foreground">{receipt._count.lines} items</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {can("payment_requests:view") && balance && (
        <Card>
          <CardHeader>
            <CardTitle>Payment requests</CardTitle>
            <CardDescription>
              Total {money(balance.total)} · requested {money(balance.requested)} · remaining{" "}
              <span className="font-medium text-foreground">{money(balance.remaining)}</span>
              {!payable && " · payment requests can be raised once the order is approved"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No payment requests yet.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {payments.map((payment) => (
                  <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <Link href={`/payment-requests/${payment.id}`} className="font-mono text-sm font-medium underline-offset-4 hover:underline">
                      {payment.number}
                    </Link>
                    <span className="text-sm text-muted-foreground">{formatDate.calendarDate(payment.requestDate)}</span>
                    <StatusBadge status={payment.status} label={PAYMENT_REQUEST_STATUS_LABELS[payment.status]} />
                    <span className="text-sm tabular-nums">{money(payment.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {order.revisions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Revisions</CardTitle>
            <CardDescription>
              Current version: <span className="font-mono">{order.number}</span>. Earlier versions are kept exactly as
              they were issued.
            </CardDescription>
            {can("purchase_orders:edit") && order.revisions[0] && (
              <CardAction>
                <UndoRevisionButton
                  currentNumber={order.number}
                  previousNumber={order.revisions[0].number}
                  action={undoPurchaseOrderRevision.bind(null, order.id)}
                />
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {order.revisions.map((revision) => (
                <li key={revision.revision} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono text-sm font-medium">{revision.number}</span>
                    <span className="text-xs text-muted-foreground">
                      Revised by {revision.revisedBy.name} on {formatDate.dateTime(revision.revisedAt)}
                      {revision.reason && ` · ${revision.reason}`}
                    </span>
                  </div>
                  <a
                    href={`/purchase-orders/${order.id}/pdf?revision=${revision.revision}`}
                    target="_blank"
                    rel="noopener"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <FileText />
                    PDF
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Terms & Conditions</CardTitle>
        </CardHeader>
        <CardContent>
          {order.terms ? (
            <p className="text-sm whitespace-pre-line">{order.terms}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No terms on this order.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notes</CardTitle>
          <CardDescription>Internal only, not printed on the PDF.</CardDescription>
        </CardHeader>
        <CardContent>
          {order.notes ? (
            <p className="text-sm whitespace-pre-line">{order.notes}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No notes on this order.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
