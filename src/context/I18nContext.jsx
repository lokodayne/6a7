import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const LANG_KEY = "class6a7_lang_v1";

const DICT = {
  vi: {
    skip_main: "Chuyển đến nội dung chính",
    nav_home: "Trang chủ",
    nav_about: "Giới thiệu",
    nav_memories: "Kỷ niệm",
    nav_social: "Kết nối",
    btn_login: "Đăng nhập",
    btn_register: "Đăng ký",
    btn_dashboard: "Dashboard",
    btn_back_portfolio: "Trang giới thiệu 6A7",

    hero_eyebrow: "THCS VÂN ĐỒN – QUẬN 4",
    hero_lead: "Một tập thể, nhiều cá tính, cùng viết nên những kỷ niệm đáng nhớ.",
    hero_cta_explore: "Explore Our Class",
    hero_cta_memories: "Our Memories",
    hero_chip_members: "6A7 • 32 thành viên",
    hero_chip_school: "THCS Vân Đồn • Quận 4",

    about_kicker: "01 / GIỚI THIỆU",
    about_title: "Giới thiệu tập thể",
    about_tag: "LỚP 6A7 – THCS VÂN ĐỒN",
    about_quote: "Một tập thể học sinh cùng học tập, vui chơi và lưu giữ những kỷ niệm đẹp.",
    fact_class_label: "Tên lớp",
    fact_members_label: "Thành viên",
    fact_members_unit: "thành viên",
    fact_school_label: "Trường",
    fact_area_label: "Khu vực",
    fact_area_val: "Quận 4, TP. Hồ Chí Minh",

    mem_kicker: "02 / KỶ NIỆM",
    mem_title: "Our Memories",
    mem_subtitle: "Những khoảnh khắc chân thực của tập thể 6A7 – nhấn vào từng thẻ 3D để xem ảnh toàn màn hình.",
    mem_pill_1: "Ảnh tập thể",
    mem_cap_1: "Tập thể lớp 6A7 – THCS Vân Đồn",
    mem_pill_2: "Kỷ niệm",
    mem_cap_2: "Khoảnh khắc bên nhau",
    lb_zoom_in: "Phóng to",
    lb_zoom_out: "Thu nhỏ",

    soc_kicker: "03 / KẾT NỐI",
    soc_title: "Social Media",
    soc_subtitle: "Theo dõi những khoảnh khắc của tập thể lớp 6A7 trên các kênh chính thức.",
    soc_yt_cta: "Mở trên YouTube",
    soc_ytsub_tag: "YouTube Phụ",
    soc_ytsub_name: "YouTube Phụ – 6A7",
    soc_ytsub_cta: "Mở kênh phụ",
    soc_tt_cta: "Mở trên TikTok",
    footer_ytsub: "YouTube Phụ",

    auth_login_title: "Đăng nhập tài khoản 6A7",
    auth_register_title: "Đăng ký tài khoản lớp 6A7",
    auth_sub: "Dùng trực tiếp Username & Mật khẩu",
    auth_tab_login: "Đăng nhập",
    auth_tab_register: "Đăng ký",
    auth_display_label: "Tên hiển thị (tùy chọn)",
    auth_display_ph: "Nhập tên hiển thị",
    auth_user_label: "Username",
    auth_user_ph: "Nhập tên đăng nhập",
    auth_pass_label: "Mật khẩu",
    auth_pass_ph: "Nhập mật khẩu",
    auth_submit_login: "Đăng nhập",
    auth_submit_register: "Tạo tài khoản ngay",
    auth_saved_title: "Chuyển nhanh tài khoản đã lưu",

    dash_workspace: "Không gian lớp 6A7",
    dash_nav_overview: "Bảng điều khiển",
    dash_nav_chat: "Chat 6A7",
    dash_nav_submissions: "Đăng bài làm",
    dash_nav_profile: "Hồ sơ",
    dash_welcome_prefix: "Xin chào,",
    dash_welcome_sub: "Chào mừng bạn quay lại không gian học tập & trò chuyện của tập thể 6A7 – THCS Vân Đồn.",
    dash_stat_members: "Thành viên đã đăng ký",
    dash_stat_messages: "Tin nhắn kênh hiện tại",
    dash_stat_my_subs: "Bài làm của bạn",
    dash_stat_all_subs: "Tổng bài làm lớp",
    dash_quick_title: "Truy cập nhanh",
    dash_qa_chat_title: "Vào Chat kiểu Discord",
    dash_qa_chat_desc: "Nhắn tin, gửi file, ghi âm giọng nói cùng lớp",
    dash_qa_voice_title: "Phòng Thoại & Video",
    dash_qa_voice_desc: "Gọi thoại, gọi video và chia sẻ màn hình trực tiếp",
    dash_qa_sub_title: "Đăng bài làm HTML",
    dash_qa_sub_desc: "Tải lên file .html và nhận link trực tiếp ngay",
    dash_qa_demo_title: "Xem trang mẫu /htmltest",
    dash_qa_demo_desc: "Mở thử trang web mẫu chạy trực tiếp tại /htmltest",
    dash_recent_title: "Bài làm HTML mới nhất của lớp",
    dash_collapse: "Thu gọn thanh bên",

    chat_fullscreen: "Toàn màn hình",
    chat_exit_fullscreen: "Thu nhỏ",
    chat_cat_text: "KÊNH CHAT",
    chat_cat_voice: "KÊNH THOẠI & VIDEO",
    chat_connected: "Đã kết nối thoại",
    chat_recording: "Đang ghi âm",
    chat_rec_cancel: "Hủy",
    chat_rec_send: "Gửi ghi âm",
    chat_empty: "Chưa có tin nhắn nào trong kênh này. Hãy bắt đầu cuộc trò chuyện nhé!",
    chat_members_title: "THÀNH VIÊN ĐÃ ĐĂNG KÝ",
    chat_call_mute: "Tắt Mic",
    chat_call_unmute: "Bật Mic",
    chat_call_cam_on: "Bật Camera",
    chat_call_cam_off: "Tắt Camera",
    chat_call_screen: "Chia sẻ màn hình",
    chat_call_leave: "Rời cuộc gọi",
    chat_call_hide: "Thu gọn",

    sub_title: "Đăng bài làm Web HTML",
    sub_desc: "Tải lên file .html để xuất bản ngay thành một trang web tại đường dẫn riêng (tự nhận diện không trùng root).",
    sub_form_head: "Tải lên bài làm mới",
    sub_slug_label: "Đường dẫn trang web (Slug — tự nhận diện không trùng root)",
    sub_slug_ph: "ten-duong-dan",
    sub_slug_hint: "Nhập tên đường dẫn gồm chữ thường a-z, số và dấu gạch ngang.",
    sub_title_label: "Tiêu đề bài làm",
    sub_title_ph: "Nhập tiêu đề bài làm",
    sub_file_label: "Tệp bài làm (.html)",
    sub_drop_title: "Chọn hoặc kéo thả file .html vào đây",
    sub_drop_meta: "Hỗ trợ HTML, CSS, JavaScript nội tuyến (tối đa 1.5 MB)",
    sub_publish_btn: "Xuất bản bài làm",
    sub_demo_btn: "Xem ví dụ /htmltest ↗",
    sub_list_head: "Bài làm đã xuất bản",
    sub_empty: "Chưa có bài làm nào được xuất bản. Hãy tải file .html đầu tiên!",
    sub_open_web: "Mở web ↗",
    sub_copy_link: "Copy link",
    sub_copied: "✓ Đã chép",
    sub_pages_unit: "trang",

    prof_title: "Hồ sơ cá nhân 6A7",
    prof_desc: "Tùy chỉnh thông tin hiển thị trong phòng Chat kiểu Discord và trạng thái hoạt động của bạn.",
    prof_save: "Lưu thay đổi",
    prof_switch: "Chuyển tài khoản",
    prof_copy_id: "Sao chép User ID",
    prof_logout: "Đăng xuất",
    prof_presence_label: "Trạng thái",
    prof_ph_display: "Tên hiển thị",
    prof_ph_pronouns: "Đại từ nhân xưng",
    prof_ph_status: "Trạng thái tùy chỉnh",
    prof_ph_bio: "Giới thiệu ngắn",

    admin_gate_title: "Admin Dashboard",
    admin_gate_sub: "Xác thực tài khoản quản trị & mã PIN",
    admin_open_submit: "Mở Admin Dashboard",
    admin_tab_overview: "Tổng quan",
    admin_tab_users: "Thành viên",
    admin_tab_messages: "Tin nhắn",
    admin_tab_subs: "Bài làm HTML",
    admin_tab_calls: "Phòng gọi"
  },
  en: {
    skip_main: "Skip to main content",
    nav_home: "Home",
    nav_about: "About",
    nav_memories: "Memories",
    nav_social: "Social",
    btn_login: "Sign In",
    btn_register: "Sign Up",
    btn_dashboard: "Dashboard",
    btn_back_portfolio: "6A7 Portfolio",

    hero_eyebrow: "VAN DON SECONDARY SCHOOL – DISTRICT 4",
    hero_lead: "One class, many personalities, writing unforgettable memories together.",
    hero_cta_explore: "Explore Our Class",
    hero_cta_memories: "Our Memories",
    hero_chip_members: "6A7 • 32 Members",
    hero_chip_school: "Van Don School • District 4",

    about_kicker: "01 / ABOUT",
    about_title: "About Our Class",
    about_tag: "CLASS 6A7 – VAN DON SECONDARY SCHOOL",
    about_quote: "A class of students learning, playing, and keeping beautiful memories together.",
    fact_class_label: "Class",
    fact_members_label: "Members",
    fact_members_unit: "members",
    fact_school_label: "School",
    fact_area_label: "Location",
    fact_area_val: "District 4, Ho Chi Minh City",

    mem_kicker: "02 / MEMORIES",
    mem_title: "Our Memories",
    mem_subtitle: "Authentic moments of Class 6A7 — click any 3D card to view fullscreen.",
    mem_pill_1: "Class Photo",
    mem_cap_1: "Class 6A7 – Van Don Secondary School",
    mem_pill_2: "Memories",
    mem_cap_2: "Moments Together",
    lb_zoom_in: "Zoom In",
    lb_zoom_out: "Zoom Out",

    soc_kicker: "03 / CONNECT",
    soc_title: "Social Media",
    soc_subtitle: "Follow Class 6A7's moments on our official channels.",
    soc_yt_cta: "Open on YouTube",
    soc_ytsub_tag: "Secondary YouTube",
    soc_ytsub_name: "YouTube 2nd – 6A7",
    soc_ytsub_cta: "Open Sub-Channel",
    soc_tt_cta: "Open on TikTok",
    footer_ytsub: "YouTube 2nd",

    auth_login_title: "Sign In to Class 6A7",
    auth_register_title: "Create Class 6A7 Account",
    auth_sub: "Direct Username & Password login",
    auth_tab_login: "Sign In",
    auth_tab_register: "Sign Up",
    auth_display_label: "Display Name (optional)",
    auth_display_ph: "Enter display name",
    auth_user_label: "Username",
    auth_user_ph: "Enter username",
    auth_pass_label: "Password",
    auth_pass_ph: "Enter password",
    auth_submit_login: "Sign In",
    auth_submit_register: "Create Account",
    auth_saved_title: "Quick Switch Saved Accounts",

    dash_workspace: "Class 6A7 Workspace",
    dash_nav_overview: "Dashboard",
    dash_nav_chat: "Chat 6A7",
    dash_nav_submissions: "Publish HTML",
    dash_nav_profile: "Profile",
    dash_welcome_prefix: "Welcome back,",
    dash_welcome_sub: "Your connected hub for Class 6A7 Discord-style chat, calls, and live HTML publishing.",
    dash_stat_members: "Registered Members",
    dash_stat_messages: "Channel Messages",
    dash_stat_my_subs: "Your HTML Pages",
    dash_stat_all_subs: "Total Class Pages",
    dash_quick_title: "Quick Actions",
    dash_qa_chat_title: "Open Discord Chat",
    dash_qa_chat_desc: "Chat, share files, and send voice notes with classmates",
    dash_qa_voice_title: "Voice & Video Rooms",
    dash_qa_voice_desc: "Live WebRTC audio, video call, and screen sharing",
    dash_qa_sub_title: "Publish HTML Project",
    dash_qa_sub_desc: "Upload an .html file and get a live /slug webpage instantly",
    dash_qa_demo_title: "Open /htmltest Example",
    dash_qa_demo_desc: "Preview the live sandboxed example webpage at /htmltest",
    dash_recent_title: "Latest Class HTML Pages",
    dash_collapse: "Collapse sidebar",

    chat_fullscreen: "Fullscreen",
    chat_exit_fullscreen: "Exit Fullscreen",
    chat_cat_text: "TEXT CHANNELS",
    chat_cat_voice: "VOICE & VIDEO",
    chat_connected: "Voice Connected",
    chat_recording: "Recording",
    chat_rec_cancel: "Cancel",
    chat_rec_send: "Send Voice",
    chat_empty: "No messages in this channel yet. Start the conversation!",
    chat_members_title: "REGISTERED MEMBERS",
    chat_call_mute: "Mute Mic",
    chat_call_unmute: "Unmute Mic",
    chat_call_cam_on: "Camera On",
    chat_call_cam_off: "Camera Off",
    chat_call_screen: "Share Screen",
    chat_call_leave: "Leave Call",
    chat_call_hide: "Minimize",

    sub_title: "Publish HTML Webpage",
    sub_desc: "Upload an .html file to publish instantly at its own route with automatic root-collision protection.",
    sub_form_head: "Upload New HTML Assignment",
    sub_slug_label: "Web Route (Slug — automatic root collision check)",
    sub_slug_ph: "your-route-slug",
    sub_slug_hint: "Use lowercase letters a-z, numbers, and hyphens (2–60 chars).",
    sub_title_label: "Project Title",
    sub_title_ph: "Enter assignment title",
    sub_file_label: "HTML File (.html)",
    sub_drop_title: "Choose or drag & drop an .html file here",
    sub_drop_meta: "Supports inline HTML, CSS, and JavaScript (up to 1.5 MB)",
    sub_publish_btn: "Publish Webpage",
    sub_demo_btn: "View /htmltest ↗",
    sub_list_head: "Published Webpages",
    sub_empty: "No HTML assignments published yet. Upload the first .html file!",
    sub_open_web: "Open ↗",
    sub_copy_link: "Copy Link",
    sub_copied: "✓ Copied",
    sub_pages_unit: "pages",

    prof_title: "Class 6A7 Profile",
    prof_desc: "Customize how you appear in Class 6A7 Chat and manage your account status.",
    prof_save: "Save Changes",
    prof_switch: "Switch Accounts",
    prof_copy_id: "Copy User ID",
    prof_logout: "Log Out",
    prof_presence_label: "Presence",
    prof_ph_display: "Display name",
    prof_ph_pronouns: "Pronouns",
    prof_ph_status: "Custom status",
    prof_ph_bio: "Short bio",

    admin_gate_title: "Admin Dashboard",
    admin_gate_sub: "Verify admin account & security PIN",
    admin_open_submit: "Unlock Admin Dashboard",
    admin_tab_overview: "Overview",
    admin_tab_users: "Members",
    admin_tab_messages: "Messages",
    admin_tab_subs: "HTML Pages",
    admin_tab_calls: "Calls"
  }
};

