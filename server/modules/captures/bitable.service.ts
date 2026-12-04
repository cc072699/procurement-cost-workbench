import { Injectable, Logger } from '@nestjs/common';
import {
  CUSTOMER_PRIORITY_LABELS,
  CUSTOMER_STAGE_LABELS,
  QUOTE_RECORD_STATUS_LABELS,
  type CustomerRecord,
  type HistoricalQuote,
  type WorkspaceState,
} from '@shared/api.interface';

const FEISHU_HOST = process.env.FEISHU_BASE_REGION === 'lark'
  ? 'https://open.larksuite.com'
  : 'https://open.feishu.cn';

const CUSTOMER_TABLE_FIELDS = {
  code: '客户编号',
  name: '客户名称',
  company: '公司/品牌',
  country: '国家/地区',
  contact: '联系方式',
  category: '询盘品类',
  spec: '规格要求',
  qty: '意向数量',
  price: '目标价',
  tradeTerm: '贸易条款',
  stage: '跟进阶段',
  priority: '优先级',
  coreDemand: '核心需求',
  missing: '待确认项',
  nextAction: '下一步动作',
  owner: '负责人',
  updatedAt: '最近更新',
  appId: '应用记录ID',
  syncedAt: '同步时间',
} as const;

const QUOTE_TABLE_FIELDS = {
  code: '报价单号',
  customerName: '客户名称',
  conversationKey: '客户标识',
  company: '公司/品牌',
  product: '产品/品类',
  spec: '规格明细',
  quantity: '数量',
  currency: '币种',
  unitPrice: '单价',
  totalAmount: '总金额',
  tradeTerm: '贸易条款',
  sampleFee: '打样费',
  leadTime: '交期（天）',
  paymentTerm: '付款方式',
  status: '报价状态',
  quotedAt: '报价时间',
  textZh: '中文话术',
  textEn: '英文话术',
  remarks: '备注',
  owner: '负责人',
  appId: '应用报价ID',
  syncedAt: '同步时间',
} as const;

export interface BitableErrorItem {
  id: string;
  name: string;
  message: string;
}

export interface BitableSyncResult {
  total: number;
  synced: number;
  failed: number;
  errors: BitableErrorItem[];
}

export interface BitableConnectionStatus {
  configured: boolean;
  customersReady: boolean;
  quotesReady: boolean;
  baseName: string;
  baseUrl: string;
  customerTableId: string;
  quoteTableId: string;
  lastSyncedAt: string;
  lastSyncError: string;
}

interface ResolvedConfig {
  configured: boolean;
  customersReady: boolean;
  quotesReady: boolean;
  appId: string;
  appSecret: string;
  appToken: string;
  customerTableId: string;
  quoteTableId: string;
  baseName: string;
  baseUrl: string;
  lastSyncedAt: string;
  lastSyncError: string;
}

interface FeishuResponse<T> {
  code: number;
  msg: string;
  data?: T;
  tenant_access_token?: string;
  expire?: number;
}

class BitableApiError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly status: number,
  ) {
    super(message);
    this.name = 'BitableApiError';
  }
}

@Injectable()
export class BitableService {
  private readonly logger = new Logger(BitableService.name);
  private tokenCache: { token: string; expiresAt: number; appId: string } | null = null;

  async request<T>(workspace: WorkspaceState, path: string, init: RequestInit): Promise<T> {
    const config = this.resolveConfig(workspace);
    if (!config.configured) throw new Error('多维表连接尚未配置');
    return this.api<T>(config, path, init);
  }

  async syncDirectoryRecord(
    workspace: WorkspaceState,
    tableId: string,
    uniqueId: string,
    fields: Record<string, unknown>,
  ): Promise<string> {
    return this.upsertRecord(this.resolveConfig(workspace), tableId, '归档标识', uniqueId, fields, '');
  }

