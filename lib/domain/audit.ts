export const AUDIT_ACTIONS = [
  "pii.decrypt",
  "excel.download",
  "contract.view",
  "payroll.edit",
  "payroll.close",
  "payroll.reopen",
  "user.role_change",
  "user.deactivate",
  "user.activate",
  "user.create",
  "code.change",
  "event.qr_reissue",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
