import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getProgramsForRole } from "@/lib/auth/permissions";
import { ROLES, ROLE_LABELS } from "@/lib/domain/roles";

export function RoleProgramMatrix() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>역할별 접근 프로그램</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 text-sm">
          {ROLES.map((role) => (
            <div key={role} className="grid gap-1 sm:grid-cols-[8rem_1fr]">
              <dt className="font-medium">{ROLE_LABELS[role]}</dt>
              <dd className="text-muted-foreground">
                {getProgramsForRole(role)
                  .map((p) => `${p.id} ${p.label}`)
                  .join(", ")}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
