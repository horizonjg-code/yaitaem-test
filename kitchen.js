function buildVersionCodeFromDate(d) {
  var dateObj = d instanceof Date ? d : new Date();
  var m = (dateObj.getMonth() + 1).toString().padStart(2, "0");
  var day = dateObj.getDate().toString().padStart(2, "0");
  var hh = dateObj.getHours().toString().padStart(2, "0");
  var mm = dateObj.getMinutes().toString().padStart(2, "0");
  var checkChar = String.fromCharCode(65 + ((dateObj.getHours() + dateObj.getMinutes()) % 26));
  return "YT-" + m + day + "-" + hh + mm + "-" + checkChar;
}

var APP_VERSION = buildVersionCodeFromDate(new Date(2026, 11, 13, 1, 42, 0));
var FIREBASE_DB_URL = "https://yaitaem-default-rtdb.asia-southeast1.firebasedatabase.app";
var FIREBASE_APP_CONFIG = {
  apiKey: "AIzaSyChKUrLj3VWLGnJpX2FhmDAbdwTHIUyHSM",
  authDomain: "yaitaem.firebaseapp.com",
  databaseURL: "https://yaitaem-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "yaitaem",
  storageBucket: "yaitaem.firebasestorage.app",
  messagingSenderId: "684082092982",
  appId: "1:684082092982:web:696d55097f3f260490bf17",
  measurementId: "G-CPBEYNJ16N"
};
var VAPID_PUBLIC_KEY = "BCMQOzrFIp_87FL22RAXPTNLhBxz2X7G-GA4v8D_8iky0DR4T_PCW2GzVR3lOMJjmLlu_d6bzRaHBDXdRv3yJo4";

var firebaseMessagingInstance = null;
try {
  if (window.firebase && !firebase.apps.length) {
    firebase.initializeApp(FIREBASE_APP_CONFIG);
  }
  if (window.firebase && firebase.messaging && firebase.messaging.isSupported()) {
    firebaseMessagingInstance = firebase.messaging();
  }
} catch (e) {}

function calculateActualChimeGain(volRatio) {
  var clamped = Math.max(0.3, Math.min(1.0, Number(volRatio) || 1.0));
  var t = (clamped - 0.3) / 0.7;
  return 0.3 * Math.pow(10, t);
}

var allOrders = [];
var currentFilter = "active";
var knownBatchIds = {};
var unreadOrderKeys = {};
var unreadReadTimers = {};
var unreadCardObserver = null;
var UNREAD_HOLD_MS = 10000;
var expandedPastDates = {};
var isFirstLoad = true;
var soundEnabled = false;
var userManuallyMuted = false;
var hasPlayedWelcomeChime = false;
var isUnlockInProgress = false;
var audioCtx = null;
var speakingZoneType = null;
var speechQueue = [];
var speechPhraseQueue = [];
var speechPauseTimer = null;
var isSpeakingQueueActive = false;
var isClearingDoneOrders = false;
var isAddingPaperBill = false;

var clearHoldTimer = null;
var clearCountdownInterval = null;
var activeClearPointerId = null;

var lastUserInteractionAt = Date.now();
var hiddenSinceAt = 0;
var needsWakeRefresh = false;
var IDLE_WAKE_THRESHOLD_MS = 15 * 60 * 1000;
var HARD_RELOAD_SLEEP_MS = 30 * 60 * 1000;

var keepAwakeMinutes = Math.max(0, Math.min(120, Math.round(Number(localStorage.getItem("yt_kitchen_keep_awake_mins") || "0")) || 0));
var screenWakeLockSentinel = null;
var keepAwakeExpireTimer = null;

var incomingChimeQueue = [];
var isChimePlayingNow = false;
var chimeDelayTimer = null;
var lastChimeFinishedAt = 0;
var CHIME_STAGGER_DELAY_MS = 2500;
var lastCustomerChimeAt = {};
var CUSTOMER_CHIME_COOLDOWN_MS = 3 * 60 * 1000;

var activeHoldTimer = null;
var activeHoldBtn = null;
var activeHoldDefaultText = "";

var storedVolRaw = localStorage.getItem("yt_kitchen_volume");
var speechVolume = storedVolRaw !== null ? Number(storedVolRaw) : 1;
if (isNaN(speechVolume) || speechVolume < 0.3 || speechVolume > 1) speechVolume = 1;

var speechRate = Number(localStorage.getItem("yt_kitchen_rate") || "1");
if (isNaN(speechRate) || speechRate < 0.6 || speechRate > 1.5) speechRate = 1;

var autoPlayOrders = localStorage.getItem("yt_kitchen_autoplay") === "1";
var showBatchTag = localStorage.getItem("yt_kitchen_batch_tag") !== "0";

// ==================== ระบบติดตามการมองเห็นรายการใหม่ค้างอย่างน้อย 10 วินาที ====================
function setupUnreadIntersectionObserver() {
  if (!("IntersectionObserver" in window)) return;
  if (unreadCardObserver) {
    unreadCardObserver.disconnect();
  }
  unreadCardObserver = new IntersectionObserver(function(entries) {
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var key = entry.target.getAttribute("data-order-key");
      if (!key || !unreadOrderKeys[key]) continue;

      if (entry.isIntersecting && !document.hidden) {
        if (!unreadReadTimers[key]) {
          unreadReadTimers[key] = setTimeout((function(targetKey) {
            return function() {
              markOrderAsRead(targetKey);
            };
          })(key), UNREAD_HOLD_MS);
        }
      } else {
        if (unreadReadTimers[key]) {
          clearTimeout(unreadReadTimers[key]);
          delete unreadReadTimers[key];
        }
      }
    }
  }, {
    threshold: 0.35
  });
}

function markOrderAsRead(orderKey) {
  if (unreadReadTimers[orderKey]) {
    clearTimeout(unreadReadTimers[orderKey]);
    delete unreadReadTimers[orderKey];
  }
  if (!unreadOrderKeys[orderKey]) return;
  delete unreadOrderKeys[orderKey];

  var rowEls = document.querySelectorAll('.kds-dish-row[data-order-key="' + orderKey + '"]');
  for (var i = 0; i < rowEls.length; i++) {
    var row = rowEls[i];
    row.classList.remove("is-unread");
    var tagEl = row.querySelector(".row-unread-tag");
    if (tagEl && tagEl.parentNode) {
      tagEl.parentNode.removeChild(tagEl);
    }
    if (unreadCardObserver) {
      unreadCardObserver.unobserve(row);
    }
  }
}

function syncForegroundStateToServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  var payload = {
    type: "KITCHEN_APP_STATE",
    isVisible: !document.hidden,
    isSpeakingOrChiming: Boolean(isChimePlayingNow || isSpeakingQueueActive),
    soundEnabled: Boolean(soundEnabled),
    updatedAt: Date.now()
  };
  try {
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage(payload);
    }
    navigator.serviceWorker.ready.then(function(reg) {
      if (reg && reg.active) {
        reg.active.postMessage(payload);
      }
    }).catch(function() {});
  } catch (e) {}
}

// ==================== ระบบรับแจ้งเตือนตอนปิดหน้าจอ (PWA Push) ====================
function isRunningAsStandaloneApp() {
  return (window.navigator && window.navigator.standalone === true) ||
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
}

function isAppleMobileDevice() {
  var ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function setPushGuideMessage(text) {
  var box = document.getElementById("pushGuideBanner");
  if (!box) return;
  if (!text) {
    box.classList.remove("is-visible");
    box.innerText = "";
  } else {
    box.innerText = text;
    box.classList.add("is-visible");
  }
}

function updatePushButtonUI() {
  var btn = document.getElementById("pushEnableBtn");
  var settingsDot = document.getElementById("settingsAlertDot");
  if (!btn) return;

  var isReady = false;

  if (isAppleMobileDevice() && !isRunningAsStandaloneApp()) {
    btn.className = "btn-push-status is-warn";
    btn.innerText = "📲 เพิ่มลงหน้าจอโฮมก่อนเปิดแจ้งเตือน";
  } else if (!("Notification" in window)) {
    btn.className = "btn-push-status is-warn";
    btn.innerText = "🔕 อุปกรณ์ไม่รองรับ Push";
  } else if (Notification.permission === "granted" && localStorage.getItem("yt_kitchen_fcm_token")) {
    btn.className = "btn-push-status is-ready";
    btn.innerText = "🔔 แจ้งเตือนตอนปิดหน้าจอพร้อมแล้ว";
    setPushGuideMessage("");
    isReady = true;
  } else if (Notification.permission === "denied") {
    btn.className = "btn-push-status is-warn";
    btn.innerText = "🔕 ถูกบล็อกแจ้งเตือนในเครื่อง";
  } else {
    btn.className = "btn-push-status";
    btn.innerText = "🔔 เปิดแจ้งเตือนตอนปิดหน้าจอ";
  }

  if (settingsDot) {
    settingsDot.classList.toggle("is-visible", !isReady);
  }
}

function saveKitchenDeviceToken(token) {
  if (!token) return;
  localStorage.setItem("yt_kitchen_fcm_token", token);
  var tokenKey = token.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  var payload = {
    token: token,
    updatedAt: Date.now(),
    platform: navigator.platform || "unknown",
    standalone: isRunningAsStandaloneApp()
  };
  fetch(FIREBASE_DB_URL + "/kitchenPushTokens/" + tokenKey + ".json", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }).catch(function() {});
}

