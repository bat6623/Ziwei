import type { FlowSelection, Mutagen, PalaceName, ZiweiChartData } from '../types/ziwei';
import { FOUR_MUTAGENS_MAP, getDecadeList, getFlowMonth, getFlowYears, LUNAR_MONTH_LABELS } from './ziweiEngine';

// 年份時間線：每一年看「流年四化落在哪一宮」與「流年命宮」，給各方面一個走向。
// 規則是簡化判讀，不是統一標準；畫面上會講明。
// 化忌 → 多留意；化祿／權／科 → 順；只是流年命宮所在 → 重心；其他 → 平常。

export type Tone = 'good' | 'focus' | 'care' | 'plain';

type Area = 'self' | 'money' | 'work' | 'body' | 'people' | 'home' | 'mind' | 'out';

const AREA: Record<PalaceName, Area> = {
  命宮: 'self', 兄弟: 'people', 夫妻: 'people', 子女: 'people', 財帛: 'money', 疾厄: 'body',
  遷移: 'out', 交友: 'people', 官祿: 'work', 田宅: 'home', 福德: 'mind', 父母: 'people',
};

/** 宮位的白話說法 */
export const DOMAIN: Record<PalaceName, string> = {
  命宮: '整體狀態', 兄弟: '兄弟姊妹', 夫妻: '感情', 子女: '子女', 財帛: '金錢', 疾厄: '健康',
  遷移: '外出變動', 交友: '朋友同事', 官祿: '工作', 田宅: '家庭居住', 福德: '心情', 父母: '長輩',
};

const PHRASE: Record<Mutagen, Record<Area, string>> = {
  祿: {
    self: '好機會比較多', money: '收入有機會增加', work: '工作有好機會', body: '適合養成好習慣',
    people: '相處比較和氣', home: '家裡氣氛不錯', mind: '心情比較輕鬆', out: '出門容易有收穫',
  },
  權: {
    self: '適合主動出擊', money: '適合主動理財', work: '適合爭取主導', body: '適合調整作息',
    people: '要多扛一點責任', home: '適合規劃整理', mind: '想法多，先定目標', out: '適合往外發展',
  },
  科: {
    self: '容易得到幫忙', money: '收支比較穩', work: '表現容易被看見', body: '容易找到合適的調養方法',
    people: '溝通比較順', home: '適合慢慢整理', mind: '心情比較平穩', out: '出門容易遇到貴人',
  },
  忌: {
    self: '多準備，別急著衝', money: '花費要節制', work: '壓力較大，穩穩做', body: '多保養，定期檢查',
    people: '多溝通，少誤會', home: '預算抓寬一點', mind: '容易想太多，放慢腳步', out: '外出多留意安全',
  },
};

export interface YearMark {
  palace: PalaceName;
  domain: string;
  tone: Tone;
  text: string;
  /** 流年命宮在這一宮 (今年的重心) */
  isFocus: boolean;
}

export interface TimelineYear {
  year: number;
  age: number;
  stem: string;
  branch: string;
  decadeKey: string;
  marks: YearMark[]; // 依本命十二宮順序
}

const ORDER: PalaceName[] = ['命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '交友', '官祿', '田宅', '福德', '父母'];

function markYear(chart: ZiweiChartData, y: { stem: string; branch: string }, unit = '今年'): YearMark[] {
  const palaceOfStar = (name: string) =>
    chart.palaces.find((p) => [...p.mainStars, ...p.luckyStars].some((s) => s.name === name))?.name;
  const hits = new Map<PalaceName, Mutagen[]>();
  for (const [m, star] of Object.entries(FOUR_MUTAGENS_MAP[y.stem as keyof typeof FOUR_MUTAGENS_MAP]) as [Mutagen, string][]) {
    const at = palaceOfStar(star);
    if (at) hits.set(at, [...(hits.get(at) ?? []), m]);
  }
  const focusName = chart.palaces.find((p) => p.branch === y.branch)?.name;

  return ORDER.map((name) => {
    const area = AREA[name];
    const ms = hits.get(name) ?? [];
    const isFocus = name === focusName;
    let tone: Tone = 'plain';
    let text = '照平常步調';
    if (ms.includes('忌')) {
      tone = 'care';
      text = ms.includes('祿') ? `機會和壓力都有，${PHRASE.忌[area]}` : PHRASE.忌[area];
    } else if (ms.length) {
      tone = 'good';
      text = [...new Set(ms.map((m) => PHRASE[m][area]))].slice(0, 2).join('、');
    } else if (isFocus) {
      tone = 'focus';
      text = `${unit}這方面的事比較多`;
    }
    return { palace: name, domain: DOMAIN[name], tone, text, isFocus };
  });
}

/** 整張命盤的每一年 (童限到最後一個大限) */
export function buildTimeline(chart: ZiweiChartData): TimelineYear[] {
  const decades = getDecadeList(chart);
  const keys = [...(decades[0].range[0] > 1 ? ['child'] : []), ...decades.map((d) => d.key)];
  return keys.flatMap((decadeKey) =>
    getFlowYears(chart, decadeKey).map((y) => ({ ...y, decadeKey, marks: markYear(chart, y) })),
  );
}

export const selectionForYear = (y: TimelineYear): FlowSelection => ({
  decadeKey: y.decadeKey, year: y.year, month: null, day: null, hour: null,
});

export interface TimelineMonth {
  month: number; // 1-12 (農曆)
  label: string; // 正月…
  stem: string; // 月的干支，例如「壬辰」
  marks: YearMark[];
}

/** 某一年的 12 個流月 (同一套規則，換成流月的四化與流月命宮) */
export function buildMonths(chart: ZiweiChartData, year: number): TimelineMonth[] {
  return LUNAR_MONTH_LABELS.map((label, i) => {
    const m = getFlowMonth(chart, year, i + 1);
    // 月支固定：正月寅、二月卯…
    const zhi = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'][(i + 2) % 12];
    return { month: i + 1, label, stem: `${m.stem}${zhi}`, marks: markYear(chart, m, '這個月') };
  });
}
