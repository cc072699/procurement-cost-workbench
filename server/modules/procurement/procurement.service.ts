import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CapabilityService } from '@lark-apaas/fullstack-nestjs-core';
import type {
  AttachmentReference,
  DashboardOrderSummary,
  DashboardSummary,
  FinanceDocument,
  FinanceDocumentDetail,
  FinanceDocumentLine,
  HealthResult,
  MaterialSearchItem,
  OrderDetail,
  OrderListItem,
  PaymentUpdate,
  PurchaseResult,
  PurchaseSubmission,
} from '@shared/procurement.interface';

const CAPABILITY = {
  orders: 'procurement_orders',
  prep: 'procurement_prep',
  header: 'procurement_header',
  purchase: 'procurement_purchase',
  alloc: 'procurement_alloc',
} as const;

const BASE_URL =
  'https://icnokrxuxiqu.feishu.cn/base/NdD9bgR5RagNars9q7hcB3pRnkb';
const EPSILON = 0.0001;

type UnknownRecord = Record<string, unknown>;
type RawRow = { id: string; record: UnknownRecord };

function objectValue(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null
    ? (value as UnknownRecord)
    : null;
}

function stringValue(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(stringValue).filter(Boolean).join('、');
  }
  const object = objectValue(value);
  if (!object) return '';
  if (typeof object.text === 'string') return object.text;
  if ('value' in object) return stringValue(object.value);
  if (typeof object.name === 'string') return object.name;
  return '';
}

function firstString(value: unknown): string {
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = stringValue(item);
      if (text) return text;
    }
    return '';
  }
  return stringValue(value);
}

function numberValue(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, ''));
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const parsed = numberValue(item, Number.NaN);
      if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
  }
  const object = objectValue(value);
  if (object && typeof object.text === 'string') {
    const parsed = Number(object.text.replace(/,/g, ''));
    if (Number.isFinite(parsed)) return parsed;
  }
  if (object && 'value' in object) return numberValue(object.value, fallback);
  return fallback;
}

function linesValue(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        const object = objectValue(item);
        if (object && typeof object.text === 'string') return object.text;
        return stringValue(item);
      })
      .filter(Boolean)
      .join('\n');
  }
  const object = objectValue(value);
  if (object) {
    if (typeof object.text === 'string') return object.text;
    if ('value' in object) return linesValue(object.value);
  }
  return stringValue(value);
}

function nullableNumber(value: unknown): number | null {
  const text = stringValue(value);
  if (value == null || text === '') return null;
  const parsed = numberValue(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : null;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

function dateTimestamp(value: string): number {
  return new Date(`${value}T00:00:00+08:00`).getTime();
}

function cloneRecords(value: unknown): RawRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = objectValue(item);
    const record = row ? objectValue(row.record) : null;
    if (!row || !record || typeof row.id !== 'string') return [];
    return [{ id: row.id, record }];
  });
}

function attachmentReferences(value: unknown): AttachmentReference[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const attachment = objectValue(item);
    if (!attachment) return [];
    const name = stringValue(attachment.name).trim();
    const url =
      stringValue(attachment.tmpUrl).trim() ||
      stringValue(attachment.url).trim();
    if (!name || !url) return [];
    return [
      {
        name,
        url,
        size: numberValue(attachment.size),
        type: stringValue(attachment.type),
      },
    ];
  });
}

function linkedRecordIds(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (typeof item === 'string' && item.trim()) return [item.trim()];
      const link = objectValue(item);
      const id = link ? stringValue(link.id).trim() : '';
      return id ? [id] : [];
    });
  }
  const link = objectValue(value);
  const ids =
    link && Array.isArray(link.link_record_ids)
      ? link.link_record_ids
          .map((id) => stringValue(id).trim())
          .filter(Boolean)
      : [];
  return ids;
}

@Injectable()
export class ProcurementService {
  private readonly logger = new Logger(ProcurementService.name);

  constructor(
    @Inject(CapabilityService)
    private readonly capabilityService: CapabilityService,
  ) {}