function registerKitchenServiceWorkerAndToken() {
  if (!("serviceWorker" in navigator) || !firebaseMessagingInstance) return;
  navigator.serviceWorker.register("./sw-kitchen.js")
    .then(function(swReg) {
      if (swReg && typeof swReg.update === "function") {
        swReg.update().catch(function() {});
      }
      syncForegroundStateToServiceWorker();
      return firebaseMessagingInstance.getToken({
        vapidKey: VAPID_PUBLIC_KEY,
        serviceWorkerRegistration: swReg
      });
    })
    .then(function(currentToken) {
      if (currentToken) {
        saveKitchenDeviceToken(currentToken);
      }
      updatePushButtonUI();
    })
    .catch(function() {
      updatePushButtonUI();
    });
}

function enableBackgroundPushNotification() {
  if (isAppleMobileDevice() && !isRunningAsStandaloneApp()) {
    setPushGuideMessage("วิธีเปิดแจ้งเตือนตอนปิดจอสำหรับ iPhone / iPad: กดปุ่ม แชร์ (สี่เหลี่ยมมีลูกศรชี้ขึ้น) ด้านล่างของ Safari แล้วเลือก 'เพิ่มไปยังหน้าจอโฮม' จากนั้นเปิดแอปจากไอคอนบนหน้าโฮมแล้วกดปุ่มนี้อีกครั้งครับ");
    return;
  }

  if (!("Notification" in window)) {
    setPushGuideMessage("เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนตอนปิดหน้าจอครับ");
    return;
  }

  if (Notification.permission === "denied") {
    setPushGuideMessage("การแจ้งเตือนถูกปิดกั้นไว้ กรุณาเข้าไปเปิดสิทธิ์แจ้งเตือนของแอป 'จอครัว ร้านยายแต้ม' ในเมนู การตั้งค่า (Settings) ของเครื่องครับ");
    return;
  }

  Notification.requestPermission().then(function(permission) {
    if (permission === "granted") {
      setPushGuideMessage("");
      registerKitchenServiceWorkerAndToken();
    } else {
      updatePushButtonUI();
    }
  }).catch(function() {});
}

if (firebaseMessagingInstance) {
  firebaseMessagingInstance.onMessage(function() {
    syncForegroundStateToServiceWorker();
    fetchOrdersFromFirebase();
  });
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", function(event) {
    if (event.data && event.data.type === "PLAY_KITCHEN_CHIME") {
      unlockAudioCore(true, false);
      fetchOrdersFromFirebase();
    }
  });
}

function initSettingsUI() {
  setupUnreadIntersectionObserver();

  var volSlider = document.getElementById("volumeSlider");
  var volLabel = document.getElementById("volumeLabel");
  var spdSlider = document.getElementById("speedSlider");
  var spdLabel = document.getElementById("speedLabel");
  var autoToggle = document.getElementById("autoPlayToggle");
  var batchToggle = document.getElementById("batchTagToggle");
  var verBadge = document.getElementById("appVersionBadge");

  var volPct = Math.max(30, Math.min(100, Math.round(speechVolume * 100)));
  if (volSlider) volSlider.value = volPct;
  if (volLabel) volLabel.innerText = volPct + "%";

  if (spdSlider) spdSlider.value = speechRate.toFixed(1);
  if (spdLabel) spdLabel.innerText = formatSpeedLabel(speechRate);

  updateKeepAwakeUI();
  updatePushButtonUI();
  updateClearDoneButtonState();
  syncForegroundStateToServiceWorker();

  if (autoToggle) autoToggle.checked = autoPlayOrders;
  if (batchToggle) batchToggle.checked = showBatchTag;
  if (verBadge) verBadge.innerText = APP_VERSION;

  if ("Notification" in window && Notification.permission === "granted") {
    registerKitchenServiceWorkerAndToken();
  }

  unlockAudioCore(!hasPlayedWelcomeChime, true);
  setTimeout(function() {
    if (!soundEnabled && !userManuallyMuted) {
      unlockAudioCore(!hasPlayedWelcomeChime, true);
    }
  }, 350);
}

// ==================== เพิ่มคิวบิลกระดาษแทรกตามลำดับเวลา ====================
function addPaperBillOrder() {
  if (isAddingPaperBill) return;
  isAddingPaperBill = true;

  var btn = document.getElementById("addPaperBillBottomBtn");
  if (btn) btn.disabled = true;

  var now = Date.now();
  var d = new Date(now);
  var todayKey = getTodayDateKey();
  var timeStr = d.getHours().toString().padStart(2, "0") + ":" + d.getMinutes().toString().padStart(2, "0") + " น.";

  var paperCountToday = 0;
  for (var i = 0; i < allOrders.length; i++) {
    if (allOrders[i]._dateKey === todayKey && allOrders[i].isPaperBill) {
      paperCountToday += 1;
    }
  }
  var paperLetter = String.fromCharCode(65 + (paperCountToday % 26));

  var newOrderObj = {
    customer: "บิลกระดาษ " + paperLetter,
    isPaperBill: true,
    status: "pending",
    orderDate: todayKey,
    time: timeStr,
    createdAt: now,
    items: [
      {
        menu: "บิลกระดาษ",
        menuLabel: "บิลกระดาษ",
        qty: 1,
        unitWord: "ใบ",
        done: false
      }
    ]
  };

  fetch(FIREBASE_DB_URL + "/orders.json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(newOrderObj)
  })
    .then(function(res) { return res.json(); })
    .then(function(resData) {
      if (resData && resData.name) {
        knownBatchIds[resData.name] = true;
      }
      playActionChimeEffect("complete");
      fetchOrdersFromFirebase();
    })
    .catch(function() {})
    .finally(function() {
      isAddingPaperBill = false;
      var b = document.getElementById("addPaperBillBottomBtn");
      if (b) b.disabled = false;
    });
}

// ==================== จัดการเปิดจอค้างไว้ ====================
function updateKeepAwakeUI() {
  var btns = document.querySelectorAll("#keepAwakeOptions .btn-awake-opt");
  for (var i = 0; i < btns.length; i++) {
    var m = Number(btns[i].getAttribute("data-mins"));
    btns[i].classList.toggle("is-selected", m === keepAwakeMinutes);
  }
}

function releaseScreenWakeLock() {
  if (keepAwakeExpireTimer) {
    clearTimeout(keepAwakeExpireTimer);
    keepAwakeExpireTimer = null;
  }
  if (screenWakeLockSentinel) {
    try {
      screenWakeLockSentinel.release();
    } catch (e) {}
    screenWakeLockSentinel = null;
  }
}

function refreshScreenWakeLockTimer() {
  if (keepAwakeMinutes <= 0) {
    releaseScreenWakeLock();
    return;
  }

  if (keepAwakeExpireTimer) {
    clearTimeout(keepAwakeExpireTimer);
  }

  keepAwakeExpireTimer = setTimeout(function() {
    if (screenWakeLockSentinel) {
      try {
        screenWakeLockSentinel.release();
      } catch (e) {}
      screenWakeLockSentinel = null;
    }
  }, keepAwakeMinutes * 60 * 1000);

  if (!screenWakeLockSentinel && "wakeLock" in navigator && !document.hidden) {
    navigator.wakeLock.request("screen").then(function(sentinel) {
      screenWakeLockSentinel = sentinel;
      sentinel.addEventListener("release", function() {
        if (screenWakeLockSentinel === sentinel) {
          screenWakeLockSentinel = null;
        }
      });
    }).catch(function() {});
  }
}

function setKeepAwakeMinutes(mins) {
  var parsed = Math.round(Number(mins) || 0);
  keepAwakeMinutes = Math.max(0, Math.min(120, parsed));
  localStorage.setItem("yt_kitchen_keep_awake_mins", String(keepAwakeMinutes));
  updateKeepAwakeUI();
  if (keepAwakeMinutes > 0) {
    refreshScreenWakeLockTimer();
  } else {
    releaseScreenWakeLock();
  }
}

function formatSpeedLabel(rateVal) {
  var r = Number(rateVal);
  if (Math.abs(r - 1.0) < 0.05) return "ปกติ (1.0x)";
  if (r < 1.0) return "ช้า (" + r.toFixed(1) + "x)";
  return "เร็ว (" + r.toFixed(1) + "x)";
}

function forceReloadPageNow() {
  try {
    var url = new URL(window.location.href);
    url.searchParams.set("v", String(Date.now()));
    window.location.replace(url.toString());
  } catch (e) {
    window.location.reload(true);
  }
}

function manualRefreshOrders() {
  var btn = document.getElementById("refreshCornerBtn");
  if (btn) {
    btn.classList.remove("is-spinning");
    void btn.offsetWidth;
    btn.classList.add("is-spinning");
  }
  setTimeout(forceReloadPageNow, 250);
}

function openSettingsModal() {
  var backdrop = document.getElementById("settingsModalBackdrop");
  var btn = document.getElementById("settingsCornerBtn");
  if (!backdrop) return;
  document.body.classList.add("modal-open");
  backdrop.classList.add("is-visible");
  if (btn) btn.classList.add("is-open");
  updateClearDoneButtonState();
  updatePushButtonUI();
}

function closeSettingsModal() {
  var backdrop = document.getElementById("settingsModalBackdrop");
  var btn = document.getElementById("settingsCornerBtn");
  cancelClearDoneHold(false);
  document.body.classList.remove("modal-open");
  if (backdrop) backdrop.classList.remove("is-visible");
  if (btn) btn.classList.remove("is-open");
}

function onSettingsBackdropClick(ev) {
  if (ev && ev.target && ev.target.id === "settingsModalBackdrop") {
    closeSettingsModal();
  }
}

