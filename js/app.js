/**
 * ============================================================================
 * js/app.js - Frontend Logic (GitHub Pages / Headless GAS Edition)
 * ระบบจองห้องประชุมออนไลน์ เทศบาลเมืองสมุทรสงคราม
 * [ช่วงที่ 1 / 2]
 * ============================================================================
 */

// [สำคัญ] 1. นำ Web App URL (/exec) จาก Google Apps Script มาวางที่นี่
var GAS_API_URL = "https://script.google.com/macros/s/AKfycbwqiWZF_yBsUa18YW4pVvFslXh1lq6A3n9S8wOJptwSQPKx_JH0eXS2tokk8XlmsdKMfw/exec";

// [ทางเลือก] 2. ใส่ Google OAuth Client ID (จาก Google Cloud Console)
var GOOGLE_CLIENT_ID = "146666427453-ml6lhhnemb9l3ok4urr5oia8lr883e7j.apps.googleusercontent.com";

/* ==========================================================================
 * Global State & Default Layouts
 * ======================================================================== */
var STATE = {
  token: sessionStorage.getItem('MRB_AUTH_TOKEN') || localStorage.getItem('MRB_AUTH_TOKEN') || '',
  user: { authenticated: false, role: 'Guest', email: '', name: '', department: '', phone: '', googleLinked: false },
  settings: {},
  departments: [],
  rooms: [],
  layouts: [],
  meetingTypes: [],
  webAppUrl: '',
  calendarInstance: null,
  charts: {},
  pendingRoomImage: null,
  currentPreviewLayout: null,
  pollTimer: null,
  lastBadgeBookings: null,
  lastBadgeUsers: null
};
var DEFAULT_MEETING_TYPES = [
  { value: "On-site", label: "On-site (ประชุมในห้อง)", defaultLayoutId: "classroom" },
  { value: "Online", label: "Online (ระบบออนไลน์)", defaultLayoutId: "boardroom" },
  { value: "Hybrid", label: "Hybrid (ผสมผสาน)", defaultLayoutId: "ushape" }
];
var DEFAULT_LAYOUTS = [
  {
    id: "theater",
    name: "แบบเธียเตอร์ (Theater)",
    desc: "จัดเก้าอี้แถวเรียง ไม่ใช้โต๊ะเขียน เหมาะกับการฟังบรรยาย สัมมนา จุคนได้สูงสุด",
    diagramUrl: "https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=600&q=80",
    photoUrl: "https://images.unsplash.com/photo-1517502884422-41eaead166d4?auto=format&fit=crop&w=800&q=80"
  },
  {
    id: "classroom",
    name: "แบบชั้นเรียน (Classroom)",
    desc: "จัดโต๊ะและเก้าอี้แถวเรียง มีพื้นที่วางเอกสารและโน้ตบุ๊ก เหมาะสำหรับการฝึกอบรม",
    diagramUrl: "https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=600&q=80",
    photoUrl: "https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=800&q=80"
  },
  {
    id: "ushape",
    name: "แบบตัวยู (U-Shape)",
    desc: "จัดโต๊ะรูปตัว U ผู้เข้าร่วมสบตากันได้ทั่วถึง เหมาะกับการประชุมหารือ และสัมภาษณ์",
    diagramUrl: "https://images.unsplash.com/photo-1577412647305-991150c7d163?auto=format&fit=crop&w=600&q=80",
    photoUrl: "https://images.unsplash.com/photo-1505373877841-8d25f7d46678?auto=format&fit=crop&w=800&q=80"
  },
  {
    id: "boardroom",
    name: "แบบโต๊ะประชุมกลาง (Boardroom)",
    desc: "โต๊ะประชุมตัวใหญ่ตัวเดียวล้อมรอบ เหมาะกับการประชุมคณะผู้บริหาร หัวหน้าส่วนราชการ",
    diagramUrl: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=600&q=80",
    photoUrl: "https://images.unsplash.com/photo-1517502884422-41eaead166d4?auto=format&fit=crop&w=800&q=80"
  },
  {
    id: "banquet",
    name: "แบบกลุ่มเวิร์กช็อป (Round Table)",
    desc: "จัดแบบโต๊ะกลม หรือกลุ่มย่อย เหมาะกับการประชุมเชิงปฏิบัติการ ระดมสมองเป็นทีม",
    diagramUrl: "https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=600&q=80",
    photoUrl: "https://images.unsplash.com/photo-1528605248644-14dd04022da1?auto=format&fit=crop&w=800&q=80"
  }
];
function saveAuthToken(token, rememberMe) {
  STATE.token = token || '';
  if (!token) {
    sessionStorage.removeItem('MRB_AUTH_TOKEN');
    localStorage.removeItem('MRB_AUTH_TOKEN');
    return;
  }
  sessionStorage.setItem('MRB_AUTH_TOKEN', token);
  if (rememberMe) {
    localStorage.setItem('MRB_AUTH_TOKEN', token);
  } else {
    localStorage.removeItem('MRB_AUTH_TOKEN');
  }
}
/* ==========================================================================
 * Fetch API Bridge (เชื่อมต่อ Google Apps Script doPost API)
 * ======================================================================== */
function callGas(fnName) {
  if (!GAS_API_URL || GAS_API_URL.indexOf('http') !== 0) {
    return Promise.reject(new Error('กรุณากำหนดค่า GAS_API_URL ในไฟล์ js/app.js ก่อนใช้งาน'));
  }

  var args = Array.prototype.slice.call(arguments, 1);
  var reqToken = STATE.token || '';
  var reqPayload = {};

  if (fnName === 'loginWithCredentials') {
    reqPayload = { email: args[0], passcode: args[1], rememberMe: Boolean(args[2]) };
  } else if (fnName === 'loginWithGoogle') {
    reqToken = '';
    reqPayload = {
      idToken: (args[0] && args[0].idToken ? args[0].idToken : args[0]),
      rememberMe: Boolean(args[0] && args[0].rememberMe)
    };
  } else if (fnName === 'toggleGoogleBinding') {
    reqToken = args[0] || STATE.token;
    reqPayload = {
      idToken: (args[1] && args[1].idToken ? args[1].idToken : (args[1] || '')),
      actionType: (args[1] && args[1].actionType ? args[1].actionType : 'link')
    };
  } else if (fnName === 'registerStaffAccount' || fnName === 'checkRoomAvailability') {
    reqPayload = args[0] || {};
  } else if (fnName === 'getRoomAvailabilityForDate') {
    reqPayload = { date: args[0] };
  } else if (fnName === 'getBookingById') {
    reqPayload = { bookingId: args[0] };
  } else if (fnName === 'getCalendarBookings') {
    reqPayload = { roomId: args[0] || '' };
  } else if (fnName === 'getRooms') {
    reqPayload = { includeInactive: Boolean(args[0]) };
   } else if (['createBooking', 'searchBookings', 'saveRoom', 'saveUser', 'saveAdminSettings', 'updateUserProfile', 'saveSeatingLayouts', 'saveMeetingTypes', 'getUsageReportData', 'getDatabaseBackupData', 'restoreDatabaseFromBackup'].indexOf(fnName) !== -1) {
    reqToken = args[0] || STATE.token;
    reqPayload = args[1] || {};
  } else if (fnName === 'cancelBooking') {
    reqToken = args[0] || STATE.token;
    reqPayload = typeof args[1] === 'object' ? args[1] : { bookingId: args[1], cancelReason: args[2] || '' };
  } else if (fnName === 'generateBookingPdf') {
    reqToken = args[0] || STATE.token;
    reqPayload = { bookingId: args[1] };
  } else if (fnName === 'updateBookingStatus') {
    reqToken = args[0] || STATE.token;
    reqPayload = { bookingId: args[1], newStatus: args[2], remark: args[3] || '' };
  } else if (fnName === 'deleteRoom') {
    reqToken = args[0] || STATE.token;
    reqPayload = { roomId: args[1] };
  } else if (fnName === 'deleteUser') {
    reqToken = args[0] || STATE.token;
    reqPayload = { email: args[1] };
  } else if (fnName === 'updateUserStatus') {
    reqToken = args[0] || STATE.token;
    reqPayload = { email: args[1], newStatus: args[2], reason: args[3] || '' };
  } else if (fnName === 'getAuditLogs') {
    reqToken = args[0] || STATE.token;
    reqPayload = { limit: args[1] || 100 };
  } else {
    // getInitialAppData, logoutSession, getDashboardData, getUsersList, getAdminSettings, getNotificationBadges, getKioskRoomStatus
    reqToken = args[0] || STATE.token;
    reqPayload = {};
  }

  return fetch(GAS_API_URL, {
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: fnName, token: reqToken, payload: reqPayload })
  })
  .then(function(response) {
    if (!response.ok) {
      throw new Error('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ (HTTP ' + response.status + ')');
    }
    return response.json();
  })
  .then(function(res) {
    if (res && res.success === false && res.code !== 'CONFLICT') {
      var err = new Error(res.message || 'เกิดข้อผิดพลาดในการดำเนินการ');
      err.code = res.code || 'ERROR';
      throw err;
    }
    return res;
  });
}
function submitAdminSettings(e) {
  if (e && typeof e.preventDefault === 'function') {
    e.preventDefault();
  }
  setLoading(true, 'กำลังบันทึกการตั้งค่าระบบและโลโก้...');

  function getSafeVal(id, defaultVal) {
    var el = document.getElementById(id);
    if (!el || el.value === undefined || el.value === null) {
      return defaultVal !== undefined ? defaultVal : '';
    }
    var val = String(el.value).trim();
    return (val !== '') ? val : (defaultVal !== undefined ? defaultVal : '');
  }

  var currentLogoFallback = (STATE.settings && STATE.settings.ORG_LOGO_URL) ? STATE.settings.ORG_LOGO_URL : '';
  var submittedLogoUrl = getSafeVal('setLogoUrl', currentLogoFallback);

  var payload = {
    ORG_NAME: getSafeVal('setOrgName', 'เทศบาลเมืองสมุทรสงคราม'),
    ORG_LOGO_URL: submittedLogoUrl,
    FRONTEND_URL: getSafeVal('setFrontendUrl', ''),
    OPEN_HOUR: getSafeVal('setOpenHour', '07:00'),
    CLOSE_HOUR: getSafeVal('setCloseHour', '20:00'),
    KIOSK_MAX_UPCOMING: getSafeVal('setKioskMaxUpcoming', '5'),
    SPREADSHEET_ID: getSafeVal('setSpreadsheetId', ''),
    CALENDAR_ID: getSafeVal('setCalendarId', ''),
    DRIVE_FOLDER_ID: getSafeVal('setDriveFolderId', ''),
    CHAT_WEBHOOK_URL: getSafeVal('setChatWebhookUrl', ''),
    ADMIN_NOTIFY_EMAIL: getSafeVal('setAdminNotifyEmail', ''),
    REQUIRE_APPROVAL: getSafeVal('setRequireApproval', 'TRUE'),
    ENABLE_CALENDAR_SYNC: getSafeVal('setCalendarSync', 'TRUE'),
    ENABLE_CHAT_NOTIFY: getSafeVal('setChatNotify', 'FALSE'),
    REMINDER_1D: getSafeVal('setRemind1D', 'TRUE'),
    REMINDER_2H: getSafeVal('setRemind2H', 'TRUE'),
    REMINDER_30M: getSafeVal('setRemind30M', 'TRUE')
  };

  // 🟢 จุดสำคัญ: ตรวจสอบว่ามีข้อมูลรูปภาพที่เลือกไว้หรือไม่
  if (typeof pendingLogoData !== 'undefined' && pendingLogoData && pendingLogoData.base64) {
    payload.logoBase64 = pendingLogoData.base64;
    payload.logoFileName = pendingLogoData.fileName;
    payload.logoMimeType = pendingLogoData.mimeType;
  }

  callGas('saveAdminSettings', STATE.token, payload)
    .then(function(res) {
      var savedSettings = (res && res.data) ? res.data : payload;
      STATE.settings = savedSettings;

      var newLogoUrl = savedSettings.ORG_LOGO_URL || payload.ORG_LOGO_URL;
      STATE.settings.ORG_LOGO_URL = newLogoUrl;

      if (typeof updateSystemLogos === 'function') {
        updateSystemLogos(newLogoUrl);
      }
      
      // เคลียร์ค่าไฟล์หลังอัปโหลดสำเร็จ
      if (typeof pendingLogoData !== 'undefined') {
        pendingLogoData = null;
      }
      var fileInput = document.getElementById('setLogoFile');
      if (fileInput) fileInput.value = '';

      Swal.fire({
        icon: 'success',
        title: 'บันทึกสำเร็จ!',
        text: 'การตั้งค่าระบบและโลโก้เทศบาลถูกบันทึกเรียบร้อยแล้ว',
        confirmButtonColor: '#0f4c81',
        timer: 2000,
        timerProgressBar: true
      });
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() {
      setLoading(false);
    });
}
/* ==========================================================================
 * SweetAlert2, Flatpickr (พ.ศ.) & Utility Helpers
 * ======================================================================== */
function formatFlatpickrThaiYear_(instance) {
  if (!instance || !instance.altInput) return;
  var val = instance.altInput.value;
  var parts = val.split(' ');
  if (parts.length === 3) {
    var y = parseInt(parts[2], 10);
    if (y && y < 2400) {
      parts[2] = y + 543;
      instance.altInput.value = parts.join(' ');
    }
  }
}

function initModernThaiCalendar(elementId, onSelectCallback, allowPast) {
  var el = document.getElementById(elementId);
  if (!el || typeof flatpickr === 'undefined') return;

  var config = {
    locale: 'th',
    dateFormat: 'Y-m-d',
    altInput: true,
    altFormat: 'j M Y',
    disableMobile: "true",
    onChange: function(selectedDates, dateStr, instance) {
      formatFlatpickrThaiYear_(instance);
      if (typeof onSelectCallback === 'function') {
        onSelectCallback(dateStr);
      }
    },
    onReady: function(selectedDates, dateStr, instance) {
      formatFlatpickrThaiYear_(instance);
    }
  };

  if (!allowPast) {
    config.minDate = 'today';
  }

  flatpickr(el, config);
}

function showToast(msg, type) {
  type = type || 'info';
  var iconMap = { 'success': 'success', 'error': 'error', 'warning': 'warning', 'info': 'info' };
  if (typeof Swal !== 'undefined') {
    var Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3500,
      timerProgressBar: true,
      didOpen: function(toast) {
        toast.onmouseenter = Swal.stopTimer;
        toast.onmouseleave = Swal.resumeTimer;
      }
    });
    Toast.fire({ icon: iconMap[type] || 'info', title: msg });
  }
}

/* ==========================================================================
 * Safe Loading Overlay & Modal Controllers (ป้องกันหน้าจอค้างถาวร)
 * ======================================================================== */
var _loadingSafetyTimer = null;

function setLoading(show, text) {
  var el = document.getElementById('loadingOverlay');
  var txt = document.getElementById('loadingText');
  if (txt) txt.textContent = text || 'กำลังประมวลผล...';

  if (_loadingSafetyTimer) {
    clearTimeout(_loadingSafetyTimer);
    _loadingSafetyTimer = null;
  }

  if (el) {
    el.classList.toggle('show', Boolean(show));
  }

  // ระบบนิรภัย: หากโหลดค้างเกิน 25 วินาที ให้ปลดล็อกหน้าจออัตโนมัติ
  if (show) {
    _loadingSafetyTimer = setTimeout(function() {
      if (el && el.classList.contains('show')) {
        el.classList.remove('show');
        showToast('การเชื่อมต่อใช้เวลานานเกินไป ระบบปลดล็อกหน้าจอให้แล้ว กรุณาลองใหม่อีกครั้ง', 'warning');
      }
    }, 25000);
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function openModal(id) {
  var el = document.getElementById(id);
  if (!el) {
    console.error('ไม่พบ Modal ID:', id);
    showToast('ไม่พบหน้าต่าง ' + id + ' ในหน้า HTML', 'error');
    return;
  }

  // ย้าย Modal มาไว้ใต้ <body> โดยตรง ป้องกันถูกบังหรือติด stacking context จาก <div> ที่ปิดไม่ครบ
  if (el.parentElement !== document.body) {
    document.body.appendChild(el);
  }

  el.style.display = 'flex';
  el.classList.add('show');

  // ปิดตัวโหลดทันทีเมื่อเปิดหน้าต่าง Modal
  setLoading(false);

  // คลิกพื้นหลังด้านนอกกล่องเพื่อปิด Modal ได้
  if (!el.dataset.backdropBound) {
    el.dataset.backdropBound = '1';
    el.addEventListener('click', function(ev) {
      if (ev.target === el) {
        closeModal(id);
      }
    });
  }
}

function closeModal(id) {
  var el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('show');
}

// กดปุ่ม Esc บนคีย์บอร์ดเพื่อปิด Modal และปลดล็อกหน้าจอค้างได้ตลอดเวลา
document.addEventListener('keydown', function(ev) {
  if (ev.key === 'Escape') {
    document.querySelectorAll('.modal-backdrop.show').forEach(function(m) {
      m.classList.remove('show');
    });
    setLoading(false);
  }
});

function copyBookingIdToClipboard(bookingId) {
  var text = String(bookingId || '').trim();
  if (!text) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(function() { showToast('คัดลอกรหัสจอง ' + text + ' แล้ว', 'success'); })
      .catch(function() { fallbackCopyText_(text); });
  } else {
    fallbackCopyText_(text);
  }
}
/* ==========================================================================
 * Hardened Booking Detail Modal (ป้องกันค้างเมื่อข้อมูลขาดหรือ QR Code Error)
 * ======================================================================== */
/* ==========================================================================
 * Booking Detail Modal with Instant Skeleton Loading Effect
 * ======================================================================== */
var _detailModalReqId = 0;

function renderDetailModalSkeleton_(bookingId) {
  var safeId = bookingId ? escapeHtml(bookingId) : '';
  return (
    '<div class="detail-load-wrap">' +
      '<div class="detail-load-status">' +
        '<span style="display:inline-flex; align-items:center; gap:6px;">' +
          '<span class="pulse-dots" aria-hidden="true"><span></span><span></span><span></span></span>' +
          'กำลังโหลดรายละเอียดการจอง...' +
        '</span>' +
        (safeId ? '<small style="color:var(--muted); font-variant-numeric:tabular-nums;">' + safeId + '</small>' : '') +
      '</div>' +
      '<div class="detail-load-bar" aria-hidden="true"><div class="detail-load-bar-fill"></div></div>' +

      '<div class="detail-sk-header">' +
        '<div class="detail-sk" style="width: 150px; height: 22px;"></div>' +
        '<div class="detail-sk" style="width: 78px; height: 24px; border-radius: 999px;"></div>' +
      '</div>' +

      '<div class="detail-sk-row"><div class="detail-sk detail-sk-label"></div><div class="detail-sk detail-sk-val" style="max-width: 72%;"></div></div>' +
      '<div class="detail-sk-row"><div class="detail-sk detail-sk-label"></div><div class="detail-sk detail-sk-val" style="max-width: 88%;"></div></div>' +
      '<div class="detail-sk-row"><div class="detail-sk detail-sk-label"></div><div class="detail-sk detail-sk-val" style="max-width: 55%;"></div></div>' +
      '<div class="detail-sk-row"><div class="detail-sk detail-sk-label"></div><div class="detail-sk detail-sk-val" style="max-width: 48%;"></div></div>' +
      '<div class="detail-sk-row"><div class="detail-sk detail-sk-label"></div><div class="detail-sk detail-sk-val" style="max-width: 64%;"></div></div>' +
      '<div class="detail-sk-row"><div class="detail-sk detail-sk-label"></div><div class="detail-sk detail-sk-val" style="max-width: 42%;"></div></div>' +
      '<div class="detail-sk-row"><div class="detail-sk detail-sk-label"></div><div class="detail-sk detail-sk-val" style="max-width: 78%;"></div></div>' +

      '<div class="detail-sk detail-sk-btn"></div>' +

      '<div class="detail-sk-qr-box">' +
        '<div class="detail-sk detail-sk-qr"></div>' +
        '<div class="detail-sk" style="width: 185px; height: 12px;"></div>' +
      '</div>' +
    '</div>'
  );
}

function openBookingDetailModal(bookingId) {
  if (!bookingId) {
    showToast('ไม่พบรหัสการจอง', 'warning');
    return;
  }

  if (typeof hideCalendarHoverTooltip === 'function') {
    hideCalendarHoverTooltip();
  }

  var modalEl = document.getElementById('detailModal');
  var modalBody = document.getElementById('detailModalBody');
  if (!modalEl || !modalBody) {
    showToast('ไม่พบโครงสร้างหน้าต่าง detailModal ในหน้า index.html', 'error');
    return;
  }

  // สร้าง Request ID เพื่อกันข้อมูลเก่ามาเขียนทับกรณีผู้ใช้คลิกเปลี่ยนรายการเร็วๆ
  var reqId = ++_detailModalReqId;

  // เปิดหน้าต่างทันทีพร้อม Skeleton Loading Effect
  modalBody.innerHTML = renderDetailModalSkeleton_(bookingId);
  openModal('detailModal');

  callGas('getBookingById', bookingId)
    .then(function(res) {
      // หากผู้ใช้เปิดรายการอื่นไปแล้วหรือปิดหน้าต่างไปแล้ว ให้ข้ามผลลัพธ์นี้
      if (reqId !== _detailModalReqId || !modalEl.classList.contains('show')) return;

      var b = (res && res.data) ? (res.data.booking || res.data) : null;
      if (!b || !b.BookingID) {
        throw new Error('ไม่พบข้อมูลการจองรหัส ' + bookingId);
      }

      var baseUrl = (STATE.settings && STATE.settings.FRONTEND_URL && STATE.settings.FRONTEND_URL.indexOf('http') === 0)
        ? STATE.settings.FRONTEND_URL.trim()
        : (window.location.origin + window.location.pathname);
      if (baseUrl.slice(-1) !== '/') baseUrl += '/';
      var qrUrl = baseUrl + '?page=detail&bookingId=' + encodeURIComponent(b.BookingID);

      var st = b.EffectiveStatus || b.Status || '-';
      var thaiDate = formatDisplayDateThai(b.Date);

      var rawDetail = String(b.Detail || '');
      var layoutMatch = rawDetail.match(/\[รูปแบบผังโต๊ะ:\s*([^\]]+)\]/);
      var layoutVal = b.SeatingLayout || (layoutMatch ? layoutMatch[1].trim() : '-');
      var hasLayout = layoutVal && layoutVal !== '-' && layoutVal !== 'ไม่ระบุ';
      var layoutDisplay = hasLayout
        ? '<strong style="color:var(--teal);"><i class="bi bi-grid-3x3-gap"></i> ' + escapeHtml(layoutVal) + '</strong>'
        : '<span style="color:var(--muted);">-</span>';

      var meetingTypeDisplay = (b.MeetingType && b.MeetingType !== '-')
        ? ' (' + escapeHtml(b.MeetingType) + ')'
        : '';

      var cancelReasonMatch = rawDetail.match(/\[เหตุผลการยกเลิก:\s*(.*?)(?:\s*โดย|$|\])/);
      var cancelReason = b.CancelReason || (cancelReasonMatch ? cancelReasonMatch[1] : '');
      var cancelBoxHtml = '';
      if ((st === 'ยกเลิก' || st === 'ไม่อนุมัติ') && cancelReason) {
        cancelBoxHtml =
          '<div style="margin-top:14px; padding:10px 14px; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; color:#991b1b; font-size:13px; line-height:1.5;">' +
            '<strong><i class="bi bi-exclamation-circle-fill"></i> เหตุผลการยกเลิก/ไม่อนุมัติ:</strong> ' + escapeHtml(cancelReason) +
          '</div>';
      }

      var approverRowHtml = '';
      if (st === 'อนุมัติ' && b.Approver) {
        approverRowHtml =
          '<tr><th style="text-align:left; padding:6px 0; color:var(--muted);">ผู้อนุมัติ</th>' +
          '<td style="padding:6px 0;"><span style="color:#15803d; font-weight:600;"><i class="bi bi-check-circle-fill"></i> ' + escapeHtml(b.Approver) + '</span>' +
          (b.ApprovalDate ? ' <small style="color:var(--muted); font-size:11.5px;">(' + escapeHtml(b.ApprovalDate) + ')</small>' : '') +
          '</td></tr>';
      }

      modalBody.innerHTML =
        '<div class="detail-content-fade">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding-bottom:8px; border-bottom:1px solid var(--border);">' +
            '<div style="display:flex; align-items:center; gap:8px;">' +
              '<strong style="font-size:17px; color:var(--primary); font-variant-numeric:tabular-nums;">' + escapeHtml(b.BookingID) + '</strong>' +
              '<button type="button" class="btn btn-light btn-sm" style="padding:2px 8px; font-size:11px; min-height:26px;" onclick="copyBookingIdToClipboard(\'' + escapeHtml(b.BookingID) + '\')" title="คัดลอกรหัสจอง">' +
                '<i class="bi bi-clipboard"></i>' +
              '</button>' +
            '</div>' +
            statusBadge(st) +
          '</div>' +

          '<table style="font-size:13.5px; width:100%; border-collapse:collapse; line-height:1.6;">' +
            '<tr><th style="width:125px; text-align:left; padding:5px 0; color:var(--muted);">ห้องประชุม</th><td style="padding:5px 0; font-weight:700; color:var(--ink);">' + escapeHtml(b.RoomName || '-') + '</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">หัวข้อประชุม</th><td style="padding:5px 0; font-weight:700; color:var(--primary);">' + escapeHtml(b.Topic || '-') + '</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ผังโต๊ะเก้าอี้</th><td style="padding:5px 0;">' + layoutDisplay + '</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">วันที่ใช้งาน</th><td style="padding:5px 0; font-weight:600;">' + escapeHtml(thaiDate) + '</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ช่วงเวลา</th><td style="padding:5px 0; font-variant-numeric:tabular-nums;"><i class="bi bi-clock"></i> ' + escapeHtml(b.StartTime || '-') + ' – ' + escapeHtml(b.EndTime || '-') + ' น.</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ผู้ขอใช้ห้อง</th><td style="padding:5px 0;">' + escapeHtml(b.BookerName || '-') + ' (' + escapeHtml(b.Department || '-') + ')</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">เบอร์ติดต่อ</th><td style="padding:5px 0; font-variant-numeric:tabular-nums;"><i class="bi bi-telephone"></i> ' + (b.Phone ? escapeHtml(b.Phone) : '-') + '</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ผู้เข้าร่วม</th><td style="padding:5px 0;">' + escapeHtml(b.Participants || 0) + ' คน' + meetingTypeDisplay + '</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">อุปกรณ์เพิ่ม</th><td style="padding:5px 0;">' + escapeHtml(b.Equipment || '-') + '</td></tr>' +
            '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">รายละเอียด</th><td style="padding:5px 0;">' + escapeHtml(b.Detail || '-') + '</td></tr>' +
            approverRowHtml +
          '</table>' +

          cancelBoxHtml +

          '<div style="margin-top:16px; text-align:center;">' +
            '<button type="button" class="btn btn-outline btn-sm" onclick="downloadBookingPdf(\'' + escapeHtml(b.BookingID) + '\')" style="font-weight:600;">' +
              '<i class="bi bi-file-earmark-pdf-fill" style="color:#dc2626;"></i> พิมพ์ / ดาวน์โหลดใบขอใช้ห้องประชุม (PDF)' +
            '</button>' +
          '</div>' +

          '<div class="qr-box" style="margin-top:14px; text-align:center;">' +
            '<div id="detailQrContainer" style="display:inline-block; padding:8px; background:#fff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.06);"></div><br>' +
            '<small style="margin-top:8px; color:var(--muted); font-size:12px;"><i class="bi bi-qr-code-scan"></i> สแกน QR Code เพื่อเปิดดูข้อมูลการจองนี้</small>' +
          '</div>' +
        '</div>';

      try {
        var qrContainer = document.getElementById('detailQrContainer');
        if (qrContainer && typeof QRCode !== 'undefined') {
          qrContainer.innerHTML = '';
          new QRCode(qrContainer, {
            text: qrUrl,
            width: 125,
            height: 125,
            colorDark: '#0f4c81',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.M
          });
        }
      } catch (qrErr) {
        console.warn('QR Code render error:', qrErr);
      }
    })
    .catch(function(err) {
      if (reqId !== _detailModalReqId || !modalEl.classList.contains('show')) return;
      console.error('openBookingDetailModal error:', err);
      modalBody.innerHTML =
        '<div style="text-align:center; padding: 26px 14px;">' +
          '<i class="bi bi-exclamation-triangle-fill" style="font-size: 36px; color: #dc2626;"></i>' +
          '<div style="font-size: 15.5px; font-weight: 700; color: #991b1b; margin-top: 10px;">ไม่สามารถโหลดรายละเอียดการจองได้</div>' +
          '<div style="font-size: 13px; color: var(--muted); margin: 6px 0 18px;">' + escapeHtml(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ') + '</div>' +
          '<div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="openBookingDetailModal(\'' + escapeHtml(bookingId) + '\')"><i class="bi bi-arrow-clockwise"></i> ลองใหม่อีกครั้ง</button>' +
            '<button type="button" class="btn btn-outline btn-sm" onclick="closeModal(\'detailModal\')">ปิดหน้าต่าง</button>' +
          '</div>' +
        '</div>';
    });
}
function fallbackCopyText_(text) {
  try {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('คัดลอกรหัสจอง ' + text + ' แล้ว', 'success');
  } catch (e) {
    showToast('รหัสจอง: ' + text, 'info');
  }
}

function toggleSidebar(open) {
  var sb = document.getElementById('sidebar');
  var ov = document.getElementById('sidebarOverlay');
  if (sb) sb.classList.toggle('open', Boolean(open));
  if (ov) ov.classList.toggle('show', Boolean(open));
}

function statusBadge(status) {
  var map = {
    'รออนุมัติ': 'badge-pending',
    'อนุมัติ': 'badge-approved',
    'ไม่อนุมัติ': 'badge-rejected',
    'ยกเลิก': 'badge-cancelled',
    'เสร็จสิ้น': 'badge-completed'
  };
  return '<span class="badge ' + (map[status] || 'badge-cancelled') + '">' + escapeHtml(status) + '</span>';
}

function todayIso() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function formatDisplayDateThai(dateStr) {
  if (!dateStr) return '-';
  var clean = String(dateStr).substring(0, 10);
  var p = clean.split('-');
  if (p.length !== 3) return clean;
  var months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return parseInt(p[2], 10) + ' ' + (months[parseInt(p[1], 10) - 1] || '') + ' ' + (parseInt(p[0], 10) + 543);
}

function timeToMinutes(hhmm) {
  var p = String(hhmm).split(':');
  return (p.length < 2) ? -1 : (parseInt(p[0], 10) * 60 + parseInt(p[1], 10));
}

function minutesToTime(mins) {
  return ('0' + Math.floor(mins / 60)).slice(-2) + ':' + ('0' + (mins % 60)).slice(-2);
}

/**
 * ดึงเฉพาะค่าเวลา HH:mm ที่ถูกต้อง หากไม่พบจะคืนค่าเริ่มต้น (defaultTime)
 */
function extractCleanTime(val, defaultTime) {
  var m = String(val || '').match(/(\d{1,2}):(\d{2})/);
  return m 
    ? (('0' + parseInt(m[1], 10)).slice(-2) + ':' + ('0' + parseInt(m[2], 10)).slice(-2)) 
    : (defaultTime || '07:00');
}

function ensureTimeOptionExists(selectEl, timeVal) {
  if (!selectEl || !timeVal) return;
  for (var i = 0; i < selectEl.options.length; i++) {
    if (selectEl.options[i].value === timeVal) return;
  }
  var opt = document.createElement('option');
  opt.value = timeVal;
  opt.textContent = timeVal + ' น.';
  selectEl.appendChild(opt);
}
function renderModernCalendarEventChip_(arg) {
  var p = arg.event.extendedProps || {};
  
  var rawTopic = p.Topic || arg.event.title || 'ประชุม';
  var cleanTopic = rawTopic.replace(/^\d{1,2}:\d{2}\s*(น\.)?\s*(-|–)?\s*(\d{1,2}:\d{2}\s*(น\.)?)?\s*/i, '');
  cleanTopic = cleanTopic.replace(/\s*\([^)]*\)$/, '');

  var sTime = p.StartTime || '';
  var eTime = p.EndTime || '';
  if (!sTime && arg.event.start) {
    sTime = ('0' + arg.event.start.getHours()).slice(-2) + ':' + ('0' + arg.event.start.getMinutes()).slice(-2);
  }
  if (!eTime && arg.event.end) {
    eTime = ('0' + arg.event.end.getHours()).slice(-2) + ':' + ('0' + arg.event.end.getMinutes()).slice(-2);
  }
  var timeStr = sTime + (eTime ? '-' + eTime : '');

  var roomName = p.RoomName || '';
  var isPending = (p.Status === 'รออนุมัติ');

  // 🟢 ดึงสีประจำห้องจาก extendedProps.Color หรือ backgroundColor ของ Event หากไม่มีใช้สีน้ำเงินเริ่มต้น
  var roomColor = p.Color || arg.event.backgroundColor || arg.event.borderColor || '#0f4c81';
  var bgTint = hexToRgba_(roomColor, isPending ? 0.12 : 0.20);

  return {
    html:
      '<div class="fc-modern-chip' + (isPending ? ' is-pending' : '') + '" style="background-color: ' + bgTint + '; border-left-color: ' + escapeHtml(roomColor) + ' !important;">' +
        '<div class="fc-chip-header">' +
          (timeStr ? '<span class="fc-chip-time">' + escapeHtml(timeStr) + '</span>' : '') +
          (roomName ? '<span class="fc-chip-room" title="' + escapeHtml(roomName) + '">' + escapeHtml(roomName) + '</span>' : '') +
        '</div>' +
        '<div class="fc-chip-topic" title="' + escapeHtml(cleanTopic) + '">' + escapeHtml(cleanTopic) + '</div>' +
      '</div>'
  };
}
/* ==========================================================================
 * Bootstrap, Dropdowns & Navigation
 * ======================================================================== */
document.addEventListener('DOMContentLoaded', function() {
  var urlParams = new URLSearchParams(window.location.search);
  window.APP_BOOT = {
    initialPage: urlParams.get('page') || 'dashboard',
    initialBookingId: urlParams.get('bookingId') || ''
  };

  STATE.token = sessionStorage.getItem('MRB_AUTH_TOKEN') || localStorage.getItem('MRB_AUTH_TOKEN') || '';
  localStorage.removeItem('MRB_AUTH_TOKEN');

  bootstrapApp().then(function() {
    if (window.APP_BOOT.initialBookingId) {
      openBookingDetailModal(window.APP_BOOT.initialBookingId);
    }
  });
});

/**
 * เริ่มต้นระบบและโหลดข้อมูลตั้งต้นทั้งหมดเข้าสู่แอปพลิเคชัน
 */
