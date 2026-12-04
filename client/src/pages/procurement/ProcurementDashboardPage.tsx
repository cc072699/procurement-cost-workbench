import {
  AlertCircle,
  BarChart3,
  CircleDollarSign,
  Layers3,
  PackageSearch,
  RefreshCw,
  Shirt,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { useDashboard } from '@/api/procurement';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiErrorMessage } from '@/lib/api-error';
import type { DashboardOrderSummary } from '@shared/procurement.interface';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function percent(value: number, total: number): number {
  return total > 0 ? Math.max(0, Math.min(100, (value / total) * 100)) : 0;
}

function MetricCard({
  label,
  value,
  note,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  icon: typeof CircleDollarSign;
  tone: 'green' | 'amber' | 'slate' | 'white';
}) {
  const toneClass = {
    green: 'border-[#174d3d] bg-[#174d3d] text-white',
    amber: 'border-[#e7d4a9] bg-[#fff8e8] text-[#493511]',
    slate: 'border-[#cbd5cf] bg-[#eef3f0] text-[#263a31]',
    white: 'border-[#d1dbd5] bg-white text-[#1d3028]',
  }[tone];
  const mutedClass =
    tone === 'green' ? 'text-white/80' : 'text-[#4c5d54]';

  return (
    <Card className={`${toneClass} shadow-none`}>
      <CardContent className="p-5">
        <div className={`flex items-center gap-2 text-sm font-medium ${mutedClass}`}>
          <Icon aria-hidden="true" className="size-4" />
          {label}
        </div>
        <div className="mt-3 text-2xl font-bold tabular-nums tracking-tight lg:text-3xl">
          {value}
        </div>
        <p className={`mt-2 text-xs ${mutedClass}`}>{note}</p>
      </CardContent>
    </Card>
  );
}

