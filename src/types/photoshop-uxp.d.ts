// SPDX-License-Identifier: CC-BY-NC-SA-4.0 | Copyright (c) 2026 三千繁华 (QQ: 3083713610) | https://github.com/TTF04M200/TUYANG
// Minimal strong type declarations for Photoshop UXP 2025+ and pure JS codecs.

declare module 'photoshop' {
  export interface PsUnitValue {
    _unit?: string;
    _value?: number;
    value?: number;
    as?: (unit: string) => number;
  }

  export interface PsBounds {
    left: number | PsUnitValue;
    top: number | PsUnitValue;
    right: number | PsUnitValue;
    bottom: number | PsUnitValue;
    width?: number | PsUnitValue;
    height?: number | PsUnitValue;
  }

  export interface PsSelection {
    bounds?: PsBounds | null;
    deselect(): Promise<void>;
  }

  export interface PsLayer {
    id: number;
    name: string;
    kind?: string | number;
    visible?: boolean;
    bounds?: PsBounds;
    boundsNoEffects?: PsBounds;
    layers?: PsLayer[];
    move?: (relativeObject: PsLayer, placement: string) => void | Promise<void>;
    duplicate?: () => Promise<PsLayer>;
    delete?: () => Promise<void>;
  }

  export interface PsDocument {
    id: number;
    name: string;
    width: number;
    height: number;
    bitsPerChannel?: string | number | { _value?: string; value?: string };
    mode?: string | { _value?: string };
    selection: PsSelection;
    activeLayers: PsLayer[];
    layers: PsLayer[];
    suspendHistory<T>(
      options: { documentID: number; name: string },
      callback: () => Promise<T>
    ): Promise<T>;
  }

  export type BatchPlayDescriptor = Record<string, unknown>;

  export interface BatchPlayOptions {
    synchronousExecution?: boolean;
    modalBehavior?: 'execute' | 'wait' | 'fail';
  }

  export interface ExecutionContext {
    hostControl: {
      suspendHistory(options: { documentID: number; name: string }): Promise<unknown>;
      resumeHistory(suspensionID: unknown, commit?: boolean): Promise<void>;
    };
  }

  export interface PsImageData {
    width: number;
    height: number;
    components?: number;
    componentSize?: number;
    colorSpace?: string;
    data?: Uint8Array | Uint16Array | Float32Array | ArrayBuffer;
    getData?: (options?: { chunky?: boolean }) => Promise<Uint8Array | Uint16Array | Float32Array | ArrayBuffer>;
    dispose?: () => void;
  }

  export interface GetPixelsOptions {
    documentID: number;
    layerID?: number;
    sourceBounds?: { left: number; top: number; right: number; bottom: number };
    targetSize?: { width: number; height: number };
    componentSize?: 8 | 16 | 32;
    colorSpace?: 'RGB' | 'Grayscale' | 'Lab';
    colorProfile?: string;
    applyAlpha?: boolean;
  }

  export interface GetPixelsResult {
    imageData: PsImageData;
    sourceBounds?: PsBounds;
  }

  export interface EncodeImageDataOptions {
    imageData: PsImageData;
    format: 'jpeg' | 'png';
    quality?: number;
  }

  export interface CreateImageDataOptions {
    buffer: ArrayBuffer;
    width: number;
    height: number;
    components: number;
    componentSize: 8 | 16 | 32;
    colorSpace: 'RGB' | 'Grayscale';
    colorProfile?: string;
  }

  export const app: {
    version?: string;
    activeDocument: PsDocument | null;
    documents: PsDocument[];
    bringToFront?: () => void | Promise<void>;
    batchPlay(commands: BatchPlayDescriptor[], options: BatchPlayOptions): Promise<BatchPlayDescriptor[]>;
  };

  export const action: {
    batchPlay(commands: BatchPlayDescriptor[], options: BatchPlayOptions): Promise<BatchPlayDescriptor[]>;
  };

  export const core: {
    executeAsModal<T>(
      callback: (executionContext: ExecutionContext) => Promise<T>,
      options: { commandName: string; interactive?: boolean }
    ): Promise<T>;
  };

  export const imaging: {
    getPixels(options: GetPixelsOptions): Promise<GetPixelsResult>;
    getSelection(options: Pick<GetPixelsOptions, 'documentID' | 'sourceBounds' | 'targetSize'>): Promise<GetPixelsResult>;
    encodeImageData?: (options: EncodeImageDataOptions) => Promise<ArrayBuffer | Uint8Array | string | { data?: ArrayBuffer | Uint8Array; base64?: string }>;
    createImageDataFromBuffer?: (options: CreateImageDataOptions) => Promise<PsImageData>;
  };

  const photoshopDefault: {
    app: typeof app;
    action: typeof action;
    core: typeof core;
    imaging: typeof imaging;
    constants?: { ElementPlacement?: { PLACEINSIDE?: string } };
  };
  export default photoshopDefault;
}

declare module 'uxp' {
  export interface UxpFile {
    name: string;
    nativePath?: string;
    read(options?: { format?: unknown }): Promise<string | ArrayBuffer>;
    write(data: string | ArrayBuffer | Uint8Array, options?: { format?: unknown }): Promise<void>;
    delete(): Promise<void>;
  }

  export interface UxpFolder {
    name: string;
    nativePath?: string;
    getEntry(name: string): Promise<UxpFile | UxpFolder>;
    createFile(name: string, options?: { overwrite?: boolean }): Promise<UxpFile>;
  }

  export const versions: { uxp?: string } | undefined;
  export const host: { version?: string } | undefined;
  export const storage: {
    formats: { binary: unknown; utf8: unknown };
    localFileSystem: {
      getTemporaryFolder(): Promise<UxpFolder>;
      getDataFolder(): Promise<UxpFolder>;
      getPluginFolder(): Promise<UxpFolder>;
      createSessionToken(entry: UxpFile): Promise<string>;
      getFileForSaving(suggestedName: string, options?: { types?: string[] }): Promise<UxpFile | null>;
      getFileForOpening(options?: { types?: string[] }): Promise<UxpFile | null>;
    };
  };

  const uxpDefault: {
    versions: typeof versions;
    host: typeof host;
    storage: typeof storage;
  };
  export default uxpDefault;
}

declare module 'jpeg-js' {
  export interface DecodedJpeg {
    width: number;
    height: number;
    data: Uint8Array;
  }
  export function decode(
    jpegData: Uint8Array | ArrayBuffer,
    opts?: { useTArray?: boolean; formatAsRGBA?: boolean; maxMemoryUsageInMB?: number }
  ): DecodedJpeg;
  export function encode(
    rawImageData: { data: Uint8Array; width: number; height: number },
    quality?: number
  ): { data: Uint8Array; width: number; height: number };
}
