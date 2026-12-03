import Form from "next/form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** 날짜를 고르면 그 날짜가 속한 주를 조회한다. key는 cacheComponents가 보존한 입력값을 지운다. */
export function QueryForm({ week }: { week: string }) {
  return (
    <Form key={`week:${week}`} action="/payroll" className="flex flex-wrap items-end gap-2">
      <div className="grid gap-2">
        <Label htmlFor="payroll-week">근무주간(날짜 선택)</Label>
        <Input id="payroll-week" name="week" type="date" required defaultValue={week} className="w-44" />
      </div>
      <Button type="submit" variant="outline">
        주간 조회
      </Button>
    </Form>
  );
}
