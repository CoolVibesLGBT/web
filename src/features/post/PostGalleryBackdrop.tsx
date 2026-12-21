import { useEffect, useId, useRef } from 'react';

// Adapt the rounded-pane normal map used by YapıNet's Blazor header to a full viewport.
function createNormalMap(width: number, height: number) {
  const sampleScale = Math.min(1, 640 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * sampleScale));
  canvas.height = Math.max(1, Math.round(height * sampleScale));
  const context = canvas.getContext('2d');
  if (!context) return;

  const image = context.createImageData(canvas.width, canvas.height);
  const shortSide = Math.min(width, height);
  const radius = Math.min(48, shortSide / 2);
  const rim = Math.min(160, shortSide * 0.22);
  const halfWidth = width / 2 - radius;
  const halfHeight = height / 2 - radius;

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const dx = (x + 0.5) * width / canvas.width - width / 2;
      const dy = (y + 0.5) * height / canvas.height - height / 2;
      const ax = Math.abs(dx) - halfWidth;
      const ay = Math.abs(dy) - halfHeight;
      const cx = Math.max(0, ax);
      const cy = Math.max(0, ay);
      const distance = Math.hypot(cx, cy);
      const inset = radius - (distance + Math.min(0, Math.max(ax, ay)));
      const bend = Math.cos(Math.max(0, Math.min(1, inset / rim)) * Math.PI / 2) ** 2;
      const nx = Math.sign(dx) * (distance > 0 ? cx / distance : Number(ax >= ay));
      const ny = Math.sign(dy) * (distance > 0 ? cy / distance : Number(ay > ax));
      const index = (y * canvas.width + x) * 4;
      image.data[index] = 128 - nx * bend * 126;
      image.data[index + 1] = 128 - ny * bend * 126;
      image.data[index + 2] = 128;
      image.data[index + 3] = 255;
    }
  }

  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

export default function PostGalleryBackdrop() {
  const id = useId();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<SVGFilterElement>(null);
  const mapRef = useRef<SVGFEImageElement>(null);

  useEffect(() => {
    const surface = surfaceRef.current;
    const filter = filterRef.current;
    const map = mapRef.current;
    const filterUrl = `url("#${id}")`;
    // CSS.supports alone also accepts SVG URLs in engines that cannot render them as backdrops.
    const supportsRefraction = /\b(?:Chrome|HeadlessChrome|Chromium|Edg|OPR)\//.test(navigator.userAgent)
      && !/\b(?:CriOS|FxiOS|EdgiOS)\/|Android|iPhone|iPad/i.test(navigator.userAgent)
      && CSS.supports('backdrop-filter', filterUrl);
    if (!surface || !filter || !map || !supportsRefraction) return;

    const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce)');
    let frame = 0;
    const rebuild = () => {
      frame = 0;
      const { clientWidth: width, clientHeight: height } = surface;
      if (reducedTransparency.matches || width < 2 || height < 2) {
        surface.style.removeProperty('--cv-post-gallery-refraction');
        return;
      }

      const normalMap = createNormalMap(width, height);
      if (!normalMap) return;
      for (const element of [filter, map]) {
        element.setAttribute('width', String(width));
        element.setAttribute('height', String(height));
      }
      map.setAttribute('href', normalMap);
      surface.style.setProperty('--cv-post-gallery-refraction', filterUrl);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(rebuild);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(surface);
    reducedTransparency.addEventListener('change', schedule);
    return () => {
      observer.disconnect();
      reducedTransparency.removeEventListener('change', schedule);
      cancelAnimationFrame(frame);
    };
  }, [id]);

  return (
    <>
      <svg className="absolute pointer-events-none" width={0} height={0} aria-hidden="true" focusable="false">
        <defs>
          <filter ref={filterRef} id={id} x={0} y={0} width={1} height={1} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage ref={mapRef} x={0} y={0} width={1} height={1} preserveAspectRatio="none" result="normalMap" />
            <feGaussianBlur in="SourceGraphic" stdDeviation={3.4} result="softBackdrop" />
            <feDisplacementMap in="softBackdrop" in2="normalMap" scale={43} xChannelSelector="R" yChannelSelector="G" result="redLens" />
            <feDisplacementMap in="softBackdrop" in2="normalMap" scale={40} xChannelSelector="R" yChannelSelector="G" result="greenLens" />
            <feDisplacementMap in="softBackdrop" in2="normalMap" scale={37} xChannelSelector="R" yChannelSelector="G" result="blueLens" />
            <feColorMatrix in="redLens" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="redChannel" />
            <feColorMatrix in="greenLens" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="greenChannel" />
            <feColorMatrix in="blueLens" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blueChannel" />
            <feBlend in="redChannel" in2="greenChannel" mode="screen" result="redGreen" />
            <feBlend in="redGreen" in2="blueChannel" mode="screen" result="spectrum" />
            <feColorMatrix in="spectrum" type="saturate" values="1.7" />
          </filter>
        </defs>
      </svg>
      <div ref={surfaceRef} className="cv-post-gallery-backdrop absolute inset-0 pointer-events-none" aria-hidden="true" />
    </>
  );
}
