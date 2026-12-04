import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  ExternalLink,
  Layers3,
  PackageCheck,
  Search,
  Shirt,
  WalletCards,
} from 'lucide-react';

import { useOrder, useOrders, useProcurementHealth } from '@/api/procurement';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorMessage } from '@/lib/api-error';
import type { OrderDetail, OrderListItem } from '@shared/procurement.interface';

const BASE_URL =
  'https://icnokrxuxiqu.feishu.cn/base/NdD9bgR5RagNars9q7hcB3pRnkb';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

function MetricCard({
  label,
  value,
  icon: Icon,
  emphasis = false,
}: {
  label: string;
  value: string;
  icon: typeof CircleDollarSign;
  emphasis?: boolean;
}) {
  return (
    <Card
      data-ai-section-type="card-stat"
      className={
        emphasis
          ? 'border-[#214f41] bg-[#214f41] text-white shadow-lg shadow-[#214f41]/10'
          : 'border-[#cdd7d1] bg-white'
      }
    >
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-sm opacity-70">
          <Icon aria-hidden="true" className="size-4" />
          {label}
        </div>
        <div className="mt-3 text-2xl font-semibold tabular-nums tracking-tight lg:text-3xl">
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function OrderResult({
  order,
  selected,
  onSelect,
}: {
  order: OrderListItem;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`查看订单 ${order.orderNo}`}
      aria-pressed={selected}
      onClick={onSelect}
      className={[
        'w-full rounded-xl border p-4 text-left transition-colors',
        selected
          ? 'border-[#2f6755] bg-[#edf7f2]'
          : 'border-[#cdd7d1] bg-white hover:border-[#aabdb4]',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold text-[#18352c]">{order.orderNo}</div>
          <div className="mt-1 truncate text-sm text-[#405047]">
            {order.styleName}
          </div>
        </div>
        <ArrowRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-[#4b5b52]" />
      </div>
      <div className="mt-4 text-lg font-semibold tabular-nums text-[#173a30]">
        {money.format(order.totalCost)}
      </div>
    </button>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-28 w-full" />
      <div className="grid gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}

function OrderDetailPanel({ order }: { order: OrderDetail }) {
  const costParts = [
    { label: '主料', value: order.mainMaterialCost, color: 'bg-[#236b56]' },
    { label: '辅料', value: order.auxiliaryCost, color: 'bg-[#b68b35]' },
    { label: '待分类', value: order.pendingCategoryCost, color: 'bg-[#7d8983]' },
  ];

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden border-[#dce4dc] bg-white">
        <CardContent className="p-0">
          <div className="flex flex-col gap-5 bg-[#183d32] p-6 text-white lg:flex-row lg:items-end lg:justify-between lg:p-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="border-white/10 bg-white/10 text-white">
                  订单 {order.orderNo}
                </Badge>
                <Badge className="border-white/10 bg-white/10 text-white">
                  {order.styleName}
                </Badge>
              </div>
              <div className="mt-5 text-sm text-white/85">
                已归集采购成本
              </div>
              <div className="mt-1 text-4xl font-semibold tabular-nums tracking-tight lg:text-5xl">
                {money.format(order.totalCost)}
              </div>
            </div>
            <div className="max-w-md rounded-xl bg-white/8 p-4 text-sm leading-6 text-white/88">
              <div className="flex items-start gap-2">
                <WalletCards aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {order.paymentStatus || '财务实付信息待核对'}
              </div>
            </div>
          </div>

          <div className="grid gap-5 p-6 lg:grid-cols-2 lg:p-7">
            <div>
              <div className="mb-3 text-sm font-medium text-[#35473e]">
                成本构成
              </div>
              <div className="space-y-3">
                {costParts.map((part) => {
                  const ratio =
                    order.totalCost > 0
                      ? Math.max((part.value / order.totalCost) * 100, 0)
                      : 0;
                  return (
                    <div key={part.label}>
                      <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                        <span>{part.label}</span>
                        <span className="font-semibold tabular-nums">
                          {money.format(part.value)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#eef1ed]">
                        <div
                          className={`h-full rounded-full ${part.color}`}
                          style={{ width: `${Math.min(ratio, 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-[#f6f8f5] p-4">
                <div className="flex items-center gap-2 text-xs text-[#44544b]">
                  <PackageCheck aria-hidden="true" className="size-4" />
                  ERP 备料需求
                </div>
                <div className="mt-2 text-sm font-medium leading-6">
                  {order.requiredQuantityText || '暂无可统计用量'}
                </div>
              </div>
              <div className="rounded-xl bg-[#f6f8f5] p-4">
                <div className="flex items-center gap-2 text-xs text-[#44544b]">
                  <Layers3 aria-hidden="true" className="size-4" />
                  已登记采购用量
                </div>
                <div className="mt-2 text-sm font-medium leading-6">
                  {order.purchasedQuantityText || '暂无有效采购量'}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="采购总成本" value={money.format(order.totalCost)} icon={CircleDollarSign} emphasis />
        <MetricCard label="主料" value={money.format(order.mainMaterialCost)} icon={Shirt} />
        <MetricCard label="辅料" value={money.format(order.auxiliaryCost)} icon={PackageCheck} />
        <MetricCard label="待分类" value={money.format(order.pendingCategoryCost)} icon={AlertCircle} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,.6fr)]">
        <Card className="border-[#cdd7d1] bg-white">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">本单采购明细</CardTitle>
            <p className="text-sm text-[#405047]">
              每笔费用已按订单实际用量归集，可直接对采购单和供应商。
            </p>
          </CardHeader>
          <CardContent>
            {order.purchaseDetails.length > 0 ? (
              <div className="space-y-3">
                {order.purchaseDetails.map((detail, index) => (
                  <div
                    key={`${detail}-${index}`}
                    className="flex items-start gap-3 rounded-xl border border-[#e7ebe6] bg-[#fbfcfa] p-4"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#e9f3ee] text-xs font-semibold text-[#236b56]">
                      {index + 1}
                    </span>
                    <p className="break-words text-sm leading-6 text-[#33443c]">
                      {detail}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#ccd6cf] p-8 text-center text-sm text-[#44544b]">
                这个订单还没有通过校验的采购明细。
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="border-[#cdd7d1] bg-white">
            <CardHeader>
              <CardTitle className="text-base">数据完整度</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm leading-6 text-[#4d5b54]">
              <div className="flex items-start gap-2">
                <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#b17a2b]" />
                {order.completeness || '暂无完整性提示'}
              </div>
              <p className="rounded-lg bg-[#f5f7f3] p-3 text-xs leading-5 text-[#405047]">
                {order.quantityNote}
              </p>
            </CardContent>
          </Card>

          <Card className="border-[#cdd7d1] bg-white">
            <CardContent className="p-5">
              <div className="text-sm font-medium">继续核对原始记录</div>
              <p className="mt-2 text-xs leading-5 text-[#44544b]">
                ERP 备料、采购明细和费用归集仍在同一个多维表格中维护。
              </p>
              <Button asChild variant="outline" className="mt-4 w-full">
                <a href={BASE_URL} target="_blank" rel="noreferrer">
                  打开多维表格
                  <ExternalLink aria-hidden="true" />
                </a>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function OrderCostPage() {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [selectedOrderNo, setSelectedOrderNo] = useState('');
  const health = useProcurementHealth();
  const orders = useOrders(query);
  const detail = useOrder(selectedOrderNo);

  useEffect(() => {
    if (!orders.data?.length) {
      if (!query && selectedOrderNo) setSelectedOrderNo('');
      return;
    }
    if (!selectedOrderNo) {
      setSelectedOrderNo(orders.data[0].orderNo);
    }
  }, [orders.data, query, selectedOrderNo]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="text-sm font-medium text-[#2b6a55]">老板视图</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight lg:text-3xl">
            选一个订单，直接看采购成本
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#405047]">
            金额来自订单实际用量分摊；采购数量、ERP 需求量和财务实付分开显示，不混算。
          </p>
        </div>
        <Badge
          variant="outline"
          className={
            health.isSuccess
              ? 'border-[#b9d8cb] bg-[#edf8f2] text-[#216248]'
              : health.isError
                ? 'border-[#efd0c9] bg-[#fff2ef] text-[#a33f2d]'
                : 'border-[#d7dfd9] bg-white text-[#405047]'
          }
        >
          {health.isSuccess ? (
            <CheckCircle2 aria-hidden="true" className="mr-1 size-3.5" />
          ) : (
            <AlertCircle aria-hidden="true" className="mr-1 size-3.5" />
          )}
          {health.isSuccess
            ? '多维表格已连接'
            : health.isError
              ? '多维表格连接待检查'
              : '正在检查数据连接'}
        </Badge>
      </div>

      {health.isError && (
        <div className="rounded-xl border border-[#edcfc8] bg-[#fff5f2] px-4 py-3 text-sm text-[#8d3e31]">
          {getApiErrorMessage(health.error, '暂时无法读取多维表格')}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="h-fit border-[#cdd7d1] bg-white xl:sticky xl:top-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">查找订单</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const next = searchInput.trim();
                setQuery(next);
                if (/^\d+$/.test(next)) setSelectedOrderNo(next);
              }}
            >
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="订单号或款号"
                aria-label="搜索订单号或款号"
              />
              <Button type="submit" size="icon" aria-label="搜索订单">
                <Search aria-hidden="true" />
              </Button>
            </form>

            <div className="max-h-[620px] space-y-2 overflow-y-auto pr-1">
              {orders.isLoading &&
                Array.from({ length: 5 }, (_, index) => (
                  <Skeleton key={index} className="h-24 w-full" />
                ))}
              {orders.isError && (
                <p className="rounded-lg bg-[#fff2ef] p-3 text-sm text-[#963b2c]">
                  {getApiErrorMessage(orders.error, '订单读取失败')}
                </p>
              )}
              {orders.data?.map((order) => (
                <OrderResult
                  key={order.recordId}
                  order={order}
                  selected={selectedOrderNo === order.orderNo}
                  onSelect={() => {
                    setSelectedOrderNo(order.orderNo);
                    setSearchInput(order.orderNo);
                  }}
                />
              ))}
              {!orders.isLoading && orders.data?.length === 0 && (
                <p className="rounded-lg bg-[#f5f7f3] p-4 text-sm text-[#405047]">
                  没有找到匹配订单。可以直接输入完整订单号。
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <div>
          {detail.isLoading && <DetailSkeleton />}
          {detail.isError && (
            <Card className="border-[#edcfc8] bg-[#fff5f2]">
              <CardContent className="p-6 text-sm text-[#8d3e31]">
                {getApiErrorMessage(detail.error, '订单成本读取失败')}
              </CardContent>
            </Card>
          )}
          {detail.data && <OrderDetailPanel order={detail.data} />}
          {!selectedOrderNo && !orders.isLoading && orders.data?.length === 0 && (
            <Card className="border-[#cdd7d1] bg-white">
              <CardContent className="p-8 text-sm text-[#405047]">
                当前暂无订单数据。同步 ERP 新备料单进入多维表格后，订单与材料成本会自动出现在左侧列表中。
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
