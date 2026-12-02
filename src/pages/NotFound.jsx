import React from "react";
import { useI18n } from "../context/I18nContext";
import { usePageMeta } from "../app/meta";
import { Button, EmptyState } from "../ui/primitives";

export default function NotFound({ route }) {
  const { L } = useI18n();
  const offline = route.section === "offline" || !navigator.onLine;
  usePageMeta(offline ? L("Ngoại tuyến", "Offline") : L("Không tìm thấy trang", "Page not found"));
  return (
    <div className="ui-container pg-pad">
      <EmptyState
        icon={offline ? "📡" : "🧭"}
        title={offline ? L("Bạn đang ngoại tuyến", "You're offline") : L("Trang này không tồn tại", "This page doesn't exist")}
        text={offline ? L("Kết nối mạng rồi thử lại nhé — các trang đã xem vẫn mở được.", "Reconnect and try again — pages you've visited still work.") : L("Có thể đường dẫn đã thay đổi. Hãy quay về trang chủ hoặc dùng tìm kiếm (Ctrl K).", "The link may have changed. Head home or use search (Ctrl K).")}
        action={
          <>
            <Button href="/" icon="home">{L("Về trang chủ", "Go home")}</Button>
            <Button variant="secondary" href="/memories">{L("Xem kỷ niệm", "Browse memories")}</Button>
          </>
        }
      />
    </div>
  );
}
