/**
 * Local preview without LINE: run `npm run dev`, then open
 * http://localhost:3000/?preview (a phone or iPad on the same Wi-Fi can use
 * the computer's IP address instead of localhost).
 *
 * LINE Login cannot finish on localhost, so this signs in a sample customer
 * and answers the customer APIs with sample data. The real catalog still
 * loads. Orders never leave the browser. index.tsx only imports this behind
 * `import.meta.env.DEV`, so production builds do not contain it.
 */
import { setLiffAuth } from './liffAuth';

const TARGET = 10000;
let cycleSpend = 7450;
let orderNo = 0;
const prices = new Map<string, number>();

const SAMPLE_BEST_SELLERS = ['ONE-0029', 'ONE-0032', 'ONE-0044', 'DUR-0058', 'ONE-0028'];

const SAMPLE_ITEMS = [
  { SKU: 'ONE-0029', Brand: 'Onetouch', Size: 'Big', Name: 'Onetouch แฮปปี้', qty: 5 },
  { SKU: 'DUR-0058', Brand: 'Durex', Size: 'Small', Name: 'ดูเร็กซ์ แอรี่ (กล่องเล็ก)', qty: 4 },
  { SKU: 'ONE-0037', Brand: 'Onetouch', Size: 'Gel', Name: 'Onetouch เจลหล่อลื่น กลิ่นธรรมชาติ', qty: 2 },
  { SKU: 'ONE-0044', Brand: 'Onetouch', Size: 'Small', Name: 'Onetouch วันเดอร์ (กล่องเล็ก)', qty: 2 },
];

const loyalty = (extra: Record<string, unknown> = {}) => ({
  eligible: true,
  rewardValue: 'ของแถม 1 รายการ',
  targetSpend: TARGET,
  cycleSpend,
  remainingSpend: TARGET - cycleSpend,
  progressPercent: Math.round((cycleSpend / TARGET) * 100),
  ...extra,
});

