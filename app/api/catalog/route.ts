import { NextResponse } from 'next/server';

const GAS_URL = 'https://script.google.com/macros/s/AKfycbxGy-kWw53bmx1cM1yLG6hYSV9KBgBVwJyQtaD7goXsRW0zEETlyAVgQEXL3YIg6zrk/exec';

const parsePackSize = (value: any) => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }

  const text = String(value ?? '').trim();
  if (!text) return 1;

  const direct = Number(text);
  if (Number.isFinite(direct) && direct > 0) return Math.round(direct);

  const match = text.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 1;

  const parsed = Number(match[1]);
  if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  return 1;
};

const normalizeProduct = (item: any) => {
  if (!item) return null;

  const brand = item.Brand || item.brand || 'Unknown';
  const name = item.Name || item.name || item.SKU || 'สินค้า';
  const sku = item.SKU || item.id || `${brand}-${name}`.replace(/\s+/g, '-');

  const size = (() => {
    const mm = item.mm;
    if (mm && mm !== '-') {
      const mmStr = String(mm).trim();
      return mmStr.includes('mm') ? mmStr : `${mmStr}mm`;
    }
    if (item.Size) return String(item.Size);
    return '';
  })();

  const packSize = (() => {
    return parsePackSize(item.pack ?? item.packSize ?? item['บรรจุ (ชิ้น/กล่อง)']);
  })();

  const price = Number(item.final_price ?? item.price ?? 0) || 0;
  const promoPrice = item.promo_price != null ? Number(item.promo_price) : undefined;

  const type = (() => {
    const t = item.Type || item.type || '';
    const s = item.Size || '';
    const source = `${t} ${s}`.toLowerCase();
    return source.includes('gel') ? 'Gel' : 'Condom';
  })();

  const features = Array.isArray(item.Feature)
    ? item.Feature
    : Array.isArray(item.features)
    ? item.features
    : [];

  const imageKey = item.image_key || item.imageKey || '';

  return {
    id: sku,
    soldOut: item.soldOut === true,
    brand,
    name,
    size,
    packSize,
    price,
    promoPrice,
    imageKey,
    type,
    features,
  };
};

export async function GET() {
  try {
    // Google Apps Script supports action=catalog
    const res = await fetch(`${GAS_URL}?action=catalog`, {
      next: { revalidate: 60 },
    } as any);

    if (!res.ok) {
      throw new Error('Failed to fetch from GAS');
    }

    const data = await res.json();

    const rawProducts = Array.isArray(data?.products)
      ? data.products
      : Array.isArray(data?.catalog)
      ? data.catalog
      : null;

    if (rawProducts) {
      const normalized = rawProducts.map(normalizeProduct).filter(Boolean);
      return NextResponse.json({
        ok: data?.ok !== false,
        products: normalized,
        catalog: data?.catalog ?? normalized,
      });
    }

    // Never fall back to sample data: a silent placeholder catalog looks like a
    // working store while hiding an outage.
    throw new Error('GAS returned no catalog');
  } catch (error) {
    console.error('Catalog Fetch Error:', error);
    return NextResponse.json(
      { ok: false, error: 'CATALOG_UNAVAILABLE' },
      { status: 502 }
    );
  }
}
