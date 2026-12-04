import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, KeyRound, Square, RotateCw, Trash2, ArrowUp } from 'lucide-react';
import type { ChartTabMode, EarthlyBranch, ZiweiChartData } from '../types/ziwei';
import {
  AiExplainError,
  aiReady,
  buildChartContext,
  buildQuestion,
  explainChart,
  loadThreads,
  clearThreads,
  saveThread,
  threadKey,
  TOPICS,
  listGeminiModels,
  pickDefaultModel,
  testGeminiModel,
  loadAiSettings,
  saveAiSettings,
  type AiSettings,
  type ExplainHandle,
  type GeminiModel,
  type Threads,
  type TopicId,
  type Turn,
} from '../utils/aiExplain';

const FOLLOW_UP_MAX = 5; // 每段解說最多追問幾次

interface AiExplainPanelProps {
  chart: ZiweiChartData;
  mode: ChartTabMode;
  selectedBranch: EarthlyBranch | null;
}

type Phase = 'idle' | 'thinking' | 'streaming' | 'done' | 'error';

const MODE_NAME: Record<ChartTabMode, string> = { feixing: '飛星盤', sanhe: '三合盤', sihua: '四化盤' };

// 只認「## 標題」「- 條列」「**粗體**」，其他照原文顯示 (不用 innerHTML，AI 回的字不會被當成網頁程式碼)
function renderInline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? <strong key={i} className="font-semibold text-label">{part.slice(2, -2)}</strong>
      : part,
  );
}

