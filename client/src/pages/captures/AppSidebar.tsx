import React from 'react';
import {
  BookOpen,
  Calculator,
  Database,
  MessageSquareText,
  MessagesSquare,
  RefreshCw,
  Shirt,
} from 'lucide-react';

export type NavModule = 'workbench' | 'customers' | 'quotes' | 'archive' | 'knowledge' | 'samples';

export interface NavItem {
  key: NavModule;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: '业务管理',
    items: [
      {
        key: 'workbench',
        label: '销售工作台',
        description: '跟进单个客户，查看需求与最近消息',
        icon: MessageSquareText,
      },
      {
        key: 'customers',
        label: '客户台账',
        description: '全部客户档案与跟进阶段',
        icon: Database,
      },
      {
        key: 'quotes',
        label: '商机与核价',
        description: '核价规则、报价记录与历史报价',
        icon: Calculator,
      },
    ],
  },
  {
    label: '资料协同',
    items: [
      {
        key: 'archive',
        label: '聊天档案',
        description: '按联系人查看已归档的聊天记录',
        icon: MessagesSquare,
      },
      {
        key: 'samples',
        label: '样衣库',
        description: '样衣检索、图片识别与 AI 改款',
        icon: Shirt,
      },
      {
        key: 'knowledge',
        label: '知识库配置',
        description: '问答、文档与报价规则维护',
        icon: BookOpen,
      },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export function getNavItem(key: NavModule): NavItem {
  return NAV_ITEMS.find((item) => item.key === key) || NAV_ITEMS[0];
}

interface AppSidebarProps {
  activeModule: NavModule;
  onNavigate: (module: NavModule) => void;
  connectionLabel: string;
  connectionDetail: string;
  connected: boolean;
  live: boolean;
  syncing: boolean;
  onSyncNow: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  activeModule,
  onNavigate,
  connectionLabel,
  connectionDetail,
  connected,
  live,
  syncing,
  onSyncNow,
}) => {
  return (
    <aside className="flex w-[216px] shrink-0 flex-col bg-gradient-to-b from-[#0a3a78] to-[#062b5d] text-white">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-4">
        <div className="flex size-9 items-center justify-center rounded-lg bg-white/12 ring-1 ring-white/20">
          <Shirt className="size-4.5" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold tracking-tight">汇黎服饰</div>
          <div className="mt-0.5 truncate text-[12px] text-white/65">外贸客户协同台</div>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="mb-1.5 px-2.5 text-[12px] font-medium tracking-wider text-white/55">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={item.description}
                    onClick={() => onNavigate(item.key)}
                    className={`flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors ${
                      active
                        ? 'bg-white font-semibold text-[#0a3a78] shadow-sm'
                        : 'text-white/78 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className={`size-4 shrink-0 ${active ? 'text-[#0a3a78]' : 'text-white/65'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2" title={connectionDetail}>
            <span
              className={`size-2 shrink-0 rounded-full ${
                live ? 'bg-[#4bca81]' : connected ? 'bg-amber-300' : 'bg-white/30'
              }`}
            />
            <span className="truncate text-[13px] text-white/80">{connectionLabel}</span>
          </div>
          {connected && (
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncNow}
              title="立即同步 WhatsApp 消息"
              className="rounded p-1 text-white/55 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
        <div className="mt-1.5 truncate text-[12px] text-white/55">汇黎服饰 · 客户专用</div>
      </div>
    </aside>
  );
};