function bootstrapApp() {
  setLoading(true, 'กำลังเชื่อมต่อข้อมูลระบบ...');

  return callGas('getInitialAppData', STATE.token)
    .then(function(res) {
      var data = res.data;
      STATE.user = data.user;

      // 1. ตรวจสอบเซสชัน: หากมี Token ค้างอยู่แต่หมดอายุหรือไม่ผ่าน ให้ล้าง Token ทิ้งอัตโนมัติ
      if (STATE.token && (!data.user || !data.user.authenticated)) {
        if (typeof saveAuthToken === 'function') {
          saveAuthToken('', false);
        } else {
          STATE.token = '';
          sessionStorage.removeItem('MRB_AUTH_TOKEN');
          localStorage.removeItem('MRB_AUTH_TOKEN');
        }
      }

      // 2. เก็บ State ข้อมูลตั้งต้น
      STATE.settings = data.settings || {};
      STATE.departments = data.departments || [];
      STATE.rooms = data.rooms || [];
      STATE.layouts = (data.layouts && data.layouts.length > 0) ? data.layouts : DEFAULT_LAYOUTS;
      STATE.meetingTypes = (data.meetingTypes && data.meetingTypes.length > 0) ? data.meetingTypes : DEFAULT_MEETING_TYPES;
      STATE.webAppUrl = data.webAppUrl || '';

      // 3. อัปเดตชื่อหน่วยงานบนหัวแถบเมนูด้านข้าง และส่วน Footer ด้านล่างสุด
      var orgName = STATE.settings.ORG_NAME || 'เทศบาลเมืองสมุทรสงคราม';
      var orgLabel = document.getElementById('orgNameLabel');
      var footerOrg = document.getElementById('footerOrgName');
      if (orgLabel) orgLabel.textContent = orgName;
      if (footerOrg) footerOrg.textContent = orgName;

      // 4. แสดงผลรูปภาพโลโก้เทศบาลทุกจุดทันทีตั้งแต่เปิดเว็บ (Sidebar, Kiosk, Login)
      if (typeof updateSystemLogos === 'function') {
        updateSystemLogos(STATE.settings.ORG_LOGO_URL || '');
      }

      // 5. เติมตัวเลือกใน Dropdowns ทั้งหมด (รวมทั้งหน่วยงาน, ห้องประชุม และลักษณะการประชุม)
      populateDropdowns();

      // 6. เรนเดอร์การ์ดรูปแบบการจัดโต๊ะเก้าอี้ห้องประชุม
      renderBookingLayoutCards();

      // 7. อัปเดตสถานะผู้ใช้งาน (แสดง/ซ่อน เมนูและปุ่มตามสิทธิ์ RBAC)
      updateAuthUI();

      // 8. ตั้งค่าวันที่เริ่มต้นสำหรับช่องเลือกวัน (วันนี้เป็นต้นไป)
      var today = todayIso();
      ['availCheckDate', 'bkDate', 'searchDate'].forEach(function(id) {
        var input = document.getElementById(id);
        if (input && !input.value) {
          input.value = (id === 'searchDate' ? '' : today);
          if (id !== 'searchDate') input.min = today;
        }
      });

      // 9. เปิดใช้งานปฏิทิน Flatpickr สไตล์ Modern (ภาษาไทยและปี พ.ศ.)
      if (typeof initModernThaiCalendar === 'function') {
        // ปฏิทินเช็คห้องว่างหน้าจอง (ด้านบน)
        initModernThaiCalendar('availCheckDate', function(selectedDate) {
          handleDateSelectionChange(selectedDate, 'availCheckDate');
        }, false);

        // ปฏิทินวันที่ในฟอร์มจอง (ด้านล่าง)
        initModernThaiCalendar('bkDate', function(selectedDate) {
          syncDateFromForm();
        }, false);

        // ปฏิทินค้นหาในหน้าสถิติและค้นหา (view-stats)
        initModernThaiCalendar('searchDate', function(selectedDate) {
          runBookingSearch();
        }, true);
      }

      // 10. สร้างตัวเลือกเวลาเริ่มต้น-สิ้นสุด (กรองเวลาในอดีตทิ้งอัตโนมัติหากเป็นวันนี้)
      updateTimeSlotOptions();

      // 11. เริ่มต้นระบบ Background Polling ตรวจสอบแจ้งเตือน Real-time เบื้องหลัง (ทุก 15 วินาที)
      startNotificationPolling();

      // 12. เริ่มต้นปุ่มเข้าสู่ระบบด้วย Google Account (GIS)
      if (typeof initGoogleIdentityServices === 'function') {
        setTimeout(initGoogleIdentityServices, 300);
      }

      // 13. นำทางไปยังหน้าเป้าหมายเริ่มต้น (หรือเปิดรายละเอียดจาก QR Code)
      var targetView = (window.APP_BOOT && window.APP_BOOT.initialPage && document.getElementById('view-' + window.APP_BOOT.initialPage))
        ? window.APP_BOOT.initialPage : 'dashboard';
      // 🟢 จำกัดให้ช่องเบอร์โทรศัพท์กรอกได้เฉพาะตัวเลข 0-9 และสัญลักษณ์ #
      ['bkPhone', 'regPhone', 'profPhone', 'usrPhone'].forEach(function(id) {
        var el = document.getElementById(id);
        if (el) {
          el.addEventListener('input', function() {
            this.value = this.value.replace(/[^0-9#]/g, '');
          });
        }
      });
      navigateTo(targetView);
    })
    .catch(function(err) {
      Swal.fire({
        icon: 'error',
        title: 'เชื่อมต่อระบบไม่สำเร็จ',
        text: err.message,
        confirmButtonColor: '#0f4c81',
        confirmButtonText: 'ลองใหม่อีกครั้ง'
      });
    })
    .finally(function() {
      setLoading(false);
    });
}

function populateDropdowns() {
  var deptHtml = '<option value="">-- เลือกหน่วยงาน (กอง/สำนัก) --</option>';
  STATE.departments.forEach(function(d) {
    deptHtml += '<option value="' + escapeHtml(d) + '">' + escapeHtml(d) + '</option>';
  });

  ['bkDept', 'regDept', 'usrDept', 'profDept'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = deptHtml;
  });

  var roomOpts = '<option value="">-- เลือกห้องประชุม --</option>';
  STATE.rooms.forEach(function(r) {
    roomOpts += '<option value="' + escapeHtml(r.RoomID) + '">' + escapeHtml(r.RoomName) + ' (จุ ' + r.Capacity + ' คน)</option>';
  });
  var bkRoom = document.getElementById('bkRoomId');
  if (bkRoom) bkRoom.innerHTML = roomOpts;

  var filterOpts = '<option value="">ทุกห้องประชุม</option>';
  STATE.rooms.forEach(function(r) {
    filterOpts += '<option value="' + escapeHtml(r.RoomID) + '">' + escapeHtml(r.RoomName) + '</option>';
  });
  ['searchRoom', 'calendarRoomFilter', 'dashCalendarRoomFilter', 'adminAllBookingsRoomFilter'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = filterOpts;
  });

  // เติมตัวเลือกลักษณะการประชุมแบบไดนามิก (จาก Settings)
  if (typeof populateMeetingTypeDropdown === 'function') {
    populateMeetingTypeDropdown();
  }
}

function navigateTo(view) {
  var restrictedViews = ['calendar', 'mybookings', 'stats', 'booking'];
  if (restrictedViews.indexOf(view) !== -1 && !STATE.user.authenticated) {
    Swal.fire({
      icon: 'info',
      title: 'ต้องเข้าสู่ระบบก่อน',
      text: 'กรุณาเข้าสู่ระบบบุคลากรเพื่อใช้งานส่วนนี้',
      confirmButtonColor: '#0f4c81',
      confirmButtonText: 'เข้าสู่ระบบ / ลงทะเบียน'
    }).then(function() {
      openLoginModal();
    });
    return;
  }

  if ((view === 'approval' || view === 'admin') && ['Admin', 'Approver'].indexOf(STATE.user.role) === -1) {
    Swal.fire({
      icon: 'warning',
      title: 'ไม่มีสิทธิ์เข้าถึง',
      text: 'หน้านี้สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) หรือผู้อนุมัติ (Approver) เท่านั้น',
      confirmButtonColor: '#0f4c81'
    });
    return;
  }

  var isKiosk = (view === 'kiosk');
  var sidebar = document.getElementById('sidebar');
  var sidebarOverlay = document.getElementById('sidebarOverlay');
  var mainHeaderBar = document.querySelector('.app-header') || document.querySelector('header');
  var mainLayoutContent = document.querySelector('.main-content') || document.querySelector('.app-main');

  if (isKiosk) {
    stopNotificationPolling();
    startKioskMode();
    if (sidebar) sidebar.style.display = 'none';
    if (sidebarOverlay) sidebarOverlay.style.display = 'none';
    if (mainHeaderBar) mainHeaderBar.style.display = 'none';
    if (mainLayoutContent) mainLayoutContent.style.marginLeft = '0';
  } else {
    stopKioskMode();
    if (sidebar) sidebar.style.display = '';
    if (sidebarOverlay) sidebarOverlay.style.display = '';
    if (mainHeaderBar) mainHeaderBar.style.display = '';
    if (mainLayoutContent) mainLayoutContent.style.marginLeft = '';
    if (STATE.user && STATE.user.authenticated) {
      startNotificationPolling();
    }
  }

  var views = document.querySelectorAll('.app-view');
  views.forEach(function(v) {
    v.classList.remove('active');
    if (v.id === 'view-kiosk') v.style.display = 'none';
  });

  var target = document.getElementById('view-' + view);
  if (target) {
    target.classList.add('active');
    if (isKiosk) target.style.display = 'block';
  }

  var btns = document.querySelectorAll('.nav-item, .mobile-bottom-btn');
  btns.forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-view') === view);
  });

  var titles = {
    dashboard: 'Dashboard ภาพรวมระบบ',
    booking: 'จองห้องประชุมออนไลน์',
    approval: 'อนุมัติการจองห้องประชุม',
    calendar: 'ตารางการใช้ห้องประชุม',
    rooms: 'ข้อมูลห้องประชุมทั้งหมด',
    mybookings: 'รายการจองของฉัน',
    stats: 'สถิติและค้นหารายการจอง',
    report: 'รายงานการใช้ห้องประชุม',
    admin: 'จัดการระบบและอนุมัติการจอง',
    kiosk: 'ระบบแสดงสถานะห้องประชุมหน้าห้อง (Kiosk)',
    manual: 'คู่มือการใช้งานระบบ'
      };
  var pageTitle = document.getElementById('pageTitle');
  if (pageTitle) pageTitle.textContent = titles[view] || 'ระบบจองห้องประชุม';

  toggleSidebar(false);

  if (view === 'dashboard') loadDashboard();
  else if (view === 'booking') onBookingDateChanged();
  else if (view === 'approval') loadApprovalViewData();
  else if (view === 'calendar') loadCalendarEvents();
  else if (view === 'rooms') renderRoomsDirectory();
  else if (view === 'mybookings') loadMyBookings();
  else if (view === 'stats') runBookingSearch();
  else if (view === 'report') initUsageReportView();
  else if (view === 'admin') loadAdminView();
  else if (view === 'kiosk') loadKioskData();
}

/* ==========================================================================
 * Real-time Background Polling & Booker Status Notifications
 * ======================================================================== */
var POLL_INTERVAL_MS = 15000;

function refreshBadgesImmediately() {
  if (!STATE.user.authenticated) return;
  fetchNotificationBadgesSilent(false);
}

function startNotificationPolling() {
  stopNotificationPolling();
  if (!STATE.user.authenticated) return;

  fetchNotificationBadgesSilent(true);

  STATE.pollTimer = setInterval(function() {
    if (!document.hidden) {
      fetchNotificationBadgesSilent(false);
    }
  }, POLL_INTERVAL_MS);
}

function stopNotificationPolling() {
  if (STATE.pollTimer) {
    clearInterval(STATE.pollTimer);
    STATE.pollTimer = null;
  }
  STATE.lastBadgeBookings = null;
  STATE.lastBadgeUsers = null;
  document.title = 'ระบบจองห้องประชุมออนไลน์ | เทศบาลเมืองสมุทรสงคราม';
}

document.addEventListener('visibilitychange', function() {
  if (!document.hidden && STATE.user.authenticated) {
    fetchNotificationBadgesSilent(false);
  }
});

function fetchNotificationBadgesSilent(isInitial) {
  if (!STATE.user.authenticated) return;

  // 1. สำหรับ Admin / Approver: อัปเดต Badge คำขอรออนุมัติและผู้สมัครใหม่
  if (['Admin', 'Approver'].indexOf(STATE.user.role) !== -1) {
    callGas('getNotificationBadges', STATE.token)
      .then(function(res) {
        var data = res.data || { pendingBookings: 0, pendingUsers: 0, latestCancelled: null };
        var newBookings = Number(data.pendingBookings) || 0;
        var newUsers = Number(data.pendingUsers) || 0;

        updatePendingBadgeCount(newBookings);
        if (STATE.user.role === 'Admin') {
          updateAdminPendingBadge(newUsers);
        }

        var totalAlert = newBookings + (STATE.user.role === 'Admin' ? newUsers : 0);
        document.title = (totalAlert > 0 ? '(' + totalAlert + ') ' : '') + 'ระบบจองห้องประชุมออนไลน์ | เทศบาลเมืองสมุทรสงคราม';

        if (data.latestCancelled) {
          var cancelObj = data.latestCancelled;
          var cancelKey = cancelObj.bookingId + '_' + cancelObj.cancelDate;
          var lastAckCancel = localStorage.getItem('LAST_ACK_CANCEL_KEY') || '';

          if (isInitial) {
            if (!lastAckCancel) {
              localStorage.setItem('LAST_ACK_CANCEL_KEY', cancelKey);
            }
          } else if (cancelKey !== lastAckCancel) {
            localStorage.setItem('LAST_ACK_CANCEL_KEY', cancelKey);

            Swal.fire({
              icon: 'warning',
              title: '⚠️ มีการยกเลิกการจองห้องประชุม!',
              html: '<div style="text-align:left; font-size:14px; line-height:1.6;">' +
                    'รหัสการจอง: <strong>' + escapeHtml(cancelObj.bookingId) + '</strong><br>' +
                    'ห้องประชุม: <strong>' + escapeHtml(cancelObj.roomName) + '</strong><br>' +
                    'หัวข้อ: <strong>' + escapeHtml(cancelObj.topic) + '</strong><br>' +
                    'วันที่ใช้งาน: ' + formatDisplayDateThai(cancelObj.date) + '<br>' +
                    'ผู้จอง: ' + escapeHtml(cancelObj.bookerName) + ' (' + escapeHtml(cancelObj.department) + ')<br>' +
                    '<div style="margin-top:10px; padding:10px; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; color:#991b1b; font-size:13px;">' +
                    '<strong>เหตุผลการยกเลิก:</strong> ' + escapeHtml(cancelObj.cancelReason || 'ไม่ระบุ') + '</div>' +
                    '</div>',
              confirmButtonColor: '#0f4c81',
              confirmButtonText: 'รับทราบ'
            });

            refreshActiveViews();
            var calView = document.getElementById('view-calendar');
            if (typeof loadCalendarEvents === 'function' && calView && calView.classList.contains('active')) {
              loadCalendarEvents();
            }
          }
        }

        if (!isInitial) {
          if (STATE.lastBadgeBookings !== null && newBookings > STATE.lastBadgeBookings) {
            var diffB = newBookings - STATE.lastBadgeBookings;
            showToast('🔔 มีรายการจองห้องประชุมใหม่รออนุมัติ (+' + diffB + ' รายการ)', 'info');
            refreshActiveViews();
          }
          if (STATE.user.role === 'Admin' && STATE.lastBadgeUsers !== null && newUsers > STATE.lastBadgeUsers) {
            var diffU = newUsers - STATE.lastBadgeUsers;
            showToast('👤 มีผู้ลงทะเบียนใหม่รออนุมัติ (+' + diffU + ' บัญชี)', 'warning');
            refreshActiveUsersTab();
          }
        } else if (STATE.user.role === 'Admin' && newUsers > 0) {
          Swal.fire({
            icon: 'info',
            title: 'มีผู้ลงทะเบียนใหม่รออนุมัติบัญชี',
            text: 'พบสมาชิกใหม่ ' + newUsers + ' บัญชี ที่กำลังรอการตรวจสอบและอนุมัติการใช้งาน',
            confirmButtonColor: '#0f4c81',
            confirmButtonText: '<i class="bi bi-people"></i> ไปที่หน้าจัดการผู้ใช้',
            showCancelButton: true,
            cancelButtonText: 'ภายหลัง'
          }).then(function(rs) {
            if (rs.isConfirmed) {
              navigateTo('admin');
              setTimeout(function() {
                var usersTabBtn = document.querySelectorAll('#view-admin .tab-btn')[3];
                if (usersTabBtn) switchAdminTab('users', usersTabBtn);
              }, 200);
            }
          });
        }

        STATE.lastBadgeBookings = newBookings;
        STATE.lastBadgeUsers = newUsers;
      })
      .catch(function() {});
  }

  // 2. สำหรับบุคลากรทุกคน: อัปเดต Badge รายการจองของฉัน (นับเฉพาะ "รออนุมัติ") และตรวจจับผลอนุมัติ
  callGas('searchBookings', STATE.token, { myOnly: true, userEmail: STATE.user.email })
    .then(function(res) {
      var list = res.data || [];
      var pendingCount = list.filter(function(x) {
        var st = x.EffectiveStatus || x.Status;
        return st === 'รออนุมัติ';
      }).length;
      updateMyBookingsBadge(pendingCount);
      checkBookerStatusUpdates(list);
    })
    .catch(function() {});
}

function updatePendingBadgeCount(count) {
  var badge = document.getElementById('sidebarPendingBadge');
  if (!badge) return;
  var num = Number(count) || 0;
  badge.textContent = num;
  badge.style.display = num > 0 ? 'inline-block' : 'none';
}

function updateAdminPendingBadge(count) {
  var badge = document.getElementById('sidebarAdminBadge');
  if (!badge) return;
  var num = Number(count) || 0;
  badge.textContent = num;
  badge.style.display = num > 0 ? 'inline-block' : 'none';
}

function updateMyBookingsBadge(count) {
  var badge = document.getElementById('sidebarMyBookingsBadge');
  if (!badge) return;
  var num = Number(count) || 0;
  badge.textContent = num;
  badge.style.display = num > 0 ? 'inline-block' : 'none';
}

function refreshActiveViews() {
  var approvalView = document.getElementById('view-approval');
  var dashView = document.getElementById('view-dashboard');
  var adminView = document.getElementById('view-admin');
  var calView = document.getElementById('view-calendar');

  if (approvalView && approvalView.classList.contains('active')) loadApprovalViewData();
  if (dashView && dashView.classList.contains('active')) loadDashboard();
  if (adminView && adminView.classList.contains('active')) loadAdminBookings();
  if (calView && calView.classList.contains('active')) loadCalendarEvents();
}

function refreshActiveUsersTab() {
  var usersPanel = document.getElementById('admin-tab-users');
  var adminView = document.getElementById('view-admin');
  if (adminView && adminView.classList.contains('active') && usersPanel && (usersPanel.classList.contains('active') || usersPanel.style.display === 'block')) {
    loadAdminUsers();
  }
}

function checkBookerStatusUpdates(bookingsList) {
  if (!STATE.user || !STATE.user.authenticated) return;
  var storageKey = 'KNOWN_BOOKING_STATUS_' + STATE.user.email.toLowerCase();
  var knownStatuses = {};
  try {
    knownStatuses = JSON.parse(localStorage.getItem(storageKey) || '{}');
  } catch (e) { knownStatuses = {}; }

  var hasNewApproval = false;
  var hasNewRejection = false;
  var approvedBooking = null;
  var rejectedBooking = null;
  var statusChanged = false;

  bookingsList.forEach(function(b) {
    var id = b.BookingID;
    var currentStatus = b.EffectiveStatus || b.Status;
    var prevStatus = knownStatuses[id];

    if (prevStatus && prevStatus !== currentStatus) {
      statusChanged = true;
    }

    if (prevStatus === 'รออนุมัติ') {
      if (currentStatus === 'อนุมัติ' && !hasNewApproval) {
        hasNewApproval = true;
        approvedBooking = b;
      } else if (currentStatus === 'ไม่อนุมัติ' && !hasNewRejection) {
        hasNewRejection = true;
        rejectedBooking = b;
      }
    }
    knownStatuses[id] = currentStatus;
  });

  localStorage.setItem(storageKey, JSON.stringify(knownStatuses));

  if (statusChanged) {
    var myBookingsView = document.getElementById('view-mybookings');
    if (myBookingsView && myBookingsView.classList.contains('active') && typeof loadMyBookings === 'function') {
      loadMyBookings();
    }
    var pendingCount = bookingsList.filter(function(x) {
      var st = x.EffectiveStatus || x.Status;
      return st === 'รออนุมัติ';
    }).length;
    updateMyBookingsBadge(pendingCount);
  }

  if (hasNewApproval && approvedBooking) {
    Swal.fire({
      icon: 'success',
      title: '🎉 การจองห้องได้รับการอนุมัติแล้ว!',
      html: 'รายการจอง <strong>' + escapeHtml(approvedBooking.Topic) + '</strong> (' + escapeHtml(approvedBooking.RoomName) + ')<br>วันที่ ' + formatDisplayDateThai(approvedBooking.Date) + ' ได้รับการอนุมัติแล้ว พร้อมใช้งานตามกำหนดเวลา',
      confirmButtonColor: '#16a34a',
      confirmButtonText: '<i class="bi bi-qr-code"></i> ดูรายละเอียด & QR Code'
    }).then(function() {
      if (typeof loadMyBookings === 'function') loadMyBookings();
      openBookingDetailModal(approvedBooking.BookingID);
    });
  } else if (hasNewRejection && rejectedBooking) {
    Swal.fire({
      icon: 'warning',
      title: 'แจ้งผล: การจองไม่ได้รับการอนุมัติ',
      html: 'รายการจอง <strong>' + escapeHtml(rejectedBooking.Topic) + '</strong> (' + escapeHtml(rejectedBooking.RoomName) + ')<br>วันที่ ' + formatDisplayDateThai(rejectedBooking.Date) + ' ไม่ผ่านการอนุมัติ กรุณาตรวจสอบหรือเลือกช่วงเวลาใหม่',
      confirmButtonColor: '#0f4c81',
      confirmButtonText: 'รับทราบ'
    }).then(function() {
      if (typeof loadMyBookings === 'function') loadMyBookings();
    });
  }
}

/* ==========================================================================
 * Kiosk Mode Management (Full Screen & Auto Refresh)
 * ======================================================================== */
var kioskTimer = null;
var kioskClockTimer = null;

function startKioskMode() {
  enterFullscreen();
  updateKioskClock();
  loadKioskData();

  if (!kioskTimer) {
    kioskTimer = setInterval(loadKioskData, 30000);
  }
  if (!kioskClockTimer) {
    kioskClockTimer = setInterval(updateKioskClock, 1000);
  }
}

function stopKioskMode() {
  if (kioskTimer) {
    clearInterval(kioskTimer);
    kioskTimer = null;
  }
  if (kioskClockTimer) {
    clearInterval(kioskClockTimer);
    kioskClockTimer = null;
  }
  exitFullscreen();
}

function enterFullscreen() {
  var elem = document.documentElement;
  if (elem.requestFullscreen) {
    elem.requestFullscreen().catch(function() {});
  } else if (elem.webkitRequestFullscreen) {
    elem.webkitRequestFullscreen();
  } else if (elem.msRequestFullscreen) {
    elem.msRequestFullscreen();
  }
}

function exitFullscreen() {
  if (document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement) {
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(function() {});
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    } else if (document.msExitFullscreen) {
      document.msExitFullscreen();
    }
  }
}

function updateKioskClock() {
  var now = new Date();
  var clockEl = document.getElementById('kioskClock');
  var dateEl = document.getElementById('kioskDate');
  if (clockEl) clockEl.textContent = now.toTimeString().split(' ')[0];
  if (dateEl) dateEl.textContent = formatDisplayDateThai(todayIso());
}

function loadKioskData() {
  var kioskOrgEl = document.getElementById('kioskOrgName');
  if (kioskOrgEl && STATE.settings && STATE.settings.ORG_NAME) {
    kioskOrgEl.textContent = STATE.settings.ORG_NAME;
  }

  callGas('getKioskRoomStatus')
    .then(function(res) {
      var data = res.data;
      var grid = document.getElementById('kioskRoomGrid');
      if (!grid) return;

      var maxLimit = (data && data.maxUpcoming) ? data.maxUpcoming : 5;
      var html = '';

      data.rooms.forEach(function(r) {
        var isBusy = (r.status === 'BUSY');
        var isMaint = (r.status === 'MAINTENANCE');

        var cardBg = isBusy ? '#7f1d1d' : (isMaint ? '#475569' : '#065f46');
        var statusText = isBusy ? 'กำลังใช้งาน (BUSY)' : (isMaint ? 'ปิดปรับปรุง' : 'ห้องว่าง (AVAILABLE)');
        var statusDot = isBusy ? '🔴' : (isMaint ? '🟡' : '🟢');

        html += '<div style="background: #1e293b; border: 2px solid ' + (isBusy ? '#ef4444' : (isMaint ? '#94a3b8' : '#10b981')) + '; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.3); display: flex; flex-direction: column;">' +
          '<div style="position: relative; height: 150px; background: #334155; flex-shrink: 0;">' +
            '<img src="' + escapeHtml(r.image || 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=800') + '" style="width: 100%; height: 100%; object-fit: cover; opacity: 0.75;">' +
            '<div style="position: absolute; top: 12px; right: 12px; background: ' + cardBg + '; color: #fff; padding: 6px 14px; border-radius: 20px; font-weight: 700; font-size: 13px; box-shadow: 0 4px 6px rgba(0,0,0,0.2);">' +
              statusDot + ' ' + statusText +
            '</div>' +
            '<div style="position: absolute; bottom: 0; left: 0; right: 0; background: linear-gradient(to top, rgba(15,23,42,0.95), transparent); padding: 15px 15px 8px 15px;">' +
              '<h3 style="margin: 0; font-size: 19px; color: #fff; font-weight: 700;">' + escapeHtml(r.roomName) + '</h3>' +
              '<div style="font-size: 12px; color: #94a3b8;"><i class="bi bi-geo-alt"></i> ' + escapeHtml(r.building) + ' ' + escapeHtml(r.floor) + ' &bull; ความจุ ' + r.capacity + ' คน</div>' +
            '</div>' +
          '</div>' +
          '<div style="padding: 16px; flex-grow: 1; display: flex; flex-direction: column;">';

        if (isBusy && r.currentMeeting) {
          var m = r.currentMeeting;
          html += '<div style="background: rgba(239, 68, 68, 0.15); border-left: 4px solid #ef4444; padding: 10px; border-radius: 0 8px 8px 0; margin-bottom: 12px; flex-shrink: 0;">' +
            '<div style="font-size: 11px; color: #f87171; font-weight: 700; text-transform: uppercase;">กำลังประชุมขณะนี้</div>' +
            '<div style="font-size: 15px; font-weight: 700; color: #fff; margin: 2px 0;">' + escapeHtml(m.Topic) + '</div>' +
            '<div style="font-size: 12.5px; color: #cbd5e1;"><i class="bi bi-clock"></i> ' + escapeHtml(m.StartTime) + ' - ' + escapeHtml(m.EndTime) + ' น.</div>' +
            '<div style="font-size: 12px; color: #94a3b8; margin-top: 4px;"><i class="bi bi-person"></i> ผู้จอง: ' + escapeHtml(m.BookerName) + ' (' + escapeHtml(m.Department) + ')</div>' +
          '</div>';
        } else {
          html += '<div style="background: rgba(16, 185, 129, 0.1); border-left: 4px solid #10b981; padding: 10px; border-radius: 0 8px 8px 0; margin-bottom: 12px; color: #34d399; font-weight: 600; flex-shrink: 0;">' +
            '<i class="bi bi-check-circle"></i> ห้องว่างพร้อมใช้งานในขณะนี้' +
          '</div>';
        }

        html += '<div style="font-size: 12.5px; color: #94a3b8; border-top: 1px dashed #334155; padding-top: 10px; margin-top: auto;">' +
          '<div style="font-weight: 700; color: #38bdf8; margin-bottom: 6px;"><i class="bi bi-calendar-event"></i> รายการจองถัดไป (สูงสุด ' + maxLimit + ' รายการ):</div>';

        if (r.nextMeetings && r.nextMeetings.length > 0) {
          html += '<div style="display: flex; flex-direction: column; gap: 6px;">';
          r.nextMeetings.forEach(function(nm, idx) {
            var dateBadge = (nm.Date !== data.date)
              ? '<span style="background: rgba(56,189,248,0.2); color: #38bdf8; font-size: 10.5px; padding: 1px 6px; border-radius: 4px; margin-right: 4px;">' + formatDisplayDateThai(nm.Date) + '</span>'
              : '';
            html += '<div style="background: rgba(30, 41, 59, 0.7); padding: 6px 10px; border-radius: 6px; border: 1px solid #334155;">' +
              '<div style="display: flex; justify-content: space-between; gap: 8px; color: #e2e8f0; font-weight: 600;">' +
                '<span>' + (idx + 1) + '. ' + escapeHtml(nm.Topic) + '</span>' +
                '<span style="color: #38bdf8; font-size: 12px; white-space: nowrap;">' + dateBadge + escapeHtml(nm.StartTime) + '-' + escapeHtml(nm.EndTime) + '</span>' +
              '</div>' +
              '<div style="font-size: 11px; color: #94a3b8; margin-top: 2px;">ผู้จอง: ' + escapeHtml(nm.BookerName) + ' (' + escapeHtml(nm.Department) + ')</div>' +
            '</div>';
          });
          html += '</div>';
        } else {
          html += '<div style="color: #64748b; font-style: italic;">ไม่มีรายการจองอื่นๆ เพิ่มเติม</div>';
        }

        html += '</div></div></div>';
      });

      grid.innerHTML = html;
    })
    .catch(function(err) {
      console.error('Kiosk Load Error:', err);
    });
}

/* ==========================================================================
 * Dynamic Time Slot Generation & Real-time Availability Checking
 * ======================================================================== */
function updateTimeSlotOptions() {
  var startSelect = document.getElementById('bkStart');
  var endSelect = document.getElementById('bkEnd');
  var dateInput = document.getElementById('bkDate');
  if (!startSelect || !endSelect || !dateInput) return;

  var selectedDate = dateInput.value;
  var today = todayIso();
  var isToday = (selectedDate === today);

  var openTime = extractCleanTime(STATE.settings.OPEN_HOUR, '07:00');
  var closeTime = extractCleanTime(STATE.settings.CLOSE_HOUR, '20:00');
  var openMin = timeToMinutes(openTime);
  var closeMin = timeToMinutes(closeTime);

  var now = new Date();
  var nowMinutes = now.getHours() * 60 + now.getMinutes();

  var startOptions = '';
  var validStartCount = 0;
  var firstValidStart = null;
  var previousStartVal = startSelect.value;

  for (var m = openMin; m < closeMin; m += 30) {
    if (isToday && m <= nowMinutes) {
      continue;
    }

    var timeStr = minutesToTime(m);
    if (!firstValidStart) firstValidStart = timeStr;
    validStartCount++;

    var sel = (timeStr === previousStartVal) ? 'selected' : '';
    startOptions += '<option value="' + timeStr + '" ' + sel + '>' + timeStr + ' น.</option>';
  }

  if (validStartCount === 0 && isToday) {
    startSelect.innerHTML = '<option value="">-- หมดเวลาจองสำหรับวันนี้ --</option>';
    endSelect.innerHTML = '<option value="">-- ไม่สามารถจองได้ --</option>';
    disableTimePresets(true);
    updateDurationBadge();
    triggerAutoCheckAvailability();
    return;
  }

  startSelect.innerHTML = startOptions;

  var hasPrev = false;
  for (var i = 0; i < startSelect.options.length; i++) {
    if (startSelect.options[i].value === previousStartVal) { hasPrev = true; break; }
  }
  startSelect.value = hasPrev ? previousStartVal : firstValidStart;

  rebuildEndTimeOptions();
  disablePastPresetButtons(isToday, nowMinutes);
}

function disablePastPresetButtons(isToday, nowMinutes) {
  var presets = document.querySelectorAll('.time-preset-btn');

  if (!isToday) {
    presets.forEach(function(btn) {
      btn.disabled = false;
      btn.style.opacity = '1';
      btn.style.cursor = 'pointer';
      btn.style.pointerEvents = 'auto';
    });
    return;
  }

  if (presets[0]) {
    var pastMorning = (nowMinutes >= timeToMinutes('12:00'));
    presets[0].disabled = pastMorning;
    presets[0].style.opacity = pastMorning ? '0.35' : '1';
    presets[0].style.cursor = pastMorning ? 'not-allowed' : 'pointer';
  }
  if (presets[1]) {
    var pastAfternoon = (nowMinutes >= timeToMinutes('16:30'));
    presets[1].disabled = pastAfternoon;
    presets[1].style.opacity = pastAfternoon ? '0.35' : '1';
    presets[1].style.cursor = pastAfternoon ? 'not-allowed' : 'pointer';
  }
  if (presets[2]) {
    var pastAllDay = (nowMinutes >= timeToMinutes('08:30'));
    presets[2].disabled = pastAllDay;
    presets[2].style.opacity = pastAllDay ? '0.35' : '1';
    presets[2].style.cursor = pastAllDay ? 'not-allowed' : 'pointer';
  }
  for (var k = 3; k < presets.length; k++) {
    presets[k].disabled = false;
    presets[k].style.opacity = '1';
    presets[k].style.cursor = 'pointer';
    presets[k].style.pointerEvents = 'auto';
  }
}

function disableTimePresets(disabled) {
  document.querySelectorAll('.time-preset-btn').forEach(function(b) {
    b.disabled = disabled;
    b.style.opacity = disabled ? '0.35' : '1';
    b.style.cursor = disabled ? 'not-allowed' : 'pointer';
  });
}

function rebuildEndTimeOptions() {
  var startSelect = document.getElementById('bkStart');
  var endSelect = document.getElementById('bkEnd');
  if (!startSelect || !endSelect) return;

  var startTime = startSelect.value;
  if (!startTime) {
    endSelect.innerHTML = '<option value="">-- เลือกเวลาเริ่มก่อน --</option>';
    return;
  }

  var startMin = timeToMinutes(startTime);
  var closeTime = extractCleanTime(STATE.settings.CLOSE_HOUR, '20:00');
  var closeMin = timeToMinutes(closeTime);

  var endOptions = '';
  var previousEndVal = endSelect.value;

  for (var m = startMin + 30; m <= closeMin; m += 30) {
    var timeStr = minutesToTime(m);
    var sel = (timeStr === previousEndVal) ? 'selected' : '';
    endOptions += '<option value="' + timeStr + '" ' + sel + '>' + timeStr + ' น.</option>';
  }

  endSelect.innerHTML = endOptions;
  var hasPrevEnd = false;
  for (var j = 0; j < endSelect.options.length; j++) {
    if (endSelect.options[j].value === previousEndVal) { hasPrevEnd = true; break; }
  }

  if (hasPrevEnd && timeToMinutes(previousEndVal) > startMin) {
    endSelect.value = previousEndVal;
  } else {
    var defaultEndMin = Math.min(closeMin, startMin + 60);
    endSelect.value = minutesToTime(defaultEndMin);
  }
  updateDurationBadge();
}

function onStartTimeChanged() { rebuildEndTimeOptions(); updateDurationBadge(); }
function onEndTimeChanged() { updateDurationBadge(); }

function updateDurationBadge() {
  var startEl = document.getElementById('bkStart');
  var endEl = document.getElementById('bkEnd');
  var badge = document.getElementById('bookingDurationText');
  if (!badge || !startEl || !endEl || !startEl.value || !endEl.value) return;

  var diff = timeToMinutes(endEl.value) - timeToMinutes(startEl.value);
  if (diff <= 0) {
    badge.innerHTML = '<i class="bi bi-exclamation-triangle"></i> เวลาไม่ถูกต้อง';
    badge.style.background = '#fee2e2';
    badge.style.color = '#991b1b';
    badge.style.borderColor = '#fca5a5';
    return;
  }
  var h = Math.floor(diff / 60), m = diff % 60;
  var str = (h > 0 ? h + ' ชม. ' : '') + (m > 0 ? m + ' นาที' : '');
  badge.innerHTML = '<i class="bi bi-hourglass-split"></i> รวม ' + str;
  badge.style.background = '#f0fdf4';
  badge.style.color = '#166534';
  badge.style.borderColor = '#bbf7d0';
}

function applyTimeDuration(mins, btn) {
  var start = document.getElementById('bkStart').value;
  if (!start) return;
  var startMins = timeToMinutes(start);
  var closeTime = extractCleanTime(STATE.settings.CLOSE_HOUR, '20:00');
  var closeMin = timeToMinutes(closeTime);
  var endStr = minutesToTime(Math.min(closeMin, startMins + mins));

  var endSelect = document.getElementById('bkEnd');
  ensureTimeOptionExists(endSelect, endStr);
  endSelect.value = endStr;

  document.querySelectorAll('.time-preset-btn').forEach(function(b) { b.classList.remove('active'); });
  if (btn) btn.classList.add('active');

  updateDurationBadge();
  triggerAutoCheckAvailability();
}

function applyTimePreset(startTime, endTime, btn) {
  var startSelect = document.getElementById('bkStart');
  var endSelect = document.getElementById('bkEnd');
  var dateInput = document.getElementById('bkDate');
  var isToday = (dateInput && dateInput.value === todayIso());

  if (isToday) {
    var now = new Date();
    var nowMinutes = now.getHours() * 60 + now.getMinutes();
    if (timeToMinutes(startTime) <= nowMinutes) {
      showToast('เวลาเริ่มต้น ' + startTime + ' น. ได้ผ่านไปแล้วสำหรับวันนี้', 'warning');
      return;
    }
  }

  ensureTimeOptionExists(startSelect, startTime);
  startSelect.value = startTime;

  rebuildEndTimeOptions();
  ensureTimeOptionExists(endSelect, endTime);
  endSelect.value = endTime;

  document.querySelectorAll('.time-preset-btn').forEach(function(b) {
    b.classList.remove('active');
  });

  if (btn) {
    btn.classList.add('active');
  } else {
    document.querySelectorAll('.time-preset-btn').forEach(function(b) {
      if (b.getAttribute('onclick') && b.getAttribute('onclick').indexOf(startTime) !== -1) {
        b.classList.add('active');
      }
    });
  }

  updateDurationBadge();
  triggerAutoCheckAvailability();
}

var autoCheckTimer = null;
function triggerAutoCheckAvailability() {
  if (autoCheckTimer) clearTimeout(autoCheckTimer);
  autoCheckTimer = setTimeout(performLiveAvailabilityCheck, 350);
}

function performLiveAvailabilityCheck() {
  var roomId = document.getElementById('bkRoomId').value;
  var date = document.getElementById('bkDate').value;
  var startTime = document.getElementById('bkStart').value;
  var endTime = document.getElementById('bkEnd').value;
  var banner = document.getElementById('liveAvailStatusBox');
  if (!banner) return;

  if (!roomId || !date || !startTime || !endTime) { banner.innerHTML = ''; return; }

  if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
    banner.innerHTML = '<div style="background: #fef2f2; border: 1px solid #fecaca; border-left: 5px solid #dc2626; padding: 14px 18px; border-radius: 10px; color: #991b1b; display: flex; align-items: center; gap: 12px; box-shadow: 0 2px 4px rgba(0,0,0,0.02);">' +
      '<i class="bi bi-exclamation-triangle-fill" style="font-size: 22px; color: #dc2626;"></i>' +
      '<div style="font-size: 14px; font-weight: 600;">เวลาเริ่มต้นต้องน้อยกว่าเวลาสิ้นสุด</div></div>';
    return;
  }

  banner.innerHTML = '<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 5px solid #0284c7; padding: 14px 18px; border-radius: 10px; color: #0369a1; display: flex; align-items: center; gap: 12px;">' +
    '<span class="pulse-dots" aria-hidden="true"><span></span><span></span><span></span></span>' +
    '<div style="font-size: 14px; font-weight: 600;">กำลังตรวจสอบตารางการใช้ห้องประชุมแบบ Real-time...</div></div>';

  callGas('checkRoomAvailability', { roomId: roomId, date: date, startTime: startTime, endTime: endTime })
    .then(function(res) {
      var avail = res.data;
      if (avail.available) {
        banner.innerHTML = '<div style="background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border: 1px solid #bbf7d0; border-left: 5px solid #16a34a; padding: 16px 20px; border-radius: 12px; color: #166534; display: flex; align-items: center; gap: 14px; box-shadow: 0 4px 6px -1px rgba(22, 163, 74, 0.1);">' +
          '<div style="background: #16a34a; color: #fff; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0;"><i class="bi bi-check-lg"></i></div>' +
          '<div>' +
            '<div style="font-size: 15px; font-weight: 700; color: #14532d;">ห้องว่าง พร้อมจองใช้งาน!</div>' +
            '<div style="font-size: 13.5px; color: #166534; margin-top: 2px;">ในช่วงเวลา <strong>' + startTime + ' - ' + endTime + ' น.</strong> สามารถดำเนินการจองต่อได้ทันที</div>' +
          '</div></div>';
      } else {
        var html = '<div style="background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%); border: 1px solid #fecaca; border-left: 5px solid #dc2626; padding: 16px 20px; border-radius: 12px; color: #991b1b; box-shadow: 0 4px 6px -1px rgba(220, 38, 38, 0.1);">' +
          '<div style="display: flex; align-items: flex-start; gap: 14px;">' +
            '<div style="background: #dc2626; color: #fff; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0;"><i class="bi bi-x-lg"></i></div>' +
            '<div style="width: 100%;">' +
              '<div style="font-size: 15px; font-weight: 700; color: #7f1d1d;">ไม่สามารถจองได้ เนื่องจากห้องถูกใช้งานในช่วงเวลานี้แล้ว</div>' +
              '<div style="font-size: 13px; color: #b91c1c; margin-top: 2px;">กรุณาเลือกช่วงเวลาอื่น หรือพิจารณาเลือกช่วงเวลาว่างใกล้เคียงด้านล่าง:</div>';

        if (avail.suggestedSlots && avail.suggestedSlots.length > 0) {
          html += '<div style="margin-top: 12px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center;">';
          avail.suggestedSlots.forEach(function(s) {
            html += '<button type="button" class="btn btn-sm" style="background: #fff; border: 1px solid #fca5a5; color: #991b1b; font-weight: 600; font-size: 12.5px; padding: 6px 12px; border-radius: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); cursor: pointer;" onclick="applyTimePreset(\'' + s.startTime + '\',\'' + s.endTime + '\')">' +
              '<i class="bi bi-clock-history"></i> ' + s.startTime + ' - ' + s.endTime + ' น.' +
            '</button>';
          });
          html += '</div>';
        }

        html += '</div></div></div>';
        banner.innerHTML = html;
      }
    })
    .catch(function(err) {
      banner.innerHTML = '<div style="background: #fef2f2; border: 1px solid #fecaca; border-left: 5px solid #dc2626; padding: 14px 18px; border-radius: 10px; color: #991b1b; font-weight: 600;">ไม่สามารถตรวจสอบสถานะได้: ' + escapeHtml(err.message) + '</div>';
    });
}

