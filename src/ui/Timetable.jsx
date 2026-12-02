import React from "react";
import { useI18n } from "../context/I18nContext";
import { useSite } from "../app/SiteDataContext";
import { Button } from "./primitives";
import { useLightbox } from "./Lightbox";

export const DEFAULT_TIMETABLE = {
  effectiveFrom: "16/11/2026",
  days: ["THỨ 2", "THỨ 3", "THỨ 4", "THỨ 5", "THỨ 6"],
  morningTime: "7h30 - 11h00",
  afternoonTime: "13h15 - 16h45",
  lunch: "Nghỉ trưa — Nạp năng lượng để học tốt hơn!",
  morning: [
    ["HĐTN_1", "CÔNG NGHỆ", "TOÁN", "VĂN", "TOÁN TH"],
    ["HĐTN_2", "KHOA HỌC TH", "TOÁN", "VĂN", "TOÁN TH"],
    ["TOÁN", "KHOA HỌC TH", "TIN", "KHTN", "VĂN"],
    ["TOÁN", "KHOA HỌC TH", "GDCD", "KHTN", "LSDL"]
  ],
  afternoon: [
    ["KHTN", "MỸ THUẬT", "KHTN", "NHẠC", "VĂN"],
    ["TIẾNG ANH TH", "ANH", "GDĐP", "HĐTN_3", "Kỹ năng sống"],
    ["TIẾNG ANH TH", "GDTC", "ANH", "LSDL", "IC3"],
    ["TIẾNG ANH TH", "GDTC", "ANH", "LSDL", "STEM"]
  ]
};

export default function ClassTimetable({ compact = false }) {
  const { L } = useI18n();
  const site = useSite();
  const lb = useLightbox();
  const raw = site.settings?.schedule;
  const sc = raw && Array.isArray(raw.morning) && Array.isArray(raw.afternoon) ? { ...DEFAULT_TIMETABLE, ...raw } : DEFAULT_TIMETABLE;
  const days = Array.isArray(sc.days) && sc.days.length ? sc.days : DEFAULT_TIMETABLE.days;
  const todayIdx = (new Date().getDay() + 6) % 7; // 0 = Mon .. 4 = Fri

  const openPoster = () => {
    lb.open([
      {
        id: "timetable-poster",
        ephemeral: true,
        builtin: true,
        kind: "image",
        src: "/assets/timetable-6a7.jpg",
        title: L("Thời khóa biểu Lớp 6A7 – Áp dụng từ 16/11/2026", "Class 6A7 Timetable – Effective 16/11/2026")
      }
    ]);
  };

  return (
    <div className={`tkb-card ui-card${compact ? " is-compact" : ""}`} data-reveal="up">
      <div className="tkb-head">
        <div className="tkb-head-info">
          <span className="tkb-badge">📅 {L(`Áp dụng từ ngày ${sc.effectiveFrom || "16/11/2026"}`, `Effective ${sc.effectiveFrom || "16/11/2026"}`)}</span>
          <span className="tkb-sub">{L("Thứ 2 – Thứ 6 · Học 2 buổi/ngày", "Mon – Fri · Morning & Afternoon")}</span>
        </div>
        <Button variant="soft" size="sm" icon="image" onClick={openPoster}>
          {L("Xem ảnh TKB gốc", "View timetable poster")}
        </Button>
      </div>

      <div className="tkb-scroll">
        <table className="tkb-table" aria-label={L("Thời khóa biểu lớp 6A7", "Class 6A7 timetable")}>
          <thead>
            <tr>
              <th scope="col" className="tkb-col-ses">{L("Buổi", "Session")}</th>
              <th scope="col" className="tkb-col-per">{L("Tiết", "Period")}</th>
              {days.map((d, i) => (
                <th key={d} scope="col" className={`tkb-col-day is-d${i}${i === todayIdx ? " is-today" : ""}`}>
                  <span>{d}</span>
                  {i === todayIdx && <small>{L("Hôm nay", "Today")}</small>}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {sc.morning.map((row, rIdx) => (
              <tr key={`m-${rIdx}`}>
                {rIdx === 0 && (
                  <th scope="rowgroup" rowSpan={sc.morning.length} className="tkb-ses is-morning">
                    <span className="tkb-ses-ico" aria-hidden="true">☀️</span>
                    <strong>{L("BUỔI SÁNG", "MORNING")}</strong>
                    <small>{sc.morningTime || "7h30 - 11h00"}</small>
                  </th>
                )}
                <th scope="row" className="tkb-per">{rIdx + 1}</th>
                {days.map((_, dIdx) => (
                  <td key={dIdx} className={`tkb-cell is-d${dIdx}${dIdx === todayIdx ? " is-today" : ""}`}>
                    {row[dIdx] || ""}
                  </td>
                ))}
              </tr>
            ))}

            <tr className="tkb-lunch-row">
              <td colSpan={days.length + 2}>
                <div className="tkb-lunch">
                  <span aria-hidden="true">🍱</span>
                  <strong>{L("Nghỉ trưa", "Lunch break")}</strong>
                  <span>· {L("Nạp năng lượng để học tốt hơn!", "Recharge for an awesome afternoon!")}</span>
                </div>
              </td>
            </tr>

            {sc.afternoon.map((row, rIdx) => (
              <tr key={`a-${rIdx}`}>
                {rIdx === 0 && (
                  <th scope="rowgroup" rowSpan={sc.afternoon.length} className="tkb-ses is-afternoon">
                    <span className="tkb-ses-ico" aria-hidden="true">🌤️</span>
                    <strong>{L("BUỔI CHIỀU", "AFTERNOON")}</strong>
                    <small>{sc.afternoonTime || "13h15 - 16h45"}</small>
                  </th>
                )}
                <th scope="row" className="tkb-per">{rIdx + 1}</th>
                {days.map((_, dIdx) => (
                  <td key={dIdx} className={`tkb-cell is-d${dIdx}${dIdx === todayIdx ? " is-today" : ""}`}>
                    {row[dIdx] || ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
