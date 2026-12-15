import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Product, AdminCustomer, AdminStore } from '../types';
import { ProductImage } from './ProductImage';
import { packLabel, sizeLabel } from '../lib/product';
import { cn } from '../lib/tokens';
import {
  isExpiredLineTokenError,
  LiffReauthStartedError,
  requireLiffAuth,
  restartLiffAuth,
} from '../lib/liffAuth';

/**
 * แจกของฟรี (แอดมินเท่านั้น): แตะแถวสินค้าเพื่อเพิ่มจำนวน ใส่ผู้รับหรือไม่ก็ได้ แล้วบันทึก
 * หลังบ้านเก็บเป็นออเดอร์ GIVEAWAY ราคา 0 → ระบบตัดสต๊อก BigSeller ให้เอง และรายงานกำไรแยกเป็นค่าของแจก
 */

interface GiveawayRecord {
  orderId: string;
  createdAt: string;
  who: string;
  cancelled: boolean;
  canCancel: boolean;
  items: { SKU: string; Name: string; qty: number }[];
  units: number;
  cost: number;
}

interface GiveawaySheetProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
}

const BRAND_ORDER = ['Onetouch', 'Okamoto', 'Durex'];
const GEL_GROUP = 'เจล';

const sizeNumber = (size: string) => {
  const m = size.match(/([0-9]+(?:\.[0-9]+)?)/);
  return m ? parseFloat(m[1]) : Number.POSITIVE_INFINITY;
};

const baht = (value: number) => `฿${Math.round(value).toLocaleString('th-TH')}`;

const timeLabel = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

async function postAdmin(action: string, extra: Record<string, unknown> = {}) {
  const { idToken, lineUserId, displayName } = await requireLiffAuth();
  const response = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, idToken, lineUserId, displayName, ...extra }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    if (isExpiredLineTokenError(data.error)) await restartLiffAuth();
    throw new Error(data.error || 'ทำรายการไม่สำเร็จ');
  }
  return data;
}