function checkAvailabilityClick() { performLiveAvailabilityCheck(); }
function applySuggestedTime(s, e) { applyTimePreset(s, e); }

/* ==========================================================================
 * Date Synchronization & Availability Flow
 * ======================================================================== */
function handleDateSelectionChange(selectedDate) {
  if (!selectedDate) return;

  var availInput = document.getElementById('availCheckDate');
  var bkInput = document.getElementById('bkDate');

  if (availInput && availInput.value !== selectedDate) {
    availInput.value = selectedDate;
    if (availInput._flatpickr) {
      availInput._flatpickr.setDate(selectedDate, false);
      formatFlatpickrThaiYear_(availInput._flatpickr);
    }
  }
  if (bkInput && bkInput.value !== selectedDate) {
    bkInput.value = selectedDate;
    if (bkInput._flatpickr) {
      bkInput._flatpickr.setDate(selectedDate, false);
      formatFlatpickrThaiYear_(bkInput._flatpickr);
    }
  }

  var chkBox = document.getElementById('availabilityCheckBox');
  if (chkBox) chkBox.innerHTML = '';

  document.querySelectorAll('.time-preset-btn').forEach(function(btn) {
    btn.disabled = false;
    btn.style.opacity = '1';
    btn.style.cursor = 'pointer';
    btn.style.pointerEvents = 'auto';
  });

  updateTimeSlotOptions();
  fetchAndRenderRoomAvailability(selectedDate);
  triggerAutoCheckAvailability();
}

function syncDateFromForm() {
  var bkInput = document.getElementById('bkDate');
  if (bkInput && bkInput.value) {
    handleDateSelectionChange(bkInput.value);
  }
}

function onBookingDateChanged() {
  var availInput = document.getElementById('availCheckDate');
  if (availInput && availInput.value) {
    handleDateSelectionChange(availInput.value);
  }
}

function fetchAndRenderRoomAvailability(dateVal) {
  var container = document.getElementById('roomAvailCards');
  if (!container) return;

  container.innerHTML = '<div style="color:var(--muted); padding:10px 0;"><i class="bi bi-arrow-repeat spin"></i> กำลังตรวจสอบสถานะห้อง...</div>';

  callGas('getRoomAvailabilityForDate', dateVal)
    .then(function(res) {
      var rooms = res.data.rooms || [];
      var currentSelected = document.getElementById('bkRoomId').value;
      var html = '';

      rooms.forEach(function(r) {
        var isFree = (r.statusType === 'FREE');
        var dot = isFree ? '🟢' : '🔴';
        var statusCls = isFree ? 'avail-free' : 'avail-busy';
        var selectedCls = (r.RoomID === currentSelected) ? 'selected' : '';

        // จัดรูปแบบข้อความสถานะด้านล่าง
        var statusHtml = '';
        if (isFree) {
          statusHtml = '— ว่างทั้งวัน';
        } else if (r.statusType === 'FULL') {
          statusHtml = '— <span style="color:#dc2626; font-weight:600;">ไม่ว่างทั้งวัน</span>';
          if (r.bookedSlots && r.bookedSlots.length > 0) {
            statusHtml += '<div style="margin-top:4px; font-size:12.5px; color:#475569;">';
            r.bookedSlots.forEach(function(s) {
              // 🟢 แสดงชื่อกอง/สำนัก ต่อท้ายหัวข้อการประชุม
              var deptText = s.department ? ' - ' + escapeHtml(s.department) : '';
              statusHtml += '<div>• ช่วงเวลา ' + s.startTime + ' - ' + s.endTime + ' น. (' + escapeHtml(s.topic) + deptText + ')</div>';
            });
            statusHtml += '</div>';
          }
        } else {
          statusHtml = '— <span style="color:#d97706; font-weight:600;">มีช่วงเวลาที่ไม่ว่าง:</span>';
          if (r.bookedSlots && r.bookedSlots.length > 0) {
            statusHtml += '<div style="margin-top:4px; font-size:12.5px; color:#475569;">';
            r.bookedSlots.forEach(function(s) {
              // 🟢 แสดงชื่อกอง/สำนัก ต่อท้ายหัวข้อการประชุม
              var deptText = s.department ? ' - ' + escapeHtml(s.department) : '';
              statusHtml += '<div>🔴 ถูกจอง ' + s.startTime + ' - ' + s.endTime + ' น. (' + escapeHtml(s.topic) + deptText + ')</div>';
            });
            statusHtml += '</div>';
          }
        }

        html += '<div class="avail-item ' + selectedCls + '" data-room-id="' + escapeHtml(r.RoomID) + '" onclick="selectRoomFromAvail(\'' + escapeHtml(r.RoomID) + '\')">' +
          '<div style="display:flex; justify-content:space-between; align-items:center;">' +
            '<strong>' + escapeHtml(r.RoomName) + '</strong>' +
            '<small style="color:var(--muted);">ความจุ ' + r.Capacity + ' คน</small>' +
          '</div>' +
          '<div class="avail-status ' + statusCls + '" style="margin-top:6px;">' + dot + ' ' + statusHtml + '</div>' +
        '</div>';
      });

      container.innerHTML = html;
    })
       .catch(function(err) {
      container.innerHTML = '<div class="alert alert-danger">ไม่สามารถโหลดสถานะห้องว่างได้: ' + escapeHtml(err.message) + '</div>';
    });
}

function selectRoomFromAvail(roomId) {
  var select = document.getElementById('bkRoomId');
  if (select) select.value = roomId;
  syncSelectedRoomCard();
  triggerAutoCheckAvailability();
}

function syncSelectedRoomCard() {
  var selectedId = document.getElementById('bkRoomId').value;
  var items = document.querySelectorAll('.avail-item');
  items.forEach(function(el) {
    el.classList.toggle('selected', el.getAttribute('data-room-id') === selectedId);
  });
}

/* ==========================================================================
 * Seating Layout Selector & Automatic Mapping
 * ======================================================================== */
function renderBookingLayoutCards() {
  var container = document.getElementById('bookingLayoutGrid');
  if (!container || !STATE.layouts || STATE.layouts.length === 0) return;

  var hiddenInput = document.getElementById('bkSeatingLayout');
  var currentVal = hiddenInput ? hiddenInput.value : '-';

  // 🟢 หากเป็น "-" หรือค่าว่าง จะไม่มีการเลือกการ์ดใดๆ ทั้งสิ้น (ไม่โฟกัสผังโต๊ะ)
  var matched = null;
  if (currentVal && currentVal !== '-') {
    matched = STATE.layouts.find(function(x) { return x.name === currentVal || x.id === currentVal; });
  }

  var activeVal = matched ? matched.name : '';
  var html = '';

  STATE.layouts.forEach(function(l) {
    var isSelected = (activeVal && (l.name === activeVal || l.id === activeVal)) ? 'selected' : '';
    var diaImg = l.diagramUrl || l.photoUrl || '';
    html += '<div class="layout-card ' + isSelected + '" id="layout-card-' + escapeHtml(l.id) + '" onclick="selectSeatingLayout(\'' + escapeHtml(l.id) + '\')">' +
      '<div class="layout-media-wrap">' +
        '<img id="img-layout-' + escapeHtml(l.id) + '" src="' + escapeHtml(diaImg) + '" alt="' + escapeHtml(l.name) + '">' +
        '<div class="layout-tab-pill" onclick="event.stopPropagation();">' +
          '<button type="button" class="layout-tab-btn active" id="btn-dia-' + escapeHtml(l.id) + '" onclick="toggleCardImage(\'' + escapeHtml(l.id) + '\', \'diagram\')">แผนผัง</button>' +
          '<button type="button" class="layout-tab-btn" id="btn-pho-' + escapeHtml(l.id) + '" onclick="toggleCardImage(\'' + escapeHtml(l.id) + '\', \'photo\')">ภาพจริง</button>' +
        '</div>' +
      '</div>' +
      '<div class="layout-info">' +
        '<div class="layout-title"><span>' + escapeHtml(l.name) + '</span></div>' +
        '<div class="layout-desc">' + escapeHtml(l.desc) + '</div>' +
        '<button type="button" class="btn-preview-layout" onclick="event.stopPropagation(); openLayoutBigPreview(\'' + escapeHtml(l.id) + '\')"><i class="bi bi-zoom-in"></i> ขยายดูรูปใหญ่</button>' +
      '</div></div>';
  });
  container.innerHTML = html;
}
function populateMeetingTypeDropdown() {
  var sel = document.getElementById('bkMeetingType');
  if (!sel) return;

  var curVal = sel.value;
  var list = (STATE.meetingTypes && STATE.meetingTypes.length > 0) ? STATE.meetingTypes : DEFAULT_MEETING_TYPES;

  // 🟢 เพิ่มตัวเลือก "-" เป็นแถวแรกเสมอ
  var html = '<option value="-">-</option>';
  list.forEach(function(mt) {
    html += '<option value="' + escapeHtml(mt.value) + '">' + escapeHtml(mt.label || mt.value) + '</option>';
  });
  sel.innerHTML = html;

  // หากมีค่าเดิมที่เลือกไว้และไม่ใช่ค่าว่าง ให้คงค่าเดิมไว้ ถ้าไม่มีให้ตั้งเป็น "-"
  if (curVal && curVal !== '-' && list.some(function(x) { return x.value === curVal; })) {
    sel.value = curVal;
  } else {
    sel.value = '-';
  }
}
function onMeetingTypeChanged() {
  var typeSelect = document.getElementById('bkMeetingType');
  var layoutInput = document.getElementById('bkSeatingLayout');
  if (!typeSelect || !STATE.layouts || STATE.layouts.length === 0) return;

  // 🟢 หากลักษณะการประชุมเท่ากับ "-" ให้ยกเลิกการโฟกัสผังโต๊ะทั้งหมด
  if (typeSelect.value === '-' || !typeSelect.value) {
    if (layoutInput) layoutInput.value = '-';
    document.querySelectorAll('.layout-card').forEach(function(c) { c.classList.remove('selected'); });
    return;
  }

  var list = (STATE.meetingTypes && STATE.meetingTypes.length > 0) ? STATE.meetingTypes : DEFAULT_MEETING_TYPES;
  var matchedType = list.find(function(x) { return x.value === typeSelect.value; });

  var targetLayoutId = '';
  if (matchedType) {
    targetLayoutId = matchedType.defaultLayoutId || '';
  } else {
    var fallbackMap = { 'On-site': 'classroom', 'Online': 'boardroom', 'Hybrid': 'ushape' };
    targetLayoutId = fallbackMap[typeSelect.value] || '';
  }

  if (!targetLayoutId) {
    if (layoutInput) layoutInput.value = '-';
    document.querySelectorAll('.layout-card').forEach(function(c) { c.classList.remove('selected'); });
    return;
  }

  var layout = STATE.layouts.find(function(x) { return x.id === targetLayoutId || x.name === targetLayoutId; });
  if (layout) {
    selectSeatingLayout(layout.id);
    showToast('แนะนำผังโต๊ะอัตโนมัติ: ' + layout.name, 'info');
  }
}

function toggleCardImage(layoutId, mode) {
  var layout = STATE.layouts.find(function(x) { return x.id === layoutId; });
  if (!layout) return;
  var img = document.getElementById('img-layout-' + layoutId);
  var btnDia = document.getElementById('btn-dia-' + layoutId);
  var btnPho = document.getElementById('btn-pho-' + layoutId);
  if (!img) return;
  if (mode === 'diagram') {
    img.src = layout.diagramUrl;
    if (btnDia) btnDia.classList.add('active');
    if (btnPho) btnPho.classList.remove('active');
  } else {
    img.src = layout.photoUrl;
    if (btnPho) btnPho.classList.add('active');
    if (btnDia) btnDia.classList.remove('active');
  }
}

function selectSeatingLayout(layoutId) {
  var layout = STATE.layouts.find(function(x) { return x.id === layoutId; });
  if (!layout) return;

  var input = document.getElementById('bkSeatingLayout');
  var activeCard = document.getElementById('layout-card-' + layoutId);
  var isCurrentlySelected = activeCard && activeCard.classList.contains('selected');

  // ล้างการเลือกเดิมทั้งหมดออก
  document.querySelectorAll('.layout-card').forEach(function(c) { c.classList.remove('selected'); });

  if (isCurrentlySelected) {
    // 🟢 หากคลิกซ้ำที่การ์ดเดิม ให้ยกเลิกการเลือกเป็น "-"
    if (input) input.value = '-';
  } else {
    // เลือกการ์ดใหม่
    if (input) input.value = layout.name;
    if (activeCard) activeCard.classList.add('selected');
  }
}

function openLayoutBigPreview(layoutId) {
  var layout = STATE.layouts.find(function(x) { return x.id === layoutId; });
  if (!layout) return;
  STATE.currentPreviewLayout = layout;
  document.getElementById('layoutPreviewTitle').innerHTML = '<i class="bi bi-grid-3x3-gap"></i> รูปแบบ: ' + escapeHtml(layout.name);
  document.getElementById('layoutPreviewDesc').textContent = layout.desc;
  switchPreviewMode('photo');
  openModal('layoutPreviewModal');
}

function switchPreviewMode(mode) {
  if (!STATE.currentPreviewLayout) return;
  var img = document.getElementById('layoutBigImage');
  var btnDia = document.getElementById('btnShowDiagram');
  var btnPho = document.getElementById('btnShowPhoto');
  if (!img) return;
  if (mode === 'diagram') {
    img.src = STATE.currentPreviewLayout.diagramUrl;
    if (btnDia) btnDia.className = 'btn btn-primary btn-sm';
    if (btnPho) btnPho.className = 'btn btn-outline btn-sm';
  } else {
    img.src = STATE.currentPreviewLayout.photoUrl;
    if (btnPho) btnPho.className = 'btn btn-primary btn-sm';
    if (btnDia) btnDia.className = 'btn btn-outline btn-sm';
  }
}

/* ==========================================================================
 * Booking Submission & Summary Confirmation
 * ======================================================================== */
function submitBookingForm(e) {
  e.preventDefault();
  var seatingVal = document.getElementById('bkSeatingLayout') ? document.getElementById('bkSeatingLayout').value : 'แบบชั้นเรียน (Classroom)';

  var payload = {
    bookerName: document.getElementById('bkName').value.trim(),
    department: document.getElementById('bkDept').value,
    phone: document.getElementById('bkPhone').value.trim(),
    userEmail: document.getElementById('bkEmail').value.trim(),
    roomId: document.getElementById('bkRoomId').value,
    date: document.getElementById('bkDate').value,
    startTime: document.getElementById('bkStart').value,
    endTime: document.getElementById('bkEnd').value,
    topic: document.getElementById('bkTopic').value.trim(),
    participants: Number(document.getElementById('bkParticipants').value),
    seatingLayout: seatingVal,
    meetingType: document.getElementById('bkMeetingType').value,
    equipment: document.getElementById('bkEquipment').value.trim(),
    detail: document.getElementById('bkDetail').value.trim()
  };

  if (timeToMinutes(payload.startTime) >= timeToMinutes(payload.endTime)) {
    Swal.fire({
      icon: 'warning',
      title: 'เวลาไม่ถูกต้อง',
      text: 'เวลาเริ่มต้นต้องน้อยกว่าเวลาสิ้นสุด',
      confirmButtonColor: '#0f4c81',
      confirmButtonText: 'ตกลง'
    });
    return;
  }

  showBookingSummaryConfirmation(payload);
}

function showBookingSummaryConfirmation(payload) {
  var room = STATE.rooms.find(function(r) { return r.RoomID === payload.roomId; }) || {};
  var roomName = room.RoomName || payload.roomId;
  var roomLocation = (room.Building ? room.Building : '') + (room.Floor ? ' ' + room.Floor : '');
  var thaiDate = formatDisplayDateThai(payload.date);

  var diffMin = timeToMinutes(payload.endTime) - timeToMinutes(payload.startTime);
  var durationText = (Math.floor(diffMin / 60) > 0 ? Math.floor(diffMin / 60) + ' ชม. ' : '') +
                     (diffMin % 60 > 0 ? (diffMin % 60) + ' นาที' : '');

  // 🟢 ตรวจสอบผังโต๊ะเก้าอี้: หากไม่ได้เลือก หรือเป็น '-' ให้แสดงเป็น '-'
  var hasLayout = payload.seatingLayout && payload.seatingLayout !== '-';
  var layoutDisplayHtml = hasLayout 
    ? '<td style="color:#0d9488; font-weight:700; padding:4px 0;"><i class="bi bi-grid-3x3-gap"></i> ' + escapeHtml(payload.seatingLayout) + '</td>'
    : '<td style="color:#64748b; padding:4px 0;">-</td>';

  var meetingTypeDisplay = (payload.meetingType && payload.meetingType !== '-') ? ' (' + escapeHtml(payload.meetingType) + ')' : '';

  var summaryHtml = [
    '<div style="text-align:left; font-size:14px; color:#1e293b; line-height:1.6;">',
      '<div style="background:#f0f9ff; border:1px solid #bae6fd; border-radius:12px; padding:12px 16px; margin-bottom:14px;">',
        '<div style="font-weight:700; color:#0f4c81; font-size:16px;">🏢 ' + escapeHtml(roomName) + '</div>',
        (roomLocation ? '<div style="font-size:12.5px; color:#64748b; margin-top:2px;"><i class="bi bi-geo-alt"></i> ' + escapeHtml(roomLocation) + '</div>' : ''),
        '<div style="font-size:13.5px; color:#0284c7; font-weight:600; margin-top:6px;">',
          '<i class="bi bi-calendar3"></i> ' + escapeHtml(thaiDate) + ' &bull; <i class="bi bi-clock"></i> ' + escapeHtml(payload.startTime) + ' - ' + escapeHtml(payload.endTime) + ' น. (' + durationText + ')',
        '</div>',
      '</div>',
      '<table style="width:100%; font-size:13.5px; border-collapse:collapse;">',
        '<tr><td style="color:#64748b; width:125px; padding:4px 0; vertical-align:top;">หัวข้อประชุม:</td><td style="font-weight:700; padding:4px 0;">' + escapeHtml(payload.topic) + '</td></tr>',
        '<tr><td style="color:#64748b; padding:4px 0; vertical-align:top;">ผู้ขอใช้ห้อง:</td><td style="padding:4px 0;">' + escapeHtml(payload.bookerName) + ' (' + escapeHtml(payload.department) + ')</td></tr>',
        '<tr><td style="color:#64748b; padding:4px 0; vertical-align:top;">เบอร์ติดต่อ:</td><td style="padding:4px 0;">' + escapeHtml(payload.phone) + '</td></tr>',
        '<tr><td style="color:#64748b; padding:4px 0; vertical-align:top;">ผู้เข้าร่วม:</td><td style="padding:4px 0;">' + payload.participants + ' คน' + meetingTypeDisplay + '</td></tr>',
        '<tr><td style="color:#64748b; padding:4px 0; vertical-align:top;">ผังโต๊ะเก้าอี้:</td>' + layoutDisplayHtml + '</tr>',
        (payload.equipment ? '<tr><td style="color:#64748b; padding:4px 0; vertical-align:top;">อุปกรณ์เพิ่ม:</td><td style="padding:4px 0;">' + escapeHtml(payload.equipment) + '</td></tr>' : ''),
        (payload.detail ? '<tr><td style="color:#64748b; padding:4px 0; vertical-align:top;">รายละเอียด:</td><td style="padding:4px 0;">' + escapeHtml(payload.detail) + '</td></tr>' : ''),
      '</table>',
      '<div style="margin-top:12px; font-size:12px; color:#94a3b8; text-align:center; border-top:1px dashed #e2e8f0; padding-top:8px;">',
        'กรุณาตรวจสอบข้อมูลให้ถูกต้องก่อนกดยืนยันการจอง',
      '</div>',
    '</div>'
  ].join('');

  Swal.fire({
    title: '📋 สรุปและยืนยันข้อมูลการจอง',
    html: summaryHtml,
    icon: 'info',
    showCancelButton: true,
    confirmButtonColor: '#0f4c81',
    cancelButtonColor: '#64748b',
    confirmButtonText: '<i class="bi bi-check2-circle"></i> ยืนยันการจองห้อง',
    cancelButtonText: '<i class="bi bi-pencil"></i> กลับไปแก้ไข',
    reverseButtons: true
  }).then(function(result) {
    if (result.isConfirmed) {
      executeBookingSubmit(payload);
    }
  });
}

function executeBookingSubmit(payload) {
  var btn = document.getElementById('btnSubmitBooking');
  if (btn) btn.disabled = true;
  setLoading(true, 'กำลังบันทึกการจองห้องประชุม...');

  callGas('createBooking', STATE.token, payload)
    .then(function(res) {
      if (!res.success && res.code === 'CONFLICT') {
        performLiveAvailabilityCheck();
        Swal.fire({
          icon: 'warning',
          title: 'เวลาทับซ้อนกัน',
          text: res.message,
          confirmButtonColor: '#0f4c81',
          confirmButtonText: 'เลือกช่วงเวลาใหม่'
        });
        return;
      }

      refreshBadgesImmediately();
      if (typeof loadCalendarEvents === 'function') {
        loadCalendarEvents();
      }

      document.getElementById('bookingForm').reset();
      if (document.getElementById('bkMeetingType')) {
        document.getElementById('bkMeetingType').value = '-';
      }
      if (document.getElementById('bkSeatingLayout')) {
        document.getElementById('bkSeatingLayout').value = '-';
      }
      document.querySelectorAll('.layout-card').forEach(function(c) { c.classList.remove('selected'); });

      var bkInput = document.getElementById('bkDate');
      var availInput = document.getElementById('availCheckDate');
      if (bkInput) {
        bkInput.value = payload.date;
        if (bkInput._flatpickr) {
          bkInput._flatpickr.setDate(payload.date, false);
          formatFlatpickrThaiYear_(bkInput._flatpickr);
        }
      }
      if (availInput) {
        availInput.value = payload.date;
        if (availInput._flatpickr) {
          availInput._flatpickr.setDate(payload.date, false);
          formatFlatpickrThaiYear_(availInput._flatpickr);
        }
      }

      if (STATE.user.authenticated) {
        document.getElementById('bkName').value = STATE.user.name || '';
        document.getElementById('bkEmail').value = STATE.user.email || '';
        if (STATE.user.department) document.getElementById('bkDept').value = STATE.user.department;
        if (STATE.user.phone) document.getElementById('bkPhone').value = STATE.user.phone;
      }

      handleDateSelectionChange(payload.date);
      renderBookingLayoutCards();

      Swal.fire({
        icon: 'success',
        title: 'จองห้องประชุมสำเร็จ!',
        html: 'รหัสการจอง: <strong>' + escapeHtml(res.data.booking.BookingID) + '</strong><br>' +
              '<small style="color:#64748b;">ระบบกำลังนำคุณไปยังหน้ารายการจองของฉัน...</small>',
        confirmButtonColor: '#0f4c81',
        confirmButtonText: '<i class="bi bi-journal-check"></i> ไปที่รายการจองของฉัน',
        timer: 2500,
        timerProgressBar: true
      }).then(function() {
        navigateTo('mybookings');
      });
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'บันทึกการจองไม่สำเร็จ', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() {
      if (btn) btn.disabled = false;
      setLoading(false);
    });
}

/* ==========================================================================
 * Rooms Directory, My Bookings, Search, Detail QR & PDF
 * ======================================================================== */
function renderRoomsDirectory() {
  var grid = document.getElementById('roomsDirectoryGrid');
  if (!grid) return;

  var html = '';
  STATE.rooms.forEach(function(r) {
    var img = r.ImageURL || 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=800';
    html += '<div style="background:#fff; border:1px solid var(--border); border-radius:12px; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 1px 3px 0 rgba(0,0,0,0.05);">' +
      '<div style="position:relative; height:200px; background:#e2e8f0; overflow:hidden;">' +
        '<img src="' + escapeHtml(img) + '" alt="' + escapeHtml(r.RoomName) + '" style="width:100%; height:100%; object-fit:cover;">' +
        '<span class="badge badge-approved" style="position:absolute; top:12px; right:12px; font-weight:700; box-shadow:0 2px 4px rgba(0,0,0,0.15);">' + r.Capacity + ' ที่นั่ง</span>' +
      '</div>' +
      '<div style="padding:18px; flex-grow:1; display:flex; flex-direction:column;">' +
        '<h3 style="font-size:18px; color:var(--primary); font-weight:700; margin-bottom:6px;">' + escapeHtml(r.RoomName) + '</h3>' +
        '<div style="font-size:13.5px; color:var(--muted); margin-bottom:10px;"><i class="bi bi-geo-alt"></i> ' + escapeHtml(r.Building) + ' ' + escapeHtml(r.Floor) + '</div>' +
        '<p style="font-size:13.5px; color:#475569; margin-bottom:12px; line-height:1.5;">' + escapeHtml(r.Description || 'ไม่มีรายละเอียดเพิ่มเติม') + '</p>' +
        '<div style="font-size:13px; color:var(--muted); margin-bottom:16px; background:#f8fafc; padding:10px; border-radius:8px; border:1px solid #f1f5f9;">' +
          '<div style="margin-bottom:4px;"><strong>อุปกรณ์:</strong> ' + escapeHtml(r.Equipment || '-') + '</div>' +
          '<div><strong>ผู้รับผิดชอบ:</strong> ' + escapeHtml(r.Responsible || '-') + '</div>' +
        '</div>' +
        '<button class="btn btn-primary btn-sm" style="margin-top:auto; width:100%; justify-content:center;" onclick="quickBookRoom(\'' + escapeHtml(r.RoomID) + '\')">' +
          '<i class="bi bi-calendar-plus"></i> จองห้องนี้' +
        '</button>' +
      '</div>' +
    '</div>';
  });
  grid.innerHTML = html;
}

function quickBookRoom(roomId) {
  if (!STATE.user.authenticated) {
    Swal.fire({
      icon: 'info',
      title: 'ต้องเข้าสู่ระบบก่อน',
      text: 'กรุณาเข้าสู่ระบบบุคลากรเพื่อทำการจองห้องประชุม',
      confirmButtonColor: '#0f4c81',
      confirmButtonText: 'เข้าสู่ระบบ'
    }).then(function() {
      openLoginModal();
    });
    return;
  }

  navigateTo('booking');
  setTimeout(function() { selectRoomFromAvail(roomId); }, 150);
}

function loadMyBookings() {
  var emailInput = document.getElementById('myBookingEmailInput').value.trim();
  var tbody = document.getElementById('myBookingsBody');
  if (!tbody) return;

  if (!STATE.user.authenticated && !emailInput) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:16px;">กรุณาเข้าสู่ระบบ หรือกรอกอีเมลเพื่อค้นหารายการจองของคุณ</td></tr>';
    return;
  }

  setLoading(true, 'กำลังโหลดรายการจอง...');
  callGas('searchBookings', STATE.token, { myOnly: true, userEmail: emailInput })
    .then(function(res) {
      var list = res.data || [];

      // นับเฉพาะรายการจองที่อยู่ในสถานะ "รออนุมัติ" เท่านั้น เพื่อแสดง Badge สีแดง
      var pendingCount = list.filter(function(x) {
        var st = x.EffectiveStatus || x.Status;
        return st === 'รออนุมัติ';
      }).length;
      updateMyBookingsBadge(pendingCount);

      checkBookerStatusUpdates(list);

      if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:16px;">ไม่พบรายการจอง</td></tr>';
        return;
      }

      var html = '';
      list.forEach(function(b) {
        var st = b.EffectiveStatus || b.Status;
        var canCancel = (STATE.user.authenticated && (st === 'รออนุมัติ' || st === 'อนุมัติ'));
        var cancelBtn = canCancel ? ('<button class="btn btn-danger btn-sm" onclick="cancelMyBooking(\'' + escapeHtml(b.BookingID) + '\')"><i class="bi bi-x-circle"></i> ยกเลิก</button>') : '';

        var thaiDate = formatDisplayDateThai(b.Date);
        var statusHint = '';
        if (st === 'รออนุมัติ') statusHint = '<br><small style="color:#d97706;"><i class="bi bi-hourglass-split"></i> กำลังรอผู้ดูแลตรวจสอบ</small>';
        else if (st === 'อนุมัติ') statusHint = '<br><small style="color:#16a34a;"><i class="bi bi-check-circle"></i> พร้อมใช้งานตามกำหนด</small>';
        else if (st === 'ไม่อนุมัติ') statusHint = '<br><small style="color:#dc2626;"><i class="bi bi-x-circle"></i> ไม่ได้รับการอนุมัติ</small>';

        html += '<tr>' +
          '<td><strong>' + escapeHtml(b.BookingID) + '</strong></td>' +
          '<td>' + escapeHtml(thaiDate) + '<br><small>' + escapeHtml(b.StartTime) + '–' + escapeHtml(b.EndTime) + ' น.</small></td>' +
          '<td>' + escapeHtml(b.RoomName) + '</td>' +
          '<td>' + escapeHtml(b.Topic) + '</td>' +
          '<td>' + statusBadge(st) + statusHint + '</td>' +
          '<td style="white-space:nowrap;">' +
          '<button class="btn btn-outline btn-sm" onclick="openBookingDetailModal(\'' + escapeHtml(b.BookingID) + '\')" title="ดูรายละเอียด & QR Code"><i class="bi bi-qr-code"></i></button> ' +
          cancelBtn +
          '</td>' +
          '</tr>';
      });
      tbody.innerHTML = html;
    })
    .catch(function(err) {
      showToast(err.message, 'error');
    })
    .finally(function() {
      setLoading(false);
    });
}

function cancelMyBooking(bookingId) {
  Swal.fire({
    title: 'ยกเลิกการจองห้องประชุม',
    text: 'รหัสการจอง: ' + bookingId,
    input: 'textarea',
    inputPlaceholder: 'กรุณาระบุเหตุผลในการขอยกเลิกห้องประชุม...',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: '<i class="bi bi-x-circle"></i> ยืนยันยกเลิกและแจ้งผู้ดูแล',
    cancelButtonText: 'ปิดหน้าต่าง',
    inputValidator: function(value) {
      if (!value || !value.trim()) {
        return 'กรุณาระบุเหตุผลในการยกเลิกเพื่อแจ้งให้ผู้ดูแลระบบทราบ';
      }
    }
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true, 'กำลังดำเนินการยกเลิกและแจ้งเตือนผู้ดูแล...');
      callGas('cancelBooking', STATE.token, { bookingId: bookingId, cancelReason: result.value.trim() })
        .then(function() {
          Swal.fire({
            icon: 'success',
            title: 'ยกเลิกการจองสำเร็จ',
            text: 'ระบบได้บันทึกการยกเลิกและส่งข้อความแจ้งผู้ดูแลระบบเรียบร้อยแล้ว',
            confirmButtonColor: '#0f4c81',
            timer: 2500,
            timerProgressBar: true
          });
          loadMyBookings();
          refreshBadgesImmediately();
        })
        .catch(function(err) {
          Swal.fire({ icon: 'error', title: 'ไม่สามารถยกเลิกได้', text: err.message, confirmButtonColor: '#0f4c81' });
        })
        .finally(function() { setLoading(false); });
    }
  });
}
/* ==========================================================================
 * Universal Pagination State & Controls Generator (หน้าละ 15 รายการ)
 * ======================================================================== */
var PAGE_SIZE_DEFAULT = 15;

var PAGINATION_STATE = {
  search: { page: 1, limit: PAGE_SIZE_DEFAULT, list: [] },
  approval: { page: 1, limit: PAGE_SIZE_DEFAULT, list: [] },
  adminApproval: { page: 1, limit: PAGE_SIZE_DEFAULT, list: [] },
  adminAllBookings: { page: 1, limit: PAGE_SIZE_DEFAULT, list: [] },
  adminUsers: { page: 1, limit: PAGE_SIZE_DEFAULT, list: [] },
  adminAudit: { page: 1, limit: PAGE_SIZE_DEFAULT, list: [] }
};

/**
 * ฟังก์ชันสร้างแถบปุ่มแบ่งหน้า (Pagination Bar) สไตล์ Civic Taste-Design
 */
function renderPaginationBar(containerId, stateKey, onPageChangeFnName) {
  var container = document.getElementById(containerId);
  if (!container) return;

  var st = PAGINATION_STATE[stateKey];
  if (!st || !st.list || st.list.length === 0) {
    container.innerHTML = '';
    return;
  }

  var totalItems = st.list.length;
  var totalPages = Math.ceil(totalItems / st.limit) || 1;
  var curPage = Math.max(1, Math.min(st.page, totalPages));
  st.page = curPage;

  var startItem = (curPage - 1) * st.limit + 1;
  var endItem = Math.min(curPage * st.limit, totalItems);

  // สร้างปุ่มตัวเลขหน้าแบบฉลาด (ไม่ให้ล้นจอ)
  var pageButtonsHtml = '';
  pageButtonsHtml += '<button type="button" class="pg-btn" ' + (curPage === 1 ? 'disabled' : '') + ' onclick="' + onPageChangeFnName + '(' + (curPage - 1) + ')" title="หน้าก่อนหน้า"><i class="bi bi-chevron-left"></i></button>';

  var pageRange = [];
  if (totalPages <= 7) {
    for (var i = 1; i <= totalPages; i++) pageRange.push(i);
  } else {
    pageRange.push(1);
    if (curPage > 3) pageRange.push('...');
    var startRange = Math.max(2, curPage - 1);
    var endRange = Math.min(totalPages - 1, curPage + 1);
    for (var j = startRange; j <= endRange; j++) pageRange.push(j);
    if (curPage < totalPages - 2) pageRange.push('...');
    pageRange.push(totalPages);
  }

  pageRange.forEach(function(p) {
    if (p === '...') {
      pageButtonsHtml += '<span class="pg-ellipsis">&hellip;</span>';
    } else {
      pageButtonsHtml += '<button type="button" class="pg-btn ' + (p === curPage ? 'active' : '') + '" onclick="' + onPageChangeFnName + '(' + p + ')">' + p + '</button>';
    }
  });

  pageButtonsHtml += '<button type="button" class="pg-btn" ' + (curPage === totalPages ? 'disabled' : '') + ' onclick="' + onPageChangeFnName + '(' + (curPage + 1) + ')" title="หน้าถัดไป"><i class="bi bi-chevron-right"></i></button>';

  container.innerHTML = 
    '<div class="pagination-info">' +
      'แสดง <strong>' + startItem + '</strong> - <strong>' + endItem + '</strong> จากทั้งหมด <strong>' + totalItems + '</strong> รายการ (หน้า ' + curPage + '/' + totalPages + ')' +
    '</div>' +
    '<div class="pagination-btns">' +
      pageButtonsHtml +
    '</div>';
}

