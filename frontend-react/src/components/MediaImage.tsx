import { useState } from 'react';
import type { ImgHTMLAttributes, ReactNode } from 'react';
import { resolveMediaUrl } from '../api/api';

interface MediaImageProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError'> {
  src?: string | null;
  onRefresh?: () => Promise<void> | void;
  fallback?: ReactNode;
}

interface MediaImageContentProps
  extends Omit<MediaImageProps, 'src'> {
  resolvedSrc: string;
}

const MediaImageContent = ({
  resolvedSrc,
  onRefresh,
  fallback = null,
  alt,
  ...props
}: MediaImageContentProps) => {
  const [failed, setFailed] = useState(false);
  const [retried, setRetried] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const handleError = async () => {
    if (!retried && onRefresh) {
      setRetried(true);
      try {
        await onRefresh();
        setRetryKey((value) => value + 1);
      } catch {
        setFailed(true);
      }
      return;
    }
    setFailed(true);
  };

  if (!resolvedSrc || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      key={`${resolvedSrc}-${retryKey}`}
      src={resolvedSrc}
      alt={alt}
      onError={handleError}
      {...props}
    />
  );
};

const MediaImage = ({ src, ...props }: MediaImageProps) => {
  const resolvedSrc = resolveMediaUrl(src);
  return (
    <MediaImageContent
      key={resolvedSrc}
      resolvedSrc={resolvedSrc}
      {...props}
    />
  );
};

export default MediaImage;