function updateClearDoneButtonState() {
  var clearBtn = document.getElementById("clearDoneOrdersBtn");
  if (!clearBtn) return;
  var labelEl = clearBtn.querySelector(".clear-btn-label");

  if (isClearingDoneOrders) {
    clearBtn.disabled = true;
    if (labelEl) labelEl.innerText = "กำลังล้างรายการ...";
    return;
  }

  var hasDoneOrders = allOrders.some(function(ord) {
    return ord && ord.status === "done";
  });
  clearBtn.disabled = !hasDoneOrders;
  if (!clearHoldTimer && labelEl) {
    labelEl.innerText = "ล้างรายการที่ทำเสร็จแล้ว";
  }
}

function startClearDoneHold(btnEl, ev) {
  if (!btnEl || btnEl.disabled || isClearingDoneOrders) return;
  if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
  cancelClearDoneHold(false);

  if (ev && ev.pointerId !== undefined) {
    activeClearPointerId = ev.pointerId;
    try {
      btnEl.setPointerCapture(ev.pointerId);
    } catch (e) {}
  }

  var labelEl = btnEl.querySelector(".clear-btn-label");
  var secsLeft = 3;
  if (labelEl) {
    labelEl.innerText = "กดค้าง " + secsLeft + " วิ เพื่อล้าง...";
  }

  void btnEl.offsetWidth;
  btnEl.classList.add("is-holding");

  clearCountdownInterval = setInterval(function() {
    secsLeft -= 1;
    if (secsLeft > 0 && labelEl) {
      labelEl.innerText = "กดค้าง " + secsLeft + " วิ เพื่อล้าง...";
    }
  }, 1000);

  clearHoldTimer = setTimeout(function() {
    cancelClearDoneHold(true);
    clearCompletedKitchenOrders();
  }, 3000);
}

function checkClearDoneMove(btnEl, ev) {
  if (!clearHoldTimer || !btnEl || !ev) return;
  var rect = btnEl.getBoundingClientRect();
  var margin = 30;
  var isOutside =
    ev.clientX < rect.left - margin ||
    ev.clientX > rect.right + margin ||
    ev.clientY < rect.top - margin ||
    ev.clientY > rect.bottom + margin;

  if (isOutside) {
    cancelClearDoneHold(false, ev);
  }
}

function cancelClearDoneHold(isCompleted, ev) {
  if (clearCountdownInterval) {
    clearInterval(clearCountdownInterval);
    clearCountdownInterval = null;
  }
  if (clearHoldTimer) {
    clearTimeout(clearHoldTimer);
    clearHoldTimer = null;
  }
  var clearBtn = document.getElementById("clearDoneOrdersBtn");
  if (clearBtn) {
    if (activeClearPointerId !== null) {
      try {
        clearBtn.releasePointerCapture(activeClearPointerId);
      } catch (e) {}
      activeClearPointerId = null;
    }
    clearBtn.classList.remove("is-holding");
    if (!isCompleted) {
      var labelEl = clearBtn.querySelector(".clear-btn-label");
      if (labelEl) {
        labelEl.innerText = "ล้างรายการที่ทำเสร็จแล้ว";
      }
    }
  }
}

function clearCompletedKitchenOrders() {
  if (isClearingDoneOrders) return;

  var doneOrders = allOrders.filter(function(ord) {
    return ord && ord.status === "done";
  });

  if (doneOrders.length === 0) {
    updateClearDoneButtonState();
    return;
  }

  isClearingDoneOrders = true;
  updateClearDoneButtonState();

  var doneKeyMap = {};
  var deletePromises = doneOrders.map(function(ord) {
    doneKeyMap[ord._key] = true;
    delete knownBatchIds[ord._key];
    delete unreadOrderKeys[ord._key];
    return fetch(FIREBASE_DB_URL + "/orders/" + ord._key + ".json", {
      method: "DELETE"
    }).catch(function() {});
  });

  Promise.all(deletePromises).then(function() {
    allOrders = allOrders.filter(function(ord) {
      return !doneKeyMap[ord._key];
    });
    expandedPastDates = {};
    isClearingDoneOrders = false;
    playActionChimeEffect("complete");
    renderOrders();
  });
}

function onVolumeSliderInput(val) {
  var pct = Math.max(30, Math.min(100, Number(val)));
  speechVolume = pct / 100;
  localStorage.setItem("yt_kitchen_volume", String(speechVolume));
  var volLabel = document.getElementById("volumeLabel");
  if (volLabel) volLabel.innerText = pct + "%";
}

function previewChimeSetting() {
  if (!soundEnabled) {
    unlockAudioCore(true, false);
    return;
  }
  playSingleChimeOnce(null);
}

function onSpeedSliderInput(val) {
  speechRate = Math.max(0.6, Math.min(1.5, Number(val)));
  localStorage.setItem("yt_kitchen_rate", String(speechRate));
  var spdLabel = document.getElementById("speedLabel");
  if (spdLabel) spdLabel.innerText = formatSpeedLabel(speechRate);
}

function onAutoPlayToggleChange(isChecked) {
  autoPlayOrders = Boolean(isChecked);
  localStorage.setItem("yt_kitchen_autoplay", autoPlayOrders ? "1" : "0");
}

function onBatchTagToggleChange(isChecked) {
  showBatchTag = Boolean(isChecked);
  localStorage.setItem("yt_kitchen_batch_tag", showBatchTag ? "1" : "0");
  renderOrders();
}

function previewVoiceSetting(sampleText) {
  if (!soundEnabled) unlockAudioCore(false, false);
  if (!("speechSynthesis" in window)) return;
  try {
    stopSpeakingNow();

    var utter = new SpeechSynthesisUtterance(sampleText);
    utter.lang = "th-TH";
    utter.volume = 1.0;
    utter.rate = speechRate;
    window.speechSynthesis.speak(utter);
  } catch (e) {}
}

// ==================== ระบบเสียงระฆังและคิวเสียงแจ้งเตือนรายคน ====================
function getOrCreateAudioContext() {
  var AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx || audioCtx.state === "closed") {
    audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

function playActionChimeEffect(effectType) {
  if (!soundEnabled || speechVolume <= 0) return;

  function runEffectWithContext(ctx) {
    if (!ctx) return;
    var now = ctx.currentTime + 0.01;
    var baseGain = Math.min(1.6, calculateActualChimeGain(speechVolume) * 0.58);

    var masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(baseGain, now);
    masterGain.connect(ctx.destination);

    if (effectType === "reopen") {
      var reopenTones = [
        { freq: 349.23, start: 0.00, dur: 0.11, vol: 0.42 },
        { freq: 293.66, start: 0.09, dur: 0.12, vol: 0.44 },
        { freq: 261.63, start: 0.18, dur: 0.28, vol: 0.48 }
      ];
      for (var r = 0; r < reopenTones.length; r++) {
        var rt = reopenTones[r];
        var rOsc = ctx.createOscillator();
        var rGain = ctx.createGain();
        rOsc.type = "triangle";
        rOsc.frequency.setValueAtTime(rt.freq, now + rt.start);

        rGain.gain.setValueAtTime(0.0001, now + rt.start);
        rGain.gain.exponentialRampToValueAtTime(rt.vol, now + rt.start + 0.015);
        rGain.gain.exponentialRampToValueAtTime(0.0001, now + rt.start + rt.dur);

        rOsc.connect(rGain);
        rGain.connect(masterGain);

        rOsc.start(now + rt.start);
        rOsc.stop(now + rt.start + rt.dur + 0.02);
      }
    } else {
      var doneTones = [
        { freq: 587.33, start: 0.00, dur: 0.13, vol: 0.44 },
        { freq: 880.00, start: 0.10, dur: 0.28, vol: 0.52 }
      ];
      for (var d = 0; d < doneTones.length; d++) {
        var dt = doneTones[d];
        var dOsc = ctx.createOscillator();
        var dGain = ctx.createGain();
        dOsc.type = "sine";
        dOsc.frequency.setValueAtTime(dt.freq, now + dt.start);

        dGain.gain.setValueAtTime(0.0001, now + dt.start);
        dGain.gain.exponentialRampToValueAtTime(dt.vol, now + dt.start + 0.018);
        dGain.gain.exponentialRampToValueAtTime(0.0001, now + dt.start + dt.dur);

        dOsc.connect(dGain);
        dGain.connect(masterGain);

        dOsc.start(now + dt.start);
        dOsc.stop(now + dt.start + dt.dur + 0.02);
      }
    }
  }

  try {
    var ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === "running") {
      runEffectWithContext(ctx);
    } else if (typeof ctx.resume === "function") {
      ctx.resume().then(function() {
        runEffectWithContext(ctx);
      }).catch(function() {});
    }
  } catch (e) {}
}

function scheduleThreeToneChime(ctx, onFinishedCallback) {
  if (speechVolume <= 0 || !ctx) {
    if (typeof onFinishedCallback === "function") onFinishedCallback();
    return;
  }

  var now = ctx.currentTime + 0.03;
  var effectiveGainScale = calculateActualChimeGain(speechVolume);

  var masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(effectiveGainScale, now);

  if (typeof ctx.createDynamicsCompressor === "function") {
    var compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, now);
    compressor.knee.setValueAtTime(10, now);
    compressor.ratio.setValueAtTime(6, now);
    compressor.attack.setValueAtTime(0.002, now);
    compressor.release.setValueAtTime(0.14, now);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);
  } else {
    masterGain.connect(ctx.destination);
  }

  var notes = [
    { freq: 659.25, start: 0.00, dur: 0.42, vol: 0.46 },
    { freq: 830.61, start: 0.15, dur: 0.50, vol: 0.50 },
    { freq: 987.77, start: 0.30, dur: 0.80, vol: 0.55 }
  ];

  for (var i = 0; i < notes.length; i++) {
    var n = notes[i];
    var osc = ctx.createOscillator();
    var noteGain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(n.freq, now + n.start);

    noteGain.gain.setValueAtTime(0.0001, now + n.start);
    noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, n.vol), now + n.start + 0.025);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

    osc.connect(noteGain);
    noteGain.connect(masterGain);

    osc.start(now + n.start);
    osc.stop(now + n.start + n.dur + 0.02);
  }

  if (typeof onFinishedCallback === "function") {
    setTimeout(onFinishedCallback, 1400);
  }
}