  async health(): Promise<HealthResult> {
    const orders = await this.searchOrders('', 1);
    const sample = orders[0];
    return {
      connected: true,
      checkedOrder: sample?.orderNo ?? '',
      totalCost: sample?.totalCost ?? 0,
      baseUrl: BASE_URL,
    };
  }

  async listOrders(query = '', limit = 30): Promise<OrderListItem[]> {
    return this.searchOrders(query, limit);
  }

  async dashboard(): Promise<DashboardSummary> {
    const rows = await this.aggregateOrders();
    const topOrders: DashboardOrderSummary[] = [...rows]
      .sort((left, right) => right.totalCost - left.totalCost)
      .slice(0, 8);
    return {
      orderCount: rows.length,
      ordersWithCost: rows.filter((row) => row.totalCost > EPSILON).length,
      totalCost: round4(
        rows.reduce((sum, row) => sum + row.totalCost, 0),
      ),
      mainMaterialCost: round4(
        rows.reduce((sum, row) => sum + row.mainMaterialCost, 0),
      ),
      auxiliaryCost: round4(
        rows.reduce((sum, row) => sum + row.auxiliaryCost, 0),
      ),
      pendingCategoryCost: round4(
        rows.reduce((sum, row) => sum + row.pendingCategoryCost, 0),
      ),
      topOrders,
    };
  }

  async getOrder(orderNo: string): Promise<OrderDetail> {
    const rows = await this.searchRecords(CAPABILITY.orders, {
      pageSize: 5,
      fieldNames: this.orderFieldNames(),
      filter: {
        conjunction: 'and',
        conditions: [
          {
            fieldName: 'ERP订单号',
            operator: 'is',
            value: [orderNo.trim()],
          },
        ],
      },
    });
    const row = rows.find(
      (item) => this.text(item.record['ERP订单号']) === orderNo.trim(),
    );
    if (!row) throw new NotFoundException(`没有找到订单 ${orderNo}`);
    return this.mapOrder(row);
  }

  async searchMaterials(
    query = '',
    limit = 40,
  ): Promise<MaterialSearchItem[]> {
    const normalized = query.trim();
    const rows = await this.searchRecords(CAPABILITY.prep, {
      pageSize: Math.min(Math.max(limit, 1), 100),
      fieldNames: this.prepFieldNames(),
      ...(normalized
        ? {
            filter: {
              conjunction: 'or',
              conditions: [
                {
                  fieldName: '备料项',
                  operator: 'contains',
                  value: [normalized],
                },
                {
                  fieldName: '物料名称',
                  operator: 'contains',
                  value: [normalized],
                },
                {
                  fieldName: '颜色',
                  operator: 'contains',
                  value: [normalized],
                },
              ],
            },
          }
        : {}),
    });
    return rows.map((row) => {
      const requiredQuantity = nullableNumber(row.record['参考需求量']);
      return {
        recordId: row.id,
        prepItem: this.text(row.record['备料项']),
        materialName: this.text(row.record['物料名称']) || '未命名物料',
        color: this.text(row.record['颜色']),
        specification: this.text(row.record['采购规格']),
        unit: this.text(row.record['标准单位']).toUpperCase(),
        requiredQuantity,
        category: firstString(row.record['费用类别']) || '待分类',
        orderNo:
          this.text(row.record['订单号']) ||
          this.extractLeadingOrder(this.text(row.record['备料项'])),
        materialKey:
          this.text(row.record['物料核对键']) ||
          [
            this.text(row.record['物料名称']),
            this.text(row.record['颜色']),
            this.text(row.record['采购规格']),
          ].join('|'),
      };
    });
  }

  async listDocuments(query = '', limit = 60): Promise<FinanceDocument[]> {
    const normalized = query.trim();
    const rows = await this.searchRecords(CAPABILITY.header, {
      pageSize: Math.min(Math.max(limit, 1), 100),
      fieldNames: this.headerFieldNames(),
      sort: [{ fieldName: '下单日期', desc: true }],
      ...(normalized
        ? {
            filter: {
              conjunction: 'or',
              conditions: [
                {
                  fieldName: '单据号',
                  operator: 'contains',
                  value: [normalized],
                },
                {
                  fieldName: '供应商',
                  operator: 'contains',
                  value: [normalized],
                },
              ],
            },
          }
        : {}),
    });
    return rows
      .filter(
        (row) =>
          Boolean(this.text(row.record['单据号']).trim()) &&
          Boolean(this.text(row.record['供应商']).trim()),
      )
      .map((row) => this.mapHeader(row));
  }