function runBookingSearch() {
  setLoading(true, 'กำลังค้นหา...');
  var filters = {
    query: document.getElementById('searchQuery').value,
    roomId: document.getElementById('searchRoom').value,
    date: document.getElementById('searchDate').value,
    status: document.getElementById('searchStatus').value
  };

  callGas('searchBookings', STATE.token, filters)
    .then(function(res) {
      var list = res.data || [];
      PAGINATION_STATE.search.list = list;
      PAGINATION_STATE.search.page = 1;
      renderSearchTablePage(1);
    })
    .catch(function(err) { showToast(err.message, 'error'); })
    .finally(function() { setLoading(false); });
}

function renderSearchTablePage(targetPage) {
  PAGINATION_STATE.search.page = targetPage;
  var st = PAGINATION_STATE.search;
  var tbody = document.getElementById('searchResultBody');
  if (!tbody) return;

  if (!st.list || st.list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--muted); padding:20px;">ไม่พบข้อมูลที่ตรงกับเงื่อนไข</td></tr>';
    renderPaginationBar('searchPagination', 'search', 'renderSearchTablePage');
    return;
  }

  var startIndex = (targetPage - 1) * st.limit;
  var pageItems = st.list.slice(startIndex, startIndex + st.limit);

  var html = '';
  pageItems.forEach(function(b) {
    var thaiDate = formatDisplayDateThai(b.Date);
    html += '<tr>' +
      '<td><strong>' + escapeHtml(b.BookingID) + '</strong></td>' +
      '<td>' + escapeHtml(thaiDate) + '</td>' +
      '<td>' + escapeHtml(b.StartTime) + '–' + escapeHtml(b.EndTime) + '</td>' +
      '<td>' + escapeHtml(b.RoomName) + '</td>' +
      '<td>' + escapeHtml(b.Topic) + '</td>' +
      '<td>' + escapeHtml(b.BookerName) + '<br><small style="color:var(--muted);">' + escapeHtml(b.Department) + '</small></td>' +
      '<td>' + statusBadge(b.EffectiveStatus || b.Status) + '</td>' +
      '<td><button type="button" class="btn btn-outline btn-sm" onclick="openBookingDetailModal(\'' + escapeHtml(b.BookingID) + '\')" title="ดูรายละเอียด"><i class="bi bi-eye"></i></button></td>' +
      '</tr>';
  });
  tbody.innerHTML = html;

  renderPaginationBar('searchPagination', 'search', 'renderSearchTablePage');
}

function resetBookingSearch() {
  document.getElementById('searchQuery').value = '';
  document.getElementById('searchRoom').value = '';
  var sd = document.getElementById('searchDate');
  if (sd) {
    sd.value = '';
    if (sd._flatpickr) sd._flatpickr.clear();
  }
  document.getElementById('searchStatus').value = '';
  runBookingSearch();
}

function resetBookingSearch() {
  document.getElementById('searchQuery').value = '';
  document.getElementById('searchRoom').value = '';
  var sd = document.getElementById('searchDate');
  if (sd) {
    sd.value = '';
    if (sd._flatpickr) sd._flatpickr.clear();
  }
  document.getElementById('searchStatus').value = '';
  runBookingSearch();
}

/* ==========================================================================
 * Booking Detail Modal & Fallback Viewer (ป้องกันปัญหา Popup ไม่ขึ้น 100%)
 * ======================================================================== */
function openBookingDetailModal(bookingIdOrObj) {
  // 🟢 1. ซ่อน Tooltip ทันทีที่คลิก
  if (typeof hideCalendarHoverTooltip === 'function') {
    hideCalendarHoverTooltip();
  }

  if (!bookingIdOrObj) {
    showToast('ไม่พบข้อมูลการจอง', 'warning');
    return;
  }

  // 🟢 2. หากส่งข้อมูลมาเป็น Object ที่มีรายละเอียดอยู่แล้ว ให้เปิดหน้าต่างทันทีในเสี้ยววินาที!
  if (typeof bookingIdOrObj === 'object' && bookingIdOrObj !== null && bookingIdOrObj.BookingID) {
    renderAndDisplayBookingDetail_(bookingIdOrObj);
    return;
  }

  var cleanId = String(bookingIdOrObj).trim();

  // 3. ค้นหาจากแคชในหน่วยความจำหน้าเว็บ
  var localBooking = null;
  if (typeof windowAdminAllBookingsCache !== 'undefined' && Array.isArray(windowAdminAllBookingsCache)) {
    localBooking = windowAdminAllBookingsCache.find(function(x) { return String(x.BookingID).trim() === cleanId; });
  }
  if (!localBooking && typeof windowApprovalCache !== 'undefined' && Array.isArray(windowApprovalCache)) {
    localBooking = windowApprovalCache.find(function(x) { return String(x.BookingID).trim() === cleanId; });
  }
  if (!localBooking && typeof PAGINATION_STATE !== 'undefined') {
    ['adminAllBookings', 'search', 'approval', 'adminApproval'].forEach(function(key) {
      if (!localBooking && PAGINATION_STATE[key] && Array.isArray(PAGINATION_STATE[key].list)) {
        localBooking = PAGINATION_STATE[key].list.find(function(x) { return String(x.BookingID).trim() === cleanId; });
      }
    });
  }

  // หากพบในแคช ให้เปิดทันทีไม่ต้องรอ API
  if (localBooking) {
    renderAndDisplayBookingDetail_(localBooking);
    return;
  }

  // 4. กรณีไม่มีในแคช (เช่น เปิดจาก URL ตรง) จึงค่อยดึงจาก API
  setLoading(true, 'กำลังโหลดรายละเอียด...');

  // ตั้งเวลาตัดการโหลดอัตโนมัติหากเกิน 8 วินาที เพื่อไม่ให้หน้าจอค้าง
  var timeoutTimer = setTimeout(function() {
    setLoading(false);
  }, 8000);

  callGas('getBookingById', cleanId)
    .then(function(res) {
      clearTimeout(timeoutTimer);
      var b = null;
      if (res && res.data) {
        b = res.data.booking || (res.data.BookingID ? res.data : null);
      }
      if (!b && res && res.booking) {
        b = res.booking;
      }

      if (!b) {
        throw new Error((res && res.message) ? res.message : 'ไม่พบข้อมูลการจองรหัส: ' + cleanId);
      }

      renderAndDisplayBookingDetail_(b);
    })
    .catch(function(err) {
      clearTimeout(timeoutTimer);
      showToast(err.message || 'ไม่สามารถเปิดดูรายละเอียดได้', 'error');
    })
    .finally(function() {
      setLoading(false);
    });
}

function renderAndDisplayBookingDetail_(b) {
  var baseUrl = (STATE.settings && STATE.settings.FRONTEND_URL && STATE.settings.FRONTEND_URL.indexOf('http') === 0)
    ? STATE.settings.FRONTEND_URL.trim()
    : (window.location.origin + window.location.pathname);
  if (baseUrl.slice(-1) !== '/') baseUrl += '/';
  var qrUrl = baseUrl + '?page=detail&bookingId=' + encodeURIComponent(b.BookingID);

  var st = b.EffectiveStatus || b.Status || 'รออนุมัติ';
  var thaiDate = (typeof formatDisplayDateThai === 'function') ? formatDisplayDateThai(b.Date) : b.Date;

  var hasLayout = b.SeatingLayout && b.SeatingLayout !== '-' && b.SeatingLayout !== 'ไม่ระบุ';
  var layoutDisplay = hasLayout
    ? '<strong style="color:var(--teal);"><i class="bi bi-grid-3x3-gap"></i> ' + escapeHtml(b.SeatingLayout) + '</strong>'
    : '<span style="color:var(--muted);">-</span>';

  var meetingTypeDisplay = (b.MeetingType && b.MeetingType !== '-') ? ' (' + escapeHtml(b.MeetingType) + ')' : '';

  var cancelReasonMatch = String(b.Detail || '').match(/\[เหตุผลการยกเลิก:\s*(.*?)(?:\s*โดย|$|\])/);
  var cancelReason = b.CancelReason || (cancelReasonMatch ? cancelReasonMatch[1] : '');
  var cancelBoxHtml = '';
  if ((st === 'ยกเลิก' || st === 'ไม่อนุมัติ') && cancelReason) {
    cancelBoxHtml = 
      '<div style="margin-top:14px; padding:10px 14px; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; color:#991b1b; font-size:13px; line-height:1.5;">' +
        '<strong><i class="bi bi-exclamation-circle-fill"></i> เหตุผลการยกเลิก/ไม่อนุมัติ:</strong> ' + escapeHtml(cancelReason) +
      '</div>';
  }

  var approverRowHtml = '';
  if (st === 'อนุมัติ' && b.Approver) {
    approverRowHtml = 
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted); width:125px;">ผู้อนุมัติ</th>' +
      '<td style="padding:5px 0;"><span style="color:#15803d; font-weight:600;"><i class="bi bi-check-circle-fill"></i> ' + escapeHtml(b.Approver) + '</span>' +
      (b.ApprovalDate ? ' <small style="color:var(--muted); font-size:11.5px;">(' + escapeHtml(b.ApprovalDate) + ')</small>' : '') +
      '</td></tr>';
  }

  var contentHtml = 
    '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; padding-bottom:8px; border-bottom:1px solid var(--border);">' +
      '<div style="display:flex; align-items:center; gap:8px;">' +
        '<strong style="font-size:17px; color:var(--primary); font-variant-numeric:tabular-nums;">' + escapeHtml(b.BookingID) + '</strong>' +
        '<button type="button" class="btn btn-light btn-sm" style="padding:2px 8px; font-size:11px;" onclick="navigator.clipboard.writeText(\'' + escapeHtml(b.BookingID) + '\'); showToast(\'คัดลอกรหัสจองแล้ว\', \'success\');" title="คัดลอกรหัสจอง">' +
          '<i class="bi bi-clipboard"></i>' +
        '</button>' +
      '</div>' +
      statusBadge(st) +
    '</div>' +

    '<table style="font-size:13.5px; width:100%; border-collapse:collapse; line-height:1.6;">' +
      '<tr><th style="width:125px; text-align:left; padding:5px 0; color:var(--muted);">ห้องประชุม</th><td style="padding:5px 0; font-weight:700; color:var(--ink);">' + escapeHtml(b.RoomName) + '</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">หัวข้อประชุม</th><td style="padding:5px 0; font-weight:700; color:var(--primary);">' + escapeHtml(b.Topic) + '</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ผังโต๊ะเก้าอี้</th><td style="padding:5px 0;">' + layoutDisplay + '</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">วันที่ใช้งาน</th><td style="padding:5px 0; font-weight:600;">' + escapeHtml(thaiDate) + '</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ช่วงเวลา</th><td style="padding:5px 0; font-variant-numeric:tabular-nums;"><i class="bi bi-clock"></i> ' + escapeHtml(b.StartTime) + ' – ' + escapeHtml(b.EndTime) + ' น.</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ผู้ขอใช้ห้อง</th><td style="padding:5px 0;">' + escapeHtml(b.BookerName) + ' (' + escapeHtml(b.Department || '-') + ')</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">เบอร์ติดต่อ</th><td style="padding:5px 0; font-variant-numeric:tabular-nums;"><i class="bi bi-telephone"></i> ' + (b.Phone ? escapeHtml(b.Phone) : '-') + '</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">ผู้เข้าร่วม</th><td style="padding:5px 0;">' + escapeHtml(b.Participants) + ' คน' + meetingTypeDisplay + '</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">อุปกรณ์เพิ่ม</th><td style="padding:5px 0;">' + escapeHtml(b.Equipment || '-') + '</td></tr>' +
      '<tr><th style="text-align:left; padding:5px 0; color:var(--muted);">รายละเอียด</th><td style="padding:5px 0;">' + escapeHtml(b.Detail || '-') + '</td></tr>' +
      approverRowHtml +
    '</table>' +

    cancelBoxHtml +

    '<div style="margin-top:16px; text-align:center;">' +
      '<button type="button" class="btn btn-outline btn-sm" onclick="downloadBookingPdf(\'' + escapeHtml(b.BookingID) + '\')" style="font-weight:600;">' +
        '<i class="bi bi-file-earmark-pdf-fill" style="color:#dc2626;"></i> พิมพ์ / ดาวน์โหลดใบขอใช้ห้องประชุม (PDF)' +
      '</button>' +
    '</div>' +

    '<div class="qr-box" style="margin-top:14px; text-align:center;">' +
      '<div id="detailQrContainer" style="display:inline-block; padding:8px; background:#fff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.06);"></div><br>' +
      '<small style="margin-top:8px; color:var(--muted); font-size:12px;"><i class="bi bi-qr-code-scan"></i> สแกน QR Code เพื่อเปิดดูข้อมูลการจองนี้</small>' +
    '</div>';

  var modalEl = document.getElementById('detailModal');
  var modalBody = document.getElementById('detailModalBody');

  if (modalEl && modalBody) {
    modalBody.innerHTML = contentHtml;
    openModal('detailModal');

    // เรนเดอร์ QR Code อย่างปลอดภัย (ไม่ให้ขัดขวางการเปิดหน้าต่าง)
    setTimeout(function() {
      var qrContainer = document.getElementById('detailQrContainer');
      if (qrContainer && typeof QRCode !== 'undefined') {
        try {
          qrContainer.innerHTML = '';
          new QRCode(qrContainer, {
            text: qrUrl,
            width: 130,
            height: 130,
            colorDark: '#0f4c81',
            colorLight: '#ffffff'
          });
        } catch (qrErr) {
          console.warn('QRCode render error:', qrErr);
        }
      }
    }, 50);
  } else {
    // 🟢 4. ระบบสำรอง: หากไม่พบ #detailModal ในหน้า HTML ให้เปิดผ่าน SweetAlert2 ทันที!
    Swal.fire({
      title: '📋 รายละเอียดการจองห้องประชุม',
      html: '<div style="text-align:left; max-height:70vh; overflow-y:auto; padding-right:4px;">' + contentHtml + '</div>',
      width: '560px',
      showCloseButton: true,
      showConfirmButton: false
    });
  }
}

function downloadBookingPdf(bookingId) {
  setLoading(true, 'กำลังสร้างไฟล์เอกสาร PDF...');
  callGas('generateBookingPdf', STATE.token, bookingId)
    .then(function(res) {
      var link = document.createElement('a');
      link.href = res.data.base64;
      link.download = res.data.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('ดาวน์โหลดเอกสาร PDF สำเร็จ', 'success');
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'ไม่สามารถสร้าง PDF ได้', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() { setLoading(false); });
}

/* ==========================================================================
 * Calendar View: Horizontal Room Timeline + FullCalendar Toggle
 * ======================================================================== */
var CALENDAR_VIEW_MODE = 'timeline'; // 'timeline' | 'fullcalendar'
var TIMELINE_CURRENT_DATE = '';
var TIMELINE_PICKER_READY = false;

function hexToRgba_(hex, alpha) {
  var c = String(hex || '#0f4c81').replace('#', '').trim();
  if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
  if (!/^[0-9a-fA-F]{6}$/.test(c)) c = '0f4c81';
  var r = parseInt(c.substring(0, 2), 16);
  var g = parseInt(c.substring(2, 4), 16);
  var b = parseInt(c.substring(4, 6), 16);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
}

function formatFullThaiDate_(dateStr) {
  if (!dateStr) return '-';
  var p = String(dateStr).substring(0, 10).split('-');
  if (p.length !== 3) return dateStr;
  var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  var days = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  var months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  return 'วัน' + days[d.getDay()] + 'ที่ ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + (d.getFullYear() + 543);
}

function initTimelineDatePicker_() {
  if (!TIMELINE_CURRENT_DATE) TIMELINE_CURRENT_DATE = todayIso();
  var inp = document.getElementById('timelineDateInput');
  if (!inp) return;

  if (!TIMELINE_PICKER_READY) {
    inp.value = TIMELINE_CURRENT_DATE;
    if (typeof initModernThaiCalendar === 'function') {
      initModernThaiCalendar('timelineDateInput', function(selectedDate) {
        if (selectedDate) {
          TIMELINE_CURRENT_DATE = selectedDate;
          updateTimelineDateHeader_();
          loadRoomTimeline_();
        }
      }, true);
    }
    TIMELINE_PICKER_READY = true;
  } else {
    inp.value = TIMELINE_CURRENT_DATE;
    if (inp._flatpickr) {
      inp._flatpickr.setDate(TIMELINE_CURRENT_DATE, false);
      if (typeof formatFlatpickrThaiYear_ === 'function') {
        formatFlatpickrThaiYear_(inp._flatpickr);
      }
    }
  }
  updateTimelineDateHeader_();
}

function updateTimelineDateHeader_() {
  var lbl = document.getElementById('timelineFullDateLabel');
  if (lbl) lbl.textContent = formatFullThaiDate_(TIMELINE_CURRENT_DATE);
}

function shiftTimelineDate(deltaDays) {
  if (!TIMELINE_CURRENT_DATE) TIMELINE_CURRENT_DATE = todayIso();
  var p = TIMELINE_CURRENT_DATE.split('-');
  var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  d.setDate(d.getDate() + deltaDays);
  TIMELINE_CURRENT_DATE = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  initTimelineDatePicker_();
  loadRoomTimeline_();
}

function goTimelineToday() {
  TIMELINE_CURRENT_DATE = todayIso();
  initTimelineDatePicker_();
  loadRoomTimeline_();
}

function switchCalendarMode(mode) {
  CALENDAR_VIEW_MODE = (mode === 'fullcalendar') ? 'fullcalendar' : 'timeline';
  var tWrap = document.getElementById('timelineCalendarWrap');
  var fWrap = document.getElementById('fullCalendarWrap');
  var btnT = document.getElementById('btnCalModeTimeline');
  var btnF = document.getElementById('btnCalModeFull');

  if (tWrap) tWrap.style.display = (CALENDAR_VIEW_MODE === 'timeline') ? 'block' : 'none';
  if (fWrap) fWrap.style.display = (CALENDAR_VIEW_MODE === 'fullcalendar') ? 'block' : 'none';
  if (btnT) btnT.classList.toggle('active', CALENDAR_VIEW_MODE === 'timeline');
  if (btnF) btnF.classList.toggle('active', CALENDAR_VIEW_MODE === 'fullcalendar');

  loadCalendarEvents();
}

function loadCalendarEvents() {
  if (CALENDAR_VIEW_MODE === 'timeline') {
    initTimelineDatePicker_();
    loadRoomTimeline_();
  } else {
    loadFullCalendarView_();
  }
}

function assignTimelineLanes_(items) {
  var sorted = items.slice().sort(function(a, b) {
    return timeToMinutes(a.StartTime) - timeToMinutes(b.StartTime);
  });
  var laneEnds = [];
  sorted.forEach(function(ev) {
    var s = timeToMinutes(ev.StartTime);
    var e = timeToMinutes(ev.EndTime);
    var assigned = -1;
    for (var i = 0; i < laneEnds.length; i++) {
      if (s >= laneEnds[i]) {
        assigned = i;
        laneEnds[i] = e;
        break;
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length;
      laneEnds.push(e);
    }
    ev._lane = assigned;
  });
  return { items: sorted, laneCount: Math.max(1, laneEnds.length) };
}

function loadRoomTimeline_() {
  var grid = document.getElementById('roomTimelineGrid');
  if (!grid) return;

  var dateStr = TIMELINE_CURRENT_DATE || todayIso();
  var filterEl = document.getElementById('calendarRoomFilter');
  var filterRoomId = filterEl ? filterEl.value : '';

  grid.innerHTML = '<div style="padding: 28px; text-align: center; color: var(--primary); font-weight: 600;">' +
    '<span class="pulse-dots" aria-hidden="true"><span></span><span></span><span></span></span> กำลังโหลดตารางห้องประชุม...</div>';

  callGas('searchBookings', STATE.token, { date: dateStr, roomId: filterRoomId })
    .then(function(res) {
      var allBookings = (res.data || []).filter(function(b) {
        var st = String(b.EffectiveStatus || b.Status || '').trim();
        return st === 'รออนุมัติ' || st === 'อนุมัติ' || st === 'เสร็จสิ้น';
      });
      renderRoomTimelineGrid_(dateStr, filterRoomId, allBookings);
    })
    .catch(function(err) {
      grid.innerHTML = '<div style="padding: 24px; text-align: center; color: var(--danger);">ไม่สามารถโหลดข้อมูลได้: ' + escapeHtml(err.message) + '</div>';
    });
}

function renderRoomTimelineGrid_(dateStr, filterRoomId, bookings) {
  var grid = document.getElementById('roomTimelineGrid');
  if (!grid) return;

  var rooms = (STATE.rooms || []).filter(function(r) {
    return !filterRoomId || String(r.RoomID) === String(filterRoomId);
  });

  if (rooms.length === 0) {
    grid.innerHTML = '<div style="padding: 28px; text-align: center; color: var(--muted);">ไม่พบข้อมูลห้องประชุม</div>';
    return;
  }

  var openMin = timeToMinutes(extractCleanTime(STATE.settings.OPEN_HOUR, '08:00'));
  var closeMin = timeToMinutes(extractCleanTime(STATE.settings.CLOSE_HOUR, '17:00'));
  var startHour = Math.floor(openMin / 60);
  var endHour = Math.ceil(closeMin / 60);
  if (endHour <= startHour) { startHour = 8; endHour = 17; }

  var gridStartMin = startHour * 60;
  var gridEndMin = endHour * 60;
  var totalMins = gridEndMin - gridStartMin;

  var today = todayIso();
  var isToday = (dateStr === today);
  var isPastDate = (dateStr < today);
  var now = new Date();
  var nowMins = now.getHours() * 60 + now.getMinutes();
  var showNowLine = isToday && nowMins >= gridStartMin && nowMins <= gridEndMin;
  var nowLeftPct = showNowLine ? (((nowMins - gridStartMin) / totalMins) * 100) : 0;

  // แถวหัวตารางเวลา (ชั่วโมงละ 1 ช่อง)
  var headerHtml = '<div class="rt-row rt-row-header">' +
    '<div class="rt-room-col">ห้อง / เวลา</div>' +
    '<div class="rt-track-col">';
  for (var h = startHour; h < endHour; h++) {
    headerHtml += '<div class="rt-hour-head">' + ('0' + h).slice(-2) + ':00</div>';
  }
  if (showNowLine) {
    headerHtml += '<div class="rt-now-line" style="left:' + nowLeftPct.toFixed(3) + '%; top: auto; height: 10px;"><span class="rt-now-dot" style="top:-3px;"></span></div>';
  }
  headerHtml += '</div></div>';

  // แถวของแต่ละห้องประชุม
  var rowsHtml = '';
  rooms.forEach(function(r) {
    var rColor = r.Color || '#0f4c81';
    var roomBookings = bookings.filter(function(b) {
      return String(b.RoomID).trim() === String(r.RoomID).trim();
    });

    var laid = assignTimelineLanes_(roomBookings);
    var laneHeight = 62;
    var rowPad = 8;
    var rowHeight = Math.max(78, laid.laneCount * laneHeight + rowPad * 2);

    var metaParts = [r.Capacity + ' ที่นั่ง'];
    if (r.Floor) metaParts.push(r.Floor);
    else if (r.Building) metaParts.push(r.Building);

    rowsHtml += '<div class="rt-row" style="min-height:' + rowHeight + 'px;">' +
      '<div class="rt-room-col">' +
        '<div class="rt-room-name"><span class="rt-room-dot" style="background:' + escapeHtml(rColor) + ';"></span>' + escapeHtml(r.RoomName) + '</div>' +
        '<div class="rt-room-meta">' + escapeHtml(metaParts.join(' · ')) + '</div>' +
      '</div>' +
      '<div class="rt-track-col" style="height:' + rowHeight + 'px;">';

    // ช่องว่างคลิกจองได้ทีละ 30 นาที
    for (var m = gridStartMin; m < gridEndMin; m += 30) {
      var isHalf = (m % 60 === 0);
      var slotPast = isPastDate || (isToday && m <= nowMins);
      var slotTimeStr = minutesToTime(m);
      rowsHtml += '<div class="rt-slot' + (isHalf ? ' is-half' : '') + (slotPast ? ' is-past' : '') + '" ' +
        'title="' + (slotPast ? 'เลยเวลาจองแล้ว' : ('คลิกเพื่อจอง ' + escapeHtml(r.RoomName) + ' เวลา ' + slotTimeStr + ' น.')) + '" ' +
        'onclick="quickBookFromTimeline(\'' + escapeHtml(r.RoomID) + '\', \'' + escapeHtml(dateStr) + '\', ' + m + ')"></div>';
    }

    // แถบสีรายการจอง
    laid.items.forEach(function(b) {
      var bStart = timeToMinutes(b.StartTime);
      var bEnd = timeToMinutes(b.EndTime);
      if (bEnd <= gridStartMin || bStart >= gridEndMin) return;

      var clampS = Math.max(gridStartMin, bStart);
      var clampE = Math.min(gridEndMin, bEnd);
      var leftPct = ((clampS - gridStartMin) / totalMins) * 100;
      var widthPct = Math.max(2, ((clampE - clampS) / totalMins) * 100);
      var topPx = rowPad + b._lane * laneHeight;
      var heightPx = laneHeight - 6;

      var st = String(b.EffectiveStatus || b.Status || '').trim();
      var isPending = (st === 'รออนุมัติ');
      var bgTint = hexToRgba_(rColor, isPending ? 0.16 : 0.24);
      var borderCol = hexToRgba_(rColor, isPending ? 0.8 : 0.65);

      var tooltip = b.Topic + ' (' + b.StartTime + '-' + b.EndTime + ' น.) โดย ' + (b.BookerName || '-') +
        (b.Department ? ' (' + b.Department + ')' : '') + ' [' + st + ']';

      rowsHtml += '<div class="rt-event' + (isPending ? ' is-pending' : '') + '" ' +
        'style="left:calc(' + leftPct.toFixed(3) + '% + 2px); width:calc(' + widthPct.toFixed(3) + '% - 4px); ' +
        'top:' + topPx + 'px; height:' + heightPx + 'px; ' +
        'background-color:' + bgTint + '; border:1.5px solid ' + borderCol + '; border-left:4px solid ' + escapeHtml(rColor) + ';" ' +
        'title="' + escapeHtml(tooltip) + '" ' +
        'onclick="event.stopPropagation(); openBookingDetailModal(\'' + escapeHtml(b.BookingID) + '\')">' +
          '<div class="rt-ev-topic">' + escapeHtml(b.Topic) + '</div>' +
          '<div class="rt-ev-time">' + escapeHtml(b.StartTime) + '-' + escapeHtml(b.EndTime) + '</div>' +
          '<div class="rt-ev-booker">' + escapeHtml(b.BookerName || '') + '</div>' +
      '</div>';
    });

    // เส้นแดงแสดงเวลาปัจจุบัน
    if (showNowLine) {
      rowsHtml += '<div class="rt-now-line" style="left:' + nowLeftPct.toFixed(3) + '%;"></div>';
    }

    rowsHtml += '</div></div>';
  });

  grid.innerHTML = headerHtml + rowsHtml;
}

function quickBookFromTimeline(roomId, dateStr, startMin) {
  var today = todayIso();
  var now = new Date();
  var nowMins = now.getHours() * 60 + now.getMinutes();

  if (dateStr < today || (dateStr === today && startMin <= nowMins)) {
    showToast('ไม่สามารถจองช่วงเวลาที่ผ่านไปแล้วได้', 'warning');
    return;
  }

  if (!STATE.user || !STATE.user.authenticated) {
    Swal.fire({
      icon: 'info',
      title: 'ต้องเข้าสู่ระบบก่อน',
      text: 'กรุณาเข้าสู่ระบบบุคลากรเพื่อทำการจองห้องประชุม',
      confirmButtonColor: '#0f4c81',
      confirmButtonText: 'เข้าสู่ระบบ'
    }).then(function() {
      openLoginModal();
    });
    return;
  }

  var closeMin = timeToMinutes(extractCleanTime(STATE.settings.CLOSE_HOUR, '20:00'));
  var startStr = minutesToTime(startMin);
  var endStr = minutesToTime(Math.min(closeMin, startMin + 60));

  navigateTo('booking');
  setTimeout(function() {
    handleDateSelectionChange(dateStr);
    selectRoomFromAvail(roomId);
    var startEl = document.getElementById('bkStart');
    var endEl = document.getElementById('bkEnd');
    if (startEl) {
      ensureTimeOptionExists(startEl, startStr);
      startEl.value = startStr;
      rebuildEndTimeOptions();
    }
    if (endEl) {
      ensureTimeOptionExists(endEl, endStr);
      endEl.value = endStr;
    }
    document.querySelectorAll('.time-preset-btn').forEach(function(b) { b.classList.remove('active'); });
    updateDurationBadge();
    triggerAutoCheckAvailability();
    showToast('เลือกช่วงเวลา ' + startStr + ' - ' + endStr + ' น. แล้ว', 'info');
  }, 150);
}

function loadFullCalendarView_() {
  var filterEl = document.getElementById('calendarRoomFilter');
  var roomId = filterEl ? filterEl.value : '';
  var legendEl = document.getElementById('calendarLegend');

  if (legendEl && STATE.rooms) {
    legendEl.innerHTML = STATE.rooms.map(function(r) {
      return '<span class="legend-item"><span class="legend-dot" style="background:' + escapeHtml(r.Color || '#0f4c81') + '"></span>' + escapeHtml(r.RoomName) + '</span>';
    }).join('');
  }

  // ซิงค์สไตล์ปฏิทินที่เลือกไว้ (โมเดิร์น / จีน-ไทย)
  if (typeof syncCalendarStyleUI_ === 'function') {
    syncCalendarStyleUI_();
  }

  setLoading(true, 'กำลังโหลดตารางการใช้ห้องประชุม...');
  callGas('getCalendarBookings', roomId)
    .then(function(res) {
      var events = normalizeCalendarEvents_(res.data || []);
      var el = document.getElementById('fullCalendarEl');
      if (!el) return;

      if (STATE.calendarInstance) {
        STATE.calendarInstance.destroy();
        STATE.calendarInstance = null;
      }

      STATE.calendarInstance = new FullCalendar.Calendar(el, {
        locale: 'th',
        initialView: window.innerWidth < 640 ? 'listMonth' : 'dayGridMonth',
        height: 'auto',
        fixedWeekCount: false, // 🟢 ปรับให้แสดง 5 สัปดาห์ตามจริง (ไม่บังคับ 6 แถว)
        dayMaxEvents: 3,
        displayEventTime: false,
        slotMinTime: '06:00:00',
        slotMaxTime: '18:00:00',
        scrollTime: '08:00:00',
        noEventsText: 'ไม่มีรายการจองห้องประชุมในช่วงเวลานี้',
        buttonIcons: {
          prev: 'chevron-left',
          next: 'chevron-right'
        },
        headerToolbar: {
          left: 'prev,next today',
          center: 'title',
          right: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth'
        },
        buttonText: {
          today: 'วันนี้',
          month: 'เดือน',
          week: 'สัปดาห์',
          day: 'วัน',
          listMonth: 'รายการ',
          moreText: 'เพิ่มเติม'
        },
        events: events,

        // 🟢 4 ตัวเลือกสำคัญที่ทำให้สไตล์จีน-ไทยเรนเดอร์ลงในตาราง:
        dayHeaderContent: typeof getThaiChineseHeaderContent_ === 'function' ? getThaiChineseHeaderContent_ : undefined,
        dayCellClassNames: typeof getThaiChineseDayCellClass_ === 'function' ? getThaiChineseDayCellClass_ : undefined,
        dayCellContent: typeof getThaiChineseDayCellContent_ === 'function' ? getThaiChineseDayCellContent_ : undefined,
        datesSet: function(info) {
          if (typeof updateThaiChineseToolbarTitle_ === 'function') {
            updateThaiChineseToolbarTitle_(el, info);
          }
        },

        eventContent: function(arg) {
          if (arg.view.type === 'listMonth') {
            var p = arg.event.extendedProps || {};
            return {
              html:
                '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; width:100%;">' +
                  '<div>' +
                    '<div style="font-weight:700; color:#0f4c81; font-size:14px;">' + escapeHtml(arg.event.title) + '</div>' +
                    '<div style="font-size:12.5px; color:#64748b; margin-top:2px;">' +
                      '<i class="bi bi-person"></i> ' + escapeHtml(p.BookerName || '-') +
                      (p.Department ? ' (' + escapeHtml(p.Department) + ')' : '') +
                      ' &bull; <i class="bi bi-people"></i> ' + escapeHtml(p.Participants || 0) + ' คน' +
                    '</div>' +
                  '</div>' +
                  '<div>' + statusBadge(p.Status || '') + '</div>' +
                '</div>'
            };
          }
          return renderModernCalendarEventChip_(arg);
        },
        eventMouseEnter: showCalendarHoverTooltip,
        eventMouseLeave: hideCalendarHoverTooltip,
        eventClick: function(info) {
          if (typeof hideCalendarHoverTooltip === 'function') {
            hideCalendarHoverTooltip();
          }
          var p = info.event.extendedProps;
          if (p && p.BookingID) {
            openBookingDetailModal(p.BookingID);
          }
        }
      });

      STATE.calendarInstance.render();

      setTimeout(function() {
        if (STATE.calendarInstance) {
          STATE.calendarInstance.updateSize();
        }
      }, 120);
    })
    .catch(function(err) {
      showToast(err.message, 'error');
    })
    .finally(function() {
      setLoading(false);
    });
}
/* ==========================================================================
 * Authentication, Google Identity Services (GIS) & Profile Management
 * ======================================================================== */
function openLoginModal() {
  openModal('loginModal');
}

function switchAuthTab(mode) {
  var tabL = document.getElementById('authTabLogin');
  var tabR = document.getElementById('authTabRegister');
  var formL = document.getElementById('loginForm');
  var formR = document.getElementById('registerForm');
  var remBox = document.getElementById('loginRememberBox');
  if (tabL) tabL.classList.toggle('active', mode === 'login');
  if (tabR) tabR.classList.toggle('active', mode === 'register');
  if (formL) formL.style.display = (mode === 'login') ? 'block' : 'none';
  if (formR) formR.style.display = (mode === 'register') ? 'block' : 'none';
  if (remBox) remBox.style.display = (mode === 'login') ? 'block' : 'none';
}

function updateAuthUI() {
  var headerBox = document.getElementById('headerUserBox');
  var authBtn = document.getElementById('authActionBtn');
  var adminNav = document.getElementById('navAdminBtn');
  var sidebarBox = document.getElementById('sidebarUserBox');

  if (STATE.user && STATE.user.authenticated) {
    if (headerBox) headerBox.style.display = 'flex';
    if (authBtn) authBtn.style.display = 'none';

    var initialLetter = (STATE.user.name || 'U').charAt(0).toUpperCase();
    var avHead = document.getElementById('headerUserAvatar');
    if (avHead) avHead.textContent = initialLetter;

    var uName = document.getElementById('headerUserName');
    if (uName) uName.textContent = STATE.user.name;

    var uDept = document.getElementById('headerUserDept');
    if (uDept) uDept.textContent = STATE.user.department || 'บุคลากร';

    var uRole = document.getElementById('headerUserRole');
    if (uRole) {
      uRole.textContent = STATE.user.role;
      uRole.className = 'role-badge ' + (STATE.user.role || 'User');
    }

    if (sidebarBox) {
      sidebarBox.style.display = 'flex';
      var avSide = document.getElementById('sidebarUserAvatar');
      if (avSide) avSide.textContent = initialLetter;
      var sName = document.getElementById('sidebarUserName');
      if (sName) sName.textContent = STATE.user.name;
      var sDept = document.getElementById('sidebarUserDept');
      if (sDept) sDept.textContent = STATE.user.department || STATE.user.role;
    }

    var canAdmin = (['Admin', 'Approver'].indexOf(STATE.user.role) !== -1);
    if (adminNav) adminNav.style.display = canAdmin ? 'flex' : 'none';

    document.querySelectorAll('#navApprovalBtn').forEach(function(el) {
      el.style.display = canAdmin ? 'flex' : 'none';
    });

    document.querySelectorAll('.auth-required-nav, .auth-required-mobile').forEach(function(el) {
      el.style.display = (el.tagName === 'BUTTON' ? 'flex' : 'block');
    });

    var bkN = document.getElementById('bkName');
    if (bkN) bkN.value = STATE.user.name || '';
    var bkE = document.getElementById('bkEmail');
    if (bkE) bkE.value = STATE.user.email || '';
    var bkD = document.getElementById('bkDept');
    if (bkD && STATE.user.department) bkD.value = STATE.user.department;
    var bkP = document.getElementById('bkPhone');
    if (bkP) bkP.value = STATE.user.phone || '';

    var myEmailInp = document.getElementById('myBookingEmailInput');
    if (myEmailInp) myEmailInp.value = STATE.user.email || '';

  } else {
    if (headerBox) headerBox.style.display = 'none';
    if (sidebarBox) sidebarBox.style.display = 'none';
    if (adminNav) adminNav.style.display = 'none';
    document.querySelectorAll('#navApprovalBtn').forEach(function(el) { el.style.display = 'none'; });
    document.querySelectorAll('.auth-required-nav, .auth-required-mobile').forEach(function(el) { el.style.display = 'none'; });
    if (authBtn) authBtn.style.display = 'inline-flex';
  }
}

function submitLogin(e) {
  e.preventDefault();
  setLoading(true, 'กำลังตรวจสอบสิทธิ์...');
  var email = document.getElementById('loginEmail').value.trim();
  var pass = document.getElementById('loginPass').value.trim();
  var rememberEl = document.getElementById('rememberLoginCheck');
  var rememberMe = rememberEl ? Boolean(rememberEl.checked) : true;

  var btn = document.getElementById('btnLoginSubmit');
  if (btn) btn.disabled = true;

  callGas('loginWithCredentials', email, pass, rememberMe)
    .then(function(res) {
      saveAuthToken(res.data.token, rememberMe);

      STATE.user = res.data.user;
      closeModal('loginModal');
      document.getElementById('loginForm').reset();
      updateAuthUI();
      startNotificationPolling();

      Swal.fire({
        icon: 'success',
        title: 'เข้าสู่ระบบสำเร็จ!',
        text: 'ยินดีต้อนรับ ' + STATE.user.name + ' (' + STATE.user.role + ')',
        confirmButtonColor: '#0f4c81',
        timer: 2200,
        timerProgressBar: true
      });

      if (document.getElementById('view-dashboard').classList.contains('active')) {
        loadDashboard();
      }
    })
    .catch(function(err) {
      var isPending = (err.message && (err.message.indexOf('รอผู้ดูแลระบบ') !== -1 || err.message.indexOf('รออนุมัติ') !== -1));
      if (isPending) {
        Swal.fire({
          icon: 'info',
          title: 'อยู่ระหว่างรอการอนุมัติบัญชี',
          text: err.message,
          confirmButtonColor: '#0f4c81',
          confirmButtonText: 'รับทราบ'
        });
      } else {
        Swal.fire({ icon: 'error', title: 'เข้าสู่ระบบไม่สำเร็จ', text: err.message, confirmButtonColor: '#0f4c81' });
      }
    })
    .finally(function() {
      if (btn) btn.disabled = false;
      setLoading(false);
    });
}

function submitRegister(e) {
  e.preventDefault();
  setLoading(true, 'กำลังลงทะเบียนบัญชี...');
  var payload = {
    name: document.getElementById('regName').value.trim(),
    department: document.getElementById('regDept').value,
    phone: document.getElementById('regPhone').value.trim(),
    email: document.getElementById('regEmail').value.trim(),
    passcode: document.getElementById('regPass').value.trim()
  };

  var btn = document.getElementById('btnRegSubmit');
  if (btn) btn.disabled = true;

  callGas('registerStaffAccount', payload)
    .then(function(res) {
      closeModal('loginModal');
      document.getElementById('registerForm').reset();
      Swal.fire({ icon: 'success', title: 'ลงทะเบียนสำเร็จ!', text: res.message, confirmButtonColor: '#0f4c81', confirmButtonText: 'ตกลง' });
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'ลงทะเบียนไม่สำเร็จ', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() {
      if (btn) btn.disabled = false;
      setLoading(false);
    });
}

function handleLogout() {
  Swal.fire({
    title: 'ต้องการออกจากระบบหรือไม่?',
    text: 'คุณสามารถเข้าสู่ระบบใหม่ได้ตลอดเวลา',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: '<i class="bi bi-box-arrow-right"></i> ออกจากระบบ',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true, 'กำลังออกจากระบบ...');
      callGas('logoutSession', STATE.token)
        .catch(function() {})
        .finally(function() {
          saveAuthToken('', false); // ล้างทั้ง sessionStorage และ localStorage
          STATE.user = { authenticated: false, role: 'Guest', email: '', name: '', department: '', phone: '', googleLinked: false };
          stopNotificationPolling();
          updateAuthUI();
          closeModal('profileModal');
          setLoading(false);
          showToast('ออกจากระบบเรียบร้อยแล้ว', 'info');
          navigateTo('dashboard');
        });
    }
  });
}

function initGoogleIdentityServices() {
  if (typeof google === 'undefined' || !google.accounts || !GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.indexOf('apps.googleusercontent.com') === -1) {
    return;
  }
  try {
    google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: handleGoogleSignInCallback,
      auto_select: false,
      cancel_on_tap_outside: true
    });
    var btnContainer = document.getElementById('googleSignInBtn');
    if (btnContainer) {
      google.accounts.id.renderButton(btnContainer, {
        theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', logo_alignment: 'left', width: 300, locale: 'th'
      });
    }
  } catch (err) {}
}