function unlockAudioCore(playChime, requireRunningState) {
  var playedInThisCall = false;

  function confirmUnlockedAndPlay(ctx) {
    soundEnabled = true;
    userManuallyMuted = false;
    updateSoundUI();
    syncForegroundStateToServiceWorker();

    if (playedInThisCall || !playChime) return;
    playedInThisCall = true;
    hasPlayedWelcomeChime = true;
    scheduleThreeToneChime(ctx, null);
  }

  try {
    var ctx = getOrCreateAudioContext();
    if (!ctx) {
      if (!requireRunningState) {
        soundEnabled = true;
        userManuallyMuted = false;
        updateSoundUI();
        syncForegroundStateToServiceWorker();
      }
      return;
    }

    if (ctx.state === "running") {
      confirmUnlockedAndPlay(ctx);
    } else if (typeof ctx.resume === "function") {
      ctx.resume().then(function() {
        if (ctx.state === "running" || !requireRunningState) {
          confirmUnlockedAndPlay(ctx);
        }
      }).catch(function() {
        if (!requireRunningState) {
          confirmUnlockedAndPlay(ctx);
        }
      });
    } else if (!requireRunningState) {
      confirmUnlockedAndPlay(ctx);
    }
  } catch (e) {}

  try {
    if ("speechSynthesis" in window) {
      var dummyUtter = new SpeechSynthesisUtterance(" ");
      dummyUtter.volume = 0;
      window.speechSynthesis.speak(dummyUtter);
    }
  } catch (e) {}
}

function toggleKitchenSound() {
  if (!soundEnabled) {
    unlockAudioCore(true, false);
  } else {
    soundEnabled = false;
    userManuallyMuted = true;
    isUnlockInProgress = false;
    stopChimeQueueNow();
    stopSpeakingNow();
    updateSoundUI();
    syncForegroundStateToServiceWorker();
  }
}

document.addEventListener("visibilitychange", function() {
  syncForegroundStateToServiceWorker();
  if (document.hidden) {
    hiddenSinceAt = Date.now();
  } else {
    var sleptMs = hiddenSinceAt > 0 ? (Date.now() - hiddenSinceAt) : 0;
    hiddenSinceAt = 0;
    if (sleptMs >= HARD_RELOAD_SLEEP_MS) {
      forceReloadPageNow();
      return;
    }
    needsWakeRefresh = true;
    fetchOrdersFromFirebase();
    if (!userManuallyMuted) {
      unlockAudioCore(!hasPlayedWelcomeChime, true);
    }
    if (keepAwakeMinutes > 0) {
      refreshScreenWakeLockTimer();
    }
  }
});

window.addEventListener("pageshow", function(ev) {
  syncForegroundStateToServiceWorker();
  if (!userManuallyMuted) {
    unlockAudioCore(!hasPlayedWelcomeChime, true);
  }
  if (ev && ev.persisted) {
    needsWakeRefresh = true;
    fetchOrdersFromFirebase();
  }
});

window.addEventListener("focus", function() {
  if (!soundEnabled && !userManuallyMuted) {
    unlockAudioCore(!hasPlayedWelcomeChime, true);
  }
});

function handleScreenGesture(ev) {
  var nowMs = Date.now();
  var wasIdleLongTime = (nowMs - lastUserInteractionAt) >= IDLE_WAKE_THRESHOLD_MS;
  lastUserInteractionAt = nowMs;

  if (keepAwakeMinutes > 0) {
    refreshScreenWakeLockTimer();
  }

  if (needsWakeRefresh || wasIdleLongTime) {
    needsWakeRefresh = false;
    fetchOrdersFromFirebase();
    if (!userManuallyMuted && !isUnlockInProgress) {
      isUnlockInProgress = true;
      unlockAudioCore(!hasPlayedWelcomeChime, true);
      setTimeout(function() {
        isUnlockInProgress = false;
      }, 350);
    }
    return;
  }

  if (soundEnabled || userManuallyMuted || isUnlockInProgress) {
    return;
  }
  if (ev && ev.target && ev.target.closest && ev.target.closest("#soundToggleBtn")) {
    return;
  }
  isUnlockInProgress = true;
  unlockAudioCore(!hasPlayedWelcomeChime, true);
  setTimeout(function() {
    isUnlockInProgress = false;
  }, 300);
}

document.addEventListener("touchstart", handleScreenGesture, { passive: true });
document.addEventListener("touchmove", handleScreenGesture, { passive: true });
document.addEventListener("touchend", handleScreenGesture, { passive: true });
document.addEventListener("pointerdown", handleScreenGesture, { passive: true });
document.addEventListener("pointerup", handleScreenGesture, { passive: true });
document.addEventListener("wheel", handleScreenGesture, { passive: true });
document.addEventListener("click", handleScreenGesture);

function stopSpeakingNow() {
  speechQueue = [];
  speechPhraseQueue = [];
  if (speechPauseTimer) {
    clearTimeout(speechPauseTimer);
    speechPauseTimer = null;
  }
  isSpeakingQueueActive = false;
  syncForegroundStateToServiceWorker();
  try {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  } catch (e) {}
  if (speakingZoneType !== null) {
    speakingZoneType = null;
    renderOrders();
  }
  if (incomingChimeQueue.length > 0 && !isChimePlayingNow) {
    scheduleNextIncomingChime();
  }
}

function stopChimeQueueNow() {
  incomingChimeQueue = [];
  isChimePlayingNow = false;
  if (chimeDelayTimer) {
    clearTimeout(chimeDelayTimer);
    chimeDelayTimer = null;
  }
  syncForegroundStateToServiceWorker();
}

function updateSoundUI() {
  var btn = document.getElementById("soundToggleBtn");
  if (!btn) return;
  if (soundEnabled) {
    btn.className = "btn-sound is-on";
    btn.innerText = "🔊 เปิดเสียงแล้ว";
  } else {
    btn.className = "btn-sound is-off";
    btn.innerText = "🔇 แตะหรือสไลด์เพื่อเปิดเสียง";
  }
}

function playSingleChimeOnce(onFinishedCallback) {
  if (!soundEnabled || speechVolume <= 0) {
    if (typeof onFinishedCallback === "function") onFinishedCallback();
    return;
  }

  try {
    var ctx = getOrCreateAudioContext();
    if (!ctx) {
      if (typeof onFinishedCallback === "function") onFinishedCallback();
      return;
    }
    if (ctx.state !== "running" && typeof ctx.resume === "function") {
      ctx.resume().then(function() {
        scheduleThreeToneChime(ctx, onFinishedCallback);
      }).catch(function() {
        if (typeof onFinishedCallback === "function") onFinishedCallback();
      });
      return;
    }
    scheduleThreeToneChime(ctx, onFinishedCallback);
  } catch (e) {
    if (typeof onFinishedCallback === "function") onFinishedCallback();
  }
}

function scheduleNextIncomingChime() {
  if (!soundEnabled) {
    stopChimeQueueNow();
    return;
  }
  if (isChimePlayingNow || isSpeakingQueueActive || chimeDelayTimer) {
    return;
  }
  if (incomingChimeQueue.length === 0) {
    syncForegroundStateToServiceWorker();
    return;
  }

  var nowMs = Date.now();
  var elapsedSinceLast = lastChimeFinishedAt > 0 ? (nowMs - lastChimeFinishedAt) : CHIME_STAGGER_DELAY_MS;
  var waitMs = elapsedSinceLast < CHIME_STAGGER_DELAY_MS
    ? (CHIME_STAGGER_DELAY_MS - elapsedSinceLast)
    : 0;

  chimeDelayTimer = setTimeout(function() {
    chimeDelayTimer = null;
    if (!soundEnabled || incomingChimeQueue.length === 0) {
      syncForegroundStateToServiceWorker();
      return;
    }
    if (isSpeakingQueueActive) {
      return;
    }

    var nextOrderKey = incomingChimeQueue.shift();
    isChimePlayingNow = true;
    syncForegroundStateToServiceWorker();

    playSingleChimeOnce(function() {
      isChimePlayingNow = false;
      lastChimeFinishedAt = Date.now();
      syncForegroundStateToServiceWorker();

      if (soundEnabled && autoPlayOrders && nextOrderKey) {
        enqueueOrderSpeech(nextOrderKey, true);
      } else if (incomingChimeQueue.length > 0) {
        scheduleNextIncomingChime();
      }
    });
  }, waitMs);
}

// แจ้งเตือนนับเป็นรายคน: ดัง 1 ครั้งต่อคน แต่ถ้าคนเดิมสั่งซ้ำหลังผ่านไป 3 นาที จะดังแจ้งเตือนใหม่ได้
function triggerIncomingOrderChime(newlyArrivedOrders) {
  if (!soundEnabled || !Array.isArray(newlyArrivedOrders) || newlyArrivedOrders.length === 0) return;

  var nowMs = Date.now();
  var keysToRing = [];

  for (var i = 0; i < newlyArrivedOrders.length; i++) {
    var ord = newlyArrivedOrders[i];
    if (!ord || !ord._key) continue;
    var custNorm = String(ord.customer || ord._key).trim().toLowerCase();
    var lastAt = lastCustomerChimeAt[custNorm] || 0;

    if ((nowMs - lastAt) >= CUSTOMER_CHIME_COOLDOWN_MS) {
      lastCustomerChimeAt[custNorm] = nowMs;
      keysToRing.push(ord._key);
    }
  }

  if (keysToRing.length === 0) return;

  for (var k = 0; k < keysToRing.length; k++) {
    incomingChimeQueue.push(keysToRing[k]);
  }
  scheduleNextIncomingChime();
}

