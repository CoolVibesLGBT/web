import { useId, type CSSProperties } from 'react';

const edges = [
  { side: 'top', vertical: false, color: '#80ff00' },
  { side: 'right', vertical: true, color: '#008000' },
  { side: 'bottom', vertical: false, color: '#800000' },
  { side: 'left', vertical: true, color: '#ff8000' },
] as const;

function edgeMap({ side, vertical, color }: typeof edges[number]) {
  const reverse = side === 'bottom' || side === 'right';
  const axis = vertical ? 'x' : 'y';
  const otherAxis = vertical ? 'y' : 'x';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><defs><linearGradient id="edge" ${axis}1="${reverse ? '100%' : '0%'}" ${axis}2="${reverse ? '0%' : '100%'}" ${otherAxis}2="0%"><stop stop-color="${color}"/><stop offset=".85" stop-color="#808000"/></linearGradient></defs><rect width="16" height="16" fill="url(#edge)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// Each edge samples a narrow strip of the page with a static displacement map.
const edgeMaps = edges.map(edgeMap);

export default function PostGalleryBackdrop() {
  const id = useId();
  const gleamId = `${id}-gleam`;
  return (
    <div className="cv-post-gallery-glass" aria-hidden="true">
      <svg className="cv-post-gallery-glass-defs" width="0" height="0" focusable="false">
        <defs>
          {edges.map(({ side }, index) => (
            <filter key={side} id={`${id}-${side}`} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={edgeMaps[index]} preserveAspectRatio="none" width="100%" height="100%" result="edgeMap" />
              <feDisplacementMap in="SourceGraphic" in2="edgeMap" scale="24" xChannelSelector="R" yChannelSelector="G" />
            </filter>
          ))}
          <linearGradient id={gleamId}>
            <stop stopColor="#a0d7ff" stopOpacity=".09" />
            <stop offset=".25" stopColor="#abdcff" stopOpacity=".45" />
            <stop offset=".48" stopColor="#fff" stopOpacity=".68" />
            <stop offset=".68" stopColor="#ffd0de" stopOpacity=".37" />
            <stop offset="1" stopColor="#ffcda8" stopOpacity=".08" />
          </linearGradient>
          <linearGradient id={`${gleamId}-vertical`} href={`#${gleamId}`} x2="0%" y2="100%" />
        </defs>
      </svg>
      {edges.map(({ side, vertical }) => (
        <div className="cv-post-gallery-refraction" data-edge={side} key={side}
          style={{ '--cv-edge-filter': `url("#${id}-${side}")` } as CSSProperties}>
          <svg className="cv-post-gallery-gleam" viewBox={vertical ? '0 0 30 160' : '0 0 160 30'} preserveAspectRatio="none" focusable="false">
            <path d={vertical ? 'M2 0C3 20 9 47 4 80S2 137 4 160' : 'M0 2C20 3 47 9 80 4S137 2 160 4'}
              fill="none" stroke={`url(#${vertical ? `${gleamId}-vertical` : gleamId})`} strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      ))}
    </div>
  );
}