function handleGoogleSignInCallback(response) {
  if (!response || !response.credential) {
    showToast('ไม่ได้รับข้อมูลการยืนยันตัวตนจาก Google', 'error');
    return;
  }

  // กรณีผู้ใช้ล็อกอินอยู่แล้ว (กดผูกบัญชีจากหน้าโปรไฟล์)
  if (STATE.user && STATE.user.authenticated) {
    setLoading(true, 'กำลังผูกบัญชีเข้ากับ Google...');
    callGas('toggleGoogleBinding', STATE.token, { idToken: response.credential, actionType: 'link' })
      .then(function(res) {
        STATE.user.googleLinked = true;
        openProfileModal();
        Swal.fire({ icon: 'success', title: 'ผูกบัญชีสำเร็จ!', text: res.message, confirmButtonColor: '#0f4c81', timer: 2000 });
      })
      .catch(function(err) {
        Swal.fire({ icon: 'error', title: 'ไม่สามารถผูกบัญชีได้', text: err.message, confirmButtonColor: '#0f4c81' });
      })
      .finally(function() { setLoading(false); });
    return;
  }

  // กรณีเข้าสู่ระบบใหม่ด้วย Google
  var rememberEl = document.getElementById('rememberLoginCheck');
  var rememberMe = rememberEl ? Boolean(rememberEl.checked) : true;

  setLoading(true, 'กำลังตรวจสอบบัญชี Google...');
  callGas('loginWithGoogle', { idToken: response.credential, rememberMe: rememberMe })
    .then(function(res) {
      saveAuthToken(res.data.token, rememberMe);

      STATE.user = res.data.user;
      closeModal('loginModal');
      updateAuthUI();
      startNotificationPolling();

      Swal.fire({
        icon: 'success',
        title: 'เข้าสู่ระบบสำเร็จ!',
        text: 'ยินดีต้อนรับ ' + STATE.user.name,
        confirmButtonColor: '#0f4c81',
        timer: 2000,
        timerProgressBar: true
      });

      if (document.getElementById('view-dashboard').classList.contains('active')) {
        loadDashboard();
      }
    })
    .catch(function(err) {
      var isPending = (err.message && (err.message.indexOf('รอผู้ดูแลระบบ') !== -1 || err.message.indexOf('รออนุมัติ') !== -1));
      if (isPending) {
        Swal.fire({
          icon: 'info',
          title: 'อยู่ระหว่างรอการอนุมัติบัญชี',
          text: 'บัญชีของคุณลงทะเบียนเรียบร้อยแล้ว ขณะนี้อยู่ระหว่างรอผู้ดูแลระบบ (Admin) ตรวจสอบและอนุมัติการใช้งาน',
          confirmButtonColor: '#0f4c81',
          confirmButtonText: 'รับทราบ'
        });
      } else {
        Swal.fire({ icon: 'error', title: 'เข้าสู่ระบบไม่สำเร็จ', text: err.message, confirmButtonColor: '#0f4c81' });
      }
    })
    .finally(function() { setLoading(false); });
}

function openProfileModal() {
  if (!STATE.user || !STATE.user.authenticated) {
    openLoginModal();
    return;
  }
  document.getElementById('profEmail').value = STATE.user.email || '';
  document.getElementById('profName').value = STATE.user.name || '';
  document.getElementById('profPhone').value = STATE.user.phone || '';
  document.getElementById('profPass').value = '';

  var deptSel = document.getElementById('profDept');
  if (deptSel && STATE.departments) {
    var deptHtml = '<option value="">-- เลือกกอง/สำนัก --</option>';
    STATE.departments.forEach(function(d) {
      var sel = (d === STATE.user.department) ? 'selected' : '';
      deptHtml += '<option value="' + escapeHtml(d) + '" ' + sel + '>' + escapeHtml(d) + '</option>';
    });
    deptSel.innerHTML = deptHtml;
  }

  var gBadge = document.getElementById('profGoogleBadge');
  var gAction = document.getElementById('profGoogleActionWrap');
  if (gBadge && gAction) {
    var isLinked = Boolean(STATE.user.googleLinked);
    gBadge.className = 'badge ' + (isLinked ? 'badge-approved' : 'badge-cancelled');
    gBadge.textContent = isLinked ? 'ผูกแล้ว' : 'ยังไม่ผูก';

    if (isLinked) {
      gAction.innerHTML =
        '<div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">' +
          '<small style="color:#16a34a;"><i class="bi bi-check-circle-fill"></i> ผูกกับบัญชี Google เรียบร้อยแล้ว</small>' +
          '<button type="button" class="btn btn-outline btn-sm" onclick="unlinkGoogleClick()" style="color:#dc2626; border-color:#fca5a5; padding:4px 10px;">' +
            '<i class="bi bi-x-circle"></i> ยกเลิกการผูก' +
          '</button>' +
        '</div>';
    } else {
      gAction.innerHTML =
        '<div><small style="color:var(--muted); display:block; margin-bottom:6px;">ผูกบัญชี Google เพื่อใช้เข้าสู่ระบบในครั้งถัดไปได้ทันที</small><div id="googleLinkBtnWrap"></div></div>';
      if (typeof google !== 'undefined' && google.accounts && GOOGLE_CLIENT_ID && GOOGLE_CLIENT_ID.indexOf('apps.googleusercontent.com') !== -1) {
        try {
          google.accounts.id.renderButton(document.getElementById('googleLinkBtnWrap'), {
            theme: 'outline', size: 'medium', text: 'continue_with', shape: 'pill', locale: 'th'
          });
        } catch (e) {}
      }
    }
  }
  openModal('profileModal');
}

function submitProfileUpdate(e) {
  e.preventDefault();
  setLoading(true, 'กำลังบันทึกข้อมูลโปรไฟล์...');
  var payload = {
    name: document.getElementById('profName').value.trim(),
    department: document.getElementById('profDept').value,
    phone: document.getElementById('profPhone').value.trim(),
    passcode: document.getElementById('profPass').value.trim()
  };

  callGas('updateUserProfile', STATE.token, payload)
    .then(function(res) {
      STATE.user.name = res.data.name;
      STATE.user.department = res.data.department;
      STATE.user.phone = res.data.phone;
      updateAuthUI();
      closeModal('profileModal');
      Swal.fire({ icon: 'success', title: 'บันทึกโปรไฟล์สำเร็จ!', text: 'อัปเดตเบอร์โทรศัพท์และหน่วยงานเรียบร้อยแล้ว', confirmButtonColor: '#0f4c81' });
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'ไม่สามารถบันทึกได้', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() { setLoading(false); });
}

function unlinkGoogleClick() {
  Swal.fire({
    title: 'ยกเลิกการผูกบัญชี Google?',
    text: 'หลังจากยกเลิกแล้ว คุณจะต้องเข้าสู่ระบบด้วยอีเมลและรหัสผ่าน/PIN แทน',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันยกเลิกการผูก',
    cancelButtonText: 'ปิด'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true, 'กำลังยกเลิกการผูกบัญชี...');
      callGas('toggleGoogleBinding', STATE.token, { actionType: 'unlink' })
        .then(function(res) {
          STATE.user.googleLinked = false;
          openProfileModal();
          Swal.fire({ icon: 'success', title: 'ยกเลิกการผูกสำเร็จ', text: res.message, confirmButtonColor: '#0f4c81', timer: 2000 });
        })
        .catch(function(err) {
          Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message, confirmButtonColor: '#0f4c81' });
        })
        .finally(function() { setLoading(false); });
    }
  });
}

/* ==========================================================================
 * Dashboard, Charts & Quick Dashboard Approval
 * ======================================================================== */
/* ==========================================================================
 * Dashboard View (ภาพรวมวันนี้ + Live Room Status + Upcoming Meetings)
 * ======================================================================== */
function loadDashboard() {
  var today = todayIso();

  // 1. อัปเดตข้อความวันที่ภาษาไทยเต็ม
  var dateLabel = document.getElementById('dashTodayDateLabel');
  if (dateLabel) {
    dateLabel.textContent = (typeof formatFullThaiDate_ === 'function')
      ? formatFullThaiDate_(today)
      : formatDisplayDateThai(today);
  }

  // 🟢 โหลดปฏิทินการใช้ห้องประชุม & ตรวจสอบห้องว่างด้านบนสุดของ Dashboard
  loadDashboardCalendar_();

  // 2. ดึงข้อมูล Dashboard ปกติ (KPI สะสม & Charts)
  callGas('getDashboardData', STATE.token)
    .then(function(res) {
      var kpis = res.data.kpis;
      var charts = res.data.charts;
      var recentPending = res.data.recentPending || [];

      // อัปเดตตัวแปรสถิติสะสมเดิม (รักษาการทำงาน)
      var elTotalRooms = document.getElementById('kpiTotalRooms'); if (elTotalRooms) elTotalRooms.textContent = kpis.totalRooms;
      var elAvailToday = document.getElementById('kpiAvailToday'); if (elAvailToday) elAvailToday.textContent = kpis.availableRoomsToday;
      var elBookedToday = document.getElementById('kpiBookedToday'); if (elBookedToday) elBookedToday.textContent = kpis.bookedRoomsToday;
      var elPending = document.getElementById('kpiPending'); if (elPending) elPending.textContent = kpis.pendingCount;

      var elTotalB = document.getElementById('kpiTotalBookings'); if (elTotalB) elTotalB.textContent = kpis.totalBookings;
      var elAppr = document.getElementById('kpiApproved'); if (elAppr) elAppr.textContent = kpis.approvedCount;
      var elCanc = document.getElementById('kpiCancelled'); if (elCanc) elCanc.textContent = kpis.cancelledCount;
      var elMostRoom = document.getElementById('kpiMostUsed'); if (elMostRoom) elMostRoom.textContent = kpis.mostUsedRoom;
      var elMostSub = document.getElementById('kpiMostUsedSub'); if (elMostSub) elMostSub.textContent = (kpis.mostUsedCount > 0) ? ('ใช้งาน ' + kpis.mostUsedCount + ' ครั้ง') : '';

      // อัปเดตการ์ด "รออนุมัติ (7 วัน)" ด้านบน
      var elDashPending = document.getElementById('dashPendingCount');
      if (elDashPending) elDashPending.textContent = kpis.pendingCount;

      updatePendingBadgeCount(kpis.pendingCount);

      // เรนเดอร์กราฟ
      renderBarChart('chartByRoom', charts.byRoom.labels, charts.byRoom.values, 'จำนวนครั้งที่ใช้งาน', '#0284c7');
      renderLineChart('chartByMonth', charts.byMonth.labels, charts.byMonth.values);
      renderDoughnutChart('chartByStatus', charts.byStatus.labels, charts.byStatus.values);
      if (charts.byDepartment) {
        renderHorizontalBarChart('chartByDepartment', charts.byDepartment.labels, charts.byDepartment.values, 'จำนวนการจอง', '#0d9488');
      }

      // ตารางรายการจองรออนุมัติด่วน (Admin/Approver)
      var pendingCardContainer = document.getElementById('dashPendingCardContainer');
      var isPrivileged = STATE.user.authenticated && ['Admin', 'Approver'].indexOf(STATE.user.role) !== -1;
      if (pendingCardContainer) pendingCardContainer.style.display = isPrivileged ? 'block' : 'none';

      if (isPrivileged) {
        var tbody = document.getElementById('dashPendingBody');
        if (tbody) {
          if (recentPending.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--muted); padding:16px;">ไม่มีรายการรออนุมัติในขณะนี้</td></tr>';
          } else {
            var html = '';
            recentPending.forEach(function(b) {
              html += '<tr>' +
                '<td><strong>' + escapeHtml(b.BookingID) + '</strong></td>' +
                '<td>' + formatDisplayDateThai(b.Date) + '<br><small>' + escapeHtml(b.StartTime) + '–' + escapeHtml(b.EndTime) + '</small></td>' +
                '<td>' + escapeHtml(b.RoomName) + '</td>' +
                '<td>' + escapeHtml(b.Topic) + '</td>' +
                '<td>' + escapeHtml(b.BookerName) + '<br><small>' + escapeHtml(b.Department) + '</small></td>' +
                '<td>' + statusBadge(b.Status) + '</td>' +
                '<td style="white-space:nowrap;">' +
                  '<button type="button" class="btn btn-success btn-sm" onclick="approveFromDashboard(\'' + escapeHtml(b.BookingID) + '\')" title="อนุมัติ"><i class="bi bi-check-lg"></i></button> ' +
                  '<button type="button" class="btn btn-danger btn-sm" onclick="rejectFromDashboard(\'' + escapeHtml(b.BookingID) + '\')" title="ไม่อนุมัติ"><i class="bi bi-x-lg"></i></button> ' +
                  '<button type="button" class="btn btn-outline btn-sm" onclick="openBookingDetailModal(\'' + escapeHtml(b.BookingID) + '\')" title="ดูรายละเอียด"><i class="bi bi-eye"></i></button>' +
                '</td></tr>';
            });
            tbody.innerHTML = html;
          }
        }
      }
    })
    .catch(function(err) {
      showToast(err.message, 'error');
    });

  // 3. ดึงสถานะสดของห้องวันนี้ (Kiosk Status) เพื่ออัปเดต 2 การ์ดสดใหม่
  loadTodayLiveDashboardSection_();
}
/* ==========================================================================
 * Calendar Event Hover Tooltip Controller
 * ======================================================================== */
var CURRENT_HOVERED_BOOKING = null; // ตัวแปรเก็บข้อมูลการจองที่กำลังชี้อยู่

function showCalendarHoverTooltip(info) {
  var tip = document.getElementById('calendarHoverTooltip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'calendarHoverTooltip';
    tip.className = 'cal-hover-tooltip';
    // 🟢 คลิกที่กล่อง Tooltip เพื่อเปิดดูรายละเอียดทันที
    tip.onclick = function() {
      if (CURRENT_HOVERED_BOOKING) {
        hideCalendarHoverTooltip();
        openBookingDetailModal(CURRENT_HOVERED_BOOKING);
      }
    };
    document.body.appendChild(tip);
  }

  var ev = info.event;
  var p = ev.extendedProps || {};

  // เก็บข้อมูลไว้เปิดใช้งานทันทีเมื่อคลิก
  CURRENT_HOVERED_BOOKING = Object.assign({
    BookingID: p.BookingID || ev.id,
    Topic: p.Topic || ev.title,
    RoomName: p.RoomName,
    Date: p.Date,
    StartTime: p.StartTime,
    EndTime: p.EndTime,
    BookerName: p.BookerName,
    Department: p.Department,
    Status: p.Status || p.EffectiveStatus,
    Participants: p.Participants,
    MeetingType: p.MeetingType,
    Detail: p.Detail,
    Equipment: p.Equipment,
    Phone: p.Phone,
    SeatingLayout: p.SeatingLayout,
    Approver: p.Approver,
    ApprovalDate: p.ApprovalDate
  }, p);

  var rawTopic = p.Topic || ev.title || 'การประชุม';
  var cleanTopic = rawTopic.replace(/^\d{1,2}:\d{2}\s*(น\.)?\s*(-|–)?\s*(\d{1,2}:\d{2}\s*(น\.)?)?\s*/i, '');
  cleanTopic = cleanTopic.replace(/\s*\([^)]*\)$/, '');

  var sTime = p.StartTime || '';
  var eTime = p.EndTime || '';
  if (!sTime && ev.start) {
    sTime = ('0' + ev.start.getHours()).slice(-2) + ':' + ('0' + ev.start.getMinutes()).slice(-2);
  }
  if (!eTime && ev.end) {
    eTime = ('0' + ev.end.getHours()).slice(-2) + ':' + ('0' + ev.end.getMinutes()).slice(-2);
  }
  var timeText = sTime ? (sTime + (eTime ? ' - ' + eTime + ' น.' : ' น.')) : '-';

  var roomName = p.RoomName || '-';
  var booker = p.BookerName || '-';
  var dept = p.Department ? (' (' + p.Department + ')') : '';
  var status = p.Status || (p.EffectiveStatus || 'อนุมัติ');
  var bookingId = p.BookingID || ev.id || '-';
  var participants = p.Participants ? (p.Participants + ' คน') : '';
  var meetingType = p.MeetingType ? (' (' + p.MeetingType + ')') : '';

  var dateStr = '';
  if (ev.start) {
    var y = ev.start.getFullYear();
    var m = ('0' + (ev.start.getMonth() + 1)).slice(-2);
    var d = ('0' + ev.start.getDate()).slice(-2);
    dateStr = formatDisplayDateThai(y + '-' + m + '-' + d);
  }

  var roomColor = ev.backgroundColor || ev.borderColor || '#0f4c81';

  tip.innerHTML = 
    '<div class="cal-tip-header">' +
      '<span class="cal-tip-id"><i class="bi bi-tag-fill"></i> ' + escapeHtml(bookingId) + '</span>' +
      statusBadge(status) +
    '</div>' +
    '<div class="cal-tip-topic">' + escapeHtml(cleanTopic) + '</div>' +
    '<div class="cal-tip-meta">' +
      '<div class="cal-tip-row">' +
        '<span style="width:9px; height:9px; border-radius:50%; background:' + escapeHtml(roomColor) + '; display:inline-block; margin-top:4px; flex-shrink:0;"></span>' +
        '<strong>' + escapeHtml(roomName) + '</strong>' +
      '</div>' +
      '<div class="cal-tip-row">' +
        '<i class="bi bi-clock"></i>' +
        '<span>' + (dateStr ? dateStr + ' ' : '') + escapeHtml(timeText) + '</span>' +
      '</div>' +
      '<div class="cal-tip-row">' +
        '<i class="bi bi-person"></i>' +
        '<span>' + escapeHtml(booker) + escapeHtml(dept) + '</span>' +
      '</div>' +
      (participants ? 
      '<div class="cal-tip-row">' +
        '<i class="bi bi-people"></i>' +
        '<span>' + escapeHtml(participants) + escapeHtml(meetingType) + '</span>' +
      '</div>' : '') +
    '</div>' +
    '<div class="cal-tip-footer">' +
      '<i class="bi bi-cursor-fill"></i> คลิกเพื่อดูรายละเอียดเต็ม &amp; QR Code' +
    '</div>';

  var rect = info.el.getBoundingClientRect();
  var tipWidth = 295;
  var x = rect.left + (rect.width / 2) - (tipWidth / 2);
  var y = rect.top - 8;

  if (x < 12) x = 12;
  if (x + tipWidth > window.innerWidth - 12) {
    x = window.innerWidth - tipWidth - 12;
  }

  if (rect.top < 190) {
    y = rect.bottom + 8;
    tip.style.transform = 'translateY(0)';
  } else {
    y = rect.top - 8;
    tip.style.transform = 'translateY(-100%)';
  }

  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
  tip.classList.add('show');
}

function hideCalendarHoverTooltip() {
  var tip = document.getElementById('calendarHoverTooltip');
  if (tip) {
    tip.classList.remove('show');
  }
}

// ซ่อน Tooltip ทันทีเมื่อมีการ Scroll หน้าจอ
window.addEventListener('scroll', hideCalendarHoverTooltip, { passive: true });

/* ==========================================================================
 * Traditional Thai-Chinese Wall Calendar Style & Lunar Helpers
 * ======================================================================== */
var CALENDAR_STYLE = localStorage.getItem('MRB_CALENDAR_STYLE') || 'modern'; // 'modern' | 'thai-chinese'

var TC_CN_DAYS = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
];
var TC_CN_MONTHS = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
var TC_ZODIAC_TH = ['ชวด', 'ฉลู', 'ขาล', 'เถาะ', 'มะโรง', 'มะเส็ง', 'มะเมีย', 'มะแม', 'วอก', 'ระกา', 'จอ', 'กุน'];
var TC_ZODIAC_CN = ['鼠', '牛', '虎', '兔', '龍', '蛇', '馬', '羊', '猴', '雞', '狗', '豬'];
var TC_DOW_MAP = [
  { th: 'อาทิตย์', cn: '日' },
  { th: 'จันทร์', cn: '一' },
  { th: 'อังคาร', cn: '二' },
  { th: 'พุธ', cn: '三' },
  { th: 'พฤหัสบดี', cn: '四' },
  { th: 'ศุกร์', cn: '五' },
  { th: 'เสาร์', cn: '六' }
];

// ตารางเดือนจันทรคติไทยทางการ พ.ศ. 2569 (อธิกมาส) – 2570 (ปกติมาส)
var THAI_LUNAR_MONTH_STARTS = [
  { start: '2025-12-20', days: 30, label: 'เดือน ๒' },
  { start: '2026-01-19', days: 29, label: 'เดือน ๓' },
  { start: '2026-02-17', days: 30, label: 'เดือน ๔' },
  { start: '2026-03-19', days: 29, label: 'เดือน ๕' },
  { start: '2026-04-17', days: 30, label: 'เดือน ๖' },
  { start: '2026-05-17', days: 29, label: 'เดือน ๗' },
  { start: '2026-06-15', days: 30, label: 'เดือน ๘' },
  { start: '2026-07-15', days: 30, label: 'เดือน ๘ หลัง' },
  { start: '2026-08-14', days: 29, label: 'เดือน ๙' },
  { start: '2026-09-12', days: 30, label: 'เดือน ๑๐' },
  { start: '2026-10-12', days: 29, label: 'เดือน ๑๑' },
  { start: '2026-11-10', days: 30, label: 'เดือน ๑๒' },
  { start: '2026-12-10', days: 29, label: 'เดือนอ้าย' },
  { start: '2027-01-08', days: 30, label: 'เดือน ๒' },
  { start: '2027-02-07', days: 29, label: 'เดือน ๓' },
  { start: '2027-03-08', days: 30, label: 'เดือน ๔' },
  { start: '2027-04-07', days: 29, label: 'เดือน ๕' },
  { start: '2027-05-06', days: 30, label: 'เดือน ๖' },
  { start: '2027-06-05', days: 29, label: 'เดือน ๗' },
  { start: '2027-07-04', days: 30, label: 'เดือน ๘' },
  { start: '2027-08-03', days: 29, label: 'เดือน ๙' },
  { start: '2027-09-01', days: 30, label: 'เดือน ๑๐' },
  { start: '2027-10-01', days: 29, label: 'เดือน ๑๑' },
  { start: '2027-10-30', days: 30, label: 'เดือน ๑๒' }
];

// วันหยุดราชการไทยประจำปี (MM-DD)
var THAI_FIXED_HOLIDAYS = {
  '01-01': 'วันขึ้นปีใหม่',
  '04-06': 'วันจักรี',
  '04-13': 'วันสงกรานต์',
  '04-14': 'วันสงกรานต์',
  '04-15': 'วันสงกรานต์',
  '05-01': 'วันแรงงานแห่งชาติ',
  '05-04': 'วันฉัตรมงคล',
  '06-03': 'วันเฉลิมฯ พระราชินี',
  '07-28': 'วันเฉลิมฯ ร.10',
  '08-12': 'วันแม่แห่งชาติ',
  '10-13': 'วันนวมินทรมหาราช',
  '10-23': 'วันปิยมหาราช',
  '12-05': 'วันพ่อแห่งชาติ',
  '12-10': 'วันรัฐธรรมนูญ',
  '12-31': 'วันสิ้นปี'
};

// วันหยุดเฉพาะปี พ.ศ. 2569 – 2570 (YYYY-MM-DD)
var THAI_SPECIAL_HOLIDAYS = {
  '2026-01-02': { name: 'วันหยุดพิเศษ', isHoliday: true },
  '2026-03-03': { name: 'วันมาฆบูชา', isHoliday: true },
  '2026-05-13': { name: 'วันพืชมงคล', isHoliday: true },
  '2026-05-31': { name: 'วันวิสาขบูชา', isHoliday: true },
  '2026-06-01': { name: 'ชดเชยวันวิสาขบูชา', isHoliday: true },
  '2026-07-29': { name: 'วันอาสาฬหบูชา', isHoliday: true },
  '2026-07-30': { name: 'วันเข้าพรรษา', isHoliday: true },
  '2026-12-07': { name: 'ชดเชยวันพ่อแห่งชาติ', isHoliday: true },
  '2026-12-16': { name: 'วันหยุดพิเศษฯ', isHoliday: true },
  '2026-12-22': { name: 'ตังโจ่ย', isHoliday: false },
  '2027-02-21': { name: 'วันมาฆบูชา', isHoliday: true },
  '2027-02-22': { name: 'ชดเชยมาฆบูชา', isHoliday: true },
  '2027-05-20': { name: 'วันวิสาขบูชา', isHoliday: true }
};

function toThaiDigits_(num) {
  var map = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];
  return String(num).replace(/\d/g, function(d) { return map[parseInt(d, 10)]; });
}

function getLocalIsoDate_(dateObj) {
  return dateObj.getFullYear() + '-' + ('0' + (dateObj.getMonth() + 1)).slice(-2) + '-' + ('0' + dateObj.getDate()).slice(-2);
}

function getChineseLunarParts_(dateObj) {
  try {
    var fmt = new Intl.DateTimeFormat('en-u-ca-chinese', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric'
    });
    var parts = fmt.formatToParts(dateObj);
    var res = { dayText: '', monthText: '', zodiacTh: '', zodiacCn: '' };
    var relYear = dateObj.getFullYear();

    parts.forEach(function(pt) {
      if (pt.type === 'day') {
        var dIdx = parseInt(pt.value, 10) - 1;
        res.dayText = TC_CN_DAYS[dIdx] || '';
      } else if (pt.type === 'month') {
        var rawM = String(pt.value);
        var isLeap = rawM.indexOf('bis') !== -1;
        var mNum = parseInt(rawM, 10);
        if (mNum >= 1 && mNum <= 12) {
          res.monthText = (isLeap ? '閏' : '') + TC_CN_MONTHS[mNum - 1];
        }
      } else if (pt.type === 'relatedYear') {
        relYear = parseInt(pt.value, 10) || relYear;
      }
    });

    var zIdx = ((relYear - 4) % 12 + 12) % 12;
    res.zodiacTh = TC_ZODIAC_TH[zIdx] || '';
    res.zodiacCn = TC_ZODIAC_CN[zIdx] || '';
    return res;
  } catch (e) {
    return { dayText: '', monthText: '', zodiacTh: '', zodiacCn: '' };
  }
}

function getThaiLunarInfo_(dateObj) {
  var iso = getLocalIsoDate_(dateObj);
  var utcMs = Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());

  for (var i = 0; i < THAI_LUNAR_MONTH_STARTS.length; i++) {
    var m = THAI_LUNAR_MONTH_STARTS[i];
    var sp = m.start.split('-');
    var sMs = Date.UTC(parseInt(sp[0], 10), parseInt(sp[1], 10) - 1, parseInt(sp[2], 10));
    var diffDays = Math.round((utcMs - sMs) / 86400000);
    if (diffDays >= 0 && diffDays < m.days) {
      var isWaxing = diffDays < 15;
      var phaseDay = isWaxing ? (diffDays + 1) : (diffDays - 14);
      var isWanPhra = (isWaxing && (phaseDay === 8 || phaseDay === 15)) ||
                      (!isWaxing && (phaseDay === 8 || phaseDay === (m.days - 15)));
      return {
        text: (isWaxing ? 'ขึ้น ' : 'แรม ') + toThaiDigits_(phaseDay) + ' ค่ำ',
        isWanPhra: isWanPhra
      };
    }
  }

  // Fallback สำหรับปีนอกช่วงตาราง (อ้างอิงจาก 2026-12-10)
  var anchorMs = Date.UTC(2026, 11, 10);
  var delta = Math.round((utcMs - anchorMs) / 86400000);
  var synodic = 29.530588853;
  var pos = ((delta % synodic) + synodic) % synodic;
  var dayInMonth = Math.floor(pos) + 1;
  var waxing = dayInMonth <= 15;
  var pDay = waxing ? dayInMonth : (dayInMonth - 15);
  var wanPhra = (pDay === 8 || pDay === 15 || (!waxing && pDay === 14));
  return {
    text: (waxing ? 'ขึ้น ' : 'แรม ') + toThaiDigits_(pDay) + ' ค่ำ',
    isWanPhra: wanPhra
  };
}

function getThaiHolidayInfo_(dateObj) {
  var iso = getLocalIsoDate_(dateObj);
  if (THAI_SPECIAL_HOLIDAYS[iso]) return THAI_SPECIAL_HOLIDAYS[iso];
  var mmdd = iso.substring(5);
  if (THAI_FIXED_HOLIDAYS[mmdd]) return { name: THAI_FIXED_HOLIDAYS[mmdd], isHoliday: true };
  return null;
}

function syncCalendarStyleUI_() {
  var isTC = (CALENDAR_STYLE === 'thai-chinese');
  ['dashFullCalendarEl', 'fullCalendarEl'].forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.classList.toggle('cal-style-thai-chinese', isTC);
  });
  document.querySelectorAll('.cal-style-btn').forEach(function(btn) {
    btn.classList.toggle('active', btn.getAttribute('data-cal-style') === CALENDAR_STYLE);
  });
}

function setCalendarStyle(style) {
  CALENDAR_STYLE = (style === 'thai-chinese') ? 'thai-chinese' : 'modern';
  localStorage.setItem('MRB_CALENDAR_STYLE', CALENDAR_STYLE);
  syncCalendarStyleUI_();

  if (document.getElementById('view-dashboard') && document.getElementById('view-dashboard').classList.contains('active')) {
    if (typeof loadDashboardCalendar_ === 'function') loadDashboardCalendar_();
  }
  if (document.getElementById('view-calendar') && document.getElementById('view-calendar').classList.contains('active')) {
    if (typeof loadFullCalendarView_ === 'function') loadFullCalendarView_();
  }
}

function getThaiChineseHeaderContent_(arg) {
  if (CALENDAR_STYLE !== 'thai-chinese') return true;
  var d = TC_DOW_MAP[arg.date.getDay()];
  return {
    html: '<span class="tc-dow-head">' + escapeHtml(d.th) + '<span class="tc-dow-cn">' + escapeHtml(d.cn) + '</span></span>'
  };
}

function getThaiChineseDayCellClass_(arg) {
  if (CALENDAR_STYLE !== 'thai-chinese') return [];
  var hol = getThaiHolidayInfo_(arg.date);
  return (hol && hol.isHoliday) ? ['tc-holiday'] : [];
}

function getThaiChineseDayCellContent_(arg) {
  if (CALENDAR_STYLE !== 'thai-chinese') return arg.dayNumberText;

  var dateObj = arg.date;
  var dayNum = dateObj.getDate();
  var cn = getChineseLunarParts_(dateObj);
  var thLunar = getThaiLunarInfo_(dateObj);
  var hol = getThaiHolidayInfo_(dateObj);
  var isToday = (getLocalIsoDate_(dateObj) === todayIso());

  var subHtml = '';
  if (hol && hol.name) {
    subHtml = '<div class="tc-sub-line' + (hol.isHoliday ? ' is-holiday' : '') + '" title="' + escapeHtml(hol.name) + '">' + escapeHtml(hol.name) + '</div>';
  } else if (thLunar.isWanPhra) {
    subHtml = '<div class="tc-sub-line is-wanphra">🪷 ' + escapeHtml(thLunar.text) + '</div>';
  } else {
    subHtml = '<div class="tc-sub-line">' + escapeHtml(thLunar.text) + '</div>';
  }

  // 🟢 เพิ่มคลาส is-today-cell เมื่อเป็นวันปัจจุบัน เพื่อเว้นระยะให้ป้ายไม่ทับตัวเลข
  return {
    html:
      '<div class="tc-cell-head' + (isToday ? ' is-today-cell' : '') + '">' +
        (isToday ? '<span class="tc-today-tag">วันนี้</span>' : '') +
        '<div class="tc-num-row">' +
          '<span class="tc-date-num">' + dayNum + '</span>' +
          (cn.dayText ? '<span class="tc-cn-day">' + escapeHtml(cn.dayText) + '</span>' : '') +
        '</div>' +
        subHtml +
      '</div>'
  };
}