function detectDishCategory(item) {
  if (!item) return "rice";
  var opts = item.options || {};
  var menuId = (opts.menuId || "").toLowerCase();
  var title = (item.menuLabel || item.menu || item.baseMenu || "").toLowerCase();
  var combined = menuId + " " + title;

  if (
    menuId === "radna" ||
    menuId === "padseeew" ||
    menuId === "noodle" ||
    /ราดหน้า|ผัดซีอิ๊ว|ก๋วยเตี๋ยว|เส้นใหญ่|เส้นหมี่|เส้นเล็ก|บะหมี่|หมี่กรอบ|วุ้นเส้น|เกาเหลา|โกยซีหมี่|คั่วไก่/.test(combined)
  ) {
    return "noodle";
  }

  return "rice";
}

// ==================== วิเคราะห์เมนูข้าวที่ผัดร่วมกันได้ (ก๋วยเตี๋ยวไม่ใช้ฟังก์ชันนี้) ====================
function extractDishCoreSignature(item) {
  var clean = formatCleanDishTitle(item);
  var core = clean
    .replace(/\+.*$/g, "")
    .replace(/\(.*?\)/g, "")
    .replace(/\s*(ไข่ดาว|ไข่เจียว|ไข่ข้น|พิเศษ|ธรรมดา|ไม่ผัก|เผ็ดน้อย|เผ็ดมาก|ไม่เผ็ด|แยกน้ำ|ราดข้าว|กับข้าว).*$/g, "")
    .replace(/\s+/g, "")
    .trim();

  var bases = ["ผัดกะเพรา", "กะเพรา", "ผัดพริกแกง", "พริกแกง", "ผัดคะน้า", "คะน้า", "ผัดผงกะหรี่", "ผัดพริกเผา", "ผัดน้ำมันหอย", "ทอดกระเทียม", "กระเทียม", "ข้าวผัด"];
  var matchedBase = "";
  var rest = core;

  for (var b = 0; b < bases.length; b++) {
    var idx = core.indexOf(bases[b]);
    if (idx !== -1) {
      matchedBase = bases[b].replace(/^ผัด/, "");
      rest = core.slice(idx + bases[b].length);
      break;
    }
  }

  if (!matchedBase) {
    matchedBase = core;
    rest = "";
  }

  var proteinTokens = ["หมูสับ", "หมูชิ้น", "หมูกรอบ", "หมูเด้ง", "หมู", "ไก่", "กุ้ง", "หมึก", "ปลาหมึก", "ทะเล", "เนื้อ", "เป็ด", "ไข่เยี่ยวม้า", "เต้าหู้", "ปลากระป๋อง"];
  var foundProteins = [];
  for (var p = 0; p < proteinTokens.length; p++) {
    var tok = proteinTokens[p];
    if (rest.indexOf(tok) !== -1) {
      if (tok === "หมู" && (foundProteins.indexOf("หมูสับ") !== -1 || foundProteins.indexOf("หมูชิ้น") !== -1 || foundProteins.indexOf("หมูกรอบ") !== -1 || foundProteins.indexOf("หมูเด้ง") !== -1)) {
        continue;
      }
      if (tok === "หมึก" && foundProteins.indexOf("ปลาหมึก") !== -1) {
        continue;
      }
      foundProteins.push(tok);
    }
  }

  return {
    base: matchedBase,
    proteins: foundProteins,
    rawRest: rest
  };
}

function canCookDishesTogether(sigA, sigB) {
  if (!sigA || !sigB || !sigA.base || sigA.base !== sigB.base) return false;
  if (sigA.base === "ข้าวเปล่า" || sigA.base === "บิลกระดาษ") return false;

  if (sigA.proteins.length === 0 && sigB.proteins.length === 0) {
    return sigA.rawRest === sigB.rawRest;
  }
  if (sigA.proteins.length === 0 || sigB.proteins.length === 0) {
    return false;
  }

  var aSubsetOfB = sigA.proteins.every(function(p) { return sigB.proteins.indexOf(p) !== -1; });
  var bSubsetOfA = sigB.proteins.every(function(p) { return sigA.proteins.indexOf(p) !== -1; });
  return aSubsetOfB || bSubsetOfA;
}

// มาร์คเฉพาะรายการแรกที่อยู่ด้านบนสุดในโซนข้าวเท่านั้น
function computeTopBatchableRiceKeys(sortedRiceEntries) {
  var batchableMap = {};
  if (!showBatchTag || !Array.isArray(sortedRiceEntries) || sortedRiceEntries.length < 2) {
    return batchableMap;
  }

  var activeEntries = [];
  for (var i = 0; i < sortedRiceEntries.length; i++) {
    var ent = sortedRiceEntries[i];
    if (!ent || !ent.order || !ent.item || Boolean(ent.item.done)) continue;
    activeEntries.push({
      uid: ent.order._key + "_" + ent.itemIndex,
      orderKey: ent.order._key,
      sig: extractDishCoreSignature(ent.item)
    });
  }

  for (var a = 0; a < activeEntries.length; a++) {
    for (var b = a + 1; b < activeEntries.length; b++) {
      if (activeEntries[a].orderKey === activeEntries[b].orderKey) continue;
      if (canCookDishesTogether(activeEntries[a].sig, activeEntries[b].sig)) {
        batchableMap[activeEntries[a].uid] = true;
        break;
      }
    }
  }
  return batchableMap;
}

function getDisplayUnitWord(item) {
  if (!item) return "รายการ";
  var opts = item.options || {};
  var menuId = (opts.menuId || "").toLowerCase();
  var rawTitle = item.menuLabel || item.menu || item.baseMenu || "";
  var orderType = opts.orderType || (rawTitle.indexOf("กลับบ้าน") !== -1 ? "กลับบ้าน" : "ทานที่ร้าน");

  if (orderType === "กลับบ้าน") {
    if (menuId === "radna" || rawTitle.indexOf("ราดหน้า") === 0) {
      return "ถุง";
    }
    if (menuId === "plainrice" || menuId === "steamedrice" || /ข้าวเปล่า/.test(rawTitle)) {
      return "ถุง";
    }
  }
  return item.unitWord || "รายการ";
}

function formatSpeechDishTitle(item) {
  var clean = formatCleanDishTitle(item);
  return clean
    .replace(/\s*\+\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildOrderSpeechPhrases(targetOrder, isAutoIncoming) {
  if (!targetOrder || targetOrder.status === "done" || targetOrder.isPaperBill) return [];

  var itemsList = Array.isArray(targetOrder.items) ? targetOrder.items : [];
  var dishPhrases = [];

  for (var j = 0; j < itemsList.length; j++) {
    var it = itemsList[j];
    if (Boolean(it.done)) continue;

    var title = formatSpeechDishTitle(it);
    var qty = it.qty || 1;
    var unit = getDisplayUnitWord(it);
    var line = title + " " + qty + " " + unit;
    if (it.note && it.note.trim() !== "" && it.note.trim() !== "-") {
      var cleanNote = it.note.trim().replace(/\s*\+\s*/g, " ").replace(/\s+/g, " ");
      line += " หมายเหตุ " + cleanNote;
    }
    dishPhrases.push(line);
  }

  if (dishPhrases.length === 0) return [];

  var phrases = [];
  var headerText = (isAutoIncoming ? "ออเดอร์ใหม่ " : "") + (targetOrder.customer || "ไม่ระบุโต๊ะ");
  phrases.push({ text: headerText, pauseAfterMs: 550 });

  for (var k = 0; k < dishPhrases.length; k++) {
    var isLastDish = (k === dishPhrases.length - 1);
    var spokenDishText = (dishPhrases.length > 1 && isLastDish)
      ? ("และ " + dishPhrases[k])
      : dishPhrases[k];

    phrases.push({
      text: spokenDishText,
      pauseAfterMs: isLastDish ? 400 : 700
    });
  }

  return phrases;
}

// ==================== สร้างคิวเสียงอ่านรายการทั้งหมดในโซน (ข้าว หรือ ก๋วยเตี๋ยว) ====================
function buildZoneSpeechPhrases(zoneType) {
  var todayKey = getTodayDateKey();
  var zoneEntries = [];

  for (var i = 0; i < allOrders.length; i++) {
    var ord = allOrders[i];
    if (!ord || ord.status === "done" || ord.isPaperBill || ord._dateKey !== todayKey) continue;
    var items = Array.isArray(ord.items) ? ord.items : [];
    for (var j = 0; j < items.length; j++) {
      if (Boolean(items[j].done)) continue;
      var cat = detectDishCategory(items[j]);
      if (cat === zoneType) {
        zoneEntries.push({ order: ord, item: items[j] });
      }
    }
  }

  if (zoneEntries.length === 0) return [];

  var phrases = [];
  var zoneHeader = zoneType === "noodle"
    ? ("รายการก๋วยเตี๋ยวทั้งหมด " + zoneEntries.length + " รายการ")
    : ("รายการข้าวทั้งหมด " + zoneEntries.length + " รายการ");
  phrases.push({ text: zoneHeader, pauseAfterMs: 600 });

  for (var k = 0; k < zoneEntries.length; k++) {
    var ent = zoneEntries[k];
    var title = formatSpeechDishTitle(ent.item);
    var qty = ent.item.qty || 1;
    var unit = getDisplayUnitWord(ent.item);
    var customerName = ent.order.customer || "ไม่ระบุโต๊ะ";
    var line = title + " " + qty + " " + unit + " ของ " + customerName;

    if (ent.item.note && ent.item.note.trim() !== "" && ent.item.note.trim() !== "-") {
      var cleanNote = ent.item.note.trim().replace(/\s*\+\s*/g, " ").replace(/\s+/g, " ");
      line += " หมายเหตุ " + cleanNote;
    }

    var isLast = (k === zoneEntries.length - 1);
    phrases.push({
      text: line,
      pauseAfterMs: isLast ? 400 : 650
    });
  }

  return phrases;
}

function speakZoneItems(zoneType, ev) {
  if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
  if (!("speechSynthesis" in window)) return;

  if (!soundEnabled) unlockAudioCore(false, false);

  if (speakingZoneType === zoneType && isSpeakingQueueActive) {
    stopSpeakingNow();
    return;
  }

  stopSpeakingNow();
  var phrases = buildZoneSpeechPhrases(zoneType);
  if (!phrases || phrases.length === 0) return;

  isSpeakingQueueActive = true;
  speakingZoneType = zoneType;
  speechPhraseQueue = phrases;
  syncForegroundStateToServiceWorker();
  renderOrders();

  speakNextPhraseInOrder();
}

function speakNextPhraseInOrder() {
  if (speechPhraseQueue.length === 0) {
    processNextSpeechQueue();
    return;
  }

  var currentPhrase = speechPhraseQueue.shift();
  var phraseText = currentPhrase.text;
  var pauseMs = currentPhrase.pauseAfterMs || 650;

  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }

    var utter = new SpeechSynthesisUtterance(phraseText);
    utter.lang = "th-TH";
    utter.volume = 1.0;
    utter.rate = speechRate;

    var advanced = false;
    function advanceAfterPause() {
      if (advanced) return;
      advanced = true;
      clearTimeout(safetyTimeout);
      if (speechPhraseQueue.length > 0) {
        speechPauseTimer = setTimeout(function() {
          speechPauseTimer = null;
          speakNextPhraseInOrder();
        }, pauseMs);
      } else {
        processNextSpeechQueue();
      }
    }

    var safetyTimeout = setTimeout(advanceAfterPause, Math.max(3000, phraseText.length * 160));

    utter.onend = advanceAfterPause;
    utter.onerror = advanceAfterPause;

    window.speechSynthesis.speak(utter);
  } catch (e) {
    processNextSpeechQueue();
  }
}

