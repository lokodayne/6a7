import React from "react";
import { useI18n } from "../context/I18nContext";
import { useSite } from "../app/SiteDataContext";
import { Avatar, TiltCard } from "../ui/primitives";

/* Helpers shared by several pages */

export function nextBirthday(bd) {
  if (!bd) return null;
  const mmdd = bd.length === 10 ? bd.slice(5) : bd;
  const [m, d] = mmdd.split("-").map(Number);
  if (!m || !d) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), m - 1, d);
  if (next < today) next = new Date(now.getFullYear() + 1, m - 1, d);
  return { date: next, days: Math.round((next - today) / 86400000), month: m, day: d };
}

export function nextAnniversary(iso) {
  if (!iso) return null;
  const base = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(base.getTime())) return null;
  const now = new Date();
  let next = new Date(now.getFullYear(), base.getMonth(), base.getDate());
  if (next.getTime() < now.getTime() - 86400000) next = new Date(now.getFullYear() + 1, base.getMonth(), base.getDate());
  return { date: next, years: next.getFullYear() - base.getFullYear() };
}

/* Deterministic daily pick so "memory of the day" is the same for everyone today */
export function dailyPick(list, salt = "") {
  if (!list.length) return null;
  const d = new Date();
  const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}${salt}`;
  let h = 0;
  for (const c of key) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

export function StudentCard({ s, index = 0, compact = false }) {
  const { L } = useI18n();
  const site = useSite();
  const bd = nextBirthday(s.birthday);
  const linkedUser = s.username ? site.members.find((m) => m.username.toLowerCase() === s.username.toLowerCase()) : null;
  return (
    <TiltCard as="a" href={`/members/${s.id}`} className={`st-card${compact ? " is-compact" : ""}`} data-reveal="up" style={{ "--d": `${(index % 8) * 50}ms` }}>
      <span className="st-card-bg" aria-hidden="true" />
      <Avatar name={s.name} mediaId={s.avatarId || (linkedUser && site.accounts[linkedUser.id])} size={compact ? 64 : 84} className="st-avatar" />
      <span className="st-name">{s.name}</span>
      {s.nickname && <span className="st-nick">“{s.nickname}”</span>}
      {!compact && (
        <span className="st-tags">
          {s.classRole && <span className="st-role">{s.classRole}</span>}
          {(s.interests || []).slice(0, 2).map((i) => (
            <span key={i} className="st-int">{i}</span>
          ))}
        </span>
      )}
      {bd && bd.days <= 7 && (
        <span className="st-bday" title={L("Sắp đến sinh nhật", "Birthday soon")}>
          🎂 {bd.days === 0 ? L("Hôm nay!", "Today!") : L(`${bd.days} ngày`, `${bd.days}d`)}
        </span>
      )}
    </TiltCard>
  );
}

export function StaffOnly({ children }) {
  const site = useSite();
  return site.viewer.isStaff ? children : null;
}
