import React from 'react';
import { ChevronDown } from 'lucide-react';

/** 收合／展開鈕 */
export const CollapseButton: React.FC<{ collapsed: boolean; onToggle: () => void; label: string }> = ({ collapsed, onToggle, label }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={!collapsed}
    aria-label={`${collapsed ? '展開' : '收起'}${label}`}
    title={`${collapsed ? '展開' : '收起'}${label}`}
    className="shrink-0 w-9 h-9 rounded-full border border-separator flex items-center justify-center text-label2 hover:bg-fill active:bg-fill2 cursor-pointer"
  >
    <ChevronDown className={`w-4 h-4 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
  </button>
);
