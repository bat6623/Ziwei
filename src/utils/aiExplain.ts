import type { ChartTabMode, EarthlyBranch, Mutagen, PalaceData, Star, ZiweiChartData } from '../types/ziwei';
import { FOUR_MUTAGENS_MAP } from './ziweiEngine';

// AI 設定：使用者自己的金鑰，只存在這台裝置；網站程式碼裡沒有任何金鑰
export interface AiSettings {
  geminiKey: string;
  /** Gemini 的模型名稱，從使用者金鑰查到的清單裡選 */
  geminiModel: string;
}

const SETTINGS_KEY = 'ziwei_ai_settings';
const EMPTY: AiSettings = { geminiKey: '', geminiModel: '' };

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return EMPTY;
    const s = JSON.parse(raw) as Partial<AiSettings> & { claudeKey?: unknown; provider?: unknown };
    const settings: AiSettings = {
      geminiKey: typeof s.geminiKey === 'string' ? s.geminiKey : '',
      geminiModel: typeof s.geminiModel === 'string' ? s.geminiModel : '',
    };
    // 舊版 (1.0.11) 可能存了 Claude 金鑰；功能已移除，順手從裝置上刪掉
    if ('claudeKey' in s || 'provider' in s) saveAiSettings(settings);
    return settings;
  } catch {
    return EMPTY;
  }
}

