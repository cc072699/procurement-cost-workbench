import { NavLink, Outlet } from 'react-router-dom';
import {
  BadgeDollarSign,
  BarChart3,
  ClipboardList,
  Menu,
  ReceiptText,
  Shirt,
} from 'lucide-react';

const navigation = [
  { to: '/', label: '订单成本', icon: Shirt, end: true },
  { to: '/purchase', label: '采购登记', icon: ClipboardList },
  { to: '/finance', label: '财务实付', icon: BadgeDollarSign },
  { to: '/dashboard', label: '可视化看板', icon: BarChart3 },
];

export function ProcurementLayout() {
  return (
    <div className="procurement-shell min-h-screen bg-[#f7f9f6] text-[#17221d]">
      <header className="border-b border-[#0f3328] bg-[#143d31] text-white shadow-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-4 px-5 py-3 lg:px-8">
          <NavLink to="/" className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/12 text-[#d7f2e7]">
              <ReceiptText aria-hidden="true" className="size-5" />
            </span>
            <span>
              <span className="block text-base font-semibold tracking-wide">
                汇黎采购协同
              </span>
              <span className="block text-xs font-medium text-[#d8e9df]">
                多维表格唯一数据源
              </span>
            </span>
          </NavLink>

          <nav
            aria-label="采购协同功能"
            className="order-3 flex w-full items-center gap-1 rounded-xl bg-black/10 p-1 md:order-2 md:ml-8 md:w-auto"
          >
            {navigation.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    [
                      'flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors md:flex-none',
                      isActive
                        ? 'bg-white text-[#173a30] shadow-sm'
                        : 'text-[#e0eee7] hover:bg-white/12 hover:text-white',
                    ].join(' ')
                  }
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="ml-auto hidden items-center gap-2 text-xs font-medium text-[#d8e9df] md:flex">
            <Menu aria-hidden="true" className="size-4" />
            四个入口，数据实时读取
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 lg:px-8 lg:py-8">
        <Outlet />
      </main>
    </div>
  );
}
