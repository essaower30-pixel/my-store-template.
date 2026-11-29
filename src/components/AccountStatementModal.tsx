import React, { useState, useRef } from 'react';
import { X, Printer, FileText, Package, MessageSquare, ChevronDown, ChevronUp, ArrowRight, User, Phone, MapPin, Wallet, ArrowUpLeft, ArrowDownRight, Scale, Store } from 'lucide-react';
import { Customer, Supplier, SalesInvoice, PurchaseInvoice, PaymentVoucher, ShopSettings, InvoiceItem } from '../types/accounting';
import { WhatsAppShareModal } from './WhatsAppShareModal';
import { formatStatementWhatsAppMessage } from '../utils/whatsappFormatter';

interface AccountStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  party: Customer | Supplier | null;
  partyType: 'customer' | 'supplier';
  salesInvoices?: SalesInvoice[];
  purchaseInvoices?: PurchaseInvoice[];
  vouchers: PaymentVoucher[];
  settings: ShopSettings;
}

export const AccountStatementModal: React.FC<AccountStatementModalProps> = ({
  isOpen,
  onClose,
  party,
  partyType,
  salesInvoices = [],
  purchaseInvoices = [],
  vouchers = [],
  settings,
}) => {
  const printRef = useRef<HTMLDivElement>(null);
  const shareCardRef = useRef<HTMLDivElement>(null);
  const [statementMode, setStatementMode] = useState<'summary' | 'detailed'>('summary');
  const [showMainDetails, setShowMainDetails] = useState(true);
  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState<string[]>([]);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [fullPageInvoice, setFullPageInvoice] = useState<{
    refNumber: string;
    date: string;
    type: string;
    notes?: string;
    items: InvoiceItem[];
    total: number;
  } | null>(null);

  if (!isOpen || !party) return null;

  // Build transaction rows
  let transactions: Array<{
    id: string;
    date: string;
    type: string;
    refNumber: string;
    debit: number;
    credit: number;
    notes: string;
    items?: InvoiceItem[];
  }> = [];

  // Opening balance row
  if (party.openingBalance !== 0) {
    transactions.push({
      id: 'opening',
      date: 'بداية الفترة',
      type: 'رصيد افتتاحي سابق',
      refNumber: party.code,
      debit: partyType === 'customer' ? party.openingBalance : 0,
      credit: partyType === 'supplier' ? party.openingBalance : 0,
      notes: 'الرصيد الافتتاحي المرجعي للحساب',
    });
  }

  if (partyType === 'customer') {
    // Invoices for customer = Debit (زيادة دين الزبون)
    const custInvoices = salesInvoices.filter(
      (inv) =>
        inv.customerId === party.id ||
        (party.code && inv.customerId === party.code) ||
        (party.name && inv.customerName && inv.customerName.trim().toLowerCase() === party.name.trim().toLowerCase())
    );
    custInvoices.forEach((inv) => {
      transactions.push({
        id: inv.id,
        date: inv.date,
        type: `فاتورة مبيعات ${inv.paymentMethod === 'credit' ? 'آجلة' : 'نقداً'}`,
        refNumber: inv.invoiceNumber,
        debit: inv.netTotal,
        credit: inv.paidAmount,
        notes: inv.notes || '',
        items: inv.items,
      });
    });

    // Receipts from customer = Credit (تخفيض دين الزبون)
    const custVouchers = vouchers.filter(
      (v) =>
        v.partyType === 'customer' &&
        (v.partyId === party.id ||
          (party.code && v.partyId === party.code) ||
          (party.name && v.partyName && v.partyName.trim().toLowerCase() === party.name.trim().toLowerCase()))
    );
    custVouchers.forEach((v) => {
      transactions.push({
        id: v.id,
        date: v.date,
        type: 'سند قبض تحصيل',
        refNumber: v.voucherNumber,
        debit: 0,
        credit: v.amount,
        notes: v.notes || 'سداد وتحصيل مالي من الزبون',
      });
    });
  } else {
    // Invoices from supplier = Credit (زيادة دين المورد علينا)
    const suppInvoices = purchaseInvoices.filter(
      (inv) =>
        inv.supplierId === party.id ||
        (party.code && inv.supplierId === party.code) ||
        (party.name && inv.supplierName && inv.supplierName.trim().toLowerCase() === party.name.trim().toLowerCase())
    );
    suppInvoices.forEach((inv) => {
      transactions.push({
        id: inv.id,
        date: inv.date,
        type: `فاتورة مشتريات ${inv.paymentMethod === 'credit' ? 'آجلة' : 'نقداً'}`,
        refNumber: inv.invoiceNumber,
        debit: inv.paidAmount,
        credit: inv.netTotal,
        notes: inv.notes || '',
        items: inv.items,
      });
    });

    // Disbursement vouchers to supplier = Debit (سداد للمورد)
    const suppVouchers = vouchers.filter(
      (v) =>
        v.partyType === 'supplier' &&
        (v.partyId === party.id ||
          (party.code && v.partyId === party.code) ||
          (party.name && v.partyName && v.partyName.trim().toLowerCase() === party.name.trim().toLowerCase()))
    );
    suppVouchers.forEach((v) => {
      transactions.push({
        id: v.id,
        date: v.date,
        type: 'سند صرف سداد',
        refNumber: v.voucherNumber,
        debit: v.amount,
        credit: 0,
        notes: v.notes || 'سداد مالي للمورد',
      });
    });
  }

  // Sort by date
  transactions.sort((a, b) => a.date.localeCompare(b.date));

  // Calculate running balance
  let runningBalance = 0;
  const rowsWithBalance = transactions.map((t) => {
    if (partyType === 'customer') {
      runningBalance += t.debit - t.credit;
    } else {
      runningBalance += t.credit - t.debit;
    }
    return { ...t, runningBalance };
  });

  // Calculate summary metrics for Main Account Details
  const totalDebitSum = rowsWithBalance.reduce((sum, r) => sum + (r.debit || 0), 0);
  const totalCreditSum = rowsWithBalance.reduce((sum, r) => sum + (r.credit || 0), 0);
  const invoiceCount = transactions.filter((t) => t.type.includes('فاتورة')).length;
  const voucherCount = transactions.filter((t) => t.type.includes('سند')).length;
  const openingBal = party.openingBalance || 0;

  const toggleExpand = (id: string) => {
    setExpandedInvoiceIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const generateWhatsAppStatementMessage = () => {
    const debitCount = rowsWithBalance.filter((r) => r.debit > 0).length;
    const creditCount = rowsWithBalance.filter((r) => r.credit > 0).length;

    return formatStatementWhatsAppMessage({
      shopName: settings.shopName,
      phone: settings.phone,
      currencySymbol: settings.currencySymbol,
      partyName: party.name,
      partyCode: party.code,
      partyType,
      partyPhone: party.phone,
      partyAddress: party.address,
      openingBalance: openingBal,
      totalDebitSum,
      totalCreditSum,
      debitCount,
      creditCount,
      statementMode,
      runningBalance,
      rows: rowsWithBalance
    });
  };

  return (
    <>
      {/* Dedicated 410px mobile-proportioned card for crisp WhatsApp Image & PDF export */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 z-30 pointer-events-none select-none"
        style={{ width: '410px' }}
      >
        <div ref={shareCardRef} className="bg-white p-3.5 text-slate-900 space-y-2.5" dir="rtl">
          {/* Compact Official Brand Header */}
          <div className="bg-gradient-to-l from-emerald-800 to-teal-900 text-white p-3 rounded-2xl space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 bg-white/15 rounded-xl flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4 text-emerald-200" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-black text-sm leading-tight truncate">
                    {settings.shopName || 'المتجر'}
                  </h2>
                  <p className="text-[10px] text-emerald-100/90 font-mono truncate">
                    {settings.phone || ''} {settings.address ? `• ${settings.address}` : ''}
                  </p>
                </div>
              </div>
              <div className="text-left shrink-0">
                <span className="inline-block bg-emerald-500/30 border border-emerald-300/40 text-[10px] font-black px-2 py-0.5 rounded-lg">
                  كشف حساب
                </span>
                <p className="text-[9px] text-emerald-100 font-mono mt-0.5">
                  {new Date().toLocaleDateString('en-GB')}
                </p>
              </div>
            </div>
            <p className="text-[10px] text-emerald-50 font-bold border-t border-white/15 pt-1.5">
              عزيزنا <span className="text-amber-200 font-black">{party.name}</span> المحترم، نرفق لكم كشف حسابكم المعتمد:
            </p>
          </div>

          {/* Party Info & Net Balance Hero Row */}
          <div className="grid grid-cols-12 gap-2 items-stretch">
            <div className="col-span-7 p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-center space-y-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold text-slate-500">
                  {partyType === 'customer' ? 'الزبون' : 'المورد'}
                </span>
                <span className="text-[9px] font-mono font-black bg-sky-100 text-sky-900 px-1.5 py-0.5 rounded">
                  {party.code}
                </span>
              </div>
              <p className="font-black text-slate-950 text-sm leading-snug truncate">{party.name}</p>
              {party.phone && (
                <p className="text-[10px] font-mono font-bold text-slate-600">{party.phone}</p>
              )}
            </div>

            <div className="col-span-5 p-2.5 bg-sky-900 text-white rounded-xl flex flex-col justify-between text-center">
              <span className="text-[10px] font-bold text-sky-200">صافي الرصيد</span>
              <p className="text-base font-black font-mono leading-tight my-0.5">
                {runningBalance.toFixed(2)} <span className="text-[10px] font-bold">{settings.currencySymbol}</span>
              </p>
              <span
                className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                  runningBalance > 0
                    ? 'bg-amber-400 text-slate-950'
                    : runningBalance < 0
                    ? 'bg-emerald-400 text-slate-950'
                    : 'bg-emerald-500 text-white'
                }`}
              >
                {runningBalance > 0
                  ? partyType === 'customer'
                    ? 'دين عليه'
                    : 'مستحق له'
                  : runningBalance < 0
                  ? 'رصيد زائد'
                  : 'الحساب خالص'}
              </span>
            </div>
          </div>

          {/* 3-Column Balanced Summary Strip */}
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="p-2 bg-amber-50 border border-amber-200 rounded-xl">
              <span className="block text-[9px] font-bold text-amber-800">رصيد سابق</span>
              <span className="font-mono font-black text-xs text-amber-950">
                {openingBal.toFixed(2)}
              </span>
            </div>
            <div className="p-2 bg-blue-50 border border-blue-200 rounded-xl">
              <span className="block text-[9px] font-bold text-blue-800">إجمالي عليه</span>
              <span className="font-mono font-black text-xs text-blue-950">
                {totalDebitSum.toFixed(2)}
              </span>
            </div>
            <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl">
              <span className="block text-[9px] font-bold text-emerald-800">إجمالي المسدد</span>
              <span className="font-mono font-black text-xs text-emerald-950">
                {totalCreditSum.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Compact Mobile-Friendly Statement Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-right text-[10px]">
              <thead className="bg-slate-800 text-white font-black">
                <tr>
                  <th className="py-1.5 px-2">البيان والتاريخ</th>
                  <th className="py-1.5 px-1.5 text-center">عليه</th>
                  <th className="py-1.5 px-1.5 text-center">مسدد</th>
                  <th className="py-1.5 px-2 text-left">الرصيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-bold text-slate-900">
                {rowsWithBalance.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-slate-400">
                      لا توجد حركات مسجلة
                    </td>
                  </tr>
                ) : (
                  rowsWithBalance.map((r) => (
                    <React.Fragment key={`share-${r.id}`}>
                      <tr className="bg-white">
                        <td className="py-1.5 px-2">
                          <div className="font-black text-slate-900 leading-tight">{r.type}</div>
                          <div className="text-[9px] font-mono text-slate-500">
                            {r.date} • {r.refNumber}
                          </div>
                        </td>
                        <td className="py-1.5 px-1.5 text-center font-mono text-amber-800 font-black">
                          {r.debit > 0 ? r.debit.toFixed(2) : '-'}
                        </td>
                        <td className="py-1.5 px-1.5 text-center font-mono text-emerald-800 font-black">
                          {r.credit > 0 ? r.credit.toFixed(2) : '-'}
                        </td>
                        <td className="py-1.5 px-2 text-left font-mono font-black text-sky-900 bg-sky-50/70">
                          {r.runningBalance.toFixed(2)}
                        </td>
                      </tr>
                      {statementMode === 'detailed' && r.items && r.items.length > 0 && (
                        <tr className="bg-slate-50">
                          <td colSpan={4} className="px-2 py-1 text-[9px] text-slate-600">
                            {r.items.map((it, idx) => (
                              <span key={idx} className="inline-block ml-2">
                                • {it.productName} ({it.quantity}×{it.unitPrice.toFixed(0)})
                              </span>
                            ))}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Compact Footer */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl py-2 px-3 text-center">
            <p className="text-[10px] font-black text-emerald-900">
              ✨ نشكركم على ثقتكم الغالية وحسن تعاملكم معنا
            </p>
            <p className="text-[9px] font-bold text-emerald-700 mt-0.5">
              {settings.shopName} • العملة: {settings.currencySymbol}
            </p>
          </div>
        </div>
      </div>

      {/* Opaque shield strictly separating capture node (z-30) from interactive modal (z-50) */}
      <div className="fixed inset-0 z-40 bg-slate-950" />

      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-3 dir-rtl text-right">
      {/* Full-viewport clean flex shell: fixed top header, scrollable statement body, single compact WhatsApp bar */}
      <div className="bg-slate-100 w-full h-[100dvh] sm:h-[94vh] sm:w-[96vw] max-w-6xl sm:rounded-3xl shadow-2xl border border-slate-300 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* TOP HEADER */}
        <div className="bg-slate-900 text-white px-3 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-black text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-sm shrink-0"
              title="إغلاق النافذة والرجوع للشاشة السابقة"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع / إغلاق</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 pr-2 border-r border-slate-700">
              <div className="w-8 h-8 bg-sky-600 text-white rounded-xl flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-black text-white text-sm leading-tight">
                  كشف حساب: <span className="text-sky-300">{party.name}</span>
                </h3>
                <p className="text-[11px] font-bold text-slate-300">
                  {partyType === 'customer' ? 'زبون (عميل)' : 'مورد'} • كود: {party.code}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center p-0.5 bg-slate-800 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => setStatementMode('summary')}
                className={`px-2.5 py-1.5 rounded-lg font-black text-[11px] sm:text-xs transition-all cursor-pointer ${
                  statementMode === 'summary'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                كشف مختصر
              </button>
              <button
                type="button"
                onClick={() => setStatementMode('detailed')}
                className={`px-2.5 py-1.5 rounded-lg font-black text-[11px] sm:text-xs transition-all cursor-pointer flex items-center gap-1 ${
                  statementMode === 'detailed'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>تفصيلي بالأصناف</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center text-slate-300 hover:text-white bg-slate-800 hover:bg-rose-600 rounded-xl transition-colors cursor-pointer shrink-0 border border-slate-700"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* SCROLLABLE STATEMENT CONTENT */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-4">
        <div ref={printRef} className="flex flex-col gap-3 bg-white p-3 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
        {/* WELCOME HEADER BANNER (ترويسة الترحيب) */}
        <div className="bg-gradient-to-r from-emerald-800 to-teal-900 text-white p-3.5 sm:p-4 rounded-2xl shadow-sm space-y-2 border border-emerald-700 shrink-0">
          <div className="flex items-center justify-between border-b border-emerald-700/80 pb-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 bg-white/10 backdrop-blur-xs rounded-xl flex items-center justify-center border border-white/20 text-emerald-200 shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-black text-sm sm:text-base leading-tight text-white">
                  {settings.shopName || 'متجرنا المحترم'}
                </h2>
                <p className="text-[11px] text-emerald-200/90 font-medium">
                  {settings.address || 'العنوان الرئيسي'} • هاتف: {settings.phone || 'غير مسجل'}
                </p>
              </div>
            </div>
            <span className="bg-emerald-500/30 border border-emerald-400/40 text-emerald-100 text-[10px] sm:text-[11px] font-black px-2.5 py-1 rounded-lg shrink-0">
              كشف حساب رسمي معتمد
            </span>
          </div>

          <div className="bg-white/10 backdrop-blur-xs p-2.5 rounded-xl border border-white/15 text-xs text-emerald-50 leading-relaxed font-bold">
            <p className="text-amber-300 font-black text-[11px] mb-0.5">🌸 ترويسة الترحيب بالعميل:</p>
            <p className="text-xs font-bold text-white">
              عزيزنا <span className="text-amber-200 font-black underline decoration-amber-400/50">{party.name}</span> المحترم، أهلاً وسهلاً بكم! يسعدنا خدمتكم ورعايتكم دائماً ونقدم لكم كشف الحساب المعتمد التالي:
            </p>
          </div>
        </div>

        {/* MAIN ACCOUNT DETAILS SECTION (تفاصيل الحساب الرئيسية) */}
        <div className="bg-white p-3 sm:p-4 rounded-2xl border-2 border-slate-200 shadow-sm shrink-0 space-y-3">
          
          <div className="flex items-center justify-between border-b border-slate-200 pb-2 gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <User className="w-4 h-4 text-sky-600 shrink-0" />
              <span className="font-black text-slate-900 text-xs sm:text-sm truncate">
                ملخص الحساب والبيانات
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowMainDetails(!showMainDetails)}
                className="text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1 rounded-xl font-bold transition-all flex items-center gap-1 cursor-pointer border border-slate-300"
              >
                <span>{showMainDetails ? 'إخفاء الملخص' : 'إظهار الملخص'}</span>
                {showMainDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              <span className="text-[11px] font-mono font-black bg-sky-100 text-sky-900 px-2 py-1 rounded-lg border border-sky-200">
                {party.code}
              </span>
            </div>
          </div>

          {/* Balanced Summary Grid: Party + Net Balance Hero Row, then 3-Column Totals */}
          {showMainDetails && (
            <div className="space-y-2.5 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col justify-between">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-black text-slate-500 flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-600" />
                      <span>{partyType === 'customer' ? 'زبون (عميل)' : 'مورد (مزود)'}</span>
                    </p>
                    <p className="font-black text-slate-950 text-base leading-snug">{party.name}</p>
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-200 text-xs font-bold text-slate-600 flex flex-wrap gap-3">
                    <span className="flex items-center gap-1">
                      <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>{party.phone || 'غير مسجل'}</span>
                    </span>
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">{party.address || 'غير محدد'}</span>
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-sky-900 text-white border border-sky-950 rounded-2xl flex flex-col justify-between shadow-xs">
                  <div>
                    <p className="text-[11px] font-black text-sky-200 flex items-center gap-1">
                      <Scale className="w-3.5 h-3.5 text-sky-300" />
                      <span>صافي الرصيد المستحق</span>
                    </p>
                    <p className="text-xl sm:text-2xl font-black text-white font-mono mt-1">
                      {runningBalance.toFixed(2)} <span className="text-xs font-bold text-sky-200">{settings.currencySymbol}</span>
                    </p>
                  </div>
                  <div className="mt-1.5">
                    {runningBalance > 0 ? (
                      <span className="inline-block bg-amber-400 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                        {partyType === 'customer' ? 'مطلوب منه (دين على الزبون)' : 'مستحق له (دين علينا)'}
                      </span>
                    ) : runningBalance < 0 ? (
                      <span className="inline-block bg-emerald-400 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                        {partyType === 'customer' ? 'له رصيد دائن زائد' : 'مدين لنا'}
                      </span>
                    ) : (
                      <span className="inline-block bg-emerald-500 text-white text-[10px] font-black px-2 py-0.5 rounded-md">
                        الحساب متزن ومخلص (0.00)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 bg-amber-50/80 border border-amber-200 rounded-2xl text-center">
                  <p className="text-[10px] font-black text-amber-800 flex items-center justify-center gap-1">
                    <Wallet className="w-3 h-3 text-amber-700" />
                    <span>الرصيد السابق</span>
                  </p>
                  <p className="text-sm sm:text-base font-black text-amber-950 font-mono mt-1">
                    {openingBal.toFixed(2)}
                  </p>
                </div>

                <div className="p-2.5 bg-blue-50/80 border border-blue-200 rounded-2xl text-center">
                  <p className="text-[10px] font-black text-blue-800 flex items-center justify-center gap-1">
                    <ArrowUpLeft className="w-3 h-3 text-blue-700" />
                    <span>إجمالي عليه ({invoiceCount})</span>
                  </p>
                  <p className="text-sm sm:text-base font-black text-blue-950 font-mono mt-1">
                    {totalDebitSum.toFixed(2)}
                  </p>
                </div>

                <div className="p-2.5 bg-emerald-50/80 border border-emerald-200 rounded-2xl text-center">
                  <p className="text-[10px] font-black text-emerald-800 flex items-center justify-center gap-1">
                    <ArrowDownRight className="w-3 h-3 text-emerald-700" />
                    <span>إجمالي المسدد ({voucherCount})</span>
                  </p>
                  <p className="text-sm sm:text-base font-black text-emerald-950 font-mono mt-1">
                    {totalCreditSum.toFixed(2)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Transactions: Responsive Mobile Cards (sm:hidden) + Desktop Table (hidden sm:block) */}
        <div className="sm:hidden space-y-2">
          {rowsWithBalance.length === 0 ? (
            <div className="p-8 text-center text-slate-500 font-bold text-xs bg-slate-50 rounded-2xl border border-slate-200">
              لا توجد عمليات أو حركات مسجلة لهذا الحساب حتى الآن.
            </div>
          ) : (
            rowsWithBalance.map((r) => {
              const hasItems = r.items && r.items.length > 0;
              const isExpanded = statementMode === 'detailed' && expandedInvoiceIds.includes(r.id);
              return (
                <div key={r.id} className="p-3 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                    <div>
                      <p className="font-black text-slate-900 text-xs">{r.type}</p>
                      <p className="text-[10px] font-mono text-slate-500">
                        {r.date} • {r.refNumber}
                      </p>
                    </div>
                    <div className="text-left font-mono">
                      <span className="block text-[9px] font-bold text-slate-500">الرصيد المتبقي</span>
                      <span className="font-black text-xs text-sky-900 bg-sky-100 px-2 py-0.5 rounded-md">
                        {r.runningBalance.toFixed(2)} {settings.currencySymbol}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-center font-mono text-xs">
                    <div className="bg-white p-1.5 rounded-xl border border-slate-200">
                      <span className="block text-[9px] text-amber-800 font-bold">مدين (عليه)</span>
                      <span className="font-black text-amber-900">
                        {r.debit > 0 ? `${r.debit.toFixed(2)} ${settings.currencySymbol}` : '-'}
                      </span>
                    </div>
                    <div className="bg-white p-1.5 rounded-xl border border-slate-200">
                      <span className="block text-[9px] text-emerald-800 font-bold">دائن (مسدد)</span>
                      <span className="font-black text-emerald-900">
                        {r.credit > 0 ? `${r.credit.toFixed(2)} ${settings.currencySymbol}` : '-'}
                      </span>
                    </div>
                  </div>

                  {r.notes && (
                    <p className="text-[11px] text-slate-600 font-bold">{r.notes}</p>
                  )}

                  {statementMode === 'detailed' && hasItems && (
                    <div className="pt-1 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => toggleExpand(r.id)}
                        className="w-full py-1.5 px-2.5 bg-sky-100 hover:bg-sky-200 text-sky-900 font-black text-[11px] rounded-xl flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-1">
                          <Package className="w-3.5 h-3.5" />
                          <span>أصناف الفاتورة ({r.items!.length})</span>
                        </span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {isExpanded && (
                        <div className="bg-white border border-sky-200 rounded-xl p-2 space-y-1 text-[11px]">
                          {r.items!.map((it, iIdx) => (
                            <div key={iIdx} className="flex items-center justify-between border-b border-slate-100 last:border-0 pb-1 last:pb-0">
                              <span className="font-bold text-slate-800">{it.productName} ({it.quantity} {it.unit})</span>
                              <span className="font-mono font-black text-emerald-800">{it.total.toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Transactions Desktop Table */}
        <div className="hidden sm:block overflow-x-auto border-2 border-slate-300 rounded-2xl bg-white shadow-sm">
          <table className="w-full text-right text-xs sm:text-sm">
            <thead className="bg-slate-200 text-slate-950 font-black sticky top-0 border-b-2 border-slate-300 z-10 shadow-2xs">
              <tr>
                <th className="p-2.5 sm:p-3">التاريخ</th>
                <th className="p-2.5 sm:p-3">البيان / نوع الحركة</th>
                <th className="p-2.5 sm:p-3">المرجع</th>
                <th className="p-2.5 sm:p-3">مدين (له)</th>
                <th className="p-2.5 sm:p-3">دائن (عليه)</th>
                <th className="p-2.5 sm:p-3">الرصيد المتبقي</th>
                <th className="p-2.5 sm:p-3 text-center">
                  {statementMode === 'detailed' ? 'التفاصيل والأصناف' : 'الملاحظات / البيان'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-slate-100 font-extrabold text-slate-900">
              {rowsWithBalance.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-slate-500 font-black text-base">
                    لا توجد عمليات أو حركات مسجلة لهذا الحساب حتى الآن.
                  </td>
                </tr>
              ) : (
                rowsWithBalance.map((r) => {
                  const hasItems = r.items && r.items.length > 0;
                  const isExpanded = statementMode === 'detailed' && expandedInvoiceIds.includes(r.id);

                  return (
                    <React.Fragment key={r.id}>
                      <tr className={`hover:bg-sky-50 transition-colors ${statementMode === 'detailed' && hasItems ? 'bg-sky-50/40' : ''}`}>
                        <td className="p-2.5 sm:p-3 font-mono font-bold text-slate-800 whitespace-nowrap">{r.date}</td>
                        <td className="p-2.5 sm:p-3 font-black text-slate-950">{r.type}</td>
                        <td className="p-2.5 sm:p-3 font-mono font-black text-slate-800">{r.refNumber}</td>
                        <td className="p-2.5 sm:p-3 font-mono font-black text-amber-900">
                          {r.debit > 0 ? `${r.debit.toFixed(2)} ${settings.currencySymbol}` : '-'}
                        </td>
                        <td className="p-2.5 sm:p-3 font-mono font-black text-emerald-900">
                          {r.credit > 0 ? `${r.credit.toFixed(2)} ${settings.currencySymbol}` : '-'}
                        </td>
                        <td className="p-2.5 sm:p-3 font-mono font-black text-sky-950 bg-sky-100/70 border-x border-sky-200">
                          {r.runningBalance.toFixed(2)} {settings.currencySymbol}
                        </td>
                        <td className="p-2.5 sm:p-3 text-center">
                          {statementMode === 'detailed' && hasItems ? (
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => toggleExpand(r.id)}
                                className="px-2.5 py-1 bg-sky-100 hover:bg-sky-200 text-sky-900 font-black text-xs rounded-lg border border-sky-300 transition-colors cursor-pointer flex items-center gap-1"
                              >
                                <Package className="w-3.5 h-3.5 text-sky-700" />
                                <span>{r.items!.length} أصناف</span>
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                onClick={() =>
                                  setFullPageInvoice({
                                    refNumber: r.refNumber,
                                    date: r.date,
                                    type: r.type,
                                    notes: r.notes || '',
                                    items: r.items!,
                                    total: r.debit || r.credit || 0,
                                  })
                                }
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-lg transition-colors cursor-pointer shadow-2xs"
                                title="عرض تفاصيل الأصناف في صفحة كاملة وواضحة"
                              >
                                معاينة كاملة
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-600 font-bold text-xs">{r.notes || '-'}</span>
                          )}
                        </td>
                      </tr>

                      {/* Expanded Sub-table for Invoice Items (Detailed Mode Only) */}
                      {statementMode === 'detailed' && hasItems && isExpanded && (
                        <tr className="bg-slate-100/90">
                          <td colSpan={7} className="p-2 sm:p-3">
                            <div className="bg-white border-2 border-sky-300 rounded-xl p-3 shadow-sm space-y-2">
                              <div className="flex items-center justify-between text-xs sm:text-sm border-b-2 border-slate-200 pb-2">
                                <span className="font-black text-sky-950 flex items-center gap-1.5">
                                  <Package className="w-3.5 h-3.5 text-sky-700" />
                                  تفاصيل أصناف الفاتورة المرجعية ({r.refNumber})
                                </span>
                                <button
                                  onClick={() =>
                                    setFullPageInvoice({
                                      refNumber: r.refNumber,
                                      date: r.date,
                                      type: r.type,
                                      notes: r.notes || '',
                                      items: r.items!,
                                      total: r.debit || r.credit || 0,
                                    })
                                  }
                                  className="text-indigo-800 font-black hover:underline text-xs flex items-center gap-1 cursor-pointer"
                                >
                                  <span>فتح المعاينة الشاملة للأصناف</span>
                                  <Package className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="overflow-x-auto">
                                <table className="w-full text-right text-xs sm:text-sm border-2 border-slate-200 rounded-lg overflow-hidden">
                                  <thead className="bg-slate-200 text-slate-950 font-black border-b border-slate-300">
                                    <tr>
                                      <th className="p-2 text-center">#</th>
                                      <th className="p-2">اسم الصنف والتوصيف</th>
                                      <th className="p-2">الباركود</th>
                                      <th className="p-2">الكمية والوحدة</th>
                                      <th className="p-2">سعر الوحدة</th>
                                      <th className="p-2">الخصم</th>
                                      <th className="p-2">الإجمالي الصافي</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200 font-extrabold text-slate-900">
                                    {r.items!.map((it, idx) => (
                                      <tr key={idx} className="hover:bg-sky-50/50">
                                        <td className="p-2 font-mono text-center text-slate-600 font-black">{idx + 1}</td>
                                        <td className="p-2 font-black text-slate-950">{it.productName}</td>
                                        <td className="p-2 font-mono text-slate-700">{it.barcode || '-'}</td>
                                        <td className="p-2 font-mono font-black text-slate-900">
                                          {it.quantity} {it.unit}
                                        </td>
                                        <td className="p-2 font-mono text-slate-800 font-black">
                                          {it.unitPrice.toFixed(2)} {settings.currencySymbol}
                                        </td>
                                        <td className="p-2 font-mono text-amber-800 font-black">
                                          {it.discount ? `${it.discount.toFixed(2)} ${settings.currencySymbol}` : '0.00'}
                                        </td>
                                        <td className="p-2 font-mono font-black text-emerald-900 bg-emerald-50/50">
                                          {it.total.toFixed(2)} {settings.currencySymbol}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* THANK YOU CLOSING FOOTER (خاتمة الشكر) */}
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-3 sm:p-4 text-center space-y-1 text-xs shrink-0 shadow-2xs">
          <p className="font-black text-emerald-950 text-xs sm:text-sm flex items-center justify-center gap-1.5">
            <span>✨ نشكركم جزيل الشكر على ثقتكم الغالية وحسن تعاملكم معنا!</span>
          </p>
          <p className="text-emerald-800 font-bold text-[11px] sm:text-xs">
            نعدكم دائماً بتقديم أفضل الخدمات والمنتجات بأعلى مستويات الجودة. نتمنى لكم يوماً سعيداً ورائعاً 🌹
          </p>
          <p className="text-[10px] sm:text-[11px] text-emerald-700 font-mono font-semibold pt-1 border-t border-emerald-200/80">
            {settings.shopName} • {settings.address || 'العنوان الرئيسي'} • هاتف: {settings.phone || 'غير مسجل'}
          </p>
        </div>

        </div>
        </div>

        {/* COMPACT SINGLE-BUTTON WHATSAPP FOOTER */}
        <div className="bg-white px-3 py-2.5 border-t border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => setShowWhatsAppModal(true)}
            className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-black text-xs sm:text-sm rounded-2xl transition-all cursor-pointer flex items-center justify-center gap-2 shadow-md"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>إرسال عبر الواتساب (العادي / الأعمال) — صورة أو ملف أو نص</span>
          </button>
        </div>

      </div>

      {/* WhatsApp Share Selection Modal (Image / PDF / Text + WhatsApp Regular / Business) */}
      <WhatsAppShareModal
        isOpen={showWhatsAppModal}
        onClose={() => setShowWhatsAppModal(false)}
        phone={party.phone || ''}
        partyName={party.name}
        title={`إرسال كشف حساب (${statementMode === 'detailed' ? 'تفصيلي' : 'مختصر'})`}
        message={generateWhatsAppStatementMessage()}
        captureElementRef={shareCardRef}
        fileBaseName={`كشف_حساب_${party.name}`}
        pdfWidthMm={148}
        cardData={{
          type: 'statement',
          shopName: settings.shopName,
          phone: settings.phone,
          currencySymbol: settings.currencySymbol,
          partyName: party.name,
          partyCode: party.code,
          statementMode,
          runningBalance,
          rows: rowsWithBalance
        }}
      />

      {/* Full Page Clear Items Breakdown Modal */}
      {fullPageInvoice && (
        <div className="fixed inset-0 z-60 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-0 sm:p-2 dir-rtl text-right">
          <div className="bg-white w-full h-full sm:h-[98vh] sm:w-[98vw] max-w-none max-h-none sm:rounded-3xl p-3 sm:p-6 shadow-2xl border-2 border-slate-300 flex flex-col gap-3 overflow-hidden animate-in zoom-in-95 duration-150">
            
            {/* Header with Prominent Back/Close Button */}
            <div className="flex items-center justify-between border-b-2 border-slate-200 pb-2.5 shrink-0 bg-indigo-50 p-3 rounded-2xl">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setFullPageInvoice(null)}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs sm:text-sm rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-xs shrink-0"
                  title="رجوع لكشف الحساب"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>رجوع</span>
                </button>

                <div className="w-8 h-8 bg-indigo-600 text-white rounded-xl flex items-center justify-center shadow-xs shrink-0">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-black text-slate-950 text-base sm:text-lg leading-tight">
                    معاينة تفاصيل الفاتورة الشاملة والأصناف
                  </h2>
                  <p className="text-xs font-bold text-slate-600 mt-0.5">
                    تفاصيل كاملة: الأسعار، الباركود، الكميات، الخصوم، وتوتال الفاتورة الصافي
                  </p>
                </div>
              </div>

              <button
                onClick={() => setFullPageInvoice(null)}
                className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 rounded-full transition-colors cursor-pointer shrink-0"
                title="إغلاق النافذة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="overflow-y-auto flex-1 space-y-3 pr-1 pl-1">
              {/* Detailed Invoice Metadata Box */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 bg-slate-100 p-3 rounded-2xl border-2 border-slate-200 text-xs sm:text-sm">
                <div>
                  <span className="text-slate-600 font-extrabold block text-xs">رقم الفاتورة / المرجع:</span>
                  <span className="font-mono font-black text-slate-950 text-sm sm:text-base">{fullPageInvoice.refNumber}</span>
                </div>
                <div>
                  <span className="text-slate-600 font-extrabold block text-xs">التاريخ:</span>
                  <span className="font-mono font-black text-slate-900 text-sm sm:text-base">{fullPageInvoice.date}</span>
                </div>
                <div>
                  <span className="text-slate-600 font-extrabold block text-xs">نوع الحركة والطرف:</span>
                  <span className="font-black text-sky-900 text-xs sm:text-sm">{fullPageInvoice.type} - {party.name}</span>
                </div>
                <div>
                  <span className="text-slate-600 font-extrabold block text-xs">البيان والملاحظات:</span>
                  <span className="font-extrabold text-slate-800 text-xs sm:text-sm">{fullPageInvoice.notes || 'لا توجد ملاحظات إضافية'}</span>
                </div>
              </div>

              {/* Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 bg-white border-2 border-slate-200 rounded-2xl shadow-2xs">
                  <p className="text-xs text-slate-600 font-extrabold">عدد أنواع الأصناف</p>
                  <p className="text-lg font-black text-slate-950 font-mono mt-0.5">
                    {fullPageInvoice.items.length} صنف / مادة
                  </p>
                </div>

                <div className="p-3 bg-white border-2 border-slate-200 rounded-2xl shadow-2xs">
                  <p className="text-xs text-slate-600 font-extrabold">مجموع الكميات والقطع</p>
                  <p className="text-lg font-black text-indigo-950 font-mono mt-0.5">
                    {fullPageInvoice.items.reduce((s, i) => s + i.quantity, 0)} قطعة / وحدة
                  </p>
                </div>

                <div className="p-3 bg-indigo-100 border-2 border-indigo-200 rounded-2xl">
                  <p className="text-xs text-indigo-900 font-extrabold">إجمالي قيمة الفاتورة الصافي</p>
                  <p className="text-xl font-black text-indigo-950 font-mono mt-0.5">
                    {fullPageInvoice.items.reduce((s, i) => s + i.total, 0).toFixed(2)} {settings.currencySymbol}
                  </p>
                </div>
              </div>

              {/* Items Section Header */}
              <div className="flex items-center justify-between bg-slate-900 text-white px-4 py-2 rounded-2xl shadow-xs">
                <span className="font-black text-xs sm:text-sm flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-indigo-300" />
                  جدول تفاصيل الأصناف والأسعار بالفاتورة
                </span>
                <span className="text-xs font-mono font-bold text-indigo-200">
                  {fullPageInvoice.items.length} أصناف
                </span>
              </div>

              {/* Desktop & Mobile Responsive Table */}
              <div className="border-2 border-slate-300 rounded-2xl overflow-x-auto shadow-2xs bg-white">
                <table className="w-full text-right text-xs sm:text-sm">
                  <thead className="bg-slate-200 text-slate-950 font-black border-b-2 border-slate-300 text-xs sm:text-sm">
                    <tr>
                      <th className="p-3 text-center">#</th>
                      <th className="p-3">اسم الصنف والتوصيف</th>
                      <th className="p-3">الباركود</th>
                      <th className="p-3">الكمية والوحدة</th>
                      <th className="p-3">سعر الوحدة</th>
                      <th className="p-3">الخصم</th>
                      <th className="p-3">الإجمالي الصافي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-extrabold text-slate-900">
                    {fullPageInvoice.items.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3 font-mono text-center text-slate-500 font-black">{idx + 1}</td>
                        <td className="p-3 font-black text-slate-950 text-sm sm:text-base">{item.productName}</td>
                        <td className="p-3 font-mono text-slate-700">{item.barcode || '-'}</td>
                        <td className="p-3 font-mono font-black text-slate-950 text-sm">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="p-3 font-mono text-slate-800 font-black text-sm">
                          {item.unitPrice.toFixed(2)} {settings.currencySymbol}
                        </td>
                        <td className="p-3 font-mono text-amber-800 font-black text-sm">
                          {item.discount ? `${item.discount.toFixed(2)} ${settings.currencySymbol}` : '0.00'}
                        </td>
                        <td className="p-3 font-mono font-black text-indigo-950 text-sm sm:text-base bg-indigo-50/60">
                          {item.total.toFixed(2)} {settings.currencySymbol}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2.5 border-t-2 border-slate-200 shrink-0">
              <button
                onClick={() => setFullPageInvoice(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-black text-xs sm:text-sm rounded-xl cursor-pointer flex items-center gap-1.5"
              >
                <ArrowRight className="w-4 h-4" />
                <span>إغلاق المعاينة والرجوع</span>
              </button>
              <button
                onClick={() => window.print()}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs sm:text-sm rounded-xl cursor-pointer flex items-center gap-1.5 shadow-2xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة تفاصيل الفاتورة</span>
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
    </>
  );
};
