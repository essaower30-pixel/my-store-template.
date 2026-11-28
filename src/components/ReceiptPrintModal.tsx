import React, { useState, useRef } from 'react';
import { Printer, Store, MessageSquare, Image as ImageIcon, FileText } from 'lucide-react';
import { SalesInvoice, ShopSettings } from '../types/accounting';
import { WhatsAppShareModal, WhatsAppShareFormat } from './WhatsAppShareModal';
import { formatInvoiceWhatsAppMessage } from '../utils/whatsappFormatter';

interface ReceiptPrintModalProps {
  invoice: SalesInvoice;
  settings: ShopSettings;
  customerPhone?: string;
  onClose: () => void;
}

export const ReceiptPrintModal: React.FC<ReceiptPrintModalProps> = ({
  invoice,
  settings,
  customerPhone = '',
  onClose
}) => {
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [selectedShareFormat, setSelectedShareFormat] = useState<WhatsAppShareFormat>('image');
  const receiptRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    window.print();
  };

  const openWhatsAppShare = (format: WhatsAppShareFormat) => {
    setSelectedShareFormat(format);
    setShowWhatsAppModal(true);
  };

  const whatsAppMessage = formatInvoiceWhatsAppMessage({
    shopName: settings.shopName,
    phone: settings.phone,
    address: settings.address,
    currencySymbol: settings.currencySymbol,
    partyName: invoice.customerName,
    invoiceNumber: invoice.invoiceNumber,
    date: invoice.date,
    paymentMethod: invoice.paymentMethod,
    netTotal: invoice.netTotal,
    items: invoice.items
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[95vh] overflow-y-auto">
        
        {/* Printable Area with print styling */}
        <div
          ref={receiptRef}
          id="printable-receipt"
          dir="rtl"
          className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4 font-sans text-right"
        >
          
          {/* Receipt Header */}
          <div className="text-center space-y-1 border-b border-dashed border-slate-300 pb-3">
            <div className="w-10 h-10 mx-auto rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold mb-1">
              <Store className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-slate-900 text-base">{settings.shopName}</h2>
            <p className="text-[11px] text-slate-500">{settings.address} • هاتف: {settings.phone}</p>
            {settings.taxNumber && (
              <p className="text-[10px] font-mono text-slate-400">الرقم الضريبي: {settings.taxNumber}</p>
            )}
            <p className="text-xs font-bold text-emerald-800 bg-emerald-50 py-1 px-3 rounded-full inline-block border border-emerald-200 mt-1">
              فاتورة ضريبية مبسطة
            </p>
          </div>

          {/* Invoice Meta */}
          <div className="text-xs space-y-1 font-mono text-slate-600 border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between">
              <span>رقم الفاتورة:</span>
              <span className="font-bold text-slate-800">{invoice.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>التاريخ والوقت:</span>
              <span>{invoice.date} - {invoice.time}</span>
            </div>
            <div className="flex justify-between">
              <span>اسم العميل:</span>
              <span className="font-bold text-slate-800">{invoice.customerName}</span>
            </div>
            {invoice.delegateName && (
              <div className="flex justify-between">
                <span>اسم المندوب (المستلم):</span>
                <span className="font-bold text-slate-800">{invoice.delegateName}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>طريقة الدفع:</span>
              <span className="font-bold text-slate-800">
                {invoice.paymentMethod === 'cash' ? 'نقداً' : invoice.paymentMethod === 'bank' ? 'مدى/شبكة' : 'آجل'}
              </span>
            </div>
          </div>

          {/* Invoice Items Table */}
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-300 text-slate-500 font-bold">
                <th className="pb-1">الصنف</th>
                <th className="pb-1 text-center">الكمية</th>
                <th className="pb-1 text-left">السعر</th>
                <th className="pb-1 text-left">الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoice.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="py-1.5 font-semibold text-slate-800">{item.productName}</td>
                  <td className="py-1.5 text-center font-mono">{item.quantity}</td>
                  <td className="py-1.5 text-left font-mono">{item.unitPrice.toFixed(0)}</td>
                  <td className="py-1.5 text-left font-mono font-bold text-slate-900">{item.total.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Invoice Totals */}
          <div className="border-t border-dashed border-slate-300 pt-3 space-y-1 text-xs font-mono">
            <div className="flex justify-between text-slate-600">
              <span>المجموع الفرعي:</span>
              <span>{invoice.subtotal.toFixed(0)} {settings.currencySymbol}</span>
            </div>

            {invoice.discountTotal > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>الخصم:</span>
                <span>-{invoice.discountTotal.toFixed(0)} {settings.currencySymbol}</span>
              </div>
            )}

            {invoice.taxAmount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>ضريبة القيمة المضافة ({settings.defaultTaxRate}%):</span>
                <span>{invoice.taxAmount.toFixed(0)} {settings.currencySymbol}</span>
              </div>
            )}

            <div className="flex justify-between text-sm font-black text-slate-900 border-t border-slate-300 pt-1">
              <span>الصافي المطلوب:</span>
              <span>{invoice.netTotal.toFixed(0)} {settings.currencySymbol}</span>
            </div>

            <div className="flex justify-between text-emerald-700 font-bold">
              <span>المبلغ المدفوع:</span>
              <span>{invoice.paidAmount.toFixed(0)} {settings.currencySymbol}</span>
            </div>

            {invoice.remainingAmount > 0 && (
              <div className="flex justify-between text-rose-700 font-bold">
                <span>المتبقي (آجل):</span>
                <span>{invoice.remainingAmount.toFixed(0)} {settings.currencySymbol}</span>
              </div>
            )}
          </div>

          {/* Thermal Receipt Footer */}
          <div className="text-center pt-2 text-[10px] text-slate-500 border-t border-dashed border-slate-300">
            <p className="font-bold text-slate-700">{settings.receiptFooter}</p>
            <p className="mt-0.5">نظام المحاسبة للمحلات الصغيرة</p>
          </div>

        </div>

        {/* Modal Buttons */}
        <div className="space-y-2 pt-1">
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-2 space-y-1.5">
            <p className="text-[11px] font-black text-emerald-950 text-center">
              إرسال الفاتورة عبر واتساب العادي أو الأعمال:
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => openWhatsAppShare('image')}
                className="py-2 px-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] rounded-xl shadow-xs flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>كصورة</span>
              </button>

              <button
                type="button"
                onClick={() => openWhatsAppShare('pdf')}
                className="py-2 px-1.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-[11px] rounded-xl shadow-xs flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>ملف PDF</span>
              </button>

              <button
                type="button"
                onClick={() => openWhatsAppShare('text')}
                className="py-2 px-1.5 bg-teal-700 hover:bg-teal-800 text-white font-black text-[11px] rounded-xl shadow-xs flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span>رسالة نصية</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-black text-xs rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة الإيصال</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
            >
              إغلاق المعاينة
            </button>
          </div>
        </div>

      </div>

      {/* WhatsApp Share Modal */}
      <WhatsAppShareModal
        isOpen={showWhatsAppModal}
        onClose={() => setShowWhatsAppModal(false)}
        phone={customerPhone}
        partyName={invoice.customerName}
        title="إرسال الفاتورة عبر الواتساب"
        message={whatsAppMessage}
        initialFormat={selectedShareFormat}
        captureElementRef={receiptRef}
        fileBaseName={`فاتورة_${invoice.invoiceNumber}`}
        cardData={{
          type: 'invoice',
          shopName: settings.shopName,
          phone: settings.phone,
          address: settings.address,
          currencySymbol: settings.currencySymbol,
          partyName: invoice.customerName,
          invoiceNumber: invoice.invoiceNumber,
          date: invoice.date,
          paymentMethod: invoice.paymentMethod,
          netTotal: invoice.netTotal,
          items: invoice.items
        }}
      />
    </div>
  );
};
