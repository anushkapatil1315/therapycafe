const API = import.meta.env.VITE_API_URL || "";
export function getToken() { return localStorage.getItem("therapy_token"); }
export async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}/api${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
export function saveSession(data) {
  localStorage.setItem("therapy_token", data.token);
  localStorage.setItem("therapy_user", JSON.stringify(data.user));
}
export function getUser() {
  try { return JSON.parse(localStorage.getItem("therapy_user") || "null"); } catch { return null; }
}
export function clearSession() {
  localStorage.removeItem("therapy_token");
  localStorage.removeItem("therapy_user");
}
export const money = n => `₹${Number(n || 0).toLocaleString("en-IN")}`;