  resolveConfig(workspace: WorkspaceState): ResolvedConfig {
    const config = workspace.bitableConfig;
    const appId = process.env.FEISHU_BASE_APP_ID || '';
    const appSecret = process.env.FEISHU_BASE_APP_SECRET || '';
    const appToken = config.appToken || process.env.FEISHU_BASE_APP_TOKEN || '';
    const customerTableId = config.customerTableId || config.tableId || process.env.FEISHU_BASE_CUSTOMER_TABLE_ID || '';
    const quoteTableId = config.quoteTableId || process.env.FEISHU_BASE_QUOTE_TABLE_ID || '';
    const credentialsReady = Boolean(appId && appSecret);
    const customersReady = Boolean(credentialsReady && appToken && customerTableId);
    const quotesReady = Boolean(credentialsReady && appToken && quoteTableId);
    return {
      configured: customersReady || quotesReady,
      customersReady,
      quotesReady,
      appId,
      appSecret,
      appToken,
      customerTableId,
      quoteTableId,
      baseName: config.baseName || '汇黎服饰 · 外贸客户台账',
      baseUrl: config.bitableUrl || process.env.FEISHU_BASE_URL || '',
      lastSyncedAt: config.lastSyncedAt,
      lastSyncError: config.lastSyncError,
    };
  }

  status(workspace: WorkspaceState): BitableConnectionStatus {
    const config = this.resolveConfig(workspace);
    return {
      configured: config.configured,
      customersReady: config.customersReady,
      quotesReady: config.quotesReady,
      baseName: config.baseName,
      baseUrl: config.baseUrl,
      customerTableId: config.customerTableId,
      quoteTableId: config.quoteTableId,
      lastSyncedAt: config.lastSyncedAt,
      lastSyncError: config.lastSyncError,
    };
  }

  async testConnection(workspace: WorkspaceState): Promise<{ ok: boolean; message: string }> {
    const config = this.resolveConfig(workspace);
    if (!config.customersReady) {
      return { ok: false, message: '多维表尚未完成绑定或服务端缺少应用凭证' };
    }
    try {
      await this.listFields(config, config.customerTableId);
      return { ok: true, message: `已连接「${config.baseName}」` };
    } catch (error) {
      return { ok: false, message: this.errorMessage(error) };
    }
  }

  async syncCustomers(
    workspace: WorkspaceState,
    customers: CustomerRecord[],
    ownerName: string,
  ): Promise<{ result: BitableSyncResult; updates: Map<string, string>; syncedAt: string }> {
    const config = this.resolveConfig(workspace);
    if (!config.customersReady) throw new Error('多维表尚未绑定客户台账或服务端缺少应用凭证');
    const syncedAt = new Date().toISOString();
    const updates = new Map<string, string>();
    const result: BitableSyncResult = { total: customers.length, synced: 0, failed: 0, errors: [] };
    for (const customer of customers) {
      try {
        const recordId = await this.upsertRecord(
          config,
          config.customerTableId,
          CUSTOMER_TABLE_FIELDS.appId,
          customer.id,
          this.customerFields(customer, ownerName, syncedAt),
          customer.bitableRecordId,
        );
        updates.set(customer.id, recordId);
        result.synced += 1;
      } catch (error) {
        result.failed += 1;
        result.errors.push({ id: customer.id, name: customer.customerName, message: this.errorMessage(error) });
        if (this.isFatalSyncError(error)) {
          result.failed = Math.max(result.failed, customers.length - result.synced);
          break;
        }
      }
    }
    return { result, updates, syncedAt };
  }

