import { z } from "zod";

export const consentSubmitSchema = z.object({
  /** 항목 키(가, 나, 다, 라) → 동의 여부. 필수 항목 검증은 템플릿 기준으로 서버에서 수행 */
  itemResults: z.record(z.string(), z.boolean()),
  /** 서명 이미지 data URL (PNG) */
  signature: z.string().startsWith("data:image/png;base64,", "서명을 입력해 주세요."),
});
export type ConsentSubmit = z.infer<typeof consentSubmitSchema>;