function updateThaiChineseToolbarTitle_(containerEl, info) {
  if (CALENDAR_STYLE !== 'thai-chinese' || !containerEl) return;
  setTimeout(function() {
    var titleEl = containerEl.querySelector('.fc-toolbar-title');
    if (!titleEl) return;
    var mid = new Date(info.view.currentStart.getTime());
    mid.setDate(mid.getDate() + 10);
    var thaiMonthsFull = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    var monthName = thaiMonthsFull[mid.getMonth()];
    var beYear = mid.getFullYear() + 543;
    var cn = getChineseLunarParts_(mid);

    if (info.view.type === 'dayGridMonth') {
      titleEl.innerHTML =
        '<span>' + escapeHtml(monthName) + '</span>' +
        '<span class="tc-title-year">' + beYear + '</span>' +
        '<span class="tc-title-sub">' +
          '<span>ปี' + escapeHtml(cn.zodiacTh) + '</span>' +
          '<span>' + escapeHtml(cn.monthText) + (cn.zodiacCn ? ' &bull; ' + escapeHtml(cn.zodiacCn) + '年' : '') + '</span>' +
        '</span>';
    }
  }, 0);
}
/* ==========================================================================
 * Dashboard Top Calendar Component (ปฏิทินแสดงรายการจองและจองด่วน)
 * ======================================================================== */
/**
 * ตรวจสอบและ Normalize รายการ Event ก่อนส่งเข้า FullCalendar ป้องกัน Event หาย
 */
function normalizeCalendarEvents_(rawEvents) {
  if (!Array.isArray(rawEvents)) return [];
  var roomColorById = {};
  var roomColorByName = {};
  (STATE.rooms || []).forEach(function(r) {
    var col = String(r.Color || '#0f4c81').trim() || '#0f4c81';
    if (r.RoomID) roomColorById[String(r.RoomID).trim()] = col;
    if (r.RoomName) roomColorByName[String(r.RoomName).trim()] = col;
  });

  var out = [];
  rawEvents.forEach(function(ev) {
    if (!ev || !ev.start) return;
    var p = ev.extendedProps || {};
    var startStr = String(ev.start).trim();
    var endStr = ev.end ? String(ev.end).trim() : '';

    // ดึง YYYY-MM-DD
    var dMatch = startStr.match(/^(\d{4}-\d{2}-\d{2})/);
    var cleanDate = dMatch ? dMatch[1] : '';
    if (!cleanDate) return;

    // บังคับ HH:mm 2 หลักเสมอ
    var sTime = extractCleanTime(p.StartTime || (startStr.indexOf('T') !== -1 ? startStr.split('T')[1] : ''), '08:30');
    var eTime = extractCleanTime(p.EndTime || (endStr.indexOf('T') !== -1 ? endStr.split('T')[1] : ''), '');
    if (!eTime || timeToMinutes(eTime) <= timeToMinutes(sTime)) {
      eTime = minutesToTime(Math.min(23 * 60 + 59, timeToMinutes(sTime) + 60));
    }

    var rid = String(p.RoomID || '').trim();
    var rname = String(p.RoomName || '').trim();
    var color = (p.Color && p.Color.indexOf('#') === 0)
      ? p.Color
      : (roomColorById[rid] || roomColorByName[rname] || (ev.backgroundColor && ev.backgroundColor.indexOf('#') === 0 ? ev.backgroundColor : '#0f4c81'));

    p.StartTime = sTime;
    p.EndTime = eTime;
    p.Color = color;

    out.push({
      id: ev.id || p.BookingID || '',
      title: ev.title || p.Topic || 'ประชุม',
      start: cleanDate + 'T' + sTime + ':00',
      end: cleanDate + 'T' + eTime + ':00',
      allDay: false,
      backgroundColor: color,
      borderColor: color,
      extendedProps: p
    });
  });

  return out;
}
var DASH_CALENDAR_INSTANCE = null;

function loadDashboardCalendar_() {
  var filterEl = document.getElementById('dashCalendarRoomFilter');
  var roomId = filterEl ? filterEl.value : '';
  var legendEl = document.getElementById('dashCalendarLegend');
  var calEl = document.getElementById('dashFullCalendarEl');
  if (!calEl) return;

  if (legendEl && STATE.rooms) {
    legendEl.innerHTML = STATE.rooms.map(function(r) {
      return '<span class="legend-item"><span class="legend-dot" style="background:' + escapeHtml(r.Color || '#0f4c81') + '"></span>' + escapeHtml(r.RoomName) + '</span>';
    }).join('');
  }

  if (typeof syncCalendarStyleUI_ === 'function') {
    syncCalendarStyleUI_();
  }

  callGas('getCalendarBookings', roomId)
    .then(function(res) {
      var events = normalizeCalendarEvents_(res.data || []);

      if (DASH_CALENDAR_INSTANCE) {
        DASH_CALENDAR_INSTANCE.destroy();
        DASH_CALENDAR_INSTANCE = null;
      }

      DASH_CALENDAR_INSTANCE = new FullCalendar.Calendar(calEl, {
        locale: 'th',
        initialView: window.innerWidth < 768 ? 'listMonth' : 'dayGridMonth',
        height: 'auto',
        fixedWeekCount: false, // 🟢 ปรับให้แสดง 5 สัปดาห์ตามจริง (ไม่บังคับ 6 แถว)
        dayMaxEvents: 3,
        displayEventTime: false,
        slotMinTime: '06:00:00',
        slotMaxTime: '18:00:00',
        scrollTime: '08:00:00',
        noEventsText: 'ไม่มีรายการจองห้องประชุมในช่วงเวลานี้',
        buttonIcons: {
          prev: 'chevron-left',
          next: 'chevron-right'
        },
        headerToolbar: {
          left: 'prev,next today',
          center: 'title',
          right: 'dayGridMonth,timeGridWeek,listMonth'
        },
        buttonText: {
          today: 'วันนี้',
          month: 'เดือน',
          week: 'สัปดาห์',
          listMonth: 'รายการ',
          moreText: 'เพิ่มเติม'
        },
        events: events,

        // 🟢 4 ตัวเลือกสำคัญสไตล์จีน-ไทย:
        dayHeaderContent: typeof getThaiChineseHeaderContent_ === 'function' ? getThaiChineseHeaderContent_ : undefined,
        dayCellClassNames: typeof getThaiChineseDayCellClass_ === 'function' ? getThaiChineseDayCellClass_ : undefined,
        dayCellContent: typeof getThaiChineseDayCellContent_ === 'function' ? getThaiChineseDayCellContent_ : undefined,
        datesSet: function(info) {
          if (typeof updateThaiChineseToolbarTitle_ === 'function') {
            updateThaiChineseToolbarTitle_(calEl, info);
          }
        },

        eventContent: renderModernCalendarEventChip_,
        eventMouseEnter: showCalendarHoverTooltip,
        eventMouseLeave: hideCalendarHoverTooltip,
        eventClick: function(info) {
          if (typeof hideCalendarHoverTooltip === 'function') hideCalendarHoverTooltip();
          var p = info.event.extendedProps;
          if (p && p.BookingID) openBookingDetailModal(p.BookingID);
        },
        dateClick: function(info) {
          var selectedDate = info.dateStr.substring(0, 10);
          var today = todayIso();
          if (selectedDate < today) {
            showToast('ไม่สามารถจองวันในอดีตได้', 'warning');
            return;
          }
          navigateTo('booking');
          setTimeout(function() {
            handleDateSelectionChange(selectedDate);
            var fRoom = document.getElementById('dashCalendarRoomFilter');
            if (fRoom && fRoom.value) selectRoomFromAvail(fRoom.value);
          }, 160);
        }
      });

      DASH_CALENDAR_INSTANCE.render();
      setTimeout(function() {
        if (DASH_CALENDAR_INSTANCE) DASH_CALENDAR_INSTANCE.updateSize();
      }, 100);
    })
    .catch(function(err) {
      console.error('loadDashboardCalendar_ error:', err);
    });
}
function loadTodayLiveDashboardSection_() {
  callGas('getKioskRoomStatus')
    .then(function(res) {
      var data = res.data;
      var rooms = data.rooms || [];

      var freeCount = 0;
      var busyCount = 0;
      var todayMeetingsCount = 0;
      var upcomingList = [];

      // รวบรวมข้อมูลห้อง
      var roomListHtml = '';
      rooms.forEach(function(r) {
        var isBusy = (r.status === 'BUSY');
        if (isBusy) busyCount++;
        else freeCount++;

        // เก็บการประชุมกำลังมีขึ้นขณะนี้
        if (r.currentMeeting) {
          todayMeetingsCount++;
          upcomingList.push(Object.assign({ isCurrent: true, roomName: r.roomName }, r.currentMeeting));
        }

        // เก็บการประชุมถัดไปของวันนี้
        if (r.nextMeetings && r.nextMeetings.length > 0) {
          r.nextMeetings.forEach(function(nm) {
            // กรองเฉพาะการประชุมของ "วันนี้"
            if (String(nm.Date).substring(0, 10) === data.date) {
              todayMeetingsCount++;
              upcomingList.push(Object.assign({ isCurrent: false, roomName: r.roomName }, nm));
            }
          });
        }

        // สร้างแถวรายชื่อห้องใน "สถานะห้องขณะนี้"
        var meta = (r.floor ? ('' + r.floor + ' · ') : (r.building ? (r.building + ' · ') : '')) + r.capacity + ' ที่นั่ง';
        var statusBadgeHtml = isBusy
          ? '<span style="background: #fee2e2; color: #991b1b; font-weight: 700; padding: 4px 10px; border-radius: 999px; font-size: 12px; display: inline-block;">กำลังใช้งาน</span>'
          : '<span style="background: #dcfce7; color: #166534; font-weight: 700; padding: 4px 10px; border-radius: 999px; font-size: 12px; display: inline-block;">ว่าง</span>';

        // ค้นหาสีห้อง
        var roomObj = (STATE.rooms || []).find(function(x) { return String(x.RoomID) === String(r.roomId); }) || {};
        var rColor = roomObj.Color || '#0f4c81';

        roomListHtml += '<div style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid #f1f5f9; gap: 10px;">' +
          '<div style="display: flex; align-items: center; gap: 12px; min-width: 0;">' +
            '<div style="width: 4px; height: 36px; border-radius: 2px; background: ' + escapeHtml(rColor) + '; flex-shrink: 0;"></div>' +
            '<div style="min-width: 0;">' +
              '<div style="font-weight: 700; color: var(--ink); font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">' + escapeHtml(r.roomName) + '</div>' +
              '<div style="font-size: 12px; color: var(--muted); margin-top: 1px;">' + escapeHtml(meta) + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0;">' +
            statusBadgeHtml +
            '<button type="button" class="btn btn-sm" style="background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; font-weight: 700; padding: 3px 12px; border-radius: 999px; font-size: 12px;" onclick="quickBookRoom(\'' + escapeHtml(r.roomId) + '\')">จอง</button>' +
          '</div>' +
        '</div>';
      });

      // อัปเดตตัวเลขการ์ดบน
      var elFreeNow = document.getElementById('dashRoomsFreeNow'); if (elFreeNow) elFreeNow.textContent = freeCount;
      var elBusyNow = document.getElementById('dashRoomsBusyNow'); if (elBusyNow) elBusyNow.textContent = busyCount;
      var elTodayMeetings = document.getElementById('dashTodayMeetingsCount'); if (elTodayMeetings) elTodayMeetings.textContent = todayMeetingsCount;

      // เรนเดอร์การ์ด "สถานะห้องขณะนี้"
      var roomListContainer = document.getElementById('dashRoomStatusList');
      if (roomListContainer) {
        roomListContainer.innerHTML = roomListHtml || '<div style="padding: 20px; text-align: center; color: var(--muted);">ไม่พบข้อมูลห้องประชุม</div>';
      }

      // เรียงลำดับ "การประชุมที่กำลังจะมาถึง" ตามเวลาเริ่มต้น
      upcomingList.sort(function(a, b) {
        return timeToMinutes(a.StartTime) - timeToMinutes(b.StartTime);
      });

      // เรนเดอร์การ์ด "การประชุมที่กำลังจะมาถึง"
      var upcomingContainer = document.getElementById('dashUpcomingMeetingsList');
      if (upcomingContainer) {
        if (upcomingList.length === 0) {
          upcomingContainer.innerHTML = '<div style="padding: 30px 20px; text-align: center; color: var(--muted); font-size: 13.5px;">' +
            '<i class="bi bi-calendar2-check" style="font-size: 26px; color: var(--teal); display: block; margin-bottom: 6px;"></i>' +
            'ไม่มีการประชุมที่กำลังจะมาถึงในวันนี้' +
          '</div>';
        } else {
          var upHtml = '';
          upcomingList.forEach(function(m) {
            var isCur = m.isCurrent;
            var timePrefix = isCur ? '<span style="color:#dc2626; font-weight:700;">กำลังประชุม: </span>' : 'วันนี้ ';
            var booker = m.BookerName ? (' · ' + escapeHtml(m.BookerName)) : '';
            var clickAction = m.BookingID ? ('onclick="openBookingDetailModal(\'' + escapeHtml(m.BookingID) + '\')" style="cursor:pointer;"') : '';

            upHtml += '<div ' + clickAction + ' style="padding: 12px 16px; border-bottom: 1px solid #f1f5f9; transition: background 0.15s ease;">' +
              '<div style="font-weight: 700; color: var(--ink); font-size: 14.5px;">' + escapeHtml(m.Topic) + '</div>' +
              '<div style="font-size: 12.5px; color: var(--muted); margin-top: 3px;">' +
                timePrefix + escapeHtml(m.StartTime) + '-' + escapeHtml(m.EndTime) + ' · ' + escapeHtml(m.roomName) + booker +
              '</div>' +
            '</div>';
          });
          upcomingContainer.innerHTML = upHtml;
        }
      }
    })
    .catch(function(err) {
      console.error('loadTodayLiveDashboardSection_ error:', err);
    });
}
/* ==========================================================================
 * Helper สำหรับจัดการแสดง/ซ่อน Skeleton Loading ของกราฟ
 * ======================================================================== */
function toggleChartSkeleton(canvasId, show) {
  var canvas = document.getElementById(canvasId);
  var skeleton = document.getElementById('skeleton-' + canvasId);
  if (canvas) canvas.style.display = show ? 'none' : 'block';
  if (skeleton) skeleton.style.display = show ? 'flex' : 'none';
}

/* ==========================================================================
 * ฟังก์ชันเรนเดอร์กราฟพร้อมระบบเปิด-ปิด Skeleton อัตโนมัติ
 * ======================================================================== */
function renderBarChart(canvasId, labels, data, label, color) {
  toggleChartSkeleton(canvasId, true);
  if (STATE.charts[canvasId]) STATE.charts[canvasId].destroy();
  var ctx = document.getElementById(canvasId);
  if (!ctx) return;
  
  STATE.charts[canvasId] = new Chart(ctx, {
    type: 'bar',
    data: { labels: labels, datasets: [{ label: label, data: data, backgroundColor: color, borderRadius: 6 }] },
    options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  });
  toggleChartSkeleton(canvasId, false);
}

function renderLineChart(canvasId, labels, data) {
  toggleChartSkeleton(canvasId, true);
  if (STATE.charts[canvasId]) STATE.charts[canvasId].destroy();
  var ctx = document.getElementById(canvasId);
  if (!ctx) return;
  
  STATE.charts[canvasId] = new Chart(ctx, {
    type: 'line',
    data: { labels: labels, datasets: [{ label: 'จำนวนการจอง', data: data, borderColor: '#0d9488', backgroundColor: 'rgba(13,148,136,0.12)', fill: true, tension: 0.32 }] },
    options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
  });
  toggleChartSkeleton(canvasId, false);
}

function renderDoughnutChart(canvasId, labels, data) {
  toggleChartSkeleton(canvasId, true);
  if (STATE.charts[canvasId]) STATE.charts[canvasId].destroy();
  var ctx = document.getElementById(canvasId);
  if (!ctx) return;
  
  STATE.charts[canvasId] = new Chart(ctx, {
    type: 'doughnut',
    data: { labels: labels, datasets: [{ data: data, backgroundColor: ['#16a34a', '#d97706', '#64748b', '#dc2626'] }] },
    options: { responsive: true }
  });
  toggleChartSkeleton(canvasId, false);
}

function renderHorizontalBarChart(canvasId, labels, data, label, color) {
  toggleChartSkeleton(canvasId, true);
  if (STATE.charts[canvasId]) STATE.charts[canvasId].destroy();
  var ctx = document.getElementById(canvasId);
  if (!ctx) return;
  
  STATE.charts[canvasId] = new Chart(ctx, {
    type: 'bar',
    data: { 
      labels: labels, 
      datasets: [{ label: label, data: data, backgroundColor: color, borderRadius: 6 }] 
    },
    options: { 
      indexAxis: 'y',
      responsive: true, 
      maintainAspectRatio: false,
      plugins: { legend: { display: false } }, 
      scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } 
    }
  });
  toggleChartSkeleton(canvasId, false);
}

function approveFromDashboard(bookingId) {
  setLoading(true, 'กำลังบันทึกอนุมัติการจอง...');
  callGas('updateBookingStatus', STATE.token, bookingId, 'อนุมัติ', '')
    .then(function() {
      Swal.fire({ icon: 'success', title: 'อนุมัติการจองสำเร็จ!', text: 'สร้างกิจกรรมใน Google Calendar และส่งอีเมลแจ้งผู้จองเรียบร้อยแล้ว', confirmButtonColor: '#0f4c81', timer: 2000, timerProgressBar: true });
      loadDashboard();
      refreshBadgesImmediately();
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'ไม่สามารถอนุมัติได้', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() { setLoading(false); });
}

function rejectFromDashboard(bookingId) {
  Swal.fire({
    title: 'ระบุเหตุผลที่ไม่อนุมัติ',
    input: 'textarea',
    inputPlaceholder: 'กรอกเหตุผลหรือคำชี้แจงเพิ่มเติม (ส่งทางอีเมล)...',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันไม่อนุมัติ',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true, 'กำลังบันทึกข้อมูล...');
      callGas('updateBookingStatus', STATE.token, bookingId, 'ไม่อนุมัติ', result.value || '')
        .then(function() {
          Swal.fire({ icon: 'success', title: 'บันทึกสถานะไม่อนุมัติเรียบร้อย', text: 'ส่งอีเมลแจ้งผลไปยังผู้จองแล้ว', confirmButtonColor: '#0f4c81', timer: 2000 });
          loadDashboard();
          refreshBadgesImmediately();
        })
        .catch(function(err) {
          Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message, confirmButtonColor: '#0f4c81' });
        })
        .finally(function() { setLoading(false); });
    }
  });
}

/* ==========================================================================
 * Standalone Approval View with Live Search & Filter (Approver & Admin)
 * ======================================================================== */
var windowApprovalCache = [];

function loadApprovalViewData() {
  callGas('searchBookings', STATE.token, { status: 'รออนุมัติ' })
    .then(function(res) {
      var list = res.data || [];
      windowApprovalCache = list;
      updatePendingBadgeCount(list.length);

      var roomFilter = document.getElementById('approvalRoomFilter');
      if (roomFilter && STATE.rooms) {
        var curVal = roomFilter.value;
        var rOpts = '<option value="">ทุกห้องประชุม</option>';
        STATE.rooms.forEach(function(r) {
          rOpts += '<option value="' + escapeHtml(r.RoomName) + '">' + escapeHtml(r.RoomName) + '</option>';
        });
        roomFilter.innerHTML = rOpts;
        roomFilter.value = curVal;
      }

      filterApprovalTable();
    })
    .catch(function(err) { showToast(err.message, 'error'); });
}

function filterApprovalTable() {
  var qEl = document.getElementById('approvalSearchQuery');
  var rEl = document.getElementById('approvalRoomFilter');
  var query = qEl ? qEl.value.toLowerCase().trim() : '';
  var roomNameFilter = rEl ? rEl.value.trim() : '';

  var filtered = windowApprovalCache.filter(function(b) {
    if (roomNameFilter && String(b.RoomName || '').trim() !== roomNameFilter) {
      return false;
    }
    if (query) {
      var textMatch = [
        b.BookingID, b.Topic, b.BookerName, b.Department, b.RoomName, b.UserEmail
      ].join(' ').toLowerCase();
      if (textMatch.indexOf(query) === -1) return false;
    }
    return true;
  });

  PAGINATION_STATE.approval.list = filtered;
  PAGINATION_STATE.approval.page = 1;
  renderApprovalTablePage(1);
}

function renderApprovalTablePage(targetPage) {
  PAGINATION_STATE.approval.page = targetPage;
  var st = PAGINATION_STATE.approval;
  var tbody = document.getElementById('standaloneApprovalBody');
  if (!tbody) return;

  if (!st.list || st.list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--muted); padding:24px;"><i class="bi bi-check-circle" style="font-size:24px; color:#16a34a;"></i><br>ไม่พบรายการจองที่รอการอนุมัติ</td></tr>';
    renderPaginationBar('approvalPagination', 'approval', 'renderApprovalTablePage');
    return;
  }

  var startIndex = (targetPage - 1) * st.limit;
  var pageItems = st.list.slice(startIndex, startIndex + st.limit);

  var html = '';
  pageItems.forEach(function(b) {
    var thaiDate = formatDisplayDateThai(b.Date);
    html += '<tr>' +
      '<td><strong>' + escapeHtml(b.BookingID) + '</strong></td>' +
      '<td>' + escapeHtml(thaiDate) + '<br><small>' + escapeHtml(b.StartTime) + '–' + escapeHtml(b.EndTime) + ' น.</small></td>' +
      '<td>' + escapeHtml(b.RoomName) + '</td>' +
      '<td>' + escapeHtml(b.Topic) + '</td>' +
      '<td>' + escapeHtml(b.BookerName) + '<br><small style="color:var(--muted);">' + escapeHtml(b.Department) + '</small></td>' +
      '<td>' + b.Participants + ' คน</td>' +
      '<td style="white-space:nowrap;">' +
        '<button type="button" class="btn btn-success btn-sm" onclick="approveFromView(\'' + escapeHtml(b.BookingID) + '\')"><i class="bi bi-check-lg"></i> อนุมัติ</button> ' +
        '<button type="button" class="btn btn-danger btn-sm" onclick="rejectFromView(\'' + escapeHtml(b.BookingID) + '\')"><i class="bi bi-x-lg"></i> ไม่อนุมัติ</button> ' +
        '<button type="button" class="btn btn-light btn-sm" onclick="openBookingDetailModal(\'' + escapeHtml(b.BookingID) + '\')"><i class="bi bi-eye"></i></button>' +
      '</td></tr>';
  });
  tbody.innerHTML = html;

  renderPaginationBar('approvalPagination', 'approval', 'renderApprovalTablePage');
}

function approveFromView(bookingId) {
  setLoading(true, 'กำลังบันทึกอนุมัติการจอง...');
  callGas('updateBookingStatus', STATE.token, bookingId, 'อนุมัติ', '')
    .then(function() {
      Swal.fire({ icon: 'success', title: 'อนุมัติการจองสำเร็จ', text: 'สร้างกิจกรรมใน Google Calendar และส่งอีเมลแจ้งผู้จองเรียบร้อยแล้ว', confirmButtonColor: '#0f4c81', timer: 2200 });
      loadApprovalViewData();
      refreshBadgesImmediately();
    })
    .catch(function(err) { Swal.fire({ icon: 'error', title: 'ไม่สามารถอนุมัติได้', text: err.message, confirmButtonColor: '#0f4c81' }); })
    .finally(function() { setLoading(false); });
}

function rejectFromView(bookingId) {
  Swal.fire({
    title: 'ระบุเหตุผลที่ไม่อนุมัติ',
    input: 'textarea',
    inputPlaceholder: 'กรอกเหตุผลหรือคำชี้แจงเพิ่มเติมเพื่อให้ผู้จองทราบ...',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันไม่อนุมัติ',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true, 'กำลังบันทึกข้อมูล...');
      callGas('updateBookingStatus', STATE.token, bookingId, 'ไม่อนุมัติ', result.value || '')
        .then(function() {
          Swal.fire({ icon: 'success', title: 'บันทึกสถานะไม่อนุมัติสำเร็จ', text: 'ส่งอีเมลแจ้งเหตุผลไปยังผู้จองแล้ว', confirmButtonColor: '#0f4c81', timer: 2000 });
          loadApprovalViewData();
          refreshBadgesImmediately();
        })
        .catch(function(err) { Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message, confirmButtonColor: '#0f4c81' }); })
        .finally(function() { setLoading(false); });
    }
  });
}

/* ==========================================================================
 * Admin Management (6 Tabs: Approval, All Bookings, Rooms, Users, Settings, Audit)
 * ======================================================================== */
function loadAdminView() {
  var isAdmin = (STATE.user.role === 'Admin');
  document.querySelectorAll('.admin-only-tab').forEach(function(el) {
    el.style.display = isAdmin ? 'inline-flex' : 'none';
  });
  var firstBtn = document.querySelector('#view-admin .tab-btn');
  switchAdminTab('approval', firstBtn);
}

function switchAdminTab(tab, btn) {
  document.querySelectorAll('#view-admin .tab-btn').forEach(function(b) {
    b.classList.remove('active', 'btn-primary');
    if (!b.classList.contains('btn-outline')) b.classList.add('btn-outline');
  });
  document.querySelectorAll('#view-admin .tab-panel').forEach(function(p) {
    p.classList.remove('active');
    p.style.display = 'none';
  });

  if (btn) {
    btn.classList.add('active', 'btn-primary');
    btn.classList.remove('btn-outline');
  }
  var panel = document.getElementById('admin-tab-' + tab);
  if (panel) {
    panel.classList.add('active');
    panel.style.display = 'block';
  }

  if (tab === 'approval' || tab === 'allbookings') loadAdminBookings();
  else if (tab === 'rooms') loadAdminRooms();
  else if (tab === 'users') loadAdminUsers();
  else if (tab === 'settings') loadAdminSettings();
  else if (tab === 'audit') loadAdminAudit();
  else if (tab === 'backup') initBackupTabUI();
}
var pendingLogoData = null; // ตัวแปร Global เก็บข้อมูลไฟล์ภาพที่เลือกไว้

function handleLogoFileSelect(e) {
  var file = e.target.files[0];
  if (!file) return;

  var reader = new FileReader();
  reader.onload = function(ev) {
    var img = new Image();
    img.onload = function() {
      // ปรับขนาดภาพโลโก้ให้เหมาะสม (กว้างสุด 400px) เพื่อประหยัดขนาด Payload
      var maxW = 400;
      var scale = img.width > maxW ? (maxW / img.width) : 1;
      var canvas = document.createElement('canvas');
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      var compressed = canvas.toDataURL(file.type || 'image/png', 0.9);

      // เก็บลงในตัวแปรสำหรับส่งไป Backend
      pendingLogoData = {
        base64: compressed,
        fileName: file.name,
        mimeType: file.type || 'image/png'
      };

      // แสดงภาพพรีวิวในหน้าตั้งค่าทันที
      var prev = document.getElementById('settingLogoPreview');
      if (prev) {
        prev.src = compressed;
        prev.style.display = 'block';
      }
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}
function loadAdminSettings() {
  if (typeof pendingLogoData !== 'undefined') pendingLogoData = null;
  var logoFileEl = document.getElementById('setLogoFile');
  if (logoFileEl) logoFileEl.value = '';

  callGas('getAdminSettings', STATE.token)
    .then(function(res) {
      var s = res.data || {};

      function setSafeVal(id, val) {
        var el = document.getElementById(id);
        if (el) el.value = (val !== undefined && val !== null) ? val : '';
      }

      // 1. ตั้งค่าพื้นฐานและเวลาทำการ
      setSafeVal('setOrgName', s.ORG_NAME || 'เทศบาลเมืองสมุทรสงคราม');
      setSafeVal('setFrontendUrl', s.FRONTEND_URL || '');
      setSafeVal('setOpenHour', extractCleanTime(s.OPEN_HOUR, '07:00'));
      setSafeVal('setCloseHour', extractCleanTime(s.CLOSE_HOUR, '20:00'));

      // 2. ดึงลิงก์โลโก้มาแสดงในช่อง Input และอัปเดตรูปพรีวิวโลโก้
      setSafeVal('setLogoUrl', s.ORG_LOGO_URL || '');
      if (typeof updateSystemLogos === 'function') {
        updateSystemLogos(s.ORG_LOGO_URL || '');
      }

      // 3. ตั้งค่าจำนวนรายการจองถัดไปในหน้าจอ Kiosk
      setSafeVal('setKioskMaxUpcoming', s.KIOSK_MAX_UPCOMING || '5');

      // 4. ตั้งค่าขั้นสูง (ทำงานเฉพาะเมื่อมีช่อง Input ใน HTML)
      setSafeVal('setSpreadsheetId', s.SPREADSHEET_ID || '');
      setSafeVal('setCalendarId', s.CALENDAR_ID || '');
      setSafeVal('setDriveFolderId', s.DRIVE_FOLDER_ID || '');
      setSafeVal('setChatWebhookUrl', s.CHAT_WEBHOOK_URL || '');
      setSafeVal('setAdminNotifyEmail', s.ADMIN_NOTIFY_EMAIL || '');

      // 5. ตั้งค่าเปิด/ปิดระบบ (Select Dropdown)
      setSelectValue('setRequireApproval', s.REQUIRE_APPROVAL, 'TRUE');
      setSelectValue('setCalendarSync', s.ENABLE_CALENDAR_SYNC, 'TRUE');
      setSelectValue('setChatNotify', s.ENABLE_CHAT_NOTIFY, 'FALSE');
      setSelectValue('setRemind1D', s.REMINDER_1D, 'TRUE');
      setSelectValue('setRemind2H', s.REMINDER_2H, 'TRUE');
      setSelectValue('setRemind30M', s.REMINDER_30M, 'TRUE');

      // 6. อัปเดตและแสดงรายการรูปแบบการจัดโต๊ะและเก้าอี้ (Seating Layouts)
      if (Array.isArray(s.SEATING_LAYOUTS) && s.SEATING_LAYOUTS.length > 0) {
        STATE.layouts = s.SEATING_LAYOUTS;
      }
      if (Array.isArray(s.MEETING_TYPES) && s.MEETING_TYPES.length > 0) {
        STATE.meetingTypes = s.MEETING_TYPES;
      }
      if (typeof renderAdminMeetingTypesList === 'function') {
        renderAdminMeetingTypesList();
      }
      if (typeof renderAdminLayoutsList === 'function') {
        renderAdminLayoutsList();
      }
    })
    .catch(function(err) {
      showToast(err.message, 'error');
    });
}
function setSelectValue(elementId, val, defaultVal) {
  var el = document.getElementById(elementId);
  if (!el) return;
  var target = String(val !== undefined && val !== null ? val : defaultVal).trim().toUpperCase();
  el.value = (target === 'TRUE' || target === '1') ? 'TRUE' : 'FALSE';
}

 /* ==========================================================================
 * Admin Bookings Management (ตารางรออนุมัติ & รายการจองทั้งหมดในระบบ)
 * ======================================================================== */
var windowAdminAllBookingsCache = []; // ตัวแปรเก็บข้อมูลสำหรับ Live Search

function loadAdminBookings() {
  callGas('searchBookings', STATE.token, {})
    .then(function(res) {
      var list = res.data || [];
      windowAdminAllBookingsCache = list;

      var pending = list.filter(function(b) {
        var st = b.EffectiveStatus || b.Status;
        return st === 'รออนุมัติ';
      });
      updatePendingBadgeCount(pending.length);

      // 1. ตารางรออนุมัติของ Admin (หน้าละ 15 รายการ)
      PAGINATION_STATE.adminApproval.list = pending;
      renderAdminApprovalTablePage(1);

      // 2. เติมตัวเลือกห้องประชุมในตัวกรอง (ถ้ายังไม่มี)
      var roomFilterEl = document.getElementById('adminAllBookingsRoomFilter');
      if (roomFilterEl && STATE.rooms && roomFilterEl.options.length <= 1) {
        var rHtml = '<option value="">ทุกห้องประชุม</option>';
        STATE.rooms.forEach(function(r) {
          rHtml += '<option value="' + escapeHtml(r.RoomName) + '">' + escapeHtml(r.RoomName) + '</option>';
        });
        roomFilterEl.innerHTML = rHtml;
      }

      // 3. กรองและเรนเดอร์ตารางรายการจองทั้งหมด
      filterAdminAllBookingsTable();
    })
    .catch(function(err) { showToast(err.message, 'error'); });
}

function renderAdminApprovalTablePage(targetPage) {
  var st = PAGINATION_STATE.adminApproval;
  var appBody = document.getElementById('adminApprovalBody');
  if (!appBody) return;

  if (!st.list || st.list.length === 0) {
    appBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--muted); padding:20px;">ไม่มีรายการรออนุมัติ</td></tr>';
    renderPaginationBar('adminApprovalPagination', 'adminApproval', 'renderAdminApprovalTablePage');
    return;
  }

  // ล็อกไม่ให้เลขหน้าเกินจำนวนหน้าจริง
  var totalPages = Math.ceil(st.list.length / st.limit) || 1;
  targetPage = Math.max(1, Math.min(targetPage || 1, totalPages));
  PAGINATION_STATE.adminApproval.page = targetPage;

  var startIndex = (targetPage - 1) * st.limit;
  var pageItems = st.list.slice(startIndex, startIndex + st.limit);

  var htmlA = '';
  pageItems.forEach(function(b) {
    htmlA += '<tr>' +
      '<td><strong style="color:var(--primary); font-variant-numeric:tabular-nums; white-space:nowrap;">' + escapeHtml(b.BookingID) + '</strong></td>' +
      '<td>' + escapeHtml(formatDisplayDateThai(b.Date)) + '<br><small style="color:var(--muted); font-variant-numeric:tabular-nums;"><i class="bi bi-clock"></i> ' + escapeHtml(b.StartTime) + '–' + escapeHtml(b.EndTime) + ' น.</small></td>' +
      '<td>' + escapeHtml(b.RoomName) + '</td>' +
      '<td><div style="font-weight:600; color:var(--ink); max-width:280px; line-height:1.4;">' + escapeHtml(b.Topic) + '</div></td>' +
      '<td>' +
        '<div style="font-weight:600; color:var(--ink);">' + escapeHtml(b.BookerName || '-') + '</div>' +
        '<small style="color:var(--muted);">' + escapeHtml(b.Department || '-') + '</small>' +
      '</td>' +
      '<td>' + b.Participants + ' คน</td>' +
      '<td style="white-space:nowrap;">' +
      '<button type="button" class="btn btn-success btn-sm" onclick="changeBookingStatus(\'' + escapeHtml(b.BookingID) + '\',\'อนุมัติ\')"><i class="bi bi-check-lg"></i> อนุมัติ</button> ' +
      '<button type="button" class="btn btn-danger btn-sm" onclick="rejectBookingPrompt(\'' + escapeHtml(b.BookingID) + '\')"><i class="bi bi-x-lg"></i> ไม่อนุมัติ</button> ' +
      '<button type="button" class="btn btn-light btn-sm" onclick="openBookingDetailModal(\'' + escapeHtml(b.BookingID) + '\')" title="ดูรายละเอียด"><i class="bi bi-eye"></i></button>' +
      '</td></tr>';
  });
  appBody.innerHTML = htmlA;

  renderPaginationBar('adminApprovalPagination', 'adminApproval', 'renderAdminApprovalTablePage');
}

/**
 * ฟังก์ชัน Live Search และกรองรายการจองทั้งหมด
 */
function filterAdminAllBookingsTable() {
  var qEl = document.getElementById('adminAllBookingsSearchQuery');
  var rEl = document.getElementById('adminAllBookingsRoomFilter');
  var sEl = document.getElementById('adminAllBookingsStatusFilter');

  var query = qEl ? qEl.value.toLowerCase().trim() : '';
  var roomFilter = rEl ? rEl.value.trim() : '';
  var statusFilter = sEl ? sEl.value.trim() : '';

  var filtered = windowAdminAllBookingsCache.filter(function(b) {
    // กรองตามห้องประชุม (เช็กทั้ง RoomName และ RoomID)
    if (roomFilter && String(b.RoomName || '').trim() !== roomFilter && String(b.RoomID || '').trim() !== roomFilter) {
      return false;
    }

    // กรองตามสถานะ
    var currentStatus = b.EffectiveStatus || b.Status;
    if (statusFilter && String(currentStatus).trim() !== statusFilter) {
      return false;
    }

    // ค้นหาตามคำ (รหัสจอง, หัวข้อ, ผู้จอง, กอง/สำนัก, เบอร์โทร, อีเมล)
    if (query) {
      var textMatch = [
        b.BookingID, b.Topic, b.BookerName, b.Department, b.RoomName, b.Phone, b.UserEmail
      ].join(' ').toLowerCase();
      if (textMatch.indexOf(query) === -1) return false;
    }

    return true;
  });

  PAGINATION_STATE.adminAllBookings.list = filtered;
  renderAdminAllBookingsTablePage(1);
}

/**
 * ปุ่มล้างการค้นหาและตัวกรอง
 */
function resetAdminAllBookingsFilter() {
  var qEl = document.getElementById('adminAllBookingsSearchQuery');
  var rEl = document.getElementById('adminAllBookingsRoomFilter');
  var sEl = document.getElementById('adminAllBookingsStatusFilter');

  if (qEl) qEl.value = '';
  if (rEl) rEl.value = '';
  if (sEl) sEl.value = '';

  filterAdminAllBookingsTable();
}

/**
 * ฟังก์ชันเรนเดอร์เนื้อหาตารางรายการจองทั้งหมดในระบบ (ดีไซน์ใหม่)
 */
function renderAdminAllBookingsTablePage(targetPage) {
  var st = PAGINATION_STATE.adminAllBookings;
  var allBody = document.getElementById('adminAllBookingsBody');
  if (!allBody) return;

  if (!st.list || st.list.length === 0) {
    allBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--muted); padding:24px;"><i class="bi bi-search" style="font-size:24px; color:#94a3b8; display:block; margin-bottom:6px;"></i>ไม่พบรายการจองที่ตรงกับเงื่อนไขการค้นหา</td></tr>';
    renderPaginationBar('adminAllBookingsPagination', 'adminAllBookings', 'renderAdminAllBookingsTablePage');
    return;
  }

  // ล็อกไม่ให้เลขหน้าเกินจำนวนหน้าจริง
  var totalPages = Math.ceil(st.list.length / st.limit) || 1;
  targetPage = Math.max(1, Math.min(targetPage || 1, totalPages));
  PAGINATION_STATE.adminAllBookings.page = targetPage;

  var startIndex = (targetPage - 1) * st.limit;
  var pageItems = st.list.slice(startIndex, startIndex + st.limit);

  var htmlAll = '';
  pageItems.forEach(function(b) {
    var thaiDate = formatDisplayDateThai(b.Date);
    var currentStatus = b.EffectiveStatus || b.Status;

    // ค้นหาสีห้องประชุม
    var roomObj = (STATE.rooms || []).find(function(r) {
      return String(r.RoomID).trim() === String(b.RoomID).trim() || r.RoomName === b.RoomName;
    });
    var roomColor = (roomObj && roomObj.Color) ? roomObj.Color : '#0f4c81';

    htmlAll += '<tr>' +
      '<td><strong style="color:var(--primary); font-variant-numeric:tabular-nums; white-space:nowrap;">' + escapeHtml(b.BookingID) + '</strong></td>' +
      '<td>' +
        '<div style="font-weight:600; color:var(--ink);">' + escapeHtml(thaiDate) + '</div>' +
        '<small style="color:var(--muted); font-variant-numeric:tabular-nums;"><i class="bi bi-clock"></i> ' + escapeHtml(b.StartTime) + '–' + escapeHtml(b.EndTime) + ' น.</small>' +
      '</td>' +
      '<td>' +
        '<div style="display:flex; align-items:center; gap:6px;">' +
          '<span style="width:8px; height:8px; border-radius:50%; background:' + escapeHtml(roomColor) + '; flex-shrink:0;"></span>' +
          '<span style="font-weight:600; color:var(--ink);">' + escapeHtml(b.RoomName) + '</span>' +
        '</div>' +
      '</td>' +
      '<td><div style="font-weight:600; color:var(--ink); max-width:280px; line-height:1.4;">' + escapeHtml(b.Topic) + '</div></td>' +
      '<td>' +
        '<div style="font-weight:600; color:var(--ink);">' + escapeHtml(b.BookerName || '-') + '</div>' +
        '<small style="color:var(--muted);">' + escapeHtml(b.Department || '-') + '</small>' +
      '</td>' +
      '<td style="text-align:center;">' + statusBadge(currentStatus) + '</td>' +
      '<td>' +
        '<select class="form-control" style="width:145px; min-height:34px; padding:3px 8px; font-size:12.5px; font-weight:600;" onchange="handleAdminBookingStatusSelect(this, \'' + escapeHtml(b.BookingID) + '\')">' +
          '<option value="">-- เปลี่ยนสถานะ --</option>' +
          '<option value="อนุมัติ">อนุมัติ</option>' +
          '<option value="ไม่อนุมัติ">ไม่อนุมัติ</option>' +
          '<option value="ยกเลิก">ยกเลิก</option>' +
          '<option value="เสร็จสิ้น">เสร็จสิ้น</option>' +
          '<option value="รออนุมัติ">รออนุมัติ</option>' +
        '</select>' +
      '</td>' +
      '<td style="text-align:center;">' +
        '<button type="button" class="btn btn-outline btn-sm" style="padding:4px 8px; min-height:32px;" onclick="openBookingDetailModal(\'' + escapeHtml(b.BookingID) + '\')" title="ดูรายละเอียด & QR Code">' +
          '<i class="bi bi-eye"></i>' +
        '</button>' +
      '</td>' +
    '</tr>';
  });

  allBody.innerHTML = htmlAll;

  renderPaginationBar('adminAllBookingsPagination', 'adminAllBookings', 'renderAdminAllBookingsTablePage');
}

