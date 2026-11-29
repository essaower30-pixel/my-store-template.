import React, { useState } from 'react';
import {
  UserCog,
  LayoutDashboard,
  FolderTree,
  FileSpreadsheet,
  RefreshCw,
  BookOpen,
  ShieldCheck,
  Settings,
  Users,
  Sparkles,
  Smartphone,
  Archive,
  Lock,
  ArrowLeftRight,
  CloudCheck,
  CloudOff,
  ChevronUp
} from 'lucide-react';
import { TabType } from './Sidebar';
import { User } from '../types/accounting';

interface BottomToolbarProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  onOpenDataSync: () => void;
  onOpenManual: () => void;
  onOpenAppIconCustomizer: () => void;
  onOpenPWA: () => void;
  onOpenArchive: () => void;
  onOpenSwitchUser: () => void;
  onForceRefreshApp: () => void;
  isRefreshingApp?: boolean;
  onLogout: () => void;
  currentUser: User | null;
}

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  activeTab,
  setActiveTab,
  syncStatus,
  onOpenDataSync,
  onOpenManual,
  onOpenAppIconCustomizer,
  onOpenPWA,
  onOpenArchive,
  onOpenSwitchUser,
  onForceRefreshApp,
  isRefreshingApp = false,
  onLogout,
  currentUser
}) => {
  const [openMenu, setOpenMenu] = useState<'account' | 'admin' | null>(null);

  const isAdmin = !currentUser || currentUser.role === 'admin';
  const canAccess = (tab: 'dashboard' | 'chartOfAccounts' | 'journal'): boolean => {
    if (!currentUser || !currentUser.permissions) return true;
    return currentUser.permissions[tab] !== false;
  };
  const isAccountTabActive =
    activeTab === 'settings' ||
    activeTab === 'users' ||
    activeTab === 'dashboard' ||
    activeTab === 'chartOfAccounts' ||
    activeTab === 'journal';

  const roleLabel =
    currentUser?.role === 'admin'
      ? 'مدير'
      : currentUser?.role === 'accountant'
      ? 'محاسب'
      : 'بائع';

  return (
    <>
      {openMenu && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/20 backdrop-blur-[1px]"
          onClick={() => setOpenMenu(null)}
        />
      )}

      <nav
        aria-label="شريط الإعدادات السفلي"
        className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="max-w-4xl mx-auto grid grid-cols-4 h-14 px-1">
          {/* 1. حسابي (الرئيسية + الحسابات + القيود + إعدادات المحل + إدارة المستخدمين + تخصيص الأيقونة + الأرشيف) */}
          <div className="relative flex items-center justify-center">
            {openMenu === 'account' && (
              <div className="absolute bottom-16 right-1 w-60 max-h-[75vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl py-2 z-50 text-right animate-in fade-in slide-in-from-bottom-2 duration-150">
                <div className="px-3.5 py-1.5 border-b border-slate-100 text-[11px] font-extrabold text-slate-400">
                  حسابي والإدارة المحاسبية
                </div>

                {canAccess('dashboard') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('dashboard');
                      setOpenMenu(null);
                    }}
                    className={`w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                      activeTab === 'dashboard'
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <LayoutDashboard className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>الرئيسية (لوحة الإدارة)</span>
                  </button>
                )}

                {canAccess('chartOfAccounts') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('chartOfAccounts');
                      setOpenMenu(null);
                    }}
                    className={`w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                      activeTab === 'chartOfAccounts'
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <FolderTree className="w-4 h-4 text-sky-600 shrink-0" />
                    <span>دليل الحسابات</span>
                  </button>
                )}

                {canAccess('journal') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('journal');
                      setOpenMenu(null);
                    }}
                    className={`w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                      activeTab === 'journal'
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>القيود والسندات</span>
                  </button>
                )}

                <div className="my-1 border-t border-slate-100" />

                {isAdmin ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('settings');
                        setOpenMenu(null);
                      }}
                      className={`w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                        activeTab === 'settings'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Settings className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>إعدادات المحل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('users');
                        setOpenMenu(null);
                      }}
                      className={`w-full px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                        activeTab === 'users'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Users className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>إدارة المستخدمين</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onOpenArchive();
                        setOpenMenu(null);
                      }}
                      className="w-full px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <Archive className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>أرشيف السنوات المالية</span>
                    </button>
                  </>
                ) : (
                  <div className="px-3.5 py-2.5 text-[11px] font-bold text-amber-700 bg-amber-50/70">
                    إعدادات المحل والمستخدمين متاحة للمدير العام فقط
                  </div>
                )}

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  onClick={() => {
                    onOpenAppIconCustomizer();
                    setOpenMenu(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>تخصيص أيقونة التطبيق</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenPWA();
                    setOpenMenu(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <Smartphone className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>تثبيت التطبيق والأوفلاين</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'account' ? null : 'account')}
              className={`w-full h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isAccountTabActive || openMenu === 'account'
                  ? 'text-indigo-700 font-extrabold'
                  : 'text-slate-600 hover:text-indigo-700 font-bold'
              }`}
            >
              <div className="relative flex items-center">
                <UserCog className="w-5 h-5" />
                <ChevronUp className="w-2.5 h-2.5 opacity-60 mr-0.5" />
              </div>
              <span className="text-[10px] leading-none whitespace-nowrap">حسابي</span>
            </button>
          </div>

          {/* 3. المزامنات */}
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              onOpenDataSync();
            }}
            className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-slate-600 hover:text-indigo-700 font-bold transition-colors cursor-pointer relative"
            title="مركز المزامنة السحابية والنسخ الاحتياطي"
          >
            <div className="relative">
              {syncStatus === 'error' ? (
                <CloudOff className="w-5 h-5 text-rose-600" />
              ) : syncStatus === 'synced' ? (
                <CloudCheck className="w-5 h-5 text-emerald-600" />
              ) : (
                <RefreshCw
                  className={`w-5 h-5 ${
                    syncStatus === 'syncing' ? 'animate-spin text-amber-600' : 'text-indigo-600'
                  }`}
                />
              )}
              <span
                className={`absolute -top-0.5 -left-1 w-2 h-2 rounded-full border border-white ${
                  syncStatus === 'synced'
                    ? 'bg-emerald-500'
                    : syncStatus === 'syncing'
                    ? 'bg-amber-500'
                    : syncStatus === 'error'
                    ? 'bg-rose-500'
                    : 'bg-slate-400'
                }`}
              />
            </div>
            <span className="text-[10px] leading-none whitespace-nowrap">المزامنات</span>
          </button>

          {/* 4. دليل المستخدم */}
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              onOpenManual();
            }}
            className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-slate-600 hover:text-amber-600 font-bold transition-colors cursor-pointer"
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-[10px] leading-none whitespace-nowrap">دليل المستخدم</span>
          </button>

          {/* 5. المدير العام / المستخدم الحالي */}
          <div className="relative flex items-center justify-center">
            {openMenu === 'admin' && (
              <div className="absolute bottom-16 left-1 w-52 bg-white border border-slate-200 rounded-2xl shadow-xl py-2 z-50 text-right animate-in fade-in slide-in-from-bottom-2 duration-150">
                <div className="px-3.5 py-2 border-b border-slate-100">
                  <div className="text-xs font-extrabold text-indigo-950 truncate">
                    {currentUser?.name || 'المدير العام'}
                  </div>
                  <div className="text-[10px] font-bold text-slate-500 mt-0.5">
                    الصلاحية: {roleLabel}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onOpenSwitchUser();
                    setOpenMenu(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>تبديل المستخدم</span>
                </button>

                <button
                  type="button"
                  disabled={isRefreshingApp}
                  onClick={() => {
                    onForceRefreshApp();
                    setOpenMenu(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 text-sky-600 shrink-0 ${isRefreshingApp ? 'animate-spin' : ''}`} />
                  <span>تحديث التطبيق</span>
                </button>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    setOpenMenu(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>قفل الشاشة / خروج</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'admin' ? null : 'admin')}
              className={`w-full h-full flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
                openMenu === 'admin'
                  ? 'text-indigo-700 font-extrabold'
                  : 'text-slate-600 hover:text-indigo-700 font-bold'
              }`}
            >
              <div className="w-5 h-5 rounded-full bg-indigo-950 text-white flex items-center justify-center text-[10px] font-black shrink-0">
                {currentUser?.name ? currentUser.name.charAt(0) : <ShieldCheck className="w-3.5 h-3.5" />}
              </div>
              <span className="text-[10px] leading-none truncate max-w-[68px]">
                {currentUser?.name || 'المدير العام'}
              </span>
            </button>
          </div>
        </div>
      </nav>
    </>
  );
};
