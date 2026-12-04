import React from 'react';
import type { EarthlyBranch, Star, ZiweiChartData } from '../types/ziwei';
import { MUTAGEN_MEANING, PALACE_MEANING, STAR_MEANING } from '../utils/palaceGuide';

interface PalaceGuideProps {
  data: ZiweiChartData;
  selectedBranch: EarthlyBranch | null;
}

const ZHI: EarthlyBranch[] = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const opposite = (b: EarthlyBranch) => ZHI[(ZHI.indexOf(b) + 6) % 12];

/** 點宮位時，用一兩句白話說這宮管什麼、主星大概代表什麼 */
export const PalaceGuide: React.FC<PalaceGuideProps> = ({ data, selectedBranch }) => {
  const p = selectedBranch ? data.palaces.find((x) => x.branch === selectedBranch) : null;
  if (!p) {
    return (
      <p className="w-full max-w-5xl mt-3 px-1 text-[13px] text-label3">點命盤上任一宮，這裡會用白話說明那一宮。</p>
    );
  }
  // 空宮借對宮主星來看
  const borrowed = p.mainStars.length === 0;
  const stars: Star[] = borrowed ? data.palaces.find((x) => x.branch === opposite(p.branch))?.mainStars ?? [] : p.mainStars;
  const title = p.name === '命宮' ? '命宮' : `${p.name}宮`;

  return (
    <section aria-label="宮位白話說明" className="w-full max-w-5xl mt-3 rounded-[28px] bg-card p-4 sm:p-5 font-apple">
      <p className="text-[13px] text-label3">{title}（{p.stem}{p.branch}）管什麼</p>
      <p className="mt-0.5 text-[17px] text-label">{PALACE_MEANING[p.name]}</p>

      <div className="mt-3 space-y-1.5 text-[15px] text-label2 leading-relaxed">
        {borrowed && <p className="text-[13px] text-label3">這宮沒有主星（空宮），一般借對面那宮的主星來看：</p>}
        {stars.length ? (
          stars.map((s) => (
            <p key={s.name}>
              <span className="font-medium text-label">{s.name}</span>：{STAR_MEANING[s.name] ?? '—'}
              {s.mutagen && !borrowed && (
                <span className="block text-[13px] text-label3">生年化{s.mutagen}：{MUTAGEN_MEANING[s.mutagen]}</span>
              )}
            </p>
          ))
        ) : (
          <p className="text-label3">對宮也沒有主星，這宮要看其他星曜。</p>
        )}
      </div>
      <p className="mt-2 text-[12px] text-label3">一般常見說法，只是大方向；細節請用下方 AI 解說。</p>
    </section>
  );
};