  async syncQuotes(
    workspace: WorkspaceState,
    quotes: HistoricalQuote[],
    ownerName: string,
  ): Promise<{ result: BitableSyncResult; updates: Map<string, string>; syncedAt: string }> {
    const config = this.resolveConfig(workspace);
    if (!config.quotesReady) throw new Error('多维表尚未绑定报价记录或服务端缺少应用凭证');
    const syncedAt = new Date().toISOString();
    const updates = new Map<string, string>();
    const result: BitableSyncResult = { total: quotes.length, synced: 0, failed: 0, errors: [] };
    for (const quote of quotes) {
      try {
        const recordId = await this.upsertRecord(
          config,
          config.quoteTableId,
          QUOTE_TABLE_FIELDS.appId,
          quote.id,
          this.quoteFields(quote, ownerName, syncedAt),
          quote.bitableRecordId,
        );
        updates.set(quote.id, recordId);
        result.synced += 1;
      } catch (error) {
        result.failed += 1;
        result.errors.push({ id: quote.id, name: quote.productName, message: this.errorMessage(error) });
        if (this.isFatalSyncError(error)) {
          result.failed = Math.max(result.failed, quotes.length - result.synced);
          break;
        }
      }
    }
    return { result, updates, syncedAt };
  }

  private customerFields(customer: CustomerRecord, ownerName: string, syncedAt: string): Record<string, unknown> {
    const fields: Record<string, unknown> = {
      [CUSTOMER_TABLE_FIELDS.code]: customer.id,
      [CUSTOMER_TABLE_FIELDS.name]: customer.customerName,
      [CUSTOMER_TABLE_FIELDS.appId]: customer.id,
      [CUSTOMER_TABLE_FIELDS.syncedAt]: Date.parse(syncedAt),
    };
    const optional: Record<string, unknown> = {
      [CUSTOMER_TABLE_FIELDS.company]: customer.company,
      [CUSTOMER_TABLE_FIELDS.country]: customer.country,
      [CUSTOMER_TABLE_FIELDS.contact]: customer.contactHandle,
      [CUSTOMER_TABLE_FIELDS.category]: customer.category,
      [CUSTOMER_TABLE_FIELDS.spec]: customer.specSummary,
      [CUSTOMER_TABLE_FIELDS.price]: customer.targetPrice,
      [CUSTOMER_TABLE_FIELDS.tradeTerm]: customer.tradeTerm,
      [CUSTOMER_TABLE_FIELDS.stage]: CUSTOMER_STAGE_LABELS[customer.stage],
      [CUSTOMER_TABLE_FIELDS.priority]: CUSTOMER_PRIORITY_LABELS[customer.priority],
      [CUSTOMER_TABLE_FIELDS.coreDemand]: customer.coreDemand,
      [CUSTOMER_TABLE_FIELDS.missing]: customer.missingPoints,
      [CUSTOMER_TABLE_FIELDS.nextAction]: customer.nextAction,
      [CUSTOMER_TABLE_FIELDS.owner]: ownerName,
    };
    if (customer.targetQty > 0) optional[CUSTOMER_TABLE_FIELDS.qty] = customer.targetQty;
    const updated = this.toTimestamp(customer.updatedAt);
    if (Number.isFinite(updated)) optional[CUSTOMER_TABLE_FIELDS.updatedAt] = updated;
    return { ...fields, ...this.withoutEmpty(optional) };
  }

