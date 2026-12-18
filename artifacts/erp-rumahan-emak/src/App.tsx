import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  getGetErpStateQueryKey, getGetFinanceReportQueryKey, useHealthCheck, useCreateIngredient,
  useCreateProduct, useGetErpState, useGetFinanceReport, useRecordPurchase,
  useRecordSale, useRecordStockCount, useSaveProductRecipe, useUpdateIngredient,
  useUpdateProduct, getListIngredientsQueryKey, useListIngredients,
  getListProductsQueryKey, useListProducts, getListSalesQueryKey, useListSales,
} from '@workspace/api-client-react';
import { setAuthTokenGetter } from '@workspace/api-client-react';
import type { ErpState, Ingredient, Product, RecipeItem } from '@workspace/api-client-react';
import {
  AlertCircle, ArrowDownLeft, ArrowRight, Boxes, CalendarDays, Check, ChevronDown,
  CirclePlus, ClipboardList, CookingPot, Download, FileText, Home, LogOut, Menu,
  KeyRound, LoaderCircle, Pencil, Plus, ReceiptText, ShoppingCart, Shield, Trash2,
  TrendingUp, UserRound, X,
} from 'lucide-react';
import { Modal } from './components/ui/modal';
import RecipeBuilder, { type RecipeDraftLine } from './components/RecipeBuilder';
import ChangePasswordModal from './components/ChangePasswordModal';
import PasswordInput from './components/PasswordInput';
import { productCostReview, reviewSale } from './lib/sale-review';
import UsersPage from './pages/UsersPage';
import { Link, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

const client = new QueryClient();
type UserRole = 'admin' | 'testing' | 'user';
type AppUser = { id: number; username: string; role: UserRole };
setAuthTokenGetter(() => null);
const navItems = [
  { href: '/overview', label: 'Overview', icon: Home, children: [{ href: '/', label: 'Dashboard' }] },
  { href: '/inventory', label: 'Inventory', icon: Boxes, children: [
    { href: '/stok/makanan', label: 'Stok bahan · Makanan' },
    { href: '/stok/parfum', label: 'Stok bahan · Parfum' },
    { href: '/produk/makanan', label: 'Produk & resep · Makanan' },
    { href: '/produk/parfum', label: 'Produk & resep · Parfum' },
    { href: '/prep', label: 'Produksi / Prep' },
  ] },
  { href: '/transactions', label: 'Transactions', icon: ReceiptText, children: [
    { href: '/belanja', label: 'Catat belanja' },
    { href: '/penjualan', label: 'Catat penjualan' },
    { href: '/opname', label: 'Stok opname' },
  ] },
  { href: '/reports', label: 'Reports', icon: FileText, children: [
    { href: '/laporan', label: 'Laporan keuangan' },
    { href: '/kontrol-fnb', label: 'Kontrol F&B' },
  ] },
  { href: '/management', label: 'Management', icon: Shield, children: [{ href: '/users', label: 'Pengguna & role' }], adminOnly: true },
];
const wibDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
const today = () => {
  const parts = Object.fromEntries(wibDateFormatter.formatToParts(new Date()).map(({type,value}) => [type,value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const moneyPerUnit = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 2 }).format(value);
const money = (n?: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n || 0);

const dateLabel = (d: string | Date) => {
  if (!d) return "";
  const day = d instanceof Date ? d.toISOString()?.slice(0, 10) : d?.slice?.(0, 10) ?? "";
  if (!day) return "";
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${day}T00:00:00`));
};

const errText = (e: unknown) => {
  const x = e as { data?: { error?: string; message?: string }; response?: { data?: { error?: string; message?: string } }; message?: string };
  return x?.data?.error || x?.data?.message || x?.response?.data?.error || x?.response?.data?.message || x?.message || 'Terjadi kendala. Silakan coba lagi.';
};
const STATE_COMPONENT_LABELS: Record<string, string> = {
  ingredients: 'bahan dan stok', products: 'produk', recipes: 'resep',
  purchase_headers: 'riwayat belanja', purchase_details: 'detail belanja',
  sale_headers: 'riwayat penjualan', sale_details: 'detail penjualan', today_finance: 'ringkasan hari ini',
};
const failedStateComponents = (e: unknown) => {
  const x = e as { data?: { failedComponents?: unknown }; response?: { data?: { failedComponents?: unknown } } };
  const components = x?.data?.failedComponents ?? x?.response?.data?.failedComponents;
  return Array.isArray(components) ? components.filter((item): item is string => typeof item === 'string') : [];
};
const authHeaders = () => ({ });

let unsavedChanges = false;
const setUnsavedChanges = (value: boolean) => { unsavedChanges = value; };
const confirmNavigation = () => !unsavedChanges || window.confirm('Perubahan belum disimpan. Jika pindah menu sekarang, isian yang belum disimpan akan hilang. Tetap keluar?');

function LoginPage({ onLogin, onSetup, setupAvailable, usernameInput, setUsernameInput, passwordInput, setPasswordInput, errorMsg, loginPending }: {
  onLogin: (e: React.FormEvent) => void;
  onSetup: (username: string, password: string, bootstrapToken: string) => void;
  setupAvailable: boolean;
  usernameInput: string;
  setUsernameInput: (val: string) => void;
  passwordInput: string;
  setPasswordInput: (val: string) => void;
  errorMsg: string;
  loginPending: boolean;
}) {
  const [setupMode, setSetupMode] = useState(false);
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  return (
    <div className="login-page">
      <div className="login-layout">
        <section className="login-card" aria-labelledby="login-title">
          <div className="login-brand-lockup">
            <span className="login-brand-mark"><img className="brand-logo-image" src="/kasapink-logo-final.svg" alt="Logo Kasapink" /></span>
            <span><strong>Kasapink</strong><small>CATATAN USAHA</small></span>
          </div>
          <div className="login-card-heading">
            <div>
              <h2 id="login-title">{setupMode ? 'Buat akun admin' : 'Masuk'}</h2>
            </div>
          </div>

        {setupMode ? <form className="login-form" onSubmit={(e) => { e.preventDefault(); onSetup(setupUsername, setupPassword, bootstrapToken); }}>
          <label className="login-field"><span>TOKEN SETUP</span><input className="login-input" value={bootstrapToken} onChange={(e) => setBootstrapToken(e.target.value)} placeholder="Masukkan token setup" autoComplete="off" required /></label>
          <label className="login-field"><span>USERNAME ADMIN</span><input className="login-input" value={setupUsername} onChange={(e) => setSetupUsername(e.target.value)} placeholder="Username admin" autoComplete="username" required /></label>
          <label className="login-field"><span>PASSWORD</span><PasswordInput className="login-input" value={setupPassword} onChange={(e) => setSetupPassword(e.target.value)} placeholder="Minimal 8 karakter" autoComplete="new-password" minLength={8} required /></label>
          {errorMsg && <p className="login-error" role="alert">{errorMsg}</p>}
          <button type="submit" className="login-submit">Buat admin pertama</button>
          <button type="button" className="text-button" onClick={() => setSetupMode(false)}>Kembali ke login</button>
        </form> : <form onSubmit={onLogin} className="login-form">
          <label className="login-field"><span>USERNAME</span>
            <input disabled={loginPending} type="text" value={usernameInput} onChange={(e) => setUsernameInput(e.target.value)} placeholder="Masukkan username" autoComplete="username" required className="login-input" />
          </label>
          <label className="login-field"><span>PASSWORD</span>
            <PasswordInput
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Masukkan password"
              autoComplete="current-password"
              disabled={loginPending}
              className="login-input"
              autoFocus
            />
          </label>
          {errorMsg && <p className="login-error" role="alert">{errorMsg}</p>}
          <button
            type="submit"
            disabled={loginPending}
            className="login-submit"
          >
            {loginPending ? <><LoaderCircle className="spin" size={17} /> Memeriksa…</> : 'Masuk'}
          </button>
          {setupAvailable && <button type="button" className="text-button" onClick={() => setSetupMode(true)}>Buat admin pertama</button>}
        </form>}

        </section>
        <section className="login-brand-panel" aria-label="Kasapink ERP">
          <img className="login-illustration" src="/kasapink-login-illustration-earthtone.webp" alt="Ilustrasi dashboard stok dan produk Kasapink ERP" />
        </section>
      </div>
    </div>
  );
}

function Shell({ children, connected, onLogout, user }: { children: React.ReactNode; connected: boolean; onLogout: () => void; user: AppUser }) {
  const [path] = useLocation();
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => { if (unsavedChanges) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, []);
  const [mobileNav, setMobileNav] = useState(false);
  const [expandedMenu, setExpandedMenu] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const visibleNavItems = useMemo(() => navItems.filter((item) => !('adminOnly' in item && item.adminOnly) || user.role === 'admin'), [user.role]);
  const active = visibleNavItems.flatMap((n) => n.children || [n]).find((n) => n.href === path);
  useEffect(() => {
    const activeGroup = visibleNavItems.find((item) => item.children?.some((child) => child.href === path));
    if (activeGroup) setExpandedMenu(activeGroup.href);
  }, [path, user.role, visibleNavItems]);
  useEffect(() => {
    if (!userMenuOpen) return;
    const closeMenu = (event: MouseEvent) => {
      if (!userMenuRef.current?.contains(event.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', closeMenu);
    return () => document.removeEventListener('mousedown', closeMenu);
  }, [userMenuOpen]);
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <Link href="/" className="brand-lockup" onClick={() => setMobileNav(false)}>
        <span className="brand-mark"><img className="brand-logo-image" src="/kasapink-logo-final.svg" alt="Logo Kasapink" /></span>
        <span><strong>Kasapink</strong><small>CATATAN USAHA</small></span>
      </Link>
      <div className="side-caption">MENU UTAMA</div>
      <nav className="side-nav">
        {visibleNavItems.map(({ href, label, icon: Icon, children }) => children ? <div className={`nav-group ${children.some((child) => child.href === path) ? 'nav-group-active' : ''}`} key={href}>
          <button type="button" className="nav-group-heading" aria-expanded={expandedMenu === href} aria-controls={`${href.slice(1)}-submenu`} onClick={() => setExpandedMenu((open) => open === href ? null : href)}>
            <Icon size={18} strokeWidth={1.8} /><span>{label}</span><ChevronDown className={`nav-group-chevron ${expandedMenu === href ? 'is-open' : ''}`} size={16} />
          </button>
          {expandedMenu === href && <div className="nav-submenu" id={`${href.slice(1)}-submenu`}>{children.map((child) => <Link key={child.href} href={child.href} onClick={(e) => { if (!confirmNavigation()) { e.preventDefault(); return; } setMobileNav(false); setUnsavedChanges(false); }} className={`nav-sub-link ${path === child.href ? 'is-active' : ''}`} data-testid={`link-nav-${child.href.replaceAll('/', '-')}`}>
            <span>{child.label}</span>{path === child.href && <span className="nav-current" />}
          </Link>)}</div>}
        </div> : <Link key={href} href={href} onClick={(e) => { if (!confirmNavigation()) { e.preventDefault(); return; } setMobileNav(false); setUnsavedChanges(false); }} className={`nav-link ${path === href ? 'is-active' : ''}`} data-testid={`link-nav-${href.replace('/', '') || 'dashboard'}`}>
          <Icon size={18} strokeWidth={1.8} /><span>{label}</span>{path === href && <span className="nav-current" />}
        </Link>)}
      </nav>
      <div className="sidebar-note"><span className="note-dot" /><div><b>Kasapink ERP</b><small>Catat rapi, hati lebih tenang.</small></div></div>
      <div className="side-footer">Created by<br />Leoneshenkad</div>
    </aside>
    {mobileNav && <button className="scrim" aria-label="Tutup menu" onClick={() => setMobileNav(false)} />}
    <main className="main-area">
      <header className="topbar">
        <button className="mobile-menu" onClick={() => setMobileNav(!mobileNav)} aria-label="Buka menu"><Menu size={20} /></button>
        <div className="crumb">Usaha <span>/</span> <b>{active?.label || 'Halaman'}</b></div>
        <div className="topbar-meta">
          <span className={`connection ${connected ? '' : 'connection-off'}`}><i />{connected ? 'Tersambung' : 'Menghubungkan'}</span>
          <div className="top-date"><CalendarDays size={15} /> {new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</div>

          <div className="user-menu" ref={userMenuRef}>
            <button type="button" className="user-menu-trigger" aria-label={`Menu akun ${user.username}`} aria-haspopup="menu" aria-expanded={userMenuOpen} onClick={() => setUserMenuOpen((open) => !open)}>
              <span className="user-avatar"><UserRound size={15} /></span>
              <span className="user-menu-copy"><b>{user.username}</b><small>{user.role === 'admin' ? 'Administrator' : 'Testing'}</small></span>
              <ChevronDown className={userMenuOpen ? 'is-open' : ''} size={15} />
            </button>
            {userMenuOpen && <div className="user-menu-dropdown" role="menu">
              <button type="button" role="menuitem" onClick={() => { setUserMenuOpen(false); setShowChangePassword(true); }}><KeyRound size={15} /><span><b>Ganti password</b><small>Perbarui keamanan akun</small></span></button>
              <button type="button" role="menuitem" className="danger" onClick={() => { setUserMenuOpen(false); setShowLogoutConfirm(true); }}><LogOut size={15} /><span><b>Keluar</b><small>Akhiri semua sesi akun</small></span></button>
            </div>}
          </div>
        </div>
      </header>
      <div className={`page-content ${user.role === 'testing' ? 'testing-readonly' : ''}`}>
        {user.role === 'testing' && <div className="readonly-notice"><Shield size={16} /> Akun testing hanya dapat melihat data.</div>}
        {children}
      </div>
    </main>
    {showChangePassword && <ChangePasswordModal onClose={() => setShowChangePassword(false)} />}
    {showLogoutConfirm && <div className="modal-backdrop" role="presentation"><div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="logout-title">
      <span className="confirm-icon"><LogOut size={21} /></span>
      <div><span className="eyebrow">KONFIRMASI AKUN</span><h2 id="logout-title">Keluar dari Kasapink?</h2><p>Semua sesi aktif akun <b>{user.username}</b> akan diakhiri. Anda perlu login kembali untuk masuk.</p></div>
      <div className="confirm-actions"><Button variant="quiet" onClick={() => setShowLogoutConfirm(false)}>Batal</Button><button type="button" className="button button-danger" onClick={() => { setShowLogoutConfirm(false); onLogout(); }}><LogOut size={15} /> Ya, keluar</button></div>
    </div></div>}
  </div>;
}

function PageHeading({ kicker, title, note, action }: { kicker: string; title: string; note: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{kicker}</div><h1>{title}</h1><p>{note}</p></div>{action && <div className="heading-action">{action}</div>}</div>;
}
function Card({ children, className = '', ...props }: React.ComponentProps<'section'>) { return <section className={`card ${className}`} {...props}>{children}</section>; }
function LoadingPanel() { return <div className="loading-grid"><div className="skeleton big" /><div className="skeleton" /><div className="skeleton" /></div>; }
function FnbLoadingPanel() { return <div className="grid gap-3" aria-label="Memuat kontrol F&B"><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-xl border border-stone-200 bg-white p-4"><div className="h-2 w-20 rounded bg-stone-200" /><div className="mt-5 h-6 w-28 rounded bg-stone-100" /></div>)}</div><div className="grid gap-3 lg:grid-cols-[1.2fr_.8fr]"><div className="h-52 animate-pulse rounded-xl border border-stone-200 bg-white" /><div className="h-52 animate-pulse rounded-xl border border-stone-200 bg-white" /></div></div>; }
function ErrorPanel({ message, retry }: { message: string; retry: () => void }) { return <div className="error-panel"><AlertCircle size={22} /><div><b>Data belum dapat dimuat</b><p>{message}</p><button className="text-button" onClick={retry}>Coba muat kembali</button></div></div>; }
function StateErrorPanel({ error, retry }: { error: unknown; retry: () => void }) {
  const failed = failedStateComponents(error);
  return <div className="error-panel"><AlertCircle size={22} /><div><b>Data ERP gagal dimuat</b><p>{errText(error)}</p>{failed.length > 0 && <p>Komponen gagal: {failed.map((item) => STATE_COMPONENT_LABELS[item] || item).join(', ')}.</p>}<button className="text-button" onClick={retry}>Coba muat kembali</button></div></div>;
}
function StaleStatePanel({ error, generatedAt, retry }: { error: unknown; generatedAt: string; retry: () => void }) {
  const failed = failedStateComponents(error);
  return <div className="warning-panel stale-state-panel" role="status"><AlertCircle size={19} /><div><b>Menampilkan data terakhir</b><p>Pembaruan gagal. Data di layar dibuat {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(generatedAt))}.</p>{failed.length > 0 && <p>Komponen gagal: {failed.map((item) => STATE_COMPONENT_LABELS[item] || item).join(', ')}.</p>}<button className="text-button" onClick={retry}>Coba perbarui lagi</button></div></div>;
}
function Empty({ title, text }: { title: string; text: string }) { return <div className="empty-state"><span className="empty-icon"><Boxes size={20} /></span><b>{title}</b><p>{text}</p></div>; }
function Button({ children, onClick, variant = 'primary', type = 'button', disabled = false }: { children: React.ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'quiet'; type?: 'button' | 'submit'; disabled?: boolean }) {
  return <button type={type} onClick={onClick} disabled={disabled} className={`button button-${variant}`} data-testid="button-action">{children}</button>;
}
function PaginationControls({ page, totalItems, pageSize, onPageChange, label = 'data' }: { page: number; totalItems: number; pageSize: number; onPageChange: (page: number) => void; label?: string }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const start = totalItems ? (page - 1) * pageSize + 1 : 0;
  const end = Math.min(page * pageSize, totalItems);
  return <div className="pagination-bar"><span>Menampilkan {start}–{end} dari {totalItems} {label}</span><div><button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Halaman sebelumnya">‹</button><span>Halaman <b>{page}</b> / {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label="Halaman berikutnya">›</button></div></div>;
}
export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) { return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
export function FieldInput(props: React.InputHTMLAttributes<HTMLInputElement>) { return <input className="input" {...props} />; }
function FieldSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) { return <select className="input select" {...props} />; }
export function FormError({ text }: { text: string }) { return text ? <div className="form-error"><AlertCircle size={16} />{text}</div> : null; }
export { Modal };
function useRefresh() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: getGetErpStateQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetFinanceReportQueryKey() });
    void qc.invalidateQueries({ queryKey: getListIngredientsQueryKey() });
    void qc.invalidateQueries({ queryKey: getListProductsQueryKey() });
    void qc.invalidateQueries({ queryKey: getListSalesQueryKey() });
    void qc.invalidateQueries({ queryKey: prepReviewQueryKey });
  };
}

function Dashboard({ state, error, retry }: { state?: ErpState; error?: string; retry: () => void }) {
  const chartParams = useMemo(() => ({ startDate: `${today().slice(0, 7)}-01`, endDate: today() }), []);
  const chartQuery = useGetFinanceReport(chartParams);
  const chartData = (chartQuery.data?.days || []).map((day) => ({ label: day.date.slice(5), sales: Number(day.revenue), purchases: Number(day.purchases) }));
  const chartMax = Math.max(1, ...chartData.flatMap((day) => [day.sales, day.purchases]));
  const chartPoint = (value: number, index: number) => {
    const x = chartData.length <= 1 ? 360 : 42 + (index / (chartData.length - 1)) * 636;
    const y = 170 - (value / chartMax) * 142;
    return `${x},${y}`;
  };
  const salesPoints = chartData.map((day, index) => chartPoint(day.sales, index)).join(' ');
  const purchasePoints = chartData.map((day, index) => chartPoint(day.purchases, index)).join(' ');
  if (!state) return error ? <ErrorPanel message={error} retry={retry} /> : <LoadingPanel />;

  const todayData = state.today || { date: today(), revenue: 0, costOfGoodsSold: 0, purchases: 0, grossProfit: 0 };
  const todayCostUnverified = Number((todayData as {unverifiedCostLines?:number}).unverifiedCostLines ?? 0) > 0;
  const low = (state.ingredients || []).filter((i) => i.active !== false && i.stock <= i.minStock);
  const recentSales = state.recentSales || [];
  const recentPurchases = state.recentPurchases || [];

  const recent = [
    ...recentSales.map((x) => ({ id: `j-${x.id}`, date: x.date, title: 'Penjualan', detail: `${(x.items || []).length} jenis produk`, amount: x.totalRevenue, kind: 'sale' })),
    ...recentPurchases.map((x) => ({ id: `b-${x.id}`, date: x.date, title: 'Belanja bahan', detail: x.supplierType, amount: x.totalCost, kind: 'buy' })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  return <>
    <PageHeading kicker="WORKSPACE OVERVIEW" title="Dashboard" note="Pantau penjualan, stok, dan aktivitas usaha dari satu ruang kerja." action={<span className="date-chip"><CalendarDays size={16} />{dateLabel(todayData.date || today())}</span>} />
    <div className="metric-grid">
      <Card className="metric-card metric-feature"><span className="metric-label">TOTAL SALES</span><strong>{money(todayData.revenue)}</strong><span className="metric-foot"><TrendingUp size={14} /> Hari ini</span><div className="metric-side-icon"><ReceiptText size={18} /></div></Card>
      <Card className="metric-card"><span className="metric-label">GROSS PROFIT</span><strong>{todayCostUnverified ? 'Belum valid' : money(todayData.grossProfit)}</strong><span className="metric-foot">{todayCostUnverified ? 'Ada HPP lama yang belum terverifikasi' : 'Setelah biaya bahan terjual'}</span><div className="metric-side-icon"><TrendingUp size={18} /></div></Card>
      <Card className="metric-card"><span className="metric-label">PURCHASES</span><strong>{money(todayData.purchases)}</strong><span className="metric-foot">Belanja bahan hari ini</span><div className="metric-side-icon peach"><ShoppingCart size={18} /></div></Card>
      <Card className="metric-card"><span className="metric-label">LOW STOCK</span><strong>{low.length}</strong><span className="metric-foot">Item perlu dicek</span><div className="metric-side-icon alert"><Boxes size={18} /></div></Card>
    </div>
    <Card className="dashboard-chart-card">
      <div className="card-heading dashboard-chart-heading"><div><span className="eyebrow">PERFORMANCE</span><h2>Sales overview</h2></div><span className="period-chip">This month</span></div>
      <div className="dashboard-chart-legend"><span><i className="legend-dot sales" />Sales</span><span><i className="legend-dot purchases" />Purchases</span></div>
      <div className="dashboard-chart" aria-label="Grafik penjualan dan belanja bulanan">
        {chartData.length ? <svg className="sales-chart-svg" viewBox="0 0 720 205" role="img" aria-label="Grafik penjualan dan belanja bulanan">
          <defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8E977D" stopOpacity=".65" /><stop offset="100%" stopColor="#8E977D" stopOpacity=".08" /></linearGradient></defs>
          {[28, 75, 122, 170].map((y) => <line key={y} x1="42" x2="678" y1={y} y2={y} stroke="#8E977D" strokeOpacity=".45" />)}
          <polygon points={`42,170 ${salesPoints} 678,170`} fill="url(#salesFill)" />
          <polyline points={salesPoints} fill="none" stroke="#8E977D" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          <polyline points={purchasePoints} fill="none" stroke="#fdcee0" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {chartData.map((day, index) => <text key={day.label} x={chartData.length <= 1 ? 360 : 42 + (index / (chartData.length - 1)) * 636} y="198" textAnchor="middle" fill="#613248" fontSize="10">{day.label}</text>)}
          <text x="4" y="31" fill="#613248" fontSize="10">{chartMax >= 1000 ? `${Math.round(chartMax / 1000)}k` : chartMax}</text><text x="14" y="174" fill="#613248" fontSize="10">0</text>
        </svg> : <Empty title="Belum ada data grafik" text="Penjualan dan belanja akan membentuk grafik setelah ada transaksi." />}
      </div>
    </Card>
    <div className="dashboard-bottom">
      <Card className="table-card"><div className="card-heading"><div><span className="eyebrow">OVERVIEW</span><h2>Stock overview</h2></div><Link href="/stok" className="inline-link">View products <ArrowRight size={15} /></Link></div>
        {low.length ? <div className="stock-list">{low.slice(0, 5).map((i) => <div className="stock-row" key={i.id}><span className="ingredient-token">{i.name.slice(0, 1).toUpperCase()}</span><span className="stock-name"><b>{i.name}</b><small>Minimum {i.minStock} {i.unit}</small></span><span className="stock-value">{i.stock} <small>{i.unit}</small></span><span className="status-pill status-low">Menipis</span></div>)}</div> : <Empty title="Stok aman" text="Belum ada bahan yang perlu segera dibeli." />}
      </Card>
      <Card className="table-card"><div className="card-heading"><div><span className="eyebrow">ACTIVITY</span><h2>Recent activity</h2></div><Link href="/laporan" className="inline-link">View reports <ArrowRight size={15} /></Link></div>
        {recent.length ? <div className="activity-list">{recent.map((r) => <div className="activity-row" key={r.id}><span className={`activity-icon ${r.kind}`} >{r.kind === 'sale' ? <ArrowDownLeft size={16} /> : <ShoppingCart size={16} />}</span><div className="activity-name"><b>{r.title}</b><small>{dateLabel(r.date)} · {r.detail}</small></div><strong className={r.kind === 'sale' ? 'positive' : ''}>{money(r.amount)}</strong></div>)}</div> : <Empty title="Belum ada transaksi" text="Belanja dan penjualan yang dicatat akan tampil di sini." />}
      </Card>
    </div>
  </>;
}

const STOCK_CATEGORIES: Record<'Makanan' | 'Parfum', string[]> = {
  Makanan: ['Bahan Pokok', 'Bumbu & Rempah', 'Protein', 'Sayuran', 'Buah', 'Dairy & Olahan Susu', 'Bahan Minuman', 'Bahan Pelengkap', 'Kemasan', 'Lainnya'],
  Parfum: ['Bibit / Fragrance Oil', 'Alcohol & Solvent', 'Fixative & Additive', 'Pewarna', 'Kemasan Parfum', 'Aksesoris', 'Lainnya'],
};

const RECIPE_UNIT_GROUPS: Record<string, { group: string; factor: number }> = {
  gram: { group: 'weight', factor: 1 }, kg: { group: 'weight', factor: 1000 },
  ml: { group: 'volume', factor: 1 }, liter: { group: 'volume', factor: 1000 },

};
const recipeUnitFactor = (recipeUnit: string, stockUnit: string) => {
  if (recipeUnit === stockUnit) return 1;
  const a = RECIPE_UNIT_GROUPS[recipeUnit], b = RECIPE_UNIT_GROUPS[stockUnit];
  return a && b && a.group === b.group ? a.factor / b.factor : 1;
};
const recipeUnitsFor = (stockUnit: string) => {
  const group = RECIPE_UNIT_GROUPS[stockUnit]?.group;
  return group
    ? Object.keys(RECIPE_UNIT_GROUPS).filter((unit) => RECIPE_UNIT_GROUPS[unit].group === group)
    : [stockUnit];
};

const STOCK_UNITS: Record<'Makanan' | 'Parfum', string[]> = {
  Makanan: ['kg', 'gram', 'liter', 'ml', 'butir', 'pcs', 'ekor', 'potong', 'ikat', 'pack', 'box'],
  Parfum: ['ml', 'liter', 'gram', 'kg', 'botol', 'pcs', 'pack'],
};

const normalizeIngredientName = (value: string) => value
  .replace(/\s+/g, ' ')
  .toLocaleLowerCase('id-ID')
  .replace(/(^|[\s/(-])(\p{L})/gu, (_match, prefix: string, letter: string) => `${prefix}${letter.toLocaleUpperCase('id-ID')}`);

type PriceTrend = { ingredientId: number; ingredientName: string; unit: string; latestPrice: number | null; previousPrice: number | null; changeAmount: number | null; changePercent: number | null; history: Array<{ date: string; supplierType: string; quantity: number; totalCost: number; unitCost: number }> };

function StockPage({ ingredients = [], stockType = 'Makanan', readOnly = false }: { ingredients?: Ingredient[]; stockType?: 'Makanan' | 'Parfum'; readOnly?: boolean }) {
  const pageSize = 10;
  const [modal, setModal] = useState<Ingredient | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low'>('all');
  const [page, setPage] = useState(1);
  const create = useCreateIngredient(), update = useUpdateIngredient(), refresh = useRefresh();
  const [error, setError] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formUnit, setFormUnit] = useState('');
  const [formName, setFormName] = useState('');
  const [formDirty, setFormDirty] = useState(false);
  const [priceTrends, setPriceTrends] = useState<PriceTrend[]>([]);
  const ingredientQuery = useListIngredients({
    stockType,
    search: search.trim() || undefined,
    lowStock: stockFilter === 'low' || undefined,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  useEffect(() => {
    let active = true;
    fetch('/api/erp/price-trends', { headers: authHeaders(), cache: 'no-store' })
      .then((response) => response.ok ? response.json() : [])
      .then((data: PriceTrend[]) => { if (active && Array.isArray(data)) setPriceTrends(data); })
      .catch(() => { if (active) setPriceTrends([]); });
    return () => { active = false; };
  }, []);
  const pagedIngredients = ingredientQuery.data?.items ?? ingredients.filter((x) => x.active !== false && x.stockType === stockType);
  const totalItems = ingredientQuery.data?.pagination.total ?? pagedIngredients.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const unitLocked = modal !== null && modal !== 'new' && Boolean((modal as Ingredient & { unitLocked?: boolean }).unitLocked);
  useEffect(() => { setPage(1); }, [search, stockFilter, stockType]);
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);

  const openModal = (value: Ingredient | 'new') => {
    setError('');
    setFormDirty(false);
    setUnsavedChanges(false);
    setModal(value);
    setFormName(value === 'new' ? '' : value.name);
    setFormCategory(value === 'new' ? '' : value.category);
    setFormUnit(value === 'new' ? '' : value.unit);
  };

  const closeStockModal = () => {
    if (create.isPending || update.isPending) return;
    if (formDirty && !window.confirm('Perubahan belum disimpan. Yakin ingin menutup form? Isian yang belum disimpan akan hilang.')) return;
    setModal(null);
    setFormDirty(false);
    setUnsavedChanges(false);
  };

  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    const name = normalizeIngredientName(String(f.get('name')).trim()), category = String(f.get('category')), unit = String(f.get('unit'));
    const stockTypeValue = stockType;
    const minStock = Number(f.get('minStock')), stock = Number(f.get('stock'));
    const openingUnitCost = Number(f.get('openingUnitCost'));
    const success = () => { refresh(); setModal(null); setError(''); setFormDirty(false); setUnsavedChanges(false); };
    if (modal === 'new') create.mutate({ data: { name, category, stockType: stockTypeValue, unit, stock, minStock, openingUnitCost } }, { onSuccess: success, onError: (e) => setError(errText(e)) });
    else if (modal) update.mutate({ ingredientId: modal.id, data: { name, category, stockType: stockTypeValue, unit, minStock } }, { onSuccess: success, onError: (e) => setError(errText(e)) });
  };

  const handleDelete = async (id: number, name: string) => {
    if (confirm(`Arsipkan bahan "${name}"? Hanya bisa jika stok nol dan tidak dipakai dalam resep. Histori transaksi tetap disimpan.`)) {
      try {
        const res = await fetch(`/api/ingredients/${id}`, { method: 'DELETE', headers: authHeaders() });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Gagal menghapus bahan');
        }
        refresh();
      } catch (err: unknown) {
        alert(errText(err));
      }
    }
  };

  return <>
    <PageHeading kicker={`STOK ${stockType.toUpperCase()}`} title="Stok Bahan" note={`Pantau persediaan dan biaya bahan ${stockType.toLowerCase()}.`} action={<Button onClick={() => openModal('new')}><Plus size={17} /> Tambah bahan</Button>} />
    <Card className="table-card"><div className="table-toolbar"><div className="table-toolbar-main"><div className="search-wrap"><span className="search-mark">⌕</span><input aria-label="Cari bahan" data-testid="input-search-ingredients" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Cari nama atau kategori..." /></div><button type="button" className={`filter-chip ${stockFilter === 'low' ? 'is-active' : ''}`} aria-pressed={stockFilter === 'low'} onClick={() => { setStockFilter((value) => value === 'low' ? 'all' : 'low'); setPage(1); }}><AlertCircle size={14} /> Stok menipis</button></div><span className="result-count">{totalItems} bahan</span></div>
      {ingredientQuery.isError ? <ErrorPanel message={errText(ingredientQuery.error)} retry={() => void ingredientQuery.refetch()} /> : pagedIngredients.length ? <><div className="table-scroll"><table><thead><tr><th>BAHAN</th><th>KATEGORI</th><th>STOK SAAT INI</th><th>BATAS MINIMUM</th><th>HARGA TERAKHIR / SATUAN</th><th>TREN PEMBELIAN</th><th /></tr></thead><tbody>{pagedIngredients.map((i) => <tr key={i.id} data-testid={`row-ingredient-${i.id}`}><td><div className="table-name"><span className="ingredient-token">{i.name.slice(0, 1).toUpperCase()}</span><b>{i.name}</b></div></td><td>{i.category}</td><td><b>{i.stock}</b> <span className="muted">{i.unit}</span></td><td>{i.minStock} <span className="muted">{i.unit}</span></td><td>{i.lastPrice > 0 ? `${moneyPerUnit(i.lastPrice)} / ${i.unit}` : <span className="muted">Belum ada harga positif</span>}</td><td>{(() => { const trend = priceTrends.find((item) => item.ingredientId === i.id); if (!trend || trend.changePercent === null) return <span className="muted">Belum cukup data</span>; const up = trend.changePercent > 0; const down = trend.changePercent < 0; return <span className={`status-pill ${up ? 'status-low' : down ? 'status-ok' : ''}`}>{up ? '↑ Naik' : down ? '↓ Turun' : '→ Tetap'} {Math.abs(trend.changePercent).toLocaleString('id-ID')}%<small style={{ display: 'block' }}>{money(trend.previousPrice ?? 0)} → {money(trend.latestPrice ?? 0)}</small></span>; })()}</td><td><span className={`status-pill ${i.stock <= i.minStock ? 'status-low' : 'status-ok'}`}>{i.stock <= i.minStock ? 'Menipis' : 'Aman'}</span>{!readOnly && <><button className="icon-button tiny" aria-label={`Ubah ${i.name}`} onClick={() => openModal(i)}><Pencil size={15} /></button><button className="icon-button tiny" aria-label={`Arsipkan ${i.name}`} onClick={() => handleDelete(i.id, i.name)} style={{ marginLeft: '6px', color: '#613248' }}><Trash2 size={15} /></button></>}</td></tr>)}</tbody></table></div><PaginationControls page={page} totalItems={totalItems} pageSize={pageSize} onPageChange={setPage} label="bahan" /></> : <Empty title="Bahan belum ditemukan" text={search || stockFilter === 'low' ? 'Coba pencarian lain atau tampilkan semua stok.' : 'Tambahkan bahan pertama untuk mulai mengelola stok.'} />}
    </Card>
    {modal && <Modal title={modal === 'new' ? 'Tambah bahan baru' : 'Ubah data bahan'} onClose={closeStockModal} dirty={formDirty} busy={create.isPending || update.isPending}><form className="form-stack" onInput={() => { setFormDirty(true); setUnsavedChanges(true); }} onChange={() => { setFormDirty(true); setUnsavedChanges(true); }} onSubmit={save}>
      <Field label="Nama bahan"><FieldInput disabled={readOnly} name="name" required value={formName} placeholder="Contoh: Tepung Terigu" onChange={(e) => setFormName(normalizeIngredientName(e.target.value))} /><small className="form-hint">Huruf awal setiap kata dibuat kapital otomatis.</small></Field>
      <Field label="Kategori"><FieldSelect disabled={readOnly} name="category" value={formCategory} onChange={(e) => setFormCategory(e.target.value)} required><option value="" disabled>Pilih kategori</option>{(STOCK_CATEGORIES[stockType] || []).map((category) => <option key={category} value={category}>{category}</option>)}{formCategory && !STOCK_CATEGORIES[stockType]?.includes(formCategory) && <option value={formCategory}>{formCategory} (kategori lama)</option>}</FieldSelect></Field>
      <Field label="Satuan">{unitLocked && <input type="hidden" name="unit" value={formUnit} />}<FieldSelect disabled={readOnly || unitLocked} name={unitLocked ? undefined : 'unit'} value={formUnit} onChange={(e) => setFormUnit(e.target.value)} required><option value="" disabled>Pilih satuan</option>{(STOCK_UNITS[stockType] || []).map((unit) => <option key={unit} value={unit}>{unit}</option>)}{formUnit && !STOCK_UNITS[stockType]?.includes(formUnit) && <option value={formUnit}>{formUnit} (satuan lama)</option>}</FieldSelect>{unitLocked && <small className="form-hint">Satuan dikunci karena bahan sudah memiliki stok, transaksi, atau dipakai dalam resep.</small>}</Field>
      {modal === 'new' && <Field label="Stok awal"><FieldInput disabled={readOnly} name="stock" type="number" min="0" step="any" defaultValue="" placeholder="Masukkan jumlah stok" required /></Field>}
      {modal === 'new' && <Field label="Biaya per satuan stok awal"><FieldInput disabled={readOnly} name="openingUnitCost" type="number" min="0" step="any" defaultValue="" placeholder="Masukkan biaya per satuan" required /><small className="form-hint">Isi biaya untuk satu satuan stok yang dipilih, bukan total nota. Isi 0 hanya jika tidak ada biaya.</small></Field>}
      <Field label="Batas minimum"><FieldInput disabled={readOnly} name="minStock" type="number" min="0" step="any" defaultValue={modal === 'new' ? '' : modal.minStock} placeholder="Masukkan batas minimum" required /></Field>
      <FormError text={error} /><div className="form-actions"><Button variant="quiet" onClick={closeStockModal}>Batal</Button><Button type="submit" disabled={readOnly || create.isPending || update.isPending}>{create.isPending || update.isPending ? 'Menyimpan…' : 'Simpan bahan'}</Button></div>
    </form></Modal>}
  </>;
}

function ProductPage({ state, businessType = 'Makanan', readOnly = false }: { state: ErpState; businessType?: 'Makanan' | 'Parfum'; readOnly?: boolean }) {
  const productPageSize = 12;
  const [productSearch, setProductSearch] = useState('');
  const [productPage, setProductPage] = useState(1);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [recipeProduct, setRecipeProduct] = useState<Product | null>(null);
  const [adjustingStock,setAdjustingStock] = useState<Product|null>(null);
  const [adjustingError,setAdjustingError] = useState('');
  const [adjustingBusy,setAdjustingBusy] = useState(false);
  const adjustmentLock = useRef(false);
  const [productRecipeDraft, setProductRecipeDraft] = useState<RecipeDraftLine[]>([]);
  const [recipeDirty, setRecipeDirty] = useState(false);
  const [needsRecipe, setNeedsRecipe] = useState(true);
  const [autoRecipe, setAutoRecipe] = useState(false);
  const [error, setError] = useState('');
  const [productFormDirty, setProductFormDirty] = useState(false);
  const prepQuery = usePreparationReview();
  const prepData = prepQuery.data ?? [];
  const create = useCreateProduct(), update = useUpdateProduct(), saveRecipe = useSaveProductRecipe(), refresh = useRefresh();
  const productQuery = useListProducts({ businessType, search: productSearch.trim() || undefined, limit: productPageSize, offset: (productPage - 1) * productPageSize });
  const safeProducts = state.products || [];
  const visibleProducts = productQuery.data?.items ?? safeProducts.filter((product) => product.businessType === businessType);
  const productTotal = productQuery.data?.pagination.total ?? visibleProducts.length;
  const productTotalPages = Math.max(1, Math.ceil(productTotal / productPageSize));
  const safeRecipes = state.recipes || [];
  const safeIngredients = state.ingredients || [];
  const macroIngredients = safeIngredients.filter((ingredient) => ingredient.active !== false && ingredient.stockType === businessType && !/mikro|operasional/i.test(ingredient.category));
  useEffect(() => {
    if (recipeProduct) setUnsavedChanges(recipeDirty);
    return () => { if (recipeProduct) setUnsavedChanges(false); };
  }, [recipeProduct, recipeDirty]);
  const closeRecipe = () => {
    if (saveRecipe.isPending) return;
    if (recipeDirty && !window.confirm('Perubahan resep belum disimpan. Tetap keluar?')) return;
    setRecipeProduct(null); setRecipeDirty(false); setUnsavedChanges(false);
  };
  useEffect(() => { setProductPage(1); }, [businessType, productSearch]);
  useEffect(() => { if (productPage > productTotalPages) setProductPage(productTotalPages); }, [productPage, productTotalPages]);

  const openNewProduct = () => {
    setError('');
    setProductFormDirty(false);
    setUnsavedChanges(false);
    setNeedsRecipe(true);
    setAutoRecipe(false);
    setEditing('new');
  };
  const openEditProduct = (product: Product) => {
    setError('');
    setProductFormDirty(false);
    setUnsavedChanges(false);
    setNeedsRecipe(product.needsRecipe);
    setAutoRecipe(false);
    setEditing(product);
  };
  const closeProductForm = () => {
    if (create.isPending || update.isPending) return;
    if (productFormDirty && !window.confirm('Perubahan belum disimpan. Yakin ingin menutup form? Isian yang belum disimpan akan hilang.')) return;
    setEditing(null);
    setAutoRecipe(false);
    setProductFormDirty(false);
    setUnsavedChanges(false);
  };
  const submitProduct = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name=String(f.get('name')).trim(), sellingPrice=Number(f.get('sellingPrice')), averageCost=needsRecipe ? 0 : Number(f.get('averageCost'));
    const success = () => { refresh(); setEditing(null); setError(''); setAutoRecipe(false); setProductFormDirty(false); setUnsavedChanges(false); };
    if (editing === 'new') create.mutate({ data: {name,sellingPrice,businessType,needsRecipe,averageCost,stock:needsRecipe?0:Number(f.get('stock')||0), ...(autoRecipe ? {autoRecipeIngredientId:Number(f.get('autoRecipeIngredientId'))} : {})} }, { onSuccess: success, onError: (x) => setError(errText(x)) });
    else if (editing) {
      const patch = {...(name!==editing.name?{name}:{}), ...(sellingPrice!==editing.sellingPrice?{sellingPrice}:{}),
        ...(needsRecipe!==editing.needsRecipe?{needsRecipe}:{}),
        ...(!needsRecipe && averageCost!==editing.averageCost?{averageCost}:{})};
      if(!Object.keys(patch).length){success();return;}
      update.mutate({ productId:editing.id, data:patch }, { onSuccess:success, onError: (x) => setError(errText(x)) });
    }
  };
  const submitAdjustment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(readOnly||!adjustingStock||adjustmentLock.current)return;
    const f=new FormData(event.currentTarget), stockText=String(f.get('countedStock')??'').trim();
    if(!stockText)return;
    adjustmentLock.current=true;setAdjustingBusy(true);setAdjustingError('');
    try {
      const r=await fetch(`/api/erp/products/${adjustingStock.id}/stock-adjustments`,{method:'POST',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({
        expectedStock:adjustingStock.stock,countedStock:Number(stockText),reason:String(f.get('reason')??'')
      })});
      if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Gagal mengoreksi stok.');}
      refresh();setAdjustingStock(null);
    }catch(e){setAdjustingError(errText(e));refresh();}
    finally{adjustmentLock.current=false;setAdjustingBusy(false);}
  };
  const saveRecipeForm = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (!recipeProduct) return;
    if (saveRecipe.isPending || readOnly) return;
    const items = productRecipeDraft;
    saveRecipe.mutate({ productId: recipeProduct.id, data: { items } }, { onSuccess: () => { refresh(); setRecipeProduct(null); setRecipeDirty(false); setUnsavedChanges(false); setError(''); }, onError: (x) => setError(errText(x)) });
  };
  const handleDeleteProduct = async (id: number, name: string) => {
    if (confirm(`Yakin ingin menghapus produk "${name}"?`)) {
      try {
        const res = await fetch(`/api/products/${id}`, { method: 'DELETE', headers: authHeaders() });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Gagal menghapus produk');
        }
        refresh();
      } catch (err: unknown) {
        alert(errText(err));
      }
    }
  };

  return <>
    <PageHeading kicker={`PRODUK ${businessType.toUpperCase()}`} title="Produk & Resep" note="Pilih barang jadi yang stoknya dijual langsung, atau produk olahan yang memakai bahan utama." action={<Button onClick={openNewProduct}><Plus size={17} /> Tambah produk</Button>} />
    <Card className="table-card product-filter-card"><div className="table-toolbar"><div className="table-toolbar-main"><div className="search-wrap"><span className="search-mark">⌕</span><input aria-label="Cari produk" value={productSearch} onChange={(e) => { setProductSearch(e.target.value); setProductPage(1); }} placeholder="Cari nama produk..." /></div></div><span className="result-count">{productTotal} produk</span></div></Card>
    {productQuery.isError ? <ErrorPanel message={errText(productQuery.error)} retry={() => void productQuery.refetch()} /> : !visibleProducts.length ? <Card><Empty title={`Belum ada produk ${businessType.toLowerCase()}`} text={productSearch ? 'Coba kata kunci lain.' : 'Tambahkan produk di submenu ini untuk mulai mencatat penjualan.'} /></Card> :
      <><div className="product-list">{visibleProducts.map((p) => {
        const items = safeRecipes.filter((r) => r.productId === p.id);
        const macroItems = items.filter((item) => {
          const ingredient = safeIngredients.find((x) => x.id === item.ingredientId);
          return ingredient && !/mikro|operasional/i.test(ingredient.category);
        });
        const recipeCost = macroItems.reduce((sum, item) => {
          const ingredient = safeIngredients.find((x) => x.id === item.ingredientId);
          return sum + item.qtyRequired * recipeUnitFactor(item.recipeUnit, ingredient?.unit ?? item.recipeUnit) * (ingredient?.averageCost ?? 0);
        }, 0);
        const prepCost = prepData.flatMap((prep) => prep.products.filter((line) => line.productId === p.id).map((line) => line.qtyRequired * recipeUnitFactor(line.recipeUnit, prep.unit) * prep.averageCost)).reduce((sum, value) => sum + value, 0);
        const costReview = productCostReview(p, safeIngredients, safeRecipes, prepQuery.data ?? null);
        const unitCost = p.needsRecipe ? recipeCost + prepCost : p.averageCost;
        const estimatedGrossProfit = p.sellingPrice - unitCost;
        const marginPercent = p.sellingPrice > 0 ? (estimatedGrossProfit / p.sellingPrice) * 100 : 0;
        return <Card className="product-card" key={p.id}>
          <div className="product-top"><span className="product-illustration"><CookingPot size={21} /></span><div style={{ display: 'flex', gap: '4px' }}>{!readOnly && <><button className="icon-button" aria-label={`Ubah ${p.name}`} onClick={() => openEditProduct(p)}><Pencil size={16} /></button><button className="icon-button" aria-label={`Hapus ${p.name}`} onClick={() => handleDeleteProduct(p.id, p.name)} style={{ color: '#613248' }}><Trash2 size={16} /></button></>}</div></div>
          <h2>{p.name}</h2>
          <span className="status-pill status-ok">{p.needsRecipe ? 'Produk olahan' : 'Produk jadi'}</span>
          <div className="product-price">{money(p.sellingPrice)} <small>/ unit</small></div>
          <div className="product-economics">
            {costReview.issues.length
              ? <><b>HPP belum siap</b><small>{costReview.issues.join(' ')} Margin belum ditampilkan. Cocokkan resep dan takaran dengan resep standar.</small></>
              : <><div><span>{p.needsRecipe ? 'Perkiraan biaya bahan' : 'Biaya beli per unit'}</span><b>{money(unitCost)}</b></div><div><span>Sisa setelah biaya produk</span><b>{money(estimatedGrossProfit)}</b></div><small>{marginPercent.toFixed(1)}% dari harga jual · di luar biaya operasional</small></>}
            {!p.needsRecipe && <div><span>Stok barang jadi</span><b>{p.stock}</b></div>}
          </div>
          <div className="recipe-summary">{p.needsRecipe ? (macroItems.length ? <>{macroItems.length} bahan · {macroItems.slice(0, 3).map((r) => r.ingredientName).join(', ')}{macroItems.length > 3 ? ', …' : ''}</> : costReview.hasRecipe ? 'Resep memakai prep' : <span className="recipe-missing">Resep belum diatur</span>) : 'Stok produk dipotong langsung saat penjualan.'}</div>
          {!p.needsRecipe && !readOnly && <button className="recipe-button" type="button" aria-label={`Koreksi stok ${p.name}`} onClick={()=>{setAdjustingError('');setAdjustingStock(p);}}><Boxes size={16}/> Koreksi stok <ArrowRight size={15}/></button>}
          {p.needsRecipe && <button className="recipe-button" disabled={readOnly} onClick={() => { setProductRecipeDraft(safeRecipes.filter((r) => r.productId === p.id).map((r) => ({ ingredientId: r.ingredientId, recipeUnit: r.recipeUnit, qtyRequired: r.qtyRequired }))); setRecipeDirty(false); setRecipeProduct(p); setError(''); }}><ClipboardList size={16} /> Atur resep <ArrowRight size={15} /></button>}
        </Card>;
      })}</div><PaginationControls page={productPage} totalItems={productTotal} pageSize={productPageSize} onPageChange={setProductPage} label="produk" /></>}
    {editing && <Modal title={editing === 'new' ? 'Tambah produk' : 'Ubah produk'} onClose={closeProductForm} dirty={productFormDirty} busy={create.isPending || update.isPending}>
      <form className="form-stack" onInput={() => { setProductFormDirty(true); setUnsavedChanges(true); }} onChange={() => { setProductFormDirty(true); setUnsavedChanges(true); }} onSubmit={submitProduct}>
        <Field label="Nama produk"><FieldInput disabled={readOnly} name="name" required defaultValue={editing === 'new' ? '' : editing.name} placeholder="Contoh: Parfum botol 30 ml" /></Field>
        <Field label="Harga jual per unit"><FieldInput disabled={readOnly} name="sellingPrice" required type="number" min="0" step="100" defaultValue={editing === 'new' ? '' : editing.sellingPrice} /></Field>

        <fieldset className="product-type-options">
          <legend>Jenis produk</legend>
          <label><input disabled={readOnly} type="radio" name="productType" checked={!needsRecipe} onChange={() => { setNeedsRecipe(false); setAutoRecipe(false); }} /> Produk Jadi <small>Stok barang yang dibeli lalu dijual kembali.</small></label>
          <label><input disabled={readOnly} type="radio" name="productType" checked={needsRecipe} onChange={() => setNeedsRecipe(true)} /> Produk Olahan <small>Penjualan memakai resep bahan utama.</small></label>
        </fieldset>
        {!needsRecipe && <div className="form-row">
          {editing === 'new' ? <Field label="Stok awal barang jadi"><FieldInput disabled={readOnly} name="stock" required type="number" min="0" step="0.001" defaultValue="0" /></Field> : <p className="form-hint">Saldo stok tidak ikut disimpan dari formulir ini. Gunakan tombol Koreksi stok pada kartu produk.</p>}
          <Field label="Biaya beli per unit" hint="Dipakai sebagai biaya pokok penjualan."><FieldInput disabled={readOnly} name="averageCost" required type="number" min="0" step="0.01" defaultValue={editing === 'new' ? '' : editing.averageCost} /></Field>
        </div>}
        {needsRecipe && editing === 'new' && <div className="auto-recipe-box">
          <label><input disabled={readOnly} type="checkbox" checked={autoRecipe} onChange={(event) => setAutoRecipe(event.target.checked)} /> Otomatis ambil dari bahan (rasio 1:1)</label>
          <small>Pilih bahan utama; sistem membuat resep satu unit bahan untuk satu unit produk.</small>
          {autoRecipe && <Field label="Bahan utama"><FieldSelect disabled={readOnly} name="autoRecipeIngredientId" required defaultValue=""><option value="" disabled>Pilih bahan</option>{macroIngredients.map((ingredient) => <option key={ingredient.id} value={ingredient.id}>{ingredient.name} ({ingredient.unit})</option>)}</FieldSelect></Field>}
        </div>}
        <FormError text={error} />
        <div className="form-actions"><Button variant="quiet" onClick={closeProductForm}>Batal</Button><Button type="submit" disabled={readOnly || create.isPending || update.isPending}>{create.isPending || update.isPending ? 'Menyimpan…' : 'Simpan produk'}</Button></div>
      </form>
    </Modal>}
    {adjustingStock && <Modal title={`Koreksi stok — ${adjustingStock.name}`} onClose={()=>{if(!adjustmentLock.current)setAdjustingStock(null);}} busy={adjustingBusy}>
      <form className="form-stack" onSubmit={submitAdjustment}>
        <p>Saldo saat formulir dibuka: <b>{adjustingStock.stock}</b>. Jika ada transaksi yang mengubah stok, koreksi ini akan ditolak.</p>
        <Field label="Stok fisik terbaru"><FieldInput type="number" min="0" step="0.001" required name="countedStock" disabled={adjustingBusy}/></Field>
        <Field label="Alasan koreksi"><FieldSelect name="reason" required defaultValue="" disabled={adjustingBusy}><option value="" disabled>Pilih alasan</option><option value="opname">Hasil hitung fisik</option><option value="restock">Barang jadi masuk</option><option value="entry_correction">Koreksi catatan</option></FieldSelect></Field>
        <FormError text={adjustingError}/>
        <div className="form-actions"><Button variant="quiet" onClick={()=>setAdjustingStock(null)} disabled={adjustingBusy}>Batal</Button><Button type="submit" disabled={adjustingBusy}>{adjustingBusy?'Menyimpan…':'Simpan koreksi stok'}</Button></div>
      </form>
    </Modal>}
    {recipeProduct && <Modal title={`Atur resep — ${recipeProduct.name}`} onClose={closeRecipe} dirty={recipeDirty} busy={saveRecipe.isPending}>
      <form className="form-stack" onSubmit={saveRecipeForm}>
        <p className="modal-intro">Tambahkan bahan untuk satu produk. Perubahan baru disimpan setelah memilih Simpan resep.</p>
        <RecipeBuilder ingredients={macroIngredients} value={productRecipeDraft} onChange={(lines) => { setProductRecipeDraft(lines); setRecipeDirty(true); }} disabled={readOnly || saveRecipe.isPending} onPendingChange={setRecipeDirty} />
        <FormError text={error} />
        <div className="form-actions"><Button variant="quiet" onClick={closeRecipe}>Batal</Button><Button type="submit" disabled={readOnly || saveRecipe.isPending}>{saveRecipe.isPending ? 'Menyimpan…' : 'Simpan resep'}</Button></div>
      </form>
    </Modal>}
  </>;
}

type PurchaseLine = { ingredientId: number; quantity: number; totalCost: number | '' };
function PurchasePage({ ingredients = [], readOnly = false }: { ingredients?: Ingredient[]; readOnly?: boolean }) {
  const safeIngredients = (ingredients || []).filter((ingredient) => ingredient.active !== false);
  const [date, setDate] = useState(today()), [supplier, setSupplier] = useState('Pasar'), [lines, setLines] = useState<PurchaseLine[]>([{ ingredientId: 0, quantity: 1, totalCost: '' }]), [error, setError] = useState(''), [done, setDone] = useState('');
  const mutation = useRecordPurchase(), refresh = useRefresh();
  const total = lines.reduce((sum, l) => sum + (Number(l.totalCost) || 0), 0);
  const patch = (index: number, key: keyof PurchaseLine, value: number | '') => setLines((prev) => prev.map((l, i) => i === index ? { ...l, [key]: value } : l));
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (readOnly || mutation.isPending || lines.some(l => !l.ingredientId || l.quantity <= 0 || l.totalCost === '')) return; if (lines.some(l => l.totalCost === 0) && !window.confirm('Ada bahan dengan total biaya Rp0. Lanjut hanya jika bahan memang tidak berbiaya. Tetap simpan?')) return; setError(''); setDone(''); mutation.mutate({ data: { date, supplierType: supplier, items: lines.map((l) => ({ ingredientId: l.ingredientId, quantity: l.quantity, totalCost: Number(l.totalCost) })) } }, { onSuccess: (p) => { refresh(); setUnsavedChanges(false); setDone(`Belanja ${money(p.totalCost)} berhasil dicatat.`); setLines([{ ingredientId: 0, quantity: 1, totalCost: '' }]); }, onError: (x) => setError(errText(x)) }); };
  return <><PageHeading kicker="PEMBELIAN BAHAN" title="Catat Belanja" note="Satu catatan untuk semua bahan yang dibeli hari ini." />
    <div className="entry-layout"><Card className="entry-card"><div className="card-heading"><div><span className="eyebrow">DETAIL BELANJA</span><h2>Belanja bahan</h2></div></div><form onSubmit={submit} className="form-stack" onInput={() => setUnsavedChanges(true)} onChange={() => setUnsavedChanges(true)}><div className="form-row"><Field label="Tanggal"><FieldInput disabled={readOnly} type="date" required value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Asal belanja"><FieldSelect className="input select purchase-source-select" disabled={readOnly} value={supplier} onChange={(e) => setSupplier(e.target.value)}><option>Pasar</option><option>Toko</option><option>Grosir</option><option>Lainnya</option></FieldSelect></Field></div>
      <div className="line-head"><b>Daftar bahan</b><span>Jumlah & biaya total</span></div>
      {lines.map((l, idx) => <div className="purchase-line" key={idx}><Field label="Bahan"><FieldSelect disabled={readOnly} required value={l.ingredientId || ''} onChange={(e) => patch(idx, 'ingredientId', Number(e.target.value))}><option value="" disabled>Pilih bahan</option>{safeIngredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</FieldSelect></Field><Field label="Jumlah"><FieldInput disabled={readOnly} required min="0.001" step="any" type="number" value={l.quantity} onChange={(e) => patch(idx, 'quantity', Number(e.target.value))} /></Field><Field label="Total biaya" hint="Isi total harga pada nota untuk jumlah di baris ini."><FieldInput disabled={readOnly} required min="0" step="1" type="number" value={l.totalCost} onChange={(e) => patch(idx, 'totalCost', e.target.value === '' ? '' : Number(e.target.value))} /></Field><button className="remove-line" type="button" aria-label="Hapus baris" disabled={readOnly || lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== idx))}><X size={16} /></button></div>)}
      <button className="add-line" type="button" disabled={readOnly} onClick={() => setLines([...lines, { ingredientId: 0, quantity: 1, totalCost: '' }])}><CirclePlus size={16} /> Tambah bahan</button>
      <FormError text={error} />{done && <div className="success-message"><Check size={16} />{done}</div>}<div className="form-actions purchase-submit"><div><small>Total pengeluaran</small><strong>{money(total)}</strong></div><Button type="submit" disabled={readOnly || mutation.isPending || !safeIngredients.length}>{mutation.isPending ? 'Menyimpan…' : 'Simpan belanja'}</Button></div>
    </form></Card><aside className="side-tip"><div className="tip-symbol"><ShoppingCart size={20} /></div><span className="eyebrow">CATATAN KECIL</span><h3>Masukkan total harga per bahan</h3><p>Jika membeli beberapa bahan sekaligus, pisahkan ke baris masing-masing. Stok dan rata-rata biaya akan diperbarui otomatis.</p><div className="tip-rule" /><span className="tip-foot">Belanja hari ini</span><strong>{money(total)}</strong></aside></div>
  </>;
}

function SalePage({ state, role }: { state: ErpState; role: UserRole }) {
  const readOnly = role === 'testing';
  const salesPageSize = 5;
  const safeProducts = state.products || [];
  const [salesPage, setSalesPage] = useState(1);
  const [salesStartDate, setSalesStartDate] = useState('2000-01-01');
  const [salesEndDate, setSalesEndDate] = useState(today());
  const [salesProductId, setSalesProductId] = useState('all');
  const [kategoriPenjualan, setKategoriPenjualan] = useState<'Makanan' | 'Parfum'>('Makanan');
  const availableProducts = safeProducts.filter((product) => product.businessType === kategoriPenjualan);
  const salesQuery = useListSales({ startDate: salesStartDate, endDate: salesEndDate, productId: salesProductId === 'all' ? undefined : Number(salesProductId), limit: salesPageSize, offset: (salesPage - 1) * salesPageSize });
  const recentSales = salesQuery.data?.items ?? (state.recentSales || []);
  const salesTotal = salesQuery.data?.pagination.total ?? recentSales.length;
  const [date, setDate] = useState(today()), [lines, setLines] = useState<{ productId: number; quantity: number | '' }[]>([{ productId: 0, quantity: '' }]), [error, setError] = useState(''), [done, setDone] = useState(''), [warnings, setWarnings] = useState<string[]>([]);
  const mutation = useRecordSale(), refresh = useRefresh();
  const total = lines.reduce((n, l) => n + (safeProducts.find((p) => p.id === l.productId)?.sellingPrice || 0) * (Number(l.quantity) || 0), 0);
  const prepQuery = usePreparationReview();
  const preflight = reviewSale(lines, availableProducts, state.ingredients || [], state.recipes || [], prepQuery.data ?? null);
  const needsPrepReview = prepQuery.isPending && lines.some(line => Number(line.quantity) > 0 && availableProducts.some(p => p.id === line.productId && p.needsRecipe));
  const stockBlocked = role !== 'admin' && preflight.shortages.length > 0;
  const costBlocked = preflight.warnings.length > 0;
  const pagedSales = recentSales;
  const salesTotalPages = Math.max(1, Math.ceil(salesTotal / salesPageSize));
  useEffect(() => { if (salesPage > salesTotalPages) setSalesPage(salesTotalPages); }, [salesPage, salesTotalPages]);
  useEffect(() => { setSalesPage(1); }, [salesStartDate, salesEndDate, salesProductId]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mutation.isPending || readOnly || stockBlocked || costBlocked || needsPrepReview) return;
    const reviewItems = preflight.shortages;
    if (reviewItems.length && !window.confirm('Cek sebelum simpan:\n' + reviewItems.join('\n') + '\n\nTetap simpan penjualan?')) return;
    setError(''); setDone(''); setWarnings([]);
    mutation.mutate({ data: { date, items: lines.filter((l) => l.productId && Number(l.quantity) > 0).map((l) => ({ productId: l.productId, quantity: Number(l.quantity) })) } }, {
      onSuccess: (sale) => { refresh(); setUnsavedChanges(false); setDone(`Penjualan ${money(sale.totalRevenue)} berhasil dicatat.`); setWarnings(sale.warnings || []); setLines([{ productId: 0, quantity: '' }]); },
      onError: (x) => setError(errText(x)),
    });
  };
  return <><PageHeading kicker="PENJUALAN HARIAN" title="Catat Penjualan" note="Cek stok, resep, dan biaya pokok sebelum menyimpan transaksi." />
    <div className="entry-layout"><Card className="entry-card"><div className="card-heading"><div><span className="eyebrow">TRANSAKSI BARU</span><h2>Penjualan</h2></div></div><form onSubmit={submit} className="form-stack" onInput={() => setUnsavedChanges(true)} onChange={() => setUnsavedChanges(true)}>
      <div><span className="mb-2 block text-xs font-semibold text-gray-600">Kategori penjualan</span><div className="flex flex-wrap gap-2" role="group" aria-label="Kategori penjualan">{(['Makanan', 'Parfum'] as const).map((category) => <button key={category} disabled={readOnly} type="button" aria-pressed={kategoriPenjualan === category} className={`category-pill ${kategoriPenjualan === category ? 'is-active' : ''}`} onClick={() => { setKategoriPenjualan(category); setLines([{ productId: 0, quantity: '' }]); setError(''); setDone(''); setWarnings([]); }}>{category}</button>)}</div></div>
      <Field label="Tanggal"><FieldInput disabled={readOnly} type="date" required value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field><div className="line-head"><b>Produk terjual</b><span>Harga mengikuti daftar produk</span></div>
      {lines.map((l, idx) => <div className="sale-line" key={idx}><Field label="Produk"><FieldSelect disabled={readOnly} required value={l.productId || ''} onChange={(e) => setLines(lines.map((item, i) => i === idx ? { ...item, productId: Number(e.target.value) } : item))}><option value="" disabled>Pilih produk</option>{availableProducts.map((p) => <option value={p.id} key={p.id}>{p.name} • {money(p.sellingPrice)}{p.needsRecipe ? ' • olahan' : ` • stok ${p.stock}`}</option>)}</FieldSelect></Field><Field label="Jumlah"><FieldInput disabled={readOnly} required type="number" min="1" step="1" value={l.quantity} onChange={(e) => setLines(lines.map((item, i) => i === idx ? { ...item, quantity: e.target.value === '' ? '' : Number(e.target.value) } : item))} /></Field><button className="remove-line" type="button" disabled={readOnly || lines.length === 1} aria-label="Hapus produk" onClick={() => setLines(lines.filter((_, i) => i !== idx))}><X size={16} /></button></div>)}
      <button className="add-line" type="button" disabled={readOnly || !availableProducts.length} onClick={() => setLines([...lines, { productId: 0, quantity: '' }])}><CirclePlus size={16} /> Tambah produk</button>
      {!availableProducts.length && <p className="text-sm text-gray-500">Belum ada produk kategori {kategoriPenjualan}. Tambahkan produk melalui menu Produk & Resep.</p>}
      {needsPrepReview && <p role="status">Memeriksa data prep…</p>}
      {!needsPrepReview && (preflight.shortages.length > 0 || preflight.warnings.length > 0) && <div className="warning-panel" role="status"><AlertCircle size={18} /><div><b>{costBlocked ? 'Lengkapi HPP sebelum menyimpan' : 'Periksa sebelum menyimpan'}</b><ul>{[...preflight.shortages, ...preflight.warnings].map(item => <li key={item}>{item}</li>)}</ul>{preflight.shortages.length > 0 && <p>{stockBlocked ? 'Stok kurang. Hanya admin yang bisa melanjutkan transaksi stok negatif.' : 'Melanjutkan akan membuat stok negatif. Konfirmasi diperlukan.'}</p>}</div></div>}
      {error && <div className="form-error"><AlertCircle size={16} /><span>{error}</span></div>}{done && <div className="success-message"><Check size={16} />{done}</div>}
      {warnings.length > 0 && <div className="warning-panel" role="alert"><AlertCircle size={18} /><div><b>Transaksi tersimpan dengan catatan stok</b><ul>{warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}</ul></div></div>}
      <div className="form-actions purchase-submit"><div><small>Perkiraan penjualan</small><strong>{money(total)}</strong></div><Button type="submit" disabled={readOnly || mutation.isPending || !availableProducts.length || stockBlocked || costBlocked || needsPrepReview}>{mutation.isPending ? 'Menyimpan…' : 'Simpan penjualan'}</Button></div>
    </form></Card><aside className="side-tip"><div className="tip-symbol peach"><ReceiptText size={20} /></div><span className="eyebrow">SEBELUM MENYIMPAN</span><h3>Cek stok dan HPP</h3><p>Hanya admin yang bisa menyimpan transaksi yang membuat stok negatif. Penjualan dengan HPP belum lengkap tidak dapat disimpan.</p><Link href="/produk" className="inline-link">Cek produk & resep <ArrowRight size={15} /></Link></aside></div>
    <Card className="table-card sales-history"><div className="card-heading"><div><span className="eyebrow">RIWAYAT TRANSAKSI</span><h2>Penjualan terakhir</h2></div><span className="result-count">{salesTotal} transaksi</span></div>
      <div className="history-filter-bar">
        <Field label="Dari tanggal"><FieldInput aria-label="Filter penjualan dari tanggal" type="date" value={salesStartDate} max={salesEndDate} onChange={(event) => setSalesStartDate(event.target.value)} /></Field>
        <Field label="Sampai tanggal"><FieldInput aria-label="Filter penjualan sampai tanggal" type="date" value={salesEndDate} min={salesStartDate} max={today()} onChange={(event) => setSalesEndDate(event.target.value)} /></Field>
        <Field label="Produk"><FieldSelect aria-label="Filter riwayat berdasarkan produk" value={salesProductId} onChange={(event) => setSalesProductId(event.target.value)}><option value="all">Semua produk</option>{safeProducts.slice().sort((a, b) => a.name.localeCompare(b.name, 'id-ID')).map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</FieldSelect></Field>
        {(salesStartDate !== '2000-01-01' || salesEndDate !== today() || salesProductId !== 'all') && <button type="button" className="button button-quiet" onClick={() => { setSalesStartDate('2000-01-01'); setSalesEndDate(today()); setSalesProductId('all'); }}>Reset filter</button>}
      </div>
      {salesQuery.isError ? <ErrorPanel message={errText(salesQuery.error)} retry={() => void salesQuery.refetch()} /> : recentSales.length ? <><div className="table-scroll sales-history-desktop"><table><thead><tr><th>TANGGAL</th><th>PRODUK</th><th>JUMLAH</th><th>PENJUALAN</th><th>LABA KOTOR</th><th>STATUS</th></tr></thead><tbody>{pagedSales.map((sale) => <tr key={sale.id}><td><b>{dateLabel(sale.date)}</b><small className="muted">#{sale.id}</small></td><td>{sale.items.map((item) => item.productName).join(', ') || '—'}</td><td>{sale.items.reduce((sum, item) => sum + item.quantity, 0)} item</td><td><b>{money(sale.totalRevenue)}</b></td><td className="positive"><b>{((sale as typeof sale & {unverifiedCostLines?:number}).unverifiedCostLines ?? 0)>0 || sale.items.some(line=>line.costOfGoodsSold<=0) ? 'Belum valid' : money(sale.grossProfit)}</b></td><td><span className="status-pill status-ok">Tercatat</span></td></tr>)}</tbody></table></div><div className="sales-history-mobile">{pagedSales.map((sale) => <article className="sale-history-card" key={sale.id}><div className="sale-history-head"><div><b>{dateLabel(sale.date)}</b><small>Transaksi #{sale.id}</small></div><span className="status-pill status-ok">Tercatat</span></div><strong>{sale.items.map((item) => item.productName).join(', ') || '—'}</strong><div className="sale-history-metrics"><span><small>Jumlah</small>{sale.items.reduce((sum, item) => sum + item.quantity, 0)} item</span><span><small>Penjualan</small>{money(sale.totalRevenue)}</span><span className="positive"><small>Laba kotor</small>{((sale as typeof sale & {unverifiedCostLines?:number}).unverifiedCostLines ?? 0)>0 || sale.items.some(line=>line.costOfGoodsSold<=0) ? 'Belum valid' : money(sale.grossProfit)}</span></div></article>)}</div><PaginationControls page={salesPage} totalItems={salesTotal} pageSize={salesPageSize} onPageChange={setSalesPage} label="transaksi" /></> : <Empty title="Belum ada penjualan" text="Transaksi yang disimpan akan muncul di tabel ini." />}
    </Card>
  </>;
}

type StockCountPreparation = { id: number; name: string; unit: string; stock: number; averageCost: number };

function StockCountPage({ ingredients = [], readOnly = false }: { ingredients?: Ingredient[]; readOnly?: boolean }) {
  const pageSize = 10;
  const [preparations, setPreparations] = useState<StockCountPreparation[]>([]);
  const [date, setDate] = useState(today());
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'ingredient' | 'preparation'>('all');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const mutation = useRecordStockCount(), refresh = useRefresh();

  useEffect(() => {
    let active = true;
    void fetch('/api/erp/preparations', { headers: authHeaders() })
      .then(async (response) => {
        if (!response.ok) throw new Error('Gagal memuat stok preparation.');
        const data = await response.json();
        if (active) setPreparations(Array.isArray(data) ? data : []);
      })
      .catch((reason) => { if (active) setError(errText(reason)); });
    return () => { active = false; };
  }, []);

  const rows = [
    ...ingredients.filter((item) => item.active !== false).map((item) => ({ key: `ingredient:${item.id}`, itemType: 'ingredient' as const, id: item.id, name: item.name, unit: item.unit, stock: item.stock })),
    ...preparations.map((item) => ({ key: `preparation:${item.id}`, itemType: 'preparation' as const, id: item.id, name: item.name, unit: item.unit, stock: item.stock })),
  ];
  const filteredRows = rows.filter((row) => {
    const matchesType = typeFilter === 'all' || row.itemType === typeFilter;
    const matchesSearch = !search.trim() || row.name.toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID'));
    return matchesType && matchesSearch;
  });
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pagedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);
  const countedRows = rows.filter((row) => counts[row.key] !== undefined && counts[row.key].trim() !== '');
  useEffect(() => { setPage(1); }, [search, typeFilter]);
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setDone('');
    if (readOnly) return;
    if (!countedRows.length) { setError('Masukkan jumlah fisik minimal untuk satu item.'); return; }
    mutation.mutate({ data: { date, items: countedRows.map((row) => row.itemType === 'ingredient'
      ? { ingredientId: row.id, countedStock: Number(counts[row.key]) }
      : { preparationId: row.id, countedStock: Number(counts[row.key]) }) } }, {
      onSuccess: () => { refresh(); setDone('Hasil opname dan adjustment stok berhasil disimpan.'); setCounts({}); },
      onError: (reason) => setError(errText(reason)),
    });
  };

  return <><PageHeading kicker="PENYESUAIAN PERSEDIAAN" title="Stok Opname" note="Catat stok fisik bahan dan preparation. Selisih dihitung dari stok fisik dikurangi stok sistem." />
    <Card className="table-card"><div className="opname-intro"><div><span className="eyebrow">HITUNG FISIK</span><h2>Stok aktual</h2><p>Kolom kosong tidak dikirim dan tidak mengubah stok item tersebut.</p></div><Field label="Tanggal opname"><FieldInput disabled={readOnly} type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field></div>
      {rows.length ? <form onSubmit={submit}><div className="table-toolbar"><div className="table-toolbar-main"><div className="search-wrap"><span className="search-mark">⌕</span><input aria-label="Cari stok opname" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari bahan atau prep..." /></div><FieldSelect aria-label="Filter jenis stok" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)}><option value="all">Semua jenis</option><option value="ingredient">Bahan</option><option value="preparation">Preparation</option></FieldSelect></div><span className="result-count">{filteredRows.length} item · {countedRows.length} terisi</span></div>
      {filteredRows.length ? <><div className="table-scroll"><table><thead><tr><th>ITEM</th><th>JENIS</th><th>STOK SISTEM</th><th>STOK FISIK</th><th>VARIANCE QTY</th></tr></thead><tbody>{pagedRows.map((row) => {
        const entered = counts[row.key] !== undefined && counts[row.key].trim() !== '';
        const physical = entered ? Number(counts[row.key]) : null;
        const delta = physical === null ? null : physical - row.stock;
        return <tr key={row.key}>
          <td><div className="table-name"><span className="ingredient-token">{row.name.slice(0, 1)}</span><b>{row.name}</b></div></td>
          <td>{row.itemType === 'ingredient' ? 'Bahan' : 'Preparation'}</td>
          <td>{row.stock} {row.unit}</td>
          <td><div className="count-input"><FieldInput disabled={readOnly} aria-label={`Stok fisik ${row.name}`} type="number" min="0" step="0.001" value={counts[row.key] ?? ''} placeholder={String(row.stock)} onChange={(e) => setCounts({ ...counts, [row.key]: e.target.value })} /><span>{row.unit}</span></div></td>
          <td><span className={delta === null ? 'muted' : delta < 0 ? 'negative' : delta > 0 ? 'positive' : 'muted'}>{delta === null ? '—' : `${delta > 0 ? '+' : ''}${Number(delta.toFixed(3))} ${row.unit}`}</span></td>
        </tr>;
      })}</tbody></table></div><PaginationControls page={page} totalItems={filteredRows.length} pageSize={pageSize} onPageChange={setPage} label="item" /></> : <Empty title="Stok tidak ditemukan" text="Coba kata pencarian atau filter jenis yang lain." />}<div className="opname-footer"><FormError text={error} />{done && <div className="success-message"><Check size={16} />{done}</div>}<Button type="submit" disabled={readOnly || mutation.isPending || !countedRows.length}>{mutation.isPending ? 'Menyimpan…' : countedRows.length ? `Simpan ${countedRows.length} hasil opname` : 'Simpan hasil opname'}</Button></div></form> : <Empty title="Belum ada stok untuk dihitung" text="Tambahkan bahan atau preparation terlebih dahulu." />}
    </Card>
  </>;
}

function ReportPage({ isAdmin = false }: { isAdmin?: boolean }) {
  const [startDate, setStart] = useState(`${today().slice(0, 7)}-01`), [endDate, setEnd] = useState(today());
  const params = useMemo(() => ({ startDate, endDate }), [startDate, endDate]);
  const query = useGetFinanceReport(params);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportType, setExportType] = useState<'finance' | 'stock' | 'transactions'>('finance');
  const r = query.data;
  const badCostLines = Number((r as {unverifiedCostLines?:number}|undefined)?.unverifiedCostLines ?? 0);
  const safeDays = (r?.days || []) as Array<NonNullable<typeof r>['days'][number] & { unverifiedCostLines?:number }>;
  const exportBackup = async () => {
    if (!isAdmin || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const response = await fetch('/api/erp/export', { headers: authHeaders() });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Gagal mengunduh export data.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `kasapink-erp-export-${today()}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(errText(error));
    } finally {
      setExporting(false);
    }
  };
  const exportReport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    if (!isAdmin || exporting) return;
    setExporting(true); setExportError('');
    try {
      const response = await fetch(`/api/erp/report-export?type=${exportType}&format=${format}&startDate=${startDate}&endDate=${endDate}`, { headers: authHeaders(), credentials: 'include' });
      if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || 'Gagal mengunduh laporan.'); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `kasapink-${exportType}-${startDate}-${endDate}.${format}`; anchor.click(); URL.revokeObjectURL(url);
    } catch (error) { setExportError(errText(error)); } finally { setExporting(false); }
  };
  return <><PageHeading kicker="ANGKA USAHA" title="Laporan keuangan" note="Ringkasan penjualan, belanja, dan laba kotor sesuai tanggal." />
    <Card className="report-filter"><div><span className="eyebrow">PERIODE LAPORAN</span><h2>Pilih rentang tanggal</h2></div><div className="date-range"><Field label="Dari"><FieldInput type="date" value={startDate} max={endDate} onChange={(e) => setStart(e.target.value)} /></Field><Field label="Sampai"><FieldInput type="date" value={endDate} min={startDate} max={today()} onChange={(e) => setEnd(e.target.value)} /></Field></div>{isAdmin && <div className="report-export-actions"><select className="input report-export-select" aria-label="Jenis laporan export" value={exportType} onChange={(e) => setExportType(e.target.value as typeof exportType)}><option value="finance">Keuangan</option><option value="stock">Stok</option><option value="transactions">Histori aktivitas</option></select><div className="report-export-buttons"><button type="button" className="button button-secondary" onClick={() => void exportReport('csv')} disabled={exporting}>CSV</button><button type="button" className="button button-secondary" onClick={() => void exportReport('xlsx')} disabled={exporting}>Excel</button><button type="button" className="button button-secondary" onClick={() => void exportReport('pdf')} disabled={exporting}>PDF</button><button type="button" className="button button-primary report-export-button" onClick={() => void exportBackup()} disabled={exporting}><Download size={15} />Backup JSON</button></div></div>}</Card>
    {exportError && <div className="error-panel"><AlertCircle size={18} /><div><b>Export gagal</b><p>{exportError}</p></div></div>}
    {query.isLoading ? <LoadingPanel /> : query.isError ? <ErrorPanel message={errText(query.error)} retry={() => void query.refetch()} /> : r && <>
      {badCostLines > 0 && <div className="warning-panel" role="status"><AlertCircle size={18}/><div><b>Laba belum terverifikasi</b><p>{badCostLines} baris penjualan dalam periode ini memiliki HPP yang belum bisa dipastikan. Omzet dan belanja tetap tampil; laba disembunyikan sampai diperiksa.</p></div></div>}
      <div className="report-metrics"><Card className="report-total"><span className="metric-label">TOTAL PENJUALAN</span><strong>{money(r.revenue)}</strong><small>Pemasukan dari produk terjual</small></Card><Card className="report-total"><span className="metric-label">HARGA POKOK TERJUAL</span><strong>{money(r.costOfGoodsSold)}</strong><small>Biaya bahan untuk produk terjual</small></Card><Card className="report-total"><span className="metric-label">BELANJA BAHAN</span><strong>{money(r.purchases)}</strong><small>Total pembelian bahan baku</small></Card><Card className="report-total highlight"><span className="metric-label">LABA KOTOR</span><strong>{badCostLines ? 'Belum valid' : money(r.grossProfit)}</strong><small>Penjualan dikurangi harga pokok</small></Card></div>
      <Card className="table-card"><div className="card-heading"><div><span className="eyebrow">RINCIAN HARIAN</span><h2>Pergerakan per hari</h2></div><span className="period-chip">{dateLabel(r.startDate)} — {dateLabel(r.endDate)}</span></div>{safeDays.length ? <div className="table-scroll"><table><thead><tr><th>TANGGAL</th><th>PENJUALAN</th><th>HARGA POKOK</th><th>BELANJA</th><th>LABA KOTOR</th></tr></thead><tbody>{safeDays.map((d) => <tr key={d.date}><td><b>{dateLabel(d.date)}</b></td><td>{money(d.revenue)}</td><td>{money(d.costOfGoodsSold)}</td><td>{money(d.purchases)}</td><td><b>{d.unverifiedCostLines ? 'Belum valid' : money(d.grossProfit)}</b></td></tr>)}</tbody></table></div> : <Empty title="Belum ada catatan pada periode ini" text="Coba pilih rentang tanggal yang berbeda." />}</Card>
    </>}
  </>;
}


