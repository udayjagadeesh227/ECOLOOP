import { useEffect, useRef, useState } from 'react';

export function Scanner({ onScan, close }: {onScan: (text: string) => void; close: () => void}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let closed = false;
    let controls: { stop: () => void } | undefined;
    async function open() {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (closed || !video.current) return;
        controls = await new BrowserQRCodeReader().decodeFromVideoDevice(undefined, video.current, (result, _failure, scanner) => {
          if (!closed && result) {
            scanner.stop();
            onScan(result.getText());
          }
        });
        if (closed) controls.stop();
      } catch {
        if (!closed) setError('Camera unavailable. Allow camera access or enter the household identifier below.');
      }
    }
    void open();
    return () => { closed = true; controls?.stop(); };
  }, [onScan]);
  return <div><video ref={video} muted playsInline aria-label="QR scanner preview" />{error && <p role="alert">{error}</p>}
    <button type="button" onClick={close}>Close camera</button></div>;
}