  async getDocument(recordId: string): Promise<FinanceDocumentDetail> {
    const existing = await this.getRawRecord(CAPABILITY.header, recordId);
    if (!existing) throw new NotFoundException('采购单据不存在或已被删除');

    const header = this.mapHeader({ id: recordId, record: existing });
    const lineIds = linkedRecordIds(existing['采购明细']);
    const lineRows = await Promise.all(
      lineIds.map((id) => this.getRawRecord(CAPABILITY.purchase, id)),
    );
    const lines: FinanceDocumentLine[] = lineRows.flatMap((row, index) => {
      if (!row) return [];
      return [
        {
          purchaseRecordId: lineIds[index],
          lineNumber: this.text(row['采购记录']),
          materialName: this.text(row['采购物料']) || '物料待核对',
          quantity: numberValue(row['采购数']),
          unit: this.text(row['采购单位']).toUpperCase(),
          amount: numberValue(row['采购金额']),
          ordersText: this.text(row['明细已归属订单']),
          verification: this.text(row['采购单据校验']),
          quantityNote: this.text(row['数量结转提示']),
        },
      ];
    });
    return { ...header, lines };
  }

  async updatePayment(
    recordId: string,
    payment: PaymentUpdate,
  ): Promise<FinanceDocument> {
    const existing = await this.getRawRecord(CAPABILITY.header, recordId);
    if (!existing) throw new NotFoundException('采购单据不存在或已被删除');
    const documentAmount = numberValue(existing['单据确认金额']);
    if (payment.paidAmount > documentAmount + EPSILON) {
      throw new BadRequestException('累计实付不能大于单据确认金额');
    }
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await this.call(CAPABILITY.header, 'batchUpdateRecords', {
          records: [
            {
              id: recordId,
              record: {
                累计实付: payment.paidAmount,
                财务确认日期: dateTimestamp(payment.paymentDate),
                ...(payment.voucherUrls?.length
                  ? { 付款凭证: payment.voucherUrls }
                  : {}),
              },
            },
          ],
        });
        lastError = null;
        break;
      } catch (error: unknown) {
        lastError = error;
        if (
          attempt === 2 ||
          !this.isRetryableNetworkError(this.errorText(error))
        ) {
          throw error;
        }
        await this.sleep(1_000 * (attempt + 1));
      }
    }
    if (lastError) throw lastError;
    await this.sleep(500);
    const updated = await this.getRawRecord(CAPABILITY.header, recordId);
    if (!updated) throw new NotFoundException('更新后未读到采购单据');
    return this.mapHeader({ id: recordId, record: updated });
  }

  async submitPurchase(
    submission: PurchaseSubmission,
  ): Promise<PurchaseResult> {
    const duplicate = await this.searchRecords(CAPABILITY.header, {
      pageSize: 5,
      fieldNames: ['单据号', '供应商'],
      filter: {
        conjunction: 'and',
        conditions: [
          {
            fieldName: '单据号',
            operator: 'is',
            value: [submission.documentNumber],
          },
          {
            fieldName: '供应商',
            operator: 'is',
            value: [submission.supplier],
          },
        ],
      },
    });
    if (duplicate.length > 0) {
      throw new ConflictException(
        `供应商“${submission.supplier}”的单据号 ${submission.documentNumber} 已登记，请勿重复提交`,
      );
    }

    const materialRows = await this.validateMaterialRows(submission);
    const totalAmount = round4(
      materialRows.reduce((sum, row) => sum + row.lineAmount, 0),
    );
    if (totalAmount <= 0) throw new BadRequestException('单据金额必须大于 0');

    const orderBaselines = new Map<
      string,
      { recordId: string; totalCost: number }
    >();
    for (const orderNo of new Set(
      materialRows.flatMap((row) =>
        row.allocations.map((allocation) => allocation.orderNo),
      ),
    )) {
      const order = await this.getOrder(orderNo);
      orderBaselines.set(orderNo, {
        recordId: order.recordId,
        totalCost: order.totalCost,
      });
    }

    let headerId = '';
    const purchaseIds: string[] = [];
    const allocationIds: string[] = [];
    try {
      const headerResult = await this.call<{
        records?: Array<{ id?: unknown }>;
      }>(CAPABILITY.header, 'batchAddRecords', {
        records: [
          {
            record: {
              单据号: submission.documentNumber,
              供应商: submission.supplier,
              下单日期: dateTimestamp(submission.orderDate),
              币种: 'CNY',
              单据确认金额: totalAmount,
              单据已核对: true,
            },
          },
        ],
      });
      headerId = this.firstCreatedId(headerResult, '采购单据');

      const purchaseRecords = materialRows.map((row) => ({
        record: {
          所属采购单: [headerId],
          选采购物料: [row.representativePrepId],
          填写采购数: row.purchaseQuantity,
          填写单位: row.purchaseUnit,
          填写采购金额: row.lineAmount,
          数量结转方式: '整单金额全部结转',
          备注:
            row.note ||
            `米搭登记：${row.allocations
              .map(
                (allocation) =>
                  `${allocation.orderNo}用${allocation.actualQuantity}${row.purchaseUnit}`,
              )
              .join('；')}`,
        },
      }));
      const purchaseResult = await this.call<{
        records?: Array<{ id?: unknown }>;
      }>(CAPABILITY.purchase, 'batchAddRecords', {
        records: purchaseRecords,
      });
      purchaseIds.push(...this.createdIds(purchaseResult, '采购明细'));

      const allocationRecords = [];
      for (let rowIndex = 0; rowIndex < materialRows.length; rowIndex += 1) {
        const row = materialRows[rowIndex];
        const purchaseId = purchaseIds[rowIndex];
        const shares = this.allocateAmount(
          row.lineAmount,
          row.allocations.map((item) => item.actualQuantity),
        );
        for (
          let allocationIndex = 0;
          allocationIndex < row.allocations.length;
          allocationIndex += 1
        ) {
          const allocation = row.allocations[allocationIndex];
          const order = orderBaselines.get(allocation.orderNo);
          if (!order) throw new BadRequestException('订单归属未解析');
          allocationRecords.push({
            record: {
              对应备料: [allocation.prepRecordId],
              所属订单: [order.recordId],
              关联采购: [purchaseId],
              金额方式: '手工分摊',
              手工分摊金额: shares[allocationIndex],
              手工归属采购量: allocation.actualQuantity,
              分摊依据: this.allocationBasis(row),
              分摊已确认: true,
            },
          });
        }
      }
      const allocationResult = await this.call<{
        records?: Array<{ id?: unknown }>;
      }>(CAPABILITY.alloc, 'batchAddRecords', {
        records: allocationRecords,
      });
      allocationIds.push(...this.createdIds(allocationResult, '订单费用归集'));
      if (allocationIds.length !== allocationRecords.length) {
        throw new ServiceUnavailableException(
          '订单费用归集写入数量与提交内容不一致',
        );
      }

      const expectedByOrder = new Map<string, number>();
      for (const row of materialRows) {
        const shares = this.allocateAmount(
          row.lineAmount,
          row.allocations.map((item) => item.actualQuantity),
        );
        row.allocations.forEach((allocation, index) => {
          expectedByOrder.set(
            allocation.orderNo,
            round4(
              (expectedByOrder.get(allocation.orderNo) ?? 0) + shares[index],
            ),
          );
        });
      }

      await this.waitForPosting(
        headerId,
        purchaseIds,
        allocationIds,
        orderBaselines,
        expectedByOrder,
      );
      const header = await this.getRawRecord(CAPABILITY.header, headerId);
      return {
        documentId: headerId,
        documentNumber: submission.documentNumber,
        totalAmount,
        materialLineCount: materialRows.length,
        allocationCount: allocationIds.length,
        status: header ? this.text(header['单据金额校验']) : '已提交',
      };
    } catch (error: unknown) {
      await this.rollback(headerId, purchaseIds, allocationIds);
      throw error;
    }
  }

  private async validateMaterialRows(submission: PurchaseSubmission) {
    const seenPreps = new Set<string>();
    const rows = [];
    for (const material of submission.materials) {
      if (material.allocations.length === 0) {
        throw new BadRequestException('每种物料至少要选择一个订单');
      }
      const prepRows = [];
      for (const allocation of material.allocations) {
        if (seenPreps.has(allocation.prepRecordId)) {
          throw new BadRequestException(
            '同一备料记录只能出现一次，请把同物料的订单放在同一行',
          );
        }
        seenPreps.add(allocation.prepRecordId);
        const record = await this.getRawRecord(
          CAPABILITY.prep,
          allocation.prepRecordId,
        );
        if (!record) {
          throw new BadRequestException('所选备料不存在或已被删除');
        }
        const unit = this.text(record['标准单位']).toUpperCase();
        const purchaseUnit = material.purchaseUnit.trim().toUpperCase();
        if (unit && purchaseUnit && unit !== purchaseUnit) {
          throw new BadRequestException('采购单位必须与备料标准单位一致');
        }
        const materialKey =
          this.text(record['物料核对键']) ||
          [
            this.text(record['物料名称']),
            this.text(record['颜色']),
            this.text(record['采购规格']),
          ].join('|');
        const orderNo =
          this.text(record['订单号']) ||
          this.extractLeadingOrder(this.text(record['备料项']));
        if (!orderNo) {
          throw new BadRequestException('所选备料没有关联订单');
        }
        prepRows.push({
          prepRecordId: allocation.prepRecordId,
          actualQuantity: round4(allocation.actualQuantity),
          materialKey,
          unit: purchaseUnit,
          orderNo,
          materialName: this.text(record['物料名称']) || '未命名物料',
          color: this.text(record['颜色']),
          specification: this.text(record['采购规格']),
        });
      }
      const materialKeys = new Set(prepRows.map((row) => row.materialKey));
      if (materialKeys.size !== 1) {
        throw new BadRequestException(
          '同一采购行的物料、颜色和规格必须一致，不同物料请分行登记',
        );
      }
      const usageTotal = round4(
        prepRows.reduce((sum, row) => sum + row.actualQuantity, 0),
      );
      if (usageTotal > material.purchaseQuantity + EPSILON) {
        throw new BadRequestException(
          `订单实际用量合计 ${usageTotal}${material.purchaseUnit}，不能大于采购数量 ${material.purchaseQuantity}${material.purchaseUnit}`,
        );
      }
      rows.push({
        ...material,
        lineAmount: round4(material.lineAmount),
        purchaseQuantity: round4(material.purchaseQuantity),
        representativePrepId: prepRows[0].prepRecordId,
        allocations: prepRows,
      });
    }
    return rows;
  }

  private allocationBasis(row: {
    purchaseQuantity: number;
    purchaseUnit: string;
    allocations: Array<{ orderNo: string; actualQuantity: number }>;
  }): string {
    const usage = round4(
      row.allocations.reduce((sum, item) => sum + item.actualQuantity, 0),
    );
    const method = `按订单实际用量 ${row.allocations
      .map((item) => `${item.orderNo}:${item.actualQuantity}${row.purchaseUnit}`)
      .join(' / ')} 分摊`;
    if (Math.abs(row.purchaseQuantity - usage) > EPSILON) {
      return `${method}；采购${row.purchaseQuantity}${row.purchaseUnit}，订单实际合计${usage}${row.purchaseUnit}，差额按整单金额全部结转`;
    }
    return method;
  }

  private allocateAmount(total: number, quantities: number[]): number[] {
    const usage = quantities.reduce((sum, quantity) => sum + quantity, 0);
    if (usage <= 0) throw new BadRequestException('订单实际用量必须大于 0');
    const result: number[] = [];
    let allocated = 0;
    for (let index = 0; index < quantities.length; index += 1) {
      if (index === quantities.length - 1) {
        result.push(round4(total - allocated));
        break;
      }
      const share = round4((total * quantities[index]) / usage);
      result.push(share);
      allocated = round4(allocated + share);
    }
    return result;
  }

  private async waitForPosting(
    headerId: string,
    purchaseIds: string[],
    allocationIds: string[],
    baselines: Map<string, { recordId: string; totalCost: number }>,
    expectedByOrder: Map<string, number>,
  ): Promise<void> {
    let latest = '';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const header = await this.getRawRecord(CAPABILITY.header, headerId);
      const headerCheck = header ? this.text(header['单据金额校验']) : '';
      const purchaseChecks = await Promise.all(
        purchaseIds.map(async (id) => {
          const row = await this.getRawRecord(CAPABILITY.purchase, id);
          return row ? this.text(row['采购单据校验']) : '';
        }),
      );
      const allocationChecks = await Promise.all(
        allocationIds.map(async (id) => {
          const row = await this.getRawRecord(CAPABILITY.alloc, id);
          return row ? this.text(row['联动校验']) : '';
        }),
      );
      const orderChecks = await Promise.all(
        [...baselines.entries()].map(async ([orderNo, baseline]) => {
          const order = await this.getRawRecord(
            CAPABILITY.orders,
            baseline.recordId,
          );
          const actual = numberValue(order?.['已归集采购花费']);
          const expected =
            baseline.totalCost + (expectedByOrder.get(orderNo) ?? 0);
          return Math.abs(round4(actual - expected)) <= EPSILON;
        }),
      );
      latest = `${headerCheck}/${purchaseChecks.join(',')}/${allocationChecks.join(',')}`;
      if (
        headerCheck === '通过' &&
        purchaseChecks.every((status) => status === '通过') &&
        allocationChecks.every((status) => status === '通过') &&
        orderChecks.every(Boolean)
      ) {
        return;
      }
      await this.sleep(500);
    }
    throw new ServiceUnavailableException(
      `数据已写入，但多维表格联动校验未在预期时间内完成（${latest}）`,
    );
  }

  private async rollback(
    headerId: string,
    purchaseIds: string[],
    allocationIds: string[],
  ): Promise<void> {
    for (const [capability, ids] of [
      [CAPABILITY.alloc, allocationIds],
      [CAPABILITY.purchase, purchaseIds],
      [CAPABILITY.header, headerId ? [headerId] : []],
    ] as const) {
      if (ids.length === 0) continue;
      try {
        await this.call(capability, 'deleteRecords', { recordIDs: ids });
      } catch (error: unknown) {
        this.logger.error(
          `回滚 ${capability} 失败：${this.errorText(error)}`,
        );
      }
    }
  }

  private async searchOrders(
    query: string,
    limit: number,
  ): Promise<OrderListItem[]> {
    const normalized = query.trim();
    const rows = await this.searchRecords(CAPABILITY.orders, {
      pageSize: Math.min(Math.max(limit, 1), 100),
      fieldNames: this.orderFieldNames(),
      ...(normalized
        ? {
            filter: {
              conjunction: 'or',
              conditions: [
                {
                  fieldName: 'ERP订单号',
                  operator: 'contains',
                  value: [normalized],
                },
                {
                  fieldName: '款式名称',
                  operator: 'contains',
                  value: [normalized],
                },
              ],
            },
          }
        : {}),
    });
    return rows.map((row) => this.mapOrder(row));
  }

  private mapOrder(row: RawRow): OrderDetail {
    const detailText = linesValue(row.record['本单采购明细']);
    return {
      recordId: row.id,
      orderNo: this.text(row.record['ERP订单号']),
      styleName: this.text(row.record['款式名称']) || '未命名款式',
      totalCost: numberValue(row.record['已归集采购花费']),
      mainMaterialCost: numberValue(row.record['主料花费']),
      auxiliaryCost: numberValue(row.record['辅料花费']),
      pendingCategoryCost: numberValue(row.record['待分类花费']),
      requiredQuantityText: this.text(row.record['备料需求用量']),
      purchasedQuantityText: this.text(row.record['已登记采购用量']),
      completeness: this.text(row.record['完整性提示']),
      paymentStatus: this.text(row.record['财务实付提示']),
      purchaseDetails: detailText
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean),
      quantityNote:
        this.text(row.record['用量说明']) ||
        '采购数量不是生产实际耗用，不同单位不混合相加。',
    };
  }

  private mapHeader(row: RawRow): FinanceDocument {
    return {
      recordId: row.id,
      documentNumber: this.text(row.record['单据号']),
      supplier: this.text(row.record['供应商']),
      orderDate: nullableNumber(row.record['下单日期']),
      documentAmount: numberValue(row.record['单据确认金额']),
      detailTotal: numberValue(row.record['采购明细合计']),
      materialOverview: this.text(row.record['物料概览']),
      ordersText: this.text(row.record['已归入订单']),
      paidAmount: nullableNumber(row.record['累计实付']),
      paymentDate: nullableNumber(row.record['财务确认日期']),
      status: this.text(row.record['实付状态']) || '待财务登记',
      verification: this.text(row.record['单据金额校验']) || '',
      receipts: attachmentReferences(row.record['采购凭证']),
    };
  }

  private orderFieldNames(): string[] {
    return [
      'ERP订单号',
      '款式名称',
      '已归集采购花费',
      '主料花费',
      '辅料花费',
      '待分类花费',
      '备料需求用量',
      '已登记采购用量',
      '完整性提示',
      '财务实付提示',
      '本单采购明细',
      '用量说明',
    ];
  }

  private prepFieldNames(): string[] {
    return [
      '备料项',
      '物料名称',
      '颜色',
      '采购规格',
      '标准单位',
      '参考需求量',
      '费用类别',
      '订单号',
      '物料核对键',
    ];
  }

  private headerFieldNames(): string[] {
    return [
      '单据号',
      '供应商',
      '下单日期',
      '单据确认金额',
      '采购明细合计',
      '物料概览',
      '已归入订单',
      '累计实付',
      '财务确认日期',
      '实付状态',
      '单据金额校验',
      '采购凭证',
    ];
  }

  private async aggregateOrders(): Promise<DashboardOrderSummary[]> {
    const rows: DashboardOrderSummary[] = [];
    const seenTokens = new Set<string>();
    let pageToken = '';
    do {
      const result = await this.call<{
        result?: unknown;
        hasMore?: unknown;
        pageToken?: unknown;
      }>(CAPABILITY.orders, 'aggregateQuery', {
        ...(pageToken ? { pageToken } : {}),
        dimensions: ['ERP订单号', '款式名称'],
        measures: [
          {
            fieldName: '已归集采购花费',
            aggregation: 'sum',
            alias: 'total_cost',
          },
          {
            fieldName: '主料花费',
            aggregation: 'sum',
            alias: 'main_cost',
          },
          {
            fieldName: '辅料花费',
            aggregation: 'sum',
            alias: 'auxiliary_cost',
          },
          {
            fieldName: '待分类花费',
            aggregation: 'sum',
            alias: 'pending_category_cost',
          },
        ],
        pageSize: 500,
      });
      if (!Array.isArray(result.result)) {
        throw new ServiceUnavailableException(
          '多维表格读取失败：看板汇总未返回结果',
        );
      }
      for (const item of result.result) {
        const row = objectValue(item);
        if (!row) continue;
        const orderNo = this.aggregateText(row, 'ERP订单号');
        if (!orderNo) continue;
        rows.push({
          orderNo,
          styleName:
            this.aggregateText(row, '款式名称') || '未命名款式',
          totalCost: round4(this.aggregateNumber(row, 'total_cost')),
          mainMaterialCost: round4(
            this.aggregateNumber(row, 'main_cost'),
          ),
          auxiliaryCost: round4(
            this.aggregateNumber(row, 'auxiliary_cost'),
          ),
          pendingCategoryCost: round4(
            this.aggregateNumber(row, 'pending_category_cost'),
          ),
        });
      }
      const nextToken = stringValue(result.pageToken);
      if (result.hasMore !== true || !nextToken) break;
      if (seenTokens.has(nextToken)) {
        throw new ServiceUnavailableException(
          '多维表格看板分页异常，请稍后刷新重试',
        );
      }
      seenTokens.add(nextToken);
      pageToken = nextToken;
    } while (pageToken);
    return rows;
  }

  private aggregateText(
    row: UnknownRecord,
    fieldName: string,
  ): string {
    const aggregate = objectValue(row[fieldName]);
    return firstString(aggregate?.value).trim();
  }

  private aggregateNumber(
    row: UnknownRecord,
    fieldName: string,
  ): number {
    const aggregate = objectValue(row[fieldName]);
    return numberValue(aggregate?.value);
  }

  private extractLeadingOrder(prepItem: string): string {
    return prepItem.split('｜')[0]?.trim() ?? '';
  }

  private text(value: unknown): string {
    return stringValue(value);
  }

  private firstCreatedId(
    result: { records?: Array<{ id?: unknown }> },
    label: string,
  ): string {
    const id = result.records?.[0]?.id;
    if (typeof id !== 'string' || !id) {
      throw new ServiceUnavailableException(`${label}写入后未返回记录 ID`);
    }
    return id;
  }

  private createdIds(
    result: { records?: Array<{ id?: unknown }> },
    label: string,
  ): string[] {
    const ids = result.records
      ?.map((record) => record.id)
      .filter((id): id is string => typeof id === 'string' && Boolean(id));
    if (!ids || ids.length === 0) {
      throw new ServiceUnavailableException(`${label}写入后未返回记录 ID`);
    }
    return ids;
  }

  private async getRawRecord(
    capability: string,
    recordId: string,
  ): Promise<UnknownRecord | null> {
    const result = await this.call<{
      id?: unknown;
      record?: unknown;
      records?: unknown;
    }>(capability, 'getRecord', { recordID: recordId });
    const record = objectValue(result.record);
    if (record) return record;
    const rows = cloneRecords(result.records);
    return rows[0]?.record ?? null;
  }

  private async searchRecords(
    capability: string,
    input: UnknownRecord,
  ): Promise<RawRow[]> {
    const result = await this.call<{
      records?: unknown;
      total?: unknown;
    }>(capability, 'searchRecords', input);
    if (!Array.isArray(result.records)) {
      throw new ServiceUnavailableException(
        '多维表格读取失败：未返回记录列表',
      );
    }
    return cloneRecords(result.records);
  }

  private async call<T>(
    capability: string,
    action: string,
    input: UnknownRecord,
  ): Promise<T> {
    try {
      const output: unknown = await this.capabilityService
        .load(capability)
        .call(action, input);
      const direct = objectValue(output);
      const data = direct ? objectValue(direct.data) : null;
      return (data && !('records' in direct!) ? data : direct) as T;
    } catch (error: unknown) {
      if (
        error instanceof BadRequestException ||
        error instanceof ConflictException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      const message = this.errorText(error);
      this.logger.error(
        `多维表格能力调用失败 capability=${capability} action=${action} inputKeys=${Object.keys(input).join(',')} error=${message}`,
      );
      if (this.isRetryableNetworkError(message)) {
        const isWrite = !['searchRecords', 'getRecord'].includes(action);
        throw new ServiceUnavailableException(
          isWrite
            ? '飞书数据接口连接超时，本次写入结果未确认。请再次提交；同一供应商和单据号不会被重复登记。'
            : '飞书数据接口连接超时，请稍后刷新重试。',
        );
      }
      throw new ServiceUnavailableException(
        `多维表格操作失败：${message || '请稍后重试'}`,
      );
    }
  }

  private errorText(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === 'string') return error;
    const object = objectValue(error);
    return object ? stringValue(object.message) || JSON.stringify(object) : '';
  }

  private isRetryableNetworkError(message: string): boolean {
    const normalized = message.toLowerCase();
    return (
      normalized.includes('fetch failed') ||
      normalized.includes('connect timeout') ||
      normalized.includes('timeout') ||
      normalized.includes('econnreset') ||
      normalized.includes('socket hang up')
    );
  }

  private sleep(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }
}