type PrepRecipeLine = { ingredientId: number; ingredientName: string; ingredientUnit: string; qtyRequired: number; recipeUnit: string; conversionFactor: number };
type PrepProductLine = { productId: number; productName: string; qtyRequired: number; recipeUnit: string };
type PrepBatch = { id: number; batchNumber: string; date: string; targetQty: number; actualQty: number; totalCost: number; unitCost: number; yieldPercentage: number; status: string };
type Prep = { id: number; name: string; unit: string; yieldQty: number; stock: number; averageCost: number; active: boolean; recipe: PrepRecipeLine[]; products: PrepProductLine[]; batches: PrepBatch[] };

const prepReviewQueryKey = ['preparation-review'];
const usePreparationReview = () => useQuery({
  queryKey: prepReviewQueryKey,
  queryFn: async (): Promise<Prep[]> => {
    const response = await fetch('/api/erp/preparations', { headers: authHeaders(), cache: 'no-store' });
    if (!response.ok) throw new Error('Data prep belum bisa diperiksa.');
    const data: unknown = await response.json();
    if (!Array.isArray(data)) throw new Error('Data prep tidak valid.');
    return data;
  },
  retry: false,
});

function PrepPage({ readOnly = false }: { readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const prepPageSize = 6;
  const batchPageSize = 5;
  const stateQuery = useGetErpState();
  const [preps, setPreps] = useState<Prep[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('kg');
  const [newYieldQty, setNewYieldQty] = useState('1');
  const [selectedPrep, setSelectedPrep] = useState<number | null>(null);
  const [prepDetailTab, setPrepDetailTab] = useState<'overview' | 'recipe' | 'production' | 'history'>('overview');
  const [prepDetailDirty, setPrepDetailDirty] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [prepFormDirty, setPrepFormDirty] = useState(false);
  const [prepNameError, setPrepNameError] = useState('');
  const [prepDone, setPrepDone] = useState('');
  const [savingPrep, setSavingPrep] = useState(false);
  const [recipeDraft, setRecipeDraft] = useState<RecipeDraftLine[]>([]);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [targetQty, setTargetQty] = useState('');
  const [actualQty, setActualQty] = useState('');
  const [batchDate, setBatchDate] = useState(today());
  const [productId, setProductId] = useState('');
  const [productPrepDraft, setProductPrepDraft] = useState<Array<{ preparationId: number; qtyRequired: number; recipeUnit: string }>>([]);
  const [prepSearch, setPrepSearch] = useState('');
  const [prepStatus, setPrepStatus] = useState<'all' | 'ok' | 'low' | 'out'>('all');
  const [prepPage, setPrepPage] = useState(1);
  const [batchStartDate, setBatchStartDate] = useState('');
  const [batchEndDate, setBatchEndDate] = useState(today());
  const [batchPage, setBatchPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await fetch('/api/erp/preparations', { headers: authHeaders() });
      const data = await r.json().catch(() => []);
      if (!r.ok) throw new Error(data.error || 'Gagal memuat data prep.');
      void queryClient.invalidateQueries({ queryKey: prepReviewQueryKey });
      setPreps(data);
      setSelectedPrep((current) => current && data.some((item: Prep) => item.id === current) ? current : null);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [queryClient]);

  useEffect(() => { void load(); }, [load]);

  const ingredients = stateQuery.data?.ingredients.filter((x) => x.active !== false && x.stockType === 'Makanan' && !/mikro|operasional/i.test(x.category)) ?? [];
  const products = stateQuery.data?.products.filter((x) => x.businessType === 'Makanan') ?? [];
  const prep = preps.find((x) => x.id === selectedPrep) ?? null;
  const selectedProduct = products.find((x) => x.id === Number(productId)) ?? null;
  const productionYield = Number(targetQty) > 0 && Number(actualQty) > 0
    ? (Number(actualQty) / Number(targetQty)) * 100
    : null;
  const stockTone = (item: Prep) => item.stock <= 0 ? 'out' : item.stock <= item.yieldQty * 0.25 ? 'low' : 'ok';
  const filteredPreps = preps.filter((item) => item.name.toLocaleLowerCase('id-ID').includes(prepSearch.trim().toLocaleLowerCase('id-ID')) && (prepStatus === 'all' || stockTone(item) === prepStatus));
  const prepTotalPages = Math.max(1, Math.ceil(filteredPreps.length / prepPageSize));
  const currentPrepPage = Math.min(prepPage, prepTotalPages);
  const visiblePreps = filteredPreps.slice((currentPrepPage - 1) * prepPageSize, currentPrepPage * prepPageSize);
  const filteredBatches = prep?.batches.filter((batch) => (!batchStartDate || batch.date >= batchStartDate) && (!batchEndDate || batch.date <= batchEndDate)) ?? [];
  const batchTotalPages = Math.max(1, Math.ceil(filteredBatches.length / batchPageSize));
  const currentBatchPage = Math.min(batchPage, batchTotalPages);
  const visibleBatches = filteredBatches.slice((currentBatchPage - 1) * batchPageSize, currentBatchPage * batchPageSize);
  useEffect(() => { setPrepPage((value) => Math.min(value, prepTotalPages)); }, [prepTotalPages]);
  useEffect(() => { setBatchPage((value) => Math.min(value, batchTotalPages)); }, [batchTotalPages]);

  useEffect(() => {
    if (!prep) return;
    setRecipeDraft(prep.recipe.map((x) => ({
      ingredientId: x.ingredientId,
      qtyRequired: x.qtyRequired,
      recipeUnit: x.recipeUnit,
    })));
    setTargetQty('');
    setActualQty('');
    setBatchStartDate('');
    setBatchEndDate(today());
    setBatchPage(1);
    setPrepDetailDirty(false);
  }, [selectedPrep]);

  const openPrepDetail = (id: number) => {
    if (savingRecipe || !confirmNavigation()) return;
    setPrepDetailTab('overview');
    setPrepDetailDirty(false);
    setUnsavedChanges(false);
    setSelectedPrep(id);
  };

  const closePrepDetail = () => {
    if (savingRecipe) return;
    if (prepDetailDirty && !window.confirm('Perubahan pada prep belum disimpan. Yakin ingin menutup detail?')) return;
    setSelectedPrep(null);
    setPrepDetailDirty(false);
    setUnsavedChanges(false);
  };

  const openPrepModal = () => {
    setError('');
    setPrepDone('');
    setPrepNameError('');
    setPrepFormDirty(false);
    setUnsavedChanges(false);
    setShowCreateForm(true);
  };

  const closePrepModal = () => {
    if (savingPrep) return;
    if (prepFormDirty && !window.confirm('Perubahan belum disimpan. Yakin ingin menutup form? Isian yang belum disimpan akan hilang.')) return;
    setShowCreateForm(false);
    setPrepFormDirty(false);
    setUnsavedChanges(false);
  };

  const savePrep = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newName.trim();
    if (readOnly || savingPrep) return;
    if (!/^\p{Lu}/u.test(name)) {
      setPrepNameError('Nama prep harus diawali huruf kapital. Contoh: Ayam Suwir.');
      return;
    }
    setSavingPrep(true);
    setError('');
    try {
      const r = await fetch('/api/erp/preparations', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, unit: newUnit, yieldQty: Number(newYieldQty) }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Gagal membuat prep.');
      setNewName('');
      setNewUnit('kg');
      setNewYieldQty('1');
      setShowCreateForm(false);
      setPrepFormDirty(false);
      setUnsavedChanges(false);
      setPrepDetailDirty(false);
      await load();
      setSelectedPrep(data.id);
      setPrepDone(`Prep "${name}" berhasil ditambahkan.`);
    } catch (e) {
      setError(errText(e));
    } finally {
      setSavingPrep(false);
    }
  };

  const saveRecipe = async () => {
    if (readOnly || !prep || savingRecipe) return;
    setSavingRecipe(true); setError('');
    try {
      const r = await fetch('/api/erp/preparations/' + prep.id + '/recipe', {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: recipeDraft }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Gagal menyimpan resep prep.');
      setUnsavedChanges(false);
      setPrepDetailDirty(false);
      await load();
    } catch (e) {
      setError(errText(e));
    } finally { setSavingRecipe(false); }
  };

  const [savingBatch, setSavingBatch] = useState(false);
  const produce = async () => {
    if (readOnly || !prep || !prep.recipe.length || savingBatch) return;
    setError('');
    setSavingBatch(true);
    try {
      const r = await fetch('/api/erp/preparations/' + prep.id + '/batches', {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: batchDate,
          targetQty: Number(targetQty),
          actualQty: Number(actualQty),
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Gagal mencatat produksi.');
      setTargetQty('');
      setActualQty('');
      setPrepDetailDirty(false);
      setUnsavedChanges(false);
      await load();
    } catch (e) {
      setError(errText(e));
    } finally { setSavingBatch(false); }
  };

  const loadProductPrep = async (id: string) => {
    setProductId(id);
    if (!id) {
      setProductPrepDraft([]);
      return;
    }
    const p = preps
      .flatMap((x) => x.products.map((line) => ({ ...line, preparationId: x.id })))
      .filter((x) => x.productId === Number(id));
    setProductPrepDraft(p.map((x) => ({
      preparationId: x.preparationId,
      qtyRequired: x.qtyRequired,
      recipeUnit: x.recipeUnit,
    })));
  };

  const saveProductPrep = async () => {
    if (readOnly || !productId) return;
    try {
      const r = await fetch('/api/erp/products/' + productId + '/preparations', {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: productPrepDraft }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Gagal menyimpan komponen prep produk.');
      await load();
    } catch (e) {
      setError(errText(e));
    }
  };

  if (loading) return <LoadingPanel />;

  return <div className="page-stack prep-page">
    <PageHeading
      kicker="PRODUKSI & PERSIAPAN"
      title="Stok Prep"
      note="Kelola bahan olahan yang dibuat dalam batch sebelum dipakai oleh produk jualan."
      action={!readOnly ? <button className="button button-primary" type="button" onClick={openPrepModal}><Plus size={15} /> Add Prep</button> : undefined}
    />

    {error && <div className="error-panel"><AlertCircle size={20} /><div><b>Terjadi kendala</b><p>{error}</p></div></div>}
    {prepDone && <div className="success-message"><Check size={16} />{prepDone}</div>}

    <section className="prep-hero">
      <div>
        <span className="eyebrow">ALUR KERJA</span>
        <h2>Raw → Prep → Produk</h2>
        <p>Produksi batch mengurangi bahan baku, menambah stok prep, dan menghitung HPP secara otomatis.</p>
      </div>
      <div className="prep-flow">
        <span><b>1</b>Bahan baku</span>
        <ArrowRight size={15} />
        <span><b>2</b>Produksi batch</span>
        <ArrowRight size={15} />
        <span><b>3</b>Stok prep</span>
        <ArrowRight size={15} />
        <span><b>4</b>Produk jualan</span>
      </div>
    </section>

    <section className="prep-stock-section">
      <div className="section-title-row">
        <div>
          <span className="eyebrow">STOK SAAT INI</span>
          <h2>Persiapan yang tersedia</h2>
        </div>
        <span className="period-chip">{filteredPreps.length} dari {preps.length} jenis prep</span>
      </div>

      <div className="prep-filter-bar">
        <label className="search-wrap"><span className="search-mark">⌕</span><input aria-label="Cari prep" value={prepSearch} onChange={(event) => { setPrepSearch(event.target.value); setPrepPage(1); }} placeholder="Cari nama prep..." /></label>
        <FieldSelect aria-label="Filter status stok prep" value={prepStatus} onChange={(event) => { setPrepStatus(event.target.value as typeof prepStatus); setPrepPage(1); }}><option value="all">Semua status</option><option value="ok">Stok aman</option><option value="low">Perlu produksi</option><option value="out">Stok habis</option></FieldSelect>
        {(prepSearch || prepStatus !== 'all') && <button type="button" className="button button-quiet" onClick={() => { setPrepSearch(''); setPrepStatus('all'); setPrepPage(1); }}>Reset filter</button>}
      </div>

      {visiblePreps.length ? <><div className="prep-stock-grid">
        {visiblePreps.map((p) => {
          const tone = stockTone(p);
          return <article
            key={p.id}
            className="prep-stock-card"
          >
            <div className="prep-stock-top">
              <span className="prep-icon"><CookingPot size={18} /></span>
              <span className={'prep-status ' + tone}>{tone === 'ok' ? 'Stok aman' : tone === 'low' ? 'Perlu produksi' : 'Stok habis'}</span>
            </div>
            <b className="prep-stock-name">{p.name}</b>
            <strong>{p.stock} <small>{p.unit}</small></strong>
            <button className="prep-stock-action" type="button" onClick={() => openPrepDetail(p.id)} aria-label={`Kelola ${p.name}`}>Kelola prep <ArrowRight size={14} /></button>
          </article>;
        })}
      </div><PaginationControls page={currentPrepPage} totalItems={filteredPreps.length} pageSize={prepPageSize} onPageChange={setPrepPage} label="prep" /></> : <Card><Empty title={preps.length ? "Prep tidak ditemukan" : "Belum ada stok prep"} text={preps.length ? "Coba nama atau status stok yang lain." : "Buat prep pertama untuk mulai membuat stok olahan seperti nasi matang, ayam suwir, atau jamur marinasi."} /></Card>}
    </section>

    {!readOnly && showCreateForm && <Modal title="Add Prep" onClose={closePrepModal} dirty={prepFormDirty} busy={savingPrep}><form className="form-stack" onInput={() => { setPrepFormDirty(true); setUnsavedChanges(true); }} onChange={() => { setPrepFormDirty(true); setUnsavedChanges(true); }} onSubmit={savePrep}>
      <p className="form-hint">Tambahkan bahan olahan yang dibuat dalam batch sebelum dipakai pada produk jualan.</p>
      <Field label="Nama prep"><FieldInput value={newName} onChange={(e) => { setNewName(e.target.value); setPrepNameError(''); }} onBlur={(e) => { const value = e.currentTarget.value.trim(); setPrepNameError(value && !/^\p{Lu}/u.test(value) ? 'Nama prep harus diawali huruf kapital. Contoh: Ayam Suwir.' : ''); }} placeholder="Contoh: Ayam Suwir" required />{prepNameError && <small className="form-hint error">{prepNameError}</small>}</Field>
      <Field label="Satuan stok"><FieldSelect value={newUnit} onChange={(e) => setNewUnit(e.target.value)} required>{STOCK_UNITS.Makanan.map((unit) => <option key={unit} value={unit}>{unit}</option>)}</FieldSelect></Field>
      <Field label="Hasil standar" hint="Hasil satu kali resep/batch."><FieldInput type="number" min="0.001" step="0.001" value={newYieldQty} onChange={(e) => setNewYieldQty(e.target.value)} placeholder="Contoh: 5" required /></Field>
      <FormError text={error} /><div className="form-actions"><Button variant="quiet" onClick={closePrepModal}>Batal</Button><Button type="submit" disabled={savingPrep}>{savingPrep ? 'Menyimpan…' : 'Simpan prep'}</Button></div>
    </form></Modal>}

    {prep && <Modal title={`Kelola Prep — ${prep.name}`} onClose={closePrepDetail} dirty={prepDetailDirty} busy={savingRecipe} size="wide">
      <div className="prep-detail-modal">
        <div className="prep-detail-summary-line"><div><span className="eyebrow">STOK SAAT INI</span><strong>{prep.stock} {prep.unit}</strong></div><span className={'prep-status large ' + stockTone(prep)}>{stockTone(prep) === 'ok' ? 'Stok aman' : stockTone(prep) === 'low' ? 'Perlu produksi' : 'Stok habis'}</span></div>
        <div className="prep-detail-tabs" role="tablist" aria-label="Detail prep">
          {([['overview', 'Ringkasan'], ['recipe', 'Resep'], ['production', 'Tambah stok'], ['history', 'Riwayat']] as const).map(([value, label]) => <button key={value} id={`prep-tab-${value}`} type="button" role="tab" aria-selected={prepDetailTab === value} aria-controls={`prep-panel-${value}`} className={prepDetailTab === value ? 'is-active' : ''} onClick={() => setPrepDetailTab(value)}>{label}</button>)}
        </div>

        {prepDetailTab === 'overview' && <div id="prep-panel-overview" aria-labelledby="prep-tab-overview" className="prep-detail-tab-panel" role="tabpanel">
          <div className="prep-modal-metrics"><div><span>Stok tersedia</span><strong>{prep.stock} {prep.unit}</strong></div><div><span>Hasil standar</span><strong>{prep.yieldQty} {prep.unit}</strong></div><div><span>HPP terakhir</span><strong>{prep.averageCost > 0 ? `${money(prep.averageCost)}/${prep.unit}` : 'Belum tercatat'}</strong></div><div><span>Komponen resep</span><strong>{prep.recipe.length} bahan</strong></div></div>
          <div className="prep-overview-note"><CookingPot size={18} /><div><b>{prep.name}</b><p>Gunakan tab Tambah stok untuk mencatat hasil produksi. Bahan baku dan HPP diperbarui otomatis.</p></div></div>
          {prep.products.length > 0 && <div className="prep-used-by"><span className="eyebrow">DIPAKAI PRODUK</span><div>{prep.products.map((item) => <span key={item.productId}>{item.productName}</span>)}</div></div>}
        </div>}

        {prepDetailTab === 'recipe' && <div id="prep-panel-recipe" aria-labelledby="prep-tab-recipe" className="prep-detail-tab-panel" role="tabpanel">
            <div className="prep-panel-head">
              <div><span className="eyebrow">RESEP</span><h3>Bahan untuk 1 hasil standar</h3></div>
              <span className="period-chip">{recipeDraft.length} bahan</span>
            </div>

            <form onSubmit={(event) => { event.preventDefault(); void saveRecipe(); }}>
              <RecipeBuilder key={selectedPrep} ingredients={ingredients} value={recipeDraft} onChange={(lines) => { setRecipeDraft(lines); setPrepDetailDirty(true); setUnsavedChanges(true); }} disabled={readOnly || savingRecipe} onPendingChange={() => { setPrepDetailDirty(true); setUnsavedChanges(true); }} />
              <FormError text={error} />
              {!readOnly && <div className="prep-panel-actions"><button className="button button-primary" type="submit" disabled={savingRecipe}><Check size={15} /> {savingRecipe ? 'Menyimpan…' : 'Simpan resep'}</button></div>}
            </form>
          </div>}

          {prepDetailTab === 'production' && <div id="prep-panel-production" aria-labelledby="prep-tab-production" className="prep-detail-tab-panel" role="tabpanel">
            <div className="prep-panel-head">
              <div><span className="eyebrow">PRODUKSI BATCH</span><h3>Tambah stok prep</h3></div>
              <span className="batch-badge">Produksi</span>
            </div>
            <p className="prep-panel-copy">Catat hasil masak yang benar-benar masuk stok. Target membantu melihat susut atau kelebihan hasil batch.</p>
            <div className="prep-production-summary">
              <div><span>Prep yang dibuat</span><strong>{prep.name}</strong></div>
              <div><span>Hasil standar</span><strong>{prep.yieldQty} {prep.unit}</strong></div>
              <div><span>HPP terakhir</span><strong>{prep.averageCost > 0 ? `${money(prep.averageCost)}/${prep.unit}` : 'Belum tercatat'}</strong></div>
            </div>
            <div className="prep-production-form">
              <Field label="Tanggal produksi"><FieldInput disabled={readOnly} type="date" value={batchDate} max={today()} onChange={(e) => { setBatchDate(e.target.value); setPrepDetailDirty(true); setUnsavedChanges(true); }} /></Field>
              <Field label="Target hasil"><FieldInput disabled={readOnly} type="number" min="0.001" step="0.001" value={targetQty} onChange={(e) => { setTargetQty(e.target.value); setPrepDetailDirty(true); setUnsavedChanges(true); }} placeholder={String(prep.yieldQty)} /></Field>
              <Field label="Hasil jadi"><FieldInput disabled={readOnly} type="number" min="0.001" step="0.001" value={actualQty} onChange={(e) => { setActualQty(e.target.value); setPrepDetailDirty(true); setUnsavedChanges(true); }} placeholder={prep.unit} /></Field>
              {!readOnly && <button className="button button-primary production-submit" type="button" disabled={!prep.recipe.length || savingBatch || !(Number(targetQty) > 0) || !(Number(actualQty) > 0)} onClick={() => void produce()}><CookingPot size={15} /> {savingBatch ? 'Mencatat…' : 'Catat produksi'}</button>}
            </div>
            {productionYield !== null && <div className={'prep-yield-preview ' + (productionYield < 100 ? 'is-below' : 'is-above')}>
              <div><span>Yield batch</span><strong>{productionYield.toFixed(1)}%</strong></div>
              <small>{Number(actualQty) < Number(targetQty) ? 'Ada susut ' + Math.abs(Number(targetQty) - Number(actualQty)).toFixed(3) + ' ' + prep.unit : Number(actualQty) > Number(targetQty) ? 'Hasil lebih ' + Math.abs(Number(actualQty) - Number(targetQty)).toFixed(3) + ' ' + prep.unit : 'Hasil sesuai target.'}</small>
            </div>}
            <div className="prep-production-note"><AlertCircle size={15} /><span>{prep.recipe.length ? 'Sistem mengurangi bahan baku dan menambah stok sebesar hasil jadi.' : 'Isi dan simpan resep di tab Resep sebelum mencatat produksi.'}</span></div>
            <FormError text={error} />
          </div>}

          {prepDetailTab === 'history' && <div id="prep-panel-history" aria-labelledby="prep-tab-history" className="prep-detail-tab-panel" role="tabpanel">
            <div className="prep-panel-head"><div><span className="eyebrow">RIWAYAT</span><h3>Batch produksi terakhir</h3></div><span className="period-chip">{prep.batches.length} batch</span></div>
            <div className="batch-filter-bar"><Field label="Dari tanggal"><FieldInput aria-label="Filter batch dari tanggal" type="date" value={batchStartDate} max={batchEndDate} onChange={(event) => { setBatchStartDate(event.target.value); setBatchPage(1); }} /></Field><Field label="Sampai tanggal"><FieldInput aria-label="Filter batch sampai tanggal" type="date" value={batchEndDate} min={batchStartDate || undefined} max={today()} onChange={(event) => { setBatchEndDate(event.target.value); setBatchPage(1); }} /></Field>{(batchStartDate || batchEndDate !== today()) && <button type="button" className="button button-quiet" onClick={() => { setBatchStartDate(''); setBatchEndDate(today()); setBatchPage(1); }}>Reset filter</button>}</div>
            {visibleBatches.length ? <><div className="prep-history compact">{visibleBatches.map((b) => <div className="prep-history-row" key={b.id}><div><b>{dateLabel(b.date)}</b><small>{b.batchNumber}</small></div><span>{b.actualQty} {prep.unit}</span><span>{b.yieldPercentage}% yield</span><strong>{money(b.unitCost)}/{prep.unit}</strong></div>)}</div><PaginationControls page={currentBatchPage} totalItems={filteredBatches.length} pageSize={batchPageSize} onPageChange={setBatchPage} label="batch" /></> : <Empty title={prep.batches.length ? "Batch tidak ditemukan" : "Belum ada produksi"} text={prep.batches.length ? "Coba rentang tanggal yang lain." : "Batch dari tab Tambah stok akan muncul di sini."} />}
          </div>}
        </div>
    </Modal>}

    <Card className="prep-product-card">
      <div className="prep-product-header">
        <div>
          <span className="eyebrow">PEMAKAIAN PER MENU</span>
          <h2>Atur prep untuk produk jualan</h2>
          <p>Tentukan prep yang ikut terpakai setiap kali menu terjual. Pemakaian otomatis mengurangi stok prep dan masuk ke HPP.</p>
        </div>
        <span className="prep-product-step">HPP menu</span>
      </div>
      <div className="prep-product-body">
        <div className="prep-product-picker">
          <Field label="Pilih menu"><FieldSelect value={productId} onChange={(e) => void loadProductPrep(e.target.value)} disabled={readOnly}><option value="">Pilih produk makanan...</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</FieldSelect></Field>
          {selectedProduct && <div className="prep-product-summary">
            <div><span>Harga jual</span><strong>{money(selectedProduct.sellingPrice)}</strong></div>
            <div><span>Komponen prep</span><strong>{productPrepDraft.length} item</strong></div>
          </div>}
        </div>
        {productId ? <div className="prep-product-editor">
          {productPrepDraft.length ? <>
            <div className="prep-product-list">
              {productPrepDraft.map((line, i) => {
                const linkedPrep = preps.find((p) => p.id === line.preparationId);
                const sameUnit = linkedPrep ? line.recipeUnit.toLowerCase() === linkedPrep.unit.toLowerCase() : false;
                const lineCost = sameUnit && linkedPrep ? Number(line.qtyRequired) * Number(linkedPrep.averageCost) : null;
                return <div className="prep-product-row" key={i}>
                  <div className="prep-product-line-main">
                    <span className="prep-row-number">{i + 1}</span>
                    <div>
                      <b>{linkedPrep?.name || 'Prep tidak ditemukan'}</b>
                      <small>Stok tersedia {linkedPrep?.stock ?? 0} {linkedPrep?.unit || line.recipeUnit}</small>
                    </div>
                  </div>
                  <Field label="Pemakaian per porsi"><FieldInput type="number" min="0.001" step="0.001" value={line.qtyRequired} onChange={(e) => setProductPrepDraft((x) => x.map((v, j) => j === i ? { ...v, qtyRequired: Number(e.target.value) } : v))} disabled={readOnly} /></Field>
                  <Field label="Satuan"><FieldInput value={line.recipeUnit} disabled={readOnly} onChange={(e) => setProductPrepDraft((x) => x.map((v, j) => j === i ? { ...v, recipeUnit: e.target.value } : v))} /></Field>
                  <div className="prep-product-line-cost">{lineCost !== null ? <><span>HPP prep</span><strong>{money(lineCost)}</strong></> : <><span>HPP prep</span><small>Konversi</small></>}</div>
                  {!readOnly && <button className="icon-button" type="button" aria-label="Hapus prep dari produk" onClick={() => setProductPrepDraft((x) => x.filter((_, j) => j !== i))}><Trash2 size={15} /></button>}
                </div>;
              })}
            </div>
            {!readOnly && <div className="prep-panel-actions">
              <button className="button button-secondary" type="button" onClick={() => {
                const p = preps[0];
                if (p) setProductPrepDraft((x) => [...x, { preparationId: p.id, qtyRequired: 1, recipeUnit: p.unit }]);
              }}><Plus size={15} /> Tambah prep</button>
              <button className="button button-primary" type="button" onClick={() => void saveProductPrep()}><Check size={15} /> Simpan pemakaian</button>
            </div>}
          </> : <Empty title="Belum ada prep untuk menu ini" text="Tambahkan prep yang benar-benar dipakai saat satu porsi/menu terjual." />}
        </div> : <div className="prep-product-empty"><CookingPot size={18} /><b>Pilih menu terlebih dahulu</b><span>Setelah dipilih, masukkan prep dan jumlah yang dipakai untuk satu porsi.</span></div>}
      </div>
    </Card>
  </div>;
}

function FnbControlPage({ readOnly = false }: { readOnly?: boolean }) {
  const fnbPageSize = 5;
  const stateQuery = useGetErpState();
  const [startDate,setStartDate]=useState(today());
  const [endDate,setEndDate]=useState(today());
  const [report,setReport]=useState<any>(null);
  const [reportLoading,setReportLoading]=useState(true);
  const [menuPage,setMenuPage]=useState(1);
  const [recipeVariancePage,setRecipeVariancePage]=useState(1);
  const [stockVariancePage,setStockVariancePage]=useState(1);
  const refresh=useRefresh();
  const [wasteDate,setWasteDate]=useState(today());
  const [expenseDate,setExpenseDate]=useState(today());
  const [wasteBusy,setWasteBusy]=useState(false);
  const [expenseBusy,setExpenseBusy]=useState(false);
  const wasteLock=useRef(false), expenseLock=useRef(false);
  const reportRequest=useRef(0);
  const [wasteFeedback,setWasteFeedback]=useState('');
  const [expenseFeedback,setExpenseFeedback]=useState('');
  const [wasteSubmitError,setWasteSubmitError]=useState('');
  const [expenseSubmitError,setExpenseSubmitError]=useState('');
  const [wasteType,setWasteType]=useState<'ingredient'|'preparation'>('ingredient');
  const [wasteItem,setWasteItem]=useState('');
  const [wasteQty,setWasteQty]=useState('');
  const [wasteReason,setWasteReason]=useState('Basi / rusak');
  const [expenseCategory,setExpenseCategory]=useState('Gas');
  const [expenseDescription,setExpenseDescription]=useState('');
  const [expenseAmount,setExpenseAmount]=useState('');
  const [expenseBusinessType,setExpenseBusinessType]=useState<'Makanan'|'Parfum'|'Bersama'>('Makanan');
  const [error,setError]=useState('');

  const load=useCallback(async()=>{
    const request=++reportRequest.current;
    try{
      setReportLoading(true);
      setError('');
      const r=await fetch(`/api/erp/fnb-report?startDate=${startDate}&endDate=${endDate}`,{headers:authHeaders()});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'Gagal memuat laporan F&B.');
      if(request!==reportRequest.current) return;
      setReport(d);
      setMenuPage(1); setRecipeVariancePage(1); setStockVariancePage(1);
    }catch(e){if(request===reportRequest.current){setReport(null);setError(errText(e));}}
    finally{if(request===reportRequest.current)setReportLoading(false);}
  },[startDate,endDate]);

  useEffect(()=>{void load();},[load]);

  const ingredients=stateQuery.data?.ingredients.filter(x=>x.active !== false && x.stockType==='Makanan')??[];
  const prepQuery=usePreparationReview();
  const preps=(prepQuery.data??[]).filter(x=>x.active);
  const items=wasteType==='ingredient'?ingredients:preps;
  const selectedWaste=items.find(item=>String(item.id)===wasteItem);
  const maxWaste=selectedWaste ? Math.max(0,selectedWaste.stock) : 0;
  const tooMuchWaste=Boolean(selectedWaste && Number(wasteQty)>maxWaste);
  const validDate=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<=today();
  const validWaste=Boolean(selectedWaste && validDate(wasteDate) && Number(wasteQty)>0 && !tooMuchWaste && wasteReason.trim());
  const validExpense=Boolean(validDate(expenseDate) && expenseCategory.trim() && expenseDescription.trim() && Number(expenseAmount)>0);

  const addWaste=async()=>{
    if(readOnly||wasteLock.current||!validWaste) return;
    wasteLock.current=true;setWasteBusy(true);setWasteFeedback('');setWasteSubmitError('');
    try{
      const r=await fetch('/api/erp/waste',{method:'POST',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({
        date:wasteDate,itemType:wasteType,itemId:Number(wasteItem),quantity:Number(wasteQty),reason:wasteReason.trim()
      })});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'Gagal mencatat waste.');
      setWasteFeedback(`Waste dicatat untuk ${dateLabel(wasteDate)}.`);
      setWasteQty('');setWasteItem('');refresh();await load();
    }catch(e){setWasteSubmitError(errText(e));refresh();}
    finally{wasteLock.current=false;setWasteBusy(false);}
  };

  const addExpense=async()=>{
    if(readOnly||expenseLock.current||!validExpense) return;
    expenseLock.current=true;setExpenseBusy(true);setExpenseFeedback('');setExpenseSubmitError('');
    try{
      const r=await fetch('/api/erp/expenses',{method:'POST',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({
        date:expenseDate,category:expenseCategory.trim(),description:expenseDescription.trim(),amount:Number(expenseAmount),businessType:expenseBusinessType
      })});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'Gagal mencatat biaya.');
      setExpenseFeedback(`Pengeluaran dicatat untuk ${dateLabel(expenseDate)}.`);
      setExpenseDescription('');setExpenseAmount('');await load();
    }catch(e){setExpenseSubmitError(errText(e));}
    finally{expenseLock.current=false;setExpenseBusy(false);}
  };

  const fnbUnverified=Number(report?.unverifiedCostLines ?? 0);
  const recordedFc=Number(report?.recordedFoodCostPercentage)||0;
  const menuCount=report?.menus?.length||0;
  const recipeVariance=report?.recipeUsageVariance||[];
  const stockVariance=report?.stockOpnameVariance||[];

  return <div className="page-stack fnb-page">
    <PageHeading kicker="KONTROL F&B" title="Kontrol F&B" note="Lihat kesehatan usaha, menu paling untung, dan kebocoran biaya tanpa harus membaca laporan panjang." />

    <Card className="fnb-period">
      <div className="fnb-period-title">
        <CalendarDays size={17}/>
        <div><b>Periode</b><span>{dateLabel(startDate)} — {dateLabel(endDate)}</span></div>
      </div>
      <div className="fnb-period-fields">
        <Field label="Dari"><FieldInput type="date" value={startDate} max={endDate} onChange={e=>setStartDate(e.target.value)}/></Field>
        <Field label="Sampai"><FieldInput type="date" value={endDate} min={startDate} max={today()} onChange={e=>setEndDate(e.target.value)}/></Field>
      </div>
    </Card>

    {error&&<div className="error-panel"><AlertCircle size={20}/><div><b>Terjadi kendala</b><p>{error}</p></div></div>}

    {reportLoading ? <FnbLoadingPanel /> : report&&<>
      <div className="fnb-kpi-grid">
        <Card className="fnb-kpi"><span>PENJUALAN</span><strong>{money(report.revenue)}</strong><small>{report.menus?.reduce((n:any,m:any)=>n+Number(m.quantity||0),0)||0} porsi terjual</small></Card>
        <Card className="fnb-kpi"><span>HPP TERCATAT</span><strong>{money(report.recordedCogs)}</strong><small>Food cost tercatat {recordedFc}%</small></Card>
        <Card className="fnb-kpi"><span>WASTE</span><strong>{money(report.wasteCost)}</strong><small>{report.wasteCount} catatan</small></Card>
        <Card className="fnb-kpi fnb-kpi-primary"><span>LABA BERSIH</span><strong>{fnbUnverified ? 'Belum valid' : money(report.netProfit)}</strong><small>Biaya {money(report.operatingExpenses)} · alokasi bersama {Number(report.sharedExpenseAllocationRate)||0}%</small></Card>
      </div>
      {fnbUnverified>0&&<div className="warning-panel" role="status"><AlertCircle size={18}/><div><b>Laba F&amp;B belum terverifikasi</b><p>{fnbUnverified} baris penjualan punya HPP historis yang belum bisa dipastikan. Angka biaya tercatat bukan biaya final.</p></div></div>}
      {Number(report.unallocatedSharedExpenses)>0&&<div className="warning-panel" role="status"><AlertCircle size={18}/><div><b>Biaya bersama belum dialokasikan</b><p>{money(report.unallocatedSharedExpenses)} tidak masuk laba bersih F&amp;B karena periode ini belum memiliki omzet sebagai dasar alokasi.</p></div></div>}
      {Number(report.incompleteSnapshotLines)>0&&<div className="warning-panel" role="status"><AlertCircle size={18}/><div><b>Snapshot historis belum lengkap</b><p>{report.incompleteSnapshotLines} baris penjualan lama tidak memiliki snapshot resep lengkap. Cakupan laporan {Number(report.snapshotCoverage)||0}%; sistem tidak memakai resep terkini sebagai pengganti.</p></div></div>}

      <Card className="fnb-score-card">
        <div className="fnb-score-head">
          <div><span className="eyebrow">FOOD COST</span><h2>Komposisi biaya penjualan</h2></div>
          <div className="fnb-score-badge good">Tercatat</div>
        </div>
        <div className="fnb-score-body">
          <div className="fnb-score-number"><strong>{fnbUnverified ? 'Belum valid' : `${recordedFc}%`}</strong><span>tercatat</span></div>
          <div className="fnb-score-compare">
            <div className="fnb-score-line"><span>HPP transaksi <b>{recordedFc}%</b></span><span>Dari omzet periode</span></div>
            <div className="fnb-score-track"><span style={{width:`${Math.min(100,Math.max(0,recordedFc))}%`}}/></div>
            <div className="fnb-score-foot"><span>Basis perhitungan</span><b>Snapshot HPP saat penjualan</b></div>
          </div>
          <div className="fnb-score-side"><span>LABA KOTOR</span><strong>{fnbUnverified ? 'Belum valid' : money(report.grossProfit)}</strong><small>{fnbUnverified ? 'HPP historis belum lengkap' : `${Number(report.revenue)>0?((Number(report.grossProfit)/Number(report.revenue))*100).toFixed(1):'0.0'}% margin`}</small></div>
        </div>
        <p className="helper-text fnb-note">HPP tercatat berasal dari snapshot transaksi penjualan, bukan hasil pengukuran stok fisik. Selisih inventaris ditampilkan terpisah pada Recipe Usage Variance dan Stock Opname Variance.</p>
      </Card>

      <Card className="fnb-section-card">
        <div className="fnb-section-head">
          <div><span className="eyebrow">MENU</span><h2>Menu paling menghasilkan</h2></div>
          <span className="fnb-count">{menuCount} menu</span>
        </div>
        {menuCount>0 ? <><div className="fnb-menu-list">{report.menus.slice((menuPage-1)*fnbPageSize,menuPage*fnbPageSize).map((m:any,i:number)=><div className="fnb-menu-row" key={m.productId}>
          <div className="fnb-menu-rank">{(menuPage-1)*fnbPageSize+i+1}</div>
          <div className="fnb-menu-name"><b>{m.productName}</b><small>{m.quantity} terjual · food cost {m.foodCostPercentage}%</small></div>
          <div className="fnb-menu-cost"><span>Penjualan</span><b>{money(m.revenue)}</b></div>
          <div className="fnb-menu-cost"><span>HPP tercatat</span><b>{money(m.recordedCogs)}</b></div>
          <div className="fnb-menu-profit"><span>Laba kotor</span><b>{m.unverifiedCostLines ? 'Belum valid' : money(m.grossProfit)}</b></div>
        </div>)}</div><PaginationControls page={menuPage} totalItems={menuCount} pageSize={fnbPageSize} onPageChange={setMenuPage} label="menu" /></> : <div className="fnb-empty">Belum ada penjualan pada periode ini.</div>}
      </Card>

      <Card className="fnb-section-card">
        <div className="fnb-section-head">
          <div><span className="eyebrow">RECIPE USAGE VARIANCE</span><h2>Pemakaian aktual vs teoritis</h2><p>Teoritis memakai snapshot resep saat penjualan; nilai rupiah memakai HPP saat transaksi.</p></div>
          <span className="fnb-count">Harga saat transaksi</span>
        </div>
        <div className="fnb-variance-list">{recipeVariance.slice((recipeVariancePage-1)*fnbPageSize,recipeVariancePage*fnbPageSize).map((v:any)=><div className="fnb-variance-row" key={v.itemType+'-'+v.itemId}>
          <div><b>{v.itemName}</b><small>{v.itemType==='preparation'?'Prep':'Bahan'} · {v.unit}</small></div>
          <span>{v.actualQty}</span><span>{v.theoreticalQty}</span>
          <strong className={Number(v.varianceQty)>0?'is-warning':'is-ok'}>{Number(v.varianceQty)>0?'+':''}{v.varianceQty} {v.unit}</strong>
          <b>{money(v.varianceCost)}</b>
        </div>)}</div>
        <div className="fnb-variance-labels"><span>ITEM</span><span>AKTUAL</span><span>TEORITIS</span><span>SELISIH</span><span>DAMPAK</span></div>
        <PaginationControls page={recipeVariancePage} totalItems={recipeVariance.length} pageSize={fnbPageSize} onPageChange={setRecipeVariancePage} label="item" />
        <p className="helper-text fnb-note">Variance positif berarti nilai pemakaian aktual lebih tinggi dari kebutuhan snapshot resep. Prep yang dibuat sebelum periode juga bisa memengaruhi angka ini.</p>
      </Card>

      <Card className="fnb-section-card">
        <div className="fnb-section-head">
          <div><span className="eyebrow">STOCK OPNAME VARIANCE</span><h2>Stok fisik vs sistem</h2><p>Selisih dan nilai rupiah diambil dari adjustment saat opname.</p></div>
          <span className="fnb-count">Fisik − sistem</span>
        </div>
        {stockVariance.length ? <><div className="table-scroll"><table><thead><tr><th>TANGGAL</th><th>ITEM</th><th>STOK SISTEM</th><th>STOK FISIK</th><th>VARIANCE QTY</th><th>HPP SAAT OPNAME</th><th>VARIANCE RUPIAH</th></tr></thead><tbody>{stockVariance.slice((stockVariancePage-1)*fnbPageSize,stockVariancePage*fnbPageSize).map((v:any)=><tr key={`${v.itemType}-${v.itemId}-${v.movementId}`}>
          <td>{dateLabel(v.date)}</td><td><b>{v.itemName}</b><small className="muted">{v.itemType==='preparation'?'Preparation':'Ingredient'} · {v.unit}</small></td>
          <td>{v.systemStock} {v.unit}</td><td>{v.physicalStock} {v.unit}</td><td>{Number(v.varianceQty)>0?'+':''}{v.varianceQty} {v.unit}</td>
          <td>{v.unitCost == null ? '—' : money(v.unitCost)}</td><td>{v.varianceValue == null ? '—' : money(v.varianceValue)}</td>
        </tr>)}</tbody></table></div><PaginationControls page={stockVariancePage} totalItems={stockVariance.length} pageSize={fnbPageSize} onPageChange={setStockVariancePage} label="hasil opname" /></> : <Empty title="Belum ada hasil opname pada periode ini" text="Hasil opname akan tampil sesuai tanggal adjustment." />}
      </Card>

    </>}
      <div className="fnb-action-grid">
        <Card className="fnb-action-card">
          <div className="fnb-action-head"><div className="fnb-action-icon"><Trash2 size={17}/></div><div><span className="eyebrow">WASTE</span><h2>Catat yang terbuang</h2><p>Bahan atau prep yang sudah tidak bisa digunakan.</p></div></div>
          <div className="fnb-form-grid">
            <Field label="Tanggal waste"><FieldInput required type="date" max={today()} disabled={readOnly||wasteBusy} value={wasteDate} onChange={e=>setWasteDate(e.target.value)} /></Field>
            <Field label="Jenis"><select disabled={readOnly||wasteBusy} className="input" value={wasteType} onChange={e=>{setWasteType(e.target.value as 'ingredient'|'preparation');setWasteItem('')}}><option value="ingredient">Bahan</option><option value="preparation">Prep</option></select></Field>
            <Field label="Item"><select aria-label="Item waste" disabled={readOnly||wasteBusy} className="input" value={wasteItem} onChange={e=>setWasteItem(e.target.value)}><option value="">Pilih item...</option>{items.map(x=><option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}</select></Field>
            <Field label="Jumlah"><FieldInput disabled={readOnly||wasteBusy} type="number" min="0.001" max={selectedWaste ? maxWaste : undefined} step="0.001" value={wasteQty} onChange={e=>setWasteQty(e.target.value)} placeholder="0" /></Field>
            <Field label="Alasan"><FieldInput disabled={readOnly||wasteBusy} value={wasteReason} onChange={e=>setWasteReason(e.target.value)} /></Field>
          </div>
          {selectedWaste && <p className="helper-text">Stok tersedia: {maxWaste} {selectedWaste.unit}</p>}
          {tooMuchWaste && <FormError text="Jumlah waste melebihi stok yang tersedia." />}
          <FormError text={wasteSubmitError} />
          {wasteFeedback && <p className="success-message" role="status">{wasteFeedback}</p>}
          <button disabled={readOnly||wasteBusy||!validWaste} className="button button-primary fnb-action-button" type="button" onClick={()=>void addWaste()}><Trash2 size={15}/> {wasteBusy ? 'Mencatat…' : 'Catat waste'}</button>
        </Card>

        <Card className="fnb-action-card">
          <div className="fnb-action-head"><div className="fnb-action-icon"><ReceiptText size={17}/></div><div><span className="eyebrow">BIAYA USAHA</span><h2>Catat pengeluaran</h2><p>Gas, listrik, air, transport, dan biaya di luar bahan.</p></div></div>
          <div className="fnb-form-grid">
            <Field label="Tanggal pengeluaran"><FieldInput required type="date" max={today()} disabled={readOnly||expenseBusy} value={expenseDate} onChange={e=>setExpenseDate(e.target.value)} /></Field>
            <Field label="Untuk lini"><select disabled={readOnly||expenseBusy} className="input" value={expenseBusinessType} onChange={e=>setExpenseBusinessType(e.target.value as 'Makanan'|'Parfum'|'Bersama')}><option value="Makanan">F&amp;B</option><option value="Parfum">Parfum</option><option value="Bersama">Bersama</option></select></Field>
            <Field label="Kategori"><FieldInput disabled={readOnly||expenseBusy} value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)} placeholder="Gas, listrik, air..." /></Field>
            <Field label="Keterangan"><FieldInput disabled={readOnly||expenseBusy} value={expenseDescription} onChange={e=>setExpenseDescription(e.target.value)} placeholder="Contoh: isi ulang gas" /></Field>
            <Field label="Nominal"><FieldInput disabled={readOnly||expenseBusy} type="number" min="1" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)} placeholder="0" /></Field>
          </div>
          <FormError text={expenseSubmitError} />
          {expenseFeedback && <p className="success-message" role="status">{expenseFeedback}</p>}
          <button disabled={readOnly||expenseBusy||!validExpense} className="button button-primary fnb-action-button" type="button" onClick={()=>void addExpense()}><ReceiptText size={15}/> {expenseBusy ? 'Menyimpan…' : 'Simpan pengeluaran'}</button>
        </Card>
      </div>
  </div>;
}