const I18nContext = createContext({
  lang: "vi",
  setLang: () => {},
  t: (k, fb) => fb || k,
  L: (vi) => vi
});

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => (localStorage.getItem(LANG_KEY) === "en" ? "en" : "vi"));

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    const next = nextLang === "en" ? "en" : "vi";
    setLangState((prev) => {
      if (prev === next) return prev;
      localStorage.setItem(LANG_KEY, next);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        document.body.classList.add("is-lang-swapping");
        window.setTimeout(() => document.body.classList.remove("is-lang-swapping"), 200);
      }
      return next;
    });
  }, []);

  const t = useCallback(
    (key, fallback) => {
      const table = DICT[lang] || DICT.vi;
      if (Object.prototype.hasOwnProperty.call(table, key)) return table[key];
      return DICT.vi[key] || fallback || key;
    },
    [lang]
  );

  /* Inline bilingual helper for v2 pages: L("Tiếng Việt", "English") */
  const L = useCallback((vi, en) => (lang === "en" && en !== undefined ? en : vi), [lang]);

  const value = useMemo(() => ({ lang, setLang, t, L }), [lang, setLang, t, L]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LangSwitch() {
  const { lang, setLang } = useI18n();
  return (
    <div className="lang-switch" data-lang={lang} role="group" aria-label="Language switcher">
      <span className="lang-glider" aria-hidden="true" />
      <button
        type="button"
        className={`lang-btn${lang === "vi" ? " is-active" : ""}`}
        aria-pressed={lang === "vi"}
        onClick={() => setLang("vi")}
      >
        VI
      </button>
      <button
        type="button"
        className={`lang-btn${lang === "en" ? " is-active" : ""}`}
        aria-pressed={lang === "en"}
        onClick={() => setLang("en")}
      >
        EN
      </button>
    </div>
  );
}
