"use client";

import { useLayoutEffect, useState, useTransition } from "react";

import { saveShiftHours } from "@/app/(staff)/work-hours/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SHIFT_STATUS_LABELS } from "@/lib/domain/status";
import { MAX_SAVE_ROWS } from "@/lib/validation/shift-hours";
import {
  draftError,
  draftWorkMinutes,
  EMPTY_DRAFT,
  formatDuration,
  isEmptyDraft,
  isSameDraft,
  plannedDraft,
  toDraft,
  type Draft,
} from "@/lib/work-hours/draft";
import type { ReadOnlyReason, WorkHoursRow } from "@/lib/work-hours/queries";
import { ContractDialog } from "./contract-dialog";
import { TimeSelect } from "./time-select";

const READ_ONLY_LABELS: Record<ReadOnlyReason, string> = {
  week_closed: "급여 마감",
  event_not_closed: "행사 종료 전",
};

/** updatedAt이 달라진 입력은 버리고 서버 값을 보여 준다. */
type Edit = Draft & { updatedAt: string };

type Message = { error: boolean; text: string };

export function HoursTable({
  rows,
  showEvent,
}: {
  rows: readonly WorkHoursRow[];
  /** 주간 조회에서는 근무일과 행사를 함께 보여 준다. */
  showEvent: boolean;
}) {
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [bulk, setBulk] = useState<Draft>(EMPTY_DRAFT);
  const [confirmingBulk, setConfirmingBulk] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [isPending, startTransition] = useTransition();

  // cacheComponents는 떠난 페이지의 상태를 보존하므로 확인 단계와 안내를 닫는다.
  useLayoutEffect(
    () => () => {
      setConfirmingBulk(false);
      setMessage(null);
    },
    [],
  );

  const draftOf = (row: WorkHoursRow): Draft => {
    const edit = edits[row.id];
    return edit && edit.updatedAt === row.updatedAt ? edit : toDraft(row);
  };
  const editable = rows.filter((row) => row.readOnlyReason === null);
  const dirty = editable.filter((row) => !isSameDraft(draftOf(row), toDraft(row)));
  const recalculate = dirty.some((row) => row.status === "calculated");

  function apply(targets: readonly WorkHoursRow[], next: (row: WorkHoursRow) => Draft) {
    setMessage(null);
    setConfirmingBulk(false);
    setEdits((current) => {
      const updated = { ...current };
      for (const row of targets) updated[row.id] = { ...next(row), updatedAt: row.updatedAt };
      return updated;
    });
  }

  function fillPlanned() {
    const empty = editable.filter((row) => isEmptyDraft(draftOf(row)));
    apply(empty, plannedDraft);
    setMessage({
      error: false,
      text: empty.length
        ? `${empty.length}건에 신청 시간을 채웠습니다. 확인 후 저장해 주세요.`
        : "비어 있는 근무 건이 없습니다.",
    });
  }

  const overwritten = editable.filter((row) => {
    const draft = draftOf(row);
    return !isEmptyDraft(draft) && !isSameDraft(draft, bulk);
  }).length;

  function applyBulk(confirmed: boolean) {
    const invalid = draftError(bulk);
    if (invalid) {
      setConfirmingBulk(false);
      setMessage({ error: true, text: `일괄 적용: ${invalid}` });
      return;
    }
    if (!confirmed && overwritten > 0) {
      setMessage(null);
      setConfirmingBulk(true);
      return;
    }
    apply(editable, () => bulk);
  }

  function editBulk(patch: Partial<Draft>) {
    setConfirmingBulk(false);
    setBulk((current) => ({ ...current, ...patch }));
  }

  function save() {
    setConfirmingBulk(false);
    if (dirty.some((row) => draftError(draftOf(row)))) {
      setMessage({ error: true, text: "입력이 잘못된 근무 건을 확인해 주세요." });
      return;
    }
    // 한 번에 보내는 건수가 제한되어 있다. 남은 입력은 화면에 유지된다.
    const batch = dirty.slice(0, MAX_SAVE_ROWS);
    const remaining = dirty.length - batch.length;
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await saveShiftHours({
          rows: batch.map((row) => {
            const draft = draftOf(row);
            return {
              shiftId: row.id,
              updatedAt: row.updatedAt,
              actualStart: draft.start,
              actualEnd: draft.end,
              breakMinutes: Number(draft.breakText),
            };
          }),
        });
        const next: Message = result.ok
          ? {
              error: false,
              text:
                `${result.data.saved}건을 저장했습니다.` +
                (remaining ? ` 남은 ${remaining}건은 저장을 다시 눌러 주세요.` : ""),
            }
          : { error: true, text: result.error.message };
        // await 뒤의 갱신도 전환에 넣어야 안내가 갱신된 표와 함께 나타난다.
        startTransition(() => setMessage(next));
      } catch {
        setMessage({ error: true, text: "요청에 실패했습니다. 잠시 후 다시 시도해 주세요." });
      }
    });
  }

  const headers = [
    ...(showEvent ? ["근무일", "행사"] : []),
    "이름",
    "연락처",
    "신청 시간",
    "실근무 시작",
    "실근무 종료",
    "휴게(분)",
    "근무시간",
    "상태",
    "계약서",
  ];

  return (
    <div className="flex flex-col gap-4">
      {editable.length > 0 && (
        <div className="flex flex-col gap-3 rounded-lg border p-3 text-sm">
          <fieldset className="flex flex-wrap items-center gap-2" disabled={isPending}>
            <legend className="sr-only">일괄 적용</legend>
            <TimeSelect
              aria-label="일괄 적용 시작시간"
              value={bulk.start}
              onChange={(e) => editBulk({ start: e.target.value })}
            />
            <span aria-hidden>~</span>
            <TimeSelect
              aria-label="일괄 적용 종료시간"
              value={bulk.end}
              onChange={(e) => editBulk({ end: e.target.value })}
            />
            <Input
              aria-label="일괄 적용 휴게시간(분)"
              placeholder="휴게(분)"
              inputMode="numeric"
              maxLength={3}
              autoComplete="off"
              className="w-24"
              value={bulk.breakText}
              onChange={(e) => editBulk({ breakText: e.target.value })}
            />
            {confirmingBulk ? (
              <>
                <span>기존 값 {overwritten}건을 덮어쓸까요?</span>
                <Button size="sm" onClick={() => applyBulk(true)}>
                  확인
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmingBulk(false)}>
                  취소
                </Button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => applyBulk(false)}>
                일괄 적용
              </Button>
            )}
          </fieldset>
          <div>
            <Button size="sm" variant="outline" disabled={isPending} onClick={fillPlanned}>
              신청 시간 채우기
            </Button>
            <span className="ml-2 text-muted-foreground">비어 있는 근무 건에만 채웁니다.</span>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <caption className="sr-only">근무자별 근무시간</caption>
          <thead className="border-b bg-muted/50 text-left">
            <tr>
              {headers.map((label) => (
                <th key={label} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const draft = draftOf(row);
              const readOnly = row.readOnlyReason !== null;
              const changed = !readOnly && !isSameDraft(draft, toDraft(row));
              const error = changed ? draftError(draft) : null;
              const minutes = draftWorkMinutes(draft);
              const label = `${showEvent ? `${row.workDate} ` : ""}${row.name} ${row.phone}`;
              const field = (name: string) => ({
                "aria-label": `${label} ${name}`,
                "aria-invalid": error ? true : undefined,
                "aria-describedby": error ? `${row.id}-error` : undefined,
                disabled: isPending,
              });
              return (
                <tr key={row.id} className="border-b align-top last:border-0">
                  {showEvent && (
                    <>
                      <td className="whitespace-nowrap px-3 py-3">{row.workDate}</td>
                      <td className="min-w-32 px-3 py-3">{row.eventName}</td>
                    </>
                  )}
                  <th scope="row" className="whitespace-nowrap px-3 py-3 text-left font-medium">
                    {row.name}
                  </th>
                  <td className="whitespace-nowrap px-3 py-3">{row.phone}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {row.plannedStart} ~ {row.plannedEnd}
                  </td>
                  {readOnly ? (
                    <>
                      <td className="px-3 py-3">{draft.start || "-"}</td>
                      <td className="px-3 py-3">{draft.end || "-"}</td>
                      <td className="px-3 py-3">{draft.breakText || "-"}</td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2">
                        <TimeSelect
                          {...field("실근무 시작")}
                          value={draft.start}
                          onChange={(e) => apply([row], () => ({ ...draft, start: e.target.value }))}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <TimeSelect
                          {...field("실근무 종료")}
                          value={draft.end}
                          onChange={(e) => apply([row], () => ({ ...draft, end: e.target.value }))}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          {...field("휴게시간(분)")}
                          inputMode="numeric"
                          maxLength={3}
                          autoComplete="off"
                          className="w-20"
                          value={draft.breakText}
                          onChange={(e) => apply([row], () => ({ ...draft, breakText: e.target.value }))}
                        />
                      </td>
                    </>
                  )}
                  <td className="px-3 py-3">
                    <span className="whitespace-nowrap">
                      {minutes === null ? "-" : formatDuration(minutes)}
                      {minutes !== null && draft.end < draft.start && (
                        <span className="ml-1 text-muted-foreground">(익일 종료)</span>
                      )}
                    </span>
                    {error && (
                      <p id={`${row.id}-error`} className="mt-1 min-w-40 text-destructive">
                        {error}
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <Badge variant={row.status === "submitted" ? "outline" : "secondary"}>
                        {SHIFT_STATUS_LABELS[row.status]}
                      </Badge>
                      {row.readOnlyReason && (
                        <span className="text-muted-foreground">
                          {READ_ONLY_LABELS[row.readOnlyReason]}
                        </span>
                      )}
                      {changed && <span className="text-muted-foreground">저장 전</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <ContractDialog shiftId={row.id} label={label} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {recalculate && (
        <p className="rounded-lg border bg-muted/50 p-3 text-sm">
          급여에 반영된 근무 건을 수정했습니다. 저장하면 급여를 다시 계산해야 합니다.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {editable.length > 0 && (
          <Button disabled={isPending || dirty.length === 0} onClick={save}>
            {isPending ? "저장 중..." : "저장"}
          </Button>
        )}
        {dirty.length > 0 && <span>저장할 근무 건 {dirty.length}건</span>}
        {message && (
          <p role={message.error ? "alert" : "status"} className={message.error ? "text-destructive" : undefined}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
