// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
import { OPTICAL_MODIFIERS } from './modifiers';
import { LIGHT_ROLES, type LightingRigState, type LightSource } from './types';

type Vector = { x: number; y: number; z: number };
type Rgb = readonly [red: number, green: number, blue: number];
const radians = Math.PI / 180;
export const SPHERE_CENTER_Y = 0.44;
export const SPHERE_RADIUS = 0.32;
const floorY = SPHERE_CENTER_Y + SPHERE_RADIUS;

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export function sphericalToVector(azimuthDeg: number, elevationDeg: number): Vector {
  const azimuth = azimuthDeg * radians;
  const elevation = elevationDeg * radians;
  const horizontal = Math.cos(elevation);
  return { x: Math.sin(azimuth) * horizontal, y: Math.sin(elevation), z: Math.cos(azimuth) * horizontal };
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value: number): number {
  const clamped = clamp(value);
  return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

export function linearRgbToHex([r, g, b]: Rgb): string {
  const toHex = (channel: number) => Math.round(clamp(linearToSrgb(channel)) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function kelvinToLinearRgb(kelvin: number): Rgb {
  const temperature = clamp(kelvin, 2000, 10000) / 100;
  const red = temperature <= 66 ? 255 : 329.698727446 * (temperature - 60) ** -0.1332047592;
  const green = temperature <= 66
    ? 99.4708025861 * Math.log(temperature) - 161.1195681661
    : 288.1221695283 * (temperature - 60) ** -0.0755148492;
  const blue = temperature >= 66 ? 255 : 138.5177312231 * Math.log(temperature - 10) - 305.0447927307;
  return [srgbToLinear(clamp(red / 255)), srgbToLinear(clamp(green / 255)), srgbToLinear(clamp(blue / 255))];
}

export function hexToLinearRgb(hex: string): Rgb {
  if (!/^#?[0-9a-f]{6}$/i.test(hex)) return [1, 1, 1];
  const value = Number.parseInt(hex.replace(/^#/, ''), 16);
  return [srgbToLinear((value >> 16) / 255), srgbToLinear(((value >> 8) & 255) / 255), srgbToLinear((value & 255) / 255)];
}

export function getLightLinearColor(light: LightSource): Rgb {
  const [r, g, b] = kelvinToLinearRgb(light.kelvin);
  if (!light.tintHex) return [r, g, b];
  const [tr, tg, tb] = hexToLinearRgb(light.tintHex);
  return [r * tr, g * tg, b * tb];
}

export function getAmbientLinearColor(rig: Pick<LightingRigState, 'ambientKelvin' | 'ambientTintHex'>): Rgb {
  const [r, g, b] = kelvinToLinearRgb(rig.ambientKelvin);
  if (!rig.ambientTintHex) return [r, g, b];
  const [tr, tg, tb] = hexToLinearRgb(rig.ambientTintHex);
  return [r * tr, g * tg, b * tb];
}

interface SurfaceLut {
  normals: Float32Array;
  alpha: Float32Array;
  invAlpha: Float32Array;
  bgFalloff: Float32Array;
  bgContactTransmission: Float32Array;
  bgGround: Float32Array;
  bgU: Float32Array;
  bgV: Float32Array;
  baseAmb: Float32Array;
  fresnel: Float32Array;
}

const surfaceCache = new Map<string, SurfaceLut>();

function getSurface(width: number, height: number): SurfaceLut {
  const key = `${width}x${height}`;
  const cached = surfaceCache.get(key);
  if (cached) return cached;
  const minEdge = Math.min(width, height);
  const radius = minEdge * SPHERE_RADIUS;
  const aspectX = width / minEdge;
  const pixelCount = width * height;
  const normals = new Float32Array(pixelCount * 3);
  const alpha = new Float32Array(pixelCount);
  const invAlpha = new Float32Array(pixelCount);
  const bgFalloff = new Float32Array(pixelCount);
  const bgContactTransmission = new Float32Array(pixelCount);
  const bgGround = new Float32Array(height);
  const bgU = new Float32Array(width);
  const bgV = new Float32Array(height);
  const baseAmb = new Float32Array(pixelCount);
  const fresnel = new Float32Array(pixelCount);
  for (let col = 0; col < width; col += 1) {
    bgU[col] = ((col + 0.5) / width - 0.5) * aspectX;
  }
  for (let row = 0; row < height; row += 1) {
    const y = (height * SPHERE_CENTER_Y - row - 0.5) / radius;
    const v = (row + 0.5) / height;
    bgV[row] = v;
    bgGround[row] = clamp((v - 0.56) / 0.18);
    const verticalFalloff = (v - 0.5) ** 2;
    const verticalContact = ((v - floorY) / 0.026) ** 2;
    for (let col = 0; col < width; col += 1) {
      const x = (col + 0.5 - width / 2) / radius;
      const distance = Math.hypot(x, y);
      const index = row * width + col;
      const coverage = Math.fround(clamp((1 - distance) * radius + 0.5));
      alpha[index] = coverage;
      invAlpha[index] = 1 - coverage;
      if (coverage < 1) {
        const u = bgU[col] ?? 0;
        bgFalloff[index] = Math.max(0, 1 - (u * u * 2.4 + verticalFalloff));
        bgContactTransmission[index] = 1 - Math.exp(-((u / 0.16) ** 2 + verticalContact) * 2) * 0.59;
      }
      if (coverage === 0) continue;
      const normalScale = Math.max(1, distance);
      const normalY = Math.fround(y / normalScale);
      const normalZ = Math.fround(Math.sqrt(Math.max(0, 1 - distance * distance)));
      normals[index * 3] = x / normalScale;
      normals[index * 3 + 1] = normalY;
      normals[index * 3 + 2] = normalZ;
      baseAmb[index] = 0.18 * (0.83 + 0.17 * normalY);
      fresnel[index] = (1 - normalZ) ** 3;
    }
  }
  if (surfaceCache.size >= 4) {
    const oldest = surfaceCache.keys().next();
    if (!oldest.done) surfaceCache.delete(oldest.value);
  }
  const surface = { normals, alpha, invAlpha, bgFalloff, bgContactTransmission, bgGround, bgU, bgV, baseAmb, fresnel };
  surfaceCache.set(key, surface);
  return surface;
}

function prepareLight(light: LightSource) {
  const direction = sphericalToVector(light.azimuthDeg, light.elevationDeg);
  const { x, y, z } = direction;
  const halfLength = Math.hypot(x, y, z + 1) || 1;
  const modifier = OPTICAL_MODIFIERS[light.modifierId];
  const hardness = clamp(light.hardness);
  const horizontal = Math.hypot(x, z) || 1;
  const reach = 0.23 / (0.65 + Math.max(0, y));
  return {
    direction, half: { x: x / halfLength, y: y / halfLength, z: (z + 1) / halfLength },
    color: getLightLinearColor(light), intensity: light.intensity,
    wrap: modifier.wrapFactor * (1.2 - hardness),
    specPower: modifier.specPower * (0.65 + hardness * 0.65),
    specGain: modifier.specGain * (0.4 + hardness * 0.7),
    shadowX: -x * reach, shadowY: floorY - z * reach * 0.28,
    axisX: -x / horizontal, axisY: -z / horizontal,
    spread: modifier.shadowSpread * (1.25 - hardness * 0.65),
  };
}

// The tone curve is already saturated at linear intensity 8.
const displayMax = 8;
const displaySteps = 16384;
const displayLut = new Float32Array(displaySteps + 1);
for (let i = 0; i <= displaySteps; i += 1) {
  const value = i * (displayMax / displaySteps);
  const mapped = clamp((value * (2.51 * value + 0.03)) / (value * (2.43 * value + 0.59) + 0.14));
  displayLut[i] = 255 * mapped ** (1 / 2.2);
}

function displayByte(value: number): number {
  if (value >= displayMax) return 255;
  if (!(value > 0)) return 0;
  const sample = value * (displaySteps / displayMax);
  const index = Math.floor(sample);
  const lo = displayLut[index] ?? 0;
  const hi = displayLut[index + 1] ?? 255;
  return lo + (hi - lo) * (sample - index);
}

export function renderLightingSpherePixels(
  rig: LightingRigState, width: number, height: number, outBuffer?: Uint8ClampedArray,
): Uint8ClampedArray {
  const pixels = outBuffer?.length === width * height * 4 ? outBuffer : new Uint8ClampedArray(width * height * 4);
  const surface = getSurface(width, height);
  const { normals } = surface;
  const lights = LIGHT_ROLES.map((role) => rig.lights[role])
    .filter((light) => light.enabled && light.intensity > 0).map(prepareLight);
  const ambient = clamp(rig.ambient);
  const ambientColor = getAmbientLinearColor(rig);
  for (let row = 0; row < height; row += 1) {
    const v = surface.bgV[row] ?? 0;
    const ground = surface.bgGround[row] ?? 0;
    for (let col = 0; col < width; col += 1) {
      const index = row * width + col;
      const alpha = surface.alpha[index] ?? 0;
      let bgR = 0;
      let bgG = 0;
      let bgB = 0;
      if (alpha < 1) {
        const u = surface.bgU[col] ?? 0;
        let transmission = surface.bgContactTransmission[index] ?? 0;
        for (const light of lights) {
          const dx = u - light.shadowX;
          const dy = (v - light.shadowY) / 0.29;
          const axial = dx * light.axisX + dy * light.axisY;
          const lateral = dy * light.axisX - dx * light.axisY;
          const ellipse = (axial / (0.29 + light.spread * 0.2)) ** 2
            + (lateral / (0.20 + light.spread * 0.2)) ** 2;
          const softEdge = clamp((1 - ellipse) / (0.16 + light.spread * 2.4));
          transmission *= 1 - softEdge * ground * clamp(light.intensity * 0.47, 0, 0.68);
        }
        const baseBg = 0.075 + (surface.bgFalloff[index] ?? 0) * 0.15;
        bgR = (baseBg + ambient * 0.13 * ambientColor[0]) * transmission;
        bgG = (baseBg + ambient * 0.13 * ambientColor[1]) * transmission;
        bgB = (baseBg + ambient * 0.13 * ambientColor[2]) * transmission;
      }
      let red = 0;
      let green = 0;
      let blue = 0;
      if (alpha > 0) {
        const x = normals[index * 3] ?? 0;
        const y = normals[index * 3 + 1] ?? 0;
        const z = normals[index * 3 + 2] ?? 0;
        const baseAmb = surface.baseAmb[index] ?? 0;
        red = baseAmb * (0.035 + ambient * ambientColor[0]);
        green = baseAmb * (0.035 + ambient * ambientColor[1]);
        blue = baseAmb * (0.035 + ambient * ambientColor[2]);
        const fresnel = surface.fresnel[index] ?? 0;
        for (const light of lights) {
          const { direction, half } = light;
          const dot = x * direction.x + y * direction.y + z * direction.z;
          const diffuse = clamp((dot + light.wrap) / (1 + light.wrap));
          const specular = Math.max(0, x * half.x + y * half.y + z * half.z) ** light.specPower;
          const rim = Math.max(0, -direction.z) * Math.max(0, dot) * fresnel * 0.34;
          const energy = light.intensity * (0.18 * diffuse + light.specGain * specular * clamp(dot * 4) + rim);
          red += light.color[0] * energy;
          green += light.color[1] * energy;
          blue += light.color[2] * energy;
        }
      }
      const invAlpha = surface.invAlpha[index] ?? 0;
      pixels[index * 4] = displayByte(bgR * invAlpha + red * alpha);
      pixels[index * 4 + 1] = displayByte(bgG * invAlpha + green * alpha);
      pixels[index * 4 + 2] = displayByte(bgB * invAlpha + blue * alpha);
      pixels[index * 4 + 3] = 255;
    }
  }
  return pixels;
}
