/* How long someone has been offline, and the 90-day rule: an account nobody has opened for
   90 days is deleted (the server does the deleting; this file only words it). */
export const INACTIVE_DELETE_DAYS = 90;
export const WARN_FROM_DAYS = 60; /* show the countdown from here on */
const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function offlineMs(lastSeen, now = Date.now()) {
  const t = Number(lastSeen) || 0;
  return t ? Math.max(0, now - t) : null; /* null: never seen */
}

/* "vừa xong" · "5 phút" · "3 giờ" · "12 ngày" · "2 tháng" */
export function durationLabel(ms) {
  if (ms < MIN) return "vừa xong";
  if (ms < HOUR) return `${Math.floor(ms / MIN)} phút`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} giờ`;
  const d = Math.floor(ms / DAY);
  if (d < 120) return `${d} ngày`;
  return `${Math.floor(d / 30)} tháng`;
}

/* One line for a person row. user: { presence, lastSeen } */
export function presenceLine(user, now = Date.now()) {
  if (!user) return "";
  if (user.presence && user.presence !== "offline") return { online: "Đang hoạt động", idle: "Đang rảnh", dnd: "Không làm phiền" }[user.presence] || "Đang hoạt động";
  const ms = offlineMs(user.lastSeen, now);
  if (ms === null) return "Chưa từng truy cập";
  return ms < MIN ? "Vừa offline" : `Offline ${durationLabel(ms)} trước`;
}

/* Whole days left before the 90-day deletion, or null while it is still far away */
export function daysUntilDelete(lastSeen, now = Date.now()) {
  const ms = offlineMs(lastSeen, now);
  if (ms === null) return null;
  const left = INACTIVE_DELETE_DAYS - Math.floor(ms / DAY);
  return left <= INACTIVE_DELETE_DAYS - WARN_FROM_DAYS ? Math.max(0, left) : null;
}
