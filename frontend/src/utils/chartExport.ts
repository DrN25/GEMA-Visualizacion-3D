function sanitizeFileName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '_')
      .replace(/^_+|_+$/g, '') || 'grafico_gema'
  );
}

function cloneStyledSvg(svgEl: SVGSVGElement, darkMode: boolean): { markup: string; width: number; height: number } {
  const rect = svgEl.getBoundingClientRect();
  const vb = svgEl.viewBox.baseVal;
  const width = Math.max(Math.round(rect.width || vb?.width || 900), 600);
  const height = Math.max(Math.round(rect.height || vb?.height || 520), 400);

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));

  // Inline computed fills/strokes so exported SVG renders faithfully outside CSS cascade
  const srcNodes = svgEl.querySelectorAll('text, line, rect, circle, polygon, polyline, path');
  const dstNodes = clone.querySelectorAll('text, line, rect, circle, polygon, polyline, path');
  srcNodes.forEach((src, i) => {
    const dst = dstNodes[i] as SVGElement | undefined;
    if (!dst) return;
    const cs = window.getComputedStyle(src);
    if (src.tagName.toLowerCase() === 'text') {
      dst.setAttribute('fill', cs.fill || (darkMode ? '#cbd5e1' : '#334155'));
      dst.setAttribute('font-family', cs.fontFamily || 'Inter, sans-serif');
      dst.setAttribute('font-size', cs.fontSize || '11px');
    } else if (!dst.getAttribute('stroke') || dst.getAttribute('stroke') === 'currentColor') {
      if (cs.stroke && cs.stroke !== 'none') dst.setAttribute('stroke', cs.stroke);
    }
  });

  const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bgRect.setAttribute('x', '0');
  bgRect.setAttribute('y', '0');
  bgRect.setAttribute('width', '100%');
  bgRect.setAttribute('height', '100%');
  bgRect.setAttribute('fill', darkMode ? '#0B172A' : '#FFFFFF');
  clone.insertBefore(bgRect, clone.firstChild);

  const serializer = new XMLSerializer();
  return { markup: serializer.serializeToString(clone), width, height };
}

export function downloadChartSvg(container: HTMLElement | null, title: string, darkMode: boolean): boolean {
  const svgEl = container?.querySelector('svg');
  if (!svgEl) return false;
  const { markup } = cloneStyledSvg(svgEl, darkMode);
  const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFileName(title)}.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
  return true;
}

export function downloadChartPng(container: HTMLElement | null, title: string, darkMode: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const svgEl = container?.querySelector('svg');
    if (!svgEl) {
      resolve(false);
      return;
    }
    const { markup, width, height } = cloneStyledSvg(svgEl, darkMode);
    const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(false);
        return;
      }
      ctx.fillStyle = darkMode ? '#0B172A' : '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      canvas.toBlob((pngBlob) => {
        if (!pngBlob) {
          resolve(false);
          return;
        }
        const dlUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `${sanitizeFileName(title)}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(dlUrl), 500);
        resolve(true);
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };
    img.src = url;
  });
}
