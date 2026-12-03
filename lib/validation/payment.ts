import { z } from "zod";

export const paymentExportSchema = z.object({
  weekStart: z.iso.date(),
  /** 화면에서 본 마감 시각. 그 사이 다시 마감됐으면 파일을 만들지 않는다. */
  closedAt: z.iso.datetime({ offset: true }),
});
export type PaymentExport = z.infer<typeof paymentExportSchema>;
