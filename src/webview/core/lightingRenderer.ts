// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { renderLightingSpherePixels, SPHERE_CENTER_Y, SPHERE_RADIUS, sphericalToVector } from '@core/lighting/math';
import { LIGHT_ROLES, type LightingRigState, type LightRole, type LightSource } from '@core/lighting/types';
import { createCanvas, getContext, pngBase64 } from './canvas-utils';

interface RenderOptions {
  dragging?: boolean;
  cleanPreview?: boolean;
  selectedRole?: LightRole;
}

const frames = new WeakMap<HTMLCanvasElement, Map<number, ImageData>>();
const roleLabels = { key: 'K', fill: 'F', rim: 'R' };

export function projectLightHandle(light: LightSource, width: number, height: number) {
  const { x, y, z } = sphericalToVector(light.azimuthDeg, light.elevationDeg);
  const radius = Math.min(width, height) * SPHERE_RADIUS;
  return { x: width / 2 + x * radius, y: height * SPHERE_CENTER_Y - y * radius, z };
}

function orderedHandles(rig: LightingRigState, width: number, height: number) {
  return LIGHT_ROLES.filter((role) => rig.lights[role].enabled)
    .map((role) => ({ role, ...projectLightHandle(rig.lights[role], width, height) }))
    .sort((a, b) => a.z - b.z);
}

export function hitTestLightHandle(rig: LightingRigState, x: number, y: number, width: number, height: number) {
  const radius = Math.max(10, Math.min(width, height) * 0.065);
  return orderedHandles(rig, width, height).reverse()
    .find((handle) => Math.hypot(handle.x - x, handle.y - y) <= radius)?.role;
}

function paintSphere(canvas: HTMLCanvasElement, rig: LightingRigState, size: number) {
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = canvas.height = size;
  }
  const ctx = getContext(canvas);
  let buffers = frames.get(canvas);
  if (!buffers) {
    buffers = new Map();
    frames.set(canvas, buffers);
  }
  let frame = buffers.get(size);
  if (!frame) {
    frame = ctx.createImageData(size, size);
    buffers.set(size, frame);
  }
  renderLightingSpherePixels(rig, size, size, frame.data);
  ctx.putImageData(frame, 0, 0);
  return ctx;
}

function drawOrbit(ctx: CanvasRenderingContext2D, size: number, vertical: boolean, front: boolean) {
  const radius = size * SPHERE_RADIUS;
  ctx.globalAlpha = front ? 0.45 : 0.22;
  ctx.setLineDash(front ? [] : [size / 80, size / 80]);
  ctx.beginPath();
  ctx.ellipse(size / 2, size * SPHERE_CENTER_Y, radius, radius * 0.34,
    vertical ? Math.PI / 2 : 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
  ctx.stroke();
}

export function renderInteractiveLightingCanvas(canvas: HTMLCanvasElement, rig: LightingRigState, options: RenderOptions = {}) {
  const size = options.dragging ? 120 : 240;
  const ctx = paintSphere(canvas, rig, size);
  if (options.cleanPreview) return;
  const style = getComputedStyle(canvas);
  const ink = style.getPropertyValue('--ty-text-primary').trim() || style.color;
  const accent = style.getPropertyValue('--ty-accent').trim() || ink;
  const handleRadius = size * 0.036;
  ctx.save();
  ctx.strokeStyle = ink;
  for (const front of [false, true]) {
    drawOrbit(ctx, size, false, front);
    drawOrbit(ctx, size, true, front);
  }
  ctx.font = `600 ${size * 0.047}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { role, x, y, z } of orderedHandles(rig, size, size)) {
    ctx.globalAlpha = z < 0 ? 0.58 : 1;
    ctx.setLineDash(z < 0 ? [size / 100, size / 100] : []);
    ctx.beginPath();
    ctx.arc(x, y, handleRadius, 0, Math.PI * 2);
    ctx.fillStyle = style.getPropertyValue('--ty-bg-0').trim() || '#242424';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.stroke();
    if (role === options.selectedRole) {
      ctx.beginPath();
      ctx.arc(x, y, handleRadius + size / 80, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.stroke();
    }
    ctx.fillStyle = ink;
    ctx.fillText(roleLabels[role], x, y);
  }
  ctx.restore();
}

export function exportLightingReferencePng(rig: LightingRigState, size = 512) {
  const canvas = createCanvas(size, size);
  paintSphere(canvas, rig, size);
  return { imageBase64: pngBase64(canvas), width: size, height: size };
}
