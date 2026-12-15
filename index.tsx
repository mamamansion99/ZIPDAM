import React, { useState, useEffect, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { Header } from './components/Header';
import { BrowseView } from './components/BrowseView';
import { ReorderRow } from './components/ReorderRow';
import { StickyCartBar } from './components/StickyCartBar';
import { CartProvider } from './components/CartContext';
import { FavoritesProvider } from './components/FavoritesContext';
import { Toast } from './components/Toast';
import { CartSheet } from './components/CartSheet';
import { OrderSuccess } from './components/OrderSuccess';
import { ProfileSheet } from './components/ProfileSheet';
import { GiveawaySheet } from './components/GiveawaySheet';
import { readCachedAdminStatus } from './lib/adminStatus';
import { TH } from './lib/i18n';
import { Product } from './types';
import { getLiffAuth, initializeLiffAuth } from './lib/liffAuth';
import { PAGE_WIDTH } from './lib/tokens';

type CatalogStatus = 'loading' | 'ready' | 'error';

const CATALOG_TIMEOUT_MS = 40_000;

function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [status, setStatus] = useState<CatalogStatus>('loading');
  const [profile, setProfile] = useState<{ displayName?: string; pictureUrl?: string }>({});
  const [profileOpen, setProfileOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(readCachedAdminStatus);
  const [giveawayOpen, setGiveawayOpen] = useState(false);

  // CartSheet ตรวจสิทธิ์แอดมินตอนโหลดแล้วส่ง event นี้ — ใช้ผลเดียวกันแสดงปุ่มแจกของ
  useEffect(() => {
    const sync = () => setIsAdmin(readCachedAdminStatus());
    window.addEventListener('zipdam-admin-change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('zipdam-admin-change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    const existing = getLiffAuth();
    if (existing.displayName || existing.lineUserId) {
      setProfile({ displayName: existing.displayName, pictureUrl: existing.pictureUrl });
    }

    const liffId = (import.meta as any).env?.VITE_LIFF_ID || (window as any)?.NEXT_PUBLIC_LIFF_ID || '2008727011-FNiAJIzb';
    let cancelled = false;
    if (!liffId) return;

    (async () => {
      try {
        const auth = await initializeLiffAuth(liffId);
        if (!cancelled && auth) {
          setProfile({
            displayName: auth.displayName,
            pictureUrl: auth.pictureUrl,
          });
        }
      } catch (err) {
        console.error('LIFF init failed', err);
      }
    })();

    return () => { cancelled = true; };
  }, []);

  const loadCatalog = useCallback(async () => {
    setStatus('loading');
    // Without a deadline a stalled backend leaves the skeleton up forever.
    // A cold Apps Script call has been measured at ~33s, so leave headroom.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CATALOG_TIMEOUT_MS);
    try {
      const res = await fetch('/api/catalog', { signal: controller.signal });
      const data = await res.json();
      if (!res.ok || data?.ok === false || !Array.isArray(data?.products)) {
        throw new Error(data?.error || 'CATALOG_UNAVAILABLE');
      }
      setProducts(data.products);
      setStatus('ready');
    } catch (err) {
      // Showing sample products here would hide a real outage behind a
      // storefront that looks fine, so fail loudly instead.
      console.error('Failed to load catalog', err);
      setProducts([]);
      setStatus('error');
    } finally {
      clearTimeout(timer);
    }
  }, []);

  useEffect(() => { loadCatalog(); }, [loadCatalog]);

  // Mirrors the real 2-column grid so nothing jumps when the catalog lands.
  const renderSkeleton = () => (
    <div className="px-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" aria-hidden="true">
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="bg-white border border-zipdam-border rounded-2xl p-3 shadow-sm animate-pulse">
          <div className="aspect-square w-full rounded-xl bg-zipdam-border/40 mb-3"></div>
          <div className="h-3 w-4/5 bg-zipdam-border/50 rounded mb-2"></div>
          <div className="h-3 w-2/5 bg-zipdam-border/30 rounded mb-4"></div>
          <div className="h-5 w-1/2 bg-zipdam-border/40 rounded"></div>
        </div>
      ))}
    </div>
  );

  const renderError = () => (
    <div className="px-4">
      <div className="bg-white border border-zipdam-border rounded-2xl p-6 text-center shadow-sm">
        <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-zipdam-surface2 flex items-center justify-center text-zipdam-danger">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          </svg>
        </div>
        <h2 className="font-bold text-zipdam-text mb-1">{TH.catalogErrorTitle}</h2>
        <p className="text-sm text-zipdam-muted mb-4">{TH.catalogErrorMessage}</p>
        <button
          onClick={loadCatalog}
          className="bg-zipdam-gradient text-white font-bold text-sm rounded-xl h-11 px-6 shadow-md shadow-zipdam-gold/30"
        >
          {TH.retry}
        </button>
      </div>
    </div>
  );

  return (
    <CartProvider products={products} catalogReady={status === 'ready'}>
      <FavoritesProvider>
      <main className="min-h-screen pb-24 relative bg-zipdam-bg font-sans text-zipdam-text">
        <Header
          displayName={profile.displayName}
          pictureUrl={profile.pictureUrl}
          onProfileClick={() => setProfileOpen(true)}
          onGiveawayClick={isAdmin && status === 'ready' ? () => setGiveawayOpen(true) : undefined}
        />
        <div className={PAGE_WIDTH}>

          <div className="mt-4 space-y-4">
            {status === 'loading' && renderSkeleton()}
            {status === 'error' && renderError()}
            {status === 'ready' && (
              <>
                <ReorderRow products={products} />
                <BrowseView products={products} />
              </>
            )}
          </div>
        </div>

        <StickyCartBar />
        <Toast />
        <CartSheet />
        <OrderSuccess />
        <ProfileSheet
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          products={products}
          displayName={profile.displayName}
          pictureUrl={profile.pictureUrl}
        />
        {isAdmin && (
          <GiveawaySheet open={giveawayOpen} onClose={() => setGiveawayOpen(false)} products={products} />
        )}
      </main>
      </FavoritesProvider>
    </CartProvider>
  );
}

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = createRoot(rootElement);
  const render = () => root.render(<App />);
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('preview')) {
    import('./lib/devPreview').then(({ startDevPreview }) => {
      startDevPreview();
      render();
    });
  } else {
    render();
  }
}
