import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ChartTabMode, FlowSelection, PalaceName, ZiweiChartData } from '../types/ziwei';
import { getThisYearFlow } from '../utils/ziweiEngine';
import { useCollapsed } from '../utils/useCollapsed';
import { CollapseButton } from './CollapseButton';
import { buildMonths, buildTimeline, selectionForYear, type Tone, type YearMark } from '../utils/yearTimeline';

interface YearTimelineProps {
  data: ZiweiChartData; // 本命盤
  mode: ChartTabMode;
  selection: FlowSelection;
  onChange: (sel: FlowSelection) => void;
  /** 命盤上目前選的宮 (本命宮名) */
  selectedPalace: PalaceName | null;
  onSelectPalace: (name: PalaceName) => void;
}

const TONE: Record<Exclude<Tone, 'plain'>, { label: string; color: string }> = {
  good: { label: '順', color: 'var(--c-ok)' },
  focus: { label: '重心', color: '#d98a1f' },
  care: { label: '多留意', color: 'var(--c-danger)' },
};
const SHOW: Exclude<Tone, 'plain'>[] = ['care', 'focus', 'good'];

const Marks: React.FC<{
  marks: YearMark[];
  unit: string;
  selectedPalace: PalaceName | null;
  onSelectPalace: (name: PalaceName) => void;
}> = ({ marks, unit, selectedPalace, onSelectPalace }) => {
  const notable = SHOW.flatMap((t) => marks.filter((m) => m.tone === t));
  const plain = marks.filter((m) => m.tone === 'plain');
  return (
    <>
        {notable.length > 0 ? (
          <ul className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-x-4">
            {notable.map((m) => (
              <li key={m.palace}>
                <button
                  type="button"
                  onClick={() => onSelectPalace(m.palace)}
                  aria-pressed={selectedPalace === m.palace}
                  title="在命盤上標出這一宮"
                  className={`w-full flex items-stretch gap-3 py-1.5 px-2 -mx-2 rounded-[14px] text-left cursor-pointer transition-colors ${
                    selectedPalace === m.palace ? 'bg-card ring-1 ring-separator' : 'hover:bg-fill'
                  }`}
                >
                <span className="w-1 shrink-0 rounded-full" style={{ background: TONE[m.tone as Exclude<Tone, 'plain'>].color }} />
                <span className="min-w-0">
                  <span className="block text-[12px] text-label3">
                    {m.domain}（{m.palace === '命宮' ? '命宮' : `${m.palace}宮`}）{m.isFocus && m.tone !== 'focus' ? `・${unit}重心` : ''}
                  </span>
                  <span className="block text-[15px] text-label leading-snug">{m.text}</span>
                </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[15px] text-label2">{unit === '今年' ? '這一年' : '這個月'}整體平穩</p>
        )}

        {plain.length > 0 && (
          <div className="mt-2 pt-2 border-t border-separator flex flex-wrap items-center gap-1.5 text-[12px] text-label3">
            照平常步調：
            {plain.map((m) => (
              <button
                key={m.palace}
                type="button"
                onClick={() => onSelectPalace(m.palace)}
                aria-pressed={selectedPalace === m.palace}
                className={`h-7 px-2.5 rounded-full cursor-pointer ${
                  selectedPalace === m.palace ? 'bg-card text-label ring-1 ring-separator' : 'hover:bg-fill hover:text-label'
                }`}
              >
                {m.domain}
              </button>
            ))}
          </div>
        )}
    </>
  );
};

export const YearTimeline: React.FC<YearTimelineProps> = ({ data, mode, selection, onChange, selectedPalace, onSelectPalace }) => {
  const years = useMemo(() => buildTimeline(data), [data]);
  const thisYear = getThisYearFlow(data)?.year ?? null;
  const current = selection.year ?? thisYear ?? years[0]?.year;
  const idx = Math.max(0, years.findIndex((y) => y.year === current));
  const year = years[idx];
  const strip = years.slice(Math.max(0, idx - 6), idx + 7);
  const stripRef = useRef<HTMLDivElement>(null);
  const [collapsed, toggle] = useCollapsed('timeline');
  const months = useMemo(() => (year ? buildMonths(data, year.year) : []), [data, year]);
  // 流月：預設跟命盤上選的月份一致；換年份時清掉
  const [month, setMonth] = useState<number | null>(selection.month);
  const [monthYear, setMonthYear] = useState(current);
  if (monthYear !== current) {
    setMonthYear(current);
    setMonth(selection.month);
  }
  const monthData = month ? months[month - 1] : null;

  // 把選中的年份捲到中間 (只捲年份列，不動整頁)
  useEffect(() => {
    const box = stripRef.current;
    const el = box?.querySelector<HTMLElement>('[data-active="true"]');
    if (!box || !el) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    box.scrollTo({ left: box.scrollLeft + (r.left - b.left) - (b.width - r.width) / 2, behavior: 'smooth' });
  }, [current, collapsed]);

  if (!year) return null;
  const notable = SHOW.flatMap((t) => year.marks.filter((m) => m.tone === t));
  const picked = selection.year === year.year;

  return (
    <section aria-label="年份時間線" className="w-full max-w-5xl rounded-[28px] bg-card p-4 sm:p-5 mb-4 font-apple">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex items-center gap-2 min-w-0">
          <CollapseButton collapsed={collapsed} onToggle={toggle} label="年份時間線" />
          <div className="min-w-0">
            <h3 className="text-[17px] text-label">年份時間線</h3>
            <p className="text-[13px] text-label3">
              {collapsed
                ? `${year.year}：${notable.length ? `${notable.length} 個方面有起伏` : '整體平穩'}`
                : '點一個年份，看那年各方面的走向'}
            </p>
          </div>
        </div>
        {!collapsed && <div className="flex items-center gap-3 text-[12px] text-label2">
          {SHOW.map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <i className="w-2 h-2 rounded-full" style={{ background: TONE[t].color }} />
              {TONE[t].label}
            </span>
          ))}
        </div>}
      </div>

      {!collapsed && (<>
      {/* 年份列 */}
      <div ref={stripRef} className="mt-3 -mx-4 sm:-mx-5 px-4 sm:px-5 flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {strip.map((y) => {
          const active = y.year === year.year;
          const count = (t: Tone) => y.marks.filter((m) => m.tone === t).length;
          return (
            <button
              key={y.year}
              type="button"
              data-active={active}
              onClick={() => onChange(selectionForYear(y))}
              className={`shrink-0 w-[68px] rounded-2xl py-2 text-center cursor-pointer transition-colors ${
                active ? 'bg-panel text-white dark:bg-accent dark:text-on-accent' : 'bg-grouped text-label hover:bg-fill'
              }`}
            >
              <div className="text-[14px] font-medium leading-none tabular-nums">{y.year}</div>
              <div className={`mt-1 text-[11px] ${active ? 'opacity-80' : 'text-label3'}`}>
                {y.age}歲{y.year === thisYear ? '・今年' : ''}
              </div>
              <div className="mt-1.5 flex items-center justify-center gap-1 h-1.5">
                {SHOW.flatMap((t) =>
                  Array.from({ length: Math.min(count(t), 3) }, (_, i) => (
                    <i key={t + i} className="w-1.5 h-1.5 rounded-full" style={{ background: TONE[t].color }} />
                  )),
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* 選中年份的明細 */}
      <div className="mt-3 rounded-[20px] bg-grouped p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-label">
            <span className="text-[17px] font-semibold tabular-nums">{year.year}</span>
            <span className="ml-2 text-[13px] text-label3">{year.stem}{year.branch}年・{year.age}歲</span>
          </p>
          {!picked && (
            <button
              type="button"
              onClick={() => onChange(selectionForYear(year))}
              className="h-8 px-3 rounded-full text-[13px] border border-separator text-label hover:bg-fill cursor-pointer"
            >
              在命盤上看這一年
            </button>
          )}
        </div>

        <Marks marks={year.marks} unit="今年" selectedPalace={selectedPalace} onSelectPalace={onSelectPalace} />

        {/* 流月：這一年 12 個月 */}
        <div className="mt-3 pt-3 border-t border-separator">
          <p className="text-[13px] text-label2">每個月</p>
          <div className="mt-2 grid grid-cols-6 gap-1">
            {months.map((mo) => {
              const on = month === mo.month;
              const count = (t: Tone) => mo.marks.filter((m) => m.tone === t).length;
              return (
                <button
                  key={mo.month}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setMonth(on ? null : mo.month)}
                  className={`rounded-[12px] py-1.5 text-center cursor-pointer transition-colors ${
                    on ? 'bg-panel text-white dark:bg-accent dark:text-on-accent' : 'bg-card text-label hover:bg-fill'
                  }`}
                >
                  <div className="text-[12px] leading-none">{mo.label}</div>
                  <div className="mt-1 flex items-center justify-center gap-0.5 h-1.5">
                    {SHOW.flatMap((t) =>
                      Array.from({ length: Math.min(count(t), 2) }, (_, i) => (
                        <i key={t + i} className="w-1.5 h-1.5 rounded-full" style={{ background: TONE[t].color }} />
                      )),
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          {monthData ? (
            <div className="mt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[15px] text-label">
                  {monthData.label}<span className="ml-1.5 text-[13px] text-label3">{monthData.stem}月</span>
                </p>
                {mode === 'sanhe' && !(picked && selection.month === monthData.month) && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...selectionForYear(year), month: monthData.month })}
                    className="h-8 px-3 rounded-full text-[13px] border border-separator text-label hover:bg-fill cursor-pointer"
                  >
                    在命盤上看這個月
                  </button>
                )}
              </div>
              <Marks marks={monthData.marks} unit="這個月" selectedPalace={selectedPalace} onSelectPalace={onSelectPalace} />
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-label3">點一個月看細節（農曆月）。</p>
          )}
        </div>
      </div>

      <p className="mt-2 text-[12px] text-label3">
        依流年、流月四化落在哪一宮簡單判斷，只是參考；細節請看下方 AI 解說。
      </p>
      </>)}
    </section>
  );
};
