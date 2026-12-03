import type { ConsentItemResults, ConsentTemplateItem } from "@/lib/types/database";

/** 결과의 키가 동의서 항목과 정확히 일치하고 필수 항목에 모두 동의했으면 true. */
export function checkItemResults(
  items: ConsentTemplateItem[],
  results: ConsentItemResults,
): boolean {
  if (items.length === 0 || Object.keys(results).length !== items.length) return false;
  return items.every(
    (item) => Object.hasOwn(results, item.key) && (!item.required || results[item.key] === true),
  );
}