  private quoteFields(quote: HistoricalQuote, ownerName: string, syncedAt: string): Record<string, unknown> {
    const fields: Record<string, unknown> = {
      [QUOTE_TABLE_FIELDS.code]: quote.id,
      [QUOTE_TABLE_FIELDS.appId]: quote.id,
      [QUOTE_TABLE_FIELDS.syncedAt]: Date.parse(syncedAt),
    };
    const optional: Record<string, unknown> = {
      [QUOTE_TABLE_FIELDS.customerName]: quote.customerName,
      [QUOTE_TABLE_FIELDS.conversationKey]: quote.conversationKey,
      [QUOTE_TABLE_FIELDS.company]: quote.company,
      [QUOTE_TABLE_FIELDS.product]: quote.productName,
      [QUOTE_TABLE_FIELDS.spec]: quote.specDetail,
      [QUOTE_TABLE_FIELDS.quantity]: quote.quantity,
      [QUOTE_TABLE_FIELDS.currency]: quote.currency,
      [QUOTE_TABLE_FIELDS.unitPrice]: quote.unitPrice,
      [QUOTE_TABLE_FIELDS.totalAmount]: quote.totalAmount,
      [QUOTE_TABLE_FIELDS.tradeTerm]: quote.tradeTerm,
      [QUOTE_TABLE_FIELDS.sampleFee]: quote.sampleFee,
      [QUOTE_TABLE_FIELDS.leadTime]: quote.leadTimeDays,
      [QUOTE_TABLE_FIELDS.paymentTerm]: quote.paymentTerm,
      [QUOTE_TABLE_FIELDS.status]: QUOTE_RECORD_STATUS_LABELS[quote.status],
      [QUOTE_TABLE_FIELDS.textZh]: quote.quoteTextZh,
      [QUOTE_TABLE_FIELDS.textEn]: quote.quoteTextEn,
      [QUOTE_TABLE_FIELDS.remarks]: quote.remarks,
      [QUOTE_TABLE_FIELDS.owner]: ownerName,
    };
    const quoted = this.toTimestamp(quote.quotedAt);
    if (Number.isFinite(quoted)) optional[QUOTE_TABLE_FIELDS.quotedAt] = quoted;
    return { ...fields, ...this.withoutEmpty(optional) };
  }

  private toTimestamp(value: string): number {
    const trimmed = value.trim();
    if (/^\d{4}\/\d{1,2}\/\d{1,2}[ T]\d{1,2}:\d{2}(:\d{2})?$/u.test(trimmed)) {
      return Date.parse(`${trimmed.replace(/\//g, '-').replace(' ', 'T')}+08:00`);
    }
    return Date.parse(trimmed);
  }

