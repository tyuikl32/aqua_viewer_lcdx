import { useState, type ReactNode } from 'react';
import { enableImages } from '@/lib/utils';

type Props = {
  src: string;
  fallbackSrc?: string | null;
  alt?: string;
  className?: string;
  fallback?: ReactNode;
};

// Keep the label in the layout until the same image element has loaded.
// Keying by URL also resets failed/loaded state when a visibility toggle changes.
export function PlaylogImage(props: Props) {
  return <ImageWithFallback key={`${props.src}|${props.fallbackSrc ?? ''}`} {...props} />;
}

function ImageWithFallback({ src, fallbackSrc, alt, className, fallback }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [useFallback, setUseFallback] = useState(false);
  const currentSrc = useFallback && fallbackSrc ? fallbackSrc : src;
  const label = fallback ?? (alt ? <span className={className}>{alt}</span> : null);
  if (!enableImages || !currentSrc || status === 'failed') return label;
  return (
    <>
      {status !== 'ready' && label}
      <img
        src={currentSrc}
        alt={alt ?? ''}
        className={className}
        hidden={status !== 'ready'}
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setStatus('ready')}
        onError={() => {
          if (!useFallback && fallbackSrc && fallbackSrc !== src) {
            setUseFallback(true);
            setStatus('loading');
            return;
          }
          setStatus('failed');
        }}
      />
    </>
  );
}