function AppContent({ onLogout, user }: { onLogout: () => void; user: AppUser }) {
  const query = useGetErpState();
  const health = useHealthCheck();
  const state = query.data;
  const fallback: ErpState = { dataStatus: 'ready', generatedAt: new Date().toISOString(), ingredients: [], products: [], recipes: [], recentPurchases: [], recentSales: [], today: { date: today(), revenue: 0, costOfGoodsSold: 0, purchases: 0, grossProfit: 0 }, lowStockCount: 0 };
  const shared = state || fallback;
  const retry = () => void query.refetch();
  const statePage = (content: React.ReactNode) => !state && query.isLoading
    ? <LoadingPanel />
    : !state && query.isError
      ? <StateErrorPanel error={query.error} retry={retry} />
      : content;
  return <Shell connected={health.isSuccess} onLogout={onLogout} user={user}>
    {state && query.isError && <StaleStatePanel error={query.error} generatedAt={state.generatedAt} retry={retry} />}
    <ErrorBoundary resetKey="routes"><Switch>
    <Route path="/">{statePage(<Dashboard state={state} retry={retry} />)}</Route>
    <Route path="/stok">{statePage(<StockPage ingredients={shared.ingredients} stockType="Makanan" readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/stok/makanan">{statePage(<StockPage ingredients={shared.ingredients} stockType="Makanan" readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/stok/parfum">{statePage(<StockPage ingredients={shared.ingredients} stockType="Parfum" readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/produk">{statePage(<ProductPage state={shared} businessType="Makanan" readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/produk/makanan">{statePage(<ProductPage state={shared} businessType="Makanan" readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/produk/parfum">{statePage(<ProductPage state={shared} businessType="Parfum" readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/belanja">{statePage(<PurchasePage ingredients={shared.ingredients} readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/penjualan">{statePage(<SalePage state={shared} role={user.role} />)}</Route>
    <Route path="/prep">{statePage(<PrepPage readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/kontrol-fnb">{statePage(<FnbControlPage readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/opname">{statePage(<StockCountPage ingredients={shared.ingredients} readOnly={user.role === 'testing'} />)}</Route>
    <Route path="/laporan">{<ReportPage isAdmin={user.role === 'admin'} />}</Route>
    <Route path="/users">{user.role === 'admin' ? <UsersPage /> : <div className="error-panel"><Shield size={20} /><div><b>Akses khusus admin</b><p>Akun testing hanya dapat melihat data ERP.</p></div></div>}</Route>

    <Route>{<div className="not-found"><span className="eyebrow">HALAMAN TIDAK ADA</span><h1>Sepertinya tersesat.</h1><Link href="/" className="inline-link">Kembali ke ringkasan <ArrowRight size={16} /></Link></div>}</Route>
  </Switch></ErrorBoundary></Shell>;
}

function AppRoutes({ isAuthenticated, authReady, user, setupAvailable, onLogin, onSetup, usernameInput, setUsernameInput, passwordInput, setPasswordInput, errorMsg, loginPending, onLogout }: {
  isAuthenticated: boolean; authReady: boolean; user: AppUser | null; setupAvailable: boolean;
  onLogin: (e: React.FormEvent) => void; onSetup: (username: string, password: string, bootstrapToken: string) => void;
  usernameInput: string; setUsernameInput: (val: string) => void; passwordInput: string;
  setPasswordInput: (val: string) => void; errorMsg: string; loginPending: boolean; onLogout: () => void;
}) {
  const [location, setLocation] = useLocation();
  const redirectTarget = !authReady
    ? null
    : !isAuthenticated && location !== '/login'
      ? '/login'
      : isAuthenticated && (location === '/login' || (user?.role !== 'admin' && location === '/users'))
        ? '/'
        : null;

  useEffect(() => {
    if (redirectTarget) setLocation(redirectTarget);
  }, [redirectTarget, setLocation]);

  if (!authReady) return <LoadingPanel />;
  if (redirectTarget) return <LoadingPanel />;
  if (!isAuthenticated) return <LoginPage onLogin={onLogin} onSetup={onSetup} setupAvailable={setupAvailable}
    usernameInput={usernameInput} setUsernameInput={setUsernameInput} passwordInput={passwordInput}
    setPasswordInput={setPasswordInput} errorMsg={errorMsg} loginPending={loginPending} />;
  return user ? <AppContent onLogout={onLogout} user={user} /> : <LoadingPanel />;
}

const AUTO_LOGOUT_MS = 20 * 60 * 1000;
const LAST_ACTIVITY_KEY = 'kasapink_last_activity';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [setupAvailable, setSetupAvailable] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loginPending, setLoginPending] = useState(false);
  const logoutPending = useRef(false);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('kasapink_token');
    localStorage.removeItem('kasapink_user');
    localStorage.removeItem('kasapink_auth');
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    client.clear();
    setCurrentUser(null);
    setIsAuthenticated(false);
  }, []);

  const handleAccountLogout = useCallback(async () => {
    if (logoutPending.current) return;
    logoutPending.current = true;
    try {
      const response = await fetch('/api/logout', {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok && response.status !== 401) throw new Error('Logout gagal.');
      handleLogout();
    } catch {
      window.alert('Belum dapat mengakhiri sesi di server. Periksa koneksi dan coba lagi.');
    } finally {
      logoutPending.current = false;
    }
  }, [handleLogout]);

  const saveSession = useCallback((data: { token: string; user: AppUser }) => {
    client.clear();
    localStorage.setItem('kasapink_user', JSON.stringify(data.user));
    localStorage.setItem('kasapink_auth', 'true');
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    setCurrentUser(data.user);
    setIsAuthenticated(true);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const setupResponse = await fetch('/api/setup/status');
        const setup = await setupResponse.json().catch(() => ({}));
        if (active) setSetupAvailable(Boolean(setup.needsAdmin && setup.setupEnabled));
        const lastActivity = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
        if (!Number.isFinite(lastActivity) || Date.now() - lastActivity >= AUTO_LOGOUT_MS) {
          handleLogout();
          return;
        }
        const response = await fetch('/api/me', { credentials: 'include' });
        if (!response.ok) { handleLogout(); return; }
        const data = await response.json();
        if (active) {
          localStorage.setItem('kasapink_user', JSON.stringify(data.user));
          setCurrentUser(data.user);
          setIsAuthenticated(true);
        }
      } catch {
        handleLogout();
      } finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => { active = false; };
  }, [handleLogout]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault(); setErrorMsg('');
    setLoginPending(true);
    try {
      const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: usernameInput.trim(), password: passwordInput }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Login gagal.');
      saveSession(data);
      setUsernameInput(''); setPasswordInput('');
    } catch (error) { setErrorMsg(errText(error)); }
    finally { setLoginPending(false); }
  };

  const handleSetup = async (username: string, password: string, bootstrapToken: string) => {
    setErrorMsg('');
    try {
      const response = await fetch('/api/setup/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, bootstrapToken }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Gagal membuat admin.');
      saveSession(data);
      setSetupAvailable(false);
    } catch (error) { setErrorMsg(errText(error)); }
  };

  useEffect(() => {
    if (!isAuthenticated) return;

    let timeoutId: number;
    const expireIfIdle = () => {
      const lastActivity = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
      const remaining = AUTO_LOGOUT_MS - (Date.now() - lastActivity);
      if (!Number.isFinite(lastActivity) || remaining <= 0) {
        handleLogout();
        return;
      }
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(expireIfIdle, remaining);
    };
    const recordActivity = () => {
      const lastActivity = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
      if (Number.isFinite(lastActivity) && Date.now() - lastActivity >= AUTO_LOGOUT_MS) {
        handleLogout();
        return;
      }
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
      expireIfIdle();
    };
    const syncAcrossTabs = (event: StorageEvent) => {
      if (event.key === LAST_ACTIVITY_KEY) expireIfIdle();
      if (event.key === 'kasapink_token' && !event.newValue) handleLogout();
    };

    expireIfIdle();
    window.addEventListener('pointerdown', recordActivity);
    window.addEventListener('keydown', recordActivity);
    window.addEventListener('touchstart', recordActivity);
    window.addEventListener('wheel', recordActivity);
    window.addEventListener('storage', syncAcrossTabs);
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('pointerdown', recordActivity);
      window.removeEventListener('keydown', recordActivity);
      window.removeEventListener('touchstart', recordActivity);
      window.removeEventListener('wheel', recordActivity);
      window.removeEventListener('storage', syncAcrossTabs);
    };
  }, [isAuthenticated, handleLogout]);

  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <AppRoutes isAuthenticated={isAuthenticated} authReady={authReady} user={currentUser}
            setupAvailable={setupAvailable} onLogin={handleLogin} onSetup={handleSetup}
            usernameInput={usernameInput} setUsernameInput={setUsernameInput}
            passwordInput={passwordInput} setPasswordInput={setPasswordInput}
            errorMsg={errorMsg} loginPending={loginPending} onLogout={() => { void handleAccountLogout(); }} />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