/**
 * ตัวช่วยจัดการการเลือกเปลี่ยนสถานะในตาราง Admin (ถ้าเลือก 'ไม่อนุมัติ' ให้ถามเหตุผล)
 */
function handleAdminBookingStatusSelect(selectEl, bookingId) {
  var newStatus = selectEl.value;
  if (!newStatus) return;
  selectEl.value = ''; // รีเซ็ตค่าดรอปดาวน์กลับ

  if (newStatus === 'ไม่อนุมัติ') {
    if (typeof rejectBookingPrompt === 'function') {
      rejectBookingPrompt(bookingId);
    } else {
      changeBookingStatus(bookingId, newStatus);
    }
  } else {
    changeBookingStatus(bookingId, newStatus);
  }
}
function changeBookingStatus(bookingId, newStatus, remark) {
  setLoading(true, 'กำลังอัปเดตสถานะ...');
  callGas('updateBookingStatus', STATE.token, bookingId, newStatus, remark || '')
    .then(function(res) {
      Swal.fire({ icon: 'success', title: 'อัปเดตสถานะสำเร็จ', text: res.message, confirmButtonColor: '#0f4c81', timer: 2000 });
      loadAdminBookings();
      refreshBadgesImmediately();
    })
    .catch(function(err) { Swal.fire({ icon: 'error', title: 'ไม่สามารถอัปเดตสถานะได้', text: err.message, confirmButtonColor: '#0f4c81' }); })
    .finally(function() { setLoading(false); });
}

function rejectBookingPrompt(bookingId) {
  Swal.fire({
    title: 'ระบุเหตุผลที่ไม่อนุมัติ',
    input: 'textarea',
    inputPlaceholder: 'กรอกเหตุผลหรือคำชี้แจงเพิ่มเติม (ไม่บังคับ)...',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันไม่อนุมัติ',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      changeBookingStatus(bookingId, 'ไม่อนุมัติ', result.value || '');
    }
  });
}

function loadAdminRooms() {
  callGas('getRooms', true)
    .then(function(res) {
      var list = res.data || [];
      window._adminRoomsCache = list;
      var tbody = document.getElementById('adminRoomsBody');
      if (!tbody) return;

      var html = '';
      list.forEach(function(r) {
        html += '<tr>' +
          '<td><img src="' + escapeHtml(r.ImageURL || '') + '" style="width:54px; height:38px; object-fit:cover; border-radius:6px; background:#e2e8f0;"></td>' +
          '<td>' + escapeHtml(r.RoomID) + '</td>' +
          '<td><strong>' + escapeHtml(r.RoomName) + '</strong></td>' +
          '<td>' + escapeHtml(r.Building) + ' ' + escapeHtml(r.Floor) + '</td>' +
          '<td>' + r.Capacity + ' คน</td>' +
          '<td>' + escapeHtml(r.Status) + '</td>' +
          '<td style="white-space:nowrap;">' +
          '<button class="btn btn-outline btn-sm" onclick="openRoomModal(\'' + escapeHtml(r.RoomID) + '\')"><i class="bi bi-pencil"></i></button> ' +
          '<button class="btn btn-danger btn-sm" onclick="removeRoom(\'' + escapeHtml(r.RoomID) + '\')"><i class="bi bi-trash"></i></button>' +
          '</td></tr>';
      });
      tbody.innerHTML = html;
    })
    .catch(function(err) { showToast(err.message, 'error'); });
}

function openRoomModal(roomId) {
  STATE.pendingRoomImage = null;
  document.getElementById('roomForm').reset();
  document.getElementById('rmPreviewWrap').style.display = 'none';

  if (roomId && window._adminRoomsCache) {
    var r = window._adminRoomsCache.find(function(x) { return x.RoomID === roomId; });
    if (r) {
      document.getElementById('roomModalTitle').textContent = 'แก้ไขห้องประชุม: ' + r.RoomName;
      document.getElementById('rmId').value = r.RoomID;
      document.getElementById('rmName').value = r.RoomName;
      document.getElementById('rmBuilding').value = r.Building;
      document.getElementById('rmFloor').value = r.Floor;
      document.getElementById('rmCapacity').value = r.Capacity;
      document.getElementById('rmStatus').value = r.Status;
      document.getElementById('rmResponsible').value = r.Responsible;
      document.getElementById('rmColor').value = r.Color || '#0284c7';
      document.getElementById('rmEquipment').value = r.Equipment;
      document.getElementById('rmDesc').value = r.Description;
      document.getElementById('rmImageUrl').value = r.ImageURL;
      updateRoomImagePreview(r.ImageURL);
    }
  } else {
    document.getElementById('roomModalTitle').textContent = 'เพิ่มห้องประชุมใหม่';
    document.getElementById('rmId').value = '';
  }
  openModal('roomModal');
}

function handleRoomImageSelect(e) {
  var file = e.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(ev) {
    var img = new Image();
    img.onload = function() {
      var maxW = 1200;
      var scale = img.width > maxW ? (maxW / img.width) : 1;
      var canvas = document.createElement('canvas');
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      var compressed = canvas.toDataURL('image/jpeg', 0.82);

      STATE.pendingRoomImage = { base64: compressed, fileName: file.name, mimeType: 'image/jpeg' };
      updateRoomImagePreview(compressed);
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function updateRoomImagePreview(url) {
  var wrap = document.getElementById('rmPreviewWrap');
  var img = document.getElementById('rmPreviewImg');
  if (url) { img.src = url; wrap.style.display = 'block'; }
  else { wrap.style.display = 'none'; }
}

function submitRoomForm(e) {
  e.preventDefault();
  setLoading(true, 'กำลังบันทึกข้อมูลและรูปภาพ...');
  var payload = {
    RoomID: document.getElementById('rmId').value,
    RoomName: document.getElementById('rmName').value,
    Building: document.getElementById('rmBuilding').value,
    Floor: document.getElementById('rmFloor').value,
    Capacity: Number(document.getElementById('rmCapacity').value),
    Status: document.getElementById('rmStatus').value,
    Responsible: document.getElementById('rmResponsible').value,
    Color: document.getElementById('rmColor').value,
    Equipment: document.getElementById('rmEquipment').value,
    Description: document.getElementById('rmDesc').value,
    ImageURL: document.getElementById('rmImageUrl').value
  };
  if (STATE.pendingRoomImage) {
    payload.imageBase64 = STATE.pendingRoomImage.base64;
    payload.imageFileName = STATE.pendingRoomImage.fileName;
    payload.imageMimeType = STATE.pendingRoomImage.mimeType;
  }

  callGas('saveRoom', STATE.token, payload)
    .then(function(res) {
      showToast(res.message, 'success');
      closeModal('roomModal');
      loadAdminRooms();
      return callGas('getRooms', false);
    })
    .then(function(roomsRes) {
      STATE.rooms = roomsRes.data || [];
      populateDropdowns();
    })
    .catch(function(err) { Swal.fire({ icon: 'error', title: 'บันทึกข้อมูลห้องไม่สำเร็จ', text: err.message, confirmButtonColor: '#0f4c81' }); })
    .finally(function() { setLoading(false); });
}

function removeRoom(roomId) {
  Swal.fire({
    title: 'ยืนยันการลบห้องประชุม?',
    text: 'รหัสห้อง: ' + roomId + ' (ข้อมูลห้องจะถูกลบออกจากระบบอย่างถาวร)',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันลบห้องประชุม',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true);
      callGas('deleteRoom', STATE.token, roomId)
        .then(function(res) { showToast(res.message, 'success'); loadAdminRooms(); })
        .catch(function(err) { Swal.fire({ icon: 'error', title: 'ไม่สามารถลบห้องได้', text: err.message, confirmButtonColor: '#0f4c81' }); })
        .finally(function() { setLoading(false); });
    }
  });
}

function loadAdminUsers() {
  callGas('getUsersList', STATE.token)
    .then(function(res) {
      var list = res.data || [];
      window._adminUsersCache = list;

      var pendingCount = list.filter(function(x) { return String(x.Status || '').trim() === 'รออนุมัติ'; }).length;
      updateAdminPendingBadge(pendingCount);

      PAGINATION_STATE.adminUsers.list = list;
      renderAdminUsersTablePage(1);
    })
    .catch(function(err) { showToast(err.message, 'error'); });
}

function renderAdminUsersTablePage(targetPage) {
  PAGINATION_STATE.adminUsers.page = targetPage;
  var st = PAGINATION_STATE.adminUsers;
  var tbody = document.getElementById('adminUsersBody');
  if (!tbody) return;

  if (!st.list || st.list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:16px;">ไม่พบข้อมูลผู้ใช้งาน</td></tr>';
    renderPaginationBar('adminUsersPagination', 'adminUsers', 'renderAdminUsersTablePage');
    return;
  }

  var startIndex = (targetPage - 1) * st.limit;
  var pageItems = st.list.slice(startIndex, startIndex + st.limit);

  var html = '';
  pageItems.forEach(function(u) {
    var stat = String(u.Status || '').trim();
    var isPending = (stat === 'รออนุมัติ');
    var badgeCls = isPending ? 'badge-pending' : (stat === 'ไม่อนุมัติ' ? 'badge-rejected' : (stat === 'Inactive' ? 'badge-cancelled' : 'badge-approved'));
    var statusBadgeHtml = '<span class="badge ' + badgeCls + '">' + escapeHtml(stat) + '</span>';

    var actionPendingBtns = isPending
      ? '<button type="button" class="btn btn-success btn-sm" onclick="approveUserAccount(\'' + escapeHtml(u.Email) + '\')"><i class="bi bi-check-lg"></i> อนุมัติ</button> ' +
        '<button type="button" class="btn btn-danger btn-sm" onclick="rejectUserAccount(\'' + escapeHtml(u.Email) + '\')"><i class="bi bi-x-lg"></i> ปฏิเสธ</button> '
      : '';

    html += '<tr>' +
      '<td>' + escapeHtml(u.Email) + '</td>' +
      '<td>' + escapeHtml(u.Name) + (u.Phone ? '<br><small style="color:var(--muted);"><i class="bi bi-telephone"></i> ' + escapeHtml(u.Phone) + '</small>' : '') + '</td>' +
      '<td>' + escapeHtml(u.Department || '-') + '</td>' +
      '<td><span class="badge badge-completed">' + escapeHtml(u.Role) + '</span></td>' +
      '<td>' + statusBadgeHtml + '</td>' +
      '<td style="white-space:nowrap;">' +
        actionPendingBtns +
        '<button type="button" class="btn btn-outline btn-sm" onclick="openUserModal(\'' + escapeHtml(u.Email) + '\')"><i class="bi bi-pencil"></i></button> ' +
        '<button type="button" class="btn btn-danger btn-sm" onclick="removeUser(\'' + escapeHtml(u.Email) + '\')"><i class="bi bi-trash"></i></button>' +
      '</td></tr>';
  });
  tbody.innerHTML = html;

  renderPaginationBar('adminUsersPagination', 'adminUsers', 'renderAdminUsersTablePage');
}

function approveUserAccount(email) {
  setLoading(true, 'กำลังอนุมัติบัญชีและส่งอีเมลแจ้งเตือน...');
  callGas('updateUserStatus', STATE.token, email, 'Active', '')
    .then(function(res) {
      Swal.fire({ icon: 'success', title: 'อนุมัติบัญชีสำเร็จ!', text: res.message || 'เปิดใช้งานบัญชีเรียบร้อยแล้ว', confirmButtonColor: '#0f4c81', timer: 2200 });
      loadAdminUsers();
      refreshBadgesImmediately();
    })
    .catch(function(err) { Swal.fire({ icon: 'error', title: 'ไม่สามารถอนุมัติได้', text: err.message, confirmButtonColor: '#0f4c81' }); })
    .finally(function() { setLoading(false); });
}

function rejectUserAccount(email) {
  Swal.fire({
    title: 'ปฏิเสธคำขอลงทะเบียนบัญชี?',
    text: 'อีเมล: ' + email,
    input: 'textarea',
    inputPlaceholder: 'ระบุเหตุผลที่ไม่อนุมัติ (ส่งทางอีเมลแจ้งผู้สมัคร - ไม่บังคับ)...',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันปฏิเสธและส่งอีเมล',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true, 'กำลังบันทึกและส่งอีเมลแจ้งผล...');
      callGas('updateUserStatus', STATE.token, email, 'ไม่อนุมัติ', result.value || '')
        .then(function(res) {
          Swal.fire({ icon: 'success', title: 'ดำเนินการเรียบร้อย', text: res.message, confirmButtonColor: '#0f4c81', timer: 2200 });
          loadAdminUsers();
          refreshBadgesImmediately();
        })
        .catch(function(err) { Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message, confirmButtonColor: '#0f4c81' }); })
        .finally(function() { setLoading(false); });
    }
  });
}

function openUserModal(email) {
  document.getElementById('userForm').reset();
  document.getElementById('usrEmail').readOnly = Boolean(email);
  if (email && window._adminUsersCache) {
    var u = window._adminUsersCache.find(function(x) { return x.Email === email; });
    if (u) {
      document.getElementById('usrEmail').value = u.Email;
      document.getElementById('usrName').value = u.Name;
      document.getElementById('usrDept').value = u.Department;
      document.getElementById('usrRole').value = u.Role;
      document.getElementById('usrStatus').value = u.Status;
      if (document.getElementById('usrPhone')) document.getElementById('usrPhone').value = u.Phone || '';
    }
  }
  openModal('userModal');
}

function submitUserForm(e) {
  e.preventDefault();
  setLoading(true);
  var payload = {
    Email: document.getElementById('usrEmail').value,
    Name: document.getElementById('usrName').value,
    Department: document.getElementById('usrDept').value,
    Role: document.getElementById('usrRole').value,
    Status: document.getElementById('usrStatus').value,
    Passcode: document.getElementById('usrPasscode').value
  };
  if (document.getElementById('usrPhone')) {
    payload.Phone = document.getElementById('usrPhone').value.trim();
  }

  callGas('saveUser', STATE.token, payload)
    .then(function(res) {
      showToast(res.message, 'success');
      closeModal('userModal');
      loadAdminUsers();
      refreshBadgesImmediately();
    })
    .catch(function(err) { Swal.fire({ icon: 'error', title: 'บันทึกข้อมูลผู้ใช้ไม่สำเร็จ', text: err.message, confirmButtonColor: '#0f4c81' }); })
    .finally(function() { setLoading(false); });
}

function removeUser(email) {
  Swal.fire({
    title: 'ยืนยันลบผู้ใช้งาน?',
    text: 'อีเมล: ' + email + ' จะถูกลบออกจากระบบอย่างถาวร',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันลบผู้ใช้',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true);
      callGas('deleteUser', STATE.token, email)
        .then(function(res) { showToast(res.message, 'success'); loadAdminUsers(); refreshBadgesImmediately(); })
        .catch(function(err) { Swal.fire({ icon: 'error', title: 'ไม่สามารถลบผู้ใช้งานได้', text: err.message, confirmButtonColor: '#0f4c81' }); })
        .finally(function() { setLoading(false); });
    }
  });
}
/**
 * อัปเดตและแสดงรูปภาพโลโก้ในจุดต่างๆ ของระบบ
 */
/**
 * อัปเดตและแสดงรูปภาพโลโก้เทศบาลแทนที่ไอคอนในทุกจุดของระบบ
 */
function updateSystemLogos(logoUrl) {
  var hasLogo = Boolean(logoUrl && String(logoUrl).trim().indexOf('http') === 0);
  var cleanUrl = hasLogo ? String(logoUrl).trim() : '';

  // 1. โลโก้ที่แถบ Sidebar ด้านข้าง (แทนที่ bi-building-fill-check)
  var sbImg = document.getElementById('sidebarLogoImg');
  var sbIcon = document.getElementById('sidebarLogoIcon');
  if (sbImg && sbIcon) {
    if (hasLogo) {
      sbImg.src = cleanUrl;
      sbImg.style.display = 'inline-block';
      sbIcon.style.display = 'none'; // ซ่อนไอคอนอาคาร
    } else {
      sbImg.style.display = 'none';
      sbIcon.style.display = 'inline-block'; // แสดงไอคอนอาคารสำรอง
    }
  }

  // 2. โลโก้ที่หัวข้อส่วน Footer ด้านล่าง (แทนที่ bi-building-fill-check)
  var ftImg = document.getElementById('footerLogoImg');
  var ftIcon = document.getElementById('footerLogoIcon');
  if (ftImg && ftIcon) {
    if (hasLogo) {
      ftImg.src = cleanUrl;
      ftImg.style.display = 'inline-block';
      ftIcon.style.display = 'none'; // ซ่อนไอคอนอาคาร
    } else {
      ftImg.style.display = 'none';
      ftIcon.style.display = 'inline-block'; // แสดงไอคอนอาคารสำรอง
    }
  }

  // 3. โลโก้หน้าจอ Kiosk Mode
  var kImg = document.getElementById('kioskLogoImg');
  if (kImg) {
    if (hasLogo) {
      kImg.src = cleanUrl;
      kImg.style.display = 'block';
    } else {
      kImg.style.display = 'none';
    }
  }

  // 4. โลโก้ในหน้าต่างเข้าสู่ระบบ (Login Modal)
  var lImg = document.getElementById('loginLogoImg');
  if (lImg) {
    if (hasLogo) {
      lImg.src = cleanUrl;
      lImg.style.display = 'block';
    } else {
      lImg.style.display = 'none';
    }
  }

  // 5. พรีวิวรูปภาพในหน้าต่างตั้งค่าระบบ (Admin Settings)
  var setPrev = document.getElementById('settingLogoPreview');
  var setUrlInput = document.getElementById('setLogoUrl');
  if (setPrev) {
    if (hasLogo) {
      setPrev.src = cleanUrl;
      setPrev.style.display = 'block';
    } else {
      setPrev.style.display = 'none';
    }
  }
  if (setUrlInput && (!setUrlInput.value || setUrlInput.value !== cleanUrl)) {
    setUrlInput.value = cleanUrl;
  }
}
/* ==========================================================================
 * Admin Settings: Seating Layouts Management
 * ======================================================================== */
var pendingLayoutImages = { diagram: null, photo: null };

function renderAdminLayoutsList() {
  var container = document.getElementById('adminLayoutsList');
  if (!container) return;

  var list = STATE.layouts || [];
  if (list.length === 0) {
    container.innerHTML = '<div style="color:var(--muted); padding:16px;">ยังไม่มีข้อมูลรูปแบบการจัดโต๊ะ</div>';
    return;
  }

  var html = '';
  list.forEach(function(l, idx) {
    var thumb = l.diagramUrl || l.photoUrl || 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=400';
    html += '<div style="border: 1px solid var(--border); border-radius: 10px; padding: 14px; background: var(--surface-subtle); display: flex; flex-direction: column; gap: 10px;">' +
      '<div style="display: flex; gap: 12px; align-items: flex-start;">' +
        '<img src="' + escapeHtml(thumb) + '" alt="' + escapeHtml(l.name) + '" style="width: 72px; height: 54px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border); flex-shrink: 0; background: #fff;">' +
        '<div style="min-width: 0; flex-grow: 1;">' +
          '<div style="font-weight: 700; color: var(--primary); font-size: 14.5px;">' + (idx + 1) + '. ' + escapeHtml(l.name) + '</div>' +
          '<div style="font-size: 12.5px; color: var(--muted); margin-top: 2px; line-height: 1.4;">' + escapeHtml(l.desc || '-') + '</div>' +
        '</div>' +
      '</div>' +
      '<div style="display: flex; justify-content: flex-end; gap: 8px; border-top: 1px dashed var(--border); padding-top: 10px; margin-top: auto;">' +
        '<button type="button" class="btn btn-outline btn-sm" onclick="openLayoutSettingModal(' + idx + ')"><i class="bi bi-pencil"></i> แก้ไข</button>' +
        '<button type="button" class="btn btn-danger btn-sm" onclick="deleteLayoutSetting(' + idx + ')"><i class="bi bi-trash"></i> ลบ</button>' +
      '</div>' +
    '</div>';
  });
  container.innerHTML = html;
}

function openLayoutSettingModal(index) {
  pendingLayoutImages = { diagram: null, photo: null };
  var form = document.getElementById('layoutSettingForm');
  if (form) form.reset();

  var diaPrev = document.getElementById('lyDiagramPreview');
  var phoPrev = document.getElementById('lyPhotoPreview');
  if (diaPrev) diaPrev.style.display = 'none';
  if (phoPrev) phoPrev.style.display = 'none';

  if (index !== undefined && index !== null && STATE.layouts && STATE.layouts[index]) {
    var l = STATE.layouts[index];
    document.getElementById('layoutSettingModalTitle').innerHTML = '<i class="bi bi-pencil-square"></i> แก้ไขรูปแบบ: ' + escapeHtml(l.name);
    document.getElementById('lyIndex').value = String(index);
    document.getElementById('lyId').value = l.id || '';
    document.getElementById('lyName').value = l.name || '';
    document.getElementById('lyDesc').value = l.desc || '';
    document.getElementById('lyDiagramUrl').value = l.diagramUrl || '';
    document.getElementById('lyPhotoUrl').value = l.photoUrl || '';

    if (l.diagramUrl && diaPrev) { diaPrev.src = l.diagramUrl; diaPrev.style.display = 'block'; }
    if (l.photoUrl && phoPrev) { phoPrev.src = l.photoUrl; phoPrev.style.display = 'block'; }
  } else {
    document.getElementById('layoutSettingModalTitle').innerHTML = '<i class="bi bi-plus-circle"></i> เพิ่มรูปแบบการจัดโต๊ะใหม่';
    document.getElementById('lyIndex').value = '';
    document.getElementById('lyId').value = '';
  }
  openModal('layoutSettingModal');
}

function previewLayoutInputUrl(mode) {
  var urlEl = document.getElementById(mode === 'diagram' ? 'lyDiagramUrl' : 'lyPhotoUrl');
  var prevEl = document.getElementById(mode === 'diagram' ? 'lyDiagramPreview' : 'lyPhotoPreview');
  if (!urlEl || !prevEl) return;
  var val = urlEl.value.trim();
  if (val.indexOf('http') === 0) {
    prevEl.src = val;
    prevEl.style.display = 'block';
  } else {
    prevEl.style.display = 'none';
  }
}

function handleLayoutImageSelect(e, mode) {
  var file = e.target.files[0];
  if (!file) return;

  var reader = new FileReader();
  reader.onload = function(ev) {
    var img = new Image();
    img.onload = function() {
      var maxW = 1000;
      var scale = img.width > maxW ? (maxW / img.width) : 1;
      var canvas = document.createElement('canvas');
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      var compressed = canvas.toDataURL('image/jpeg', 0.84);

      pendingLayoutImages[mode] = {
        base64: compressed,
        fileName: file.name,
        mimeType: 'image/jpeg'
      };

      var prevEl = document.getElementById(mode === 'diagram' ? 'lyDiagramPreview' : 'lyPhotoPreview');
      if (prevEl) {
        prevEl.src = compressed;
        prevEl.style.display = 'block';
      }
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function submitLayoutSettingForm(e) {
  e.preventDefault();
  var idxVal = document.getElementById('lyIndex').value;
  var name = document.getElementById('lyName').value.trim();
  if (!name) {
    showToast('กรุณาระบุชื่อรูปแบบการจัดโต๊ะ', 'warning');
    return;
  }

  var updatedList = (STATE.layouts || []).map(function(x) { return Object.assign({}, x); });
  var item = {
    id: document.getElementById('lyId').value.trim(),
    name: name,
    desc: document.getElementById('lyDesc').value.trim(),
    diagramUrl: document.getElementById('lyDiagramUrl').value.trim(),
    photoUrl: document.getElementById('lyPhotoUrl').value.trim()
  };

  if (pendingLayoutImages.diagram) {
    item.diagramBase64 = pendingLayoutImages.diagram.base64;
    item.diagramFileName = pendingLayoutImages.diagram.fileName;
    item.diagramMimeType = pendingLayoutImages.diagram.mimeType;
  }
  if (pendingLayoutImages.photo) {
    item.photoBase64 = pendingLayoutImages.photo.base64;
    item.photoFileName = pendingLayoutImages.photo.fileName;
    item.photoMimeType = pendingLayoutImages.photo.mimeType;
  }

  if (idxVal !== '') {
    updatedList[parseInt(idxVal, 10)] = item;
  } else {
    updatedList.push(item);
  }

  setLoading(true, 'กำลังบันทึกรูปแบบการจัดโต๊ะ...');
  callGas('saveSeatingLayouts', STATE.token, { layouts: updatedList })
    .then(function(res) {
      STATE.layouts = res.data || updatedList;
      pendingLayoutImages = { diagram: null, photo: null };
      closeModal('layoutSettingModal');
      renderAdminLayoutsList();
      renderBookingLayoutCards();
      Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ!', text: res.message, confirmButtonColor: '#0f4c81', timer: 1800 });
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'ไม่สามารถบันทึกได้', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() { setLoading(false); });
}

function deleteLayoutSetting(index) {
  if (!STATE.layouts || STATE.layouts.length <= 1) {
    Swal.fire({ icon: 'warning', title: 'ไม่สามารถลบได้', text: 'ระบบต้องมีรูปแบบการจัดโต๊ะอย่างน้อย 1 รูปแบบ', confirmButtonColor: '#0f4c81' });
    return;
  }
  var target = STATE.layouts[index];
  if (!target) return;

  Swal.fire({
    title: 'ยืนยันลบรูปแบบการจัดโต๊ะ?',
    text: 'ต้องการลบ "' + target.name + '" ออกจากตัวเลือกหรือไม่?',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันลบ',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      var updatedList = STATE.layouts.filter(function(_, i) { return i !== index; });
      setLoading(true, 'กำลังลบรูปแบบการจัดโต๊ะ...');
      callGas('saveSeatingLayouts', STATE.token, { layouts: updatedList })
        .then(function(res) {
          STATE.layouts = res.data || updatedList;
          renderAdminLayoutsList();
          renderBookingLayoutCards();
          showToast('ลบรูปแบบการจัดโต๊ะเรียบร้อยแล้ว', 'success');
        })
        .catch(function(err) {
          Swal.fire({ icon: 'error', title: 'ไม่สามารถลบได้', text: err.message, confirmButtonColor: '#0f4c81' });
        })
        .finally(function() { setLoading(false); });
    }
  });
}

function resetLayoutsToDefault() {
  Swal.fire({
    title: 'คืนค่ารูปแบบผังโต๊ะเริ่มต้น?',
    text: 'ระบบจะคืนค่ารูปแบบผังโต๊ะทั้ง 5 แบบกลับเป็นค่ามาตรฐานเริ่มต้น',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#0f4c81',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันคืนค่า',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      setLoading(true, 'กำลังคืนค่าเริ่มต้น...');
      callGas('saveSeatingLayouts', STATE.token, { resetDefault: true })
        .then(function(res) {
          STATE.layouts = res.data || DEFAULT_LAYOUTS;
          renderAdminLayoutsList();
          renderBookingLayoutCards();
          showToast('คืนค่ารูปแบบเริ่มต้นเรียบร้อยแล้ว', 'success');
        })
        .catch(function(err) {
          Swal.fire({ icon: 'error', title: 'ไม่สามารถคืนค่าได้', text: err.message, confirmButtonColor: '#0f4c81' });
        })
        .finally(function() { setLoading(false); });
    }
  });
}
/* ==========================================================================
 * Admin Settings: Meeting Types & Auto-Layout Mapping
 * ======================================================================== */
function renderAdminMeetingTypesList() {
  var tbody = document.getElementById('adminMeetingTypesList');
  if (!tbody) return;

  var list = (STATE.meetingTypes && STATE.meetingTypes.length > 0) ? STATE.meetingTypes : DEFAULT_MEETING_TYPES;
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--muted); padding:16px;">ยังไม่มีข้อมูลลักษณะการประชุม</td></tr>';
    return;
  }

  var html = '';
  list.forEach(function(mt, idx) {
    var layoutBadge = '<span class="badge badge-cancelled">ไม่กำหนดอัตโนมัติ</span>';
    if (mt.defaultLayoutId) {
      var foundLayout = (STATE.layouts || []).find(function(l) {
        return l.id === mt.defaultLayoutId || l.name === mt.defaultLayoutId;
      });
      if (foundLayout) {
        layoutBadge = '<span class="badge badge-approved"><i class="bi bi-grid-3x3-gap"></i> ' + escapeHtml(foundLayout.name) + '</span>';
      } else {
        layoutBadge = '<span class="badge badge-pending">ไม่พบผังโต๊ะ (กรุณาแก้ไข)</span>';
      }
    }

    html += '<tr>' +
      '<td class="tabular"><strong>' + (idx + 1) + '</strong></td>' +
      '<td><code>' + escapeHtml(mt.value) + '</code></td>' +
      '<td>' + escapeHtml(mt.label || mt.value) + '</td>' +
      '<td>' + layoutBadge + '</td>' +
      '<td style="white-space:nowrap;">' +
        '<button type="button" class="btn btn-outline btn-sm" onclick="openMeetingTypeModal(' + idx + ')"><i class="bi bi-pencil"></i> แก้ไข</button> ' +
        '<button type="button" class="btn btn-danger btn-sm" onclick="deleteMeetingType(' + idx + ')"><i class="bi bi-trash"></i> ลบ</button>' +
      '</td>' +
    '</tr>';
  });
  tbody.innerHTML = html;
}

function openMeetingTypeModal(index) {
  var form = document.getElementById('meetingTypeForm');
  if (form) form.reset();

  var layoutSel = document.getElementById('mtLayoutId');
  if (layoutSel) {
    var lOpts = '<option value="">-- ไม่แนะนำอัตโนมัติ --</option>';
    (STATE.layouts || []).forEach(function(l) {
      lOpts += '<option value="' + escapeHtml(l.id) + '">' + escapeHtml(l.name) + '</option>';
    });
    layoutSel.innerHTML = lOpts;
  }

  var list = (STATE.meetingTypes && STATE.meetingTypes.length > 0) ? STATE.meetingTypes : DEFAULT_MEETING_TYPES;
  if (index !== undefined && index !== null && list[index]) {
    var mt = list[index];
    document.getElementById('meetingTypeModalTitle').innerHTML = '<i class="bi bi-pencil-square"></i> แก้ไขลักษณะการประชุม';
    document.getElementById('mtIndex').value = String(index);
    document.getElementById('mtValue').value = mt.value || '';
    document.getElementById('mtLabel').value = mt.label || '';
    if (layoutSel) layoutSel.value = mt.defaultLayoutId || '';
  } else {
    document.getElementById('meetingTypeModalTitle').innerHTML = '<i class="bi bi-plus-circle"></i> เพิ่มลักษณะการประชุมใหม่';
    document.getElementById('mtIndex').value = '';
  }
  openModal('meetingTypeModal');
}

function submitMeetingTypeForm(e) {
  e.preventDefault();
  var idxVal = document.getElementById('mtIndex').value;
  var val = document.getElementById('mtValue').value.trim();
  var lbl = document.getElementById('mtLabel').value.trim();
  var layoutId = document.getElementById('mtLayoutId').value;

  if (!val || !lbl) {
    showToast('กรุณากรอกข้อมูลให้ครบถ้วน', 'warning');
    return;
  }

  var baseList = (STATE.meetingTypes && STATE.meetingTypes.length > 0) ? STATE.meetingTypes : DEFAULT_MEETING_TYPES;
  var updatedList = baseList.map(function(x) { return Object.assign({}, x); });

  var isDup = updatedList.some(function(x, i) {
    if (idxVal !== '' && i === parseInt(idxVal, 10)) return false;
    return String(x.value).trim().toLowerCase() === val.toLowerCase();
  });
  if (isDup) {
    Swal.fire({ icon: 'warning', title: 'รหัสประเภทซ้ำ', text: 'มีรหัส "' + val + '" อยู่ในระบบแล้ว', confirmButtonColor: '#0f4c81' });
    return;
  }

  var item = { value: val, label: lbl, defaultLayoutId: layoutId };
  if (idxVal !== '') {
    updatedList[parseInt(idxVal, 10)] = item;
  } else {
    updatedList.push(item);
  }

  setLoading(true, 'กำลังบันทึกลักษณะการประชุม...');
  callGas('saveMeetingTypes', STATE.token, { meetingTypes: updatedList })
    .then(function(res) {
      STATE.meetingTypes = res.data || updatedList;
      closeModal('meetingTypeModal');
      renderAdminMeetingTypesList();
      populateMeetingTypeDropdown();
      Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ!', text: res.message, confirmButtonColor: '#0f4c81', timer: 1800 });
    })
    .catch(function(err) {
      Swal.fire({ icon: 'error', title: 'ไม่สามารถบันทึกได้', text: err.message, confirmButtonColor: '#0f4c81' });
    })
    .finally(function() { setLoading(false); });
}

