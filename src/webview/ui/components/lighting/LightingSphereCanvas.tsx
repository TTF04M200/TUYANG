// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { SPHERE_CENTER_Y, SPHERE_RADIUS } from '@core/lighting/math';
import type { LightRole } from '@core/lighting/types';
import { hitTestLightHandle, renderInteractiveLightingCanvas } from '@webview/core/lightingRenderer';
import { useConfigStore } from '@webview/store/useConfigStore';
import { useLightingStore } from '@webview/store/useLightingStore';

interface Props {
  selectedRole: LightRole | null;
  onSelect(role: LightRole): void;
}

interface Drag {
  pointerId: number;
  role: LightRole;
  rear: boolean;
  startX: number;
  startY: number;
  direction: { azimuthDeg: number; elevationDeg: number } | null;
}

const degrees = 180 / Math.PI;
const wrapAzimuth = (angle: number) => ((angle + 540) % 360) - 180;

export function LightingSphereCanvas({ selectedRole, onSelect }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const activeDrag = useRef<Drag | null>(null);
  const frame = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [cleanPreview, setCleanPreview] = useState(false);
  const rig = useLightingStore((state) => state.rig);
  const setLight = useLightingStore((state) => state.setLight);
  const theme = useConfigStore((state) => state.config.theme);
  const light = selectedRole ? rig.lights[selectedRole] : null;

  useEffect(() => {
    if (canvas.current) {
      renderInteractiveLightingCanvas(canvas.current, rig, { dragging, cleanPreview, selectedRole: selectedRole ?? undefined });
    }
  }, [rig, dragging, cleanPreview, selectedRole, theme]);

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  function flushDrag() {
    const drag = activeDrag.current;
    if (drag?.direction) {
      setLight(drag.role, drag.direction);
      drag.direction = null;
    }
  }

  function handleAt(element: HTMLCanvasElement, x: number, y: number) {
    const bounds = element.getBoundingClientRect();
    return hitTestLightHandle(rig, x - bounds.left, y - bounds.top, bounds.width, bounds.height);
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (cleanPreview || activeDrag.current || event.button !== 0) return;
    const role = handleAt(event.currentTarget, event.clientX, event.clientY);
    if (!role) return;
    onSelect(role);
    activeDrag.current = {
      role, pointerId: event.pointerId, rear: Math.abs(rig.lights[role].azimuthDeg) > 90,
      startX: event.clientX, startY: event.clientY, direction: null,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const drag = activeDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!dragging && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 3) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const radius = Math.min(bounds.width, bounds.height) * SPHERE_RADIUS;
    const x = (event.clientX - bounds.left - bounds.width / 2) / radius;
    const y = (bounds.height * SPHERE_CENTER_Y - (event.clientY - bounds.top)) / radius;
    const scale = Math.max(1, Math.hypot(x, y) / 0.999);
    const nx = x / scale;
    const ny = y / scale;
    const z = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    drag.direction = {
      azimuthDeg: Math.round(Math.atan2(nx, drag.rear ? -z : z) * degrees),
      elevationDeg: Math.round(Math.asin(ny) * degrees),
    };
    setDragging(true);
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      flushDrag();
    });
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (activeDrag.current?.pointerId !== event.pointerId) return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (event.type === 'pointerup') flushDrag();
    activeDrag.current = null;
    setDragging(false);
  }

  function flip(role: LightRole) {
    const { azimuthDeg } = rig.lights[role];
    setLight(role, { azimuthDeg: wrapAzimuth(180 - azimuthDeg) });
  }

  return (
    <section className="ty-panel-card min-w-0 space-y-2 p-2">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-ink-secondary">
        {light ? (
          <output className="ty-num flex flex-wrap gap-x-2">
            <span>AZ {light.azimuthDeg}°</span>
            <span>EL {light.elevationDeg}°</span>
            <span>{light.kelvin} K</span>
          </output>
        ) : (
          <output className="ty-num flex flex-wrap gap-x-2">
            <span>环境 {Math.round(rig.ambient * 100)}%</span>
            <span>{rig.ambientKelvin} K</span>
          </output>
        )}
        <button type="button" aria-pressed={cleanPreview} onClick={() => setCleanPreview(!cleanPreview)}
          className={`min-h-7 rounded-[2px] border border-line-subtle px-2 ${cleanPreview
            ? 'bg-surface-3 text-accent' : 'bg-surface-0 hover:bg-surface-2'}`}>
          纯净预览
        </button>
      </div>
      <canvas ref={canvas} width={240} height={240} role="img"
        aria-label="布光参考灰球，可在灯光参数中调整角度"
        className="mx-auto block aspect-square h-auto w-full max-w-[240px] touch-none rounded-[2px]"
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
        onDoubleClick={(event) => {
          if (cleanPreview) return;
          const role = handleAt(event.currentTarget, event.clientX, event.clientY);
          if (role) flip(role);
        }}
      />
    </section>
  );
}
