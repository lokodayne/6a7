import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, getAdminToken } from "../lib/api";

/* Real curated albums backed by the class's official photos & videos */
export const BUILTIN_ALBUMS = [
  {
    id: "alb-dangoai",
    builtin: true,
    title: "Dã ngoại The Amazing Bay & Văn Miếu Trấn Biên",
    description: "Chuyến dã ngoại đáng nhớ của tập thể 6A7 tại Văn Miếu Trấn Biên và The Amazing Bay.",
    coverMemoryId: "alb-amazing-1",
    color: "sky"
  },
  {
    id: "alb-20-11",
    builtin: true,
    title: "Chào mừng Ngày Nhà giáo Việt Nam 20/11",
    description: "Kỷ niệm Ngày Nhà giáo Việt Nam 20/11 cùng Thầy Phạm Văn Thống tại Trường THCS Vân Đồn.",
    coverMemoryId: "alb-2011-1",
    color: "lavender"
  },
  {
    id: "alb-lop-hoc",
    builtin: true,
    title: "Khoảnh khắc lớp học & Video 6A7",
    description: "Những khoảnh khắc đời thường trong lớp học và thước phim kỷ niệm của tập thể 6A7.",
    coverMemoryId: "builtin-profile-web",
    color: "mint"
  }
];

/* Real, built-in class photos & videos from the original site + ALBUM 6a7.
   Shown alongside uploaded memories (never deleted, never duplicated in DB). */