function CostBar({
  label,
  amount,
  ratio,
  color,
}: {
  label: string;
  amount: number;
  ratio: number;
  color: string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-[#283b32]">{label}</span>
        <span className="font-semibold tabular-nums text-[#17271f]">
          {money.format(amount)} · {ratio.toFixed(1)}%
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-[#e3e9e5]">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${ratio}%` }}
        />
      </div>
    </div>
  );
}

function RankItem({
  order,
  index,
  maxCost,
}: {
  order: DashboardOrderSummary;
  index: number;
  maxCost: number;
}) {
  const width = maxCost > 0 ? (order.totalCost / maxCost) * 100 : 0;
  return (
    <div className="grid items-center gap-3 sm:grid-cols-[30px_120px_minmax(0,1fr)_130px]">
      <span
        className={[
          'grid size-7 place-items-center rounded-full text-xs font-bold',
          index < 3
            ? 'bg-[#d9eee4] text-[#1b6248]'
            : 'bg-[#edf1ee] text-[#526159]',
        ].join(' ')}
      >
        {index + 1}
      </span>
      <div className="min-w-0">
        <div className="font-semibold text-[#1f3229]">{order.orderNo}</div>
        <div className="truncate text-xs text-[#526159]">
          {order.styleName}
        </div>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-[#e7ece8]">
        <div
          className="h-full min-w-1 rounded-full bg-[#27745a]"
          style={{ width: `${Math.max(width, 1)}%` }}
        />
      </div>
      <div className="text-right font-semibold tabular-nums text-[#1d3027]">
        {money.format(order.totalCost)}
      </div>
    </div>
  );
}

export default function ProcurementDashboardPage() {
  const dashboard = useDashboard();

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="text-sm font-semibold text-[#23654c]">
            经营摘要
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#16261f] lg:text-3xl">
            可视化看板
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[#3f5148]">
            汇总全部 ERP 订单的材料采购成本。金额按订单实际用量归集，单价与采购单可逐条追溯。
          </p>
        </div>
        {dashboard.data && (
          <Badge
            variant="outline"
            className="w-fit border-[#adc9bb] bg-[#edf7f2] px-3 py-1.5 text-[#175640]"
          >
            已汇总 {dashboard.data.orderCount} 个订单
          </Badge>
        )}
      </div>

      {dashboard.isLoading && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-36" />
            ))}
          </div>
          <Skeleton className="h-80" />
        </div>
      )}

      {dashboard.isError && (
        <Card className="border-[#d9aaa0] bg-[#fff6f3]">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 text-[#7f3428]">
              <AlertCircle aria-hidden="true" className="mt-0.5 size-5" />
              <div>
                <div className="font-semibold">看板汇总读取失败</div>
                <p className="mt-1 text-sm">
                  {getApiErrorMessage(dashboard.error, '请稍后重试')}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => void dashboard.refetch()}
            >
              <RefreshCw aria-hidden="true" />
              重新读取
            </Button>
          </CardContent>
        </Card>
      )}

      {dashboard.data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="已归集采购成本"
              value={money.format(dashboard.data.totalCost)}
              note="主料 + 辅料 + 待分类"
              icon={CircleDollarSign}
              tone="green"
            />
            <MetricCard
              label="已有采购成本的订单"
              value={`${dashboard.data.ordersWithCost} 个`}
              note={`共 ${dashboard.data.orderCount} 个订单，其余待采购或待归集`}
              icon={BarChart3}
              tone="white"
            />
            <MetricCard
              label="主料成本"
              value={money.format(dashboard.data.mainMaterialCost)}
              note="按 ERP 费用类别汇总"
              icon={Shirt}
              tone="slate"
            />
            <MetricCard
              label="辅料与待分类"
              value={money.format(
                dashboard.data.auxiliaryCost +
                  dashboard.data.pendingCategoryCost,
              )}
              note={`辅料 ${money.format(dashboard.data.auxiliaryCost)}`}
              icon={PackageSearch}
              tone="amber"
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(300px,.72fr)_minmax(0,1.28fr)]">
            <Card className="border-[#cfd9d3] bg-white">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Layers3
                    aria-hidden="true"
                    className="size-5 text-[#23654c]"
                  />
                  成本构成
                </CardTitle>
                <p className="text-sm text-[#44564d]">
                  三类金额合计等于订单已归集采购成本。
                </p>
              </CardHeader>
              <CardContent className="space-y-5">
                <CostBar
                  label="主料"
                  amount={dashboard.data.mainMaterialCost}
                  ratio={percent(
                    dashboard.data.mainMaterialCost,
                    dashboard.data.totalCost,
                  )}
                  color="bg-[#27745a]"
                />
                <CostBar
                  label="辅料"
                  amount={dashboard.data.auxiliaryCost}
                  ratio={percent(
                    dashboard.data.auxiliaryCost,
                    dashboard.data.totalCost,
                  )}
                  color="bg-[#c08a2e]"
                />
                <CostBar
                  label="待分类"
                  amount={dashboard.data.pendingCategoryCost}
                  ratio={percent(
                    dashboard.data.pendingCategoryCost,
                    dashboard.data.totalCost,
                  )}
                  color="bg-[#6a7770]"
                />
                <div className="rounded-xl border border-[#d5ddd8] bg-[#f5f8f6] p-4">
                  <div className="text-xs font-semibold text-[#35483f]">
                    采购覆盖
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-4">
                    <span className="text-2xl font-bold tabular-nums text-[#19382b]">
                      {percent(
                        dashboard.data.ordersWithCost,
                        dashboard.data.orderCount,
                      ).toFixed(1)}
                      %
                    </span>
                    <span className="text-xs text-[#44564d]">
                      已有采购成本 / 全部订单
                    </span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#dfe6e1]">
                    <div
                      className="h-full rounded-full bg-[#27745a]"
                      style={{
                        width: `${percent(
                          dashboard.data.ordersWithCost,
                          dashboard.data.orderCount,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-[#cfd9d3] bg-white">
              <CardHeader className="flex-row items-start justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <BarChart3
                      aria-hidden="true"
                      className="size-5 text-[#23654c]"
                    />
                    采购成本前 8 个订单
                  </CardTitle>
                  <p className="mt-1 text-sm text-[#44564d]">
                    一眼定位采购金额最高的订单，点击可查看完整明细。
                  </p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link to="/">查看单笔订单</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {dashboard.data.topOrders.length > 0 ? (
                  <div className="space-y-5">
                    {dashboard.data.topOrders.map((order, index) => (
                      <RankItem
                        key={`${order.orderNo}-${index}`}
                        order={order}
                        index={index}
                        maxCost={dashboard.data?.topOrders[0]?.totalCost ?? 0}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#b9c7bf] p-8 text-center text-sm text-[#43554c]">
                    暂无已归集采购成本。
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="rounded-xl border border-[#cbd6d0] bg-[#f6f9f7] px-4 py-3 text-xs leading-5 text-[#3e5147]">
            口径说明：本看板统计材料采购成本，不含人工、制造费用、物流及其他生产成本；采购数量不等于生产实际耗用，财务实付单独登记，不改写订单成本。
          </div>
        </>
      )}
    </div>
  );
}
