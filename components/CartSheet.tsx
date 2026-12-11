import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useCart } from "./CartContext";
import {
  getShippingFee,
  SHIPPING_FEE,
  SHIPPING_THRESHOLD,
} from "../lib/tokens";
import { slideUpSheet, tapScale } from "../lib/motion";
import { TH, formatTHB } from "../lib/i18n";
import {
  getLiffAuth,
  isExpiredLineTokenError,
  LiffReauthStartedError,
  requireLiffAuth,
  restartLiffAuth,
} from "../lib/liffAuth";
import { AdminCustomer, AdminStore, NewAdminCustomer } from "../types";
import { forgetLoyalty, useLoyalty } from "../lib/loyalty";
import { currentPrice, packLabel, sizeLabel } from "../lib/product";
import { LoyaltyBar } from "./LoyaltyBar";
import { ProductImage } from "./ProductImage";

type ContactInfo = {
  store: string;
  area: string;
  phone: string;
  address: string;
};

const EMPTY_CONTACT: ContactInfo = {
  store: "",
  area: "",
  phone: "",
  address: "",
};

const EMPTY_NEW_CUSTOMER: NewAdminCustomer = {
  storeId: "",
  displayName: "",
  store: "",
  area: "",
  phone: "",
  address: "",
};

// ใช้เลขซอยนำหน้าเพื่อรวมชื่อโซนที่เขียนต่างกัน เช่น Soi 24 และ Soi 24/1
const soiNumber = (zone: string) => zone.match(/(?:soi\s*)?(\d+)/i)?.[1] || "";
const zoneLabel = (zone: string) => {
  const number = soiNumber(zone);
  return number ? `ซอย ${number}` : zone || "อื่น ๆ";
};
const zoneArea = (zone: string) => {
  const m = zone.match(/^soi\s*(\d+)/i);
  return m ? `สุขุมวิท ${m[1]}` : zone;
};
const NO_STORE = "__none__";

type Directory = { stores: AdminStore[]; customers: AdminCustomer[] };
type StoreGroup = "drug" | "hotel";
type CreateCustomerMode = "full" | "group" | "store";

const specialStoreGroup = (type?: string): StoreGroup | null => {
  const normalized = (type || "").trim().toLocaleLowerCase();
  if (normalized === "drug store" || normalized === "ร้านยา") return "drug";
  if (normalized === "hotel" || normalized === "โรงแรม") return "hotel";
  return null;
};

const groupLabel = (group: StoreGroup) =>
  group === "drug" ? "ร้านยา" : "โรงแรม";