export const BUILTIN_MEMORIES = [
  {
    id: "builtin-profile-web",
    builtin: true,
    kind: "image",
    src: "/assets/header-avatar.jpg",
    title: "Khoảnh khắc trong lớp 6A7 (Ảnh đại diện Web)",
    titleEn: "Inside Classroom 6A7 (Website Profile Photo)",
    caption: "Tập thể lớp 6A7 vui tươi trong lớp học — ảnh đại diện chính thức của website 6A7 Animation.",
    captionEn: "Class 6A7 smiling inside the classroom — the official profile photo of 6A7 Animation.",
    category: "class-photo",
    albumIds: ["alb-lop-hoc"],
    takenAt: "2026-10-31",
    tags: ["lớp học", "tập thể", "6a7"],
    width: 868,
    height: 865,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "builtin-class",
    builtin: true,
    kind: "image",
    src: "/assets/class-6a7.jpg",
    title: "Tập thể lớp 6A7 – THCS Vân Đồn",
    titleEn: "Class 6A7 – Van Don Secondary School",
    caption: "Ảnh tập thể lớp 6A7 trước cửa lớp, Trường THCS Vân Đồn, Quận 4.",
    captionEn: "Our class photo in front of the classroom, Van Don Secondary School, District 4.",
    category: "class-photo",
    albumIds: ["alb-lop-hoc"],
    takenAt: "2026-09-05",
    tags: ["tập thể", "lớp học"],
    width: 1024,
    height: 768,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-amazing-1",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/amazing-bay-1.jpg",
    thumb: "/assets/album-6a7/thumbs/amazing-bay-1.jpg",
    title: "Tập thể 6A7 tại The Amazing Bay",
    titleEn: "Class 6A7 at The Amazing Bay",
    caption: "Ảnh chụp tập thể lớp 6A7 cùng thầy cô trước cổng công viên nước The Amazing Bay.",
    captionEn: "Class 6A7 group photo with teachers in front of The Amazing Bay.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "amazing bay", "tập thể"],
    width: 2568,
    height: 1926,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-amazing-2",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/amazing-bay-2.jpg",
    thumb: "/assets/album-6a7/thumbs/amazing-bay-2.jpg",
    title: "Check-in rạng rỡ trước The Amazing Bay",
    titleEn: "Sunny Check-in at The Amazing Bay",
    caption: "Khoảnh khắc hào hứng của cả lớp trước giờ vui chơi tại The Amazing Bay.",
    captionEn: "Excited smiles from the whole class before diving into The Amazing Bay.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "amazing bay"],
    width: 2568,
    height: 1926,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-kvc-1",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/khue-van-cac-1.jpg",
    thumb: "/assets/album-6a7/thumbs/khue-van-cac-1.jpg",
    title: "Lớp 6A7 tại Văn Miếu Trấn Biên",
    titleEn: "Class 6A7 at Tran Bien Temple of Literature",
    caption: "Tập thể 6A7 chụp ảnh kỷ niệm trước Khuê Văn Các – Văn Miếu Trấn Biên.",
    captionEn: "Class 6A7 posing together in front of Khue Van Cac at Tran Bien Temple of Literature.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "Văn Miếu Trấn Biên",
    tags: ["dã ngoại", "văn miếu", "tập thể"],
    width: 2568,
    height: 1926,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-kvc-2",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/khue-van-cac-2.jpg",
    thumb: "/assets/album-6a7/thumbs/khue-van-cac-2.jpg",
    title: "Tham quan Khuê Văn Các – Góc chụp 2",
    titleEn: "Visiting Khue Van Cac – Shot 2",
    caption: "Cả lớp 6A7 cùng đoàn xe 03 lưu lại nụ cười rạng rỡ tại Văn Miếu Trấn Biên.",
    captionEn: "Class 6A7 with Bus 03 capturing bright smiles at Tran Bien Temple of Literature.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "Văn Miếu Trấn Biên",
    tags: ["dã ngoại", "văn miếu"],
    width: 2568,
    height: 1926,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-kvc-3",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/khue-van-cac-3.jpg",
    thumb: "/assets/album-6a7/thumbs/khue-van-cac-3.jpg",
    title: "Tham quan Khuê Văn Các – Góc chụp 3",
    titleEn: "Visiting Khue Van Cac – Shot 3",
    caption: "Những giây phút gắn kết của tập thể 6A7 trong chuyến tham quan học tập ngoại khóa.",
    captionEn: "Bonding moments for Class 6A7 during our educational field trip.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "Văn Miếu Trấn Biên",
    tags: ["dã ngoại", "văn miếu"],
    width: 2568,
    height: 1926,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-2011-1",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/ngay-nha-giao-1.jpg",
    thumb: "/assets/album-6a7/thumbs/ngay-nha-giao-1.jpg",
    title: "Chào mừng Ngày Nhà giáo Việt Nam 20/11",
    titleEn: "Vietnamese Teachers' Day 20/11",
    caption: "Tập thể lớp 6A7 chụp ảnh kỷ niệm cùng Thầy Phạm Văn Thống trên sân khấu Trường THCS Vân Đồn.",
    captionEn: "Class 6A7 celebrating Teachers' Day on stage with Mr. Pham Van Thong at Van Don Secondary School.",
    category: "celebration",
    albumIds: ["alb-20-11"],
    takenAt: "2026-11-20",
    place: "Trường THCS Vân Đồn",
    tags: ["20/11", "nhà giáo", "tập thể"],
    width: 2560,
    height: 1920,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-2011-2",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/ngay-nha-giao-2.jpg",
    thumb: "/assets/album-6a7/thumbs/ngay-nha-giao-2.jpg",
    title: "Khoảnh khắc 20/11 cùng Thầy Thống – Ảnh 2",
    titleEn: "Teachers' Day 20/11 – Photo 2",
    caption: "Nụ cười rạng rỡ của học sinh lớp 6A7 trong lễ kỷ niệm Ngày Nhà giáo Việt Nam.",
    captionEn: "Warm smiles from Class 6A7 during the Teachers' Day celebration.",
    category: "celebration",
    albumIds: ["alb-20-11"],
    takenAt: "2026-11-20",
    place: "Trường THCS Vân Đồn",
    tags: ["20/11", "nhà giáo"],
    width: 2560,
    height: 1920,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-2011-3",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/ngay-nha-giao-3.jpg",
    thumb: "/assets/album-6a7/thumbs/ngay-nha-giao-3.jpg",
    title: "Khoảnh khắc 20/11 cùng Thầy Thống – Ảnh 3",
    titleEn: "Teachers' Day 20/11 – Photo 3",
    caption: "Lưu giữ trọn vẹn tình thầy trò của tập thể 6A7 nhân dịp 20/11.",
    captionEn: "Treasuring teacher-student memories of Class 6A7 on November 20.",
    category: "celebration",
    albumIds: ["alb-20-11"],
    takenAt: "2026-11-20",
    place: "Trường THCS Vân Đồn",
    tags: ["20/11", "nhà giáo"],
    width: 2560,
    height: 1920,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-2011-4",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/ngay-nha-giao-4.jpg",
    thumb: "/assets/album-6a7/thumbs/ngay-nha-giao-4.jpg",
    title: "Khoảnh khắc 20/11 cùng Thầy Thống – Ảnh 4",
    titleEn: "Teachers' Day 20/11 – Photo 4",
    caption: "Những gương mặt đáng yêu của 6A7 trong ngày lễ tri ân thầy cô.",
    captionEn: "Cheerful faces of Class 6A7 on Teachers' Appreciation Day.",
    category: "celebration",
    albumIds: ["alb-20-11"],
    takenAt: "2026-11-20",
    place: "Trường THCS Vân Đồn",
    tags: ["20/11", "nhà giáo"],
    width: 2560,
    height: 1920,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-huy-hieu",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/huy-hieu-thay-thong.jpg",
    thumb: "/assets/album-6a7/thumbs/huy-hieu-thay-thong.jpg",
    title: "Huy hiệu dạy giỏi tặng Thầy Thống",
    titleEn: "Handmade Badge Gift for Mr. Thong",
    caption: "Món quà thủ công siêu dễ thương “Huy hiệu dạy giỏi! THẦY THỐNG” do học sinh 6A7 tự tay làm tặng thầy chủ nhiệm.",
    captionEn: "A cute handmade badge gift crafted by Class 6A7 students for homeroom teacher Mr. Thong.",
    category: "art",
    albumIds: ["alb-20-11"],
    takenAt: "2026-11-20",
    place: "Lớp 6A7 – THCS Vân Đồn",
    tags: ["20/11", "thầy thống", "thủ công"],
    width: 1920,
    height: 2560,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "builtin-moments",
    builtin: true,
    kind: "image",
    src: "/assets/memory-2.jpg",
    title: "Khoảnh khắc bên nhau",
    titleEn: "Moments Together",
    caption: "Khoảnh khắc bên nhau đáng nhớ của tập thể 6A7.",
    captionEn: "A memorable moment together, Class 6A7.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    tags: ["kỷ niệm", "dã ngoại"],
    width: 1024,
    height: 768,
    featured: true,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-lunch-1",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/bua-trua-da-ngoai-1.jpg",
    thumb: "/assets/album-6a7/thumbs/bua-trua-da-ngoai-1.jpg",
    title: "Bữa trưa dã ngoại dưới giàn nho – Ảnh 1",
    titleEn: "Field Trip Lunch Under the Vines – Photo 1",
    caption: "Cả lớp nạp năng lượng vui vẻ trong bữa trưa dã ngoại dưới giàn cây xanh mát.",
    captionEn: "Class 6A7 recharging together during our outdoor field trip lunch.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "bữa trưa"],
    width: 1280,
    height: 721,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-lunch-2",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/bua-trua-da-ngoai-2.jpg",
    thumb: "/assets/album-6a7/thumbs/bua-trua-da-ngoai-2.jpg",
    title: "Bữa trưa dã ngoại dưới giàn nho – Ảnh 2",
    titleEn: "Field Trip Lunch Under the Vines – Photo 2",
    caption: "Những nụ cười tinh nghịch bên bàn ăn trưa cùng bạn bè 6A7.",
    captionEn: "Playful smiles around the lunch table with Class 6A7 friends.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "bữa trưa"],
    width: 1280,
    height: 721,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-lunch-3",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/bua-trua-da-ngoai-3.jpg",
    thumb: "/assets/album-6a7/thumbs/bua-trua-da-ngoai-3.jpg",
    title: "Bữa trưa dã ngoại dưới giàn nho – Ảnh 3",
    titleEn: "Field Trip Lunch Under the Vines – Photo 3",
    caption: "Khoảnh khắc trò chuyện rôm rả trong chuyến đi chơi cùng cả lớp.",
    captionEn: "Lively chats and laughter during the class outing.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "bữa trưa"],
    width: 1280,
    height: 721,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-lunch-4",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/bua-trua-da-ngoai-4.jpg",
    thumb: "/assets/album-6a7/thumbs/bua-trua-da-ngoai-4.jpg",
    title: "Bữa trưa dã ngoại dưới giàn nho – Ảnh 4",
    titleEn: "Field Trip Lunch Under the Vines – Photo 4",
    caption: "Góc bàn rộn ràng tiếng cười của các bạn lớp 6A7.",
    captionEn: "A cheerful corner of our Class 6A7 lunch table.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "bữa trưa"],
    width: 1280,
    height: 721,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-lunch-5",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/bua-trua-da-ngoai-5.jpg",
    thumb: "/assets/album-6a7/thumbs/bua-trua-da-ngoai-5.jpg",
    title: "Bữa trưa dã ngoại dưới giàn nho – Ảnh 5",
    titleEn: "Field Trip Lunch Under the Vines – Photo 5",
    caption: "Cùng tạo dáng cực dễ thương giữa buổi trưa dã ngoại.",
    captionEn: "Striking fun poses during the field trip lunch break.",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "bữa trưa"],
    width: 1280,
    height: 721,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-lunch-6",
    builtin: true,
    kind: "image",
    src: "/assets/album-6a7/bua-trua-da-ngoai-6.jpg",
    thumb: "/assets/album-6a7/thumbs/bua-trua-da-ngoai-6.jpg",
    title: "Bữa trưa dã ngoại dưới giàn nho – Ảnh 6",
    titleEn: "Field Trip Lunch Under the Vines – Photo 6",
    caption: "Tất cả cùng tươi cười nạp năng lượng cho buổi chiều vui chơi hết mình!",
    captionEn: "Everyone smiling and fueling up for an awesome afternoon!",
    category: "trip",
    albumIds: ["alb-dangoai"],
    takenAt: "2026-11-14",
    place: "The Amazing Bay – Sơn Tiên",
    tags: ["dã ngoại", "bữa trưa"],
    width: 1280,
    height: 721,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-vid-1",
    builtin: true,
    kind: "video",
    src: "/assets/album-6a7/video-ky-niem-1.mp4",
    thumb: "/assets/album-6a7/thumbs/video-ky-niem-1.jpg",
    title: "Video kỷ niệm 6A7 – Tập 1",
    titleEn: "6A7 Memory Video – Clip 1",
    caption: "Thước phim kỷ niệm chân thực từ album lớp 6A7.",
    captionEn: "Authentic memory footage from the Class 6A7 album.",
    category: "daily-life",
    albumIds: ["alb-lop-hoc"],
    takenAt: "2026-11-14",
    tags: ["video", "kỷ niệm"],
    width: 1280,
    height: 720,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-vid-2",
    builtin: true,
    kind: "video",
    src: "/assets/album-6a7/video-ky-niem-2.mp4",
    thumb: "/assets/album-6a7/thumbs/video-ky-niem-2.jpg",
    title: "Video kỷ niệm 6A7 – Tập 2",
    titleEn: "6A7 Memory Video – Clip 2",
    caption: "Những khoảnh khắc vui nhộn được ghi lại của tập thể 6A7.",
    captionEn: "Fun moments captured on video by Class 6A7.",
    category: "daily-life",
    albumIds: ["alb-lop-hoc"],
    takenAt: "2026-11-20",
    tags: ["video", "kỷ niệm"],
    width: 1280,
    height: 720,
    status: "published",
    reactions: {}
  },
  {
    id: "alb-vid-3",
    builtin: true,
    kind: "video",
    src: "/assets/album-6a7/video-ky-niem-3.mp4",
    thumb: "/assets/album-6a7/thumbs/video-ky-niem-3.jpg",
    title: "Video kỷ niệm 6A7 – Tập 3",
    titleEn: "6A7 Memory Video – Clip 3",
    caption: "Thước phim đáng nhớ cùng thầy cô và các bạn lớp 6A7.",
    captionEn: "Memorable video clip with teachers and classmates of 6A7.",
    category: "daily-life",
    albumIds: ["alb-lop-hoc"],
    takenAt: "2026-11-20",
    tags: ["video", "kỷ niệm"],
    width: 720,
    height: 1280,
    status: "published",
    reactions: {}
  }
];

