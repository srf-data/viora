import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Database,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './store/authStore';
import { FinanceProvider, useFinance } from './store/financeStore';
import { AuthScreen } from './components/AuthScreen';
import { VioraLogo } from './components/VioraLogo';
import { NavIcon } from './components/NavIcons';
import { AppBootSkeleton, DashboardSkeleton } from './components/ui/VioraSkeleton';
import { QuickEntryModal } from './components/SmartEntryBar';
import { CommandPalette } from './components/CommandPalette';
import { LegalModal } from './components/LegalModal';
import { OpenFinanceModal } from './components/OpenFinanceModal';
import { OpenFinanceReviewModal } from './components/OpenFinanceReviewModal';
import { OpenFinanceInvestmentConflictModal } from './components/OpenFinanceInvestmentConflictModal';
import { DashboardPage } from './pages/DashboardPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { CardsAccountsPage } from './pages/CardsAccountsPage';
import { PlanningPage } from './pages/PlanningPage';
import { GoalsPage } from './pages/GoalsPage';
import { CalendarPage } from './pages/CalendarPage';
import { InvestmentsPage } from './pages/InvestmentsPage';
import { NavSection, TransactionType } from './types/finance';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  badge?: string;
}> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'transactions', label: 'Movimentações' },
  { id: 'cards', label: 'Contas & Cartões' },
  { id: 'planning', label: 'Planejamento' },
  { id: 'goals', label: 'Metas & Sonhos' },
  { id: 'calendar', label: 'Calendário' },
  { id: 'investments', label: 'Investimentos' },
];

const VioraAiSparkIcon: React.FC<{ size?: number; className?: string; variant?: 'dark' | 'light' }> = ({
  size = 18,
  className = '',
  variant = 'dark',
}) => {
  const gradId = variant === 'light' ? 'vioraAiStarLight' : 'vioraAiStarDark';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
    >
      <defs>
        {variant === 'light' ? (
          <linearGradient id={gradId} x1="4" y1="4" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6D28D9" />
            <stop offset="55%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>
        ) : (
          <linearGradient id={gradId} x1="4" y1="4" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5D0FE" />
            <stop offset="50%" stopColor="#C4B5FD" />
            <stop offset="100%" stopColor="#9333EA" />
          </linearGradient>
        )}
      </defs>
      {/* Main 4-point hollow star */}
      <path
        d="M12.5 5.5C12.9 10.2 14.3 11.6 19 12C14.3 12.4 12.9 13.8 12.5 18.5C12.1 13.8 10.7 12.4 6 12C10.7 11.6 12.1 10.2 12.5 5.5Z"
        stroke={`url(#${gradId})`}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Secondary small sparkles */}
      <path
        d="M21 5.2L21.7 7.1L23.6 7.8L21.7 8.5L21 10.4L20.3 8.5L18.4 7.8L20.3 7.1L21 5.2Z"
        fill={variant === 'light' ? '#7C3AED' : '#D8B4FE'}
      />
      <path
        d="M18.2 16.5L18.7 17.8L20 18.3L18.7 18.8L18.2 20.1L17.7 18.8L16.4 18.3L17.7 17.8L18.2 16.5Z"
        fill={variant === 'light' ? '#9333EA' : '#C4B5FD'}
      />
    </svg>
  );
};

