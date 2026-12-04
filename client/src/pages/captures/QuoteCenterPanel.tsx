import React, { useState } from 'react';
import { ArrowUpDown, Check, ClipboardCopy, ExternalLink, FolderSync, Maximize2, Minimize2, Plus, RotateCw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuoteRuleEditor } from './QuoteRuleEditor';
import { QuoteSourceAssistant } from './QuoteSourceAssistant';
import { applyQuoteImport, createQuoteDraft, type QuoteImportResult } from '@shared/quote-import';
import { quoteRuleProblems } from '@shared/quote-calculator';
import {
  quoteRuleSchema,
  QUOTE_RECORD_STATUSES,
  QUOTE_RECORD_STATUS_LABELS,
  type BitableConnectionStatus,
  type BitableSyncResult,
  type HistoricalQuote,
  type QuoteRecordStatus,
  type QuoteRule,
  type WorkspaceState,
} from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface QuoteCenterPanelProps {
  workspace: WorkspaceState;
  saving: boolean;
  onSaveWorkspace: (next: WorkspaceState) => Promise<WorkspaceState>;
  onSaveQuoteRecord: (quote: HistoricalQuote, syncToBitable?: boolean) => void;
  bitableStatus?: BitableConnectionStatus;
  bitableSyncing?: boolean;
  onSyncQuotes?: (ids?: string[]) => Promise<BitableSyncResult>;
}

function displayQuoteCode(value: string): string {
  if (value.length <= 24) return value;
  return `${value.slice(0, 12)}…${value.slice(-6)}`;
}