export function saveAiSettings(s: AiSettings): boolean {
  try {
    if (!s.geminiKey) localStorage.removeItem(SETTINGS_KEY);
    else localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

/** 有金鑰也選好模型才能用 */
export const aiReady = (s: AiSettings) => !!s.geminiKey && !!s.geminiModel;

const MODE_NAME: Record<ChartTabMode, string> = { feixing: '飛星盤', sanhe: '三合盤', sihua: '四化盤' };
const ZHI: EarthlyBranch[] = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const shift = (b: EarthlyBranch, n: number) => ZHI[(ZHI.indexOf(b) + n + 12) % 12];

const starText = (s: Star) => {
  const tags = [s.brightness, s.mutagen && `生年化${s.mutagen}`].filter(Boolean);
  return tags.length ? `${s.name}(${tags.join('，')})` : s.name;
};

const list = (stars: Star[]) => (stars.length ? stars.map(starText).join('、') : '無');

/**
 * 把目前畫面整理成給 AI 讀的文字。
 * 不放姓名、生日、備註：解說用不到，也不需要把個資送出去。
 */
export function buildChartContext(chart: ZiweiChartData, mode: ChartTabMode, selected: EarthlyBranch | null): string {
  const u = chart.userInfo;
  const byBranch = (b: EarthlyBranch) => chart.palaces.find((p) => p.branch === b)!;
  const findStar = (name: string) => chart.palaces.find((p) => [...p.mainStars, ...p.luckyStars].some((s) => s.name === name));
  const label = (p: PalaceData) => `${p.name}(${p.stem}${p.branch})`;
  const age = new Date().getFullYear() - (u.lunarBirthYear ?? new Date().getFullYear()) + 1;
  const ming = chart.palaces.find((p) => p.name === '命宮')!;

  const lines: string[] = [];
  lines.push(`盤面：${MODE_NAME[mode]}`);
  lines.push(`命主：${u.yinyangGender}，${u.fiveElementElement}，命主星${u.masterStar}，身主星${u.bodyMasterStar}，子年斗君${u.ziDou}，今年虛歲約${age}`);
  lines.push(`八字：${u.fourPillars.year} ${u.fourPillars.month} ${u.fourPillars.day} ${u.fourPillars.time}`);
  lines.push('');
  lines.push('十二宮（從命宮起，逆時針）：');
  for (let i = 0; i < 12; i++) {
    const p = byBranch(shift(ming.branch, -i));
    const extra = [p.isBodyPalace && '身宮', p.isLaiYinPalace && '來因宮', p.mainStars.length === 0 && '空宮(借對宮主星)']
      .filter(Boolean).join('、');
    lines.push(
      `- ${label(p)}${extra ? `［${extra}］` : ''} 大限${p.decadalRange[0]}~${p.decadalRange[1]}歲｜主星：${list(p.mainStars)}｜吉星：${list(p.luckyStars)}｜煞星：${list(p.badStars)}｜雜曜：${p.minorStars.map((s) => s.name).join('、') || '無'}｜長生十二神：${p.changsheng}`,
    );
  }

  // 每一宮宮干的自化 (化回本宮) 與化入對宮
  const selfLines: string[] = [];
  for (const p of chart.palaces) {
    for (const [m, starName] of Object.entries(FOUR_MUTAGENS_MAP[p.stem]) as [Mutagen, string][]) {
      const t = findStar(starName);
      if (!t) continue;
      if (t.branch === p.branch) selfLines.push(`${label(p)} 自化${m}（${starName}）`);
      else if (t.branch === shift(p.branch, 6)) selfLines.push(`${label(p)} 化${m}入對宮${label(t)}（${starName}）`);
    }
  }
  lines.push('');
  lines.push(`宮干自化：${selfLines.length ? selfLines.join('；') : '無'}`);

  if (selected) {
    const s = byBranch(selected);
    const sanfang = [6, 4, 8].map((n) => label(byBranch(shift(selected, n))));
    lines.push('');
    lines.push(`使用者目前點選的宮位：${label(s)}；三方四正：對宮 ${sanfang[0]}、三合 ${sanfang[1]}、${sanfang[2]}`);
    const fly = (Object.entries(FOUR_MUTAGENS_MAP[s.stem]) as [Mutagen, string][]).map(([m, starName]) => {
      const t = findStar(starName);
      return `化${m}→${starName}${t ? `在${label(t)}` : '(盤中無此星)'}`;
    });
    lines.push(`此宮宮干「${s.stem}」飛化：${fly.join('、')}`);
  }

  if (u.activeFlowCycleInfo) {
    lines.push('');
    lines.push(`使用者選的流運：${u.activeFlowCycleInfo}`);
    const flowPalaces = chart.palaces
      .filter((p) => p.dynamicDecadalName || p.flowLevelName)
      .map((p) => `${label(p)}=${[p.dynamicDecadalName, p.flowLevelName].filter(Boolean).join('、')}`);
    if (flowPalaces.length) lines.push(`流運宮位對照：${flowPalaces.join('；')}`);
    const flowMut = chart.palaces.flatMap((p) => (p.flowMutagens ?? []).map((fm) => `${fm.level === '大' ? '大限' : `流${fm.level}`}化${fm.mutagen}：${fm.starName}在${label(p)}`));
    if (flowMut.length) lines.push(`流運四化：${flowMut.join('；')}`);
    const decadal = chart.palaces.filter((p) => p.decadalStars?.length).map((p) => `${label(p)}：${p.decadalStars!.join('、')}`);
    if (decadal.length) lines.push(`大限流曜：${decadal.join('；')}`);
  } else {
    lines.push('');
    lines.push('使用者沒有選流運，看的是本命盤。');
  }
  return lines.join('\n');
}

/** 常用問題：只看某一方面 (對應的宮位一起告訴 AI) */
export const TOPICS = [
  { id: 'work', label: '工作', palace: '官祿' },
  { id: 'love', label: '感情', palace: '夫妻' },
  { id: 'money', label: '金錢', palace: '財帛' },
  { id: 'health', label: '健康', palace: '疾厄' },
] as const;
export type TopicId = (typeof TOPICS)[number]['id'];

/** 依目前畫面決定要 AI 回答什麼：只講所選時程的重點 */
export function buildQuestion(chart: ZiweiChartData, mode: ChartTabMode, selected: EarthlyBranch | null, topicId: TopicId | null = null): string {
  const topic = TOPICS.find((t) => t.id === topicId);
  const s = !topic && selected ? chart.palaces.find((p) => p.branch === selected) : null;
  const flow = chart.userInfo.activeFlowCycleInfo;
  const scope = flow ? `所選時程（${flow}）` : '本命盤';
  const focus = [
    topic ? `只看「${topic.label}」這方面（${topic.palace}宮和它的三方四正）` : '',
    s ? `只看「${s.name}」這方面` : '',
    mode === 'feixing' && s ? `可參考「${s.name}」宮干飛化` : '',
    mode === 'sihua' ? (flow ? '可參考這段時間的四化' : '可參考生年四化') : '',
  ].filter(Boolean).join('，');
  return [
    `只解說${scope}的重點${focus ? `，${focus}` : ''}。`,
    flow
      ? '不要講個性、本命格局或其他時段，只講這段時間會遇到什麼、要把握什麼、要留意什麼。'
      : '只講命盤最重要的幾個特點，不要逐宮介紹。',
  ].join('');
}

// ---------- 對話與解說紀錄 ----------

export interface Turn {
  role: 'user' | 'model';
  text: string;
}

/** 同一個畫面 + 同一個問題 = 同一段對話 */
// 解說寫法改版時加 1，舊紀錄就不會再顯示 (v2：2026-12-04 改成完全白話)
const PROMPT_VERSION = 2;
export const threadKey = (context: string, question: string) => `v${PROMPT_VERSION}\n${question}\n${context}`;

const THREADS_KEY = 'ziwei_ai_threads';
const THREADS_MAX = 30; // 只留最近 30 段，避免塞爆瀏覽器空間

export type Threads = Record<string, { turns: Turn[]; at: number }>;

export function loadThreads(): Threads {
  try {
    const raw = localStorage.getItem(THREADS_KEY);
    return raw ? (JSON.parse(raw) as Threads) : {};
  } catch {
    return {};
  }
}

/** 刪掉這台裝置上所有的解說紀錄 */
export function clearThreads(): void {
  try {
    localStorage.removeItem(THREADS_KEY);
  } catch {
    // 沒存過或不能存，都當作已清除
  }
}

/** 存一段完成的對話；回傳整理後 (超過上限就刪最舊的) 的全部紀錄 */
export function saveThread(key: string, turns: Turn[]): Threads {
  const all = { ...loadThreads(), [key]: { turns, at: Date.now() } };
  const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, THREADS_MAX);
  const next = Object.fromEntries(keep);
  try {
    localStorage.setItem(THREADS_KEY, JSON.stringify(next));
  } catch {
    // 存不了 (無痕模式等) 就只留在這次開啟的頁面
  }
  return next;
}

const SYSTEM_PROMPT = `你是會看紫微斗數的朋友，對方完全不懂命理，你要用聊天的方式告訴他重點。

寫作方式：
- 一律用繁體中文，稱對方「你」。
- 讀者不懂紫微：回答裡不要出現星曜名稱、宮位名稱、四化（化祿、化權、化科、化忌）、三方四正、大限、流年這些詞。
  命盤資料裡的術語你自己看懂就好，寫出來要翻成生活上的事，例如「官祿宮化忌」寫成「工作上壓力比較大」。
- 句子要短，一句不超過 25 個字。用日常說法，不用「格局、能量、磁場、運勢起伏」這類抽象詞。
- 每一點都講清楚「會遇到什麼」和「可以怎麼做」，舉生活上的例子，例如「換工作前先多問幾個人」。
- 只根據使用者提供的命盤資料解說，不要自己補星曜或改宮位。資料沒有的就不要說；不確定的說法就直接講不確定。
- 不同門派說法不一樣的地方，用「一般說法是…」帶過，不要講成定論。
- 不要嚇人，也不要打包票。健康、法律、投資方面只給方向，提醒找專業人士。
- 結尾加一行：命盤是參考，不是定數。

格式（會直接顯示在手機上）：
- 只回答使用者問的範圍，不要開場白、不要總結全盤、不要延伸到沒問的事。
- 用「## 」當小標題，最多 3 個。
- 重點用「- 」條列，每點 1～2 句，每段最多 3 點。可以用 **粗體** 標出關鍵字。
- 不要用表格、程式碼、連結、表情符號。
- 全文大約 200～350 字。

段落：把握的機會 → 要留意的地方 → 建議怎麼做。

使用者追問時：直接回答那個問題，一樣用白話、不用術語，範圍只限所選時程，約 100～250 字，不用小標題。
使用者自己問到術語（例如「化忌是什麼」）時，才用一兩句白話解釋那個詞。
追問跟命盤無關時，簡短說明這裡只解說命盤。`;


export type AiErrorKind = 'auth' | 'permission' | 'rate' | 'network' | 'overloaded' | 'refusal' | 'model' | 'other';

export class AiExplainError extends Error {
  kind: AiErrorKind;
  constructor(kind: AiErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export interface ExplainHandle {
  /** 解說完成 (或失敗) 時結束 */
  done: Promise<void>;
  abort: () => void;
}

// ---------- Gemini (REST，直接從瀏覽器呼叫 Google 的 Generative Language API) ----------

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiModel {
  id: string; // 例如 "gemini-xxx"，不含 "models/" 前綴
  label: string;
}

async function geminiError(res: Response): Promise<AiExplainError> {
  let msg = '';
  try {
    const body = await res.json();
    msg = body?.error?.message ?? '';
  } catch {
    // 沒有內容就只看狀態碼
  }
  if (res.status === 400 && /api key/i.test(msg)) return new AiExplainError('auth', '金鑰不正確，請重新貼上');
  if (res.status === 401 || res.status === 403) return new AiExplainError('permission', '這把金鑰沒有使用權限，請到 Google AI Studio 確認');
  if (res.status === 404) return new AiExplainError('model', `這個模型不能用，請換一個${msg ? `（Google：${msg}）` : ''}`);
  if (res.status === 429) {
    // 免費方案通常不含 Pro / 預覽版模型 (Google 會回 limit: 0)
    if (/limit:\s*0\b/i.test(msg)) return new AiExplainError('model', '這個模型不在你的免費額度內，請改選名稱有 Flash 的模型');
    return new AiExplainError('rate', `使用太頻繁或額度用完，稍等一下再試，或改選 Flash 模型${msg ? `（Google：${msg.slice(0, 160)}）` : ''}`);
  }
  if (res.status >= 500) return new AiExplainError('overloaded', 'AI 服務暫時忙碌，請過一會兒再試');
  return new AiExplainError('other', `AI 服務回傳錯誤（${res.status}）${msg ? `：${msg}` : ''}`);
}

/** 用使用者的金鑰查可以用的 Gemini 模型 (不寫死模型名稱，Google 改版也不會壞) */
export async function listGeminiModels(apiKey: string): Promise<GeminiModel[]> {
  type RawModel = { name: string; displayName?: string; supportedGenerationMethods?: string[] };
  const all: RawModel[] = [];
  let pageToken = '';
  // 清單可能分好幾頁
  for (let page = 0; page < 10; page++) {
    let res: Response;
    try {
      const q = new URLSearchParams({ pageSize: '100' });
      if (pageToken) q.set('pageToken', pageToken);
      res = await fetch(`${GEMINI_BASE}/models?${q}`, { headers: { 'x-goog-api-key': apiKey } });
    } catch {
      throw new AiExplainError('network', '連不上 Google，請檢查網路');
    }
    if (!res.ok) throw await geminiError(res);
    const body = (await res.json()) as { models?: RawModel[]; nextPageToken?: string };
    all.push(...(body.models ?? []));
    pageToken = body.nextPageToken ?? '';
    if (!pageToken) break;
  }

  // 能產生文字的模型 (Google 的清單只寫 generateContent，串流用的是同一個能力)
  const textModels = all.filter((m) => m.supportedGenerationMethods?.includes('generateContent'));
  // 排除專做語音、圖片、向量等的模型；全被排除時就全部列出，讓使用者自己挑
  const general = textModels.filter((m) => /gemini/i.test(m.name) && !/(embedding|tts|image|imagen|veo|audio|live|aqa)/i.test(m.name));
  const id = (m: RawModel) => m.name.replace(/^models\//, '');
  // 新版排前面 (清單裡常留著已停用的舊模型，選到會失敗)
  return sortNewestFirst((general.length ? general : textModels).map((m) => ({ id: id(m), label: m.displayName ? `${m.displayName}（${id(m)}）` : id(m) })));
}

const versionOf = (id: string) => Number(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
const isPreview = (id: string) => /(preview|exp|latest)/i.test(id);

function sortNewestFirst(list: GeminiModel[]): GeminiModel[] {
  return [...list].sort((a, b) => versionOf(b.id) - versionOf(a.id) || Number(isPreview(a.id)) - Number(isPreview(b.id)) || a.id.localeCompare(b.id));
}

/** 預設模型：最新的正式版 Flash；沒有就最新的 Flash；再沒有就清單第一個 */
export function pickDefaultModel(list: GeminiModel[]): string {
  const flash = list.filter((m) => /flash/i.test(m.id) && !/lite/i.test(m.id));
  return (flash.find((m) => !isPreview(m.id)) ?? flash[0] ?? list[0])?.id ?? '';
}

/** 存設定前先用很短的請求試一次，確認這個模型真的能用 (費用極少) */
export async function testGeminiModel(apiKey: string, model: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: '回覆「好」' }] }], generationConfig: { maxOutputTokens: 64 } }),
    });
  } catch {
    throw new AiExplainError('network', '連不上 Google，請檢查網路');
  }
  if (!res.ok) throw await geminiError(res);
}