export const CartSheet = () => {
  const {
    isCartOpen,
    setCartOpen,
    items,
    updateQty,
    removeFromCart,
    itemsTotal: cartItemsTotal,
    clearCart,
    triggerOrderSuccess,
  } = useCart();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [contactInfo, setContactInfo] = useState<ContactInfo>(EMPTY_CONTACT);
  const [selfContactInfo, setSelfContactInfo] =
    useState<ContactInfo>(EMPTY_CONTACT);
  const [showContactModal, setShowContactModal] = useState(false);
  const [contactLoading, setContactLoading] = useState(false);
  const [isSavingContact, setIsSavingContact] = useState(false);
  const [adminChecked, setAdminChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [orderMode, setOrderMode] = useState<"SELF" | "ADMIN">("SELF");
  const [selectedCustomer, setSelectedCustomer] =
    useState<AdminCustomer | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerResults, setCustomerResults] = useState<AdminCustomer[]>([]);
  const [customerSearching, setCustomerSearching] = useState(false);
  const [customerSearchError, setCustomerSearchError] = useState("");
  const [showCreateCustomer, setShowCreateCustomer] = useState(false);
  const [createCustomerMode, setCreateCustomerMode] =
    useState<CreateCustomerMode>("full");
  const [newCustomer, setNewCustomer] =
    useState<NewAdminCustomer>(EMPTY_NEW_CUSTOMER);
  const [customerCreating, setCustomerCreating] = useState(false);
  const [customerCreateError, setCustomerCreateError] = useState("");
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryFailed, setDirectoryFailed] = useState(false);
  const [pickZone, setPickZone] = useState<string | null>(null);
  const [pickGroup, setPickGroup] = useState<StoreGroup | null>(null);
  const [pickStore, setPickStore] = useState<string | null>(null);
  const adminCartHistoryEntry = useRef(false);
  const productListScrollY = useRef(0);
  const prefersReducedMotion = useReducedMotion();
  // Admin orders for shops/hotels can carry a negotiated price per item.
  // priceDraft holds what the admin typed; lastPrices is what this shop paid last time.
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({});
  const [lastPrices, setLastPrices] = useState<Record<string, number>>({});
  const [pricesLoading, setPricesLoading] = useState(false);
  // Only offer price editing once the backend answered admin_store_prices, so an
  // older backend (which would ignore unitPrice) never records a different price.
  const [pricingSupported, setPricingSupported] = useState(false);
  // Admin can type a quantity (e.g. 144) instead of pressing + many times.
  const [qtyDraft, setQtyDraft] = useState<Record<string, string>>({});
  const commitQty = (id: string, currentQty: number, raw: string) => {
    const next = Math.floor(Number(raw));
    if (next >= 1 && next !== currentQty) updateQty(id, next - currentQty);
    setQtyDraft((draft) => {
      const { [id]: _, ...rest } = draft;
      return rest;
    });
  };
  const adminPricing =
    isAdmin && orderMode === "ADMIN" && Boolean(selectedCustomer) && pricingSupported;
  const priceOf = (item: (typeof items)[number]) => {
    if (!adminPricing) return currentPrice(item);
    const typed = Number(priceDraft[item.id]);
    return typed > 0 ? typed : currentPrice(item);
  };
  const itemsTotal = adminPricing
    ? items.reduce((sum, item) => sum + Math.round(priceOf(item) * item.qty), 0)
    : cartItemsTotal;
  const shippingFee = getShippingFee(itemsTotal);
  const grandTotal = itemsTotal + shippingFee;
  const shippingGap = SHIPPING_THRESHOLD - itemsTotal;
  const loyalty = useLoyalty(isCartOpen);

  const selectedCustomerId = selectedCustomer?.customerId || "";
  const selectedStoreName = selectedCustomer?.store || "";
  useEffect(() => {
    setPriceDraft({});
    setLastPrices({});
    if (!isAdmin || !selectedCustomerId) return;
    let cancelled = false;
    setPricesLoading(true);
    (async () => {
      try {
        const auth = await requireLiffAuth();
        const response = await fetch("/api/admin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "admin_store_prices",
            idToken: auth.idToken,
            lineUserId: auth.lineUserId,
            displayName: auth.displayName,
            selectedCustomerId,
            store: selectedStoreName,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled || !response.ok || data.ok === false) return;
        setPricingSupported(true);
        const last: Record<string, number> = {};
        Object.entries(data.prices || {}).forEach(([sku, info]) => {
          const price = Number((info as { unitPrice?: number })?.unitPrice);
          if (price > 0) last[sku] = price;
        });
        setLastPrices(last);
        setPriceDraft(
          Object.fromEntries(Object.entries(last).map(([sku, price]) => [sku, String(price)])),
        );
      } catch (_) {
        // Prefill is a convenience; the admin can still type prices.
      } finally {
        if (!cancelled) setPricesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, selectedCustomerId, selectedStoreName]);

  // load cached + server profile
  useEffect(() => {
    if (typeof window === "undefined") return;
    const cached = window.localStorage.getItem("zipdam_contact_info");
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        setContactInfo((prev) => ({ ...prev, ...parsed }));
        setSelfContactInfo((prev) => ({ ...prev, ...parsed }));
      } catch (_) {}
    }

    (async () => {
      const auth = getLiffAuth();
      const body: any = {
        lineUserId: auth.lineUserId || "",
        idToken: auth.idToken || "",
      };
      if (!body.lineUserId && !body.idToken) return;
      setContactLoading(true);
      try {
        const res = await fetch("/api/customer-profile", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (data && data.profile) {
          const profile = data.profile;
          setContactInfo((prev) => {
            const nextInfo = {
              store: profile.store || prev.store || "",
              area: profile.area || prev.area || "",
              phone: profile.phone || prev.phone || "",
              address:
                profile.address ||
                profile.defaultAddress ||
                prev.address ||
                "",
            };
            setSelfContactInfo(nextInfo);
            return nextInfo;
          });
        }
      } catch (_) {
        // ignore
      } finally {
        setContactLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!isCartOpen || adminChecked) return;
    let cancelled = false;
    (async () => {
      try {
        const { idToken, lineUserId, displayName } = await requireLiffAuth();
        const response = await fetch("/api/admin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "admin_status",
            idToken,
            lineUserId,
            displayName,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (isExpiredLineTokenError(data?.error)) {
          await restartLiffAuth();
        }
        const admin = Boolean(response.ok && data.isAdmin);
        if (!cancelled) setIsAdmin(admin);
        // StickyCartBar shows admins a small movable cart dot instead of the full bar.
        if (response.ok && typeof window !== "undefined") {
          if (admin) window.localStorage.setItem("zipdam_is_admin", "1");
          else window.localStorage.removeItem("zipdam_is_admin");
          window.dispatchEvent(new Event("zipdam-admin-change"));
        }
        // แอดมินสั่งให้ลูกค้าเสมอ (ไม่มีโหมดสั่งให้ตัวเองแล้ว) — ล้างที่อยู่ของแอดมินออก ให้เลือกลูกค้าแทน
        if (!cancelled && admin) {
          setOrderMode("ADMIN");
          setSelectedCustomer(null);
          setContactInfo(EMPTY_CONTACT);
        }
      } catch (_) {
        if (!cancelled) setIsAdmin(false);
      } finally {
        if (!cancelled) setAdminChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isCartOpen, adminChecked]);

  // The admin checkout is a full-page task. Give LINE/Android back a local history
  // entry, and preserve the catalogue position behind the page while it is open.
  useEffect(() => {
    if (!isCartOpen || !isAdmin || typeof window === "undefined") return;
    productListScrollY.current = window.scrollY;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const currentState = window.history.state;
    window.history.pushState(
      {
        ...(currentState && typeof currentState === "object" ? currentState : {}),
        zipdamAdminCart: true,
      },
      "",
      window.location.href,
    );
    adminCartHistoryEntry.current = true;
    const closeFromHistory = () => {
      adminCartHistoryEntry.current = false;
      setCartOpen(false);
    };
    window.addEventListener("popstate", closeFromHistory);
    return () => {
      window.removeEventListener("popstate", closeFromHistory);
      document.body.style.overflow = previousOverflow;
      window.scrollTo(0, productListScrollY.current);
    };
  }, [isCartOpen, isAdmin, setCartOpen]);

  const persistContact = (info: ContactInfo) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem("zipdam_contact_info", JSON.stringify(info));
  };

  const dismissCart = () => {
    if (
      isAdmin &&
      adminCartHistoryEntry.current &&
      typeof window !== "undefined"
    ) {
      window.history.back();
      return;
    }
    setCartOpen(false);
  };

  // Admin orders only need the shop; area/phone may be blank (e.g. hotels with no zone).
  const missingContact = () =>
    !contactInfo.store ||
    (orderMode !== "ADMIN" && (!contactInfo.area || !contactInfo.phone));

  const saveContactProfile = async () => {
    if (isSavingContact) return;
    if (orderMode === "ADMIN") {
      if (missingContact()) return;
      setShowContactModal(false);
      return;
    }
    setIsSavingContact(true);
    try {
      const { idToken, lineUserId, displayName } = await requireLiffAuth();

      const res = await fetch("/api/customer-profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "customer_profile_set",
          idToken,
          lineUserId,
          displayName,
          store: contactInfo.store,
          area: contactInfo.area,
          phone: contactInfo.phone,
          address: contactInfo.address,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        if (isExpiredLineTokenError(data.error)) {
          await restartLiffAuth();
        }
        throw new Error(data.error || "บันทึกข้อมูลไม่สำเร็จ");
      }

      const profile = data.profile || {};
      const nextInfo = {
        store: profile.store || contactInfo.store || "",
        area: profile.area || contactInfo.area || "",
        phone: profile.phone || contactInfo.phone || "",
        address: profile.address || profile.defaultAddress || contactInfo.address || "",
      };
      setContactInfo(nextInfo);
      setSelfContactInfo(nextInfo);
      persistContact(nextInfo);
      setShowContactModal(false);
    } catch (e) {
      if (e instanceof LiffReauthStartedError) return;
      const msg = e instanceof Error ? e.message : String(e);
      setTimeout(() => alert(`บันทึกข้อมูลไม่สำเร็จ: ${msg}`), 0);
    } finally {
      setIsSavingContact(false);
    }
  };

  const searchCustomers = async (query = customerQuery) => {
    if (customerSearching) return;
    setCustomerSearching(true);
    setCustomerSearchError("");
    try {
      const { idToken, lineUserId, displayName } = await requireLiffAuth();
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "admin_customers_search",
          idToken,
          lineUserId,
          displayName,
          query,
          limit: 30,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) {
        if (isExpiredLineTokenError(data.error)) {
          await restartLiffAuth();
        }
        throw new Error(data.error || "ค้นหาลูกค้าไม่สำเร็จ");
      }
      setCustomerResults(
        Array.isArray(data.customers) ? data.customers : [],
      );
    } catch (error) {
      setCustomerResults([]);
      if (error instanceof LiffReauthStartedError) return;
      setCustomerSearchError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setCustomerSearching(false);
    }
  };

  // รายชื่อร้าน + ลูกค้าทั้งหมด สำหรับเลือก ซอย → ร้าน → คน
  // ถ้า backend ยังไม่มี action นี้ (ยังไม่ redeploy) จะกลับไปใช้ช่องค้นหาแบบเดิม
  const loadDirectory = async () => {
    if (directoryLoading) return;
    setDirectoryLoading(true);
    try {
      const { idToken, lineUserId, displayName } = await requireLiffAuth();
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "admin_directory",
          idToken,
          lineUserId,
          displayName,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false || !Array.isArray(data.stores)) {
        if (isExpiredLineTokenError(data.error)) await restartLiffAuth();
        throw new Error(data.error || "โหลดรายชื่อร้านไม่สำเร็จ");
      }
      setDirectory({
        stores: data.stores,
        customers: Array.isArray(data.customers) ? data.customers : [],
      });
      setDirectoryFailed(false);
    } catch (error) {
      if (error instanceof LiffReauthStartedError) return;
      setDirectoryFailed(true);
      if (!customerResults.length) void searchCustomers("");
    } finally {
      setDirectoryLoading(false);
    }
  };

  // เปิดตะกร้าแอดมินแล้วโหลดไว้ทันที เพื่อให้ตัวเลือกอยู่ในหน้าเดียวโดยไม่ต้องกดเปิด picker
  useEffect(() => {
    if (isAdmin && !directory && !directoryLoading && !directoryFailed) {
      void loadDirectory();
    }
  }, [isAdmin]);

  const storeById = new Map<string, AdminStore>(
    (directory?.stores || []).map((store) => [store.storeId, store] as [string, AdminStore]),
  );
  const storeKey = (customer: AdminCustomer) =>
    customer.storeId && storeById.has(customer.storeId)
      ? customer.storeId
      : NO_STORE;

  const resetCustomerSelection = () => {
    if (orderMode === "SELF") setSelfContactInfo(contactInfo);
    setShowCreateCustomer(false);
    setCustomerCreateError("");
    setCustomerQuery("");
    setPickZone(null);
    setPickGroup(null);
    setPickStore(null);
    if (!directory) void loadDirectory();
  };

  const changeCustomer = () => {
    setSelectedCustomer(null);
    setContactInfo(EMPTY_CONTACT);
    resetCustomerSelection();
  };

  const startCreateCustomer = ({
    store,
    area = "",
    mode = "full",
  }: {
    store?: AdminStore;
    area?: string;
    mode?: CreateCustomerMode;
  } = {}) => {
    setNewCustomer({
      ...EMPTY_NEW_CUSTOMER,
      storeId: store?.storeId?.startsWith("LOCAL-") ? "" : store?.storeId || "",
      store: store?.name || "",
      area: area || (store ? zoneArea(store.zone) : ""),
    });
    setCreateCustomerMode(mode);
    setShowCreateCustomer(true);
    setCustomerCreateError("");
  };

  const chooseCustomer = (picked: AdminCustomer) => {
    const store = storeById.get(picked.storeId || "");
    const customer = {
      ...picked,
      store: picked.store || store?.name || "",
      area: picked.area || (store ? zoneArea(store.zone) : ""),
    };
    setSelectedCustomer(customer);
    setOrderMode("ADMIN");
    setContactInfo({
      store: customer.store || "",
      area: customer.area || "",
      phone: customer.phone || "",
      address: customer.defaultAddress || "",
    });
    setShowCreateCustomer(false);
    setCustomerCreateError("");
  };

  const createCustomer = async () => {
    if (customerCreating) return;
    const needsStore = createCustomerMode !== "store";
    const needsFullContact = createCustomerMode === "full";
    if (
      !newCustomer.displayName.trim() ||
      (needsStore && !newCustomer.store.trim()) ||
      (needsFullContact && (!newCustomer.area.trim() || !newCustomer.phone.trim()))
    ) {
      setCustomerCreateError(
        needsFullContact
          ? "กรุณากรอกชื่อ ร้าน พื้นที่ และเบอร์โทร"
          : needsStore
            ? "กรุณากรอกชื่อและร้าน"
            : "กรุณากรอกชื่อลูกค้า",
      );
      return;
    }

    setCustomerCreating(true);
    setCustomerCreateError("");
    try {
      const { idToken, lineUserId, displayName } = await requireLiffAuth();
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "admin_customer_create",
          idToken,
          lineUserId,
          displayName,
          customerDisplayName: newCustomer.displayName,
          store: newCustomer.store,
          area: newCustomer.area,
          phone: newCustomer.phone,
          address: newCustomer.address,
          storeId: newCustomer.storeId || "",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false || !data.customer) {
        if (isExpiredLineTokenError(data.error)) {
          await restartLiffAuth();
        }
        throw new Error(data.error || "สร้างลูกค้าไม่สำเร็จ");
      }

      const returnedCustomer = data.customer as AdminCustomer;
      const localStoreId =
        returnedCustomer.storeId ||
        newCustomer.storeId ||
        (newCustomer.store ? `LOCAL-${returnedCustomer.customerId}` : "");
      const customer = {
        ...returnedCustomer,
        storeId: localStoreId,
        store: returnedCustomer.store || newCustomer.store,
        area: returnedCustomer.area || newCustomer.area,
      };
      setDirectory((current) => {
        if (!current) return current;
        const alreadyKnown = current.stores.some(
          (store) => store.storeId === localStoreId,
        );
        const addStore =
          localStoreId && customer.store && !alreadyKnown
            ? {
                storeId: localStoreId,
                name: customer.store,
                zone: pickZone ? `Soi ${pickZone}` : customer.area,
                type:
                  pickGroup === "drug"
                    ? "Drug Store"
                    : pickGroup === "hotel"
                      ? "Hotel"
                      : undefined,
              }
            : null;
        return {
          ...current,
          stores: addStore ? [...current.stores, addStore] : current.stores,
          customers: [...current.customers, customer],
        };
      });
      setCustomerResults((current) => [
        customer,
        ...current.filter((item) => item.customerId !== customer.customerId),
      ]);
      setNewCustomer(EMPTY_NEW_CUSTOMER);
      chooseCustomer(customer);
    } catch (error) {
      if (error instanceof LiffReauthStartedError) return;
      setCustomerCreateError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setCustomerCreating(false);
    }
  };

  const renderCustomerCard = (customer: AdminCustomer) => {
    const chosen = selectedCustomer?.customerId === customer.customerId;
    return (
      <motion.button
        type="button"
        key={customer.customerId}
        onClick={() => chooseCustomer(customer)}
        initial={isAdmin && !prefersReducedMotion ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        whileTap={isAdmin && !prefersReducedMotion ? { scale: 0.97 } : undefined}
        className={`${isAdmin ? "w-full text-left transition-colors" : "w-full border text-left transition-colors"} ${
          isAdmin
            ? `min-h-[72px] rounded-[26px] bg-white px-4 py-3 shadow-[0_10px_30px_rgba(24,24,24,0.045)] ${
                chosen
                  ? "bg-zipdam-gold/10 ring-1 ring-zipdam-gold/25"
                  : "hover:bg-white/90"
              }`
            : `rounded-2xl p-4 ${
                chosen
                  ? "border-zipdam-gold bg-zipdam-gold/5"
                  : "border-zipdam-border bg-white hover:border-zipdam-gold/50"
              }`
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate font-bold text-zipdam-text">{customer.displayName}</div>
            <div className="mt-0.5 truncate text-sm text-zipdam-muted">
              {customer.store || "ยังไม่มีชื่อร้าน"}
            </div>
            <div className="mt-1 text-xs text-zipdam-muted">
              {[customer.area, customer.phone].filter(Boolean).join(" • ") || "ยังไม่มีข้อมูลจัดส่ง"}
            </div>
          </div>
          {isAdmin ? (
            <span className="shrink-0 text-xl font-light text-zipdam-muted" aria-hidden="true">›</span>
          ) : (
            <span className="shrink-0 rounded-full bg-zipdam-surface2 px-2 py-1 text-[10px] font-medium text-zipdam-muted">
              {customer.lineUserId ? `LINE …${customer.lineUserId.slice(-6)}` : customer.customerId}
            </span>
          )}
        </div>
      </motion.button>
    );
  };

  const q = customerQuery.trim().toLowerCase();
  const queryMatches =
    directory && q
      ? directory.customers
          .filter((customer) =>
            [
              customer.displayName,
              customer.store,
              storeById.get(customer.storeId || "")?.name,
              customer.phone,
              customer.area,
            ]
              .join(" ")
              .toLowerCase()
              .includes(q),
          )
          .slice(0, 50)
      : [];

  const quickCreateStores =
    directory && createCustomerMode === "group"
      ? directory.stores.filter(
          (store) =>
            !store.hidden &&
            (pickGroup
              ? specialStoreGroup(store.type) === pickGroup
              : !specialStoreGroup(store.type) &&
                soiNumber(store.zone) === pickZone),
        )
      : [];

  // ซอย → ร้าน → คน คือเส้นทางหลัก; ร้านยา/โรงแรมแยกเป็นกลุ่มรอง และร้าน hidden เข้าถึงได้ผ่านค้นหาเท่านั้น
  const renderDirectory = () => {
    if (!directory) return null;
    const byStore = new Map<string, AdminCustomer[]>();
    for (const customer of directory.customers) {
      const key = storeKey(customer);
      byStore.set(key, [...(byStore.get(key) || []), customer]);
    }
    const countOf = (storeId: string) => byStore.get(storeId)?.length || 0;
    const visibleStores = directory.stores.filter((store) => !store.hidden);
    const sortStores = (stores: AdminStore[]) =>
      [...stores].sort(
        (a, b) =>
          countOf(b.storeId) - countOf(a.storeId) ||
          a.name.localeCompare(b.name),
      );
    const storesForGroup = (group: StoreGroup) =>
      visibleStores.filter((store) => specialStoreGroup(store.type) === group);
    const commonArea = (stores: AdminStore[]) => {
      const areas = [...new Set(stores.map((store) => zoneArea(store.zone)).filter(Boolean))];
      return areas.length === 1 ? areas[0] : "";
    };
    const tile = isAdmin
      ? "min-h-14 w-full rounded-[24px] bg-white px-4 py-3 text-left shadow-[0_8px_24px_rgba(24,24,24,0.04)] transition-all active:scale-[0.97] hover:bg-white/85"
      : "min-h-12 w-full rounded-2xl border border-zipdam-border bg-white p-3 text-left transition-colors hover:border-zipdam-gold/50";
    const back = (label: string, onClick: () => void) => (
      <button
        type="button"
        onClick={onClick}
        className={isAdmin
          ? "mb-2 flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-zipdam-gold active:scale-[0.97]"
          : "mb-1 text-sm font-semibold text-zipdam-gold"}
      >
        ← {label}
      </button>
    );

    if (pickStore) {
      const store = storeById.get(pickStore);
      const people = byStore.get(pickStore) || [];
      const parentLabel = store && specialStoreGroup(store.type)
        ? groupLabel(specialStoreGroup(store.type)!)
        : zoneLabel(store?.zone || "");
      return (
        <>
          {back(parentLabel, () => setPickStore(null))}
          <div className={`px-1 pb-2 text-zipdam-text ${isAdmin ? "text-xl font-bold tracking-tight" : "text-base font-bold"}`}>
            {store?.name || "ยังไม่ระบุร้าน"}
          </div>
          {people.length === 0 && (
            <div className="py-4 text-center text-sm text-zipdam-muted">
              ยังไม่มีลูกค้าในร้านนี้
            </div>
          )}
          <div className="space-y-2">{people.map(renderCustomerCard)}</div>
          {store && (
            <button
              type="button"
              onClick={() => startCreateCustomer({ store, mode: "store" })}
              className={isAdmin
                ? "min-h-12 w-full rounded-[22px] bg-zipdam-gold/10 px-4 text-sm font-bold text-zipdam-gold shadow-[0_8px_22px_rgba(24,24,24,0.035)] active:scale-[0.97]"
                : "min-h-12 w-full rounded-2xl border border-dashed border-zipdam-gold p-3 text-sm font-bold text-zipdam-gold"}
            >
              + เพิ่มลูกค้าใหม่
            </button>
          )}
        </>
      );
    }

    if (pickZone || pickGroup) {
      const stores = sortStores(
        pickGroup
          ? storesForGroup(pickGroup)
          : visibleStores.filter(
              (store) =>
                !specialStoreGroup(store.type) &&
                soiNumber(store.zone) === pickZone,
            ),
      );
      const label = pickGroup ? groupLabel(pickGroup) : `ซอย ${pickZone}`;
      const area = pickGroup ? commonArea(stores) : zoneArea(`Soi ${pickZone}`);
      return (
        <>
          {back("เลือกซอย / กลุ่มร้าน", () => {
            setPickZone(null);
            setPickGroup(null);
          })}
          <div className={`px-1 pb-2 text-zipdam-text ${isAdmin ? "text-xl font-bold tracking-tight" : "text-base font-bold"}`}>{label}</div>
          <div className="space-y-2">
            {stores.map((store) => (
              <button
                type="button"
                key={store.storeId}
                onClick={() => setPickStore(store.storeId)}
                className={tile}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate font-bold text-zipdam-text">{store.name}</span>
                  <span className="shrink-0 text-xs text-zipdam-muted">
                    {countOf(store.storeId) ? `${countOf(store.storeId)} คน` : "ยังไม่มีลูกค้า"}
                  </span>
                  {isAdmin && <span className="text-xl font-light text-zipdam-muted" aria-hidden="true">›</span>}
                </div>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => startCreateCustomer({ area, mode: "group" })}
            className={isAdmin
              ? "min-h-12 w-full rounded-[22px] bg-zipdam-gold/10 px-4 text-sm font-bold text-zipdam-gold shadow-[0_8px_22px_rgba(24,24,24,0.035)] active:scale-[0.97]"
              : "min-h-12 w-full rounded-2xl border border-dashed border-zipdam-gold p-3 text-sm font-bold text-zipdam-gold"}
          >
            + เพิ่มลูกค้าใหม่
          </button>
        </>
      );
    }

    const zones = new Map<string, { stores: number; people: number }>();
    for (const store of visibleStores) {
      if (specialStoreGroup(store.type)) continue;
      const zone = soiNumber(store.zone);
      if (!zone) continue;
      const current = zones.get(zone) || { stores: 0, people: 0 };
      current.stores += 1;
      current.people += countOf(store.storeId);
      zones.set(zone, current);
    }
    const zoneList = [...zones.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
    const specialGroups = (["drug", "hotel"] as StoreGroup[]).filter(
      (group) => storesForGroup(group).length > 0,
    );

    return (
      <div className={isAdmin ? "space-y-5" : "space-y-4"}>
        <div className={`grid grid-cols-3 ${isAdmin ? "gap-2.5" : "gap-2"}`}>
          {zoneList.map(([zone, info]) => (
            <button
              type="button"
              key={zone}
              onClick={() => setPickZone(zone)}
            className={`${tile} ${isAdmin ? "rounded-2xl px-2 text-center" : ""} ${info.people ? "" : "opacity-60"}`}
            >
              <div className="font-bold text-zipdam-text">ซอย {zone}</div>
              <div className="mt-0.5 text-xs text-zipdam-muted">
                {info.stores} ร้าน · {info.people} คน
              </div>
            </button>
          ))}
        </div>
        {specialGroups.length > 0 && (
          <div className={isAdmin ? "border-t border-black/[0.06] pt-4" : "border-t border-zipdam-border pt-3"}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-zipdam-muted">ร้านอื่น</p>
            <div className="grid grid-cols-2 gap-2">
              {specialGroups.map((group) => {
                const stores = storesForGroup(group);
                const people = stores.reduce((total, store) => total + countOf(store.storeId), 0);
                return (
                  <button
                    type="button"
                    key={group}
                    onClick={() => setPickGroup(group)}
                    className={isAdmin
                      ? "min-h-14 rounded-[24px] bg-white p-3 text-left shadow-[0_8px_24px_rgba(24,24,24,0.04)] transition-all active:scale-[0.97] hover:bg-white/85"
                      : "min-h-12 rounded-2xl border border-zipdam-border bg-zipdam-surface2 p-3 text-left transition-colors hover:border-zipdam-gold/50"}
                  >
                    <div className="font-bold text-zipdam-text">{groupLabel(group)}</div>
                    <div className="mt-0.5 text-xs text-zipdam-muted">{stores.length} ร้าน · {people} คน</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => startCreateCustomer()}
          className={isAdmin
            ? "min-h-12 w-full rounded-[22px] bg-white px-4 text-sm font-semibold text-zipdam-muted shadow-[0_8px_22px_rgba(24,24,24,0.035)] active:scale-[0.97]"
            : "min-h-12 w-full rounded-2xl border border-dashed border-zipdam-border bg-white p-3 text-sm font-semibold text-zipdam-muted"}
        >
          + เพิ่มลูกค้าใหม่
        </button>
      </div>
    );
  };

  const performCheckout = async () => {
    if (!items.length || isSubmitting) return;
    if (orderMode === "ADMIN" && !selectedCustomer) {
      resetCustomerSelection();
      return;
    }
    if (missingContact()) {
      setShowContactModal(true);
      return;
    }
    setIsSubmitting(true);
    try {
      const { idToken, lineUserId, displayName } = await requireLiffAuth();

      const payload = {
        action: orderMode === "ADMIN" ? "admin_order" : "order",
        idToken,
        lineUserId,
        displayName,
        selectedCustomerId:
          orderMode === "ADMIN" ? selectedCustomer?.customerId : undefined,
        store: contactInfo.store,
        area: contactInfo.area,
        phone: contactInfo.phone,
        address: contactInfo.address,
        cart: items.map((i) => ({
          SKU: i.id,
          Brand: i.brand,
          Size: i.size,
          Name: i.name,
          qty: i.qty,
          ...(orderMode === "ADMIN" ? { unitPrice: priceOf(i) } : {}),
        })),
      };

      const res = await fetch(
        orderMode === "ADMIN" ? "/api/admin" : "/api/order",
        {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        if (isExpiredLineTokenError(data.error)) {
          await restartLiffAuth();
        }
        throw new Error(data.error || "Order failed");
      }

      clearCart();
      dismissCart();
      forgetLoyalty();
      triggerOrderSuccess(
        data.orderId,
        orderMode === "SELF" ? data.loyalty : null,
      );
      if (orderMode === "SELF") persistContact(contactInfo);
      if (orderMode === "ADMIN") {
        setSelectedCustomer(null);
        setContactInfo(EMPTY_CONTACT);
      }
    } catch (e) {
      if (e instanceof LiffReauthStartedError) return;
      const msg = e instanceof Error ? e.message : String(e);
      setTimeout(() => alert(`สั่งซื้อไม่สำเร็จ: ${msg}`), 0);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isCartOpen) return null;

  return (
    <div
      className={
        isAdmin
          ? "fixed inset-0 z-50 bg-zipdam-bg pointer-events-auto"
          : "fixed inset-0 z-50 flex items-end justify-center pointer-events-none md:items-center md:p-6"
      }
    >
      {/* Backdrop */}
      {!isAdmin && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={dismissCart}
          className="absolute inset-0 bg-black/40 backdrop-blur-sm pointer-events-auto"
        />
      )}

      {/* Customers keep the compact sheet; admin gets a dedicated full-page checkout. */}
      <motion.div
        variants={isAdmin ? undefined : slideUpSheet}
        key={isAdmin ? "admin-page" : "customer-sheet"}
        initial={isAdmin ? { opacity: 0, y: 0 } : "hidden"}
        animate={isAdmin ? { opacity: 1, y: 0 } : "show"}
        exit={isAdmin ? { opacity: 0, y: 0 } : "exit"}
        transition={prefersReducedMotion ? { duration: 0 } : undefined}
        drag={isAdmin ? "x" : false}
        dragDirectionLock={isAdmin}
        dragConstraints={isAdmin ? { left: 0, right: 360 } : undefined}
        dragElastic={isAdmin ? 0.08 : undefined}
        onDragEnd={(_, info) => {
          if (!isAdmin || typeof window === "undefined") return;
          const shouldDismiss =
            info.offset.x > window.innerWidth * 0.3 || info.velocity.x > 650;
          if (shouldDismiss) dismissCart();
        }}
        style={{ maxHeight: isAdmin ? "100dvh" : "85dvh" }}
        className={
          isAdmin
            ? "relative mx-auto flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-zipdam-bg"
            : "relative flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-[32px] border-t border-zipdam-border bg-zipdam-surface shadow-2xl pointer-events-auto md:max-w-lg md:rounded-[32px] md:border"
        }
      >
        {/* Handle */}
        {!isAdmin && (
          <div
            className="flex w-full shrink-0 justify-center pt-3 pb-1 md:hidden"
            onClick={dismissCart}
          >
            <div className="h-1.5 w-12 rounded-full bg-gray-300"></div>
          </div>
        )}

        {/* Header */}
        {isAdmin ? (
          <div className="shrink-0 border-b border-black/[0.06] bg-zipdam-bg px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
            <button
              type="button"
              aria-label="กลับไปเลือกสินค้า"
              onClick={dismissCart}
              className="-ml-2 flex min-h-11 items-center gap-0.5 rounded-xl px-2 text-sm font-semibold text-zipdam-gold active:scale-[0.97]"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.25} d="m15 18-6-6 6-6" />
              </svg>
              เลือกสินค้า
            </button>
            <div className="mt-1">
              <h2 className="text-[32px] font-bold leading-none tracking-[-0.035em] text-zipdam-text">{TH.cart}</h2>
              <p className="mt-1 text-sm text-zipdam-muted">สั่งให้ลูกค้า</p>
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 items-center justify-between border-b border-zipdam-border px-6 py-4">
            <h2 className="text-xl font-bold text-zipdam-text">{TH.cart}</h2>
          <button
            onClick={dismissCart}
            className="text-zipdam-muted hover:text-zipdam-text"
            aria-label="ปิดตะกร้า"
          >
            <svg
              className="w-6 h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
          </div>
        )}

        {/* Scrollable body: admin picker + contact + items */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Admin order mode */}
        {isAdmin && (
          <div className="mx-auto w-full max-w-2xl px-4 pb-2 pt-5 sm:px-6">
            <div className="rounded-[30px] bg-white/55 p-4 shadow-[0_14px_40px_rgba(24,24,24,0.04)]">
              <div className="mb-3 flex items-center justify-between px-1">
                <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] text-zipdam-gold">
                  <span className="h-1.5 w-1.5 rounded-full bg-zipdam-gold" aria-hidden="true" />
                  ผู้รับออเดอร์
                </span>
                {!selectedCustomer && <span className="text-xs text-zipdam-muted">เลือกก่อนยืนยัน</span>}
              </div>
              {!selectedCustomer && (
                <div className="space-y-3">
                  <p className="text-[17px] font-semibold tracking-[-0.01em] text-zipdam-text">
                    เลือกซอย ร้าน และลูกค้า
                  </p>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!directory) void searchCustomers(customerQuery);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      aria-label="ค้นหาลูกค้าทุกร้าน"
                      className="min-h-12 min-w-0 flex-1 rounded-[22px] bg-white px-4 text-sm text-zipdam-text placeholder:text-zipdam-muted shadow-[0_8px_24px_rgba(24,24,24,0.04)] focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                      placeholder="ค้นหาชื่อ ร้าน หรือเบอร์โทร"
                      value={customerQuery}
                      onChange={(event) => setCustomerQuery(event.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={customerSearching}
                      className="min-h-12 rounded-[22px] bg-zipdam-gold/10 px-4 text-sm font-bold text-zipdam-gold shadow-[0_8px_20px_rgba(24,24,24,0.03)] transition-transform active:scale-[0.97] disabled:opacity-60"
                    >
                      {customerSearching ? "..." : "ค้นหา"}
                    </button>
                  </form>

                  {directoryLoading && !directory && (
                    <div className="space-y-3 rounded-[20px] bg-white p-3" aria-label="กำลังโหลดรายชื่อร้าน">
                      <div className="grid grid-cols-3 gap-2">
                        {[0, 1, 2, 3, 4, 5].map((item) => (
                          <div key={item} className={`h-14 rounded-2xl bg-zipdam-surface2 ${prefersReducedMotion ? "" : "animate-pulse"}`} />
                        ))}
                      </div>
                      {[0, 1].map((item) => (
                        <div key={item} className={`h-14 rounded-[18px] bg-zipdam-surface2 ${prefersReducedMotion ? "" : "animate-pulse"}`} />
                      ))}
                    </div>
                  )}
                  <AnimatePresence mode="wait" initial={false}>
                    {directory && !customerQuery.trim() && (
                      <motion.div
                        key={`picker-${pickZone || "root"}-${pickGroup || ""}-${pickStore || ""}`}
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? undefined : { opacity: 0, y: -5 }}
                        transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                      >
                        {renderDirectory()}
                      </motion.div>
                    )}
                  </AnimatePresence>
                  {directory && customerQuery.trim() && (
                    <div className="space-y-2">
                      <p className="px-1 text-xs font-semibold text-zipdam-muted">
                        ผลการค้นหาทุกร้าน
                      </p>
                      {queryMatches.length ? (
                        queryMatches.map(renderCustomerCard)
                      ) : (
                        <div className="rounded-[22px] bg-white px-3 py-4 text-center text-sm text-zipdam-muted shadow-[0_8px_22px_rgba(24,24,24,0.035)]">
                          ไม่พบลูกค้า ลองเลือกซอยและร้านเพื่อเพิ่มคนใหม่
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => startCreateCustomer()}
                        className="min-h-12 w-full rounded-[22px] bg-white px-4 text-sm font-semibold text-zipdam-muted shadow-[0_8px_22px_rgba(24,24,24,0.035)] active:scale-[0.97]"
                      >
                        + เพิ่มลูกค้าใหม่
                      </button>
                    </div>
                  )}
                  {directoryFailed && (
                    <div className="space-y-2">
                      <p className="px-1 text-xs text-zipdam-muted">
                        ใช้การค้นหารายชื่อเดิมแทน
                      </p>
                      {customerSearchError && (
                        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                          {customerSearchError}
                        </div>
                      )}
                      {!customerSearching && !customerSearchError && customerResults.length === 0 && (
                        <div className="rounded-[22px] bg-white px-3 py-4 text-center text-sm text-zipdam-muted shadow-[0_8px_22px_rgba(24,24,24,0.035)]">
                          ไม่พบลูกค้า
                        </div>
                      )}
                      {customerResults.map(renderCustomerCard)}
                      <button
                        type="button"
                        onClick={() => startCreateCustomer()}
                        className="min-h-12 w-full rounded-[22px] bg-white px-4 text-sm font-semibold text-zipdam-muted shadow-[0_8px_22px_rgba(24,24,24,0.035)] active:scale-[0.97]"
                      >
                        + เพิ่มลูกค้าใหม่
                      </button>
                    </div>
                  )}
                </div>
              )}
              {orderMode === "ADMIN" && selectedCustomer && (
                <motion.div
                  layout={!prefersReducedMotion}
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="w-full rounded-[26px] bg-white p-4 text-left shadow-[0_12px_32px_rgba(24,24,24,0.045)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={changeCustomer}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-[17px] font-bold tracking-[-0.01em] text-zipdam-text">
                        {selectedCustomer.store || "ยังไม่มีชื่อร้าน"}
                      </div>
                      <div className="mt-0.5 text-xs text-zipdam-muted">
                        {selectedCustomer.displayName}
                        {selectedCustomer.area ? ` • ${selectedCustomer.area}` : ""}
                        {selectedCustomer.phone
                          ? ` • ${selectedCustomer.phone}`
                          : ""}
                      </div>
                      {missingContact() && (
                        <div className="mt-1 text-xs font-semibold text-red-600">
                          ข้อมูลจัดส่งยังไม่ครบ — กด "แก้ที่อยู่"
                        </div>
                      )}
                    </button>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <button
                        type="button"
                        onClick={changeCustomer}
                        className="min-h-8 rounded-full bg-zipdam-gold/10 px-3 text-xs font-bold text-zipdam-gold active:scale-[0.97]"
                      >
                        เปลี่ยน
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowContactModal(true)}
                        className="text-xs font-semibold text-zipdam-muted underline underline-offset-2"
                      >
                        แก้ที่อยู่
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>
          </div>
        )}

        {/* Delivery details on one line; the edit dialog holds the rest.
            Admin sees these inside the customer card above instead. */}
        {!isAdmin && (
        <div className="px-6 pt-4">
          <button
            type="button"
            onClick={() =>
              isAdmin && !selectedCustomer
                ? resetCustomerSelection()
                : setShowContactModal(true)
            }
            className={`w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm ${
              missingContact()
                ? "border border-dashed border-zipdam-gold bg-zipdam-gold/5"
                : "bg-zipdam-surface2"
            }`}
          >
            <svg className="w-4 h-4 shrink-0 text-zipdam-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z" />
              <circle cx="12" cy="9.5" r="2.5" strokeWidth={2} />
            </svg>
            <span className="flex-1 min-w-0 truncate text-zipdam-text">
              {missingContact()
                ? contactLoading
                  ? "กำลังดึงข้อมูล..."
                  : TH.contactMissing
                : `${
                    orderMode === "ADMIN"
                      ? `${TH.deliverToCustomer} ${selectedCustomer?.displayName || "ลูกค้า"}`
                      : TH.deliverTo
                  } ${[contactInfo.store, contactInfo.area].filter(Boolean).join(" · ")}`}
            </span>
            <span className="shrink-0 text-sm font-semibold text-zipdam-gold">
              {TH.editShort}
            </span>
          </button>
        </div>
        )}

        {/* Items Scroll */}
        <div className={isAdmin ? "mx-auto mt-3 w-full max-w-2xl space-y-3 px-4 pb-6 sm:px-6" : "mt-4 space-y-6 bg-zipdam-bg/50 p-6"}>
          {isAdmin && (
            <p className="flex items-center gap-2 px-1 pt-2 text-xs font-semibold uppercase tracking-[0.1em] text-zipdam-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-zipdam-gold" aria-hidden="true" />
              รายการสินค้า
            </p>
          )}
          {items.length === 0 ? (
            <div className={`text-center text-zipdam-muted ${isAdmin ? "rounded-[28px] bg-white py-12 shadow-[0_12px_32px_rgba(24,24,24,0.04)]" : "py-10"}`}>
              {TH.emptyCart}
            </div>
          ) : (
            items.map((item) => (
              <motion.div
                key={item.id}
                layout={!prefersReducedMotion}
                initial={isAdmin && !prefersReducedMotion ? { opacity: 0, y: 8 } : false}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, x: -18 }}
                className={isAdmin ? "flex gap-4 rounded-[28px] bg-white p-3 shadow-[0_12px_32px_rgba(24,24,24,0.04)]" : "flex gap-4"}
              >
                <ProductImage
                  product={item}
                  className={isAdmin ? "h-20 w-20 shrink-0 rounded-[18px] bg-zipdam-surface2 p-1.5" : "h-16 w-16 shrink-0 rounded-xl bg-white p-1"}
                />
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex justify-between items-start">
                      <h3 className={`${isAdmin ? "pr-2 text-[16px] font-semibold leading-snug tracking-[-0.01em]" : "font-semibold"} text-zipdam-text`}>
                        {item.name}
                      </h3>
                      <span className={`${isAdmin ? "text-base text-zipdam-text" : "text-sm text-zipdam-gold"} font-bold`}>
                        {formatTHB(Math.round(priceOf(item) * item.qty))}
                      </span>
                    </div>
                    <p className={`${isAdmin ? "mt-1" : ""} text-xs text-zipdam-muted`}>
                      {item.brand} • {sizeLabel(item) || packLabel(item)}
                    </p>
                    {adminPricing && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <label className="flex items-center gap-1.5 rounded-full bg-zipdam-surface2 py-1 pl-3 pr-1">
                          <span className="text-zipdam-muted">ราคาละ ฿</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="any"
                            value={priceDraft[item.id] ?? ""}
                            placeholder={String(currentPrice(item))}
                            onChange={(event) =>
                              setPriceDraft((draft) => ({ ...draft, [item.id]: event.target.value }))
                            }
                            aria-label={`ราคาขาย ${item.name}`}
                            className="w-20 rounded-full bg-white px-2 py-1 text-right text-sm font-semibold text-zipdam-text outline-none focus:ring-2 focus:ring-zipdam-gold/40"
                          />
                        </label>
                        {lastPrices[item.id] ? (
                          <span className="text-zipdam-gold">ร้านนี้ครั้งก่อน ฿{lastPrices[item.id]}</span>
                        ) : pricesLoading ? (
                          <span className="text-zipdam-muted">กำลังดูราคาเดิม…</span>
                        ) : null}
                        {priceOf(item) !== currentPrice(item) && (
                          <span className="text-zipdam-muted">ราคาเว็บ ฿{currentPrice(item)}</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={`${isAdmin ? "mt-3" : "mt-2"} flex items-center gap-4`}>
                    <div className={`${isAdmin ? "rounded-full border-transparent bg-zipdam-surface2 px-1" : "rounded-lg border border-zipdam-border bg-white shadow-sm"} flex items-center`}>
                      <button
                        onClick={() => updateQty(item.id, -1)}
                        aria-label={`ลด ${item.name}`}
                        className={`${isAdmin ? "h-9 w-9 rounded-full text-lg active:scale-90" : "h-9 w-9"} flex items-center justify-center text-zipdam-muted hover:text-zipdam-text`}
                      >
                        -
                      </button>
                      {isAdmin ? (
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          step={1}
                          value={qtyDraft[item.id] ?? String(item.qty)}
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) => {
                            const raw = event.target.value;
                            setQtyDraft((draft) => ({ ...draft, [item.id]: raw }));
                            const next = Math.floor(Number(raw));
                            if (next >= 1 && next !== item.qty) updateQty(item.id, next - item.qty);
                          }}
                          onBlur={(event) => commitQty(item.id, item.qty, event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                          }}
                          aria-label={`จำนวน ${item.name}`}
                          className="w-14 appearance-none rounded-full bg-white py-1 text-center text-sm font-semibold text-zipdam-text outline-none focus:ring-2 focus:ring-zipdam-gold/40 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                      ) : (
                        <span className="w-6 text-center text-sm font-semibold text-zipdam-text">
                          {item.qty}
                        </span>
                      )}
                      <button
                        onClick={() => updateQty(item.id, 1)}
                        aria-label={`เพิ่ม ${item.name}`}
                        className={`${isAdmin ? "h-9 w-9 rounded-full text-lg active:scale-90" : "h-9 w-9"} flex items-center justify-center text-zipdam-muted hover:text-zipdam-text`}
                      >
                        +
                      </button>
                    </div>
                    <button
                      onClick={() => removeFromCart(item.id)}
                      className={`${isAdmin ? "rounded-full px-2 py-1" : "underline"} text-xs font-medium text-zipdam-danger`}
                    >
                      {TH.remove}
                    </button>
                  </div>
                </div>
              </motion.div>
            ))
          )}
        </div>
        </div>

        {/* Footer Totals */}
        <div className={isAdmin
          ? "shrink-0 border-t border-black/[0.06] bg-zipdam-bg px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6"
          : "shrink-0 border-t border-zipdam-border bg-zipdam-surface p-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] md:pb-6"}>
          {orderMode === "SELF" && loyalty && itemsTotal > 0 && (
            <div className="mb-3">
              <LoyaltyBar
                loyalty={loyalty}
                title={TH.loyaltyAfterOrder}
                addAmount={itemsTotal}
              />
            </div>
          )}
          <div className={isAdmin ? "mx-auto mb-3 max-w-2xl rounded-[24px] bg-white p-4 text-sm shadow-[0_12px_32px_rgba(24,24,24,0.04)]" : "mb-4 space-y-2 text-sm"}>
            <div className="flex justify-between text-zipdam-muted">
              <span>{TH.subtotal}</span>
              <span>{formatTHB(itemsTotal)}</span>
            </div>
            <div className="flex justify-between text-zipdam-muted">
              <span>{TH.shipping}</span>
              <span>{formatTHB(shippingFee)}</span>
            </div>
            {itemsTotal > 0 && shippingGap > 0 && (
              <p className="-mt-1 text-right text-xs text-zipdam-gold">
                {TH.shippingRemaining} {formatTHB(shippingGap)} {TH.shippingDropsTo}{" "}
                {formatTHB(SHIPPING_FEE)}
              </p>
            )}
            <div className={`flex justify-between border-t pt-2 text-zipdam-text ${isAdmin ? "mt-2 border-black/[0.06] text-[17px] font-bold" : "border-zipdam-border text-lg font-bold"}`}>
              <span>{TH.total}</span>
              <motion.span
                key={grandTotal}
                initial={prefersReducedMotion ? false : { opacity: 0.35, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className={isAdmin ? "text-zipdam-text" : "bg-zipdam-gradient bg-clip-text text-transparent"}
              >
                {formatTHB(grandTotal)}
              </motion.span>
            </div>
          </div>

          <motion.button
            whileTap={prefersReducedMotion ? undefined : (isAdmin ? { scale: 0.97 } : tapScale)}
            className={isAdmin
              ? "mx-auto flex h-14 w-full max-w-2xl items-center justify-between rounded-[22px] bg-zipdam-text px-5 text-white shadow-[0_12px_28px_rgba(20,20,20,0.22)] transition-shadow disabled:cursor-not-allowed disabled:opacity-50"
              : "h-14 w-full rounded-xl bg-zipdam-gradient text-lg font-bold text-white shadow-lg shadow-zipdam-gold/20 transition-shadow hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50"}
            disabled={items.length === 0 || isSubmitting}
            onClick={() => performCheckout()}
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/60 border-t-transparent rounded-full animate-spin"></span>
                <span>กำลังสั่งซื้อ...</span>
              </span>
            ) : isAdmin ? (
              <>
                <span className="flex flex-col items-start">
                  <span className="text-[11px] font-medium text-white/65">รวมทั้งหมด</span>
                  <motion.span
                    key={`checkout-${grandTotal}`}
                    initial={prefersReducedMotion ? false : { opacity: 0.35, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-base font-bold tabular-nums"
                  >
                    {formatTHB(grandTotal)}
                  </motion.span>
                </span>
                <span className="flex items-center gap-1 text-base font-bold">
                  {TH.placeOrder}
                  <span aria-hidden="true">›</span>
                </span>
              </>
            ) : (
              TH.placeOrder
            )}
          </motion.button>
        </div>
      </motion.div>

      {/* Create customer form only; choosing a customer stays inline in the cart. */}
      <AnimatePresence>
        {showCreateCustomer && (
          <motion.div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 px-4 pointer-events-auto"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowCreateCustomer(false)}
          >
            <div
              className="flex h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="border-b border-zipdam-border p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">
                      {createCustomerMode === "full" ? "สร้างลูกค้าใหม่" : "เพิ่มลูกค้าใหม่"}
                    </h3>
                    <p className="mt-1 text-sm text-gray-600">
                      {createCustomerMode === "full"
                        ? "ลูกค้าใหม่จะยังไม่เชื่อม LINE และไม่ร่วมสะสมยอด"
                        : "กรอกเฉพาะข้อมูลที่ยังขาดได้เลย"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateCustomer(false)}
                    className="text-gray-400 hover:text-gray-700"
                  >
                    ✕
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateCustomer(false);
                    setCustomerCreateError("");
                  }}
                  className="mt-4 text-sm font-semibold text-zipdam-gold"
                >
                  ← กลับไปเลือกลูกค้า
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                  {customerCreateError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                      {customerCreateError}
                    </div>
                  )}
                  <div>
                    <label className="text-sm font-medium text-gray-700">ชื่อลูกค้า</label>
                    <input
                      autoFocus
                      className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                      placeholder="ชื่อที่ใช้เรียกลูกค้า"
                      value={newCustomer.displayName}
                      onChange={(event) =>
                        setNewCustomer((current) => ({ ...current, displayName: event.target.value }))
                      }
                    />
                  </div>
                  {createCustomerMode === "full" && (
                    <>
                      <div>
                        <label className="text-sm font-medium text-gray-700">ชื่อร้าน</label>
                        <input
                          className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                          placeholder="ชื่อร้าน"
                          value={newCustomer.store}
                          onChange={(event) =>
                            setNewCustomer((current) => ({ ...current, store: event.target.value, storeId: "" }))
                          }
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium text-gray-700">ซอย / พื้นที่</label>
                        <input
                          className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                          placeholder="พื้นที่จัดส่ง"
                          value={newCustomer.area}
                          onChange={(event) =>
                            setNewCustomer((current) => ({ ...current, area: event.target.value }))
                          }
                        />
                      </div>
                    </>
                  )}
                  {createCustomerMode === "group" && (
                    <div>
                      <label className="text-sm font-medium text-gray-700">ร้าน</label>
                      <input
                        list="zipdam-create-store-options"
                        className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                        placeholder="เลือกร้านเดิม หรือพิมพ์ชื่อร้าน"
                        value={newCustomer.store}
                        onChange={(event) => {
                          const store = quickCreateStores.find((item) => item.name === event.target.value);
                          setNewCustomer((current) => ({
                            ...current,
                            store: event.target.value,
                            storeId: store?.storeId || "",
                          }));
                        }}
                      />
                      <datalist id="zipdam-create-store-options">
                        {quickCreateStores.map((store) => <option key={store.storeId} value={store.name} />)}
                      </datalist>
                    </div>
                  )}
                  {createCustomerMode === "store" && (
                    <p className="rounded-xl bg-zipdam-surface2 px-3 py-2 text-sm text-zipdam-muted">
                      ร้าน: <span className="font-semibold text-zipdam-text">{newCustomer.store}</span>
                    </p>
                  )}
                  <div>
                    <label className="text-sm font-medium text-gray-700">
                      เบอร์โทร {createCustomerMode !== "full" && "(ถ้ามี)"}
                    </label>
                    <input
                      inputMode="tel"
                      className="mt-1 min-h-11 w-full rounded-xl border border-gray-200 px-3 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                      placeholder="เช่น 0812345678"
                      value={newCustomer.phone}
                      onChange={(event) =>
                        setNewCustomer((current) => ({ ...current, phone: event.target.value }))
                      }
                    />
                  </div>
                  {createCustomerMode === "full" && (
                    <div>
                      <label className="text-sm font-medium text-gray-700">ที่อยู่ (ถ้ามี)</label>
                      <textarea
                        className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                        placeholder="บ้านเลขที่, อาคาร, หมายเหตุจัดส่ง"
                        rows={3}
                        value={newCustomer.address}
                        onChange={(event) =>
                          setNewCustomer((current) => ({ ...current, address: event.target.value }))
                        }
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={customerCreating}
                    onClick={() => void createCustomer()}
                    className="h-12 w-full rounded-xl bg-zipdam-gradient font-bold text-white shadow-md disabled:opacity-60"
                  >
                    {customerCreating
                      ? "กำลังสร้างลูกค้า..."
                      : "สร้างและเลือกลูกค้านี้"}
                  </button>
                </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Contact info modal */}
      <AnimatePresence>
        {showContactModal && (
          <motion.div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 pointer-events-auto"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowContactModal(false)}
          >
            <div
              className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">
                    ข้อมูลร้าน / การจัดส่ง
                  </h3>
                  <p className="text-sm text-gray-600 mt-1">
                    {orderMode === "ADMIN"
                      ? "ข้อมูลนี้จะบันทึกลงโปรไฟล์ลูกค้าเมื่อสร้างออเดอร์"
                      : "กรอกครั้งเดียว ระบบจะจำให้ครั้งต่อไป"}
                  </p>
                </div>
                <button
                  onClick={() => setShowContactModal(false)}
                  className="text-gray-400 hover:text-gray-700"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-sm font-medium text-gray-700">
                    ชื่อร้าน
                  </label>
                  <input
                    className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                    placeholder="เช่น Play2Girl, Magic"
                    value={contactInfo.store}
                    onChange={(e) =>
                      setContactInfo((prev) => ({
                        ...prev,
                        store: e.target.value,
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">
                    ซอย / พื้นที่
                  </label>
                  <input
                    className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                    placeholder="เช่น ซ.กิ่งแก้ว 25/1"
                    value={contactInfo.area}
                    onChange={(e) =>
                      setContactInfo((prev) => ({
                        ...prev,
                        area: e.target.value,
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">
                    เบอร์โทร
                  </label>
                  <input
                    className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                    placeholder="เช่น 0812345678"
                    value={contactInfo.phone}
                    onChange={(e) =>
                      setContactInfo((prev) => ({
                        ...prev,
                        phone: e.target.value,
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">
                    ที่อยู่ (ถ้ามี)
                  </label>
                  <textarea
                    className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                    placeholder="บ้านเลขที่, อาคาร, หมายเหตุจัดส่ง"
                    value={contactInfo.address}
                    onChange={(e) =>
                      setContactInfo((prev) => ({
                        ...prev,
                        address: e.target.value,
                      }))
                    }
                    rows={3}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-sm text-gray-500">
                <span>
                  {contactLoading
                    ? "กำลังเช็คข้อมูลเดิม..."
                    : "บันทึกเพื่อใช้ครั้งต่อไป"}
                </span>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  className="flex-1 h-12 rounded-xl border border-gray-200 text-gray-700 font-semibold"
                  onClick={() => setShowContactModal(false)}
                  disabled={isSavingContact}
                >
                  ยกเลิก
                </button>
                <button
                  className="flex-1 h-12 rounded-xl bg-zipdam-gradient text-white font-bold shadow-md disabled:opacity-60 disabled:cursor-not-allowed"
                  disabled={
                    isSavingContact ||
                    !contactInfo.store ||
                    !contactInfo.area ||
                    !contactInfo.phone
                  }
                  onClick={saveContactProfile}
                >
                  {isSavingContact
                    ? "กำลังบันทึก..."
                    : orderMode === "ADMIN"
                      ? "ใช้ข้อมูลนี้"
                      : "บันทึก"}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