function renderAnswer(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (!bullets.length) return;
    out.push(
      <ul key={`ul-${out.length}`} className="space-y-1.5 pl-1">
        {bullets.map((b, i) => (
          <li key={i} className="flex gap-2">
            <span aria-hidden className="mt-[0.6em] shrink-0 w-1.5 h-1.5 rounded-full bg-label3" />
            <span>{renderInline(b)}</span>
          </li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (/^[-*•]\s+/.test(line)) {
      bullets.push(line.replace(/^[-*•]\s+/, ''));
      continue;
    }
    flush();
    if (!line) continue;
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h) out.push(<h4 key={`h-${out.length}`} className="pt-2 text-[17px] font-medium text-label">{renderInline(h[1])}</h4>);
    else out.push(<p key={`p-${out.length}`}>{renderInline(line)}</p>);
  }
  flush();
  return out;
}

export const AiExplainPanel: React.FC<AiExplainPanelProps> = ({ chart, mode, selectedBranch }) => {
  const [settings, setSettings] = useState<AiSettings>(loadAiSettings);
  const [editingKey, setEditingKey] = useState(false);
  // 設定表單的暫存值
  const [keyDraft, setKeyDraft] = useState('');
  const [models, setModels] = useState<GeminiModel[]>([]);
  const [modelDraft, setModelDraft] = useState(settings.geminiModel);
  const [checking, setChecking] = useState(false);
  // 查詢成功但清單是空的：改成讓使用者自己輸入模型名稱
  const [manualModel, setManualModel] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  // 解說紀錄：同一個畫面、同一個問題看過就直接顯示，不再花額度
  const [threads, setThreads] = useState<Threads>(loadThreads);
  const [topic, setTopic] = useState<TopicId | null>(null);
  // 正在跑的那一段 (畫面換了也繼續顯示，直到跑完)
  const [live, setLive] = useState<{ key: string; turns: Turn[] } | null>(null);
  const [followUp, setFollowUp] = useState('');
  const handleRef = useRef<ExplainHandle | null>(null);

  // 離開頁面時停掉還在跑的請求
  useEffect(() => () => handleRef.current?.abort(), []);

  const selected = selectedBranch ? chart.palaces.find((p) => p.branch === selectedBranch) : null;
  const context = buildChartContext(chart, mode, selectedBranch);
  const busy = phase === 'thinking' || phase === 'streaming';
  const ready = aiReady(settings);

  const keyFor = (t: TopicId | null) => threadKey(context, buildQuestion(chart, mode, selectedBranch, t));
  const currentKey = keyFor(topic);
  // 跑的時候顯示正在跑的；否則顯示這個畫面存過的
  const shown = busy && live ? live : live?.key === currentKey ? live : threads[currentKey] ? { key: currentKey, turns: threads[currentKey].turns } : null;
  const answerTurns = shown?.turns ?? [];
  const hasAnswer = answerTurns.some((t) => t.role === 'model' && t.text);
  // 顯示的是之前存的紀錄 (不是這次開頁面後跑的)
  const fromCache = !busy && !!shown && live?.key !== shown.key;
  const followUps = answerTurns.filter((t) => t.role === 'user').length - 1;

  const send = (key: string, turns: Turn[]) => {
    handleRef.current?.abort();
    setPhase('thinking');
    setError('');
    setLive({ key, turns });
    let full = ''; // 串流到目前的全文，跑完時存進紀錄
    const handle = explainChart(settings, context, turns, (text) => {
      full = text;
      setPhase('streaming');
      setLive({ key, turns: [...turns, { role: 'model', text }] });
    });
    handleRef.current = handle;
    handle.done.then(
      () => {
        if (handleRef.current !== handle) return;
        setPhase('done');
        if (full) setThreads(saveThread(key, [...turns, { role: 'model', text: full }]));
      },
      (e: unknown) => {
        if (handleRef.current !== handle) return;
        setPhase('error');
        setError(e instanceof AiExplainError ? e.message : '發生未知錯誤');
        // 追問失敗：把問題放回輸入框，對話退回上一步
        if (turns.length > 1) {
          setFollowUp(turns[turns.length - 1].text);
          setLive({ key, turns: turns.slice(0, -1) });
        } else {
          setLive(null);
        }
        // 金鑰錯或模型不能用：直接打開設定，模型的話順便重新查清單
        if (e instanceof AiExplainError && (e.kind === 'auth' || e.kind === 'model')) {
          setKeyDraft('');
          setModelDraft(settings.geminiModel);
          setEditingKey(true);
          if (e.kind === 'model') void checkGemini(e.message);
        }
      },
    );
  };

  /** 解說；看過的直接顯示紀錄，force 才重新問 */
  const run = (t: TopicId | null = topic, force = false) => {
    if (!ready || busy) return;
    setTopic(t);
    setError('');
    const key = keyFor(t);
    if (!force && threads[key]) {
      setLive(null);
      setPhase('done');
      return;
    }
    send(key, [{ role: 'user', text: buildQuestion(chart, mode, selectedBranch, t) }]);
  };

  const ask = () => {
    const q = followUp.trim();
    if (!q || !shown || busy || followUps >= FOLLOW_UP_MAX) return;
    setFollowUp('');
    send(shown.key, [...shown.turns, { role: 'user', text: q }]);
  };

  const stop = () => {
    handleRef.current?.abort();
    handleRef.current = null;
    setPhase(hasAnswer ? 'done' : 'idle');
  };

  const commit = (next: AiSettings) => {
    setError(saveAiSettings(next) ? '' : '瀏覽器不允許存資料（可能是無痕模式），金鑰只會保留到關閉頁面');
    setSettings(next);
    if (phase === 'error') setPhase('idle');
  };

  const openSettings = () => {
    setKeyDraft('');
    setModelDraft(settings.geminiModel);
    setEditingKey(true);
  };

  // 已存的金鑰 (表單沒填新的就沿用)
  const effectiveKey = keyDraft.trim() || settings.geminiKey;

  // 用金鑰查模型清單，預設選最新的正式版 Flash (較快較便宜)
  const checkGemini = async (keepMessage?: string) => {
    if (!effectiveKey) return;
    setChecking(true);
    setError(keepMessage ?? '');
    try {
      const list = await listGeminiModels(effectiveKey);
      setModels(list);
      setManualModel(!list.length);
      if (list.length && (keepMessage || !list.some((m) => m.id === modelDraft))) {
        // 原本的模型不能用時，改選另一個
        const others = keepMessage ? list.filter((m) => m.id !== settings.geminiModel) : list;
        setModelDraft(pickDefaultModel(others.length ? others : list));
      }
      if (!list.length) setError('Google 沒有回傳可用的模型清單，請在下方直接輸入模型名稱（可在 Google AI Studio 查到）');
    } catch (e) {
      setModels([]);
      setError(e instanceof AiExplainError ? e.message : '查詢模型失敗');
    } finally {
      setChecking(false);
    }
  };

  const canSave = !!effectiveKey && !!modelDraft;

  const [testing, setTesting] = useState(false);
  const saveKey = async () => {
    if (!canSave || testing) return;
    setTesting(true);
    setError('');
    try {
      await testGeminiModel(effectiveKey, modelDraft);
    } catch (e) {
      setError(e instanceof AiExplainError ? e.message : '測試失敗，請換一個模型');
      setTesting(false);
      return;
    }
    setTesting(false);
    commit({ geminiKey: effectiveKey, geminiModel: modelDraft });
    setKeyDraft('');
    setEditingKey(false);
  };

  const removeKey = () => {
    commit({ geminiKey: '', geminiModel: '' });
    setModels([]);
    setModelDraft('');
    setKeyDraft('');
    setEditingKey(true);
  };

  const pill = 'h-11 px-5 rounded-full text-[15px] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  const primary = `${pill} bg-accent text-on-accent font-medium enabled:hover:brightness-95 enabled:active:brightness-90`;
  const outline = `${pill} border border-separator text-label enabled:hover:bg-fill enabled:active:bg-fill2`;

  const showKeyForm = !ready || editingKey;
  const providerName = `Gemini（${settings.geminiModel}）`;

  return (
    <section id="ai-explain" aria-label="AI 解說" className="w-full max-w-5xl rounded-[28px] bg-card p-4 sm:p-5 font-apple">
      <div className="flex flex-wrap items-center gap-3">
        <span className="shrink-0 w-11 h-11 rounded-full bg-panel text-white dark:bg-accent dark:text-on-accent flex items-center justify-center">
          <Sparkles className="w-[18px] h-[18px]" />
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="text-[22px] font-light tracking-tight text-label">AI 解說</h3>
          <p className="text-[13px] text-label3 line-clamp-2">
            {ready && !showKeyForm ? `${providerName}・` : ''}{MODE_NAME[mode]}・{selected ? `${selected.name}（${selected.stem}${selected.branch}）` : '未選宮位'}・
            {chart.userInfo.activeFlowCycleInfo ?? '本命盤'}
          </p>
        </div>
        {!showKeyForm && (
          <div className="w-full sm:w-auto flex gap-2">
            {busy ? (
              <button type="button" onClick={stop} className={`flex-1 sm:flex-none ${outline}`}>
                <Square className="w-4 h-4" /> 停止
              </button>
            ) : (
              <button type="button" onClick={() => run(topic, hasAnswer)} className={`flex-1 sm:flex-none ${primary}`}>
                {hasAnswer ? <RotateCw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                {hasAnswer ? '重新解說' : '解說目前畫面'}
              </button>
            )}
            <button
              type="button"
              onClick={openSettings}
              disabled={busy}
              aria-label="AI 設定"
              title={`AI 設定（目前用 ${providerName}）`}
              className="shrink-0 w-11 h-11 rounded-full border border-separator flex items-center justify-center text-label2 enabled:hover:bg-fill enabled:active:bg-fill2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {showKeyForm && (
        <div className="mt-4 rounded-[20px] bg-grouped p-4 space-y-3">
          <div>
            <label htmlFor="ai-key" className="block text-[15px] text-label">
              貼上你的 Gemini API 金鑰
            </label>
            <p className="mt-1 text-[13px] text-label3 leading-relaxed">
              到 Google AI Studio（aistudio.google.com）建立金鑰。金鑰只存在這台裝置，直接送到 Google，不會經過其他伺服器，費用由你的帳號支付。共用電腦請不要存。
            </p>
            <input
              id="ai-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={keyDraft}
              onChange={(e) => { setKeyDraft(e.target.value); setModels([]); }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                if (!models.length) void checkGemini();
                else void saveKey();
              }}
              placeholder={settings.geminiKey ? '已存金鑰（要換再貼新的）' : 'AIza…'}
              className="mt-2 w-full h-11 rounded-full bg-card px-5 text-[15px] text-label placeholder:text-label3 outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div>
              <div className="flex items-center gap-2">
                <label htmlFor="ai-model" className="flex-1 text-[15px] text-label">模型</label>
                <button
                  type="button"
                  onClick={() => void checkGemini()}
                  disabled={!effectiveKey || checking}
                  className="h-9 px-4 rounded-full border border-separator text-[13px] text-label enabled:hover:bg-fill enabled:active:bg-fill2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {checking ? '查詢中…' : models.length ? '重新查詢' : '用金鑰查詢可用模型'}
                </button>
              </div>
              {manualModel ? (
                <input
                  id="ai-model"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={modelDraft}
                  onChange={(e) => setModelDraft(e.target.value.trim().replace(/^models\//, ''))}
                  placeholder="輸入模型名稱，例如 AI Studio 上顯示的 gemini-…"
                  className="mt-2 w-full h-11 rounded-full bg-card px-5 text-[15px] text-label placeholder:text-label3 outline-none focus:ring-2 focus:ring-accent"
                />
              ) : (
              <select
                id="ai-model"
                value={modelDraft}
                onChange={(e) => setModelDraft(e.target.value)}
                disabled={!models.length && !modelDraft}
                className="mt-2 w-full h-11 rounded-full bg-card px-5 text-[15px] text-label outline-none focus:ring-2 focus:ring-accent appearance-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {!models.length && <option value={modelDraft}>{modelDraft || '先查詢可用模型'}</option>}
                {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              )}
              <p className="mt-1 text-[12px] text-label3">名稱有 Flash 的較快、較便宜；Pro 較仔細。各模型的價格請看 Google 的說明。</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void saveKey()} disabled={!canSave || testing} className={`flex-1 sm:flex-none ${primary}`}>
              {testing ? '測試模型中…' : '測試並存在這台裝置'}
            </button>
            {ready && (
              <button type="button" onClick={() => { setEditingKey(false); setKeyDraft(''); setError(''); }} className={`flex-1 sm:flex-none ${outline}`}>取消</button>
            )}
          </div>
          {Object.keys(threads).length > 0 && (
            <button
              type="button"
              onClick={() => { clearThreads(); setThreads({}); setLive(null); setPhase('idle'); }}
              className="h-9 px-4 rounded-full text-[13px] text-label2 hover:bg-fill active:bg-fill2 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> 清除這台裝置的 AI 解說紀錄（{Object.keys(threads).length} 段）
            </button>
          )}
          {settings.geminiKey && (
            <button type="button" onClick={removeKey} className="h-9 px-4 rounded-full text-[13px] text-danger hover:bg-danger/10 active:bg-danger/20 flex items-center gap-1.5 cursor-pointer">
              <Trash2 className="w-3.5 h-3.5" /> 刪除已存的 Gemini 金鑰
            </button>
          )}
        </div>
      )}

      {!showKeyForm && (
        <div className="mt-4">
          <p className="text-[13px] text-label3">只看</p>
          <div className="mt-1.5 grid grid-cols-5 gap-1.5">
          {[{ id: null, label: '整體' }, ...TOPICS].map((t) => {
            const on = topic === t.id;
            const seen = !!threads[keyFor(t.id)];
            return (
              <button
                key={t.label}
                type="button"
                disabled={busy}
                aria-pressed={on}
                onClick={() => run(t.id)}
                title={seen ? '解說過了，點一下直接看' : `解說目前時程的${t.label}`}
                className={`h-9 px-1 rounded-full text-[14px] whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  on ? 'bg-panel text-white dark:bg-accent dark:text-on-accent' : 'bg-grouped text-label enabled:hover:bg-fill'
                }`}
              >
                {t.label}{seen && !on ? ' ✓' : ''}
              </button>
            );
          })}
          </div>
        </div>
      )}

      {!showKeyForm && phase !== 'thinking' && !hasAnswer && (
        <p className="mt-3 text-[14px] text-label3 leading-relaxed">
          先選好流運（或點一個宮位），再按「解說目前畫面」或上面的「只看」。AI 只會收到命盤的星曜與宮位，不會收到姓名、生日和備註。
        </p>
      )}

      {error && <p role="alert" className="mt-4 text-[14px] text-danger">{error}</p>}

      {hasAnswer && (
        <div aria-live="polite" className="mt-4 space-y-2.5 text-[15px] leading-relaxed text-label2">
          {fromCache && !busy && (
            <p className="text-[12px] text-label3">之前解說過這個畫面，直接顯示紀錄（沒有再用額度）。要新的請按「重新解說」。</p>
          )}
          {answerTurns.slice(1).map((t, i) =>
            t.role === 'user' ? (
              <p key={i} className="ml-auto w-fit max-w-[85%] mt-4 rounded-[18px] bg-grouped px-4 py-2 text-label">{t.text}</p>
            ) : (
              <div key={i} className="space-y-2.5">{renderAnswer(t.text)}</div>
            ),
          )}
          {phase === 'streaming' && <span aria-hidden className="inline-block w-2 h-4 align-middle bg-label3 animate-pulse" />}
        </div>
      )}

      {phase === 'thinking' && (
        <p role="status" className="mt-4 flex items-center gap-2 text-[14px] text-label3">
          <span className="w-2 h-2 rounded-full bg-accent animate-pulse" /> AI 正在看盤，通常要十幾秒…
        </p>
      )}

      {/* 追問 */}
      {!showKeyForm && hasAnswer && !busy && shown?.key === currentKey && (
        followUps < FOLLOW_UP_MAX ? (
          <form
            className="mt-4 flex items-center gap-2"
            onSubmit={(e) => { e.preventDefault(); ask(); }}
          >
            <input
              type="text"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              maxLength={200}
              placeholder="還想問什麼？例如：要注意哪幾個月？"
              aria-label="追問"
              className="flex-1 min-w-0 h-11 rounded-full bg-grouped px-5 text-[15px] text-label placeholder:text-label3 outline-none focus:ring-2 focus:ring-accent"
            />
            <button
              type="submit"
              disabled={!followUp.trim()}
              aria-label="送出追問"
              className="shrink-0 w-11 h-11 rounded-full bg-accent text-on-accent flex items-center justify-center cursor-pointer enabled:hover:brightness-95 enabled:active:brightness-90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          </form>
        ) : (
          <p className="mt-4 text-[13px] text-label3">這段已經追問 {FOLLOW_UP_MAX} 次，要再問請按「重新解說」開新的一段。</p>
        )
      )}
    </section>
  );
};