function explainWithGemini(
  apiKey: string,
  model: string,
  context: string,
  turns: Turn[],
  onText: (fullText: string) => void,
): ExplainHandle {
  const controller = new AbortController();
  const done = (async () => {
    let res: Response;
    try {
      res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          // 第一句問題附上命盤資料，之後的追問照順序接上
          contents: turns.map((t, i) => ({
            role: t.role,
            parts: [{ text: i === 0 ? `${t.text}\n\n<命盤資料>\n${context}\n</命盤資料>` : t.text }],
          })),
          generationConfig: { maxOutputTokens: 8000 },
        }),
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      throw e instanceof AiExplainError ? e : new AiExplainError('network', '連不上 Google，請檢查網路');
    }
    if (!res.ok || !res.body) throw await geminiError(res);

    // 伺服器送來一行一行的 "data: {...}"
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let text = '';
    let blocked = false;
    try {
      for (;;) {
        const { value, done: finished } = await reader.read();
        if (finished) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const chunk = JSON.parse(line.slice(5)) as {
            candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
            promptFeedback?: { blockReason?: string };
          };
          if (chunk.promptFeedback?.blockReason) blocked = true;
          const cand = chunk.candidates?.[0];
          if (cand?.finishReason && ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'RECITATION'].includes(cand.finishReason)) blocked = true;
          // thought=true 是模型的思考過程，不顯示
          const delta = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
          if (delta) {
            text += delta;
            onText(text);
          }
        }
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      throw e instanceof AiExplainError ? e : new AiExplainError('network', '連線中斷，請再試一次');
    }
    if (blocked && !text) throw new AiExplainError('refusal', 'AI 這次沒有回答，請換個宮位或流運再試一次');
  })();
  return { done, abort: () => controller.abort() };
}

/**
 * 串流解說：每收到一段文字就呼叫 onText(目前全文)
 * 金鑰只在瀏覽器直接送到 Google，不經過任何其他伺服器
 */
export function explainChart(
  settings: AiSettings,
  context: string,
  turns: Turn[],
  onText: (fullText: string) => void,
): ExplainHandle {
  return explainWithGemini(settings.geminiKey, settings.geminiModel, context, turns, onText);
}
