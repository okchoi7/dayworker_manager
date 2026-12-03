import { z } from "zod";

/** 서명 data URL 길이 상한. 200KB PNG 를 base64 로 담을 수 있는 크기다. */
export const SIGNATURE_MAX_LENGTH = 280_000;

/** 서명 이미지 data URL (PNG). 이미지 내용은 서버에서 다시 확인한다. */
export const signatureField = z
  .string()
  .startsWith("data:image/png;base64,", "서명을 입력해 주세요.")
  .max(SIGNATURE_MAX_LENGTH, "서명을 지우고 다시 입력해 주세요.");

export const consentSubmitSchema = z.object({
  /** 화면에 보여 준 동의서. 지금 활성 동의서가 아니면 저장하지 않는다. */
  templateId: z.uuid(),
  /** 항목 키(가, 나, 다, 라) → 동의 여부. 필수 항목 검증은 템플릿 기준으로 서버에서 수행 */
  itemResults: z.record(z.string(), z.boolean()),
  signature: signatureField,
});
export type ConsentSubmit = z.infer<typeof consentSubmitSchema>;
