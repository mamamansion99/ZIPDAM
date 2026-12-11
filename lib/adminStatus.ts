import {
  isExpiredLineTokenError,
  requireLiffAuth,
  restartLiffAuth,
} from "./liffAuth";

const ADMIN_KEY = "zipdam_is_admin";

let knownAdminStatus: boolean | null = null;
let adminStatusRequest: Promise<boolean> | null = null;

export const readCachedAdminStatus = () =>
  typeof window !== "undefined" &&
  window.localStorage.getItem(ADMIN_KEY) === "1";

export const getKnownAdminStatus = () => knownAdminStatus;

const saveAdminStatus = (isAdmin: boolean) => {
  if (typeof window === "undefined") return;
  if (isAdmin) window.localStorage.setItem(ADMIN_KEY, "1");
  else window.localStorage.removeItem(ADMIN_KEY);
  window.dispatchEvent(new Event("zipdam-admin-change"));
};

/** Checks once per page load; the local flag only controls the initial UI. */
export const checkAdminStatus = (): Promise<boolean> => {
  if (knownAdminStatus !== null) return Promise.resolve(knownAdminStatus);
  if (adminStatusRequest) return adminStatusRequest;

  adminStatusRequest = (async () => {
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
    if (isExpiredLineTokenError(data?.error)) await restartLiffAuth();

    // Only a successful backend response is allowed to replace the cached UI hint.
    if (!response.ok) throw new Error(data?.error || "ตรวจสอบสิทธิ์แอดมินไม่สำเร็จ");
    const isAdmin = Boolean(data.isAdmin);
    knownAdminStatus = isAdmin;
    saveAdminStatus(isAdmin);
    return isAdmin;
  })().finally(() => {
    adminStatusRequest = null;
  });

  return adminStatusRequest;
};
