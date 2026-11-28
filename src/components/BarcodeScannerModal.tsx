import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, X, RefreshCw, AlertCircle, Sparkles, Upload, Keyboard, Image as ImageIcon, Check, Zap, Flashlight } from 'lucide-react';
import { Product } from '../types/accounting';
import { cleanBarcode, isBarcodeMatch } from '../utils/searchUtils';
import { playSuccessBeep, playErrorBeep } from '../utils/audioUtils';
import { decode1DBarcodeFromImageData } from '../utils/fastBarcodeDecoder';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (scannedCode: string) => void;
  title?: string;
  continuous?: boolean;
  products?: Product[];
}

const DESIRED_BARCODE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar'
];

const HTML5_SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR
];

const isWebOrSocialUrl = (raw: string): boolean => {
  const val = raw.trim().toLowerCase();
  if (!val) return false;
  return (
    /^https?:\/\//i.test(val) ||
    /^www\./i.test(val) ||
    /^(mailto:|tel:|sms:|geo:|wifi:)/i.test(val) ||
    /(facebook\.com|fb\.com|instagram\.com|wa\.me|whatsapp\.com|t\.me|telegram\.me|tiktok\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|snapchat\.com|linkedin\.com)/i.test(val)
  );
};

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
  title = 'مسح الباركود باستخدام كاميرا الموبايل',
  continuous = false,
  products = []
}) => {
  const [activeTab, setActiveTab] = useState<'camera' | 'file' | 'manual'>('camera');
  const [error, setError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [isFileProcessing, setIsFileProcessing] = useState(false);
  const [fileScanSuccessMsg, setFileScanSuccessMsg] = useState<string | null>(null);
  const [continuousScanMsg, setContinuousScanMsg] = useState<string | null>(null);
  const [continuousScanError, setContinuousScanError] = useState<string | null>(null);
  const [ignoredUrlNotice, setIgnoredUrlNotice] = useState<string | null>(null);
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [hasZoom, setHasZoom] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const zoomRangeRef = useRef<{ min: number; max: number }>({ min: 1, max: 1 });
  const [usingNativeDetector, setUsingNativeDetector] = useState(false);
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [focusPulse, setFocusPulse] = useState(false);

  const lastScanTimeRef = useRef<{ [code: string]: number }>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nativeDetectorRef = useRef<any>(null);
  const hiddenScannerRef = useRef<Html5Qrcode | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const roiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastFastScanRef = useRef<number>(0);
  const ignoredUrlTimerRef = useRef<number | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const lastFallbackScanRef = useRef<number>(0);
  const isFallbackBusyRef = useRef<boolean>(false);
  const isScanningRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasScannedRef = useRef<boolean>(false);
  const isStoppingRef = useRef<boolean>(false);
  const isMountedRef = useRef(true);

  const hiddenDecoderId = 'hidden-barcode-decoder-box';

  const handleClose = async () => {
    if (isClosing) return;
    setIsClosing(true);
    try {
      await stopScanner();
    } catch (err) {
      console.warn('Error in stopScanner during close:', err);
    } finally {
      setIsClosing(false);
      onClose();
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      hasScannedRef.current = false;
      stopScanner();
      return;
    }

    hasScannedRef.current = false;
    setError(null);
    setIsPermissionDenied(false);
    setManualCode('');
    setFileScanSuccessMsg(null);
    setIsTorchOn(false);
    setHasTorch(false);
    setHasZoom(false);
    setIsZoomed(false);

    if (activeTab === 'camera') {
      startRearCameraScanner();
    } else {
      stopScanner();
    }

    return () => {
      stopScanner();
    };
  }, [isOpen, activeTab]);

  const isIgnoredCode = (rawCode: string): boolean => {
    if (!isWebOrSocialUrl(rawCode)) return false;
    const cleaned = cleanBarcode(rawCode);
    if (cleaned && products?.some((p) => isBarcodeMatch(p.barcode, cleaned))) {
      return false;
    }
    return true;
  };

  const notifyIgnoredUrl = () => {
    setIgnoredUrlNotice('تم تجاهل رمز رابط ويب/فيسبوك — وجّه الكاميرا نحو باركود المنتج الرقمي');
    if (ignoredUrlTimerRef.current !== null) {
      clearTimeout(ignoredUrlTimerRef.current);
    }
    ignoredUrlTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) {
        setIgnoredUrlNotice(null);
      }
    }, 2500);
  };

  // Pick the best barcode when multiple barcodes (e.g., promo QR + product EAN-13) are in the same frame
  const pickBestBarcode = (barcodes: Array<{ rawValue?: string; format?: string }>): string | null => {
    const valid = barcodes.filter((b) => b && typeof b.rawValue === 'string' && b.rawValue.trim().length > 0);
    if (valid.length === 0) return null;

    // 1. Prioritize an exact match with any product in inventory
    if (products && products.length > 0) {
      const inventoryMatch = valid.find((b) => {
        const cleaned = cleanBarcode(b.rawValue!);
        return cleaned && products.some((p) => isBarcodeMatch(p.barcode, cleaned));
      });
      if (inventoryMatch) return inventoryMatch.rawValue!.trim();
    }

    // 2. Filter out social/website QR links so marketing codes never hijack invoicing
    const nonUrlBarcodes = valid.filter((b) => !isIgnoredCode(b.rawValue!));
    if (nonUrlBarcodes.length === 0) {
      notifyIgnoredUrl();
      return null;
    }

    // 3. Prioritize 1D retail product barcodes over any 2D codes
    const oneDBarcode = nonUrlBarcodes.find(
      (b) => !b.format || !['qr_code', 'aztec', 'data_matrix', 'pdf417'].includes(b.format)
    );
    if (oneDBarcode) return oneDBarcode.rawValue!.trim();

    return nonUrlBarcodes[0].rawValue!.trim();
  };

  const initNativeDetector = async (): Promise<any | null> => {
    if (!('BarcodeDetector' in window)) return null;
    try {
      const DetectorClass = (window as any).BarcodeDetector;
      let formatsToUse = DESIRED_BARCODE_FORMATS;
      if (typeof DetectorClass.getSupportedFormats === 'function') {
        const supported: string[] = await DetectorClass.getSupportedFormats();
        formatsToUse = DESIRED_BARCODE_FORMATS.filter((f) => supported.includes(f));
      }
      if (formatsToUse.length === 0) return null;
      return new DetectorClass({ formats: formatsToUse });
    } catch (e) {
      console.warn('Native BarcodeDetector init skipped:', e);
      return null;
    }
  };

  const getHiddenHtml5Scanner = (): Html5Qrcode | null => {
    if (hiddenScannerRef.current) return hiddenScannerRef.current;
    const el = document.getElementById(hiddenDecoderId);
    if (!el) return null;
    const instance = new Html5Qrcode(hiddenDecoderId, {
      formatsToSupport: HTML5_SUPPORTED_FORMATS,
      verbose: false
    });
    hiddenScannerRef.current = instance;
    return instance;
  };

  // Extract central visible region at native sharpness (full 100% visible width so left/right quiet zones never clip)
  const captureVisibleBandToCanvas = (
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    maxWidth: number = 1280,
    heightFraction: number = 0.78
  ): CanvasRenderingContext2D | null => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    const cw = video.clientWidth || vw;
    const ch = video.clientHeight || vh;
    const coverScale = Math.max(cw / vw, ch / vh);
    const visW = cw / coverScale;
    const visH = ch / coverScale;
    const visX = (vw - visW) / 2;
    const visY = (vh - visH) / 2;

    const cropW = Math.min(vw, visW);
    const cropH = Math.min(vh, visH * heightFraction);
    const sx = Math.max(0, Math.round(visX + (visW - cropW) / 2));
    const sy = Math.max(0, Math.round(visY + (visH - cropH) / 2));
    const sw = Math.max(1, Math.min(vw - sx, Math.round(cropW)));
    const sh = Math.max(1, Math.min(vh - sy, Math.round(cropH)));

    const outScale = sw > maxWidth ? maxWidth / sw : 1;
    const outW = Math.max(1, Math.round(sw * outScale));
    const outH = Math.max(1, Math.round(sh * outScale));

    if (canvas.width !== outW || canvas.height !== outH) {
      canvas.width = outW;
      canvas.height = outH;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
    return ctx;
  };

  // Engine 1: Instant pure-TS adaptive multi-scanline 1D decoder (EAN-13 / UPC-A / EAN-8 / Code-128)
  const runFast1DBarcodePass = (video: HTMLVideoElement): string | null => {
    try {
      if (!roiCanvasRef.current) {
        roiCanvasRef.current = document.createElement('canvas');
      }
      const canvas = roiCanvasRef.current;
      const ctx = captureVisibleBandToCanvas(video, canvas, 1280, 0.78);
      if (!ctx) return null;
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return decode1DBarcodeFromImageData(imageData);
    } catch {
      return null;
    }
  };

  // Engine 3: Backup ZXing decoder for Code-39 / Code-93 / ITF / Codabar
  const decodeVideoFrameWithFallback = async (video: HTMLVideoElement): Promise<void> => {
    try {
      const scanner = getHiddenHtml5Scanner();
      if (!scanner || video.videoWidth === 0 || video.videoHeight === 0) return;

      if (!offscreenCanvasRef.current) {
        offscreenCanvasRef.current = document.createElement('canvas');
      }
      const canvas = offscreenCanvasRef.current;
      const ctx = captureVisibleBandToCanvas(video, canvas, 1280, 0.78);
      if (!ctx) return;

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95)
      );
      if (!blob || !isMountedRef.current || !isScanningRef.current) return;

      const file = new File([blob], 'frame.jpg', { type: 'image/jpeg' });
      const result = await scanner.scanFileV2(file, false);
      if (result && result.decodedText && isMountedRef.current && isScanningRef.current) {
        handleSuccess(result.decodedText.trim());
      }
    } catch {
      // Expected on frames where no barcode is decoded yet
    }
  };

  const acquireRearCameraStream = async (): Promise<MediaStream> => {
    const attempts: MediaStreamConstraints[] = [
      // 1. Primary rear camera at Full HD (sharpest 1D barcode lines)
      {
        video: {
          facingMode: { exact: 'environment' },
          width: { ideal: 1920, min: 1280 },
          height: { ideal: 1080, min: 720 }
        },
        audio: false
      },
      // 2. Primary rear camera at HD 720p
      {
        video: {
          facingMode: { exact: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      },
      // 3. Rear camera without resolution restriction
      {
        video: {
          facingMode: { exact: 'environment' }
        },
        audio: false
      },
      // 4. Ideal rear camera (graceful fallback for single-camera devices/desktops)
      {
        video: {
          facingMode: 'environment',
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      }
    ];

    let lastErr: any = null;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err: any) {
        lastErr = err;
        const name = err?.name || '';
        // Immediately stop retrying if user denied permission or hardware is blocked
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          throw err;
        }
      }
    }
    throw lastErr || new Error('Unable to access rear camera');
  };

  // Ensure multi-lens Android phones use the main autofocus rear lens (not a fixed-focus ultrawide lens)
  const ensureAutofocusRearLens = async (initialStream: MediaStream): Promise<MediaStream> => {
    try {
      const track = initialStream.getVideoTracks()[0];
      if (!track) return initialStream;

      const capabilities: any = track.getCapabilities ? track.getCapabilities() : {};
      const focusModes: string[] = Array.isArray(capabilities?.focusMode) ? capabilities.focusMode : [];
      const hasAutofocus = focusModes.includes('continuous') || focusModes.includes('auto');
      const labelLower = (track.label || '').toLowerCase();
      const looksLikeSecondaryLens =
        labelLower.includes('wide') ||
        labelLower.includes('ultra') ||
        labelLower.includes('macro') ||
        labelLower.includes('depth') ||
        labelLower.includes('camera2 2');

      if (hasAutofocus && !looksLikeSecondaryLens) {
        return initialStream;
      }

      const devices = await navigator.mediaDevices.enumerateDevices();
      const backCameras = devices.filter(
        (d) =>
          d.kind === 'videoinput' &&
          d.deviceId &&
          d.deviceId !== track.getSettings?.().deviceId &&
          (d.label.toLowerCase().includes('back') ||
            d.label.toLowerCase().includes('rear') ||
            d.label.toLowerCase().includes('environment') ||
            d.label.includes('0'))
      );

      // Prefer camera0 / primary back lens without "wide" or "2"
      const primaryBack =
        backCameras.find(
          (d) =>
            (d.label.includes('0') || !d.label.toLowerCase().includes('wide')) &&
            !d.label.toLowerCase().includes('ultra') &&
            !d.label.toLowerCase().includes('macro')
        ) || backCameras[0];

      if (!primaryBack) return initialStream;

      // Stop current secondary stream before requesting the primary autofocus rear camera
      initialStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });

      return await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: primaryBack.deviceId },
          width: { ideal: 1920, min: 1280 },
          height: { ideal: 1080, min: 720 }
        },
        audio: false
      });
    } catch {
      return initialStream;
    }
  };

  const configureTrackCapabilities = async (stream: MediaStream) => {
    try {
      const track = stream.getVideoTracks()[0];
      if (!track) return;

      const capabilities: any = track.getCapabilities ? track.getCapabilities() : {};
      setHasTorch(Boolean(capabilities && capabilities.torch));

      const advanced: any = {};
      if (Array.isArray(capabilities?.focusMode)) {
        if (capabilities.focusMode.includes('continuous')) {
          advanced.focusMode = 'continuous';
        } else if (capabilities.focusMode.includes('auto')) {
          advanced.focusMode = 'auto';
        }
      }
      if (Array.isArray(capabilities?.exposureMode) && capabilities.exposureMode.includes('continuous')) {
        advanced.exposureMode = 'continuous';
      }
      if (Array.isArray(capabilities?.whiteBalanceMode) && capabilities.whiteBalanceMode.includes('continuous')) {
        advanced.whiteBalanceMode = 'continuous';
      }

      if (Object.keys(advanced).length > 0) {
        await track.applyConstraints({ advanced: [advanced] });
      }

      // Detect zoom capability for optional user toggle (default stays at natural 1.0x so quiet zones never clip)
      if (
        capabilities?.zoom &&
        typeof capabilities.zoom.min === 'number' &&
        typeof capabilities.zoom.max === 'number' &&
        capabilities.zoom.max >= 2
      ) {
        zoomRangeRef.current = { min: capabilities.zoom.min, max: capabilities.zoom.max };
        setHasZoom(true);
      } else {
        setHasZoom(false);
      }
    } catch (err) {
      console.warn('Could not apply continuous focus constraints:', err);
    }
  };

  const handleTapToFocus = async () => {
    setFocusPulse(true);
    setTimeout(() => setFocusPulse(false), 600);

    try {
      const stream = mediaStreamRef.current;
      const track = stream?.getVideoTracks()[0];
      if (track) {
        const capabilities: any = track.getCapabilities ? track.getCapabilities() : {};
        const modes: string[] = Array.isArray(capabilities?.focusMode) ? capabilities.focusMode : [];
        if (modes.includes('single-shot') && modes.includes('continuous')) {
          await track.applyConstraints({ advanced: [{ focusMode: 'single-shot', torch: isTorchOn } as any] });
          setTimeout(async () => {
            if (isMountedRef.current && isScanningRef.current) {
              try {
                await track.applyConstraints({ advanced: [{ focusMode: 'continuous', torch: isTorchOn } as any] });
              } catch {}
            }
          }, 220);
        }
      }

      // Trigger an immediate frame decode right after focus tap
      const currentVideo = videoRef.current;
      if (currentVideo && currentVideo.readyState >= 2 && currentVideo.videoWidth > 0) {
        const fastCode = runFast1DBarcodePass(currentVideo);
        if (fastCode) {
          handleSuccess(fastCode);
        } else if (!isFallbackBusyRef.current) {
          isFallbackBusyRef.current = true;
          decodeVideoFrameWithFallback(currentVideo).finally(() => {
            isFallbackBusyRef.current = false;
          });
        }
      }
    } catch {}
  };

  const startRearCameraScanner = async () => {
    try {
      setError(null);
      await stopScanner();
      if (!isMountedRef.current) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('المتصفح الحالي لا يدعم تشغيل الكاميرا الحية. يمكنك استخدام "التقاط صورة" أو "الإدخال اليدوي".');
        return;
      }

      const detector = await initNativeDetector();
      nativeDetectorRef.current = detector;
      setUsingNativeDetector(Boolean(detector));

      let stream = await acquireRearCameraStream();
      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        return;
      }

      stream = await ensureAutofocusRearLens(stream);
      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        return;
      }

      mediaStreamRef.current = stream;

      // Wait briefly for video element to mount in DOM
      let videoEl = videoRef.current;
      let attempts = 0;
      while (!videoEl && attempts < 15) {
        attempts++;
        await new Promise((r) => setTimeout(r, 40));
        videoEl = videoRef.current;
      }

      if (!videoEl) {
        stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
        mediaStreamRef.current = null;
        return;
      }

      videoEl.srcObject = stream;
      try {
        await videoEl.play();
      } catch (playErr) {
        console.warn('Video play notice:', playErr);
      }

      await configureTrackCapabilities(stream);
      if (!isMountedRef.current) return;

      isScanningRef.current = true;
      setIsScanning(true);

      let loopCycle = 0;
      const scanLoop = async () => {
        if (!isMountedRef.current || !isScanningRef.current) return;
        const currentVideo = videoRef.current;

        if (currentVideo && currentVideo.readyState >= 2 && currentVideo.videoWidth > 0 && currentVideo.videoHeight > 0) {
          loopCycle++;
          let detected = false;
          const now = Date.now();

          // Engine 1: Deterministic pure-TS adaptive scanline 1D decoder runs FIRST (never blocked by GPU/native stalls)
          const fastInterval = nativeDetectorRef.current ? 110 : 85;
          if (now - lastFastScanRef.current >= fastInterval) {
            lastFastScanRef.current = now;
            const fastCode = runFast1DBarcodePass(currentVideo);
            if (fastCode) {
              detected = true;
              handleSuccess(fastCode);
            }
          }

          // Engine 2: Native BarcodeDetector with 180ms safety timeout, alternating <video> and crisp 2D ROI canvas
          if (!detected && nativeDetectorRef.current) {
            try {
              const target: any =
                loopCycle % 3 === 0 && roiCanvasRef.current && roiCanvasRef.current.width > 0
                  ? roiCanvasRef.current
                  : currentVideo;
              const barcodes = await Promise.race<any[]>([
                nativeDetectorRef.current.detect(target),
                new Promise<any[]>((resolve) => window.setTimeout(() => resolve([]), 180))
              ]);
              if (barcodes && barcodes.length > 0) {
                const picked = pickBestBarcode(barcodes);
                if (picked) {
                  detected = true;
                  handleSuccess(picked);
                }
              }
            } catch (detErr) {
              console.warn('Native BarcodeDetector frame error, switching to software decoders:', detErr);
              nativeDetectorRef.current = null;
              setUsingNativeDetector(false);
            }
          }

          // Engine 3: Backup ZXing decoder for Code-39 / Code-93 / ITF / Codabar
          const fallbackInterval = nativeDetectorRef.current ? 650 : 380;
          if (!detected && now - lastFallbackScanRef.current >= fallbackInterval && !isFallbackBusyRef.current) {
            lastFallbackScanRef.current = now;
            isFallbackBusyRef.current = true;
            decodeVideoFrameWithFallback(currentVideo).finally(() => {
              isFallbackBusyRef.current = false;
            });
          }
        }

        if (isMountedRef.current && isScanningRef.current) {
          scanTimerRef.current = window.setTimeout(scanLoop, nativeDetectorRef.current ? 75 : 95);
        }
      };

      scanTimerRef.current = window.setTimeout(scanLoop, 120);
    } catch (err: any) {
      console.warn('Rear camera scanner error:', err);
      const errStr = String(err).toLowerCase();
      const isPermission =
        errStr.includes('notallowederror') ||
        errStr.includes('permission') ||
        errStr.includes('denied') ||
        (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError' || err.name === 'NotReadableError'));

      if (isPermission) {
        setIsPermissionDenied(true);
        setError('NotAllowedError: Permission denied');
      } else {
        setError('تعذر تشغيل الكاميرا الخلفية تلقائياً. يمكنك إعادة المحاولة، أو استخدام "التقاط صورة"، أو "الإدخال اليدوي".');
      }
      isScanningRef.current = false;
      setIsScanning(false);
    }
  };

  const stopScanner = async () => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    try {
      isScanningRef.current = false;

      if (scanTimerRef.current !== null) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }

      if (ignoredUrlTimerRef.current !== null) {
        clearTimeout(ignoredUrlTimerRef.current);
        ignoredUrlTimerRef.current = null;
      }

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {}
        });
        mediaStreamRef.current = null;
      }

      if (videoRef.current) {
        try {
          videoRef.current.pause();
        } catch {}
        videoRef.current.srcObject = null;
      }

      if (hiddenScannerRef.current) {
        try {
          hiddenScannerRef.current.clear();
        } catch {}
        hiddenScannerRef.current = null;
      }

      setIsScanning(false);
      setIsTorchOn(false);
    } finally {
      isStoppingRef.current = false;
    }
  };

  const toggleTorch = async () => {
    const nextState = !isTorchOn;
    try {
      const stream = mediaStreamRef.current;
      const track = stream?.getVideoTracks()[0];
      if (track) {
        await track.applyConstraints({
          advanced: [{ torch: nextState } as any]
        });
        setIsTorchOn(nextState);
      }
    } catch (err) {
      console.warn('Torch toggle failed:', err);
    }
  };

  const toggleZoom = async () => {
    const nextZoomed = !isZoomed;
    try {
      const stream = mediaStreamRef.current;
      const track = stream?.getVideoTracks()[0];
      if (track) {
        const { min, max } = zoomRangeRef.current;
        const targetZoom = nextZoomed ? Math.min(max, Math.max(min, 1.5)) : Math.max(min, 1);
        await track.applyConstraints({
          advanced: [{ zoom: targetZoom } as any]
        });
        setIsZoomed(nextZoomed);
      }
    } catch (err) {
      console.warn('Zoom toggle failed:', err);
    }
  };

  const handleSuccess = (code: string) => {
    if (!isOpen) return;
    if (isIgnoredCode(code)) {
      notifyIgnoredUrl();
      return;
    }
    const now = Date.now();
    const cleanCode = cleanBarcode(code);
    if (!cleanCode) return;

    const hasExactMatch = products?.some((p) => isBarcodeMatch(p.barcode, cleanCode));

    if (!hasExactMatch && products && products.length > 0 && cleanCode.length >= 3 && cleanCode.length <= 10) {
      const isPartialOfExisting = products.some((p) => {
        const cleanP = cleanBarcode(p.barcode);
        return cleanP.startsWith(cleanCode) && cleanP !== cleanCode;
      });
      if (isPartialOfExisting) {
        return;
      }
    }

    const lastTime = lastScanTimeRef.current[cleanCode] || 0;
    if (now - lastTime < 3000) {
      return;
    }
    lastScanTimeRef.current[cleanCode] = now;

    if (continuous) {
      onScanSuccess(code);

      const matchedProd = products?.find((p) => isBarcodeMatch(p.barcode, cleanCode));
      if (matchedProd) {
        playSuccessBeep();
        setContinuousScanError(null);
        setContinuousScanMsg(`تمت إضافة: "${matchedProd.name}" ⚡`);
      } else {
        playErrorBeep();
        setContinuousScanMsg(null);
        setContinuousScanError(`تمت قراءة باركود: "${code}" (الباركود غير مسجل في المخزن!)`);
      }

      setTimeout(() => {
        if (isMountedRef.current) {
          setContinuousScanMsg(null);
          setContinuousScanError(null);
        }
      }, 3000);
    } else {
      if (hasScannedRef.current) return;
      hasScannedRef.current = true;

      const matchedProd = products?.find((p) => isBarcodeMatch(p.barcode, cleanCode));
      if (matchedProd) {
        playSuccessBeep();
      } else {
        playErrorBeep();
      }

      handleClose()
        .then(() => {
          onScanSuccess(code);
        })
        .catch((err) => {
          console.warn('Error during handleClose:', err);
          onScanSuccess(code);
        });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsFileProcessing(true);
      setError(null);
      setFileScanSuccessMsg(null);

      // Fast check with native BarcodeDetector + adaptive 1D scanline decoder for uploaded file image
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.src = objUrl;
      await img.decode();

      try {
        const detector = await initNativeDetector();
        if (detector) {
          const barcodes = await detector.detect(img);
          if (barcodes && barcodes.length > 0) {
            const picked = pickBestBarcode(barcodes);
            if (picked) {
              setFileScanSuccessMsg(`تم الالتقاط السريع: ${picked}`);
              setTimeout(() => handleSuccess(picked), 250);
              return;
            }
          }
        }
      } catch (nativeErr) {
        console.warn('Native image scan fallback to 1D decoder', nativeErr);
      }

      // Adaptive pure-TS 1D scanline check on uploaded photo
      try {
        const tmpCanvas = document.createElement('canvas');
        const scale = img.naturalWidth > 1280 ? 1280 / img.naturalWidth : 1;
        tmpCanvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        tmpCanvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const tmpCtx = tmpCanvas.getContext('2d', { willReadFrequently: true });
        if (tmpCtx) {
          tmpCtx.drawImage(img, 0, 0, tmpCanvas.width, tmpCanvas.height);
          const fastImgCode = decode1DBarcodeFromImageData(
            tmpCtx.getImageData(0, 0, tmpCanvas.width, tmpCanvas.height)
          );
          if (fastImgCode) {
            setFileScanSuccessMsg(`تم الالتقاط السريع: ${fastImgCode}`);
            setTimeout(() => handleSuccess(fastImgCode), 250);
            return;
          }
        }
      } catch {
        // Continue to ZXing fallback
      } finally {
        URL.revokeObjectURL(objUrl);
      }

      // Fallback file scan using hidden decoder container
      const html5Qrcode =
        getHiddenHtml5Scanner() ||
        new Html5Qrcode(hiddenDecoderId, {
          formatsToSupport: HTML5_SUPPORTED_FORMATS,
          verbose: false
        });

      const decodedResult = await html5Qrcode.scanFileV2(file, false);
      if (decodedResult && decodedResult.decodedText) {
        const scannedCode = decodedResult.decodedText.trim();
        if (isIgnoredCode(scannedCode)) {
          setError('تم تجاهل رمز رابط ويب/فيسبوك — يرجى تصوير باركود المنتج الرقمي.');
          return;
        }
        setFileScanSuccessMsg(`تم التقاط الباركود بنجاح: ${scannedCode}`);
        setTimeout(() => {
          handleSuccess(scannedCode);
        }, 350);
      } else {
        setError('لم يتم العثور على باركود واضح في الصورة. يرجى التكبير والالتقاط بوضوح.');
      }
    } catch (err: any) {
      console.warn('File scan error:', err);
      setError('لم يستطع النظام قراءة الباركود من الصورة. يرجى التأكد من الوضوح أو الإدخال اليدوي.');
    } finally {
      setIsFileProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      handleSuccess(manualCode.trim());
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 dir-rtl text-right overflow-y-auto">
      <div className="bg-white w-full max-w-md rounded-3xl sm:rounded-[2.5rem] shadow-2xl overflow-y-auto max-h-[95vh] border border-gray-100 p-4 sm:p-5 space-y-4 animate-in fade-in zoom-in duration-200">
        {/* Hidden offscreen container for ZXing file/frame decoding */}
        <div id={hiddenDecoderId} className="hidden" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center border border-emerald-100 shadow-xs shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-extrabold text-indigo-950 text-sm">{title}</h3>
                {usingNativeDetector && (
                  <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                    <Zap className="w-3 h-3 text-emerald-600 fill-emerald-600" />
                    فائق السرعة
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500">الكاميرا الخلفية التلقائية لالتقاط الباركود</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={isClosing}
            className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl text-xs font-bold text-slate-600">
          <button
            type="button"
            onClick={() => setActiveTab('camera')}
            className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'camera' ? 'bg-white text-indigo-900 shadow-xs font-extrabold' : 'hover:text-slate-900'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>كاميرا حية</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('file')}
            className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'file' ? 'bg-white text-indigo-900 shadow-xs font-extrabold' : 'hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>التقاط صورة</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('manual')}
            className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'manual' ? 'bg-white text-indigo-900 shadow-xs font-extrabold' : 'hover:text-slate-900'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>إدخال يدوي</span>
          </button>
        </div>

        {/* Tab 1: Live Rear Camera Scanner */}
        {activeTab === 'camera' && (
          <div className="space-y-3">
            {/* Automatic Rear Camera Status, Zoom & Torch Toggles */}
            <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-2xl border border-slate-200 text-xs">
              <div className="flex items-center gap-2 text-slate-800 font-bold">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isScanning ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'}`} />
                <span>📷 الكاميرا الخلفية (تلقائي)</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {hasZoom && (
                  <button
                    type="button"
                    onClick={toggleZoom}
                    className={`px-2.5 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      isZoomed ? 'bg-indigo-600 text-white shadow-xs' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    {isZoomed ? '1.5x 🔍' : '1x'}
                  </button>
                )}

                {hasTorch && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1 transition-all cursor-pointer ${
                      isTorchOn ? 'bg-amber-400 text-slate-950 font-black shadow-xs' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    }`}
                  >
                    <Flashlight className="w-3.5 h-3.5" />
                    <span>{isTorchOn ? 'إيقاف الفلاش' : 'تشغيل الفلاش'}</span>
                  </button>
                )}
              </div>
            </div>

            {error ? (
              isPermissionDenied ? (
                <div className="p-5 bg-amber-50 border border-amber-200 rounded-3xl text-right space-y-4 shadow-sm animate-in fade-in duration-200">
                  <div className="flex items-center gap-2 text-amber-900">
                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                    <h4 className="font-extrabold text-sm">تم رفض إذن الكاميرا أو حجبها 🔒</h4>
                  </div>

                  <p className="text-[11px] text-slate-700 leading-relaxed font-semibold">
                    لقد تم رفض إذن استخدام الكاميرا من قبل المتصفح، أو تم حجبها بسبب تشغيل التطبيق داخل إطار مضمن (iFrame) في منصة التطوير. يرجى اتباع الخطوات التالية لتشغيلها:
                  </p>

                  <div className="bg-white border border-slate-100 p-3.5 rounded-2xl space-y-2.5 text-[11px] text-slate-700">
                    <div className="flex items-start gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-black shrink-0 text-[10px]">١</span>
                      <span>انقر على أيقونة <strong>القفل (🔒)</strong> في شريط العنوان بالمتصفح في الأعلى لتعديل الصلاحيات.</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-black shrink-0 text-[10px]">٢</span>
                      <span>قم بتغيير إذن <strong>الكاميرا (Camera)</strong> إلى <strong>"سماح" (Allow)</strong>.</span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-black shrink-0 text-[10px]">٣</span>
                      <span>أو انقر على زر <strong>"فتح في تبويب خارجي ↗️"</strong> في أعلى شريط المعاينة لتجاوز قيود النوافذ المضمنة.</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPermissionDenied(false);
                        setError(null);
                        startRearCameraScanner();
                      }}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة المحاولة بعد السماح</span>
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab('file')}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>التقاط صورة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('manual')}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1"
                      >
                        <Keyboard className="w-3.5 h-3.5" />
                        <span>إدخال يدوي</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-5 bg-rose-50 border border-rose-200 rounded-3xl text-right space-y-4 shadow-sm">
                  <div className="flex items-center gap-2 text-rose-800">
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                    <h4 className="font-extrabold text-sm">عذراً، تعذر تشغيل الكاميرا الحية ⚠️</h4>
                  </div>

                  <p className="text-[11px] text-slate-600 leading-relaxed font-semibold">
                    {error}
                  </p>

                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        startRearCameraScanner();
                      }}
                      className="w-full sm:flex-1 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة التشغيل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('file')}
                      className="w-full sm:w-auto bg-slate-200 hover:bg-slate-300 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>التقاط صورة باركود</span>
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div className="space-y-2">
                <div
                  onClick={handleTapToFocus}
                  className="relative bg-slate-950 rounded-2xl overflow-hidden border-2 border-emerald-500 h-[360px] w-full shadow-inner cursor-pointer"
                  title="اضغط على الشاشة للتركيز على الباركود"
                >
                  {/* Native Full-HD Live Video Preview */}
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />

                  {/* Scan Guide Overlay (Visual only — full frame is scanned!) */}
                  {isScanning && (
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-3">
                      <div
                        className={`w-[92%] h-[185px] border-2 border-dashed rounded-2xl relative flex items-center justify-center overflow-hidden transition-colors duration-200 ${
                          focusPulse ? 'border-amber-300' : 'border-emerald-400/85'
                        }`}
                      >
                        <div className="w-full h-0.5 bg-emerald-400 shadow-[0_0_12px_#34d399] animate-pulse" />
                      </div>
                    </div>
                  )}

                  {/* Continuous Scan Status Banners */}
                  {continuousScanMsg && (
                    <div className="absolute inset-x-0 bottom-0 bg-emerald-600/95 backdrop-blur-xs text-white p-3 text-xs font-black text-center animate-in slide-in-from-bottom duration-200 flex items-center justify-center gap-1.5 z-10">
                      <Check className="w-4 h-4 text-emerald-100 shrink-0" />
                      <span>{continuousScanMsg}</span>
                    </div>
                  )}

                  {continuousScanError && (
                    <div className="absolute inset-x-0 bottom-0 bg-rose-600/95 backdrop-blur-xs text-white p-3 text-xs font-black text-center animate-in slide-in-from-bottom duration-200 flex items-center justify-center gap-1.5 z-10">
                      <AlertCircle className="w-4 h-4 text-rose-100 shrink-0" />
                      <span>{continuousScanError}</span>
                    </div>
                  )}

                  {ignoredUrlNotice && !continuousScanMsg && !continuousScanError && (
                    <div className="absolute inset-x-0 bottom-0 bg-amber-500/95 backdrop-blur-xs text-slate-950 p-2.5 text-[11px] font-black text-center animate-in slide-in-from-bottom duration-200 flex items-center justify-center gap-1.5 z-10">
                      <AlertCircle className="w-4 h-4 text-slate-900 shrink-0" />
                      <span>{ignoredUrlNotice}</span>
                    </div>
                  )}

                  {!isScanning && (
                    <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center text-white p-4 space-y-3">
                      <RefreshCw className="w-8 h-8 animate-spin text-emerald-400" />
                      <p className="text-xs font-bold">جاري تشغيل الكاميرا الخلفية تلقائياً...</p>
                    </div>
                  )}
                </div>

                <div className="bg-emerald-50/90 border border-emerald-200 p-2.5 rounded-xl text-center">
                  <p className="text-[11px] font-bold text-emerald-950 flex items-center justify-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>وجه الكاميرا الخلفية نحو الباركود وسيتم الالتقاط تلقائياً وفورياً</span>
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Take Photo / Upload Image */}
        {activeTab === 'file' && (
          <div className="space-y-3 text-center py-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileUpload}
              className="hidden"
            />

            <div className="p-6 bg-slate-50 border-2 border-dashed border-indigo-200 rounded-3xl space-y-4">
              <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-3xl flex items-center justify-center mx-auto shadow-sm">
                <Camera className="w-8 h-8" />
              </div>

              <div>
                <h4 className="font-extrabold text-slate-900 text-sm">التقاط صورة مباشرة للباركود</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  التقط صورة للباركود باستخدام الكاميرا الخلفية ذات التركيز التلقائي
                </p>
              </div>

              <button
                type="button"
                disabled={isFileProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white font-extrabold text-xs rounded-2xl transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
              >
                {isFileProcessing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري تحليل وقراءة الباركود...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>فتح الكاميرا والتقاط صورة الباركود</span>
                  </>
                )}
              </button>
            </div>

            {fileScanSuccessMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-black flex items-center justify-center gap-2 animate-in fade-in">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{fileScanSuccessMsg}</span>
              </div>
            )}

            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-bold leading-relaxed">
                {error}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Manual Input */}
        {activeTab === 'manual' && (
          <form onSubmit={handleManualSubmit} className="space-y-3 py-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                أدخل رقم الباركود يدويًا:
              </label>
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="مثال: 6291100021234"
                autoFocus
                className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-2xl font-mono text-base font-bold text-slate-900 focus:bg-white focus:border-indigo-600 focus:outline-none transition-all dir-ltr text-center"
              />
            </div>

            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-2xl transition-colors cursor-pointer shadow-sm disabled:opacity-40"
            >
              تأكيد وإدخال الباركود
            </button>
          </form>
        )}

        {/* Footer Close */}
        <div className="pt-2 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            disabled={isClosing}
            onClick={handleClose}
            className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs rounded-2xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {isClosing ? 'جاري الإغلاق الآمن...' : 'إغلاق النافذة'}
          </button>
        </div>
      </div>
    </div>
  );
};
