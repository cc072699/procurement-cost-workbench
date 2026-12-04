import { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CirclePlus,
  FileText,
  History,
  Paperclip,
  PackageSearch,
  Plus,
  Search,
  Trash2,
  UsersRound,
  Upload,
  X,
} from 'lucide-react';

import {
  uploadPurchaseReceipt,
  useDocuments,
  useMaterials,
  useSubmitPurchase,
} from '@/api/procurement';
import { DateField } from '@/components/DateField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorMessage } from '@/lib/api-error';
import type {
  MaterialSearchItem,
  PurchaseMaterialInput,
  PurchaseSubmission,
  PurchaseSubmissionOutcome,
} from '@shared/procurement.interface';

const MAX_RECEIPT_SIZE = 20 * 1024 * 1024;
const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

interface SelectedAllocation {
  prep: MaterialSearchItem;
  actualQuantity: number;
}

interface MaterialDraft {
  id: string;
  groupKey: string;
  allocations: SelectedAllocation[];
  purchaseQuantity: number;
  purchaseUnit: string;
  lineAmount: number;
  note: string;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

function allocatePreview(total: number, quantities: number[]): number[] {
  const usage = quantities.reduce((sum, value) => sum + value, 0);
  if (usage <= 0) return quantities.map(() => 0);
  const result: number[] = [];
  let allocated = 0;
  quantities.forEach((quantity, index) => {
    if (index === quantities.length - 1) {
      result.push(round4(total - allocated));
      return;
    }
    const share = round4((total * quantity) / usage);
    result.push(share);
    allocated = round4(allocated + share);
  });
  return result;
}

function MaterialResult({
  item,
  selected,
  onAdd,
}: {
  item: MaterialSearchItem;
  selected: boolean;
  onAdd: () => void;
}) {
  const hasUnit = item.unit.trim().length > 0;
  return (
    <button
      type="button"
      disabled={selected}
      onClick={onAdd}
      className={[
        'w-full rounded-xl border p-3 text-left transition-colors',
        selected
          ? 'border-[#bdd7cc] bg-[#edf7f2]'
          : 'border-[#e2e7e1] bg-white hover:border-[#a8bcb2]',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium text-[#21372e]">
            {item.materialName}
            {item.color ? ` · ${item.color}` : ''}
          </div>
          <div className="mt-1 truncate text-xs text-[#435249]">
            {item.specification || '规格未提供'} · 订单 {item.orderNo || '待确认'}
          </div>
        </div>
        <Badge variant={hasUnit ? 'outline' : 'secondary'}>
          {hasUnit ? item.unit : '单位未填'}
        </Badge>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-[#435249]">
        <span>
          ERP 需求{' '}
          {item.requiredQuantity == null
            ? '待确认'
            : `${item.requiredQuantity} ${item.unit}`}
        </span>
        <span>
          {selected
            ? '已加入'
            : hasUnit
              ? '点击加入'
              : '可登记，数量待确认'}
        </span>
      </div>
    </button>
  );
}

function MaterialRow({
  row,
  index,
  onChange,
  onRemove,
}: {
  row: MaterialDraft;
  index: number;
  onChange: (next: MaterialDraft) => void;
  onRemove: () => void;
}) {
  const usageTotal = round4(
    row.allocations.reduce((sum, item) => sum + item.actualQuantity, 0),
  );
  const amountShares = allocatePreview(
    row.lineAmount,
    row.allocations.map((item) => item.actualQuantity),
  );
  const quantityDiff = round4(row.purchaseQuantity - usageTotal);
  const unitLabel = row.purchaseUnit || '单位待确认';

  return (
    <Card className="border-[#cdd7d1] bg-white">
      <CardHeader className="flex-row items-start justify-between gap-4 pb-3">
        <div>
          <div className="text-xs font-medium text-[#2e7259]">
            材料 {index + 1}
          </div>
          <CardTitle className="mt-1 text-base">
            {row.allocations[0]?.prep.materialName}
            {row.allocations[0]?.prep.color
              ? ` · ${row.allocations[0].prep.color}`
              : ''}
          </CardTitle>
          <p className="mt-1 text-xs text-[#4a5a51]">
            {row.allocations[0]?.prep.specification || '规格待确认'} ·{' '}
            {unitLabel}
          </p>
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={`移除材料 ${index + 1}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden="true" className="text-[#b64b3a]" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          {row.allocations.map((allocation, allocationIndex) => (
            <div
              key={allocation.prep.recordId}
              className="grid items-center gap-2 rounded-xl bg-[#f6f8f5] p-3 sm:grid-cols-[minmax(0,1fr)_140px_34px]"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium">
                  订单 {allocation.prep.orderNo || '待确认'}
                </div>
                <div className="truncate text-xs text-[#4a5a51]">
                  {{'主料': '主料', '辅料': '辅料', '待分类': '待分类'}[allocation.prep.category] ||
                    allocation.prep.category}
                  {allocation.prep.requiredQuantity != null
                    ? ` · ERP 需求 ${allocation.prep.requiredQuantity}${row.purchaseUnit || '（单位待确认）'}`
                    : ' · ERP 需求待确认'}
                </div>
              </div>
              <div className="relative">
                <Input
                  type="number"
                  min="0"
                  step="0.0001"
                  inputMode="decimal"
                  value={allocation.actualQuantity || ''}
                  onChange={(event) => {
                    const allocations = [...row.allocations];
                    allocations[allocationIndex] = {
                      ...allocation,
                      actualQuantity: Number(event.target.value),
                    };
                    onChange({ ...row, allocations });
                  }}
                  aria-label={`订单 ${allocation.prep.orderNo} 实际用量`}
                  className="pr-10"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-[#4a5a51]">
                  {row.purchaseUnit || '待确认'}
                </span>
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`移除订单 ${allocation.prep.orderNo}`}
                disabled={row.allocations.length === 1}
                onClick={() =>
                  onChange({
                    ...row,
                    allocations: row.allocations.filter(
                      (_, itemIndex) => itemIndex !== allocationIndex,
                    ),
                  })
                }
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-xs font-medium text-[#3b4c43]">
            本次采购数量
            <div className="relative">
              <Input
                type="number"
                min="0"
                step="0.0001"
                inputMode="decimal"
                value={row.purchaseQuantity || ''}
                onChange={(event) =>
                  onChange({
                    ...row,
                    purchaseQuantity: Number(event.target.value),
                  })
                }
                className="pr-12"
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-[#4a5a51]">
                {row.purchaseUnit || '单位待确认'}
              </span>
            </div>
          </label>
          <label className="space-y-1.5 text-xs font-medium text-[#3b4c43]">
            本材料采购金额
            <Input
              type="number"
              min="0"
              step="0.0001"
              inputMode="decimal"
              value={row.lineAmount || ''}
              onChange={(event) =>
                onChange({ ...row, lineAmount: Number(event.target.value) })
              }
              placeholder="直接填这一材料的总价"
            />
          </label>
        </div>

        {!row.purchaseUnit && (
          <div className="rounded-xl bg-[#fff8e8] px-3 py-2 text-xs leading-5 text-[#7a5920]">
            ERP 未填单位：本材料可以正常登记并结转金额；采购数量暂不计入 M、KG、PCS 等单位汇总，待单位补齐后再核对数量。
          </div>
        )}

        <div
          className={[
            'rounded-xl px-3 py-2 text-xs leading-5',
            quantityDiff < -0.0001
              ? 'bg-[#fff2ef] text-[#923c2d]'
              : quantityDiff > 0.0001
                ? 'bg-[#fff8e8] text-[#7a5920]'
                : 'bg-[#edf8f2] text-[#24674f]',
          ].join(' ')}
        >
          {quantityDiff < -0.0001
            ? `订单实际用量 ${usageTotal}${row.purchaseUnit} 大于采购数量，请核对。`
            : quantityDiff > 0.0001
              ? `采购 ${row.purchaseQuantity}${row.purchaseUnit}，订单实际合计 ${usageTotal}${row.purchaseUnit}；差额 ${quantityDiff}${row.purchaseUnit} 不形成库存，金额仍全部结转。`
              : `订单实际用量与采购数量一致${row.purchaseUnit ? '' : '，但单位仍待确认'}。`}
        </div>

        <div className="space-y-2 rounded-xl border border-[#e6ebe5] p-3">
          <div className="flex items-center justify-between gap-3 text-xs font-medium">
            <span>金额预览</span>
            <span className="tabular-nums">{money.format(row.lineAmount)}</span>
          </div>
          {row.allocations.map((allocation, allocationIndex) => (
            <div
              key={allocation.prep.recordId}
              className="flex items-center justify-between gap-3 text-xs text-[#67756d]"
            >
              <span>订单 {allocation.prep.orderNo}</span>
              <span className="tabular-nums">
                {money.format(amountShares[allocationIndex] || 0)}
              </span>
            </div>
          ))}
        </div>

        <label className="block space-y-1.5 text-xs font-medium text-[#3b4c43]">
          备注（可选）
          <Input
            value={row.note}
            onChange={(event) => onChange({ ...row, note: event.target.value })}
            placeholder="例如色差、补剪说明"
          />
        </label>
      </CardContent>
    </Card>
  );
}

function RecentPurchaseDocuments() {
  const documents = useDocuments('', 8);

  return (
    <Card className="border-[#cdd7d1] bg-white">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <History
                aria-hidden="true"
                className="size-4 text-[#2b6a55]"
              />
              最近提交
            </CardTitle>
            <p className="mt-1 text-xs leading-5 text-[#4f5e56]">
              提交后仍可回到这里查看材料、订单和金额。
            </p>
          </div>
          <Badge variant="outline" className="border-[#cdd7d1] bg-white">
            {documents.data?.length ?? 0} 张
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {documents.isLoading &&
          Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-28 w-full" />
          ))}
        {documents.isError && (
          <p className="rounded-lg bg-[#fff2ef] p-3 text-xs leading-5 text-[#8d3e31]">
            {getApiErrorMessage(documents.error, '历史采购单读取失败')}
          </p>
        )}
        {documents.data?.map((document) => (
          <Link
            key={document.recordId}
            to={`/finance?documentId=${encodeURIComponent(document.recordId)}`}
            className="block rounded-xl border border-[#e0e6e0] bg-[#fbfcfa] p-3 transition-colors hover:border-[#9db5aa] hover:bg-[#f3f8f5]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-[#19362d]">
                  {document.documentNumber}
                </div>
                <div className="mt-0.5 truncate text-xs text-[#4f5e56]">
                  {document.supplier} ·{' '}
                  {document.orderDate
                    ? dayjs(document.orderDate).format('M月D日')
                    : '日期待确认'}
                </div>
              </div>
              <ArrowRight
                aria-hidden="true"
                className="mt-1 size-4 shrink-0 text-[#587068]"
              />
            </div>
            <div className="mt-2 line-clamp-2 text-xs leading-5 text-[#405047]">
              {document.materialOverview || '材料明细待核对'}
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="truncate text-xs font-medium text-[#234b3d]">
                订单 {document.ordersText || '待确认'}
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">
                {money.format(document.documentAmount)}
              </span>
            </div>
          </Link>
        ))}
        {!documents.isLoading && documents.data?.length === 0 && (
          <div className="rounded-xl bg-[#f5f7f3] p-4 text-xs leading-5 text-[#405047]">
            还没有提交记录。第一张采购单提交后会显示在这里。
          </div>
        )}
        {(documents.data?.length ?? 0) > 0 && (
          <Button asChild variant="outline" className="w-full">
            <Link to="/finance">
              查看全部采购单
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export default function PurchaseEntryPage() {
  const [supplier, setSupplier] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [orderDate, setOrderDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [materialSearch, setMaterialSearch] = useState('');
  const [debouncedMaterialSearch, setDebouncedMaterialSearch] = useState('');
  const [rows, setRows] = useState<MaterialDraft[]>([]);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptError, setReceiptError] = useState('');
  const [receiptRetryPending, setReceiptRetryPending] = useState(false);
  const [formError, setFormError] = useState('');
  const [result, setResult] = useState<PurchaseSubmissionOutcome | null>(null);
  const materials = useMaterials(
    debouncedMaterialSearch,
    debouncedMaterialSearch.trim().length >= 1,
  );
  const submit = useSubmitPurchase();

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedMaterialSearch(materialSearch.trim()),
      400,
    );
    return () => window.clearTimeout(timer);
  }, [materialSearch]);

  const selectedIds = useMemo(
    () =>
      new Set(
        rows.flatMap((row) =>
          row.allocations.map((item) => item.prep.recordId),
        ),
      ),
    [rows],
  );
  const totalAmount = round4(
    rows.reduce((sum, row) => sum + (row.lineAmount || 0), 0),
  );
  const orderCount = new Set(
    rows.flatMap((row) =>
      row.allocations.map((item) => item.prep.orderNo).filter(Boolean),
    ),
  ).size;

  const selectReceipt = (file: File | null) => {
    setReceiptError('');
    if (!file) {
      setReceiptFile(null);
      return;
    }
    const isSupported =
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      /\.(pdf|jpe?g|png|webp)$/iu.test(file.name);
    if (!isSupported) {
      setReceiptError('采购单附件仅支持图片或 PDF。');
      return;
    }
    if (file.size > MAX_RECEIPT_SIZE) {
      setReceiptError('采购单附件不能超过 20 MB。');
      return;
    }
    setReceiptFile(file);
  };

  const addMaterial = (item: MaterialSearchItem) => {
    setFormError('');
    setResult(null);
    const groupKey = `${item.materialKey}|${item.unit}`;
    setRows((current) => {
      const existingIndex = current.findIndex(
        (row) => row.groupKey === groupKey,
      );
      const required = item.requiredQuantity ?? 0;
      if (existingIndex >= 0) {
        const next = [...current];
        const row = next[existingIndex];
        next[existingIndex] = {
          ...row,
          allocations: [
            ...row.allocations,
            { prep: item, actualQuantity: required },
          ],
          purchaseQuantity: round4(
            (row.purchaseQuantity || 0) + required,
          ),
        };
        return next;
      }
      return [
        ...current,
        {
          id: crypto.randomUUID(),
          groupKey,
          allocations: [{ prep: item, actualQuantity: required }],
          purchaseQuantity: required,
          purchaseUnit: item.unit,
          lineAmount: 0,
          note: '',
        },
      ];
    });
  };

  const buildSubmission = (): PurchaseSubmission | null => {
    if (!supplier.trim()) {
      setFormError('请填写供应商。');
      return null;
    }
    if (!documentNumber.trim()) {
      setFormError('请填写采购单号或单据号。');
      return null;
    }
    if (!orderDate) {
      setFormError('请选择采购日期。');
      return null;
    }
    if (rows.length === 0) {
      setFormError('请至少选择一种备料。');
      return null;
    }
    for (const [index, row] of rows.entries()) {
      if (row.purchaseQuantity <= 0) {
        setFormError(`材料 ${index + 1} 的采购数量必须大于 0。`);
        return null;
      }
      if (row.lineAmount <= 0) {
        setFormError(`材料 ${index + 1} 请填写采购金额。`);
        return null;
      }
      if (
        row.allocations.some(
          (allocation) => !Number.isFinite(allocation.actualQuantity) || allocation.actualQuantity <= 0,
        )
      ) {
        setFormError(`材料 ${index + 1} 每个订单的实际用量必须大于 0。`);
        return null;
      }
      const usage = round4(
        row.allocations.reduce(
          (sum, allocation) => sum + allocation.actualQuantity,
          0,
        ),
      );
      if (usage > row.purchaseQuantity + 0.0001) {
        setFormError(
          `材料 ${index + 1} 的订单实际用量合计大于采购数量，请核对。`,
        );
        return null;
      }
    }
    const materialsPayload: PurchaseMaterialInput[] = rows.map((row) => ({
      allocations: row.allocations.map((allocation) => ({
        prepRecordId: allocation.prep.recordId,
        actualQuantity: allocation.actualQuantity,
      })),
      purchaseQuantity: row.purchaseQuantity,
      purchaseUnit: row.purchaseUnit,
      lineAmount: row.lineAmount,
      note: row.note,
    }));
    return {
      supplier: supplier.trim(),
      documentNumber: documentNumber.trim(),
      orderDate,
      materials: materialsPayload,
    };
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-sm font-medium text-[#2b6a55]">采购登记</div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight lg:text-3xl">
          一张采购单，一次录完
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#405047]">
          单据信息只填一次。搜索并选择备料；同一物料会自动合并，再分别填各订单实际用量和本材料总价。
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <Card className="border-[#cdd7d1] bg-white">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText aria-hidden="true" className="size-4 text-[#2b6a55]" />
                采购单信息
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <label className="space-y-1.5 text-xs font-medium text-[#3b4c43]">
                供应商
                <Input
                  value={supplier}
                  onChange={(event) => setSupplier(event.target.value)}
                  placeholder="例如 信旺纺织"
                />
              </label>
              <label className="space-y-1.5 text-xs font-medium text-[#3b4c43]">
                单据号
                <Input
                  value={documentNumber}
                  onChange={(event) => setDocumentNumber(event.target.value)}
                  placeholder="采购单/送货单号"
                />
              </label>
              <div className="space-y-1.5 text-xs font-medium text-[#3b4c43]">
                采购日期
                <DateField value={orderDate} onChange={setOrderDate} />
              </div>
              <div className="space-y-2 md:col-span-3">
                <div className="text-xs font-medium text-[#4f5e56]">
                  采购单附件（可选）
                </div>
                <label
                  htmlFor="purchase-receipt"
                  className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[#cdd7d0] bg-[#fbfcfa] p-4 transition-colors hover:border-[#6f9383] hover:bg-[#f3f8f5]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e3f1ea] text-[#175b43]">
                      <Paperclip aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[#223b31]">
                        {receiptFile ? receiptFile.name : '上传采购单或送货单'}
                      </span>
                      <span className="mt-0.5 block text-xs text-[#506158]">
                        {receiptFile
                          ? `${(receiptFile.size / 1024 / 1024).toFixed(2)} MB · 点击可替换`
                          : '支持 JPG、PNG、PDF，单个文件不超过 20 MB'}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-sm font-medium text-[#175b43]">
                    <Upload aria-hidden="true" className="size-4" />
                    {receiptFile ? '更换' : '选择文件'}
                  </span>
                  <input
                    id="purchase-receipt"
                    type="file"
                    accept="image/*,.pdf"
                    className="sr-only"
                    onChange={(event) =>
                      selectReceipt(event.target.files?.[0] ?? null)
                    }
                  />
                </label>
                {receiptFile && (
                  <button
                    type="button"
                    onClick={() => selectReceipt(null)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#8a4335] hover:underline"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                    移除附件
                  </button>
                )}
                {receiptError && (
                  <p className="text-xs font-medium text-[#923c2d]">
                    {receiptError}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#cdd7d1] bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <PackageSearch aria-hidden="true" className="size-4 text-[#2b6a55]" />
                添加备料
              </CardTitle>
              <p className="text-sm text-[#405047]">
                搜索物料、颜色或订单号。相同物料和单位会自动归到同一材料行。
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#76837b]"
                />
                <Input
                  value={materialSearch}
                  onChange={(event) => setMaterialSearch(event.target.value)}
                  placeholder="例如：中泰针织、46红、13325"
                  className="pl-9"
                />
              </div>
              {materialSearch.trim().length === 0 && (
                <div className="rounded-xl border border-dashed border-[#ccd6cf] p-6 text-center text-sm text-[#44544b]">
                  输入至少一个字开始搜索 ERP 备料
                </div>
              )}
              {materials.isLoading && (
                <div className="grid gap-2 md:grid-cols-2">
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                </div>
              )}
              {materials.isError && (
                <p className="rounded-lg bg-[#fff2ef] p-3 text-sm text-[#923c2d]">
                  {getApiErrorMessage(materials.error, '备料读取失败')}
                </p>
              )}
              {materials.data && materials.data.length > 0 && (
                <div className="grid max-h-[390px] gap-2 overflow-y-auto pr-1 md:grid-cols-2">
                  {materials.data.map((item) => (
                    <MaterialResult
                      key={item.recordId}
                      item={item}
                      selected={selectedIds.has(item.recordId)}
                      onAdd={() => addMaterial(item)}
                    />
                  ))}
                </div>
              )}
              {materials.data?.length === 0 &&
                materialSearch.trim().length > 0 && (
                  <p className="rounded-lg bg-[#f5f7f3] p-4 text-sm text-[#405047]">
                    没有匹配备料，请联系 ERP 维护人员核对物料名称和订单。
                  </p>
                )}
            </CardContent>
          </Card>

          {rows.length === 0 ? (
            <Card className="border-dashed border-[#cbd6ce] bg-[#f9faf8]">
              <CardContent className="flex flex-col items-center p-10 text-center">
                <CirclePlus aria-hidden="true" className="size-9 text-[#789087]" />
                <div className="mt-3 font-medium">还没有添加材料</div>
                <p className="mt-1 max-w-md text-sm leading-6 text-[#405047]">
                  从上方搜索结果加入备料。一个材料行可以同时对应多个订单。
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {rows.map((row, index) => (
                <MaterialRow
                  key={row.id}
                  row={row}
                  index={index}
                  onChange={(next) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id ? next : item,
                      ),
                    )
                  }
                  onRemove={() =>
                    setRows((current) =>
                      current.filter((item) => item.id !== row.id),
                    )
                  }
                />
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 xl:sticky xl:top-5 xl:self-start">
          <Card className="overflow-hidden border-[#214f41] bg-[#214f41] text-white">
            <CardContent className="p-5">
              <div className="text-sm text-white/85">本张采购单合计</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums">
                {money.format(totalAmount)}
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/8 p-3">
                  <div className="text-xs text-white/80">材料</div>
                  <div className="mt-1 text-lg font-semibold">{rows.length} 类</div>
                </div>
                <div className="rounded-xl bg-white/8 p-3">
                  <div className="text-xs text-white/80">涉及订单</div>
                  <div className="mt-1 text-lg font-semibold">{orderCount} 个</div>
                </div>
              </div>
            </CardContent>
          </Card>

          <RecentPurchaseDocuments />

          {formError && (
            <div className="rounded-xl border border-[#edcfc8] bg-[#fff5f2] p-4 text-sm leading-6 text-[#8d3e31]">
              <AlertCircle aria-hidden="true" className="mr-1 inline size-4" />
              {formError}
            </div>
          )}
          {submit.isError && (
            <div className="rounded-xl border border-[#edcfc8] bg-[#fff5f2] p-4 text-sm leading-6 text-[#8d3e31]">
              {getApiErrorMessage(submit.error, '采购单提交失败')}
            </div>
          )}
          {result && (
            <div className="rounded-xl border border-[#b9d8cb] bg-[#edf8f2] p-4 text-sm leading-6 text-[#24674f]">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 aria-hidden="true" className="size-4" />
                已写入多维表格并通过联动校验
              </div>
              <p className="mt-2">
                单据 {result.purchase.documentNumber}，
                {result.purchase.materialLineCount} 条材料、
                {result.purchase.allocationCount} 条订单归集，金额{' '}
                {money.format(result.purchase.totalAmount)}。
              </p>
              {result.receiptAttached && (
                <p className="mt-2 text-xs font-medium text-[#1d6047]">
                  采购单附件已同步归档。
                </p>
              )}
              {result.attachmentError && (
                <div className="mt-3 rounded-lg border border-[#edcfc8] bg-[#fffaf8] p-3 text-xs text-[#8d3e31]">
                  <p>
                    采购数据已保存，但附件上传失败：
                    {result.attachmentError}
                  </p>
                  {receiptFile && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2 border-[#d9aaa0] bg-white text-[#8d3e31]"
                      disabled={receiptRetryPending}
                      onClick={async () => {
                        setReceiptRetryPending(true);
                        try {
                          await uploadPurchaseReceipt(
                            result.purchase.documentId,
                            receiptFile,
                          );
                          setResult({
                            ...result,
                            receiptAttached: true,
                            attachmentError: '',
                          });
                          setReceiptFile(null);
                        } catch (error: unknown) {
                          setResult({
                            ...result,
                            attachmentError: getApiErrorMessage(
                              error,
                              '附件上传失败',
                            ),
                          });
                        } finally {
                          setReceiptRetryPending(false);
                        }
                      }}
                    >
                      <Upload aria-hidden="true" />
                      {receiptRetryPending ? '正在重试…' : '重新上传附件'}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          <Button
            type="button"
            size="lg"
            className="w-full bg-[#214f41] text-white"
            disabled={submit.isPending}
            onClick={() => {
              setFormError('');
              const submission = buildSubmission();
              if (!submission) return;
              const pendingReceipt = receiptFile;
              submit.mutate(
                { submission, receiptFile: pendingReceipt },
                {
                  onSuccess: (next) => {
                    setResult(next);
                    setRows([]);
                    setDocumentNumber('');
                    setMaterialSearch('');
                    if (next.receiptAttached || !pendingReceipt) {
                      setReceiptFile(null);
                    }
                  },
                },
              );
            }}
          >
            <Plus aria-hidden="true" />
            {submit.isPending ? '正在写入并校验…' : '提交采购单'}
          </Button>

          <div className="rounded-xl bg-[#eef2ed] p-4 text-xs leading-5 text-[#405047]">
            <div className="mb-2 flex items-center gap-2 font-medium text-[#33443c]">
              <UsersRound aria-hidden="true" className="size-4" />
              提交规则
            </div>
            金额按订单实际用量比例分摊，最后一位自动补齐尾差。采购数量可以有少量差异，整张单据的金额仍全部结转，不保留库存金额。
          </div>
        </div>
      </div>
    </div>
  );
}