function processNextSpeechQueue() {
  if (speechPauseTimer) {
    clearTimeout(speechPauseTimer);
    speechPauseTimer = null;
  }

  if (speechQueue.length === 0) {
    isSpeakingQueueActive = false;
    speakingZoneType = null;
    syncForegroundStateToServiceWorker();
    renderOrders();
    if (incomingChimeQueue.length > 0) {
      scheduleNextIncomingChime();
    }
    return;
  }

  var job = speechQueue.shift();
  var targetOrder = null;
  for (var i = 0; i < allOrders.length; i++) {
    if (allOrders[i]._key === job.orderKey) {
      targetOrder = allOrders[i];
      break;
    }
  }

  if (!targetOrder || targetOrder.status === "done" || targetOrder.isPaperBill) {
    processNextSpeechQueue();
    return;
  }

  var phrases = buildOrderSpeechPhrases(targetOrder, Boolean(job.isAutoIncoming));
  if (!phrases || phrases.length === 0) {
    processNextSpeechQueue();
    return;
  }

  isSpeakingQueueActive = true;
  speakingZoneType = null;
  speechPhraseQueue = phrases;
  syncForegroundStateToServiceWorker();
  renderOrders();

  speakNextPhraseInOrder();
}

function enqueueOrderSpeech(orderKey, isAutoIncoming) {
  if (!("speechSynthesis" in window)) return;
  speechQueue.push({ orderKey: orderKey, isAutoIncoming: Boolean(isAutoIncoming) });
  if (!isSpeakingQueueActive) {
    processNextSpeechQueue();
  }
}

function formatCleanDishTitle(item) {
  if (!item) return "";
  var raw = item.menuLabel || item.menu || "";
  return raw
    .replace(/\s*·\s*ทานที่ร้าน/g, "")
    .replace(/\s*·\s*กลับบ้าน/g, "")
    .trim();
}

function getDateKeyOffset(daysOffset) {
  var d = new Date();
  d.setDate(d.getDate() + (daysOffset || 0));
  var y = d.getFullYear();
  var m = (d.getMonth() + 1).toString().padStart(2, "0");
  var day = d.getDate().toString().padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function getTodayDateKey() {
  return getDateKeyOffset(0);
}

function getOrderDateKey(ord) {
  if (ord && typeof ord.orderDate === "string" && ord.orderDate.trim() !== "") {
    return ord.orderDate.trim();
  }
  if (ord && ord.createdAt) {
    var d = new Date(Number(ord.createdAt));
    if (!isNaN(d.getTime())) {
      var y = d.getFullYear();
      var m = (d.getMonth() + 1).toString().padStart(2, "0");
      var day = d.getDate().toString().padStart(2, "0");
      return y + "-" + m + "-" + day;
    }
  }
  return getTodayDateKey();
}

function formatThaiDateHeading(dateKey) {
  var todayKey = getTodayDateKey();
  var yesterdayKey = getDateKeyOffset(-1);

  var parts = (dateKey || "").split("-");
  var dateText = dateKey;
  if (parts.length === 3) {
    var months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    var day = parseInt(parts[2], 10);
    var mIdx = parseInt(parts[1], 10) - 1;
    var thaiYear = parseInt(parts[0], 10) + 543;
    dateText = day + " " + (months[mIdx] || parts[1]) + " " + thaiYear;
  }

  if (dateKey === todayKey) return "วันนี้ (" + dateText + ")";
  if (dateKey === yesterdayKey) return "เมื่อวาน (" + dateText + ")";
  return "วันที่ " + dateText;
}

function togglePastDateGroup(dateKey) {
  expandedPastDates[dateKey] = !expandedPastDates[dateKey];
  renderOrders();
}

function formatOrderTimeFallback(ord) {
  if (ord && typeof ord.time === "string" && ord.time.trim() !== "") {
    return ord.time.trim();
  }
  if (ord && ord.createdAt) {
    var d = new Date(Number(ord.createdAt));
    if (!isNaN(d.getTime())) {
      return d.getHours().toString().padStart(2, "0") + ":" + d.getMinutes().toString().padStart(2, "0") + " น.";
    }
  }
  return "";
}

function fetchOrdersFromFirebase() {
  if (activeHoldTimer || isClearingDoneOrders) return;

  fetch(FIREBASE_DB_URL + "/orders.json?t=" + Date.now())
    .then(function(res) { return res.json(); })
    .then(function(data) {
      if (isClearingDoneOrders) return;
      var today = getTodayDateKey();
      var list = [];
      var newlyArrivedOrders = [];

      if (data && typeof data === "object") {
        var keys = Object.keys(data);
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i];
          var ord = data[k];
          if (!ord || typeof ord !== "object") continue;
          ord._key = k;
          ord._dateKey = getOrderDateKey(ord);
          ord._timeLabel = formatOrderTimeFallback(ord);

          list.push(ord);

          if (!knownBatchIds[k]) {
            knownBatchIds[k] = true;
            if (!isFirstLoad && ord._dateKey === today && ord.status !== "done" && !ord.isPaperBill) {
              unreadOrderKeys[k] = true;
              newlyArrivedOrders.push(ord);
            }
          }
        }
      }

      // เรียงลำดับให้รายการล่าสุดอยู่ด้านบนสุดเสมอ
      list.sort(function(a, b) {
        return (b.createdAt || 0) - (a.createdAt || 0);
      });

      allOrders = list;
      isFirstLoad = false;

      renderOrders();

      if (newlyArrivedOrders.length > 0 && soundEnabled) {
        newlyArrivedOrders.sort(function(a, b) {
          return (a.createdAt || 0) - (b.createdAt || 0);
        });
        triggerIncomingOrderChime(newlyArrivedOrders);
      }
    })
    .catch(function() {});
}

function setFilter(filterKey, btnEl) {
  currentFilter = filterKey;
  var btns = document.querySelectorAll(".filter-btn");
  for (var i = 0; i < btns.length; i++) {
    btns[i].classList.remove("active");
  }
  if (btnEl) btnEl.classList.add("active");
  renderOrders();
}

function startHoldAction(btnEl, orderKey, nextStatus, defaultLabelText) {
  cancelHoldAction(false);
  activeHoldBtn = btnEl;
  activeHoldDefaultText = defaultLabelText;

  var labelEl = btnEl.querySelector(".hold-btn-label");
  if (labelEl) {
    labelEl.innerText = "กดค้าง 1 วิ...";
  }

  void btnEl.offsetWidth;
  btnEl.classList.add("is-holding");

  activeHoldTimer = setTimeout(function() {
    cancelHoldAction(true);
    markOrderStatus(orderKey, nextStatus);
  }, 500);
}

function cancelHoldAction(isCompleted) {
  if (activeHoldTimer) {
    clearTimeout(activeHoldTimer);
    activeHoldTimer = null;
  }
  if (activeHoldBtn) {
    activeHoldBtn.classList.remove("is-holding");
    if (!isCompleted) {
      var labelEl = activeHoldBtn.querySelector(".hold-btn-label");
      if (labelEl) {
        labelEl.innerText = activeHoldDefaultText;
      }
    }
    activeHoldBtn = null;
  }
}

