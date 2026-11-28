import React, { useState, useEffect } from 'react';
import {
  Store,
  Search,
  LayoutDashboard,
  Users,
  Truck,
  FolderTree,
  BookOpen,
  Download,
  Upload,
  RefreshCw,
  Maximize,
  Minimize,
  MoreVertical,
  RotateCcw
} from 'lucide-react';
import { ShopSettings, Product, SalesInvoice, Customer, Supplier, PurchaseInvoice, User } from '../types/accounting';
import { GlobalQuickSearchModal } from './GlobalQuickSearchModal';
import { TabType } from './Sidebar';

interface HeaderProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  settings: ShopSettings;
  products: Product[];
  salesInvoices: SalesInvoice[];
  customers: Customer[];
  suppliers?: Supplier[];
  purchaseInvoices?: PurchaseInvoice[];
  lowStockCount: number;
  pendingReceivablesCount: number;
  onResetData: () => void;
  onExportData: () => void;
  onImportData: (e: React.ChangeEvent<HTMLInputElement>) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  currentUser?: User | null;
  onForceRefreshApp: () => void;
  isRefreshingApp?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  settings,
  products,
  salesInvoices = [],
  customers,
  suppliers = [],
  purchaseInvoices = [],
  lowStockCount,
  pendingReceivablesCount,
  onResetData,
  onExportData,
  onImportData,
  searchQuery,
  setSearchQuery,
  currentUser,
  onForceRefreshApp,
  isRefreshingApp = false
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [storeLabel, setStoreLabel] = useState<string>('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const storeId = urlParams.get('store');
      if (storeId) {
        const num = storeId.split('_')[1];
        setStoreLabel(num ? `فرع ${num}` : 'فرع');
      } else {
        setStoreLabel('');
      }
    }
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else if (document.exitFullscreen) {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  const canAccess = (tab: TabType): boolean => {
    if (!currentUser || !currentUser.permissions) return true;
    if (tab === 'settings' || tab === 'users') return currentUser.role === 'admin';
    const key = tab as keyof User['permissions'];
    return currentUser.permissions[key] !== false;
  };

  // Ordered per user request: Customers (Sales) -> Suppliers (Purchases & Products) -> Home -> Accounts -> Journal
  const suppliersLandingTab: TabType = canAccess('suppliers')
    ? 'suppliers'
    : canAccess('purchases')
    ? 'purchases'
    : 'products';

  const allNavItems: {
    id: TabType;
    matchTabs?: TabType[];
    label: string;
    icon: React.ReactNode;
    count?: number;
    alert?: boolean;
    visible: boolean;
  }[] = [
    {
      id: canAccess('customers') ? 'customers' : 'pos',
      matchTabs: ['customers', 'pos'],
      label: 'الزبائن',
      icon: <Users className="w-4 h-4 shrink-0" />,
      count: pendingReceivablesCount > 0 ? pendingReceivablesCount : undefined,
      visible: canAccess('customers') || canAccess('pos')
    },
    {
      id: suppliersLandingTab,
      matchTabs: ['suppliers', 'purchases', 'products'],
      label: 'الموردين',
      icon: <Truck className="w-4 h-4 shrink-0" />,
      count: lowStockCount > 0 ? lowStockCount : undefined,
      alert: lowStockCount > 0,
      visible: canAccess('suppliers') || canAccess('purchases') || canAccess('products')
    },
    {
      id: 'dashboard',
      label: 'الرئيسية',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
      visible: canAccess('dashboard')
    },
    {
      id: 'chartOfAccounts',
      label: 'الحسابات',
      icon: <FolderTree className="w-4 h-4 shrink-0" />,
      visible: canAccess('chartOfAccounts')
    },
    {
      id: 'journal',
      label: 'القيود',
      icon: <BookOpen className="w-4 h-4 shrink-0" />,
      visible: canAccess('journal')
    }
  ];

  const topNavItems = allNavItems.filter((item) => item.visible);

  return (
    <header className="bg-white/95 backdrop-blur-md border-b border-slate-200 sticky top-0 z-30 shadow-2xs">
      {/* Row 1: Compact Brand + Quick Search + Overflow Tools */}
      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-12 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center gap-2 min-w-0 text-right cursor-pointer group"
        >
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={settings.shopName}
              className="w-8 h-8 rounded-xl object-cover border border-slate-200 shrink-0"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            <div className="w-8 h-8 rounded-xl bg-indigo-950 text-indigo-200 flex items-center justify-center shrink-0">
              <Store className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0 flex items-center gap-1.5">
            <span className="font-extrabold text-indigo-950 text-sm sm:text-base truncate max-w-[200px] sm:max-w-[320px] group-hover:text-indigo-700 transition-colors">
              {settings.shopName}
            </span>
            {storeLabel && (
              <span className="text-[11px] text-slate-400 font-bold whitespace-nowrap shrink-0">
                · {storeLabel}
              </span>
            )}
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsSearchModalOpen(true)}
            className="w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
            title="البحث السريع الشامل"
            aria-label="البحث السريع"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Overflow Tools Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoreMenu((prev) => !prev)}
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
              title="أدوات إضافية"
              aria-label="المزيد من الأدوات"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowMoreMenu(false)}
                />
                <div className="absolute left-0 mt-2 w-56 bg-white border border-slate-200 rounded-2xl shadow-xl py-2 z-50 text-right animate-in fade-in duration-150">
                  <button
                    type="button"
                    onClick={() => {
                      toggleFullscreen();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    {isFullscreen ? (
                      <Minimize className="w-4 h-4 text-slate-600 shrink-0" />
                    ) : (
                      <Maximize className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span>{isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isRefreshingApp}
                    onClick={() => {
                      onForceRefreshApp();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-4 py-2.5 text-xs font-bold text-sky-700 hover:bg-sky-50 flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 shrink-0 ${isRefreshingApp ? 'animate-spin' : ''}`} />
                    <span>تحديث التطبيق</span>
                  </button>

                  <div className="my-1 border-t border-slate-100" />

                  <button
                    type="button"
                    onClick={() => {
                      onExportData();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>تصدير نسخة احتياطية</span>
                  </button>

                  <label className="w-full px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer">
                    <Upload className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>استعادة نسخة احتياطية</span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={(e) => {
                        onImportData(e);
                        setShowMoreMenu(false);
                      }}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      onResetData();
                      setShowMoreMenu(false);
                    }}
                    className="w-full px-4 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>إعادة ضبط البيانات</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Clean Top Navigation Toolbar (Customers -> Suppliers -> Home -> Products -> Accounts -> Journal) */}
      <nav
        aria-label="شريط الأدوات العلوي"
        className="border-t border-slate-100 bg-slate-50/70"
      >
        <div className="max-w-7xl mx-auto px-2 sm:px-5 flex items-center gap-1 overflow-x-auto no-scrollbar h-10">
          {topNavItems.map((item) => {
            const isActive = item.matchTabs
              ? item.matchTabs.includes(activeTab)
              : activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full px-3 flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-indigo-600 text-indigo-700 font-extrabold bg-white/85'
                    : 'border-transparent text-slate-600 hover:text-indigo-900 hover:bg-white/50 font-bold'
                }`}
              >
                <span className={isActive ? 'text-indigo-600' : 'text-slate-500'}>
                  {item.icon}
                </span>
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`text-[10px] font-black tabular-nums ${
                      item.alert ? 'text-rose-600' : 'text-indigo-600'
                    }`}
                  >
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <GlobalQuickSearchModal
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
        query={searchQuery}
        setQuery={setSearchQuery}
        products={products}
        customers={customers}
        suppliers={suppliers}
        salesInvoices={salesInvoices}
        purchaseInvoices={purchaseInvoices}
        settings={settings}
      />
    </header>
  );
};