function deleteMeetingType(index) {
  var list = (STATE.meetingTypes && STATE.meetingTypes.length > 0) ? STATE.meetingTypes : DEFAULT_MEETING_TYPES;
  if (list.length <= 1) {
    Swal.fire({ icon: 'warning', title: 'ไม่สามารถลบได้', text: 'ระบบต้องมีลักษณะการประชุมอย่างน้อย 1 ประเภท', confirmButtonColor: '#0f4c81' });
    return;
  }
  var target = list[index];
  if (!target) return;

  Swal.fire({
    title: 'ยืนยันลบลักษณะการประชุม?',
    text: 'ต้องการลบ "' + (target.label || target.value) + '" หรือไม่?',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ยืนยันลบ',
    cancelButtonText: 'ยกเลิก'
  }).then(function(result) {
    if (result.isConfirmed) {
      var updatedList = list.filter(function(_, i) { return i !== index; });
      setLoading(true, 'กำลังลบลักษณะการประชุม...');
      callGas('saveMeetingTypes', STATE.token, { meetingTypes: updatedList })
        .then(function(res) {
          STATE.meetingTypes = res.data || updatedList;
          renderAdminMeetingTypesList();
          populateMeetingTypeDropdown();
          showToast('ลบลักษณะการประชุมเรียบร้อยแล้ว', 'success');
        })
        .catch(function(err) {
          Swal.fire({ icon: 'error', title: 'ไม่สามารถลบได้', text: err.message, confirmButtonColor: '#0f4c81' });
        })
        .finally(function() { setLoading(false); });
    }
  });
}
/* ==========================================================================
 * PWA (Progressive Web App) Installer & Floating Pill Logic (บังคับแสดงตลอดเวลา)
 * ======================================================================== */
var deferredPwaPrompt = null;

function isRunningAsPwa() {
  var urlParams = new URLSearchParams(window.location.search);
  return (
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) ||
    (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) ||
    (window.navigator.standalone === true) ||
    (urlParams.get('pwa') === 'true')
  );
}

function hidePwaPillCompletely() {
  var pill = document.getElementById('pwaInstallPill');
  if (pill) {
    pill.classList.remove('show');
    pill.style.display = 'none';
  }
}

window.addEventListener('beforeinstallprompt', function(e) {
  e.preventDefault();
  deferredPwaPrompt = e;
});

window.addEventListener('appinstalled', function() {
  deferredPwaPrompt = null;
  localStorage.setItem('PWA_INSTALLED_FLAG', 'true');
  hidePwaPillCompletely();
});

document.addEventListener('DOMContentLoaded', function() {
  // หากเปิดผ่านไอคอนแอปที่ติดตั้งแล้ว (Standalone / Home Screen) ให้ซ่อนปุ่มติดตั้งทันที
  if (isRunningAsPwa()) {
    localStorage.setItem('PWA_INSTALLED_FLAG', 'true');
    hidePwaPillCompletely();
    return;
  }

  setTimeout(function() {
    if (isRunningAsPwa()) {
      hidePwaPillCompletely();
      return;
    }
    var dismissed = sessionStorage.getItem('PWA_PILL_DISMISSED');
    if (!dismissed) {
      var pill = document.getElementById('pwaInstallPill');
      if (pill) {
        pill.style.display = 'flex';
        pill.classList.add('show');
      }
    }
  }, 900);
});

function triggerPwaInstall() {
  if (deferredPwaPrompt) {
    // ถ้า Event พร้อมแล้ว ให้เรียกหน้าต่างติดตั้งของเบราว์เซอร์ขึ้นมาทันที
    deferredPwaPrompt.prompt();
    deferredPwaPrompt.userChoice.then(function(choiceResult) {
      if (choiceResult.outcome === 'accepted') {
        console.log('User accepted the PWA install prompt');
      }
      deferredPwaPrompt = null;
      dismissPwaPill();
    });
  } else {
    // 🟢 กรณีที่เบราว์เซอร์ยังไม่ยิง Event อัตโนมัติ (เช่น เพิ่งโหลดหน้าเว็บ)
    // ให้ตรวจสอบว่าเบราว์เซอร์รองรับ PWA หรือไม่ หรือแนะนำวิธีติดตั้งที่มุมขวาบนของจอ
    var isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    
    if (isMobile) {
      Swal.fire({
        icon: 'info',
        title: '📱 วิธีเพิ่มเป็นแอปบนมือถือ',
        html: '<div style="text-align: left; font-size: 14px; line-height: 1.6;">' +
              '<strong>สำหรับ iOS (Safari):</strong> แตะปุ่มแชร์ ➔ เลือก <em>"เพิ่มไปยังหน้าจอโฮม"</em><br><br>' +
              '<strong>สำหรับ Android (Chrome):</strong> แตะเมนู (จุดสามจุดมุมบนขวา) ➔ เลือก <em>"ติดตั้งแอป"</em> หรือ <em>"เพิ่มลงในหน้าจอหลัก"</em>' +
              '</div>',
        confirmButtonColor: '#0f4c81',
        confirmButtonText: 'เข้าใจแล้ว'
      });
    } else {
      // สำหรับคอมพิวเตอร์ (Windows/macOS) ให้แนะนำมองหาไอคอนติดตั้งที่แถบ URL ด้านบนขวา
      Swal.fire({
        icon: 'info',
        title: '💻 วิธีติดตั้งบนเดสก์ท็อป',
        html: '<div style="text-align: left; font-size: 14px; line-height: 1.6;">' +
              'คุณสามารถติดตั้งระบบนี้เป็นแอปเดสก์ท็อปได้ง่ายๆ โดย:<br><br>' +
              '1. มองหาไอคอนรูปจอคอมพิวเตอร์ที่มีลูกศรชี้ลง 🖥️ หรือสัญลักษณ์ <strong>(+)</strong> ที่มุมขวาของช่องกรอก URL (Address Bar) ด้านบน<br>' +
              '2. หรือคลิกที่เมนูเบราว์เซอร์ (จุดสามจุดมุมบนขวา) ➔ เลือก <strong>"ติดตั้งระบบจองห้องประชุม..." (Install app)</strong>' +
              '</div>',
        confirmButtonColor: '#0f4c81',
        confirmButtonText: 'รับทราบ'
      });
    }
  }
}

function dismissPwaPill() {
  var pill = document.getElementById('pwaInstallPill');
  if (pill) {
    pill.classList.remove('show');
  }
  sessionStorage.setItem('PWA_PILL_DISMISSED', 'true');
}

// ลงทะเบียน Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('./sw.js').then(function(registration) {
      console.log('ServiceWorker registration successful with scope: ', registration.scope);
    }, function(err) {
      console.log('ServiceWorker registration failed: ', err);
    });
  });
}
/* ==========================================================================
 * System Changelog & Version History Modal
 * ======================================================================== */
function showChangelogModal() {
  var changelogHtml = [
    '<div style="text-align: left; font-size: 13.5px; max-height: 420px; overflow-y: auto; padding-right: 6px; line-height: 1.65; color: #334155;">',
      
      // เวอร์ชัน v1.4.2 (ล่าสุด)
      '<div style="border-left: 3px solid #0284c7; padding-left: 14px; margin-bottom: 18px;">',
        '<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">',
          '<strong style="font-size: 15px; color: #0f4c81;">v1.4.2</strong>',
          '<span style="background: #e0f2fe; color: #0369a1; font-size: 11px; padding: 1px 7px; border-radius: 999px; font-weight: 700;">ล่าสุด</span>',
          '<small style="color: #64748b;">(ธันวาคม 2569)</small>',
        '</div>',
        '<ul style="margin: 0; padding-left: 18px; color: #475569;">',
          '<li>เพิ่มแสดงผลปฏิทินแบบไทย-จีน และแสดงวันสำคัญ</li>',
          '<li>เพิ่มแสดงผลการจองแบบปฏิทิน ที่หน้า Dashboard</li>',
          '<li>เพิ่มหน้า รายงานการใช้ห้องประชุม </li>',
          '<li>เพิ่มการแสดงผลหน้า Dashboard "สถานะห้อง"และ"การประชุมที่กำลังจะมาถึง"</li>',
          '<li>เพิ่มการแสดงผลตารางห้องประชุม แบบ ไทม์ไลน์ และสามารถคลิกเลือกช่วงเวลาเพื่อดูรายละเอียดการจองห้อง หรือเลือกช่วงที่ว่างเพื่อไปยังหน้าจองห้องได้</li>',
          '<li>เพิ่มส่วน Footer มาตรฐาน แสดงข้อมูลหน่วยงาน ผู้พัฒนา และลิงก์โซเชียลมีเดีย</li>',
          '<li>เพิ่มระบบติดตั้งเป็นแอป (PWA) บนเดสก์ท็อปและหน้าจอโฮมมือถือ พร้อมปุ่มลอยสไตล์ Pill</li>',
          '<li>รองรับการคงสถานะเข้าสู่ระบบต่อเนื่อง (Persistent Session) 30 วัน ทั้ง Email/PIN และ Google</li>',
          '<li>เพิ่มระบบตั้งค่าลักษณะการประชุม และการจับคู่แนะนำผังโต๊ะอัตโนมัติใน Admin Settings</li>',
          '<li>ปรับปรุง UI ด้วยมาตรฐาน taste-design และเพิ่ม Skeleton Loading ในหน้า Dashboard</li>',
          '<li>ย้ายการตั้งค่ารูปแบบผังโต๊ะและเก้าอี้ ให้เพิ่ม/ลบ/แก้ไขผ่าน Admin Settings ได้โดยตรง</li>',
        '</ul>',
      '</div>',

      // เวอร์ชัน v1.3.0
      '<div style="border-left: 3px solid #0d9488; padding-left: 14px; margin-bottom: 18px;">',
        '<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">',
          '<strong style="font-size: 15px; color: #0f4c81;">v1.3.0</strong>',
          '<small style="color: #64748b;">(พฤศจิกายน 2569)</small>',
        '</div>',
        '<ul style="margin: 0; padding-left: 18px; color: #475569;">',
          '<li>เพิ่มหน้าจอ Kiosk Mode แสดงผลขึ้นจอภาพหน้าห้องแบบ Fullscreen เรียลไทม์ พร้อมรายการจองถัดไป</li>',
          '<li>ระบบกำหนดจำนวนรายการจองถัดไปใน Kiosk ได้ผ่านหน้าตั้งค่าระบบ (Settings)</li>',
          '<li>รองรับการอัปโหลดรูปภาพตราสัญลักษณ์/โลโก้เทศบาล และแสดงผลอัตโนมัติทุกจุด</li>',
        '</ul>',
      '</div>',

      // เวอร์ชัน v1.2.0
      '<div style="border-left: 3px solid #16a34a; padding-left: 14px; margin-bottom: 18px;">',
        '<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">',
          '<strong style="font-size: 15px; color: #0f4c81;">v1.2.0</strong>',
          '<small style="color: #64748b;">(พฤศจิกายน 2569)</small>',
        '</div>',
        '<ul style="margin: 0; padding-left: 18px; color: #475569;">',
          '<li>เพิ่มกราฟสถิติการใช้งานแยกตามหน่วยงาน (Horizontal Bar) บนหน้า Dashboard</li>',
          '<li>ปรับปรุงกล่องตรวจสอบสถานะห้องว่างสด (Real-time Live Banner) พร้อมช่วงเวลาแนะนำ</li>',
          '<li>ปรับปรุงตัวเลข Badge เมนูรายการของฉัน ให้นับเฉพาะรายการที่รออนุมัติอย่างถูกต้อง</li>',
        '</ul>',
      '</div>',

      // เวอร์ชัน v1.1.0
      '<div style="border-left: 3px solid #8b5cf6; padding-left: 14px; margin-bottom: 18px;">',
        '<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">',
          '<strong style="font-size: 15px; color: #0f4c81;">v1.1.0</strong>',
          '<small style="color: #64748b;">(พฤศจิกายน 2569)</small>',
        '</div>',
        '<ul style="margin: 0; padding-left: 18px; color: #475569;">',
          '<li>ย้ายสถาปัตยกรรมสู่ Decoupled / Headless GAS โฮสต์บน GitHub Pages สื่อสารผ่าน fetch API</li>',
          '<li>ระบบ Hybrid Authentication รองรับ Email/PIN SHA-256 และ Google Identity Services (GIS)</li>',
          '<li>ปฏิทิน Flatpickr ภาษาไทย แสดงปี พ.ศ. และ FullCalendar รองรับมุมมอง Month, Week, Day, List</li>',
          '<li>ผังโต๊ะประชุม 5 รูปแบบ สลับดูแปลนและภาพจริง พร้อมพิมพ์ใบขอใช้ห้องประชุม (PDF) และ QR Code</li>',
        '</ul>',
      '</div>',

      // เวอร์ชัน v1.0.0
      '<div style="border-left: 3px solid #cbd5e1; padding-left: 14px;">',
        '<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">',
          '<strong style="font-size: 14.5px; color: #64748b;">v1.0.0</strong>',
          '<small style="color: #94a3b8;">(ริเริ่มโครงการ)</small>',
        '</div>',
        '<p style="margin: 0; color: #64748b; font-size: 13px;">ระบบจองห้องประชุมเริ่มต้น, ระบบอนุมัติคำขอ, ซิงค์ Google Calendar และแจ้งเตือนทางอีเมลอัตโนมัติ</p>',
      '</div>',

    '</div>'
  ].join('');

  Swal.fire({
    title: '📋 บันทึกการปรับปรุงระบบ (Changelog)',
    html: changelogHtml,
    icon: 'info',
    confirmButtonColor: '#0f4c81',
    confirmButtonText: 'ปิดหน้าต่าง',
    width: '600px'
  });
}
/* ==========================================================================
* Meeting Room Usage Report View Controller
* ======================================================================== */
var RPT_INITIALIZED = false;
var rptChartMonthInstance = null;
var rptChartDayInstance = null;

function initUsageReportView() {
if (!RPT_INITIALIZED) {
 // กำหนดค่าเริ่มต้นเป็น "เดือนนี้"
 var now = new Date();
 var y = now.getFullYear();
 var m = ('0' + (now.getMonth() + 1)).slice(-2);
 var startOfMonth = y + '-' + m + '-01';
 var lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
 var endOfMonth = y + '-' + m + '-' + ('0' + lastDay).slice(-2);

 var startInput = document.getElementById('reportStartDate');
 var endInput = document.getElementById('reportEndDate');
 if (startInput) startInput.value = startOfMonth;
 if (endInput) endInput.value = endOfMonth;

 if (typeof initModernThaiCalendar === 'function') {
   initModernThaiCalendar('reportStartDate', function(selectedDate) {
     clearReportPresetActive_();
   }, true);

   initModernThaiCalendar('reportEndDate', function(selectedDate) {
     clearReportPresetActive_();
   }, true);
 }
 RPT_INITIALIZED = true;
}

loadUsageReportData();
}

function clearReportPresetActive_() {
document.querySelectorAll('.report-preset-btn').forEach(function(b) {
 b.classList.remove('active');
});
}

function setReportDatePreset(preset, btn) {
clearReportPresetActive_();
if (btn) btn.classList.add('active');

var now = new Date();
var startStr = '';
var endStr = '';

if (preset === 'thisMonth') {
 var y = now.getFullYear();
 var m = ('0' + (now.getMonth() + 1)).slice(-2);
 startStr = y + '-' + m + '-01';
 var lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
 endStr = y + '-' + m + '-' + ('0' + lastDay).slice(-2);
} else if (preset === 'lastMonth') {
 var prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
 var py = prevMonthDate.getFullYear();
 var pm = ('0' + (prevMonthDate.getMonth() + 1)).slice(-2);
 startStr = py + '-' + pm + '-01';
 var pLastDay = new Date(py, prevMonthDate.getMonth() + 1, 0).getDate();
 endStr = py + '-' + pm + '-' + ('0' + pLastDay).slice(-2);
} else if (preset === 'fiscalYear') {
 // ปีงบประมาณไทย: 1 ต.ค. (ปีก่อนหน้า) ถึง 30 ก.ย. (ปีงบประมาณปัจจุบัน)
 var curMonth = now.getMonth() + 1;
 var curYear = now.getFullYear();
 var fyStartYear = (curMonth >= 10) ? curYear : curYear - 1;
 var fyEndYear = fyStartYear + 1;
 startStr = fyStartYear + '-10-01';
 endStr = fyEndYear + '-09-30';
}

var sInp = document.getElementById('reportStartDate');
var eInp = document.getElementById('reportEndDate');
if (sInp) {
 sInp.value = startStr;
 if (sInp._flatpickr) {
   sInp._flatpickr.setDate(startStr, false);
   if (typeof formatFlatpickrThaiYear_ === 'function') formatFlatpickrThaiYear_(sInp._flatpickr);
 }
}
if (eInp) {
 eInp.value = endStr;
 if (eInp._flatpickr) {
   eInp._flatpickr.setDate(endStr, false);
   if (typeof formatFlatpickrThaiYear_ === 'function') formatFlatpickrThaiYear_(eInp._flatpickr);
 }
}

loadUsageReportData();
}

/**
 * ตัวช่วยแปลงข้อความวันที่หน้าจอเป็น YYYY-MM-DD (ค.ศ.) สำหรับส่งให้ API
 */
function normalizeDateInputToIso_(inputElementId) {
  var el = document.getElementById(inputElementId);
  if (!el) return "";

  // ถ้าใช้ Flatpickr ให้ดึงจาก selectedDates โดยตรง
  if (el._flatpickr && el._flatpickr.selectedDates && el._flatpickr.selectedDates.length > 0) {
    var d = el._flatpickr.selectedDates[0];
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }

  var s = String(el.value || "").trim();
  // ถ้าเป็น DD/MM/YYYY เช่น 01/12/2026 หรือ 01/12/2569
  var dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    var day = ("0" + dmy[1]).slice(-2);
    var month = ("0" + dmy[2]).slice(-2);
    var year = parseInt(dmy[3], 10);
    if (year > 2400) year -= 543;
    return year + "-" + month + "-" + day;
  }

  // ถ้าเป็น YYYY-MM-DD
  var ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    var y = parseInt(ymd[1], 10);
    if (y > 2400) y -= 543;
    var m = ("0" + ymd[2]).slice(-2);
    var d = ("0" + ymd[3]).slice(-2);
    return y + "-" + m + "-" + d;
  }

  return s.substring(0, 10);
}

function loadUsageReportData() {
  var sDate = normalizeDateInputToIso_('reportStartDate');
  var eDate = normalizeDateInputToIso_('reportEndDate');

  setLoading(true, 'กำลังประมวลผลรายงานสถิติ...');

  // 🟢 ส่ง startDate และ endDate ที่เป็น YYYY-MM-DD ที่ได้มาตรฐาน
  callGas('getUsageReportData', STATE.token, { startDate: sDate, endDate: eDate })
    .then(function(res) {
      var d = res.data;
      var kpis = d.kpis || {};

      // 1. อัปเดต 4 KPIs สรุป
      var elAppr = document.getElementById('rptKpiApproved');
      var elHours = document.getElementById('rptKpiHours');
      var elRate = document.getElementById('rptKpiRate');
      var elCanc = document.getElementById('rptKpiCancelled');

      if (elAppr) elAppr.textContent = kpis.approvedCount || 0;
      if (elHours) elHours.textContent = kpis.totalHours || 0;
      if (elRate) elRate.textContent = (kpis.utilizationRate || 0) + '%';
      if (elCanc) elCanc.textContent = kpis.cancelledCount || 0;

      // 2. เรนเดอร์ Progress Bar: การใช้งานแต่ละห้อง
      renderUsageProgressBarList_('rptRoomUsageBars', d.roomUsage || []);

      // 3. เรนเดอร์ Progress Bar: หน่วยงานที่ใช้ห้อง
      renderUsageProgressBarList_('rptDeptUsageBars', d.deptUsage || []);

      // 4. เรนเดอร์กราฟแท่ง: จำนวนครั้งรายเดือน
      renderReportMonthChart_(d.byMonth || { labels: [], values: [] });

      // 5. เรนเดอร์กราฟแท่ง: วันในสัปดาห์ที่ใช้บ่อย
      renderReportDayChart_(d.byDayOfWeek || { labels: [], values: [] });
    })
    .catch(function(err) {
      showToast(err.message, 'error');
    })
    .finally(function() {
      setLoading(false);
    });
}

function renderUsageProgressBarList_(containerId, list) {
var container = document.getElementById(containerId);
if (!container) return;

if (!list || list.length === 0) {
 container.innerHTML = '<div style="color:var(--muted); text-align:center; padding:20px;">ไม่มีข้อมูลการใช้งานในช่วงเวลานี้</div>';
 return;
}

// หาค่าชั่วโมงสูงสุดเพื่อคำนวณความยาวแถบ
var maxHours = 0;
list.forEach(function(x) { if (x.hours > maxHours) maxHours = x.hours; });
if (maxHours === 0) maxHours = 1;

var html = '';
list.slice(0, 8).forEach(function(item) {
 var pct = Math.min(100, Math.round((item.hours / maxHours) * 100));
 html += '<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13.5px;">' +
   '<div style="width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; color: var(--ink);">' +
     escapeHtml(item.name) +
   '</div>' +
   '<div style="flex-grow: 1; height: 16px; background: #e2e8f0; border-radius: 999px; overflow: hidden; position: relative;">' +
     '<div style="width: ' + pct + '%; height: 100%; background: linear-gradient(90deg, #10b981 0%, #0d9488 100%); border-radius: 999px; transition: width 0.4s ease;"></div>' +
   '</div>' +
   '<div style="width: 48px; text-align: right; font-weight: 700; color: var(--muted); font-variant-numeric: tabular-nums;">' +
     item.hours + ' ชม.' +
   '</div>' +
 '</div>';
});

container.innerHTML = html;
}

function renderReportMonthChart_(data) {
var ctx = document.getElementById('rptChartByMonth');
if (!ctx) return;
if (rptChartMonthInstance) rptChartMonthInstance.destroy();

rptChartMonthInstance = new Chart(ctx, {
 type: 'bar',
 data: {
   labels: data.labels,
   datasets: [{
     label: 'จำนวนครั้ง',
     data: data.values,
     backgroundColor: '#10b981',
     borderRadius: 6,
     barThickness: 28
   }]
 },
 options: {
   responsive: true,
   maintainAspectRatio: false,
   plugins: { legend: { display: false } },
   scales: {
     y: { beginAtZero: true, ticks: { precision: 0 } },
     x: { grid: { display: false } }
   }
 }
});
}

function renderReportDayChart_(data) {
var ctx = document.getElementById('rptChartByDayOfWeek');
if (!ctx) return;
if (rptChartDayInstance) rptChartDayInstance.destroy();

rptChartDayInstance = new Chart(ctx, {
 type: 'bar',
 data: {
   labels: data.labels,
   datasets: [{
     label: 'จำนวนครั้ง',
     data: data.values,
     backgroundColor: '#0284c7',
     borderRadius: 6,
     barThickness: 22
   }]
 },
 options: {
   responsive: true,
   maintainAspectRatio: false,
   plugins: { legend: { display: false } },
   scales: {
     y: { beginAtZero: true, ticks: { precision: 0 } },
     x: { grid: { display: false } }
   }
 }
});
}
/* ==========================================================================
 * Backup & Restore Database Management (.xlsx)
 * ======================================================================== */
var parsedImportWorkbookData = null;

function initBackupTabUI() {
  parsedImportWorkbookData = null;
  var fileInput = document.getElementById('importXlsxFile');
  if (fileInput) fileInput.value = '';
  var prevBox = document.getElementById('importFilePreviewBox');
  if (prevBox) prevBox.style.display = 'none';
  var btn = document.getElementById('btnExecuteRestore');
  if (btn) btn.disabled = true;
}

/**
 * 1. ส่งออกข้อมูลเป็นไฟล์ Excel (.xlsx) หลายชีต
 */
function exportDatabaseToXlsx() {
  if (typeof XLSX === 'undefined') {
    showToast('กำลังโหลดไลบรารี Excel กรุณาลองใหม่อีกครั้ง', 'warning');
    return;
  }

  setLoading(true, 'กำลังเตรียมข้อมูลและสร้างไฟล์ Excel...');

  callGas('getDatabaseBackupData', STATE.token)
    .then(function(res) {
      var backupData = res.data || {};
      var wb = XLSX.utils.book_new();
      var hasSheet = false;

      // ลูปนำข้อมูลแต่ละตารางเข้าสู่แต่ละ Sheet ใน Workbook
      Object.keys(backupData).forEach(function(sheetName) {
        var rows = backupData[sheetName];
        if (Array.isArray(rows) && rows.length > 0) {
          var ws = XLSX.utils.aoa_to_sheet(rows);
          XLSX.utils.book_append_sheet(wb, ws, sheetName);
          hasSheet = true;
        }
      });

      if (!hasSheet) {
        throw new Error('ไม่พบข้อมูลสำหรับส่งออก');
      }

      var fileName = 'Backup_MeetingRooms_SMSK_' + todayIso() + '.xlsx';
      XLSX.writeFile(wb, fileName);

      showToast('ดาวน์โหลดไฟล์สำรองข้อมูลเรียบร้อยแล้ว', 'success');
    })
    .catch(function(err) {
      Swal.fire({
        icon: 'error',
        title: 'ส่งออกข้อมูลไม่สำเร็จ',
        text: err.message,
        confirmButtonColor: '#0f4c81'
      });
    })
    .finally(function() {
      setLoading(false);
    });
}

/**
 * 2. ตรวจสอบและอ่านไฟล์ .xlsx เมื่อผู้ใช้เลือกไฟล์
 */
function handleXlsxFileSelect(e) {
  var file = e.target.files[0];
  var btn = document.getElementById('btnExecuteRestore');
  var prevBox = document.getElementById('importFilePreviewBox');
  var nameText = document.getElementById('importFileNameText');
  var summaryText = document.getElementById('importSheetsSummaryText');

  if (!file) {
    parsedImportWorkbookData = null;
    if (btn) btn.disabled = true;
    if (prevBox) prevBox.style.display = 'none';
    return;
  }

  var reader = new FileReader();
  reader.onload = function(ev) {
    try {
      var data = new Uint8Array(ev.target.result);
      var workbook = XLSX.read(data, { type: 'array' });

      var extractedSheets = {};
      var summaryList = [];

      workbook.SheetNames.forEach(function(sName) {
        var sheet = workbook.Sheets[sName];
        // แปลงแต่ละชีตเป็น 2D Array
        var rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
        if (rows && rows.length > 0) {
          extractedSheets[sName] = rows;
          summaryList.push(sName + ' (' + (rows.length - 1) + ' แถว)');
        }
      });

      // ตรวจสอบว่ามีชีตหลักครบหรือไม่
      if (!extractedSheets['Rooms'] && !extractedSheets['Bookings']) {
        throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองข้อมูลของระบบ (ไม่พบชีต Rooms หรือ Bookings)');
      }

      parsedImportWorkbookData = extractedSheets;

      if (nameText) nameText.textContent = 'ไฟล์: ' + file.name + ' (' + (file.size / 1024).toFixed(1) + ' KB)';
      if (summaryText) summaryText.textContent = 'ตารางที่ตรวจพบ: ' + summaryList.join(', ');
      if (prevBox) prevBox.style.display = 'block';
      if (btn) btn.disabled = false;

    } catch (parseErr) {
      parsedImportWorkbookData = null;
      if (btn) btn.disabled = true;
      if (prevBox) prevBox.style.display = 'none';
      Swal.fire({
        icon: 'error',
        title: 'ไฟล์ไม่ถูกต้อง',
        text: parseErr.message,
        confirmButtonColor: '#0f4c81'
      });
    }
  };
  reader.readAsArrayBuffer(file);
}

/**
 * 3. ป๊อปอัปยืนยันและบังคับกรอกรหัสลับความปลอดภัย (ห้ามแสดงข้อความลับ)
 */
function confirmAndExecuteRestore() {
  if (!parsedImportWorkbookData) {
    showToast('กรุณาเลือกไฟล์สำรองข้อมูลก่อนดำเนินการ', 'warning');
    return;
  }

  // 🔒 กล่องป๊อปอัปไม่แสดงและไม่บอกรหัสลับเด็ดขาด
  Swal.fire({
    title: '⚠️ ยืนยันการนำเข้าข้อมูลระบบ?',
    html: '<div style="text-align: left; font-size: 13.5px; line-height: 1.6; color: #334155;">' +
          'การดำเนินการนี้จะทำการ<strong>เขียนทับฐานข้อมูลเดิมทั้งหมด</strong>ตามข้อมูลในไฟล์ .xlsx' +
          '<div style="margin-top: 10px; padding: 10px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 6px; color: #991b1b;">' +
          'เฉพาะผู้ดูแลระบบสูงสุดเท่านั้น กรุณากรอกรหัสลับความปลอดภัยที่กำหนดเพื่อยืนยัน:' +
          '</div></div>',
    input: 'password', // กล่อง Mask ซ่อนตัวอักษร
    inputPlaceholder: 'กรอกรหัสลับยืนยันความปลอดภัย...',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    cancelButtonColor: '#64748b',
    confirmButtonText: '<i class="bi bi-shield-check"></i> ยืนยันและเริ่มนำเข้าข้อมูล',
    cancelButtonText: 'ยกเลิก',
    inputValidator: function(value) {
      if (!value || !value.trim()) {
        return 'กรุณากรอกรหัสลับความปลอดภัย';
      }
    }
  }).then(function(result) {
    if (result.isConfirmed) {
      executeDatabaseRestore(result.value.trim());
    }
  });
}

/**
 * 4. ส่งข้อมูลกู้คืนไปยังเซิร์ฟเวอร์
 */
function executeDatabaseRestore(secretCode) {
  setLoading(true, 'กำลังกู้คืนและเขียนทับฐานข้อมูลระบบ...');

  callGas('restoreDatabaseFromBackup', STATE.token, {
    confirmCode: secretCode,
    sheetsData: parsedImportWorkbookData
  })
    .then(function(res) {
      Swal.fire({
        icon: 'success',
        title: 'นำเข้าข้อมูลสำเร็จ!',
        text: res.message,
        confirmButtonColor: '#0f4c81'
      }).then(function() {
        initBackupTabUI();
        // รีเฟรชข้อมูลหน้าบ้านทั้งหมด
        bootstrapApp();
      });
    })
    .catch(function(err) {
      Swal.fire({
        icon: 'error',
        title: 'การนำเข้าข้อมูลล้มเหลว',
        text: err.message, // กรณีรหัสไม่ถูกต้อง เซิร์ฟเวอร์จะปฏิเสธโดยไม่บอกรหัส
        confirmButtonColor: '#0f4c81'
      });
    })
    .finally(function() {
      setLoading(false);
    });
}
/* ==========================================================================
 * Admin Audit Log Controller (Live Search, Filters & Pagination 15 Items)
 * ======================================================================== */
var windowAdminAuditCache = []; // ตัวแปรเก็บข้อมูลสำหรับ Live Search

function loadAdminAudit() {
  setLoading(true, 'กำลังโหลดประวัติระบบ...');
  // ดึง 500 รายการล่าสุดเพื่อความครอบคลุมในการแบ่งหน้า
  callGas('getAuditLogs', STATE.token, 500)
    .then(function(res) {
      var list = res.data || [];
      windowAdminAuditCache = list;
      filterAdminAuditTable();
    })
    .catch(function(err) { showToast(err.message, 'error'); })
    .finally(function() { setLoading(false); });
}

function filterAdminAuditTable() {
  var qEl = document.getElementById('adminAuditSearchQuery');
  var roleEl = document.getElementById('adminAuditRoleFilter');
  var actionEl = document.getElementById('adminAuditActionFilter');
  var dateEl = document.getElementById('adminAuditDateFilter');

  var query = qEl ? qEl.value.toLowerCase().trim() : '';
  var roleFilter = roleEl ? roleEl.value.trim() : '';
  var actionFilter = actionEl ? actionEl.value.trim() : '';
  var dateFilter = dateEl ? dateEl.value.trim() : '';

  var filtered = windowAdminAuditCache.filter(function(l) {
    // กรองตามสิทธิ์ (Role)
    if (roleFilter && String(l.Role || '').trim().toLowerCase() !== roleFilter.toLowerCase()) {
      return false;
    }

    // กรองตามการกระทำ (Action)
    if (actionFilter) {
      var actionStr = String(l.Action || '').toUpperCase();
      if (actionStr.indexOf(actionFilter.toUpperCase()) === -1) {
        return false;
      }
    }

    // กรองตามวันที่ (เปรียบเทียบ YYYY-MM-DD จาก Timestamp)
    if (dateFilter) {
      var stamp = String(l.Timestamp || '').substring(0, 10);
      if (stamp !== dateFilter) {
        return false;
      }
    }

    // ค้นหาตามคำ (อีเมล, TargetID, รายละเอียด, การกระทำ)
    if (query) {
      var textMatch = [
        l.UserEmail, l.TargetID, l.Details, l.Action, l.Role
      ].join(' ').toLowerCase();
      if (textMatch.indexOf(query) === -1) return false;
    }

    return true;
  });

  PAGINATION_STATE.adminAudit.list = filtered;
  renderAdminAuditTablePage(1);
}

function resetAdminAuditFilter() {
  var qEl = document.getElementById('adminAuditSearchQuery');
  var roleEl = document.getElementById('adminAuditRoleFilter');
  var actionEl = document.getElementById('adminAuditActionFilter');
  var dateEl = document.getElementById('adminAuditDateFilter');

  if (qEl) qEl.value = '';
  if (roleEl) roleEl.value = '';
  if (actionEl) actionEl.value = '';
  if (dateEl) dateEl.value = '';

  filterAdminAuditTable();
}

function renderAdminAuditTablePage(targetPage) {
  PAGINATION_STATE.adminAudit.page = targetPage;
  var st = PAGINATION_STATE.adminAudit;
  var tbody = document.getElementById('adminAuditBody');
  if (!tbody) return;

  if (!st.list || st.list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:24px;"><i class="bi bi-shield-x" style="font-size:24px; color:#94a3b8; display:block; margin-bottom:6px;"></i>ไม่พบบันทึกประวัติที่ตรงกับเงื่อนไข</td></tr>';
    renderPaginationBar('adminAuditPagination', 'adminAudit', 'renderAdminAuditTablePage');
    return;
  }

  var startIndex = (targetPage - 1) * st.limit;
  var pageItems = st.list.slice(startIndex, startIndex + st.limit);

  var html = '';
  pageItems.forEach(function(l) {
    // กำหนดสีและสไตล์ของ Badge ตาม Action เพื่อให้อ่านง่าย
    var act = String(l.Action || '').toUpperCase();
    var actBadgeStyle = 'background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;';
    
    if (act.indexOf('LOGIN') !== -1 || act.indexOf('REGISTER') !== -1) {
      actBadgeStyle = 'background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd;';
    } else if (act.indexOf('APPROVE') !== -1) {
      actBadgeStyle = 'background:#dcfce7; color:#15803d; border:1px solid #bbf7d0;';
    } else if (act.indexOf('REJECT') !== -1 || act.indexOf('DELETE') !== -1) {
      actBadgeStyle = 'background:#fee2e2; color:#991b1b; border:1px solid #fecaca;';
    } else if (act.indexOf('CANCEL') !== -1) {
      actBadgeStyle = 'background:#fef3c7; color:#92400e; border:1px solid #fde68a;';
    } else if (act.indexOf('EDIT') !== -1 || act.indexOf('UPDATE') !== -1) {
      actBadgeStyle = 'background:#ffedd5; color:#c2410c; border:1px solid #fed7aa;';
    } else if (act.indexOf('BACKUP') !== -1 || act.indexOf('RESTORE') !== -1 || act.indexOf('ARCHIVE') !== -1) {
      actBadgeStyle = 'background:#ede9fe; color:#6d28d9; border:1px solid #ddd6fe;';
    }

    // ป้ายสิทธิ์ Role
    var roleBadge = '<span class="role-badge ' + escapeHtml(l.Role || 'User') + '">' + escapeHtml(l.Role || 'User') + '</span>';

    html += '<tr>' +
      '<td style="white-space:nowrap; font-variant-numeric:tabular-nums; font-size:12.5px; color:var(--ink);">' + escapeHtml(l.Timestamp) + '</td>' +
      '<td><span style="font-weight:600; color:var(--ink);">' + escapeHtml(l.UserEmail) + '</span></td>' +
      '<td style="text-align:center;">' + roleBadge + '</td>' +
      '<td><span class="badge" style="' + actBadgeStyle + ' font-size:11px; padding:3px 8px; font-weight:700;">' + escapeHtml(l.Action) + '</span></td>' +
      '<td><code style="background:#f1f5f9; padding:2px 6px; border-radius:4px; font-size:12px; color:var(--primary); font-weight:600;">' + escapeHtml(l.TargetID) + '</code></td>' +
      '<td><div style="max-width:340px; font-size:13px; line-height:1.45; color:var(--ink-secondary);">' + escapeHtml(l.Details) + '</div></td>' +
      '</tr>';
  });

  tbody.innerHTML = html;
  renderPaginationBar('adminAuditPagination', 'adminAudit', 'renderAdminAuditTablePage');
}
