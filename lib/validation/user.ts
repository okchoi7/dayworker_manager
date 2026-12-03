import { z } from "zod";

import { ROLES } from "@/lib/domain/roles";

const name = z.string().trim().min(1, "이름을 입력해 주세요.").max(50, "이름은 50자 이하여야 합니다.");
const role = z.enum(ROLES, "역할을 선택해 주세요.");

export const createUserSchema = z.object({
  name,
  email: z.string().trim().toLowerCase().pipe(z.email("이메일 형식이 올바르지 않습니다.")),
  role,
  /** 임시 비밀번호. bcrypt 입력 한계(72바이트)를 넘지 않도록 영문/숫자/기호만 허용 */
  password: z
    .string()
    .min(8, "비밀번호는 8자 이상이어야 합니다.")
    .max(72, "비밀번호는 72자 이하여야 합니다.")
    .regex(/^[\x21-\x7e]+$/, "비밀번호는 공백 없이 영문, 숫자, 기호만 사용해 주세요."),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  userId: z.uuid(),
  name,
  role,
  isActive: z.boolean(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
