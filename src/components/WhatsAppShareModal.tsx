import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  MessageSquare,
  Share2,
  Copy,
  Check,
  Smartphone,
  Building2,
  Edit3,
  Image as ImageIcon,
  FileText,
  Download,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { formatWhatsAppPhone } from '../utils/searchUtils';

export type WhatsAppShareFormat = 'image' | 'pdf' | 'text';

interface WhatsAppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  phone: string;
  partyName: string;
  title?: string;
  message: string;
  cardData?: any;
  initialFormat?: WhatsAppShareFormat;
  captureElementRef?: React.RefObject<HTMLElement | null>;
  fileBaseName?: string;
}

const dataUrlToBlob = (dataUrl: string): Blob => {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });

const openExternalUrl = (url: string, isDeepLink: boolean = false) => {
  if (isDeepLink) {
    window.location.href = url;
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

const triggerFileDownload = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  isOpen,
  onClose,
  phone,
  partyName,
  title = 'إرسال عبر الواتساب',
  message,
  initialFormat,
  captureElementRef,
  fileBaseName = 'فاتورة'
}) => {
  const supportsFileCapture = Boolean(captureElementRef);

  const [shareFormat, setShareFormat] = useState<WhatsAppShareFormat>(
    initialFormat || (supportsFileCapture ? 'image' : 'text')
  );
  const [copied, setCopied] = useState(false);
  const [inputPhone, setInputPhone] = useState('');
  const [selectedCountryCode, setSelectedCountryCode] = useState('963');
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (phone) {
      setInputPhone(phone);
    } else {
      setInputPhone('');
    }
    setStatusNotice(null);
    setPreviewDataUrl(null);
    setShareFormat(initialFormat || (supportsFileCapture ? 'image' : 'text'));
  }, [phone, isOpen, initialFormat, supportsFileCapture]);

  const captureReceiptPngDataUrl = useCallback(async (): Promise<string | null> => {
    const el = captureElementRef?.current;
    if (!el) return null;

    const options = {
      backgroundColor: '#ffffff',
      pixelRatio: 2.5,
      cacheBust: true,
      style: {
        margin: '0'
      }
    };

    try {
      return await toPng(el, options);
    } catch {
      // Fallback skipping external Google Fonts CSS when offline or blocked by CORS
      return await toPng(el, {
        ...options,
        skipFonts: true
      });
    }
  }, [captureElementRef]);

  // Pre-generate crisp preview image whenever modal opens in image/pdf mode
  useEffect(() => {
    if (!isOpen || !supportsFileCapture || shareFormat === 'text' || previewDataUrl) return;
    let cancelled = false;
    setIsGenerating(true);
    captureReceiptPngDataUrl()
      .then((url) => {
        if (!cancelled && url) {
          setPreviewDataUrl(url);
        }
      })
      .catch((err) => {
        console.warn('Preview generation notice:', err);
      })
      .finally(() => {
        if (!cancelled) setIsGenerating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, supportsFileCapture, shareFormat, previewDataUrl, captureReceiptPngDataUrl]);

  if (!isOpen) return null;

  const sanitizedPhone = formatWhatsAppPhone(inputPhone, selectedCountryCode);
  const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const safeBaseName = (fileBaseName || 'invoice').replace(/[^\w\u0600-\u06FF-]+/g, '_');

  const buildPngFile = async (): Promise<{ blob: Blob; file: File; dataUrl: string } | null> => {
    const dataUrl = previewDataUrl || (await captureReceiptPngDataUrl());
    if (!dataUrl) return null;
    if (!previewDataUrl) setPreviewDataUrl(dataUrl);
    const blob = dataUrlToBlob(dataUrl);
    const file = new File([blob], `${safeBaseName}.png`, { type: 'image/png' });
    return { blob, file, dataUrl };
  };

  const buildPdfFile = async (): Promise<{ blob: Blob; file: File } | null> => {
    const dataUrl = previewDataUrl || (await captureReceiptPngDataUrl());
    if (!dataUrl) return null;
    if (!previewDataUrl) setPreviewDataUrl(dataUrl);

    const img = await loadImage(dataUrl);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = 210;
    const pageHeight = 297;
    const targetWidth = 128; // Clean centered receipt width on A4
    const xOffset = (pageWidth - targetWidth) / 2;
    const marginTop = 12;
    const usablePageHeight = pageHeight - marginTop * 2;
    const imgHeightMm = (img.height * targetWidth) / img.width;

    if (imgHeightMm <= usablePageHeight) {
      pdf.addImage(dataUrl, 'PNG', xOffset, marginTop, targetWidth, imgHeightMm, undefined, 'FAST');
    } else {
      // Scale to fit single page cleanly if slightly tall, or paginate if very long
      let heightLeft = imgHeightMm;
      let position = marginTop;
      pdf.addImage(dataUrl, 'PNG', xOffset, position, targetWidth, imgHeightMm, undefined, 'FAST');
      heightLeft -= pageHeight;
      while (heightLeft > 0) {
        position = heightLeft - imgHeightMm;
        pdf.addPage();
        pdf.addImage(dataUrl, 'PNG', xOffset, position, targetWidth, imgHeightMm, undefined, 'FAST');
        heightLeft -= pageHeight;
      }
    }

    const blob = pdf.output('blob');
    const file = new File([blob], `${safeBaseName}.pdf`, { type: 'application/pdf' });
    return { blob, file };
  };

  const openWhatsAppApp = (appType: 'standard' | 'business', customText: string) => {
    const encodedText = encodeURIComponent(customText);
    const phoneQuery = sanitizedPhone ? `phone=${sanitizedPhone}&` : '';
    const webFallback = sanitizedPhone
      ? `https://wa.me/${sanitizedPhone}?text=${encodedText}`
      : `https://api.whatsapp.com/send?text=${encodedText}`;

    if (appType === 'standard') {
      if (isAndroid) {
        const intentUrl = `intent://send?${phoneQuery}text=${encodedText}#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=${encodeURIComponent(webFallback)};end`;
        openExternalUrl(intentUrl, true);
      } else {
        openExternalUrl(webFallback, false);
      }
    } else {
      const deepFallback = `whatsapp://send?${phoneQuery}text=${encodedText}`;
      if (isAndroid) {
        const intentUrl = `intent://send?${phoneQuery}text=${encodedText}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(deepFallback)};end`;
        openExternalUrl(intentUrl, true);
      } else {
        openExternalUrl(deepFallback, true);
      }
    }
  };

  const handleShareFileDirect = async (targetFormat: 'image' | 'pdf') => {
    setStatusNotice(null);
    setIsGenerating(true);
    try {
      const built = targetFormat === 'image' ? await buildPngFile() : await buildPdfFile();
      if (!built) {
        setStatusNotice({ type: 'error', text: 'تعذر تجهيز ملف الفاتورة. يرجى المحاولة مرة أخرى.' });
        return;
      }

      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [built.file] }));

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [built.file],
            title: `${fileBaseName} - ${partyName}`
          });
          setStatusNotice({
            type: 'success',
            text:
              targetFormat === 'image'
                ? 'تم فتح قائمة المشاركة لإرسال الصورة عبر واتساب أو واتساب الأعمال.'
                : 'تم فتح قائمة المشاركة لإرسال ملف PDF عبر واتساب أو واتساب الأعمال.'
          });
          return;
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            return;
          }
          console.warn('Native file share fallback to download:', shareErr);
        }
      }

      // Fallback when browser does not support Web Share Level 2 files
      triggerFileDownload(built.blob, built.file.name);
      setStatusNotice({
        type: 'info',
        text: 'تم تنزيل الملف على جهازك؛ يمكنك الآن فتح واتساب العادي أو الأعمال وإرفاق الملف مباشرة.'
      });
    } catch (err) {
      console.error('File generation/share error:', err);
      setStatusNotice({ type: 'error', text: 'حدث خطأ أثناء إنشاء الملف. جرب الإرسال كنص أو إعادة المحاولة.' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveAndOpenWhatsApp = async (appType: 'standard' | 'business') => {
    setStatusNotice(null);
    if (shareFormat === 'text') {
      openWhatsAppApp(appType, message);
      return;
    }

    setIsGenerating(true);
    try {
      const built = shareFormat === 'image' ? await buildPngFile() : await buildPdfFile();
      if (!built) {
        setStatusNotice({ type: 'error', text: 'تعذر تجهيز الملف. جرب الإرسال كنص.' });
        return;
      }

      // Copy PNG image to clipboard if supported (helpful on desktop/some Android keyboards)
      let copiedImageToClipboard = false;
      if (shareFormat === 'image' && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': built.blob })]);
          copiedImageToClipboard = true;
        } catch {
          // Ignore clipboard write rejection on restricted mobile browsers
        }
      }

      triggerFileDownload(built.blob, built.file.name);

      setStatusNotice({
        type: 'success',
        text: copiedImageToClipboard
          ? 'تم حفظ الصورة ونسخها للحافظة! افتح المحادثة الآن واضغط لصق أو إرفاق.'
          : `تم حفظ ${shareFormat === 'image' ? 'الصورة' : 'ملف PDF'} في التنزيلات! أرفقه من معرض/ملفات الهاتف داخل المحادثة.`
      });

      const captionNotice =
        shareFormat === 'image'
          ? `📄 مرفق صورة الفاتورة (${fileBaseName})\n\n${message}`
          : `📄 مرفق ملف PDF للفاتورة (${fileBaseName})\n\n${message}`;

      setTimeout(() => {
        openWhatsAppApp(appType, captionNotice);
      }, 350);
    } catch (err) {
      console.error('Save and open WhatsApp error:', err);
      setStatusNotice({ type: 'error', text: 'حدث خطأ أثناء تجهيز الملف.' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadOnly = async () => {
    setStatusNotice(null);
    setIsGenerating(true);
    try {
      const built = shareFormat === 'pdf' ? await buildPdfFile() : await buildPngFile();
      if (!built) {
        setStatusNotice({ type: 'error', text: 'تعذر تجهيز الملف للتنزيل.' });
        return;
      }
      triggerFileDownload(built.blob, built.file.name);
      setStatusNotice({
        type: 'success',
        text: shareFormat === 'pdf' ? 'تم تنزيل الفاتورة بصيغة PDF بنجاح.' : 'تم تنزيل الفاتورة كصورة PNG بنجاح.'
      });
    } catch (err) {
      console.error('Download error:', err);
      setStatusNotice({ type: 'error', text: 'تعذر تنزيل الملف.' });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSystemShareText = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text: message
        });
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.log('Share canceled or failed', err);
        }
      }
    } else {
      handleCopyText();
      setStatusNotice({
        type: 'info',
        text: 'المشاركة المباشرة غير مدعومة في هذا المتصفح، تم نسخ النص تلقائياً للصقه في الواتساب.'
      });
    }
  };

  const handleCopyText = () => {
    navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const countryPresets = [
    { code: '963', label: '🇸🇾 +963 (سوريا)' },
    { code: '964', label: '🇮🇶 +964 (العراق)' },
    { code: '966', label: '🇸🇦 +966 (السعودية)' },
    { code: '20', label: '🇪🇬 +20 (مصر)' },
    { code: '962', label: '🇯🇴 +962 (الأردن)' },
    { code: '971', label: '🇦🇪 +971 (الإمارات)' }
  ];

  return (
    <div className="fixed inset-0 z-70 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 dir-rtl text-right overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 my-auto max-h-[95vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center border border-emerald-100 shadow-xs shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">{title}</h3>
              <p className="text-[11px] text-slate-500">
                اختر صيغة الإرسال (صورة / PDF / نص) ثم أرسل عبر واتساب العادي أو الأعمال
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Selector Tabs (Image / PDF / Text) */}
        {supportsFileCapture && (
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl text-xs font-bold text-slate-600">
            <button
              type="button"
              onClick={() => {
                setStatusNotice(null);
                setShareFormat('image');
              }}
              className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                shareFormat === 'image' ? 'bg-white text-emerald-700 shadow-xs font-black' : 'hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>صورة (PNG)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusNotice(null);
                setShareFormat('pdf');
              }}
              className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                shareFormat === 'pdf' ? 'bg-white text-rose-700 shadow-xs font-black' : 'hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>ملف PDF</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusNotice(null);
                setShareFormat('text');
              }}
              className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                shareFormat === 'text' ? 'bg-white text-indigo-700 shadow-xs font-black' : 'hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>رسالة نصية</span>
            </button>
          </div>
        )}

        {/* Phone Number Input */}
        <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 font-bold">المستلم:</span>
            <span className="font-extrabold text-slate-900">{partyName}</span>
          </div>

          <div className="flex items-center gap-2 pt-1 border-t border-slate-200/80">
            <select
              value={selectedCountryCode}
              onChange={(e) => setSelectedCountryCode(e.target.value)}
              className="bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500 cursor-pointer shrink-0"
            >
              {countryPresets.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>

            <div className="relative flex-1">
              <input
                type="text"
                value={inputPhone}
                onChange={(e) => setInputPhone(e.target.value)}
                placeholder="رقم هاتف العميل (أو اتركه لاختيار جهة اتصال)"
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 dir-ltr text-right"
              />
              <Edit3 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Status Notice Banner */}
        {statusNotice && (
          <div
            className={`p-3 rounded-2xl text-xs font-bold flex items-start gap-2 border ${
              statusNotice.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : statusNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{statusNotice.text}</span>
          </div>
        )}

        {/* Format-Specific Content */}
        {shareFormat === 'text' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>نص الرسالة المجهزة:</span>
              <button
                type="button"
                onClick={handleCopyText}
                className="text-emerald-700 hover:text-emerald-800 text-[11px] flex items-center gap-1 cursor-pointer font-extrabold"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'تم النسخ!' : 'نسخ النص'}</span>
              </button>
            </div>
            <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-2xl p-3.5 text-xs text-slate-800 max-h-48 overflow-y-auto font-sans leading-relaxed whitespace-pre-wrap dir-rtl select-all">
              {message}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>
                {shareFormat === 'image' ? 'معاينة صورة الفاتورة الجاهزة:' : 'معاينة الفاتورة بصيغة PDF:'}
              </span>
              <button
                type="button"
                disabled={isGenerating}
                onClick={handleDownloadOnly}
                className="text-indigo-700 hover:text-indigo-800 text-[11px] flex items-center gap-1 cursor-pointer font-extrabold disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{shareFormat === 'pdf' ? 'تنزيل PDF' : 'تنزيل الصورة'}</span>
              </button>
            </div>

            <div className="bg-slate-100 border border-slate-200 rounded-2xl p-2.5 flex items-center justify-center max-h-48 overflow-y-auto">
              {isGenerating && !previewDataUrl ? (
                <div className="py-8 flex flex-col items-center gap-2 text-slate-500 text-xs font-bold">
                  <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
                  <span>جاري تجهيز الفاتورة بجودة عالية...</span>
                </div>
              ) : previewDataUrl ? (
                <img
                  src={previewDataUrl}
                  alt="معاينة الفاتورة"
                  className="max-h-40 w-auto rounded-xl shadow-sm border border-slate-200 object-contain"
                />
              ) : (
                <div className="py-6 text-xs text-slate-500 font-bold">
                  الفاتورة جاهزة للإرسال بصيغة {shareFormat === 'pdf' ? 'PDF' : 'صورة'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2 pt-1">
          {shareFormat !== 'text' && (
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => handleShareFileDirect(shareFormat)}
              className={`w-full p-3 text-white rounded-2xl transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm font-black text-xs disabled:opacity-50 ${
                shareFormat === 'pdf' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {isGenerating ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>
                {shareFormat === 'pdf'
                  ? 'إرسال ملف PDF مباشرة (واتساب / الأعمال)'
                  : 'إرسال الصورة مباشرة (واتساب / الأعمال)'}
              </span>
            </button>
          )}

          <p className="text-[11px] font-black text-slate-600">
            {shareFormat === 'text'
              ? 'اختر تطبيق الواتساب للإرسال المباشر:'
              : 'أو احفظ الملف وافتح محادثة العميل مباشرة في:'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => handleSaveAndOpenWhatsApp('standard')}
              className="p-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl transition-all cursor-pointer flex items-center gap-2.5 shadow-sm font-bold text-xs disabled:opacity-50"
            >
              <div className="w-8 h-8 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4 text-white" />
              </div>
              <div className="text-right">
                <span className="block font-black">واتساب العادي</span>
                <span className="text-[10px] text-emerald-100 font-normal">
                  {shareFormat === 'text' ? 'فتح WhatsApp' : 'حفظ + فتح المحادثة'}
                </span>
              </div>
            </button>

            <button
              type="button"
              disabled={isGenerating}
              onClick={() => handleSaveAndOpenWhatsApp('business')}
              className="p-3 bg-teal-700 hover:bg-teal-800 text-white rounded-2xl transition-all cursor-pointer flex items-center gap-2.5 shadow-sm font-bold text-xs disabled:opacity-50"
            >
              <div className="w-8 h-8 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4 text-white" />
              </div>
              <div className="text-right">
                <span className="block font-black">واتساب الأعمال</span>
                <span className="text-[10px] text-teal-100 font-normal">
                  {shareFormat === 'text' ? 'WhatsApp Business' : 'حفظ + فتح الأعمال'}
                </span>
              </div>
            </button>
          </div>

          {shareFormat === 'text' && (
            <button
              type="button"
              onClick={handleSystemShareText}
              className="w-full p-3 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm font-extrabold text-xs"
            >
              <Share2 className="w-4 h-4 text-amber-400" />
              <span>مشاركة النص عبر تطبيقات الجهاز</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
