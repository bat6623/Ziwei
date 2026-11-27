/**
 * 將姓名第二個字遮罩為 *（僅用於畫面顯示與匯出，不改動原始儲存資料）
 * 預設佔位名稱或字數少於 2 字時保持原樣
 */
export function maskName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed === '未命名' || trimmed === '命主') return name;
  const chars = Array.from(trimmed);
  if (chars.length < 2) return name;
  chars[1] = '*';
  return chars.join('');
}
