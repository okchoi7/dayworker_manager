"use client";

import { useEffect, useImperativeHandle, useRef } from "react";
import SignaturePad, { type PointGroup } from "signature_pad";

import { Button } from "@/components/ui/button";

export type SignatureHandle = {
  /** 서명 PNG data URL. 아직 서명하지 않았으면 null. */
  toDataURL: () => string | null;
};

/** 그려 둔 획과 그때의 캔버스 폭(CSS px). */
type Drawing = { strokes: PointGroup[]; width: number };

// 서명 파일이 커지지 않게 해상도를 제한한다.
const MAX_RATIO = 2;

/** 폭이 좁아졌으면(화면 회전) 서명이 잘리지 않게 줄인다. */
function fit({ strokes, width }: Drawing, nextWidth: number): PointGroup[] {
  const scale = Math.min(1, nextWidth / width);
  if (scale === 1) return strokes;
  return strokes.map((group) => ({
    ...group,
    points: group.points.map((point) => ({ ...point, x: point.x * scale, y: point.y * scale })),
  }));
}

export function SignatureField({
  ref,
  labelledBy,
  invalid,
}: {
  ref: React.Ref<SignatureHandle>;
  labelledBy: string;
  invalid?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePad>(null);
  // 화면이 숨겨지면(Activity) effect 가 정리되므로 획은 따로 보관했다가 다시 그린다.
  const drawing = useRef<Drawing>({ strokes: [], width: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // 화면 설정(다크 모드)과 관계없이 흰 바탕에 검은 글씨로 저장한다.
    const pad = new SignaturePad(canvas, { backgroundColor: "#fff", penColor: "#000" });
    padRef.current = pad;
    const save = () => {
      drawing.current = { strokes: pad.toData(), width: canvas.offsetWidth };
    };
    pad.addEventListener("endStroke", save);

    let drawnWidth = 0;
    const draw = () => {
      const { offsetWidth: width, offsetHeight: height } = canvas;
      if (width === 0 || width === drawnWidth) return;
      drawnWidth = width;
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.getContext("2d")?.scale(ratio, ratio);
      pad.clear();
      const { strokes } = drawing.current;
      if (strokes.length > 0) pad.fromData(fit(drawing.current, width));
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      pad.removeEventListener("endStroke", save);
      pad.off();
      padRef.current = null;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    toDataURL: () => {
      const pad = padRef.current;
      return pad && !pad.isEmpty() ? pad.toDataURL("image/png") : null;
    },
  }));

  return (
    <div className="grid gap-2">
      <canvas
        ref={canvasRef}
        role="img"
        aria-labelledby={labelledBy}
        data-invalid={invalid || undefined}
        className="h-40 w-full touch-none rounded-md border border-input bg-white data-invalid:border-destructive"
      />
      <Button
        type="button"
        variant="outline"
        className="justify-self-end"
        onClick={() => {
          padRef.current?.clear();
          drawing.current = { strokes: [], width: 0 };
        }}
      >
        서명 지우기
      </Button>
    </div>
  );
}
