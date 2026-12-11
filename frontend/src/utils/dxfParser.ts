const GTOPO_MAGIC = 'GTOPO1\n';
const CHUNK_BYTES = 4 * 1024 * 1024;
const MAX_PACKED_POINTS = 200_000;

export interface ParsedDxfSummary {
  filename: string;
  layers: string[];
  entityCounts: Record<string, number>;
  sourcePointsCount: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
}

class Float64List {
  data: Float64Array;
  length = 0;

  constructor(initialCapacity = 4096) {
    this.data = new Float64Array(initialCapacity);
  }

  push(value: number) {
    if (this.length >= this.data.length) {
      const next = new Float64Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = value;
  }

  toFloat64Array(): Float64Array {
    return this.data.subarray(0, this.length);
  }
}

async function readBlobArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return await blob.arrayBuffer();
  }
  return await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error || new Error('No se pudo leer el bloque DXF'));
    reader.readAsArrayBuffer(blob);
  });
}

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined' || typeof ReadableStream === 'undefined') {
    return null;
  }
  try {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }).pipeThrough(new CompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

/**
 * Parsea un archivo DXF por bloques (sin cargar todo el texto en RAM)
 * extrayendo entidades 3D (POINT, VERTEX, LINE, 3DFACE, LWPOLYLINE).
 */
export async function parseDxfFile(file: File, chunkBytes = CHUNK_BYTES): Promise<ParsedDxfSummary | null> {
  const xs = new Float64List();
  const ys = new Float64List();
  const zs = new Float64List();
  const layers = new Set<string>();
  const entityCounts: Record<string, number> = {};

  let inEntities = false;
  let curType = '';
  let layer = '';
  let x10: number | null = null;
  let y10: number | null = null;
  let z10: number | null = null;
  let x11: number | null = null;
  let y11: number | null = null;
  let z11: number | null = null;
  let x12: number | null = null;
  let y12: number | null = null;
  let z12: number | null = null;
  let x13: number | null = null;
  let y13: number | null = null;
  let z13: number | null = null;
  let elev38 = 0;
  let lwx: number[] = [];
  let lwy: number[] = [];

  const flushEntity = () => {
    if (!curType) return;
    if (layer) layers.add(layer);

    if (curType === 'POINT' || curType === 'VERTEX') {
      if (x10 !== null && y10 !== null) {
        xs.push(x10);
        ys.push(y10);
        zs.push(z10 === null ? 0 : z10);
        entityCounts[curType] = (entityCounts[curType] || 0) + 1;
      }
    } else if (curType === 'LINE' || curType === '3DFACE') {
      let added = 0;
      if (x10 !== null && y10 !== null && z10 !== null) {
        xs.push(x10); ys.push(y10); zs.push(z10); added++;
      }
      if (x11 !== null && y11 !== null && z11 !== null) {
        xs.push(x11); ys.push(y11); zs.push(z11); added++;
      }
      if (curType === '3DFACE') {
        if (x12 !== null && y12 !== null && z12 !== null) {
          xs.push(x12); ys.push(y12); zs.push(z12); added++;
        }
        if (x13 !== null && y13 !== null && z13 !== null) {
          xs.push(x13); ys.push(y13); zs.push(z13); added++;
        }
      }
      if (added > 0) {
        entityCounts[curType] = (entityCounts[curType] || 0) + 1;
      }
    } else if (curType === 'LWPOLYLINE') {
      const n = Math.min(lwx.length, lwy.length);
      if (n > 0) {
        for (let i = 0; i < n; i++) {
          xs.push(lwx[i]);
          ys.push(lwy[i]);
          zs.push(elev38);
        }
        entityCounts.LWPOLYLINE = (entityCounts.LWPOLYLINE || 0) + 1;
      }
    }
  };

  let pendingCode: string | null = null;
  let leftover = '';
  let lastEndedWithCR = false;
  let stopped = false;

  const processLine = (rawLine: string) => {
    if (stopped) return;
    if (pendingCode === null) {
      pendingCode = rawLine.trim();
      return;
    }

    const code = pendingCode;
    const valLine = rawLine;
    pendingCode = null;

    if (!inEntities) {
      if (code === '2' && valLine.trim().toUpperCase() === 'ENTITIES') {
        inEntities = true;
      }
      return;
    }

    if (code === '0') {
      const val = valLine.trim().toUpperCase();
      flushEntity();
      if (val === 'ENDSEC') {
        stopped = true;
        return;
      }
      curType = val;
      layer = '';
      x10 = y10 = z10 = null;
      x11 = y11 = z11 = null;
      x12 = y12 = z12 = null;
      x13 = y13 = z13 = null;
      elev38 = 0;
      if (lwx.length) lwx = [];
      if (lwy.length) lwy = [];
      return;
    }

    if (!curType) return;

    if (code === '8') {
      layer = valLine.trim();
      return;
    }

    if (
      code !== '10' && code !== '20' && code !== '30' &&
      code !== '11' && code !== '21' && code !== '31' &&
      code !== '12' && code !== '22' && code !== '32' &&
      code !== '13' && code !== '23' && code !== '33' &&
      code !== '38'
    ) {
      return;
    }

    const num = Number(valLine);
    if (!Number.isFinite(num)) return;

    if (curType === 'LWPOLYLINE') {
      if (code === '10') lwx.push(num);
      else if (code === '20') lwy.push(num);
      else if (code === '38') elev38 = num;
      return;
    }

    if (code === '10') x10 = num;
    else if (code === '20') y10 = num;
    else if (code === '30') z10 = num;
    else if (code === '11') x11 = num;
    else if (code === '21') y11 = num;
    else if (code === '31') z11 = num;
    else if (code === '12') x12 = num;
    else if (code === '22') y12 = num;
    else if (code === '32') z12 = num;
    else if (code === '13') x13 = num;
    else if (code === '23') y13 = num;
    else if (code === '33') z13 = num;
  };

  const decoder = new TextDecoder('utf-8');
  for (let offset = 0; offset < file.size && !stopped; offset += chunkBytes) {
    const end = Math.min(file.size, offset + chunkBytes);
    const buf = await readBlobArrayBuffer(file.slice(offset, end));
    const isLast = end >= file.size;
    const decoded = decoder.decode(buf, { stream: !isLast });
    const text = leftover + (lastEndedWithCR && decoded.startsWith('\n') ? decoded.slice(1) : decoded);
    lastEndedWithCR = false;

    let lineStart = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      if (ch === 10 || ch === 13) {
        processLine(text.slice(lineStart, i));
        if (stopped) break;
        if (ch === 13) {
          if (i + 1 < text.length) {
            if (text.charCodeAt(i + 1) === 10) {
              i++;
            }
          } else if (!isLast) {
            lastEndedWithCR = true;
          }
        }
        lineStart = i + 1;
      }
    }
    leftover = stopped ? '' : text.slice(lineStart);
  }

  if (!stopped && leftover.length > 0) {
    processLine(leftover);
  }
  if (!stopped) {
    flushEntity();
  }

  if (xs.length === 0) {
    return null;
  }

  return {
    filename: file.name,
    layers: Array.from(layers).sort(),
    entityCounts,
    sourcePointsCount: xs.length,
    x: xs.toFloat64Array(),
    y: ys.toFloat64Array(),
    z: zs.toFloat64Array(),
  };
}

