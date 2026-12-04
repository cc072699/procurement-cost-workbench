import React, { useState } from 'react';
import { toast } from 'sonner';
import { apiErrorText } from '@/utils/api-error';
import type { WorkspaceState } from '@shared/api.interface';
import { DocumentKnowledgePanel } from './knowledge/DocumentKnowledgePanel';
import { QaKnowledgePanel } from './knowledge/QaKnowledgePanel';
import { SearchPolicyPanel } from './knowledge/SearchPolicyPanel';
import { defaultSearchProfiles } from '@shared/knowledge-engine';

export interface KnowledgePanelProps {
  workspace: WorkspaceState;
  saving: boolean;
  onSaveWorkspace: (next: WorkspaceState) => Promise<WorkspaceState>;
}
export const KnowledgeConfigPanel: React.FC<KnowledgePanelProps> = (props) => {
  const [tab, setTab] = useState<'docs' | 'qa' | 'web'>('docs');
  const demo = props.workspace.knowledgeMode === 'demo';
  const tabs = [
    {
      key: 'docs' as const,
      label: '文档来源',
      count: props.workspace.docBindings.length,
    },
    {
      key: 'qa' as const,
      label: '标准问答',
      count: props.workspace.knowledgeItems.length,
    },
    {
      key: 'web' as const,
      label: '联网核实',
      count:
        props.workspace.webSearchConfig.profiles?.length ??
        defaultSearchProfiles().length,
    },
  ];
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f4f6f9]">
      <div className="shrink-0 border-b border-slate-200 bg-white px-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1" role="tablist">
            {tabs.map(({ key, label, count }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`inline-flex h-11 items-center gap-2 border-b-2 px-3 text-[13px] font-medium transition ${
                  tab === key
                    ? 'border-[#0a3a78] text-[#0a3a78]'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
                <span
                  className={`inline-flex min-w-5 items-center justify-center rounded px-1 py-0.5 text-[11px] ${
                    tab === key
                      ? 'bg-blue-50 text-[#0a3a78]'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[12px] text-slate-600">团队共享</span>
            <label className="flex items-center gap-2 text-[12px] font-medium text-slate-700">
              知识模式
              <select
                aria-label="知识使用模式"
                disabled={props.saving}
                value={props.workspace.knowledgeMode || 'production'}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-[13px] text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                onChange={(event) => {
                  void props.onSaveWorkspace({
                    ...props.workspace,
                    knowledgeMode: event.target.value as
                      | 'production'
                      | 'demo',
                  }).catch((error) => toast.error(apiErrorText(error)));
                }}
              >
                <option value="production">正式知识</option>
                <option value="demo">MOCK 演示知识</option>
              </select>
            </label>
          </div>
        </div>
        {demo && (
          <p className="pb-2 text-[12px] text-amber-700">
            当前仅使用演示资料，不作为真实企业承诺。
          </p>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
          {tab === 'docs' && <DocumentKnowledgePanel {...props} />}
          {tab === 'qa' && <QaKnowledgePanel {...props} />}
          {tab === 'web' && <SearchPolicyPanel {...props} />}
        </div>
      </div>
    </div>
  );
};
