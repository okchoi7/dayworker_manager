import { z } from "zod";

import { signatureField } from "./consent";

export const contractSubmitSchema = z.object({
  /** 화면에 보여 준 계약서 양식 */
  templateId: z.uuid(),
  /** 화면에 보여 준 본문의 SHA-256. 본문 자체는 받지 않는다. */
  bodyHash: z.string().regex(/^[0-9a-f]{64}$/),
  signature: signatureField,
});
export type ContractSubmit = z.infer<typeof contractSubmitSchema>;

/** 직원의 계약서 열람 */
export const contractViewSchema = z.object({ shiftId: z.uuid() });
