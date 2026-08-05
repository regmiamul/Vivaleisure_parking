import { useCallback, useEffect, useRef, useState } from 'react';
import Webcam from 'react-webcam';
import { preloadOcrWorker } from '../../utils/ocrWorker';
import './CameraCapture.css';

/**
 * Fullscreen capture view.
 *
 * The OCR worker is warmed up as soon as the camera opens, so the ~15 MB of
 * language data downloads while the user is lining up the shot rather than
 * after they press the shutter.
 */
export default function CameraCapture({ open, onCapture, onClose, busy = false }) {
  const webcamRef = useRef(null);
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReady(false);
    setCameraError(null);
    // Fire and forget; a failure here surfaces when the scan runs.
    void preloadOcrWorker().catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const capture = useCallback(() => {
    if (busy || !ready) return;
    const dataUrl = webcamRef.current?.getScreenshot();
    if (dataUrl) onCapture(dataUrl);
  }, [busy, ready, onCapture]);

  if (!open) return null;

  return (
    <div className="camera-container" role="dialog" aria-modal="true" aria-label="Camera">
      <div className="camera-header">
        <button
          type="button"
          onClick={onClose}
          className="camera-icon-button"
          aria-label="Close the camera"
        >
          ✕
        </button>

        <p className="camera-hint">Fill the frame with the receipt</p>

        <button
          type="button"
          onClick={() => setFacingMode((mode) => (mode === 'environment' ? 'user' : 'environment'))}
          className="camera-icon-button"
          aria-label="Switch camera"
        >
          🔄
        </button>
      </div>

      <div className="camera-viewport">
        {cameraError ? (
          <div className="camera-error" role="alert">
            <p>{cameraError}</p>
            <p className="camera-error-hint">
              Check that the browser is allowed to use the camera, then try again.
            </p>
          </div>
        ) : (
          <>
            <Webcam
              audio={false}
              ref={webcamRef}
              screenshotFormat="image/jpeg"
              screenshotQuality={0.95}
              imageSmoothing
              onUserMedia={() => setReady(true)}
              onUserMediaError={(error) =>
                setCameraError(
                  error?.name === 'NotAllowedError'
                    ? 'Camera access was denied.'
                    : 'No camera is available on this device.'
                )
              }
              videoConstraints={{
                facingMode,
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              }}
              className="camera-video"
            />
            {/* A guide, not a crop — the whole frame is captured. */}
            <div className="camera-guide" aria-hidden="true" />
            {!ready && <div className="camera-loading">Starting the camera…</div>}
          </>
        )}
      </div>

      <div className="camera-controls">
        <button
          type="button"
          onClick={capture}
          className="camera-shutter"
          aria-label="Take a photo"
          disabled={busy || !ready || Boolean(cameraError)}
        >
          <span className="camera-shutter-inner" />
        </button>
      </div>
    </div>
  );
}
