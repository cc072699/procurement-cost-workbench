import { z } from 'zod';

// Keep the ERP value verbatim. A blank unit is valid: many auxiliary
// materials have no unit, but their monetary allocation is still reliable.
export const procurementUnitSchema = z.string().trim().max(20);

export const materialAllocationInputSchema = z.object({
  prepRecordId: z.string().trim().min(1).max(100),
  actualQuantity: z.number().positive().max(100_000_000),
});

export const purchaseMaterialInputSchema = z.object({
  allocations: z.array(materialAllocationInputSchema).min(1).max(30),
  purchaseQuantity: z.number().positive().max(100_000_000),
  purchaseUnit: procurementUnitSchema,
  lineAmount: z.number().positive().max(1_000_000_000),
  note: z.string().trim().max(500).optional().default(''),
});

export const purchaseSubmissionSchema = z.object({
  documentNumber: z.string().trim().min(1).max(120),
  supplier: z.string().trim().min(1).max(120),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '请选择采购日期'),
  materials: z.array(purchaseMaterialInputSchema).min(1).max(50),
});

export const paymentUpdateSchema = z.object({
  paidAmount: z.number().nonnegative().max(1_000_000_000),
  paymentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '请选择财务确认日期'),
  voucherUrls: z
    .array(z.string().url('付款凭证地址格式不正确'))
    .max(10)
    .optional(),
});

export type MaterialAllocationInput = z.infer<
  typeof materialAllocationInputSchema
>;
export type PurchaseMaterialInput = z.infer<
  typeof purchaseMaterialInputSchema
>;
export type PurchaseSubmission = z.infer<typeof purchaseSubmissionSchema>;
export type PaymentUpdate = z.infer<typeof paymentUpdateSchema>;

export interface OrderListItem {
  recordId: string;
  orderNo: string;
  styleName: string;
  totalCost: number;
  mainMaterialCost: number;
  auxiliaryCost: number;
  pendingCategoryCost: number;
  requiredQuantityText: string;
  purchasedQuantityText: string;
  completeness: string;
  paymentStatus: string;
}

export interface OrderDetail extends OrderListItem {
  purchaseDetails: string[];
  quantityNote: string;
}

export interface MaterialSearchItem {
  recordId: string;
  prepItem: string;
  materialName: string;
  color: string;
  specification: string;
  unit: string;
  requiredQuantity: number | null;
  category: string;
  orderNo: string;
  materialKey: string;
}

export interface PurchaseResult {
  documentId: string;
  documentNumber: string;
  totalAmount: number;
  materialLineCount: number;
  allocationCount: number;
  status: string;
}

export interface PurchaseSubmissionOutcome {
  purchase: PurchaseResult;
  receiptAttached: boolean;
  attachmentError: string;
}

export interface AttachmentReference {
  name: string;
  url: string;
  size: number;
  type: string;
}

export interface FinanceDocument {
  recordId: string;
  documentNumber: string;
  supplier: string;
  orderDate: number | null;
  documentAmount: number;
  detailTotal: number;
  materialOverview: string;
  ordersText: string;
  paidAmount: number | null;
  paymentDate: number | null;
  status: string;
  verification: string;
  receipts: AttachmentReference[];
}

export interface FinanceDocumentLine {
  purchaseRecordId: string;
  lineNumber: string;
  materialName: string;
  quantity: number;
  unit: string;
  amount: number;
  ordersText: string;
  verification: string;
  quantityNote: string;
}

export interface FinanceDocumentDetail extends FinanceDocument {
  lines: FinanceDocumentLine[];
}

export interface DashboardOrderSummary {
  orderNo: string;
  styleName: string;
  totalCost: number;
  mainMaterialCost: number;
  auxiliaryCost: number;
  pendingCategoryCost: number;
}

export interface DashboardSummary {
  orderCount: number;
  ordersWithCost: number;
  totalCost: number;
  mainMaterialCost: number;
  auxiliaryCost: number;
  pendingCategoryCost: number;
  topOrders: DashboardOrderSummary[];
}

export interface HealthResult {
  connected: boolean;
  checkedOrder: string;
  totalCost: number;
  baseUrl: string;
}