// ==================== แตะเมนู: ครั้งแรกเอาขอบแดงออก ครั้งที่สองถึงขีดฆ่า ====================
function onKdsDishRowTap(orderKey, itemIndex, ev) {
  if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();

  if (unreadOrderKeys[orderKey]) {
    markOrderAsRead(orderKey);
    return;
  }

  toggleDishDone(orderKey, itemIndex, ev);
}

function toggleDishDone(orderKey, itemIndex, ev) {
  if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
  var targetOrder = null;
  for (var i = 0; i < allOrders.length; i++) {
    if (allOrders[i]._key === orderKey) {
      targetOrder = allOrders[i];
      break;
    }
  }
  if (!targetOrder || targetOrder.status === "done" || targetOrder.isPaperBill) return;
  if (!Array.isArray(targetOrder.items) || !targetOrder.items[itemIndex]) return;

  var nextItemDone = !Boolean(targetOrder.items[itemIndex].done);
  targetOrder.items[itemIndex].done = nextItemDone;

  var allItemsFinished = targetOrder.items.every(function(it) {
    return Boolean(it && it.done);
  });

  if (allItemsFinished) {
    markOrderStatus(orderKey, "done");
    return;
  }

  renderOrders();

  fetch(FIREBASE_DB_URL + "/orders/" + orderKey + "/items/" + itemIndex + "/done.json", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(nextItemDone)
  }).catch(function() {});
}

function markOrderStatus(orderKey, nextStatus) {
  var targetOrder = null;
  for (var i = 0; i < allOrders.length; i++) {
    if (allOrders[i]._key === orderKey) {
      targetOrder = allOrders[i];
      break;
    }
  }
  if (!targetOrder) return;

  targetOrder.status = nextStatus;
  markOrderAsRead(orderKey);

  if (nextStatus === "done") {
    targetOrder.doneAt = Date.now();
    playActionChimeEffect("complete");
  } else {
    playActionChimeEffect("reopen");
  }

  if (Array.isArray(targetOrder.items)) {
    for (var j = 0; j < targetOrder.items.length; j++) {
      targetOrder.items[j].done = (nextStatus === "done");
    }
  }

  renderOrders();

  fetch(FIREBASE_DB_URL + "/orders/" + orderKey + "/status.json", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(nextStatus)
  }).catch(function() {});

  if (Array.isArray(targetOrder.items)) {
    fetch(FIREBASE_DB_URL + "/orders/" + orderKey + "/items.json", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(targetOrder.items)
    }).catch(function() {});
  }
}

// ==================== สร้างแถวรายการในโซน ข้าว (บน) / ก๋วยเตี๋ยว (ล่าง) ====================
function createKdsZoneDishRow(entry, batchableMap) {
  var ord = entry.order;
  var it = entry.item;
  var itemIndex = entry.itemIndex;

  var isUnread = Boolean(unreadOrderKeys[ord._key]);
  var isItemDone = Boolean(it.done);
  var title = formatCleanDishTitle(it);
  var qty = it.qty || 1;
  var unit = getDisplayUnitWord(it);
  var hasNote = it.note && it.note.trim() !== "" && it.note.trim() !== "-";
  var isBatchMatch = !isItemDone && batchableMap && Boolean(batchableMap[ord._key + "_" + itemIndex]);

  var row = document.createElement("div");
  row.setAttribute("data-order-key", ord._key);
  row.className = "kds-dish-row" +
    (isUnread ? " is-unread" : "") +
    (isItemDone ? " is-item-done" : "");

  row.onclick = function(ev) {
    onKdsDishRowTap(ord._key, itemIndex, ev);
  };

  var unreadTagHTML = isUnread ? '<span class="row-unread-tag">ใหม่</span>' : '';
  var batchTagHTML = isBatchMatch ? '<span class="batch-match-tag">ผัดร่วมได้</span>' : '';

  // บรรทัดที่ 1: ชื่อเมนู + ป้ายสถานะ | บรรทัดที่ 2: จำนวน + หน่วย คงที่ตลอดทุกจาน
  row.innerHTML =
    '<div class="kds-dish-info">' +
      '<div class="kds-dish-title-line">' +
        '<span class="kds-dish-title">' + title + '</span>' +
        unreadTagHTML +
        batchTagHTML +
      '</div>' +
      '<div class="kds-dish-qty-line">' +
        '<span class="kds-dish-qty-unit">' + qty + ' ' + unit + '</span>' +
      '</div>' +
      (hasNote ? '<div class="kds-dish-note">หมายเหตุ: ' + it.note + '</div>' : '') +
    '</div>' +
    '<div class="kds-origin-meta">' +
      '<span class="kds-table-name">' + (ord.customer || "ไม่ระบุโต๊ะ") + '</span>' +
      '<span class="kds-time-sub">' + (ord._timeLabel || "") + '</span>' +
    '</div>';

  if (isUnread && unreadCardObserver) {
    unreadCardObserver.observe(row);
  }

  return row;
}

function createKdsZonePanel(zoneType, zoneTitle, entriesList, batchableMap) {
  var panel = document.createElement("div");
  panel.className = "kds-zone-panel " + (zoneType === "noodle" ? "zone-noodle" : "zone-rice");

  var remainingCount = 0;
  for (var c = 0; c < entriesList.length; c++) {
    if (!Boolean(entriesList[c].item.done)) {
      remainingCount += 1;
    }
  }

  var isSpeakingZone = (speakingZoneType === zoneType && isSpeakingQueueActive);
  var playTriangleSVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
  var stopSquareSVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"></rect></svg>';

  // รวมปุ่มเล่นเสียงเข้าไปอยู่ในปุ่มจำนวนรายการรวม
  var countSpeakBtnHTML = remainingCount > 0
    ? '<button type="button" class="btn-zone-count-speak' + (isSpeakingZone ? ' is-speaking' : '') + '" onclick="speakZoneItems(\'' + zoneType + '\', event)" title="แตะเพื่อฟังรายการ' + zoneTitle + 'ทั้งหมด">' +
        (isSpeakingZone ? stopSquareSVG : playTriangleSVG) +
        '<span>' + remainingCount + ' รายการ</span>' +
      '</button>'
    : '<button type="button" class="btn-zone-count-speak" disabled><span>0 รายการ</span></button>';

  panel.innerHTML =
    '<div class="kds-zone-header">' +
      '<span class="kds-zone-title">' + zoneTitle + '</span>' +
      countSpeakBtnHTML +
    '</div>' +
    '<div class="kds-zone-body"></div>';

  var bodyEl = panel.querySelector(".kds-zone-body");

  if (entriesList.length === 0) {
    bodyEl.innerHTML = '<div class="kds-zone-empty">ไม่มีรายการค้าง</div>';
  } else {
    for (var i = 0; i < entriesList.length; i++) {
      bodyEl.appendChild(createKdsZoneDishRow(entriesList[i], batchableMap));
    }
  }

  return panel;
}

function createPaperBillCardElement(ord) {
  var isDoneCard = ord.status === "done";
  var card = document.createElement("div");
  card.setAttribute("data-order-key", ord._key);
  card.className = "order-card is-paper-bill" + (isDoneCard ? " is-done" : "");

  var paperBtnText = isDoneCard ? "↩ ย้อนกลับ" : "✓ เสร็จ";
  var paperBtnHTML = isDoneCard
    ? '<button type="button" class="btn-hold-action btn-hold-reopen" ' +
        'onpointerdown="startHoldAction(this, \'' + ord._key + '\', \'pending\', \'' + paperBtnText + '\')" ' +
        'onpointerup="cancelHoldAction(false)" ' +
        'onpointerleave="cancelHoldAction(false)" ' +
        'onpointercancel="cancelHoldAction(false)" ' +
        'oncontextmenu="return false;">' +
        '<span class="hold-progress-fill"></span>' +
        '<span class="hold-btn-label">' + paperBtnText + '</span>' +
      '</button>'
    : '<button type="button" class="btn-hold-action btn-hold-complete" ' +
        'onpointerdown="startHoldAction(this, \'' + ord._key + '\', \'done\', \'' + paperBtnText + '\')" ' +
        'onpointerup="cancelHoldAction(false)" ' +
        'onpointerleave="cancelHoldAction(false)" ' +
        'onpointercancel="cancelHoldAction(false)" ' +
        'oncontextmenu="return false;">' +
        '<span class="hold-progress-fill"></span>' +
        '<span class="hold-btn-label">' + paperBtnText + '</span>' +
      '</button>';

  card.innerHTML =
    '<div class="header-left-group">' +
      '<span class="customer-tag">' + (ord.customer || "บิลกระดาษ") + '</span>' +
      '<span class="time-tag">' + (ord._timeLabel || "") + '</span>' +
    '</div>' +
    paperBtnHTML;

  return card;
}

