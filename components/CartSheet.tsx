import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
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
    itemsTotal,
    grandTotal,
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
  const shippingFee = getShippingFee(itemsTotal);
  const shippingGap = SHIPPING_THRESHOLD - itemsTotal;
  const loyalty = useLoyalty(isCartOpen);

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

  const missingContact = () =>
    !contactInfo.store || !contactInfo.area || !contactInfo.phone;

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

  const renderCustomerCard = (customer: AdminCustomer) => (
                  <button
                    type="button"
                    key={customer.customerId}
                    onClick={() => chooseCustomer(customer)}
                    className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                      selectedCustomer?.customerId === customer.customerId
                        ? "border-zipdam-gold bg-zipdam-gold/5"
                        : "border-zipdam-border bg-white hover:border-zipdam-gold/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-zipdam-text">
                          {customer.displayName}
                        </div>
                        <div className="mt-1 truncate text-sm text-zipdam-muted">
                          {customer.store || "ยังไม่มีชื่อร้าน"}
                        </div>
                        <div className="mt-1 text-xs text-zipdam-muted">
                          {[customer.area, customer.phone]
                            .filter(Boolean)
                            .join(" • ") || "ยังไม่มีข้อมูลจัดส่ง"}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-zipdam-surface2 px-2 py-1 text-[10px] font-medium text-zipdam-muted">
                        {customer.lineUserId
                          ? `LINE …${customer.lineUserId.slice(-6)}`
                          : customer.customerId}
                      </span>
                    </div>
                  </button>
  );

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
    const tile =
      "min-h-12 w-full rounded-2xl border border-zipdam-border bg-white p-3 text-left transition-colors hover:border-zipdam-gold/50";
    const back = (label: string, onClick: () => void) => (
      <button
        type="button"
        onClick={onClick}
        className="mb-1 text-sm font-semibold text-zipdam-gold"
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
          <div className="px-1 pb-1 text-base font-bold text-zipdam-text">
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
              className="min-h-12 w-full rounded-2xl border border-dashed border-zipdam-gold p-3 text-sm font-bold text-zipdam-gold"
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
          <div className="px-1 pb-1 text-base font-bold text-zipdam-text">{label}</div>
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
                </div>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => startCreateCustomer({ area, mode: "group" })}
            className="min-h-12 w-full rounded-2xl border border-dashed border-zipdam-gold p-3 text-sm font-bold text-zipdam-gold"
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
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {zoneList.map(([zone, info]) => (
            <button
              type="button"
              key={zone}
              onClick={() => setPickZone(zone)}
              className={`${tile} ${info.people ? "" : "opacity-60"}`}
            >
              <div className="font-bold text-zipdam-text">ซอย {zone}</div>
              <div className="mt-0.5 text-xs text-zipdam-muted">
                {info.stores} ร้าน · {info.people} คน
              </div>
            </button>
          ))}
        </div>
        {specialGroups.length > 0 && (
          <div className="border-t border-zipdam-border pt-3">
            <p className="mb-2 text-xs font-semibold text-zipdam-muted">ร้านอื่น</p>
            <div className="grid grid-cols-2 gap-2">
              {specialGroups.map((group) => {
                const stores = storesForGroup(group);
                const people = stores.reduce((total, store) => total + countOf(store.storeId), 0);
                return (
                  <button
                    type="button"
                    key={group}
                    onClick={() => setPickGroup(group)}
                    className="min-h-12 rounded-2xl border border-zipdam-border bg-zipdam-surface2 p-3 text-left transition-colors hover:border-zipdam-gold/50"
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
          className="min-h-12 w-full rounded-2xl border border-dashed border-zipdam-border bg-white p-3 text-sm font-semibold text-zipdam-muted"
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
        style={{ maxHeight: isAdmin ? "100dvh" : "85dvh" }}
        className={
          isAdmin
            ? "relative flex h-[100dvh] w-full max-w-2xl mx-auto flex-col overflow-hidden bg-zipdam-surface"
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
        <div className={`flex shrink-0 items-center border-b border-zipdam-border ${isAdmin ? "min-h-16 px-4" : "px-6 py-4 justify-between"}`}>
          {isAdmin && (
            <button
              type="button"
              aria-label="กลับไปเลือกสินค้า"
              onClick={dismissCart}
              className="-ml-2 mr-2 flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-zipdam-gold"
            >
              <span aria-hidden="true">←</span>
              เลือกสินค้า
            </button>
          )}
          <div className={isAdmin ? "flex-1" : ""}>
            <h2 className="text-xl font-bold text-zipdam-text">{TH.cart}</h2>
            {isAdmin && <p className="text-xs text-zipdam-muted">สั่งให้ลูกค้า</p>}
          </div>
          {!isAdmin && (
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
          )}
        </div>

        {/* Scrollable body: admin picker + contact + items */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Admin order mode */}
        {isAdmin && (
          <div className="px-6 pt-4">
            <div className="rounded-2xl border border-zipdam-gold/30 bg-zipdam-gold/5 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-zipdam-gold">
                  สั่งให้ลูกค้า
                </span>
              </div>
              {!selectedCustomer && (
                <div className="space-y-3">
                  <p className="text-sm font-semibold text-zipdam-text">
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
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-zipdam-border bg-white px-3 text-sm text-zipdam-text placeholder:text-zipdam-muted focus:outline-none focus:ring-2 focus:ring-zipdam-gold"
                      placeholder="ค้นหาชื่อ ร้าน หรือเบอร์โทร"
                      value={customerQuery}
                      onChange={(event) => setCustomerQuery(event.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={customerSearching}
                      className="min-h-11 rounded-xl border border-zipdam-gold/40 bg-white px-3 text-sm font-bold text-zipdam-gold disabled:opacity-60"
                    >
                      {customerSearching ? "..." : "ค้นหา"}
                    </button>
                  </form>

                  {directoryLoading && !directory && (
                    <div className="rounded-xl bg-white px-3 py-4 text-center text-sm text-zipdam-muted">
                      กำลังโหลดรายชื่อร้าน...
                    </div>
                  )}
                  {directory && !customerQuery.trim() && renderDirectory()}
                  {directory && customerQuery.trim() && (
                    <div className="space-y-2">
                      <p className="px-1 text-xs font-semibold text-zipdam-muted">
                        ผลการค้นหาทุกร้าน
                      </p>
                      {queryMatches.length ? (
                        queryMatches.map(renderCustomerCard)
                      ) : (
                        <div className="rounded-xl bg-white px-3 py-4 text-center text-sm text-zipdam-muted">
                          ไม่พบลูกค้า ลองเลือกซอยและร้านเพื่อเพิ่มคนใหม่
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => startCreateCustomer()}
                        className="min-h-11 w-full rounded-xl border border-dashed border-zipdam-border bg-white px-3 text-sm font-semibold text-zipdam-muted"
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
                        <div className="rounded-xl bg-white px-3 py-4 text-center text-sm text-zipdam-muted">
                          ไม่พบลูกค้า
                        </div>
                      )}
                      {customerResults.map(renderCustomerCard)}
                      <button
                        type="button"
                        onClick={() => startCreateCustomer()}
                        className="min-h-11 w-full rounded-xl border border-dashed border-zipdam-border bg-white px-3 text-sm font-semibold text-zipdam-muted"
                      >
                        + เพิ่มลูกค้าใหม่
                      </button>
                    </div>
                  )}
                </div>
              )}
              {orderMode === "ADMIN" && selectedCustomer && (
                <div className="w-full rounded-xl border border-zipdam-border bg-white p-3 text-left">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={changeCustomer}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="font-bold text-zipdam-text">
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
                        className="text-xs font-semibold text-zipdam-gold"
                      >
                        เปลี่ยน
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowContactModal(true)}
                        className="text-xs font-semibold text-zipdam-muted underline"
                      >
                        แก้ที่อยู่
                      </button>
                    </div>
                  </div>
                </div>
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
        <div className="mt-4 p-6 space-y-6 bg-zipdam-bg/50">
          {items.length === 0 ? (
            <div className="text-center py-10 text-zipdam-muted">
              {TH.emptyCart}
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="flex gap-4">
                <ProductImage
                  product={item}
                  className="w-16 h-16 rounded-xl bg-white p-1 shrink-0"
                />
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex justify-between items-start">
                      <h3 className="font-semibold text-zipdam-text">
                        {item.name}
                      </h3>
                      <span className="font-bold text-sm text-zipdam-gold">
                        {formatTHB(currentPrice(item) * item.qty)}
                      </span>
                    </div>
                    <p className="text-xs text-zipdam-muted">
                      {item.brand} • {sizeLabel(item) || packLabel(item)}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 mt-2">
                    <div className="flex items-center bg-white rounded-lg border border-zipdam-border shadow-sm">
                      <button
                        onClick={() => updateQty(item.id, -1)}
                        aria-label={`ลด ${item.name}`}
                        className="w-9 h-9 flex items-center justify-center text-zipdam-muted hover:text-zipdam-text"
                      >
                        -
                      </button>
                      <span className="text-sm font-semibold w-6 text-center text-zipdam-text">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateQty(item.id, 1)}
                        aria-label={`เพิ่ม ${item.name}`}
                        className="w-9 h-9 flex items-center justify-center text-zipdam-muted hover:text-zipdam-text"
                      >
                        +
                      </button>
                    </div>
                    <button
                      onClick={() => removeFromCart(item.id)}
                      className="text-xs text-zipdam-danger font-medium underline"
                    >
                      {TH.remove}
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
        </div>

        {/* Footer Totals */}
        <div className="shrink-0 p-6 bg-zipdam-surface border-t border-zipdam-border pb-[max(2.5rem,env(safe-area-inset-bottom))] md:pb-6">
          {orderMode === "SELF" && loyalty && itemsTotal > 0 && (
            <div className="mb-3">
              <LoyaltyBar
                loyalty={loyalty}
                title={TH.loyaltyAfterOrder}
                addAmount={itemsTotal}
              />
            </div>
          )}
          <div className="space-y-2 mb-4 text-sm">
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
            <div className="flex justify-between font-bold text-lg text-zipdam-text pt-2 border-t border-zipdam-border">
              <span>{TH.total}</span>
              <span className="text-transparent bg-clip-text bg-zipdam-gradient">
                {formatTHB(grandTotal)}
              </span>
            </div>
          </div>

          <motion.button
            whileTap={tapScale}
            className="w-full bg-zipdam-gradient text-white h-14 rounded-xl font-bold text-lg shadow-lg shadow-zipdam-gold/20 disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-xl transition-shadow"
            disabled={items.length === 0 || isSubmitting}
            onClick={() => performCheckout()}
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/60 border-t-transparent rounded-full animate-spin"></span>
                <span>กำลังสั่งซื้อ...</span>
              </span>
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