const VioraShell: React.FC = () => {
  const { user, authLoading, logout, getAccessToken } = useAuth();
  const {
    theme,
    toggleTheme,
    privacyMode,
    togglePrivacyMode,
    activeNav,
    setActiveNav,
    toast,
    dismissToast,
    undoLastAction,
    loadDemoData,
    clearAllData,
    cloudLoading,
    syncStatus,
    pluggyConfig,
    applyPluggySync,
    openFinanceModalOpen,
    setOpenFinanceModalOpen,
    openFinanceAutoSync,
    openOpenFinanceModal,
    setReviewModalOpen,
    unreviewedOpenFinanceTxs,
  } = useFinance();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [quickEntryMode, setQuickEntryMode] = useState<'smart' | 'manual' | 'import'>('smart');
  const [quickEntryTxType, setQuickEntryTxType] = useState<TransactionType>('expense');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'privacy' | 'terms'>('privacy');
  const [bgSyncing, setBgSyncing] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const autoSyncedSessionRef = useRef(false);

  // Auto-sync Open Finance in background when user opens the app (if configured & > 10 min since last sync)
  useEffect(() => {
    if (!user || cloudLoading || autoSyncedSessionRef.current) return;
    if (!pluggyConfig?.clientId || !pluggyConfig?.clientSecret || !pluggyConfig?.itemIds?.length) return;

    const lastMs = pluggyConfig.lastSyncedAt ? new Date(pluggyConfig.lastSyncedAt).getTime() : 0;
    const tenMinMs = 10 * 60 * 1000;
    if (Date.now() - lastMs < tenMinMs) {
      autoSyncedSessionRef.current = true;
      return;
    }

    autoSyncedSessionRef.current = true;
    (async () => {
      setBgSyncing(true);
      try {
        const token = await getAccessToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const fromDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const itemLabels: Record<string, string> = {};
        for (const it of pluggyConfig.itemIds) {
          if (it.label) itemLabels[it.id] = it.label;
        }
        const resp = await fetch('/api/pluggy-sync', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            clientId: pluggyConfig.clientId,
            clientSecret: pluggyConfig.clientSecret,
            itemIds: pluggyConfig.itemIds.map((it) => it.id),
            itemLabels,
            fromDate,
            syncAccounts: true,
            syncTransactions: true,
            syncInvestments: true,
          }),
        });
        if (!resp.ok) return;
        const payload = await resp.json();
        applyPluggySync(payload, { sendNewTxsToReview: true });
      } catch {
        // Silent background sync; user can still trigger manual sync anytime
      } finally {
        setBgSyncing(false);
      }
    })();
  }, [user, cloudLoading, pluggyConfig, getAccessToken, applyPluggySync]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [profileMenuOpen]);

  // Global Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setProfileMenuOpen(false);
        setConfirmClearOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (authLoading) {
    return <AppBootSkeleton />;
  }

  if (!user) {
    return <AuthScreen />;
  }

  const openQuickEntry = (
    mode: 'smart' | 'manual' | 'import' = 'smart',
    txType: TransactionType = 'expense'
  ) => {
    setQuickEntryMode(mode);
    setQuickEntryTxType(txType);
    setQuickEntryOpen(true);
  };

  const activeTitle = NAV_ITEMS.find((i) => i.id === activeNav)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-app)' }}>
      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen flex flex-col border-r transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[224px] xl:w-[240px]'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Floating circular collapse/expand button on sidebar edge */}
        <button
          onClick={() => setSidebarCollapsed((v) => !v)}
          className="hidden lg:flex absolute -right-3 top-[20px] z-50 w-6 h-6 rounded-full border items-center justify-center transition-all cursor-pointer hover:border-[var(--accent-primary)] hover:text-[var(--accent-secondary)] shadow-sm"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-muted)',
          }}
          title={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
          aria-label={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
        >
          {sidebarCollapsed ? <ChevronRight size={13} strokeWidth={2} /> : <ChevronLeft size={13} strokeWidth={2} />}
        </button>

        {/* Brand Header */}
        <div
          className={`h-[64px] flex items-center ${
            sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-4'
          }`}
        >
          <VioraLogo compact={sidebarCollapsed} size="sm" />
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={18} strokeWidth={1.6} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`group w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                } py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 cursor-pointer ${
                  active ? '' : 'hover:bg-[var(--bg-hover)] hover:translate-x-0.5'
                }`}
                style={{
                  backgroundColor: active ? 'var(--accent-primary)' : undefined,
                  color: active ? '#ffffff' : 'var(--text-secondary)',
                }}
                title={sidebarCollapsed ? item.label : undefined}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    className="transition-colors duration-200"
                    style={{ color: active ? '#ffffff' : undefined }}
                  >
                    <NavIcon section={item.id} active={active} />
                  </span>
                  {!sidebarCollapsed && (
                    <span
                      className={`truncate transition-colors ${
                        active ? 'text-white' : 'group-hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {item.label}
                    </span>
                  )}
                </span>
                {!sidebarCollapsed && item.badge && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold"
                    style={{
                      backgroundColor: active ? 'rgba(255,255,255,0.2)' : 'var(--bg-muted)',
                      color: active ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom quick card */}
        {!sidebarCollapsed && (
          <div className="p-3.5">
            <div
              className="p-3.5 rounded-2xl border space-y-2"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="text-xs font-semibold">Atalho rápido</div>
              <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                Pressione <kbd className="px-1 py-0.5 rounded bg-[var(--bg-muted)]">Ctrl+K</kbd> em
                qualquer tela para navegar ou lançar.
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header
          className="sticky top-0 z-30 h-[64px] px-4 sm:px-6 flex items-center justify-between gap-3 border-b backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-app) 86%, transparent)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              aria-label="Abrir menu"
            >
              <Menu size={17} strokeWidth={1.6} />
            </button>
            {/* Always show Viora logo on mobile/tablet when sidebar is hidden */}
            <div className="lg:hidden shrink-0">
              <VioraLogo size="sm" />
            </div>
            <h1 className="hidden lg:block font-display text-lg font-bold tracking-tight truncate">
              {activeTitle}
            </h1>
            {user.isCloud && !user.isDemo && (
              <span
                className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border"
                style={{
                  backgroundColor:
                    syncStatus === 'error' ? 'var(--expense-soft)' : 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color:
                    syncStatus === 'synced'
                      ? 'var(--income)'
                      : syncStatus === 'error'
                      ? 'var(--expense)'
                      : 'var(--text-muted)',
                }}
                title="Sincronização automática com PostgreSQL (Supabase)"
              >
                {syncStatus === 'syncing' ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : syncStatus === 'error' ? (
                  <CloudOff size={10} />
                ) : (
                  <Cloud size={10} />
                )}
                {syncStatus === 'syncing'
                  ? 'Salvando...'
                  : syncStatus === 'error'
                  ? 'Erro sync'
                  : 'Nuvem'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Search / Command Palette trigger */}
            <button
              onClick={() => setCmdOpen(true)}
              className="hidden md:flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              <Search size={14} strokeWidth={1.6} />
              <span>Buscar...</span>
              <kbd
                className="text-[10px] px-1.5 py-0.5 rounded border"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                Ctrl K
              </kbd>
            </button>

            {/* Open Finance Quick Access / Status + 1-click Live Sync */}
            <div className="hidden sm:inline-flex items-center gap-1">
              <button
                onClick={() => openOpenFinanceModal(false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer hover:border-[var(--accent-primary)]"
                style={{
                  backgroundColor: pluggyConfig?.clientId ? 'var(--accent-soft)' : 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: pluggyConfig?.clientId ? 'var(--accent-secondary)' : 'var(--text-secondary)',
                }}
                title={
                  pluggyConfig?.lastSyncedAt
                    ? `Open Finance conectado · Último sync: ${new Date(pluggyConfig.lastSyncedAt).toLocaleString('pt-BR')}`
                    : 'Conectar ou sincronizar bancos via Open Finance'
                }
              >
                {bgSyncing ? <Loader2 size={14} className="animate-spin" /> : <Landmark size={14} />}
                <span className="hidden xl:inline">
                  {bgSyncing ? 'Sincronizando…' : 'Open Finance'}
                </span>
                {pluggyConfig?.clientId && !bgSyncing && (
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--income)' }}
                  />
                )}
              </button>
              {pluggyConfig?.clientId && (
                <button
                  onClick={() => openOpenFinanceModal(true)}
                  className="p-2 rounded-xl border transition-colors cursor-pointer hover:border-[var(--accent-primary)]"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--accent-secondary)',
                  }}
                  title="Sincronizar bancos agora (ver progresso e diagnóstico)"
                >
                  <RefreshCw size={14} className={bgSyncing ? 'animate-spin' : ''} />
                </button>
              )}
            </div>

            {/* Open Finance Pending Confirmations Bell */}
            <button
              onClick={() =>
                unreviewedOpenFinanceTxs.length > 0
                  ? setReviewModalOpen(true)
                  : setOpenFinanceModalOpen(true)
              }
              className="relative p-2 rounded-xl border cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  unreviewedOpenFinanceTxs.length > 0 ? 'var(--accent-soft)' : 'var(--bg-card)',
                borderColor:
                  unreviewedOpenFinanceTxs.length > 0
                    ? 'var(--accent-primary)'
                    : 'var(--border-subtle)',
                color:
                  unreviewedOpenFinanceTxs.length > 0
                    ? 'var(--accent-secondary)'
                    : 'var(--text-secondary)',
              }}
              title={
                unreviewedOpenFinanceTxs.length > 0
                  ? `${unreviewedOpenFinanceTxs.length} lançamento(s) do Open Finance aguardando confirmação`
                  : 'Sem novas notificações do Open Finance (clique para sincronizar)'
              }
            >
              <Bell size={16} />
              {unreviewedOpenFinanceTxs.length > 0 && (
                <span
                  className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  {unreviewedOpenFinanceTxs.length > 9 ? '9+' : unreviewedOpenFinanceTxs.length}
                </span>
              )}
            </button>

            {/* Smart AI Launch Button (header: larger icon, soft lilac in Light mode, deep violet in Dark mode) */}
            <button
              onClick={() => openQuickEntry('smart')}
              className="group px-2.5 py-1.5 sm:px-3.5 sm:py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all hover:brightness-105 border"
              style={
                theme === 'light'
                  ? {
                      background: 'linear-gradient(135deg, #ede9fe 0%, #ddd6fe 100%)',
                      borderColor: '#c4b5fd',
                      color: '#5b21b6',
                    }
                  : {
                      background: 'linear-gradient(135deg, #2d1659 0%, #5b21b6 65%, #7c3aed 100%)',
                      borderColor: 'rgba(196, 181, 253, 0.35)',
                      color: '#ffffff',
                    }
              }
              title="Registro Inteligente com IA"
            >
              <VioraAiSparkIcon
                size={22}
                variant={theme === 'light' ? 'light' : 'dark'}
                className="transition-transform duration-300 group-hover:scale-110"
              />
              <span className="hidden sm:inline">Registro IA</span>
            </button>

            {/* Privacy Mode Toggle */}
            <button
              onClick={togglePrivacyMode}
              className="p-2 rounded-xl border cursor-pointer transition-colors"
              style={{
                backgroundColor: privacyMode ? 'var(--accent-soft)' : 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: privacyMode ? 'var(--accent-secondary)' : 'var(--text-secondary)',
              }}
              title={privacyMode ? 'Mostrar valores' : 'Ocultar valores (Modo Privacidade)'}
            >
              {privacyMode ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl border cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title={theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {/* User Avatar & Dropdown */}
            <div ref={profileMenuRef} className="relative">
              <button
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center sm:gap-2 p-1 sm:pl-1.5 sm:pr-2.5 sm:py-1 rounded-xl border cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  {user.avatarInitials}
                </div>
                <span className="hidden sm:inline text-xs font-medium max-w-[110px] truncate">
                  {user.name}
                </span>
              </button>

              {profileMenuOpen && (
                <div
                  className="absolute right-0 mt-2 w-60 viora-card p-2 z-50 space-y-1 animate-fade-up"
                  style={{ boxShadow: 'var(--shadow-modal)' }}
                >
                  <div className="px-3 py-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="text-xs font-semibold truncate">{user.name}</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {user.email}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      loadDemoData();
                      setProfileMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left whitespace-nowrap hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <Database size={14} className="shrink-0" style={{ color: 'var(--accent-secondary)' }} />
                    <span>Carregar dados demo</span>
                  </button>
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setLegalTab('privacy');
                      setLegalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left whitespace-nowrap hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <ShieldCheck size={14} className="shrink-0" style={{ color: 'var(--income)' }} />
                    <span>Privacidade (LGPD) &amp; Termos</span>
                  </button>
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setConfirmClearOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left whitespace-nowrap hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <Trash2 size={14} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                    <span>Zerar meus dados</span>
                  </button>
                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left whitespace-nowrap hover:bg-[var(--expense-soft)] cursor-pointer"
                    style={{ color: 'var(--expense)' }}
                  >
                    <LogOut size={14} className="shrink-0" />
                    <span>Sair da conta</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main key={activeNav} className="viora-page-enter flex-1 p-4 pb-24 lg:pb-6 sm:p-6 max-w-[1600px] w-full mx-auto">
          {cloudLoading ? (
            <DashboardSkeleton />
          ) : (
            <>
              {activeNav === 'dashboard' && <DashboardPage onOpenQuickEntry={openQuickEntry} />}
              {activeNav === 'transactions' && <TransactionsPage onOpenQuickEntry={openQuickEntry} />}
              {activeNav === 'cards' && <CardsAccountsPage />}
              {activeNav === 'planning' && <PlanningPage />}
              {activeNav === 'goals' && <GoalsPage />}
              {activeNav === 'calendar' && <CalendarPage onOpenQuickEntry={openQuickEntry} />}
              {activeNav === 'investments' && <InvestmentsPage />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (thumb-friendly daily use) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden border-t backdrop-blur-lg px-2 py-1.5"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-sidebar) 92%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
        aria-label="Navegação rápida mobile"
      >
        <div className="grid grid-cols-5 items-center max-w-md mx-auto">
          {[
            { id: 'dashboard' as NavSection, label: 'Início' },
            { id: 'transactions' as NavSection, label: 'Extrato' },
          ].map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer transition-colors"
                style={{ color: active ? 'var(--accent-secondary)' : 'var(--text-muted)' }}
              >
                <NavIcon section={item.id} active={active} />
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            );
          })}

          {/* Central Floating Smart AI Orb Button (round + animated glowing gradient halo) */}
          <div className="flex justify-center">
            <button
              onClick={() => openQuickEntry('smart')}
              className="relative -mt-7 w-14 h-14 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
              aria-label="Registro Inteligente"
            >
              {/* Soft animated outer glow */}
              <span className="viora-ai-orb-ring absolute -inset-1 rounded-full blur-[7px] opacity-75 pointer-events-none" />
              {/* Crisp animated gradient ring */}
              <span className="viora-ai-orb-ring absolute inset-0 rounded-full p-[2.5px] pointer-events-none" />
              {/* Core: pure white in Light mode, deep violet glass in Dark mode */}
              <span
                className="relative z-10 w-[51px] h-[51px] rounded-full flex items-center justify-center"
                style={
                  theme === 'light'
                    ? {
                        background: 'radial-gradient(circle at 30% 28%, #ffffff 0%, #f3e8ff 52%, #ddd6fe 100%)',
                        boxShadow: 'inset 0 2px 8px rgba(255, 255, 255, 0.9), inset 0 -3px 8px rgba(139, 92, 246, 0.22)',
                      }
                    : {
                        background: 'radial-gradient(circle at 30% 30%, #2e1860 0%, #160d2e 75%)',
                        boxShadow: 'inset 0 1px 6px rgba(216, 180, 254, 0.25)',
                      }
                }
              >
                <VioraAiSparkIcon size={26} variant={theme === 'light' ? 'light' : 'dark'} />
              </span>
            </button>
          </div>

          {[
            { id: 'cards' as NavSection, label: 'Cartões' },
            { id: 'goals' as NavSection, label: 'Metas' },
          ].map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer transition-colors"
                style={{ color: active ? 'var(--accent-secondary)' : 'var(--text-muted)' }}
              >
                <NavIcon section={item.id} active={active} />
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <QuickEntryModal
        open={quickEntryOpen}
        onClose={() => setQuickEntryOpen(false)}
        initialMode={quickEntryMode}
        initialTxType={quickEntryTxType}
      />
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onOpenQuickEntry={() => openQuickEntry('smart')}
      />

      {/* Confirm Clear All Data Modal */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            className="w-full max-w-sm viora-card p-6 space-y-4 animate-fade-up"
            style={{ boxShadow: 'var(--shadow-modal)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--expense-soft)', color: 'var(--expense)' }}
              >
                <Trash2 size={18} />
              </div>
              <div>
                <h3 className="font-display text-base font-bold">Zerar todos os dados?</h3>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Essa ação vai apagar todas as suas movimentações, cartões, metas e investimentos cadastrados. Essa operação não pode ser desfeita.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer hover:bg-[var(--bg-muted)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAllData();
                  setConfirmClearOpen(false);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95"
                style={{ backgroundColor: 'var(--expense)' }}
              >
                Sim, zerar dados
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast with Undo */}
      {toast && (
        <div
          className="fixed bottom-20 lg:bottom-5 right-4 left-4 sm:left-auto sm:right-5 z-50 flex items-center justify-between sm:justify-start gap-3 px-4 py-3 rounded-2xl border text-xs font-medium animate-fade-up"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <span>{toast.text}</span>
          {toast.canUndo && (
            <button
              onClick={undoLastAction}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-secondary)' }}
            >
              <RotateCcw size={12} /> Desfazer
            </button>
          )}
          <button
            onClick={dismissToast}
            className="p-0.5 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={14} />
          </button>
        </div>
      )}
      <LegalModal
        open={legalOpen}
        tab={legalTab}
        onChangeTab={setLegalTab}
        onClose={() => setLegalOpen(false)}
      />

      <OpenFinanceModal
        open={openFinanceModalOpen}
        autoStart={openFinanceAutoSync}
        onClose={() => setOpenFinanceModalOpen(false)}
      />
      <OpenFinanceReviewModal />
      <OpenFinanceInvestmentConflictModal />
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <FinanceProvider>
        <VioraShell />
      </FinanceProvider>
    </AuthProvider>
  );
}

export default App;