export const GiveawaySheet: React.FC<GiveawaySheetProps> = ({ open, onClose, products }) => {
  const [qty, setQty] = useState<Record<string, number>>({});
  const [who, setWho] = useState('');
  const [directory, setDirectory] = useState<{ stores: AdminStore[]; customers: AdminCustomer[] } | null>(null);
  const [recent, setRecent] = useState<GiveawayRecord[]>([]);
  const [month, setMonth] = useState<{ units: number; cost: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const groups = useMemo(() => {
    const byGroup = new Map<string, Product[]>();
    products.forEach(p => {
      const key = p.type === 'Gel' ? GEL_GROUP : p.brand;
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key)!.push(p);
    });
    const order = [
      ...BRAND_ORDER,
      ...Array.from(byGroup.keys()).filter(k => !BRAND_ORDER.includes(k) && k !== GEL_GROUP).sort(),
      GEL_GROUP,
    ];
    return order
      .filter(k => byGroup.has(k))
      .map(k => ({
        key: k,
        items: byGroup.get(k)!.slice().sort((a, b) =>
          Number(!!a.soldOut) - Number(!!b.soldOut) ||
          sizeNumber(a.size) - sizeNumber(b.size) ||
          (a.bestSellerRank ?? Infinity) - (b.bestSellerRank ?? Infinity) ||
          a.name.localeCompare(b.name, 'th')),
      }));
  }, [products]);

  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const picked = (Object.entries(qty) as [string, number][]).filter(([, n]) => n > 0);
  const totalUnits = picked.reduce((sum, [, n]) => sum + n, 0);

  // ตัวเลือกผู้รับ: "ชื่อ · ร้าน" ของลูกค้า และชื่อร้าน (พิมพ์อย่างอื่นก็ได้)
  const whoOptions = useMemo(() => {
    if (!directory) return [] as { label: string; customerId?: string }[];
    const people = directory.customers.map(c => ({
      label: [c.displayName, c.store].filter(Boolean).join(' · '),
      customerId: c.customerId,
    }));
    const shops = directory.stores.map(s => ({ label: s.name }));
    const seen = new Set<string>();
    return [...people, ...shops].filter(o => o.label && !seen.has(o.label) && seen.add(o.label));
  }, [directory]);

  const loadRecent = async () => {
    try {
      const data = await postAdmin('admin_giveaway_list');
      setRecent(Array.isArray(data.recent) ? data.recent : []);
      setMonth(data.month || null);
    } catch (error) {
      if (!(error instanceof LiffReauthStartedError)) console.error('giveaway list failed', error);
    }
  };

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    void loadRecent();
    if (!directory) {
      postAdmin('admin_directory')
        .then(data => setDirectory({
          stores: Array.isArray(data.stores) ? data.stores : [],
          customers: Array.isArray(data.customers) ? data.customers : [],
        }))
        .catch(() => setDirectory({ stores: [], customers: [] }));
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  const change = (id: string, delta: number) => {
    setMessage(null);
    setQty(prev => ({ ...prev, [id]: Math.max(0, (prev[id] || 0) + delta) }));
  };

  const save = async () => {
    if (!totalUnits) {
      setMessage({ ok: false, text: 'เลือกสินค้าอย่างน้อย 1 ชิ้น' });
      return;
    }
    const matched = whoOptions.find(o => o.label === who.trim());
    setSaving(true);
    setMessage(null);
    try {
      const data = await postAdmin('admin_giveaway', {
        cart: picked.map(([id, n]) => {
          const p = productById.get(id);
          return { SKU: id, Brand: p?.brand || '', Size: p?.size || '', Name: p?.name || '', qty: n };
        }),
        selectedCustomerId: matched?.customerId || '',
        store: matched?.customerId ? '' : who.trim(),
      });
      setQty({});
      setWho('');
      setMessage({ ok: true, text: `บันทึกแล้ว ${data.units} ชิ้น · ทุน ${baht(data.cost || 0)} · ตัดสต๊อกรอบถัดไป` });
      void loadRecent();
    } catch (error) {
      if (error instanceof LiffReauthStartedError) return;
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ' });
    } finally {
      setSaving(false);
    }
  };

  const cancel = async (orderId: string) => {
    if (!window.confirm('ยกเลิกรายการแจกนี้?')) return;
    try {
      await postAdmin('admin_giveaway_cancel', { orderId });
      void loadRecent();
    } catch (error) {
      if (error instanceof LiffReauthStartedError) return;
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'ยกเลิกไม่สำเร็จ' });
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-zipdam-bg text-zipdam-text" role="dialog" aria-modal="true" aria-label="แจกของฟรี">
      <div className="border-b border-zipdam-border bg-white">
        <div className="mx-auto flex w-full max-w-md items-center gap-2 px-3 pt-3 pb-2 md:max-w-3xl">
          <button type="button" onClick={onClose} aria-label="ปิด" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-zipdam-surface2">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div className="flex-1">
            <div className="text-base font-bold">แจกของฟรี</div>
            {month && (
              <div className="text-xs text-zipdam-muted">เดือนนี้แจก {month.units} ชิ้น · ทุน {baht(month.cost)}</div>
            )}
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-md gap-2 overflow-x-auto px-3 pb-2 no-scrollbar md:max-w-3xl">
          {groups.map(g => (
            <button
              key={g.key}
              type="button"
              onClick={() => sectionRefs.current[g.key]?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="whitespace-nowrap rounded-full border border-zipdam-border bg-white px-3 py-1 text-xs font-semibold text-zipdam-muted"
            >
              {g.key}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-md px-3 pb-6 md:max-w-3xl">
          {groups.map(g => (
            <div key={g.key} ref={el => { sectionRefs.current[g.key] = el; }} className="scroll-mt-2 pt-3">
              <div className="px-1 pb-1 text-xs font-bold uppercase tracking-wide text-zipdam-muted">{g.key}</div>
              <div className="overflow-hidden rounded-xl border border-zipdam-border bg-white">
                {g.items.map(p => {
                  const n = qty[p.id] || 0;
                  const detail = [sizeLabel(p), packLabel(p)].filter(Boolean).join(' · ');
                  return (
                    <div
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => change(p.id, 1)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); change(p.id, 1); } }}
                      className={cn(
                        'flex cursor-pointer select-none items-center gap-2.5 border-b border-zipdam-border/70 px-2 py-1.5 last:border-b-0',
                        n > 0 ? 'bg-amber-50' : 'active:bg-zipdam-surface2',
                      )}
                    >
                      <ProductImage product={p} className="h-11 w-11 flex-none rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{p.name}</div>
                        <div className="truncate text-xs text-zipdam-muted">
                          {detail}{p.soldOut ? ' · หมดในระบบ' : ''}
                        </div>
                      </div>
                      {n > 0 && (
                        <button
                          type="button"
                          aria-label={`ลด ${p.name}`}
                          onClick={e => { e.stopPropagation(); change(p.id, -1); }}
                          className="flex h-8 w-8 flex-none items-center justify-center rounded-full border border-zipdam-border bg-white text-lg leading-none"
                        >
                          −
                        </button>
                      )}
                      <div
                        className={cn(
                          'flex h-8 min-w-8 flex-none items-center justify-center rounded-full px-2 text-sm font-bold tabular-nums',
                          n > 0 ? 'bg-zipdam-gold text-white' : 'border border-zipdam-border text-zipdam-muted',
                        )}
                        aria-label={n > 0 ? `${n} ชิ้น` : `เพิ่ม ${p.name}`}
                      >
                        {n > 0 ? n : '+'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {recent.length > 0 && (
            <div className="pt-5">
              <div className="px-1 pb-1 text-xs font-bold uppercase tracking-wide text-zipdam-muted">แจกล่าสุด</div>
              <div className="overflow-hidden rounded-xl border border-zipdam-border bg-white">
                {recent.map(r => (
                  <div key={r.orderId} className={cn('flex items-start gap-2 border-b border-zipdam-border/70 px-3 py-2 text-sm last:border-b-0', r.cancelled && 'opacity-50')}>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-zipdam-muted">
                        {timeLabel(r.createdAt)} · {r.who || 'ไม่ระบุผู้รับ'}{r.cancelled ? ' · ยกเลิกแล้ว' : ''}
                      </div>
                      <div className="truncate">
                        {r.items.map(i => `${productById.get(i.SKU)?.name || i.Name} ×${i.qty}`).join(', ')}
                      </div>
                      <div className="text-xs text-zipdam-muted">{r.units} ชิ้น · ทุน {baht(r.cost)}</div>
                    </div>
                    {r.canCancel && (
                      <button type="button" onClick={() => cancel(r.orderId)} className="flex-none text-xs font-semibold text-zipdam-danger">
                        ยกเลิก
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-zipdam-border bg-white pb-safe-bottom">
        <div className="mx-auto w-full max-w-md space-y-2 px-3 py-2.5 md:max-w-3xl">
          <input
            value={who}
            onChange={e => setWho(e.target.value)}
            list="giveaway-who"
            placeholder="แจกให้ใคร (ไม่ใส่ก็ได้)"
            className="h-10 w-full rounded-lg border border-zipdam-border bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-zipdam-gold"
          />
          <datalist id="giveaway-who">
            {whoOptions.map(o => <option key={o.label} value={o.label} />)}
          </datalist>
          {message && (
            <div className={cn('text-xs', message.ok ? 'text-zipdam-success' : 'text-zipdam-danger')} role="status">{message.text}</div>
          )}
          <div className="flex gap-2">
            {totalUnits > 0 && (
              <button
                type="button"
                onClick={() => { setQty({}); setMessage(null); }}
                className="h-11 rounded-xl border border-zipdam-border px-4 text-sm font-semibold text-zipdam-muted"
              >
                ล้าง
              </button>
            )}
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="h-11 flex-1 rounded-xl bg-zipdam-gradient text-sm font-bold text-white shadow-md shadow-zipdam-gold/30 disabled:opacity-60"
            >
              {saving ? 'กำลังบันทึก…' : totalUnits ? `บันทึกแจก ${totalUnits} ชิ้น` : 'บันทึกการแจก'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
