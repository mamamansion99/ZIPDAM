export default async function handler(req, res) {
  const gasUrl = "https://script.google.com/macros/s/AKfycbxGy-kWw53bmx1cM1yLG6hYSV9KBgBVwJyQtaD7goXsRW0zEETlyAVgQEXL3YIg6zrk/exec";

  const parsePackSize = (value) => {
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

  const normalizeProduct = (item) => {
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

  try {
    const response = await fetch(`${gasUrl}?action=catalog`, { method: "GET" });
    const text = await response.text();
    let payload;

    try {
      payload = JSON.parse(text);
    } catch (_) {
      // Apps Script answers permission problems with an HTML page and HTTP 200,
      // so a non-JSON body has to surface as a hard failure, not as a success.
      res.status(502).json({ ok: false, error: "BAD_GAS_RESPONSE" });
      return;
    }

    const rawProducts = Array.isArray(payload?.products)
      ? payload.products
      : Array.isArray(payload?.catalog)
      ? payload.catalog
      : null;

    if (!rawProducts) {
      res.status(502).json({ ok: false, error: "CATALOG_UNAVAILABLE" });
      return;
    }

    const bestSellers = Array.isArray(payload?.bestSellers) ? payload.bestSellers.map(String) : [];
    const normalized = rawProducts
      .map(normalizeProduct)
      .filter(Boolean)
      .map(product => {
        const rank = bestSellers.indexOf(product.id);
        return rank >= 0 ? { ...product, bestSellerRank: rank + 1 } : product;
      });
    // Apps Script takes 3–30s per call (cold starts), which left the storefront
    // on skeletons. Let Vercel's CDN answer instead and refresh in the background.
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
    res.status(200).json({
      ok: payload?.ok !== false,
      products: normalized,
      catalog: payload.catalog ?? normalized,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
}