  private withoutEmpty(fields: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(fields).filter(([, value]) => !this.isEmptyValue(value)),
    );
  }

  private isEmptyValue(value: unknown): boolean {
    if (value === '' || value === null || value === undefined) return true;
    if (typeof value === 'number') return !Number.isFinite(value);
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' || trimmed === '待确认' || trimmed === '待补充' || trimmed === '-' || trimmed === '—';
    }
    return false;
  }

  private async upsertRecord(
    config: ResolvedConfig,
    tableId: string,
    uniqueField: string,
    uniqueValue: string,
    fields: Record<string, unknown>,
    existingRecordId: string,
  ): Promise<string> {
    if (existingRecordId) {
      try {
        await this.updateRecord(config, tableId, existingRecordId, fields);
        return existingRecordId;
      } catch (error) {
        if (!this.isRecordMissing(error)) throw error;
        this.logger.warn(`记录 ${existingRecordId} 不存在，按唯一键查找或重建`);
      }
    }
    const found = await this.findRecordId(config, tableId, uniqueField, uniqueValue);
    if (found) {
      await this.updateRecord(config, tableId, found, fields);
      return found;
    }
    return this.createRecord(config, tableId, fields);
  }

  private async updateRecord(
    config: ResolvedConfig,
    tableId: string,
    recordId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    await this.api(
      config,
      `/open-apis/bitable/v1/apps/${config.appToken}/tables/${tableId}/records/${recordId}`,
      { method: 'PUT', body: JSON.stringify({ fields }) },
    );
  }

  private async createRecord(
    config: ResolvedConfig,
    tableId: string,
    fields: Record<string, unknown>,
  ): Promise<string> {
    const created = await this.api<{ record?: { record_id?: string } }>(
      config,
      `/open-apis/bitable/v1/apps/${config.appToken}/tables/${tableId}/records`,
      { method: 'POST', body: JSON.stringify({ fields }) },
    );
    const recordId = created.record?.record_id;
    if (!recordId) throw new Error('多维表未返回记录 ID');
    return recordId;
  }

  private isRecordMissing(error: unknown): boolean {
    return error instanceof BitableApiError && (error.code === 1254041 || error.status === 404);
  }

  private isFatalSyncError(error: unknown): boolean {
    if (!(error instanceof BitableApiError)) return false;
    return [99991672, 99991663, 99991661, 1254302, 1254303, 1254000].includes(error.code);
  }

  private async findRecordId(
    config: ResolvedConfig,
    tableId: string,
    uniqueField: string,
    uniqueValue: string,
  ): Promise<string> {
    const response = await this.api<{ items?: Array<{ record_id?: string }> }>(
      config,
      `/open-apis/bitable/v1/apps/${config.appToken}/tables/${tableId}/records/search`,
      {
        method: 'POST',
        body: JSON.stringify({
          filter: {
            conjunction: 'and',
            conditions: [{ field_name: uniqueField, operator: 'is', value: [uniqueValue] }],
          },
          automatic_fields: false,
          page_size: 1,
        }),
      },
    );
    return response.items?.[0]?.record_id || '';
  }

  private async listFields(config: ResolvedConfig, tableId: string): Promise<unknown> {
    return this.api(
      config,
      `/open-apis/bitable/v1/apps/${config.appToken}/tables/${tableId}/fields?page_size=1`,
      { method: 'GET' },
    );
  }

  private async tenantToken(config: ResolvedConfig): Promise<string> {
    if (this.tokenCache && this.tokenCache.appId === config.appId && Date.now() < this.tokenCache.expiresAt) {
      return this.tokenCache.token;
    }
    const response = await fetch(`${FEISHU_HOST}/open-apis/auth/v3/tenant_access_token/internal`, {
      signal: AbortSignal.timeout(15000),
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ app_id: config.appId, app_secret: config.appSecret }),
    });
    const payload = await response.json() as FeishuResponse<never>;
    if (payload.code !== 0 || !payload.tenant_access_token) {
      throw new Error(`获取应用令牌失败：${payload.msg || response.status}`);
    }
    this.tokenCache = {
      token: payload.tenant_access_token,
      expiresAt: Date.now() + Math.max(60, (payload.expire || 7200) - 300) * 1000,
      appId: config.appId,
    };
    return payload.tenant_access_token;
  }

  private async api<T>(config: ResolvedConfig, path: string, init: RequestInit, attempt = 0): Promise<T> {
    const token = await this.tenantToken(config);
    const response = await fetch(`${FEISHU_HOST}${path}`, {
      ...init,
      signal: init.signal || AbortSignal.timeout(15000),
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });
    const payload = await response.json().catch(() => null) as FeishuResponse<T> | null;
    if (!payload) {
      throw new BitableApiError(`多维表接口返回异常（HTTP ${response.status}）`, -1, response.status);
    }
    if (payload.code === 0) return (payload.data ?? payload) as T;
    if ((payload.code === 1254291 || response.status === 429) && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      return this.api<T>(config, path, init, attempt + 1);
    }
    if (payload.code === 99991663 || payload.code === 99991661) {
      this.tokenCache = null;
      if (attempt < 1) return this.api<T>(config, path, init, attempt + 1);
    }
    throw new BitableApiError(this.mapError(payload.code, payload.msg), payload.code, response.status);
  }

  private mapError(code: number, message: string): string {
    if (code === 99991672) return '应用缺少本次操作所需权限，请管理员核对多维表检索、建表、读写或文档创建编辑的应用身份权限';
    if (code === 99991663 || code === 99991661 || code === 99991668) return '应用访问令牌无效或已过期，请检查应用凭证';
    if (code === 1254302 || code === 1254303) return '应用尚未加入多维表协作者，请在多维表设置中授权';
    if (code === 1254000) return '多维表 App Token 无效，请重新绑定';
    if (code === 1254040) return '多维表数据表不存在，请重新绑定';
    if (code === 1254041) return '多维表记录不存在';
    if (code === 1254042) return '多维表字段不存在，请检查字段名称';
    if (code === 1254290 || code === 1254291 || code === 1254292) return '多维表请求过于频繁，请稍后重试';
    return message || `多维表接口返回错误（${code}）`;
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message.slice(0, 300);
    return String(error).slice(0, 300);
  }
}
