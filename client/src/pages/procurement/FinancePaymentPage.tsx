import { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import {
  BadgeDollarSign,
  CalendarCheck2,
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  FileCheck2,
  ListTree,
  Paperclip,
  Search,
  Wallet,
} from 'lucide-react';

import {
  useDocument,
  useDocuments,
  useUpdatePayment,
} from '@/api/procurement';
import { DateField } from '@/components/DateField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorMessage } from '@/lib/api-error';
import type {
  FinanceDocument,
  FinanceDocumentDetail,
  FinanceDocumentLine,
} from '@shared/procurement.interface';

const BASE_URL =
  'https://icnokrxuxiqu.feishu.cn/base/NdD9bgR5RagNars9q7hcB3pRnkb';
const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

function formatDate(timestamp: number | null): string {
  return timestamp ? dayjs(timestamp).format('YYYY年M月D日') : '未确认';
}

function statusClass(status: string): string {
  if (status.includes('已登记')) {
    return 'border-[#b9d8cb] bg-[#edf8f2] text-[#22664d]';
  }
  if (status.includes('待补')) {
    return 'border-[#ead6ad] bg-[#fff8e8] text-[#76561d]';
  }
  return 'border-[#d7dfd9] bg-white text-[#405047]';
}

function DocumentItem({
  document,
  selected,
  onClick,
}: {
  document: FinanceDocument;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`选择采购单 ${document.documentNumber}`}
      aria-pressed={selected}
      onClick={onClick}
      className={[
        'w-full rounded-xl border p-4 text-left transition-colors',
        selected
          ? 'border-[#2e6753] bg-[#edf7f2]'
          : 'border-[#cdd7d1] bg-white hover:border-[#aabdb4]',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold text-[#19362d]">
            {document.documentNumber}
          </div>
          <div className="mt-1 truncate text-sm text-[#405047]">
            {document.supplier}
          </div>
        </div>
        <Badge variant="outline" className={statusClass(document.status)}>
          {document.status}
        </Badge>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <div className="text-[11px] text-[#4f5e56]">单据金额</div>
          <div className="mt-1 font-semibold tabular-nums">
            {money.format(document.documentAmount)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-[#4f5e56]">累计实付</div>
          <div className="mt-1 text-sm font-medium tabular-nums">
            {document.paidAmount == null
              ? '待登记'
              : money.format(document.paidAmount)}
          </div>
        </div>
      </div>
      <div className="mt-3 border-t border-[#e2e8e2] pt-3 text-xs leading-5 text-[#405047]">
        <p className="line-clamp-2">
          {document.materialOverview || '材料明细待核对'}
        </p>
        <p className="mt-1 truncate font-medium text-[#234b3d]">
          订单 {document.ordersText || '待确认'}
        </p>
      </div>
    </button>
  );
}

function lineStatusClass(status: string): string {
  return status === '通过'
    ? 'border-[#b9d8cb] bg-[#edf8f2] text-[#22664d]'
    : 'border-[#ead6ad] bg-[#fff8e8] text-[#76561d]';
}

function DocumentLine({
  line,
  index,
}: {
  line: FinanceDocumentLine;
  index: number;
}) {
  return (
    <div className="rounded-xl border border-[#e2e8e2] bg-[#fbfcfa] p-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(120px,.6fr)_minmax(110px,.6fr)_minmax(110px,.6fr)] md:items-start">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[#5b6c63]">
            材料 {index + 1}
            {line.lineNumber ? ` · 内部记录 ${line.lineNumber}` : ''}
          </div>
          <div className="mt-1 break-words text-sm font-semibold leading-6 text-[#19362d]">
            {line.materialName}
          </div>
          <div className="mt-1 text-xs font-medium text-[#284f41]">
            订单 {line.ordersText || '待确认'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[#5b6c63]">采购数量</div>
          <div className="mt-1 text-base font-semibold tabular-nums">
            {line.quantity}
            {line.unit ? ` ${line.unit}` : ''}
          </div>
          {!line.unit && (
            <div className="mt-1 text-xs font-medium text-[#8b641f]">
              单位待确认
            </div>
          )}
        </div>
        <div>
          <div className="text-[11px] text-[#5b6c63]">材料金额</div>
          <div className="mt-1 text-base font-semibold tabular-nums text-[#19362d]">
            {money.format(line.amount)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-[#5b6c63]">明细校验</div>
          <Badge
            variant="outline"
            className={`mt-1 ${lineStatusClass(line.verification)}`}
          >
            {line.verification || '待校验'}
          </Badge>
        </div>
      </div>
      {line.quantityNote && (
        <p className="mt-3 border-t border-[#e5eae5] pt-2 text-xs leading-5 text-[#526159]">
          {line.quantityNote}
        </p>
      )}
    </div>
  );
}

function DocumentDetailLines({
  document,
}: {
  document: FinanceDocumentDetail;
}) {
  const lineTotal =
    Math.round(
      document.lines.reduce((sum, line) => sum + line.amount, 0) * 10_000,
    ) / 10_000;
  const difference =
    Math.round((document.documentAmount - lineTotal) * 10_000) / 10_000;

  return (
    <Card className="border-[#cdd7d1] bg-white">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ListTree
                aria-hidden="true"
                className="size-5 text-[#2b6a55]"
              />
              本单材料与订单明细
            </CardTitle>
            <p className="mt-1 text-sm leading-6 text-[#405047]">
              财务可逐条核对材料、采购数量、订单归属和材料金额。
            </p>
          </div>
          <div className="rounded-xl bg-[#edf3ef] px-4 py-2 text-right">
            <div className="text-[11px] text-[#4a5a51]">材料明细合计</div>
            <div className="mt-0.5 font-semibold tabular-nums">
              {money.format(lineTotal)}
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {document.lines.length > 0 ? (
          document.lines.map((line, index) => (
            <DocumentLine
              key={line.purchaseRecordId}
              line={line}
              index={index}
            />
          ))
        ) : (
          <div className="rounded-xl border border-dashed border-[#d7b886] bg-[#fff9ee] p-5 text-sm leading-6 text-[#73521c]">
            该采购单还没有关联材料明细，请回到多维表格核对。
          </div>
        )}

        <div
          className={[
            'flex flex-col gap-2 rounded-xl px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between',
            Math.abs(difference) <= 0.0001
              ? 'bg-[#edf8f2] text-[#22664d]'
              : 'bg-[#fff2ef] text-[#8d3e31]',
          ].join(' ')}
        >
          <span>单据确认金额 {money.format(document.documentAmount)}</span>
          <span className="font-medium">
            {Math.abs(difference) <= 0.0001
              ? '材料明细与单据金额一致'
              : `差额 ${money.format(difference)}，请核对`}
          </span>
        </div>

        {document.ordersText ? (
          <p className="rounded-xl bg-[#f5f7f3] px-4 py-3 text-xs leading-5 text-[#405047]">
            本单有效归入订单：{document.ordersText}。同一张采购单可覆盖多个订单，金额已按订单实际用量分别归集。
          </p>
        ) : (
          <p className="rounded-xl bg-[#fff8e8] px-4 py-3 text-xs leading-5 text-[#76561d]">
            订单归属尚未完整，这张单据的异常材料不会计入订单成本，待采购回到多维表格补齐备料关联。
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function PaymentPanel({ document }: { document: FinanceDocumentDetail }) {
  const updatePayment = useUpdatePayment();
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(
    dayjs().format('YYYY-MM-DD'),
  );

  useEffect(() => {
    setPaidAmount(
      document.paidAmount == null ? '' : String(document.paidAmount),
    );
    setPaymentDate(
      document.paymentDate
        ? dayjs(document.paymentDate).format('YYYY-MM-DD')
        : dayjs().format('YYYY-MM-DD'),
    );
  }, [document]);

  const paid = Number(paidAmount);
  const remaining = Math.max(
    Math.round(
      (document.documentAmount - (Number.isFinite(paid) ? paid : 0)) * 10_000,
    ) / 10_000,
    0,
  );

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden border-[#dce4dc] bg-white">
        <CardContent className="p-0">
          <div className="grid gap-5 bg-[#234737] p-6 text-white lg:grid-cols-[1fr_auto] lg:items-end lg:p-7">
            <div>
              <div className="text-sm text-white/85">
                {document.supplier} · {formatDate(document.orderDate)}
              </div>
              <div className="mt-1 text-2xl font-semibold">
                采购单 {document.documentNumber}
              </div>
              <div className="mt-5 text-sm text-white/85">单据确认金额</div>
              <div className="mt-1 text-4xl font-semibold tabular-nums">
                {money.format(document.documentAmount)}
              </div>
            </div>
            <Badge
              variant="outline"
              className="w-fit border-white/15 bg-white/10 text-white"
            >
              {document.status}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="border-[#cdd7d1] bg-white">
          <CardContent className="p-5">
            <Wallet aria-hidden="true" className="size-5 text-[#3b7761]" />
            <div className="mt-3 text-xs text-[#44544b]">累计实付</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">
              {document.paidAmount == null
                ? '待登记'
                : money.format(document.paidAmount)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-[#cdd7d1] bg-white">
          <CardContent className="p-5">
            <CalendarCheck2
              aria-hidden="true"
              className="size-5 text-[#a47628]"
            />
            <div className="mt-3 text-xs text-[#44544b]">财务确认日期</div>
            <div className="mt-1 text-xl font-semibold">
              {formatDate(document.paymentDate)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-[#cdd7d1] bg-white">
          <CardContent className="p-5">
            <FileCheck2
              aria-hidden="true"
              className="size-5 text-[#596d64]"
            />
            <div className="mt-3 text-xs text-[#44544b]">明细金额核对</div>
            <div className="mt-1 text-xl font-semibold">
              {document.verification || '待核对'}
            </div>
          </CardContent>
        </Card>
      </div>

      <DocumentDetailLines document={document} />

      <Card className="border-[#cdd7d1] bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <BadgeDollarSign
              aria-hidden="true"
              className="size-5 text-[#2b6a55]"
            />
            登记财务实付
          </CardTitle>
          <p className="text-sm leading-6 text-[#405047]">
            实付只代表这笔钱已经支付，不会改写采购成本和订单成本。
          </p>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1.5 text-xs font-medium text-[#3b4c43]">
            累计实付金额
            <Input
              type="number"
              min="0"
              max={document.documentAmount}
              step="0.0001"
              inputMode="decimal"
              value={paidAmount}
              onChange={(event) => setPaidAmount(event.target.value)}
              placeholder="输入截至今天的累计实付"
            />
          </label>
          <div className="space-y-1.5 text-xs font-medium text-[#3b4c43]">
            财务确认日期
            <DateField value={paymentDate} onChange={setPaymentDate} />
          </div>
          <div className="md:col-span-2 flex flex-col gap-4 rounded-xl bg-[#f5f7f3] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs text-[#44544b]">按输入金额计算</div>
              <div className="mt-1 text-sm font-medium">
                尚余 {money.format(remaining)} 待支付
              </div>
            </div>
            <Button
              type="button"
              disabled={updatePayment.isPending}
              onClick={() => {
                const amount = Number(paidAmount);
                if (!Number.isFinite(amount) || amount < 0) return;
                updatePayment.mutate({
                  recordId: document.recordId,
                  payment: { paidAmount: amount, paymentDate },
                });
              }}
            >
              <CheckCircle2 aria-hidden="true" />
              {updatePayment.isPending ? '正在写入…' : '保存实付'}
            </Button>
          </div>
          {updatePayment.isError && (
            <p className="md:col-span-2 rounded-lg bg-[#fff2ef] p-3 text-sm text-[#923c2d]">
              {getApiErrorMessage(updatePayment.error, '财务实付保存失败')}
            </p>
          )}
          {updatePayment.isSuccess && (
            <p className="md:col-span-2 rounded-lg bg-[#edf8f2] p-3 text-sm text-[#24674f]">
              实付已写入多维表格，订单成本保持不变。
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="border-[#cdd7d1] bg-white">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Paperclip aria-hidden="true" className="size-4 text-[#2b6a55]" />
              采购单附件
            </div>
            {document.receipts.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {document.receipts.map((receipt) => (
                  <Button
                    key={`${receipt.name}-${receipt.url}`}
                    asChild
                    variant="outline"
                    className="max-w-full border-[#cdd7d0] bg-[#fbfcfa] text-[#263e34]"
                  >
                    <a
                      href={receipt.url}
                      target="_blank"
                      rel="noreferrer"
                      title={receipt.name}
                    >
                      <span className="max-w-[240px] truncate">
                        {receipt.name}
                      </span>
                      <ExternalLink aria-hidden="true" />
                    </a>
                  </Button>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-xs leading-5 text-[#4f5e56]">
                本采购单未上传采购凭证。
              </p>
            )}
            <p className="mt-3 text-xs leading-5 text-[#4f5e56]">
              付款截图仍在多维表格的“付款凭证”字段归档。
            </p>
          </div>
          <Button asChild variant="outline">
            <a href={BASE_URL} target="_blank" rel="noreferrer">
              打开多维表格
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export default function FinancePaymentPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const requestedId = searchParams.get('documentId') || '';
  const [selectedId, setSelectedId] = useState(requestedId);
  const documents = useDocuments(query);
  const detail = useDocument(selectedId);

  useEffect(() => {
    if (!documents.data) return;
    if (documents.data.length === 0) {
      if (selectedId) setSelectedId('');
      return;
    }
    if (
      requestedId &&
      documents.data.some((item) => item.recordId === requestedId)
    ) {
      if (selectedId !== requestedId) setSelectedId(requestedId);
      return;
    }
    if (!documents.data.some((item) => item.recordId === selectedId)) {
      const nextId = documents.data[0].recordId;
      setSelectedId(nextId);
      setSearchParams({ documentId: nextId }, { replace: true });
    }
  }, [
    documents.data,
    requestedId,
    selectedId,
    setSearchParams,
  ]);

  const selected = useMemo(
    () => documents.data?.find((item) => item.recordId === selectedId),
    [documents.data, selectedId],
  );

  return (
    <div className="space-y-5">
      <div>
        <div className="text-sm font-medium text-[#2b6a55]">财务视图</div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight lg:text-3xl">
          采购金额与实付分开看
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#405047]">
          这里只列出通过新采购流程登记的单据。ERP
          历史采购金额仍在订单成本页查看，避免把需求编号误当成正式采购单。
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <Card className="h-fit border-[#cdd7d1] bg-white xl:sticky xl:top-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">采购单据</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                setQuery(searchInput.trim());
              }}
            >
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="单据号或供应商"
                aria-label="搜索财务采购单据"
              />
              <Button type="submit" size="icon" aria-label="搜索采购单据">
                <Search aria-hidden="true" />
              </Button>
            </form>

            <div className="max-h-[650px] space-y-2 overflow-y-auto pr-1">
              {documents.isLoading &&
                Array.from({ length: 4 }, (_, index) => (
                  <Skeleton key={index} className="h-28 w-full" />
                ))}
              {documents.data?.map((document) => (
                <DocumentItem
                  key={document.recordId}
                  document={document}
                  selected={selectedId === document.recordId}
                  onClick={() => {
                    setSelectedId(document.recordId);
                    setSearchParams(
                      { documentId: document.recordId },
                      { replace: true },
                    );
                  }}
                />
              ))}
              {!documents.isLoading && documents.data?.length === 0 && (
                <div className="rounded-xl bg-[#f5f7f3] p-5 text-sm leading-6 text-[#405047]">
                  还没有新流程登记的采购单。请先从采购登记页提交一张。
                </div>
              )}
              {documents.isError && (
                <div className="rounded-xl bg-[#fff2ef] p-4 text-sm text-[#923c2d]">
                  <CircleAlert
                    aria-hidden="true"
                    className="mr-1 inline size-4"
                  />
                  {getApiErrorMessage(documents.error, '采购单据读取失败')}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <div>
          {selected && detail.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-44 w-full" />
              <div className="grid gap-4 sm:grid-cols-3">
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
              </div>
              <Skeleton className="h-72" />
            </div>
          ) : selected && detail.isError ? (
            <Card className="border-[#edcfc8] bg-[#fff5f2]">
              <CardContent className="p-6 text-sm text-[#8d3e31]">
                {getApiErrorMessage(detail.error, '采购单明细读取失败')}
              </CardContent>
            </Card>
          ) : detail.data ? (
            <PaymentPanel document={detail.data} />
          ) : (
            <Card className="border-dashed border-[#cbd6ce] bg-[#f9faf8]">
              <CardContent className="flex min-h-[360px] flex-col items-center justify-center p-10 text-center">
                <BadgeDollarSign
                  aria-hidden="true"
                  className="size-10 text-[#7d9188]"
                />
                <div className="mt-4 font-medium">选择左侧采购单登记实付</div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