function answer(path: string, body: any): unknown {
  switch (path) {
    case '/api/frequent':
      return {
        ok: true,
        frequent: SAMPLE_ITEMS.map(({ qty, ...item }) => ({ ...item, count: qty * 3 })),
        lastOrder: { orderId: 'PREVIEW-LAST', createdAt: '2026-09-28T03:00:00.000Z', items: SAMPLE_ITEMS },
      };
    case '/api/customer-profile':
      if (body.action === 'customer_summary') {
        return { ok: true, summary: { orderCount: 9, productTotal: 17450, shippingTotal: 180, loyalty: loyalty() } };
      }
      if (body.action === 'customer_profile_set') return { ok: true, profile: body };
      return {
        ok: true,
        profile: { store: 'ร้านตัวอย่าง', area: 'ซ.ตัวอย่าง 12', phone: '0812345678', defaultAddress: '' },
      };
    case '/api/favorites':
      return { ok: true, favorites: [] };
    case '/api/admin': {
      // ?preview=admin ดูหน้าตะกร้าแอดมิน (เลือก ซอย → ร้าน → คน) ด้วยข้อมูลตัวอย่าง
      const admin = new URLSearchParams(window.location.search).get('preview') === 'admin';
      if (body.action === 'admin_directory') {
        return {
          ok: true,
          stores: [
            { storeId: 'S1', name: 'ร้านตัวอย่าง A', zone: 'Soi 24' },
            { storeId: 'S2', name: 'ร้านตัวอย่าง B', zone: 'Soi 24/1' },
            { storeId: 'S3', name: 'ร้านตัวอย่าง C', zone: 'Soi 33 (ประภัยภัก)' },
            { storeId: 'S4', name: 'ร้านตัวอย่าง D', zone: 'Soi 33' },
            { storeId: 'S6', name: 'ร้านตัวอย่าง E', zone: 'Soi 18' },
            { storeId: 'S7', name: 'ร้านตัวอย่าง F', zone: 'Soi 34' },
            { storeId: 'S8', name: 'ร้านตัวอย่าง G', zone: 'Soi 37' },
            { storeId: 'S5', name: 'ร้านซ่อน (ค้นหาได้)', zone: 'Soi 37', hidden: true },
            { storeId: 'S9', name: 'DD Pharmacy', zone: 'Thaniya', type: 'Drug Store' },
            { storeId: 'S10', name: 'Purple Drug', zone: 'Thaniya', type: 'Drug Store' },
            { storeId: 'S11', name: 'Nishitetsu Hotel Croom', zone: '', type: 'Hotel' },
          ],
          customers: [
            { lineUserId: '', customerId: 'MANUAL-0001', displayName: 'คนที่ 1', store: 'ร้านตัวอย่าง A', storeId: 'S1', area: '', phone: '0800000001', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
            { lineUserId: '', customerId: 'MANUAL-0002', displayName: 'คนที่ 2', store: 'ร้านตัวอย่าง A', storeId: 'S1', area: 'สุขุมวิท 24', phone: '0800000002', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
            { lineUserId: '', customerId: 'MANUAL-0003', displayName: 'คนที่ 3', store: 'ร้านตัวอย่าง C', storeId: 'S3', area: 'สุขุมวิท 33', phone: '0800000003', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
            { lineUserId: '', customerId: 'MANUAL-0004', displayName: 'คนที่ 4', store: 'ไม่รู้ร้าน', storeId: '', area: '', phone: '', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
            { lineUserId: '', customerId: 'MANUAL-0005', displayName: 'คนร้านซ่อน', store: 'ร้านซ่อน (ค้นหาได้)', storeId: 'S5', area: 'สุขุมวิท 37', phone: '0800000005', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
            { lineUserId: '', customerId: 'MANUAL-0006', displayName: 'คนที่ 6', store: 'ร้านตัวอย่าง E', storeId: 'S6', area: 'สุขุมวิท 18', phone: '0800000006', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
            { lineUserId: '', customerId: 'MANUAL-0007', displayName: 'ลูกค้า DD', store: 'DD Pharmacy', storeId: 'S9', area: 'Thaniya', phone: '0800000007', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
            { lineUserId: '', customerId: 'MANUAL-0008', displayName: 'ลูกค้าโรงแรม', store: 'Nishitetsu Hotel Croom', storeId: 'S11', area: '', phone: '0800000008', defaultAddress: '', type: 'MANUAL', status: 'ACTIVE' },
          ],
        };
      }
      if (body.action === 'admin_customer_create') {
        return { ok: true, customer: { lineUserId: '', customerId: 'MANUAL-NEW', displayName: body.customerDisplayName, store: body.store, storeId: body.storeId || '', area: body.area, phone: body.phone, defaultAddress: body.address || '', type: 'MANUAL', status: 'ACTIVE' } };
      }
      if (body.action === 'admin_store_prices') {
        return { ok: true, prices: { 'ONE-0029': { unitPrice: 85, orderId: 'PREVIEW' } } };
      }
      if (body.action === 'admin_order') return { ok: true, orderId: 'PREVIEW-ADMIN' };
      if (body.action === 'admin_giveaway') {
        const units = (body.cart || []).reduce((sum: number, item: any) => sum + Number(item.qty || 0), 0);
        return { ok: true, orderId: 'PREVIEW-GIFT', units, cost: units * 10 };
      }
      if (body.action === 'admin_giveaway_list') {
        return {
          ok: true,
          month: { month: '2026-12', units: 7, cost: 84 },
          recent: [
            { orderId: 'PREVIEW-G2', createdAt: new Date().toISOString(), who: '', cancelled: false, canCancel: true, items: [{ SKU: 'ONE-0029', Name: 'Onetouch แฮปปี้', qty: 3 }], units: 3, cost: 36 },
            { orderId: 'PREVIEW-G1', createdAt: '2026-12-10T07:00:00.000Z', who: 'คนที่ 1 · ร้านตัวอย่าง A', cancelled: false, canCancel: false, items: [{ SKU: 'DUR-0058', Name: 'ดูเร็กซ์ แอรี่ (กล่องเล็ก)', qty: 4 }], units: 4, cost: 48 },
          ],
        };
      }
      if (body.action === 'admin_giveaway_cancel') return { ok: true, orderId: body.orderId };
      return { ok: true, isAdmin: admin };
    }
    case '/api/order': {
      const itemsTotal = (body.cart || []).reduce(
        (sum: number, item: any) => sum + (prices.get(item.SKU) || 0) * Number(item.qty || 0),
        0,
      );
      const reached = cycleSpend + itemsTotal >= TARGET;
      cycleSpend = (cycleSpend + itemsTotal) % TARGET;
      orderNo += 1;
      return {
        ok: true,
        orderId: `PREVIEW-${orderNo}`,
        itemsTotal,
        loyalty: reached
          ? loyalty({ cycleSpend: TARGET, remainingSpend: 0, rewardEarned: true })
          : loyalty(),
      };
    }
    default:
      return null;
  }
}

export function startDevPreview() {
  (window as any).__zipdamDevPreview = true;
  setLiffAuth({
    idToken: 'dev-preview',
    lineUserId: `U${'0'.repeat(32)}`,
    displayName: 'ร้านตัวอย่าง (preview)',
  });

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url, window.location.origin).pathname;

    if (path === '/api/catalog') {
      const response = await realFetch(input, init);
      const data = await response.json().catch(() => null);
      if (!data?.products) return new Response(JSON.stringify(data), { status: response.status });
      data.products.forEach((p: any) => {
        prices.set(p.id, p.promoPrice > 0 ? p.promoPrice : p.price);
        // Until the backend that returns bestSellers is deployed, badge the
        // top sellers from 2 Oct 2026 so the badge can still be checked.
        const rank = SAMPLE_BEST_SELLERS.indexOf(p.id);
        if (p.bestSellerRank === undefined && rank >= 0) p.bestSellerRank = rank + 1;
      });
      return new Response(JSON.stringify(data), { status: response.status, headers: { 'content-type': 'application/json' } });
    }

    let body: any = {};
    try { body = JSON.parse(String(init?.body || '{}')); } catch (_) { /* not JSON */ }
    const reply = answer(path, body);
    if (reply === null) return realFetch(input, init);
    await new Promise(resolve => setTimeout(resolve, 300));
    return new Response(JSON.stringify(reply), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}
