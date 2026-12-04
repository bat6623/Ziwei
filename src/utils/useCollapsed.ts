import { useState } from 'react';

/** 區塊收合狀態，記在這台裝置；下次打開維持上次的樣子 */
export function useCollapsed(id: string): [boolean, () => void] {
  const key = `ziwei_collapsed_${id}`;
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setCollapsed((c) => {
      try {
        if (c) localStorage.removeItem(key);
        else localStorage.setItem(key, '1');
      } catch {
        // 存不了就只在這次有效
      }
      return !c;
    });
  return [collapsed, toggle];
}