function downsamplePreserveExtremes(parsed: ParsedDxfSummary): {
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
} {
  const n = parsed.x.length;
  if (n <= MAX_PACKED_POINTS) {
    return { x: parsed.x, y: parsed.y, z: parsed.z };
  }

  let minXIdx = 0, maxXIdx = 0, minYIdx = 0, maxYIdx = 0, minZIdx = 0, maxZIdx = 0;
  for (let i = 1; i < n; i++) {
    if (parsed.x[i] < parsed.x[minXIdx]) minXIdx = i;
    if (parsed.x[i] > parsed.x[maxXIdx]) maxXIdx = i;
    if (parsed.y[i] < parsed.y[minYIdx]) minYIdx = i;
    if (parsed.y[i] > parsed.y[maxYIdx]) maxYIdx = i;
    if (parsed.z[i] < parsed.z[minZIdx]) minZIdx = i;
    if (parsed.z[i] > parsed.z[maxZIdx]) maxZIdx = i;
  }

  const extremeSet = new Set([minXIdx, maxXIdx, minYIdx, maxYIdx, minZIdx, maxZIdx]);
  const selected = new Set<number>(extremeSet);
  const step = n / (MAX_PACKED_POINTS - extremeSet.size);
  for (let pos = 0; selected.size < MAX_PACKED_POINTS && Math.floor(pos) < n; pos += step) {
    selected.add(Math.floor(pos));
  }

  const indices = Array.from(selected).sort((a, b) => a - b);
  const outX = new Float64Array(indices.length);
  const outY = new Float64Array(indices.length);
  const outZ = new Float64Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    outX[i] = parsed.x[idx];
    outY[i] = parsed.y[idx];
    outZ[i] = parsed.z[idx];
  }
  return { x: outX, y: outY, z: outZ };
}

/**
 * Empaqueta un DXF en formato binario compacto GTOPO1 (+ gzip si está disponible)
 * para reducir decenas de MB de texto DXF a ~1 MB antes de subirlo a la API.
 */
export async function prepareTopographyUploadFile(file: File): Promise<File> {
  if (!file.name.toLowerCase().endsWith('.dxf')) {
    return file;
  }
  try {
    const parsed = await parseDxfFile(file);
    if (!parsed) {
      return file;
    }

    const { x, y, z } = downsamplePreserveExtremes(parsed);
    const count = x.length;
    const encoder = new TextEncoder();
    const magicBytes = encoder.encode(GTOPO_MAGIC);
    const metaBytes = encoder.encode(
      JSON.stringify({
        filename: parsed.filename,
        layers: parsed.layers,
        entity_counts: parsed.entityCounts,
        source_points_count: parsed.sourcePointsCount,
      }),
    );

    const headerLen = magicBytes.length + 4 + metaBytes.length;
    const payload = new Uint8Array(headerLen + count * 3 * 8);
    payload.set(magicBytes, 0);

    const view = new DataView(payload.buffer);
    view.setUint32(magicBytes.length, metaBytes.length, true);
    payload.set(metaBytes, magicBytes.length + 4);

    // Copiar Float64 little-endian preservando alineamiento byte-a-byte
    const xBytes = new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    const yBytes = new Uint8Array(y.buffer, y.byteOffset, y.byteLength);
    const zBytes = new Uint8Array(z.buffer, z.byteOffset, z.byteLength);
    let offset = headerLen;
    payload.set(xBytes, offset);
    offset += xBytes.length;
    payload.set(yBytes, offset);
    offset += yBytes.length;
    payload.set(zBytes, offset);

    const gz = await gzipBytes(payload);
    if (gz) {
      return new File([gz as BlobPart], `${file.name}.gtopo.gz`, { type: 'application/gzip' });
    }
    return new File([payload as BlobPart], `${file.name}.gtopo`, { type: 'application/octet-stream' });
  } catch {
    return file;
  }
}