export const QuoteCenterPanel: React.FC<QuoteCenterPanelProps> = ({
  workspace,
  saving,
  onSaveWorkspace,
  bitableStatus,
  bitableSyncing,
  onSyncQuotes,
}) => {
  const [subTab, setSubTab] = useState<'rules' | 'history'>('rules');
  const initialRule = workspace.quoteRules.find(rule => !rule.isDemo);
  const [ruleDraft, setRuleDraft] = useState<QuoteRule | null>(initialRule || null);
  const [aiBusy, setAiBusy] = useState(false);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [notice, setNotice] = useState('');
  const [syncError, setSyncError] = useState('');
  const [ruleError, setRuleError] = useState('');

  const persist = async (next: WorkspaceState, message: string): Promise<boolean> => {
    setNotice(''); setRuleError('');
    try { await onSaveWorkspace(next); setNotice(message); return true; }
    catch (error) { setRuleError(error instanceof Error ? error.message : '保存失败，请重试'); return false; }
  };

  const selectRule = (rule: QuoteRule): void => {
    setImportWarnings([]); setNotice(''); setRuleError('');
    setRuleDraft({
      ...rule,
      tiers: rule.tiers.map((t) => ({ ...t })),
      addons: rule.addons.map((a) => ({ ...a })),
      tradeTermDeltas: { ...rule.tradeTermDeltas },
    });
  };

  const handleAddRule = (): void => {
    setRuleDraft(createQuoteDraft()); setImportWarnings([]); setNotice(''); setRuleError('');
  };

  const handlePrepared = (result: QuoteImportResult, text: string, sourceName: string): void => {
    const next = applyQuoteImport(ruleDraft, result, text, sourceName);
    setRuleDraft(next); setImportWarnings(result.warnings); setRuleError('');
    setNotice('已填入草稿，请核对后保存'); setAiBusy(false);
  };

  const handleSaveCurrentRule = async (): Promise<void> => {
    if (!ruleDraft) return;
    const parsed = quoteRuleSchema.safeParse(ruleDraft);
    if (!parsed.success) {
      setRuleError('请检查字段：' + parsed.error.issues.map(issue => `${issue.path.join('.')} ${issue.message}`).join('；'));
      setNotice(''); return;
    }
    const problems = quoteRuleProblems(parsed.data);
    if (parsed.data.enabled && problems.length) { setRuleError(problems.join('；')); setNotice(''); return; }
    const exists = workspace.quoteRules.some(rule => rule.id === parsed.data.id);
    const nextRules = exists ? workspace.quoteRules.map(rule => rule.id === parsed.data.id ? parsed.data : rule)
      : [parsed.data, ...workspace.quoteRules];
    await persist({ ...workspace, quoteRules: nextRules, updatedAt: new Date().toISOString() },
      parsed.data.enabled ? '团队报价规则已保存并启用' : '团队报价规则已保存为草稿');
  };

  const handleDeleteRule = async (id: string): Promise<void> => {
    const nextRules = workspace.quoteRules.filter(rule => rule.id !== id);
    if (nextRules.length === workspace.quoteRules.length || await persist({ ...workspace, quoteRules: nextRules,
      updatedAt: new Date().toISOString() }, '规则已删除')) {
      setRuleDraft(null); setImportWarnings([]);
    }
  };

  const handleStatusChange = (quoteId: string, status: QuoteRecordStatus): void => {
    const nextQuotes = workspace.historicalQuotes.map((q) =>
      q.id === quoteId ? { ...q, status } : q,
    );
    void persist({ ...workspace, historicalQuotes: nextQuotes, updatedAt: new Date().toISOString() }, '报价状态已保存');
  };

  const handleSyncQuotes = async (ids?: string[]): Promise<void> => {
    if (!onSyncQuotes) {
      setSyncError('报价同步尚未接入，请刷新页面');
      return;
    }
    setSyncError('');
    try {
      const result = await onSyncQuotes(ids);
      if (result.failed > 0) {
        setSyncError(result.errors[0]?.message || `有 ${result.failed} 条报价同步失败`);
        return;
      }
      setNotice(
        result.total === 0
          ? '没有可同步的真实报价，演示数据已跳过'
          : `已同步 ${result.synced} 条报价到多维表`,
      );
    } catch (error: unknown) {
      setSyncError(`同步失败：${error instanceof Error ? error.message : '请稍后重试'}`);
    }
  };

  const syncedQuotes = workspace.historicalQuotes.filter(
    (quote) => quote.bitableSyncStatus === 'synced',
  ).length;
  const failedQuotes = workspace.historicalQuotes.filter(
    (quote) => quote.bitableSyncStatus === 'failed',
  ).length;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* 顶部子导航栏 */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex rounded-md bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => setSubTab('rules')}
              className={`rounded px-3 py-1 font-medium ${
                subTab === 'rules' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              报价规则
            </button>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => setSubTab('history')}
              className={`rounded px-3 py-1 font-medium ${
                subTab === 'history' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              历史报价 ({workspace.historicalQuotes.length})
            </button>
          </div>
          {notice && <span className="text-xs text-emerald-700">{notice}</span>}
          {ruleError && <span role="alert" className="text-sm text-red-600">{ruleError}</span>}
        </div>

        {subTab === 'rules' && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={saving || aiBusy}
              onClick={handleAddRule}
              className="h-8 text-xs"
            >
              <Plus className="size-3.5" />
              手动新建
            </Button>
            <Button
              size="sm"
              disabled={saving || aiBusy || !ruleDraft}
              onClick={handleSaveCurrentRule}
              className="h-8 bg-slate-900 text-xs text-white hover:bg-slate-800"
            >
              <Check className="size-3.5" />
              {ruleDraft?.enabled ? '保存并启用' : '保存草稿'}
            </Button>
          </div>
        )}
      </div>

      {subTab === 'rules' ? (
        <div className="flex min-h-0 flex-1 bg-slate-50/70">
          <aside className="w-52 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-3">
            <p className="px-2 pt-2 text-xs font-medium text-slate-500">团队报价规则</p>
            <p className="px-2 pb-2 text-[11px] text-slate-400">保存后对所有同事生效</p>
            {workspace.quoteRules.filter(rule => !rule.isDemo).map(rule => <button type="button" key={rule.id}
              disabled={aiBusy} onClick={() => selectRule(rule)}
              className={`mb-1 block w-full rounded-lg px-3 py-3 text-left text-sm transition-colors ${ruleDraft?.id === rule.id ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'}`}>
              <span className="block truncate font-medium">{rule.name}</span>
              <span className="mt-1 block text-xs opacity-60">{rule.enabled ? '已启用' : '草稿'} · {rule.currency}</span>
            </button>)}
            {!workspace.quoteRules.some(rule => !rule.isDemo) && <p className="px-2 py-3 text-sm leading-6 text-slate-400">暂无自有规则，可用资料生成第一份草稿。</p>}
            {workspace.quoteRules.some(rule => rule.isDemo) && <details className="mt-5 border-t border-slate-100 pt-3">
              <summary className="cursor-pointer px-2 text-xs text-slate-400">旧演示规则</summary>
              {workspace.quoteRules.filter(rule => rule.isDemo).map(rule => <button type="button" key={rule.id} disabled={aiBusy}
                className="mt-2 block w-full truncate rounded px-2 py-2 text-left text-xs text-slate-400 hover:bg-slate-50" onClick={() => selectRule(rule)}>{rule.name}</button>)}
            </details>}
          </aside>
          <main className="min-w-0 flex-1 overflow-y-auto p-5 lg:p-6">
            <div className="mx-auto max-w-4xl space-y-4">
              <QuoteSourceAssistant key={ruleDraft?.id || 'start'} rule={ruleDraft} onPrepared={handlePrepared} onBusy={setAiBusy} />
              {importWarnings.length > 0 && <div className="rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <p className="font-medium">还需核对</p><ul className="mt-1 list-inside list-disc space-y-1">{importWarnings.map((item, index) => <li key={index}>{item}</li>)}</ul>
              </div>}
              {ruleDraft && <fieldset disabled={aiBusy} className="min-w-0"><QuoteRuleEditor key={ruleDraft.id} rule={ruleDraft} onChange={setRuleDraft} saving={saving || aiBusy}
                onDelete={() => void handleDeleteRule(ruleDraft.id)} /></fieldset>}
            </div>
          </main>
        </div>
      ) : (
        /* 历史报价记录表 */
        <div className={`flex flex-col flex-1 overflow-hidden bg-white ${isFullscreen ? 'fixed inset-0 z-50 p-4' : ''}`}>
          {/* 历史报价表头 */}
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 px-4">
            <div className="flex items-center gap-3">
              <h3 className="text-sm font-semibold tracking-tight text-slate-900">历史商业报价明细表</h3>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                共 {workspace.historicalQuotes.length} 笔 · 已同步 {syncedQuotes} 笔
                {failedQuotes > 0 ? ` · 失败 ${failedQuotes} 笔` : ''}
              </span>
              {notice && <span className="text-xs text-emerald-700">{notice}</span>}
              {syncError && <span className="text-xs text-red-600">{syncError}</span>}
            </div>
            <div className="flex items-center gap-1.5 text-slate-500">
              {bitableStatus?.baseUrl && (
                <UniversalLink
                  to={bitableStatus.baseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-blue-600 hover:bg-blue-50"
                >
                  打开台账
                  <ExternalLink className="size-3" />
                </UniversalLink>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={saving || bitableSyncing || !bitableStatus?.quotesReady}
                onClick={() => void handleSyncQuotes()}
                className="h-8 text-xs"
                title={bitableStatus?.quotesReady ? '同步全部真实报价到多维表' : '报价表尚未连接'}
              >
                <FolderSync className="size-3.5" />
                {bitableSyncing ? '同步中...' : '同步报价'}
              </Button>
              <button
                type="button"
                onClick={() => setNotice('报价台账已刷新')}
                title="刷新数据"
                className="rounded p-1.5 hover:bg-slate-100 hover:text-slate-900"
              >
                <RotateCw className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setNotice('列显示已锁定')}
                title="列设置"
                className="rounded p-1.5 hover:bg-slate-100 hover:text-slate-900"
              >
                <SlidersHorizontal className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsFullscreen((prev) => !prev)}
                title={isFullscreen ? '退出全屏' : '全屏预览'}
                className="rounded p-1.5 hover:bg-slate-100 hover:text-slate-900"
              >
                {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </button>
            </div>
          </div>

          <div className="relative flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#f4f7fb] text-slate-700">
                <tr>
                  <th className="px-4 py-3 font-semibold">
                    <div className="flex items-center justify-between gap-1">
                      <span>报价单号 / 客户名称</span>
                      <ArrowUpDown className="size-3 text-slate-400" />
                    </div>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <div className="flex items-center justify-between gap-1">
                      <span>报价状态</span>
                      <ArrowUpDown className="size-3 text-slate-400" />
                    </div>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <div className="flex items-center justify-between gap-1">
                      <span>报价品类类型</span>
                      <ArrowUpDown className="size-3 text-slate-400" />
                    </div>
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    <div className="flex items-center justify-between gap-1">
                      <span>数量 / 条款</span>
                      <ArrowUpDown className="size-3 text-slate-400" />
                    </div>
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    <div className="flex items-center justify-end gap-1">
                      <span>核算金额</span>
                      <ArrowUpDown className="size-3 text-slate-400" />
                    </div>
                  </th>
                  <th className="px-4 py-3 font-semibold">多维表同步</th>
                  <th className="px-4 py-3 text-center font-semibold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {workspace.historicalQuotes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      暂无历史报价记录
                    </td>
                  </tr>
                ) : (
                  workspace.historicalQuotes.map((q) => {
                    const quoteCode = displayQuoteCode(q.id);
                    return (
                      <tr key={q.id} className="hover:bg-[#f9fafc] transition-colors">
                        <td className="px-4 py-3 font-mono">
                          <div className="font-semibold text-slate-900" title={q.id}>
                            {quoteCode}
                          </div>
                          <div className="text-[11px] text-slate-500 font-sans">
                            {q.customerName}
                            {q.company ? <span> · {q.company}</span> : null}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {q.status === 'accepted' ? (
                            <span className="inline-flex items-center rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              通过
                            </span>
                          ) : q.status === 'expired' ? (
                            <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                              已过期
                            </span>
                          ) : q.status === 'negotiating' ? (
                            <span className="inline-flex items-center rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              洽谈中
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                              待审
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[12px] font-medium text-slate-700">
                            {q.productName}
                          </span>
                          {q.specDetail ? <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-xs">{q.specDetail}</div> : null}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {q.quantity.toLocaleString()} 件 · {q.tradeTerm}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                          {q.currency} {q.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3">
                          {q.bitableSyncStatus === 'synced' ? (
                            <span className="inline-flex items-center rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              已同步
                            </span>
                          ) : q.bitableSyncStatus === 'failed' ? (
                            <span
                              className="inline-flex items-center rounded bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700"
                              title={q.lastSyncError || '同步失败'}
                            >
                              同步失败
                            </span>
                          ) : q.bitableSyncStatus === 'updated' ? (
                            <span className="inline-flex items-center rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                              待更新
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              未同步
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              disabled={bitableSyncing || !bitableStatus?.quotesReady}
                              onClick={() => void handleSyncQuotes([q.id])}
                              className="text-xs text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              同步
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(q.quoteTextEn || q.quoteTextZh);
                                setNotice('已复制该条历史报价单');
                              }}
                              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline"
                            >
                              <ClipboardCopy className="size-3" />
                              复制
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