export const mediaUrl = (id) => (id ? `/api/v2/media/${encodeURIComponent(id)}` : "");
export const memorySrc = (m) => (m ? m.src || mediaUrl(m.mediaId) || (m.youtubeId ? `https://i.ytimg.com/vi/${m.youtubeId}/hqdefault.jpg` : "") : "");
/* An image URL that is always safe for <img>: never returns a video file */
export const memoryImage = (m) => (m ? memoryThumb(m) || (m.kind === "video" ? "" : memorySrc(m)) : "");
export const memoryThumb = (m) => (m ? m.thumb || (m.thumbId ? mediaUrl(m.thumbId) : m.kind === "video" ? "" : memorySrc(m)) : "");

/* Academic year in Vietnam runs September → August */
export function academicYearOf(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  return d.getMonth() >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

const SiteDataContext = createContext(null);

export function SiteDataProvider({ user, legacy, children }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const adminTok = getAdminToken();
      const json = await apiRequest("/api/v2/site", { headers: adminTok ? { "X-Admin-Token": adminTok } : {} });
      setData(json);
      setStatus("ready");
      setError("");
    } catch (err) {
      setError(err.message);
      setStatus((s) => (s === "ready" ? "ready" : "error"));
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload, user?.id]);

  const value = useMemo(() => {
    const d = data || {};
    const memories = [...(d.memories || []), ...BUILTIN_MEMORIES];
    const published = memories.filter((m) => m.status === "published");
    const byId = new Map(memories.map((m) => [m.id, m]));
    const students = (d.students || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.name).localeCompare(String(b.name), "vi"));
    const dbAlbums = d.albums || [];
    const dbAlbumIds = new Set(dbAlbums.map((a) => a.id));
    const albums = [...dbAlbums, ...BUILTIN_ALBUMS.filter((a) => !dbAlbumIds.has(a.id))];
    const events = (d.events || []).slice().sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)));
    const announcements = (legacy.classroomItems || []).filter((i) => i.kind === "announcement");
    const polls = (legacy.classroomItems || []).filter((i) => i.kind === "poll");
    return {
      status,
      error,
      reload,
      settings: d.settings || {},
      memories,
      published,
      memoryById: (id) => byId.get(id),
      albums,
      events,
      students,
      studentById: (id) => students.find((s) => s.id === id),
      guestbook: d.guestbook || [],
      achievements: (d.achievements || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date))),
      tracks: d.tracks || [],
      capsules: d.capsules || [],
      accounts: d.accounts || {},
      commentCounts: d.commentCounts || {},
      viewer: d.viewer || {},
      aiEnabled: Boolean(d.ai && d.ai.enabled),
      members: legacy.members || [],
      projects: legacy.projects || [],
      classroomItems: legacy.classroomItems || [],
      announcements,
      polls,
      refreshLegacy: legacy.refresh,
      user,
      patchLocal(coll, doc) {
        setData((prev) => {
          if (!prev) return prev;
          const list = prev[coll] || [];
          const exists = list.some((x) => x.id === doc.id);
          return { ...prev, [coll]: exists ? list.map((x) => (x.id === doc.id ? { ...x, ...doc } : x)) : [doc, ...list] };
        });
      },
      removeLocal(coll, id) {
        setData((prev) => (prev ? { ...prev, [coll]: (prev[coll] || []).filter((x) => x.id !== id) } : prev));
      }
    };
  }, [data, status, error, reload, legacy, user]);

  return <SiteDataContext.Provider value={value}>{children}</SiteDataContext.Provider>;
}

export function useSite() {
  return useContext(SiteDataContext);
}
