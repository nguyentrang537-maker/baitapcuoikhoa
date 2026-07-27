// Office Booking - main.js
// Xử lý: nạp dữ liệu JSON, carousel, render phòng, lọc/tìm kiếm, trang lịch sử đặt phòng, hiệu ứng UI chung

const DATA_PATHS = {
  rooms: "/api/rooms",
  bookings: "/api/bookings",
};

// Tính năng "Kiểm tra phòng trống theo khung giờ" đọc trực tiếp 2 tệp JSON gốc
const AVAILABILITY_DATA_PATHS = {
  rooms: "/data/rooms.json",
  bookings: "/data/bookings.json",
};

const STATUS_LABEL = {
  active: "Hoạt động",
  maintenance: "Bảo trì",
};

/* ---------------- Helpers ---------------- */

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Không tải được ${path}`);
  return res.json();
}

function showToast(message, isError = false) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function roomCardHTML(room) {
  const statusClass = room.status === "active" ? "active" : "maintenance";
  const statusLabel = STATUS_LABEL[room.status] || room.status;
  const equipment = (room.equipment || [])
    .map((eq) => `<span class="tag">${eq}</span>`)
    .join("");

  // Gắn kết quả kiểm tra phòng trống (nếu người dùng đã kiểm tra) - chỉ áp dụng cho phòng active
  let availFlag = "";
  let isBusy = false;
  if (CURRENT_AVAILABILITY && room.status === "active") {
    const info = CURRENT_AVAILABILITY.map[room.id];
    if (info) {
      isBusy = !info.available;
      availFlag = info.available
        ? `<div class="avail-flag free">✅ Còn trống lúc ${CURRENT_AVAILABILITY.start} - ${CURRENT_AVAILABILITY.end}</div>`
        : `<div class="avail-flag busy">⛔ Trùng lịch (${info.conflicts.length} lịch đã đặt)</div>`;
    }
  }

  const isMaintenance = room.status !== "active";
  const disableBook = isMaintenance || isBusy;
  let bookLabel = "Đặt phòng";
  if (isMaintenance) bookLabel = "Đang bảo trì";
  else if (isBusy) bookLabel = "Đã có lịch";

  return `
    <article class="room-card fade-in" data-id="${room.id}" data-floor="${room.floor}" data-status="${room.status}">
      <div class="room-card-img">
        <img src="${room.image}" alt="${room.name}" loading="lazy"
             onerror="this.onerror=null;this.src='/static/images/logo.png';">
        <span class="room-status ${statusClass}">${statusLabel}</span>
      </div>
      <div class="room-card-body">
        <h3>${room.name}</h3>
        <div class="room-meta">
          <span>🏢 Tầng ${room.floor}</span>
          <span>👥 ${room.capacity} người</span>
        </div>
        ${availFlag}
        <div class="room-equipment">${equipment}</div>
        <div class="room-card-footer">
          <span class="badge">${room.id}</span>
          <button class="btn small" ${disableBook ? "disabled" : ""} onclick="handleBookClick('${room.id}', '${room.name.replace(/'/g, "\\'")}')">
            ${bookLabel}
          </button>
        </div>
      </div>
    </article>`;
}

function handleBookClick(id, name) {
  showToast(`Đã gửi yêu cầu đặt phòng: ${name} (${id})`);
}
window.handleBookClick = handleBookClick;

/* ---------------- Carousel ---------------- */

function initCarousel() {
  const carousel = document.querySelector(".carousel");
  if (!carousel) return;

  const track = carousel.querySelector(".carousel-track");
  const slides = Array.from(track.children);
  const dotsWrap = carousel.querySelector(".carousel-dots");
  const prevBtn = carousel.querySelector(".carousel-btn.prev");
  const nextBtn = carousel.querySelector(".carousel-btn.next");
  let current = 0;
  let timer;

  slides.forEach((_, i) => {
    const dot = document.createElement("button");
    if (i === 0) dot.classList.add("active");
    dot.setAttribute("aria-label", `Slide ${i + 1}`);
    dot.addEventListener("click", () => goTo(i));
    dotsWrap.appendChild(dot);
  });
  const dots = Array.from(dotsWrap.children);

  function update() {
    track.style.transform = `translateX(-${current * 100}%)`;
    dots.forEach((d, i) => d.classList.toggle("active", i === current));
  }

  function goTo(index) {
    current = (index + slides.length) % slides.length;
    update();
  }

  function next() {
    goTo(current + 1);
  }

  function prev() {
    goTo(current - 1);
  }

  function startAuto() {
    timer = setInterval(next, 5000);
  }

  function stopAuto() {
    clearInterval(timer);
  }

  nextBtn.addEventListener("click", () => {
    next();
    stopAuto();
    startAuto();
  });
  prevBtn.addEventListener("click", () => {
    prev();
    stopAuto();
    startAuto();
  });
  carousel.addEventListener("mouseenter", stopAuto);
  carousel.addEventListener("mouseleave", startAuto);

  update();
  startAuto();
}

/* ---------------- Mobile nav toggle ---------------- */

function initNavToggle() {
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector(".main-nav");
  if (!toggle || !nav) return;
  toggle.addEventListener("click", () => nav.classList.toggle("open"));
  nav.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => nav.classList.remove("open"))
  );
}

/* ---------------- Trang chủ: phòng mới nhất ---------------- */

async function renderLatestRooms() {
  const wrap = document.querySelector("#latest-rooms");
  if (!wrap) return;
  try {
    const rooms = await fetchJSON(DATA_PATHS.rooms);
    const latest = rooms.slice(-4).reverse();
    wrap.innerHTML = latest.map(roomCardHTML).join("");
  } catch (err) {
    wrap.innerHTML = `<p class="no-results">Không thể tải danh sách phòng.</p>`;
    console.error(err);
  }
}

/* ---------------- Trang sản phẩm: danh sách + lọc ---------------- */

let ALL_ROOMS = [];
let CURRENT_AVAILABILITY = null; // { date, start, end, map: { roomId: { available, conflicts } } }

function applyRoomFilters() {
  const grid = document.querySelector("#room-grid");
  if (!grid) return;

  const activeFloorChip = document.querySelector(".filter-chip.active[data-floor]");
  const floor = activeFloorChip ? activeFloorChip.dataset.floor : "all";
  const status = document.querySelector("#status-filter")?.value || "all";
  const keyword = (document.querySelector("#search-input")?.value || "")
    .trim()
    .toLowerCase();

  const filtered = ALL_ROOMS.filter((room) => {
    const matchFloor = floor === "all" || String(room.floor) === floor;
    const matchStatus = status === "all" || room.status === status;
    const matchKeyword =
      !keyword ||
      room.name.toLowerCase().includes(keyword) ||
      (room.equipment || []).some((e) => e.toLowerCase().includes(keyword));
    return matchFloor && matchStatus && matchKeyword;
  });

  grid.innerHTML = filtered.length
    ? filtered.map(roomCardHTML).join("")
    : `<p class="no-results">Không tìm thấy phòng họp phù hợp.</p>`;
}

function initRoomFilterBar() {
  const chips = document.querySelectorAll(".filter-chip[data-floor]");
  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      chips.forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      applyRoomFilters();
    });
  });

  const statusFilter = document.querySelector("#status-filter");
  statusFilter?.addEventListener("change", applyRoomFilters);

  const searchInput = document.querySelector("#search-input");
  searchInput?.addEventListener("input", () => applyRoomFilters());
}

async function renderRoomsPage() {
  const grid = document.querySelector("#room-grid");
  if (!grid) return;
  try {
    ALL_ROOMS = await fetchJSON(DATA_PATHS.rooms);
    initRoomFilterBar();
    applyRoomFilters();
  } catch (err) {
    grid.innerHTML = `<p class="no-results">Không thể tải danh sách phòng.</p>`;
    console.error(err);
  }
}

/* ---------------- Kiểm tra phòng trống theo khung giờ ---------------- */

function timeRangesOverlap(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

function renderAvailabilitySummary() {
  const box = document.querySelector("#availability-result");
  if (!box || !CURRENT_AVAILABILITY) return;

  const values = Object.values(CURRENT_AVAILABILITY.map);
  const total = values.length;
  const freeCount = values.filter((v) => v.available).length;

  box.hidden = false;
  box.classList.toggle("all-busy", freeCount === 0 && total > 0);
  box.innerHTML = `
    <span>🔎</span>
    <span><strong>${freeCount}/${total}</strong> phòng còn trống ngày <strong>${formatDate(CURRENT_AVAILABILITY.date)}</strong>,
    khung giờ <strong>${CURRENT_AVAILABILITY.start} - ${CURRENT_AVAILABILITY.end}</strong>.</span>
  `;
}

function initAvailabilityChecker() {
  const form = document.querySelector("#availability-form");
  if (!form) return;

  const resetBtn = document.querySelector("#avail-reset");
  const resultBox = document.querySelector("#availability-result");
  const dateInput = document.querySelector("#avail-date");

  // Mặc định chọn ngày hôm nay để tiện thao tác
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().slice(0, 10);
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const date = document.querySelector("#avail-date").value;
    const start = document.querySelector("#avail-start").value;
    const end = document.querySelector("#avail-end").value;

    if (!date || !start || !end) return;
    if (start >= end) {
      showToast("Giờ kết thúc phải sau giờ bắt đầu", true);
      return;
    }

    try {
      const [rooms, bookings] = await Promise.all([
        fetchJSON(AVAILABILITY_DATA_PATHS.rooms),
        fetchJSON(AVAILABILITY_DATA_PATHS.bookings),
      ]);

      const activeRooms = rooms.filter((r) => r.status === "active");
      const map = {};
      activeRooms.forEach((room) => {
        const conflicts = bookings.filter(
          (b) =>
            b.roomId === room.id &&
            b.date === date &&
            timeRangesOverlap(start, end, b.startTime, b.endTime)
        );
        map[room.id] = { available: conflicts.length === 0, conflicts };
      });

      CURRENT_AVAILABILITY = { date, start, end, map };
      renderAvailabilitySummary();
      applyRoomFilters();
      showToast("Đã kiểm tra tình trạng phòng trống");
    } catch (err) {
      showToast("Không thể kiểm tra phòng trống. Vui lòng thử lại.", true);
      console.error(err);
    }
  });

  resetBtn?.addEventListener("click", () => {
    form.reset();
    if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
    CURRENT_AVAILABILITY = null;
    if (resultBox) resultBox.hidden = true;
    applyRoomFilters();
  });
}

/* ---------------- Trang lịch sử đặt phòng ---------------- */

let ALL_BOOKINGS = [];
let ROOMS_MAP = {};

function bookingRowHTML(b) {
  const room = ROOMS_MAP[b.roomId];
  const roomName = room ? room.name : b.roomId;
  return `
    <tr>
      <td>${b.id}</td>
      <td>${roomName}</td>
      <td>${formatDate(b.date)}</td>
      <td>${b.startTime} - ${b.endTime}</td>
      <td>${b.bookedBy}</td>
      <td><span class="badge">${b.department}</span></td>
      <td>${b.purpose}</td>
    </tr>`;
}

function formatDate(isoDate) {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

function applyBookingFilters() {
  const tbody = document.querySelector("#bookings-tbody");
  if (!tbody) return;

  const room = document.querySelector("#room-filter")?.value || "all";
  const date = document.querySelector("#date-filter")?.value || "";
  const keyword = (document.querySelector("#booking-search")?.value || "")
    .trim()
    .toLowerCase();

  const filtered = ALL_BOOKINGS.filter((b) => {
    const matchRoom = room === "all" || b.roomId === room;
    const matchDate = !date || b.date === date;
    const matchKeyword =
      !keyword ||
      b.bookedBy.toLowerCase().includes(keyword) ||
      b.department.toLowerCase().includes(keyword) ||
      b.purpose.toLowerCase().includes(keyword);
    return matchRoom && matchDate && matchKeyword;
  });

  tbody.innerHTML = filtered.length
    ? filtered.map(bookingRowHTML).join("")
    : `<tr><td colspan="7" class="no-results">Không có lịch đặt phòng phù hợp.</td></tr>`;

  const countEl = document.querySelector("#booking-count");
  if (countEl) countEl.textContent = filtered.length;
}

function populateRoomFilterOptions() {
  const select = document.querySelector("#room-filter");
  if (!select) return;
  const rooms = Object.values(ROOMS_MAP).sort((a, b) => a.name.localeCompare(b.name));
  select.innerHTML =
    `<option value="all">Tất cả phòng</option>` +
    rooms.map((r) => `<option value="${r.id}">${r.name}</option>`).join("");
}

function renderBookingSummary() {
  const wrap = document.querySelector("#booking-summary");
  if (!wrap) return;
  const total = ALL_BOOKINGS.length;
  const uniqueRooms = new Set(ALL_BOOKINGS.map((b) => b.roomId)).size;
  const uniqueDepts = new Set(ALL_BOOKINGS.map((b) => b.department)).size;
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = ALL_BOOKINGS.filter((b) => b.date === today).length;

  wrap.innerHTML = `
    <div class="summary-card"><div class="num">${total}</div><div class="label">Tổng lượt đặt phòng</div></div>
    <div class="summary-card"><div class="num">${uniqueRooms}</div><div class="label">Phòng đã sử dụng</div></div>
    <div class="summary-card"><div class="num">${uniqueDepts}</div><div class="label">Phòng ban tham gia</div></div>
    <div class="summary-card"><div class="num">${todayCount}</div><div class="label">Lịch hôm nay</div></div>
  `;
}

function initBookingFilterBar() {
  document.querySelector("#room-filter")?.addEventListener("change", applyBookingFilters);
  document.querySelector("#date-filter")?.addEventListener("change", applyBookingFilters);
  document.querySelector("#booking-search")?.addEventListener("input", applyBookingFilters);
}

async function renderBookingsPage() {
  const tbody = document.querySelector("#bookings-tbody");
  if (!tbody) return;
  try {
    const [rooms, bookings] = await Promise.all([
      fetchJSON(DATA_PATHS.rooms),
      fetchJSON(DATA_PATHS.bookings),
    ]);
    ROOMS_MAP = Object.fromEntries(rooms.map((r) => [r.id, r]));
    ALL_BOOKINGS = bookings.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));

    populateRoomFilterOptions();
    renderBookingSummary();
    initBookingFilterBar();
    applyBookingFilters();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="no-results">Không thể tải lịch sử đặt phòng.</td></tr>`;
    console.error(err);
  }
}

/* ---------------- Header active link ---------------- */

function markActiveNav() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  document.querySelectorAll(".main-nav a").forEach((a) => {
    const href = a.getAttribute("href").replace(/\/+$/, "") || "/";
    if (href === path) a.classList.add("active");
  });
}

/* ---------------- Init ---------------- */

document.addEventListener("DOMContentLoaded", () => {
  markActiveNav();
  initNavToggle();
  initCarousel();
  renderLatestRooms();
  renderRoomsPage();
  initAvailabilityChecker();
  renderBookingsPage();
});