// ==================== การ์ดในหน้า "ทำเสร็จแล้ว": รวมรายการรายคนทั้งข้าวและก๋วยเตี๋ยวเพื่อคิดเงิน ====================
function createCustomerSummaryBillCard(customerGroup) {
  if (customerGroup.isPaperBill && customerGroup.orders.length === 1) {
    return createPaperBillCardElement(customerGroup.orders[0]);
  }

  var hasPending = customerGroup.pendingCount > 0;
  var card = document.createElement("div");
  card.className = "order-card" + (hasPending ? " has-pending-items" : "");

  var statusPillHTML = hasPending
    ? '<span class="bill-status-pill is-partial">กำลังทำอยู่ ' + customerGroup.pendingCount + ' รายการ</span>'
    : '<span class="bill-status-pill">ครบแล้ว (' + customerGroup.totalCount + ' รายการ)</span>';

  var dishesHTML = "";
  for (var j = 0; j < customerGroup.allItems.length; j++) {
    var entry = customerGroup.allItems[j];
    var it = entry.item;
    var isItemFinished = Boolean(it.done) || entry.orderStatus === "done";
    var title = formatCleanDishTitle(it);
    var qty = it.qty || 1;
    var unit = getDisplayUnitWord(it);

    dishesHTML +=
      '<div class="done-dish-row ' + (isItemFinished ? 'is-finished' : 'is-still-cooking') + '">' +
        '<span class="done-dish-text">' + title + ' ' + qty + ' ' + unit + '</span>' +
        (isItemFinished
          ? '<span class="done-status-badge">✓ เสร็จ</span>'
          : '<span class="cooking-status-badge">กำลังทำอยู่</span>') +
      '</div>';
  }

  // ปุ่มย้อนกลับสำหรับบิลที่ทำเสร็จแล้วในกลุ่มของลูกค้าคนนี้
  var doneOrderKeys = customerGroup.doneOrderKeys;
  var footerHTML = "";
  if (doneOrderKeys.length === 1) {
    var defaultReopenText = "↩ ย้อนกลับ";
    footerHTML =
      '<div class="order-card-footer">' +
        '<button type="button" class="btn-hold-action btn-hold-reopen" ' +
          'onpointerdown="startHoldAction(this, \'' + doneOrderKeys[0] + '\', \'pending\', \'' + defaultReopenText + '\')" ' +
          'onpointerup="cancelHoldAction(false)" ' +
          'onpointerleave="cancelHoldAction(false)" ' +
          'onpointercancel="cancelHoldAction(false)" ' +
          'oncontextmenu="return false;">' +
          '<span class="hold-progress-fill"></span>' +
          '<span class="hold-btn-label">' + defaultReopenText + '</span>' +
        '</button>' +
      '</div>';
  }

  card.innerHTML =
    '<div class="order-card-header">' +
      '<div class="header-left-group">' +
        '<div class="customer-tag">' + customerGroup.customerName + '</div>' +
        statusPillHTML +
      '</div>' +
      '<div class="header-right-group">' +
        '<div class="time-tag">' + customerGroup.latestTimeLabel + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="done-dish-list">' + dishesHTML + '</div>' +
    footerHTML;

  return card;
}

function buildCustomerBillingGroups(ordersForDate) {
  var groupMap = {};
  var orderedGroups = [];

  for (var i = 0; i < ordersForDate.length; i++) {
    var ord = ordersForDate[i];
    if (!ord) continue;

    var rawName = (ord.customer || "ไม่ระบุโต๊ะ").trim();
    var groupKey = ord.isPaperBill ? ("paper_" + ord._key) : rawName.toLowerCase();

    if (!groupMap[groupKey]) {
      groupMap[groupKey] = {
        customerName: rawName,
        isPaperBill: Boolean(ord.isPaperBill),
        latestTimeLabel: ord._timeLabel || "",
        orders: [],
        doneOrderKeys: [],
        allItems: [],
        doneCount: 0,
        pendingCount: 0,
        totalCount: 0
      };
      orderedGroups.push(groupMap[groupKey]);
    }

    var grp = groupMap[groupKey];
    grp.orders.push(ord);
    if (ord.status === "done") {
      grp.doneOrderKeys.push(ord._key);
    }

    var items = Array.isArray(ord.items) ? ord.items : [];
    for (var j = 0; j < items.length; j++) {
      var isDoneItem = Boolean(items[j].done) || ord.status === "done";
      grp.allItems.push({
        item: items[j],
        orderStatus: ord.status
      });
      grp.totalCount += 1;
      if (isDoneItem) {
        grp.doneCount += 1;
      } else {
        grp.pendingCount += 1;
      }
    }
  }

  // แสดงเฉพาะลูกค้าที่มีรายการทำเสร็จแล้วอย่างน้อย 1 รายการ (พร้อมโชว์รายการที่ยังกำลังทำอยู่ของคนนั้นด้วย)
  return orderedGroups.filter(function(g) {
    return g.doneCount > 0;
  });
}

function createAddPaperBillBottomButton() {
  var btn = document.createElement("button");
  btn.type = "button";
  btn.id = "addPaperBillBottomBtn";
  btn.className = "btn-add-paper-bottom";
  btn.disabled = isAddingPaperBill;
  btn.innerHTML = "+ เพิ่มบิลกระดาษ";
  btn.onclick = addPaperBillOrder;
  return btn;
}

function renderOrders() {
  var todayKey = getTodayDateKey();
  var activeTodayList = [];
  var ordersByDateMap = {};
  var allDateKeys = [];

  for (var i = 0; i < allOrders.length; i++) {
    var ord = allOrders[i];
    var dk = ord._dateKey || todayKey;
    if (!ordersByDateMap[dk]) {
      ordersByDateMap[dk] = [];
      allDateKeys.push(dk);
    }
    ordersByDateMap[dk].push(ord);

    if (dk === todayKey && ord.status !== "done") {
      activeTodayList.push(ord);
    }
  }

  var todayCustomerGroups = buildCustomerBillingGroups(ordersByDateMap[todayKey] || []);

  document.getElementById("countActive").innerText = activeTodayList.length;
  document.getElementById("countDone").innerText = todayCustomerGroups.length;
  updateClearDoneButtonState();

  var grid = document.getElementById("ordersGrid");
  grid.innerHTML = "";

  if (currentFilter === "active") {
    var riceEntries = [];
    var noodleEntries = [];
    var paperBills = [];

    for (var k = 0; k < activeTodayList.length; k++) {
      var actOrd = activeTodayList[k];
      if (actOrd.isPaperBill) {
        paperBills.push(actOrd);
        continue;
      }
      var items = Array.isArray(actOrd.items) ? actOrd.items : [];
      for (var m = 0; m < items.length; m++) {
        var cat = detectDishCategory(items[m]);
        var entryObj = {
          order: actOrd,
          item: items[m],
          itemIndex: m
        };
        if (cat === "noodle") {
          noodleEntries.push(entryObj);
        } else {
          riceEntries.push(entryObj);
        }
      }
    }

    // ผัดร่วมได้ คำนวณเฉพาะโซนข้าวเท่านั้น ก๋วยเตี๋ยวส่ง null เพื่อไม่ให้ขึ้นป้าย
    var riceBatchMap = computeTopBatchableRiceKeys(riceEntries);

    // โซนบน: ข้าว
    grid.appendChild(createKdsZonePanel("rice", "ข้าว", riceEntries, riceBatchMap));

    // โซนล่าง: ก๋วยเตี๋ยว (ไม่ใช้ป้ายผัดร่วมได้)
    grid.appendChild(createKdsZonePanel("noodle", "ก๋วยเตี๋ยว", noodleEntries, null));

    if (paperBills.length > 0) {
      var paperStrip = document.createElement("div");
      paperStrip.className = "paper-bills-strip";
      for (var p = 0; p < paperBills.length; p++) {
        paperStrip.appendChild(createPaperBillCardElement(paperBills[p]));
      }
      grid.appendChild(paperStrip);
    }

    grid.appendChild(createAddPaperBillBottomButton());
    return;
  }

  // ==================== แท็บ "ทำเสร็จแล้ว": รวมรายการรายคนทั้งข้าวและก๋วยเตี๋ยว ====================
  allDateKeys.sort(function(a, b) {
    return b.localeCompare(a);
  });

  var hasAnyDoneGroups = false;
  for (var g = 0; g < allDateKeys.length; g++) {
    var groupDateKey = allDateKeys[g];
    var customerGroupsForDay = buildCustomerBillingGroups(ordersByDateMap[groupDateKey] || []);
    if (customerGroupsForDay.length === 0) continue;

    hasAnyDoneGroups = true;
    var isTodayGroup = groupDateKey === todayKey;
    var isExpanded = isTodayGroup ? true : Boolean(expandedPastDates[groupDateKey]);

    var headerEl = document.createElement("div");
    headerEl.className = "date-group-header" + (isTodayGroup ? " is-today-group" : "");
    if (!isTodayGroup) {
      headerEl.onclick = (function(targetDate) {
        return function() { togglePastDateGroup(targetDate); };
      })(groupDateKey);
    }

    var arrowText = isTodayGroup ? "" : (isExpanded ? "▲ ซ่อน" : "▼ แตะดูรายการ");
    headerEl.innerHTML =
      '<div class="date-group-left">' +
        '<span>' + formatThaiDateHeading(groupDateKey) + '</span>' +
        '<span class="date-group-count">' + customerGroupsForDay.length + ' โต๊ะ/คน</span>' +
      '</div>' +
      (arrowText ? '<span class="date-group-toggle-hint">' + arrowText + '</span>' : '');

    grid.appendChild(headerEl);

    if (isExpanded) {
      for (var n = 0; n < customerGroupsForDay.length; n++) {
        grid.appendChild(createCustomerSummaryBillCard(customerGroupsForDay[n]));
      }
    }
  }

  if (!hasAnyDoneGroups) {
    grid.innerHTML =
      '<div class="empty-state">' +
        '<div class="empty-icon">✨</div>' +
        '<div>ยังไม่มีรายการที่ทำเสร็จแล้วจ้า</div>' +
      '</div>';
  }
}

initSettingsUI();
fetchOrdersFromFirebase();
setInterval(function() {
  syncForegroundStateToServiceWorker();
  if (!document.hidden) {
    fetchOrdersFromFirebase();
  }
}, 3000);