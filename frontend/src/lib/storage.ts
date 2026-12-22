export const STORAGE_KEYS = {
  kitchenToken: 'savali_kitchen_token',
  kitchenUser: 'savali_kitchen_user',
  managerToken: 'savali_manager_token',
  managerUser: 'savali_manager_user',
  customerSessionPrefix: 'savali_customer_session_',
  customerCartPrefix: 'savali_customer_cart_',
} as const;

export function getCustomerSessionKey(qrToken: string): string {
  return `${STORAGE_KEYS.customerSessionPrefix}${qrToken.slice(0, 32)}`;
}

export function getCustomerCartKey(qrToken: string): string {
  return `${STORAGE_KEYS.customerCartPrefix}${qrToken.slice(0, 32)}`;
}

export function readSessionJson<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeSessionJson<T>(key: string, value: T): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeSessionKey(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}
