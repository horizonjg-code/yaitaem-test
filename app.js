// ค่าที่บันทึกใช้งานจริงบนหน้าหลัก
var adminConfig = {
  shopClosed: false,
  closedReason: DEFAULT_CLOSED_REASON,
  telegramEnabled: true,
  password: "admin",
  disabledMenus: {},
  disabledDishVariants: {},
  disabledIngredients: {},
  kaicheekOverride: null,
  updatedAt: 0
};

var draftAdminState = {
  shopClosed: false,
  telegramEnabled: true,
  kaicheekOverride: null
};

var selectedTable = "";
var customCustomerName = "";
var showCartHistory = false;
var showPastHistory = false;
var currentCategory = "all";
var selectedMenuObj = null;
var lastClosedMenuName = "";
var editingCartIndex = -1;
var currentQty = 1;
var cartItems = [];
var orderedItems = [];
var modalCallback = null;
var isFlushingQueue = false;
var currentPreviewImgUrl = "";
var adminSyncTimer = null;
var isSendingTestOrders = false;

// ==================== จัดการสถานะปุ่มบันทึกการตั้งค่า ====================
function setAdminSaveButtonDirty(isDirty) {
  var saveBtn = document.getElementById('btnSaveAdminSettings');
  if (!saveBtn) return;
  saveBtn.disabled = !isDirty;
  saveBtn.innerText = isDirty ? "บันทึกการตั้งค่า" : "บันทึกแล้ว";
}

function markAdminSettingsDirty() {
  setAdminSaveButtonDirty(true);
}

// ==================== ปุ่มรีเฟรชโหลดหน้าเว็บใหม่ทั้งหน้า (Hard Reload) คงตะกร้าและประวัติไว้ครบ ====================
function refreshAppCachePreserveCart() {
  var btn = document.getElementById('btnRefreshCache');
  if (btn) {
    btn.classList.remove('is-spinning');
    void btn.offsetWidth;
    btn.classList.add('is-spinning');
  }

  persistCart();
  saveCustomerState();
  persistAllHistory();
  saveAdminConfigToStorage();

  var doHardReload = function() {
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('_r', Date.now());
      window.location.replace(url.toString());
    } catch (e) {
      window.location.reload(true);
    }
  };

  if (typeof caches !== "undefined" && caches.keys) {
    caches.keys().then(function(names) {
      return Promise.all(names.map(function(name) {
        return caches.delete(name);
      }));
    }).then(doHardReload).catch(doHardReload);
  } else {
    setTimeout(doHardReload, 150);
  }
}

// ==================== ฟังก์ชันคำนวณหน่วยภาชนะ (ชาม / จาน / ถุง / กล่อง) ====================
function getItemUnitWord(item) {
  if (!item) return "รายการ";
  var opts = item.options || {};
  var menuId = opts.menuId || "";
  var cat = item.cat || "";
  var orderType = opts.orderType || ((item.menuLabel || item.menu || "").indexOf("กลับบ้าน") !== -1 ? "กลับบ้าน" : "ทานที่ร้าน");
  var packType = opts.packType || "";

  if (orderType === "กลับบ้าน") {
    if (packType === "สั่งเป็นกับข้าว") return "ถุง";
    if (menuId === "radna" || menuId === "rice") return "ถุง";
    if (cat === "noodle") return "ถุง";
    return "กล่อง";
  }

  if (item.unitWord) return item.unitWord;

  if (cat === "noodle" && menuId !== "rice") {
    return "ชาม";
  }
  return "จาน";
}

function getMenuFormUnitWord(menuObj) {
  if (!menuObj) return "รายการ";
  var orderTypeEl = document.querySelector('input[name="orderType"]:checked');
  var orderType = orderTypeEl ? orderTypeEl.value : "";
  var packEl = document.querySelector('input[name="takeawayPack"]:checked');
  var packType = packEl ? packEl.value : "";

  if (orderType === "กลับบ้าน") {
    if (packType === "สั่งเป็นกับข้าว") return "ถุง";
    if (menuObj.id === "radna" || menuObj.id === "rice") return "ถุง";
    if (menuObj.cat === "noodle") return "ถุง";
    return "กล่อง";
  }
  if (orderType === "ทานที่ร้าน") {
    if (menuObj.cat === "noodle" && menuObj.id !== "rice") return "ชาม";
    return "จาน";
  }
  return (menuObj.cat === "noodle" && menuObj.id !== "rice") ? "ชาม" : "จาน";
}

function updateFormQtyUnitLabel() {
  var labelEl = document.getElementById('formQtyUnitLabel');
  if (!labelEl) return;
  if (!selectedMenuObj) {
    labelEl.innerText = "จำนวน (รายการ)";
    return;
  }
  labelEl.innerText = "จำนวน (" + getMenuFormUnitWord(selectedMenuObj) + ")";
}

// ==================== แจ้งเตือนภายในหน้า ====================
function showInlineNotice(elementId, message, scrollTargetId) {
  hideAllInlineNotices();
  var el = document.getElementById(elementId);
  if (el) {
    el.innerText = message;
    el.style.display = "block";
  }
  if (scrollTargetId) {
    scrollElementToCenter(scrollTargetId);
  }
}

function hideInlineNotice(elementId) {
  var el = document.getElementById(elementId);
  if (el) {
    el.style.display = "none";
    el.innerText = "";
  }
}

function hideAllInlineNotices() {
  var ids = [
    "customerInlineNotice",
    "menuBrowserNotice",
    "ingredientInlineNotice",
    "noodleInlineNotice",
    "orderTypeInlineNotice",
    "takeawayPackInlineNotice",
    "sizeInlineNotice",
    "noteInlineNotice",
    "cartInlineNotice"
  ];
  for (var i = 0; i < ids.length; i++) {
    hideInlineNotice(ids[i]);
  }
}

function scrollElementToCenter(targetId) {
  var target = document.getElementById(targetId);
  if (!target) return;
  setTimeout(function() {
    var rect = target.getBoundingClientRect();
    var viewportH = window.innerHeight || document.documentElement.clientHeight;
    var targetTop = rect.top + window.pageYOffset - Math.max(24, (viewportH - rect.height) / 2);
    window.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth'
    });
  }, 45);
}

function isKaicheekActiveToday() {
  var kaicheekMenu = null;
  for (var i = 0; i < MENU_LIST.length; i++) {
    if (MENU_LIST[i].id === "noodle-kaicheek") {
      kaicheekMenu = MENU_LIST[i];
      break;
    }
  }
  if (!kaicheekMenu) return false;
  if (adminConfig.disabledMenus["noodle-kaicheek"]) return false;

  if (adminConfig.kaicheekOverride === true) return true;
  if (adminConfig.kaicheekOverride === false) return false;

  if (Array.isArray(kaicheekMenu.allowedDays) && kaicheekMenu.allowedDays.length > 0) {
    var todayDow = new Date().getDay();
    return kaicheekMenu.allowedDays.indexOf(todayDow) !== -1;
  }
  return true;
}

function isDishVariantDisabled(menuId, ingId) {
  var map = adminConfig.disabledDishVariants || {};
  return Boolean(map[menuId + ":" + ingId]);
}

function isIngredientBlockedByKaicheek(ing) {
  if (!ing) return false;
  return Boolean(ing.hideWhenKaicheekActive && isKaicheekActiveToday());
}

function isIngredientOutOfStockForMenu(menuId, ing) {
  if (!ing) return false;
  if (isIngredientBlockedByKaicheek(ing)) {
    return true;
  }

  var disabledIngs = adminConfig.disabledIngredients || {};

  if (isDishVariantDisabled(menuId, ing.id)) {
    return true;
  }

  if (disabledIngs[ing.id]) {
    return true;
  }
  if (Array.isArray(ing.includes) && ing.includes.length > 0) {
    for (var i = 0; i < ing.includes.length; i++) {
      if (disabledIngs[ing.includes[i]] || isDishVariantDisabled(menuId, ing.includes[i])) {
        return true;
      }
    }
  }
  if (ing.requires && (disabledIngs[ing.requires] || isDishVariantDisabled(menuId, ing.requires))) {
    return true;
  }
  return false;
}

function hasAnyAvailableIngredientForMenu(menuObj, disabledIngMap, disabledVariantMap) {
  if (!menuObj) return false;
  var map = disabledIngMap || adminConfig.disabledIngredients || {};
  var vMap = disabledVariantMap || adminConfig.disabledDishVariants || {};

  for (var m = 0; m < MASTER_INGREDIENTS.length; m++) {
    var master = MASTER_INGREDIENTS[m];
    if (Array.isArray(master.menuIds) && master.menuIds.indexOf(menuObj.id) !== -1 && Array.isArray(master.ingIds)) {
      for (var idIdx = 0; idIdx < master.ingIds.length; idIdx++) {
        if (map[master.ingIds[idIdx]]) return false;
      }
    }
  }

  var visibleIngs = getVisibleIngredients(menuObj);
  if (visibleIngs.length === 0 || menuObj.maxMix === 0 || menuObj.optionalIngredient) {
    return true;
  }

  for (var i = 0; i < visibleIngs.length; i++) {
    var ing = visibleIngs[i];
    if (ing.isExtraSide) continue;
    if (isIngredientBlockedByKaicheek(ing)) continue;
    var isOut = false;
    if (map[ing.id] || vMap[menuObj.id + ":" + ing.id]) isOut = true;
    if (Array.isArray(ing.includes)) {
      for (var k = 0; k < ing.includes.length; k++) {
        if (map[ing.includes[k]] || vMap[menuObj.id + ":" + ing.includes[k]]) isOut = true;
      }
    }
    if (ing.requires && (map[ing.requires] || vMap[menuObj.id + ":" + ing.requires])) isOut = true;
    if (!isOut) return true;
  }
  return false;
}

function getVisibleIngredients(menuObj) {
  if (!menuObj || !Array.isArray(menuObj.ingredients)) return [];
  return menuObj.ingredients.slice();
}

function buildAllConcreteAdminDishes() {
  var groups = [
    { title: "หมวดข้าว / ตามสั่ง", items: [] },
    { title: "หมวดก๋วยเตี๋ยว / เกาเหลา", items: [] }
  ];

  for (var i = 0; i < MENU_LIST.length; i++) {
    var m = MENU_LIST[i];
    var targetGroup = (m.cat === "rice") ? groups[0] : groups[1];
    var ings = Array.isArray(m.ingredients) ? m.ingredients : [];
    var mainIngs = ings.filter(function(x) { return !x.isExtraSide; });

    if (mainIngs.length > 0 && m.maxMix !== 0) {
      for (var j = 0; j < mainIngs.length; j++) {
        var ing = mainIngs[j];
        if (ing.singleSelect) continue;
        var label = "";
        if (ing.fullLabel) {
          label = ing.fullLabel;
        } else if (m.namePattern === "khao_garlic") {
          label = "ข้าว" + ing.label + "กระเทียม";
        } else if (m.namePattern === "suki") {
          label = "สุกี้" + ing.label;
        } else if (m.namePattern === "noodle_soup") {
          label = "ก๋วยเตี๋ยว" + ing.label + (m.soupSuffix || "");
        } else {
          label = m.name.replace(/\n/g, "") + ing.label;
        }
        targetGroup.items.push({
          key: m.id + ":" + ing.id,
          menuId: m.id,
          ingId: ing.id,
          label: label,
          isVariant: true
        });
      }
    } else {
      targetGroup.items.push({
        key: m.id,
        menuId: m.id,
        ingId: "",
        label: m.name.replace(/\n/g, ""),
        isVariant: false
      });
    }
  }
  return groups;
}

// ==================== ระบบหลังบ้าน Admin + ซิงก์เรียลไทม์ ====================
function applyAdminConfigObject(parsed, shouldRefreshUI) {
  if (!parsed || typeof parsed !== "object") return;
  var prevSerialized = JSON.stringify({
    shopClosed: adminConfig.shopClosed,
    closedReason: adminConfig.closedReason,
    telegramEnabled: adminConfig.telegramEnabled,
    disabledMenus: adminConfig.disabledMenus,
    disabledDishVariants: adminConfig.disabledDishVariants,
    disabledIngredients: adminConfig.disabledIngredients,
    kaicheekOverride: adminConfig.kaicheekOverride
  });

  adminConfig.shopClosed = Boolean(parsed.shopClosed);
  adminConfig.closedReason = (parsed.closedReason && String(parsed.closedReason).trim()) ? String(parsed.closedReason).trim() : DEFAULT_CLOSED_REASON;
  adminConfig.telegramEnabled = (typeof parsed.telegramEnabled === "boolean") ? parsed.telegramEnabled : true;
  if (parsed.password) adminConfig.password = String(parsed.password);
  adminConfig.disabledMenus = parsed.disabledMenus || {};
  adminConfig.disabledDishVariants = parsed.disabledDishVariants || {};
  adminConfig.disabledIngredients = parsed.disabledIngredients || {};
  adminConfig.kaicheekOverride = (typeof parsed.kaicheekOverride === "boolean") ? parsed.kaicheekOverride : null;
  if (parsed.updatedAt) adminConfig.updatedAt = Number(parsed.updatedAt) || adminConfig.updatedAt;

  saveAdminConfigToStorage();

  var nextSerialized = JSON.stringify({
    shopClosed: adminConfig.shopClosed,
    closedReason: adminConfig.closedReason,
    telegramEnabled: adminConfig.telegramEnabled,
    disabledMenus: adminConfig.disabledMenus,
    disabledDishVariants: adminConfig.disabledDishVariants,
    disabledIngredients: adminConfig.disabledIngredients,
    kaicheekOverride: adminConfig.kaicheekOverride
  });

  if (shouldRefreshUI && prevSerialized !== nextSerialized) {
    renderMenuGrid();
    if (selectedMenuObj) {
      if (!isMenuAvailableToday(selectedMenuObj)) {
        deselectMenuToInitial(false, true);
      } else {
        renderIngredientOptions(selectedMenuObj);
        updateDynamicMenuPreview();
      }
    }
    applyShopClosedUI();
  }
}

function loadAdminConfig() {
  try {
    var raw = localStorage.getItem(ADMIN_CONFIG_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      applyAdminConfigObject(parsed, false);
    }
  } catch (e) {}
}

function saveAdminConfigToStorage() {
  try {
    localStorage.setItem(ADMIN_CONFIG_KEY, JSON.stringify(adminConfig));
  } catch (e) {}
}

function syncAdminConfigToFirebase() {
  if (typeof FIREBASE_DB_URL === "undefined" || FIREBASE_DB_URL.indexOf("http") !== 0) return;
  fetch(FIREBASE_DB_URL + "/settings.json", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      shopClosed: Boolean(adminConfig.shopClosed),
      closedReason: adminConfig.closedReason || DEFAULT_CLOSED_REASON,
      telegramEnabled: Boolean(adminConfig.telegramEnabled),
      disabledMenus: adminConfig.disabledMenus || {},
      disabledDishVariants: adminConfig.disabledDishVariants || {},
      disabledIngredients: adminConfig.disabledIngredients || {},
      kaicheekOverride: adminConfig.kaicheekOverride,
      updatedAt: adminConfig.updatedAt || Date.now()
    })
  }).catch(function() {});
}

function checkKitchenFirebaseStatus() {
  var dot = document.getElementById('kitchenStatusDot');
  var hint = document.getElementById('adminKitchenConnHint');
  if (!hint) return;
  if (typeof FIREBASE_DB_URL === "undefined" || FIREBASE_DB_URL.indexOf("http") !== 0) {
    if (dot) dot.classList.add('is-offline');
    hint.innerHTML = '<span class="kitchen-status-dot is-offline"></span>ไม่ได้ตั้งค่าลิงก์ Firebase';
    return;
  }
  hint.innerHTML = '<span class="kitchen-status-dot"></span>กำลังตรวจสอบการเชื่อมต่อจอครัว...';
  fetch(FIREBASE_DB_URL + "/.json?shallow=true")
    .then(function(res) {
      if (res.ok) {
        hint.innerHTML = '<span class="kitchen-status-dot"></span>เชื่อมต่อจอครัวเรียลไทม์แล้ว';
      } else {
        hint.innerHTML = '<span class="kitchen-status-dot is-offline"></span>เชื่อมต่อจอครัวขัดข้อง (' + res.status + ')';
      }
    })
    .catch(function() {
      hint.innerHTML = '<span class="kitchen-status-dot is-offline"></span>ไม่สามารถเชื่อมต่อจอครัวได้';
    });
}

function openKitchenScreen() {
  window.open(KITCHEN_SCREEN_URL, '_blank', 'noopener');
}

// ==================== ข้อ 3: ปุ่มทดสอบออเดอร์ (สุ่มชื่อคน, สุ่มข้าวหรือก๋วยเตี๋ยว 1-5, ไม่สุ่มหมายเหตุ) ====================
function sendRandomTestOrdersToKitchen() {
  if (isSendingTestOrders) return;
  if (typeof FIREBASE_DB_URL === "undefined" || FIREBASE_DB_URL.indexOf("http") !== 0) return;

  isSendingTestOrders = true;
  var btn = document.getElementById('btnSendTestOrders');
  var fbEl = document.getElementById('adminTestOrderFeedback');
  if (btn) btn.disabled = true;
  if (fbEl) {
    fbEl.style.display = "block";
    fbEl.innerText = "กำลังสุ่มสร้างออเดอร์ทดสอบส่งเข้าจอครัว...";
  }

  var sampleCustomers = [
    "คุณสมชาย", "คุณนิด", "พี่แอน", "น้องมิ้นท์", "ลุงศักดิ์",
    "ป้าพร", "คุณบอส", "คุณกิ๊ฟ", "พี่เอก", "น้องพลอย",
    "คุณตั้ม", "พี่เมย์", "คุณโอ๊ต", "น้องเจมส์", "คุณนุ่น"
  ];
  for (var s = sampleCustomers.length - 1; s > 0; s--) {
    var rIdx = Math.floor(Math.random() * (s + 1));
    var tmp = sampleCustomers[s];
    sampleCustomers[s] = sampleCustomers[rIdx];
    sampleCustomers[rIdx] = tmp;
  }

  var riceMenus = MENU_LIST.filter(function(m) {
    return m.cat === "rice" && m.id !== "rice";
  });
  var noodleMenus = MENU_LIST.filter(function(m) {
    return m.cat === "noodle" && m.id !== "rice";
  });

  var spicyList = ["เผ็ดปกติ", "เผ็ดมาก", "เผ็ดน้อย", "ไม่เผ็ด"];
  var sizeList = ["ธรรมดา", "พิเศษ"];
  var orderTypes = ["ทานที่ร้าน", "กลับบ้าน"];

  function buildRandomTestDish(menuObj) {
    var ings = Array.isArray(menuObj.ingredients)
      ? menuObj.ingredients.filter(function(x) { return !x.isExtraSide; })
      : [];
    var chosenIngs = [];
    if (ings.length > 0 && menuObj.maxMix !== 0 && !menuObj.optionalIngredient) {
      chosenIngs.push(ings[Math.floor(Math.random() * ings.length)]);
    }

    var composedName = computeComposedDishName(menuObj, chosenIngs);
    var noodleType = "";
    if (menuObj.hasNoodle) {
      var nOpts = menuObj.noodleOptions || DEFAULT_NOODLES;
      noodleType = nOpts[Math.floor(Math.random() * nOpts.length)];
    }

    var orderType = orderTypes[Math.floor(Math.random() * orderTypes.length)];
    var portionSize = sizeList[Math.floor(Math.random() * sizeList.length)];
    var spicy = spicyList[Math.floor(Math.random() * spicyList.length)];
    var qty = Math.floor(Math.random() * 5) + 1;

    var params = {
      menuId: menuObj.id,
      composedMenuName: composedName,
      ingredientIds: chosenIngs.map(function(x) { return x.id; }),
      ingredientLabels: chosenIngs.map(function(x) { return x.label; }),
      noodleType: noodleType,
      kapraoVegs: [],
      hasSpicy: Boolean(menuObj.spicy),
      spicy: spicy,
      addons: [],
      packType: "",
      hasSize: menuObj.hasSize !== false,
      portionSize: portionSize,
      orderType: orderType,
      takeawayExtras: []
    };

    var dishCoreLabel = buildDishCoreLabel(params);
    var orderTypeSuffix = buildOrderTypeSuffix(params);
    var menuLabel = buildMenuBaseLabel(params);

    var itemObj = {
      baseMenu: composedName,
      dishCoreLabel: dishCoreLabel,
      orderTypeSuffix: orderTypeSuffix,
      cat: menuObj.cat,
      cook: menuObj.cook || "cook2",
      qty: qty,
      menuLabel: menuLabel,
      menu: menuLabel,
      note: "-",
      done: false,
      options: params
    };
    itemObj.unitWord = getItemUnitWord(itemObj);
    return itemObj;
  }

  var orderCount = Math.floor(Math.random() * 5) + 1;
  var todayKey = getTodayDateKey();
  var baseNow = Date.now();
  var sendPromises = [];

  for (var o = 0; o < orderCount; o++) {
    var createdAtMs = baseNow + (o * 450);
    var d = new Date(createdAtMs);
    var timeStr = d.getHours().toString().padStart(2, '0') + ":" + d.getMinutes().toString().padStart(2, '0') + " น.";
    var customerName = sampleCustomers[o % sampleCustomers.length];
    var batchId = "test_" + createdAtMs + "_" + Math.floor(Math.random() * 10000);

    var billItems = [];
    var isRiceOrder = Math.random() < 0.5;
    var pool = isRiceOrder ? riceMenus : noodleMenus;
    if (pool.length > 0) {
      var pickedMenu = pool[Math.floor(Math.random() * pool.length)];
      billItems.push(buildRandomTestDish(pickedMenu));
    }

    var payload = {
      batchId: batchId,
      deviceId: getOrCreateDeviceId(),
      orderDate: todayKey,
      createdAt: createdAtMs,
      time: timeStr,
      customer: customerName,
      isTestOrder: true,
      telegramEnabled: false,
      items: billItems
    };

    sendPromises.push(
      fetch(FIREBASE_DB_URL + "/orders/" + batchId + ".json", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
    );
  }

  Promise.all(sendPromises)
    .then(function() {
      if (fbEl) {
        fbEl.innerText = "✓ สุ่มส่งทดสอบออเดอร์ " + orderCount + " รายการเข้าจอครัวเรียบร้อยแล้ว!";
      }
    })
    .catch(function() {
      if (fbEl) {
        fbEl.innerText = "ส่งทดสอบออเดอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง";
      }
    })
    .finally(function() {
      isSendingTestOrders = false;
      if (btn) btn.disabled = false;
    });
}

function syncAdminConfigFromServer() {
  fetch(SCRIPT_URL + "?action=get_admin_config&t=" + Date.now())
    .then(function(res) { return res.json(); })
    .then(function(result) {
      if (!result) return;
      var remoteCfg = result.adminConfig || result.config || (typeof result.shopClosed !== "undefined" ? result : null);
      if (remoteCfg && typeof remoteCfg === "object") {
        applyAdminConfigObject(remoteCfg, true);
      }
    })
    .catch(function() {});
}

function startAdminConfigPolling() {
  if (adminSyncTimer) clearInterval(adminSyncTimer);
  adminSyncTimer = setInterval(function() {
    if (!document.hidden) {
      syncAdminConfigFromServer();
    }
  }, 10000);
}

window.addEventListener("storage", function(e) {
  if (e.key === ADMIN_CONFIG_KEY && e.newValue) {
    try {
      applyAdminConfigObject(JSON.parse(e.newValue), true);
    } catch (err) {}
  }
});

function applyShopClosedUI() {
  var titleEl = document.getElementById('shopTitle');
  if (titleEl) titleEl.innerText = "ร้านยายแต้ม";

  var closedBanner = document.getElementById('shopClosedBanner');
  var closedMsg = document.getElementById('shopClosedMsgText');
  var customerSec = document.getElementById('customerSection');
  var browserSec = document.getElementById('menuBrowserSection');
  var subOptSec = document.getElementById('menuSubOptions');
  var promoSec = document.getElementById('promoCarousel');

  if (adminConfig.shopClosed) {
    var reasonText = (adminConfig.closedReason || "").trim() || DEFAULT_CLOSED_REASON;
    if (closedMsg) {
      closedMsg.innerText = reasonText;
      closedMsg.style.display = 'block';
    }
    if (closedBanner) closedBanner.style.display = 'block';
    if (customerSec) customerSec.style.display = 'none';
    if (browserSec) browserSec.style.display = 'none';
    if (subOptSec) subOptSec.style.display = 'none';
    if (promoSec) promoSec.style.display = 'none';
    stopPromoAutoPlay();
  } else {
    if (closedBanner) closedBanner.style.display = 'none';
    if (!selectedMenuObj) {
      setTopSectionsHidden(false);
    }
  }
  renderCart();
}

// ==================== ข้อ 5: หน้าต่างล็อกอินเด้งหลบคีย์บอร์ดบน iOS/Android ====================
function clearAdminPassError() {
  var input = document.getElementById('adminPasswordInput');
  var errEl = document.getElementById('adminPassErrorMsg');
  if (input) input.classList.remove('input-error');
  if (errEl) errEl.style.display = 'none';
}

function adjustLoginModalForKeyboard() {
  var modal = document.getElementById('adminLoginModal');
  var box = document.getElementById('adminLoginBox');
  if (!modal || !box || modal.style.display !== 'flex') return;

  if (window.visualViewport) {
    var vv = window.visualViewport;
    modal.style.height = vv.height + "px";
    modal.style.top = vv.offsetTop + "px";
    modal.style.alignItems = "center";
  } else {
    modal.style.alignItems = "flex-start";
    modal.style.paddingTop = "18vh";
  }
}

function resetLoginModalViewport() {
  var modal = document.getElementById('adminLoginModal');
  if (!modal) return;
  modal.style.height = "";
  modal.style.top = "";
  modal.style.alignItems = "center";
  modal.style.paddingTop = "";
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', adjustLoginModalForKeyboard);
  window.visualViewport.addEventListener('scroll', adjustLoginModalForKeyboard);
}

function openAdminLoginModal() {
  var modal = document.getElementById('adminLoginModal');
  var input = document.getElementById('adminPasswordInput');
  input.value = "";
  clearAdminPassError();
  resetLoginModalViewport();
  modal.style.display = 'flex';
  setTimeout(function() {
    input.focus();
    adjustLoginModalForKeyboard();
  }, 60);
}

function closeAdminLoginModal() {
  clearAdminPassError();
  resetLoginModalViewport();
  document.getElementById('adminLoginModal').style.display = 'none';
}

function verifyAdminLogin() {
  var input = document.getElementById('adminPasswordInput');
  var errEl = document.getElementById('adminPassErrorMsg');
  var val = input.value.trim();
  var expected = adminConfig.password || "admin";
  if (val !== expected) {
    input.classList.add('input-error');
    errEl.style.display = 'block';
    input.focus();
    input.select();
    adjustLoginModalForKeyboard();
    return;
  }
  closeAdminLoginModal();
  openAdminPanelModal();
}

function updateAdminShopToggleUI() {
  var btn = document.getElementById('adminShopToggleBtn');
  var hint = document.getElementById('adminShopStatusHint');
  if (draftAdminState.shopClosed) {
    btn.innerText = "ปิดร้านชั่วคราว";
    btn.className = "admin-toggle-btn is-closed";
    hint.innerText = "ลูกค้าจะไม่สามารถกดสั่งอาหารได้ชั่วคราว";
  } else {
    btn.innerText = "เปิดร้านอยู่";
    btn.className = "admin-toggle-btn is-open";
    hint.innerText = "ร้านเปิดรับออเดอร์ตามปกติ";
  }
}

function toggleAdminShopClosed() {
  draftAdminState.shopClosed = !draftAdminState.shopClosed;
  updateAdminShopToggleUI();

  var reasonVal = document.getElementById('adminClosedReasonInput').value.trim();
  adminConfig.closedReason = reasonVal || DEFAULT_CLOSED_REASON;
  adminConfig.shopClosed = Boolean(draftAdminState.shopClosed);
  adminConfig.updatedAt = Date.now();

  saveAdminConfigToStorage();
  syncAdminConfigToFirebase();
  applyShopClosedUI();

  sendPayloadWithTimeout({
    action: "save_admin_config",
    adminConfig: adminConfig
  }, 15000).catch(function() {});

  setAdminSaveButtonDirty(false);
}

function updateAdminTelegramToggleUI() {
  var btn = document.getElementById('adminTelegramToggleBtn');
  var hint = document.getElementById('adminTelegramStatusHint');
  if (!btn || !hint) return;
  if (draftAdminState.telegramEnabled) {
    btn.innerText = "เปิดเชื่อมต่อ";
    btn.className = "admin-toggle-btn is-open";
    hint.innerText = "ส่งแจ้งเตือนออเดอร์เข้า Telegram ตามปกติ";
  } else {
    btn.innerText = "ปิดเชื่อมต่อ";
    btn.className = "admin-toggle-btn is-closed";
    hint.innerText = "งดส่งข้อความแจ้งเตือนเข้า Telegram ชั่วคราว";
  }
}

function toggleAdminTelegram() {
  draftAdminState.telegramEnabled = !draftAdminState.telegramEnabled;
  updateAdminTelegramToggleUI();

  adminConfig.telegramEnabled = Boolean(draftAdminState.telegramEnabled);
  adminConfig.updatedAt = Date.now();

  saveAdminConfigToStorage();
  syncAdminConfigToFirebase();

  sendPayloadWithTimeout({
    action: "save_admin_config",
    adminConfig: adminConfig
  }, 15000).catch(function() {});

  setAdminSaveButtonDirty(false);
}

function updateAdminKaicheekVisibilityInModal(kaicheekActive) {
  var ingChips = document.querySelectorAll('#adminIngredientGroupContainer .admin-ing-chip');
  for (var i = 0; i < ingChips.length; i++) {
    var inp = ingChips[i].querySelector('input');
    var ids = inp ? (inp.getAttribute('data-ing-ids') || '') : '';
    if (ids === 'neuapuey') {
      ingChips[i].style.display = 'inline-flex';
      ingChips[i].classList.toggle('is-kaicheek-dimmed', Boolean(kaicheekActive));
      if (inp) inp.disabled = Boolean(kaicheekActive);
    }
  }

  var menuChips = document.querySelectorAll('#adminMenuListContainer .admin-menu-chip');
  for (var j = 0; j < menuChips.length; j++) {
    var mInp = menuChips[j].querySelector('input');
    var ingId = mInp ? (mInp.getAttribute('data-ing-id') || '') : '';
    if (ingId === 'neuapuey') {
      menuChips[j].style.display = 'inline-flex';
      menuChips[j].classList.toggle('is-kaicheek-dimmed', Boolean(kaicheekActive));
      if (mInp) mInp.disabled = Boolean(kaicheekActive);

      var oldTag = menuChips[j].querySelector('.admin-kaicheek-tag');
      if (kaicheekActive) {
        if (!oldTag) {
          var tag = document.createElement('span');
          tag.className = 'admin-kaicheek-tag';
          tag.innerText = 'งด';
          menuChips[j].appendChild(tag);
        }
      } else if (oldTag) {
        oldTag.remove();
      }
    }
  }
}

// ==================== ข้อ 4: ซิงก์รายการเมนู <-> กลุ่มวัตถุดิบ สองทาง ====================
function syncAdminIngredientsFromMenus() {
  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
  var ingChecks = document.querySelectorAll('#adminIngredientGroupContainer input[type="checkbox"]');

  for (var i = 0; i < ingChecks.length; i++) {
    var ingChk = ingChecks[i];
    if (ingChk.getAttribute('data-is-kaicheek') === '1') continue;
    if (ingChk.disabled) continue;

    var idsStr = ingChk.getAttribute('data-ing-ids') || "";
    var ids = idsStr.split(',').filter(Boolean);
    if (ids.length === 0) continue;

    var relatedMenuChecks = [];
    for (var m = 0; m < menuChecks.length; m++) {
      var mChk = menuChecks[m];
      var mId = mChk.getAttribute('data-menu-id') || "";
      var mIngId = mChk.getAttribute('data-ing-id') || "";

      var isRelated = false;
      if (mIngId && ids.indexOf(mIngId) !== -1) {
        isRelated = true;
      } else if (!mIngId && mId === "noodle-dry-mookrob" && ids.indexOf("mookrob") !== -1) {
        isRelated = true;
      } else if (!mIngId && mId === "rice" && ids.indexOf("rice") !== -1) {
        isRelated = true;
      }

      if (isRelated) {
        relatedMenuChecks.push(mChk);
      }
    }

    if (relatedMenuChecks.length > 0) {
      var anyMenuChecked = relatedMenuChecks.some(function(c) { return c.checked; });
      ingChk.checked = anyMenuChecked;
    }
  }
}

function syncAdminDraftMenusFromIngredients() {
  var tempDisabledIngs = {};
  var ingChecks = document.querySelectorAll('#adminIngredientGroupContainer input[type="checkbox"]');
  for (var i = 0; i < ingChecks.length; i++) {
    if (ingChecks[i].getAttribute('data-is-kaicheek') === '1') {
      continue;
    }
    if (!ingChecks[i].checked) {
      var idsStr = ingChecks[i].getAttribute('data-ing-ids') || "";
      var ids = idsStr.split(',');
      for (var j = 0; j < ids.length; j++) {
        if (ids[j]) tempDisabledIngs[ids[j]] = true;
      }
    }
  }

  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
  for (var c = 0; c < menuChecks.length; c++) {
    var chk = menuChecks[c];
    var menuId = chk.getAttribute('data-menu-id');
    var ingId = chk.getAttribute('data-ing-id') || "";
    if (menuId === "noodle-kaicheek") continue;

    var isBlockedByIng = false;
    if (ingId) {
      if (tempDisabledIngs[ingId]) {
        isBlockedByIng = true;
      }
    } else if (menuId === "noodle-dry-mookrob" && tempDisabledIngs["mookrob"]) {
      isBlockedByIng = true;
    } else if (menuId === "rice" && tempDisabledIngs["rice"]) {
      isBlockedByIng = true;
    }

    if (isBlockedByIng) {
      chk.checked = false;
      chk.setAttribute('data-auto-closed', '1');
    } else if (chk.getAttribute('data-auto-closed') === '1') {
      chk.checked = true;
      chk.removeAttribute('data-auto-closed');
    }
  }
}

function buildAdminImageGuideText() {
  var lines = [];
  for (var i = 0; i < MENU_LIST.length; i++) {
    var m = MENU_LIST[i];
    lines.push("• " + m.name + ": " + m.defaultImg);
    if (Array.isArray(m.ingredients)) {
      for (var j = 0; j < m.ingredients.length; j++) {
        lines.push("   - " + m.ingredients[j].label + " -> " + m.ingredients[j].img);
      }
    }
    if (Array.isArray(m.specialCombos)) {
      for (var c = 0; c < m.specialCombos.length; c++) {
        lines.push("   - [มิกซ์] " + m.specialCombos[c].label + " -> " + m.specialCombos[c].img);
      }
    }
  }
  return lines.join("\n");
}

function openAdminPanelModal() {
  draftAdminState.shopClosed = Boolean(adminConfig.shopClosed);
  draftAdminState.telegramEnabled = (typeof adminConfig.telegramEnabled === "boolean") ? adminConfig.telegramEnabled : true;
  draftAdminState.kaicheekOverride = adminConfig.kaicheekOverride;

  updateAdminShopToggleUI();
  updateAdminTelegramToggleUI();
  checkKitchenFirebaseStatus();

  var fbEl = document.getElementById('adminTestOrderFeedback');
  if (fbEl) {
    fbEl.style.display = "none";
    fbEl.innerText = "";
  }

  var verBadge = document.getElementById('customerAppVersionBadge');
  if (verBadge) {
    verBadge.innerText = APP_VERSION;
  }

  var currentReason = (adminConfig.closedReason || "").trim();
  document.getElementById('adminClosedReasonInput').value = currentReason || DEFAULT_CLOSED_REASON;
  document.getElementById('adminNewPassInput').value = adminConfig.password || "admin";

  var ingContainer = document.getElementById('adminIngredientGroupContainer');
  ingContainer.innerHTML = "";
  var disabledIngs = adminConfig.disabledIngredients || {};

  for (var g = 0; g < MASTER_INGREDIENTS.length; g++) {
    var mIng = MASTER_INGREDIENTS[g];
    var isAvailable = true;

    if (mIng.isKaicheekToggle) {
      isAvailable = isKaicheekActiveToday();
    } else if (Array.isArray(mIng.ingIds)) {
      for (var k = 0; k < mIng.ingIds.length; k++) {
        if (disabledIngs[mIng.ingIds[k]]) {
          isAvailable = false;
          break;
        }
      }
    }

    var chipLabel = document.createElement('label');
    chipLabel.className = 'admin-ing-chip';

    var chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = isAvailable;

    if (mIng.isKaicheekToggle) {
      chk.setAttribute('data-is-kaicheek', '1');
      chk.onchange = function() {
        var nextActive = this.checked;
        draftAdminState.kaicheekOverride = nextActive;
        var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
        for (var m = 0; m < menuChecks.length; m++) {
          if (menuChecks[m].getAttribute('data-menu-id') === "noodle-kaicheek") {
            menuChecks[m].checked = nextActive;
          }
        }
        updateAdminKaicheekVisibilityInModal(nextActive);
        markAdminSettingsDirty();
      };
    } else {
      chk.setAttribute('data-ing-ids', mIng.ingIds.join(','));
      chk.onchange = function() {
        syncAdminDraftMenusFromIngredients();
        markAdminSettingsDirty();
      };
    }

    chipLabel.appendChild(chk);
    chipLabel.appendChild(document.createTextNode(" " + mIng.label));
    ingContainer.appendChild(chipLabel);
  }

  var container = document.getElementById('adminMenuListContainer');
  container.innerHTML = "";
  var dishGroups = buildAllConcreteAdminDishes();

  for (var grpIdx = 0; grpIdx < dishGroups.length; grpIdx++) {
    var grp = dishGroups[grpIdx];
    var grpCatKey = (grpIdx === 0) ? "rice" : "noodle";

    var grpHeader = document.createElement('div');
    grpHeader.className = 'admin-sub-group-header';

    var grpTitle = document.createElement('div');
    grpTitle.className = 'admin-sub-group-title';
    grpTitle.innerText = grp.title + " (" + grp.items.length + ")";

    var grpBtnPair = document.createElement('div');
    grpBtnPair.className = 'admin-btn-pair';
    grpBtnPair.innerHTML =
      '<button type="button" class="btn-mini-pill" onclick="selectAdminMenuGroup(\'' + grpCatKey + '\')">เลือกทั้งหมด</button>' +
      '<button type="button" class="btn-mini-pill danger" onclick="clearAdminMenuGroup(\'' + grpCatKey + '\')">ล้าง</button>';

    grpHeader.appendChild(grpTitle);
    grpHeader.appendChild(grpBtnPair);
    container.appendChild(grpHeader);

    var gridWrap = document.createElement('div');
    gridWrap.className = 'admin-menu-grid-wrap';
    gridWrap.setAttribute('data-group-cat', grpCatKey);

    for (var i = 0; i < grp.items.length; i++) {
      var dItem = grp.items[i];
      var isOpen = true;
      if (dItem.menuId === "noodle-kaicheek") {
        isOpen = isKaicheekActiveToday();
      } else if (dItem.isVariant) {
        isOpen = !adminConfig.disabledDishVariants[dItem.key] && !adminConfig.disabledIngredients[dItem.ingId];
      } else {
        isOpen = !adminConfig.disabledMenus[dItem.menuId];
      }

      var menuLabel = document.createElement('label');
      menuLabel.className = 'admin-menu-chip';
      menuLabel.title = dItem.label;

      var mChk = document.createElement('input');
      mChk.type = 'checkbox';
      mChk.checked = isOpen;
      mChk.setAttribute('data-menu-id', dItem.menuId);
      mChk.setAttribute('data-group-cat', grpCatKey);
      if (dItem.ingId) {
        mChk.setAttribute('data-ing-id', dItem.ingId);
      }

      mChk.onchange = function() {
        var menuId = this.getAttribute('data-menu-id');
        this.removeAttribute('data-auto-closed');
        if (menuId === "noodle-kaicheek") {
          var nextActive = this.checked;
          draftAdminState.kaicheekOverride = nextActive;
          var kaicheekIngChk = document.querySelector('#adminIngredientGroupContainer input[data-is-kaicheek="1"]');
          if (kaicheekIngChk) {
            kaicheekIngChk.checked = nextActive;
          }
          updateAdminKaicheekVisibilityInModal(nextActive);
        } else {
          syncAdminIngredientsFromMenus();
        }
        markAdminSettingsDirty();
      };

      var spanText = document.createElement('span');
      spanText.innerText = dItem.label;

      menuLabel.appendChild(mChk);
      menuLabel.appendChild(spanText);
      gridWrap.appendChild(menuLabel);
    }

    container.appendChild(gridWrap);
  }

  syncAdminDraftMenusFromIngredients();
  syncAdminIngredientsFromMenus();
  updateAdminKaicheekVisibilityInModal(isKaicheekActiveToday());
  document.getElementById('adminImgGuideList').innerText = buildAdminImageGuideText();
  setAdminSaveButtonDirty(false);
  document.getElementById('adminPanelModal').style.display = 'flex';
}

function closeAdminPanelModal() {
  document.getElementById('adminPanelModal').style.display = 'none';
}

function saveAdminSettings() {
  var reasonVal = document.getElementById('adminClosedReasonInput').value.trim();
  adminConfig.closedReason = reasonVal || DEFAULT_CLOSED_REASON;
  var newPass = document.getElementById('adminNewPassInput').value.trim();
  if (newPass) adminConfig.password = newPass;

  adminConfig.shopClosed = Boolean(draftAdminState.shopClosed);
  adminConfig.telegramEnabled = Boolean(draftAdminState.telegramEnabled);
  adminConfig.kaicheekOverride = draftAdminState.kaicheekOverride;
  adminConfig.updatedAt = Date.now();

  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
  var ingChecks = document.querySelectorAll('#adminIngredientGroupContainer input[type="checkbox"]');

  adminConfig.disabledMenus = {};
  adminConfig.disabledDishVariants = {};
  adminConfig.disabledIngredients = {};

  for (var c = 0; c < ingChecks.length; c++) {
    if (ingChecks[c].getAttribute('data-is-kaicheek') === '1') {
      continue;
    }
    if (ingChecks[c].disabled) {
      continue;
    }
    if (!ingChecks[c].checked) {
      var idsStr = ingChecks[c].getAttribute('data-ing-ids') || "";
      var ids = idsStr.split(',');
      for (var g = 0; g < ids.length; g++) {
        if (ids[g]) {
          adminConfig.disabledIngredients[ids[g]] = true;
        }
      }
    }
  }

  for (var j = 0; j < menuChecks.length; j++) {
    var chk = menuChecks[j];
    if (chk.disabled) {
      continue;
    }
    var mId = chk.getAttribute('data-menu-id');
    var ingId = chk.getAttribute('data-ing-id') || "";
    if (!chk.checked) {
      if (ingId) {
        adminConfig.disabledDishVariants[mId + ":" + ingId] = true;
      } else {
        adminConfig.disabledMenus[mId] = true;
      }
    }
  }

  saveAdminConfigToStorage();
  syncAdminConfigToFirebase();

  sendPayloadWithTimeout({
    action: "save_admin_config",
    adminConfig: adminConfig
  }, 15000).catch(function() {});

  renderMenuGrid();
  if (selectedMenuObj) {
    if (!isMenuAvailableToday(selectedMenuObj)) {
      deselectMenuToInitial(false, true);
    } else {
      renderIngredientOptions(selectedMenuObj);
      updateDynamicMenuPreview();
    }
  }

  applyShopClosedUI();
  setAdminSaveButtonDirty(false);
}

function getDefaultKaicheekTodayFlag() {
  var kaicheekMenu = null;
  for (var i = 0; i < MENU_LIST.length; i++) {
    if (MENU_LIST[i].id === "noodle-kaicheek") {
      kaicheekMenu = MENU_LIST[i];
      break;
    }
  }
  if (kaicheekMenu && Array.isArray(kaicheekMenu.allowedDays) && kaicheekMenu.allowedDays.length > 0) {
    return kaicheekMenu.allowedDays.indexOf(new Date().getDay()) !== -1;
  }
  return true;
}

// เลือกทั้งหมด / ล้าง สำหรับ "กลุ่มวัตถุดิบ"
function selectAllAdminIngredients() {
  var defaultKaicheekToday = getDefaultKaicheekTodayFlag();
  draftAdminState.kaicheekOverride = null;

  var ingChecks = document.querySelectorAll('#adminIngredientGroupContainer input[type="checkbox"]');
  for (var c = 0; c < ingChecks.length; c++) {
    if (ingChecks[c].getAttribute('data-is-kaicheek') === '1') {
      ingChecks[c].checked = defaultKaicheekToday;
    } else {
      ingChecks[c].checked = true;
    }
  }

  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
  for (var m = 0; m < menuChecks.length; m++) {
    if (menuChecks[m].getAttribute('data-menu-id') === "noodle-kaicheek") {
      menuChecks[m].checked = defaultKaicheekToday;
    }
  }

  syncAdminDraftMenusFromIngredients();
  updateAdminKaicheekVisibilityInModal(defaultKaicheekToday);
  markAdminSettingsDirty();
}

function clearAllAdminIngredients() {
  var ingChecks = document.querySelectorAll('#adminIngredientGroupContainer input[type="checkbox"]');
  for (var i = 0; i < ingChecks.length; i++) {
    ingChecks[i].checked = false;
  }

  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
  for (var m = 0; m < menuChecks.length; m++) {
    if (menuChecks[m].getAttribute('data-menu-id') === "noodle-kaicheek") {
      menuChecks[m].checked = false;
    }
  }

  draftAdminState.kaicheekOverride = false;
  syncAdminDraftMenusFromIngredients();
  updateAdminKaicheekVisibilityInModal(false);
  markAdminSettingsDirty();
}

// เลือกทั้งหมด / ล้าง แยกหมวด (หมวดข้าว หรือ หมวดก๋วยเตี๋ยว)
function selectAdminMenuGroup(catKey) {
  var defaultKaicheekToday = getDefaultKaicheekTodayFlag();
  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"][data-group-cat="' + catKey + '"]');

  for (var m = 0; m < menuChecks.length; m++) {
    menuChecks[m].removeAttribute('data-auto-closed');
    if (menuChecks[m].getAttribute('data-menu-id') === "noodle-kaicheek") {
      menuChecks[m].checked = defaultKaicheekToday;
      draftAdminState.kaicheekOverride = null;
      var kaicheekIngChk = document.querySelector('#adminIngredientGroupContainer input[data-is-kaicheek="1"]');
      if (kaicheekIngChk) kaicheekIngChk.checked = defaultKaicheekToday;
      updateAdminKaicheekVisibilityInModal(defaultKaicheekToday);
    } else {
      menuChecks[m].checked = true;
    }
  }

  syncAdminIngredientsFromMenus();
  markAdminSettingsDirty();
}

function clearAdminMenuGroup(catKey) {
  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"][data-group-cat="' + catKey + '"]');
  for (var j = 0; j < menuChecks.length; j++) {
    menuChecks[j].checked = false;
    if (menuChecks[j].getAttribute('data-menu-id') === "noodle-kaicheek") {
      draftAdminState.kaicheekOverride = false;
      var kaicheekIngChk = document.querySelector('#adminIngredientGroupContainer input[data-is-kaicheek="1"]');
      if (kaicheekIngChk) kaicheekIngChk.checked = false;
      updateAdminKaicheekVisibilityInModal(false);
    }
  }

  syncAdminIngredientsFromMenus();
  markAdminSettingsDirty();
}

function selectAllAdminMenus() {
  selectAdminMenuGroup("rice");
  selectAdminMenuGroup("noodle");
}

function clearAllAdminMenus() {
  clearAdminMenuGroup("rice");
  clearAdminMenuGroup("noodle");
}

// ==================== ระบบเลือกโต๊ะ 1-6 หรือ พิมพ์ชื่อ (อย่างใดอย่างหนึ่ง) ====================
function saveCustomerState() {
  try {
    localStorage.setItem(CUSTOMER_STATE_KEY, JSON.stringify({
      table: selectedTable,
      name: customCustomerName
    }));
  } catch (e) {}
}

function loadCustomerState() {
  try {
    var raw = localStorage.getItem(CUSTOMER_STATE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      selectedTable = parsed.table || "";
      customCustomerName = parsed.name || "";
      if (customCustomerName.trim().length > 0) {
        selectedTable = "";
      }
    }
  } catch (e) {}
  updateCustomerUI();
}

function updateCustomerUI() {
  var hasName = customCustomerName.trim().length > 0;
  var hasTable = !hasName && selectedTable.trim().length > 0;

  var btns = document.querySelectorAll('#tableGrid .table-btn');
  for (var i = 0; i < btns.length; i++) {
    var tVal = btns[i].getAttribute('data-table');
    var isThisSelected = hasTable && (tVal === selectedTable);

    btns[i].classList.toggle('active', isThisSelected);
    btns[i].classList.remove('is-other-disabled');
    btns[i].disabled = false;
  }

  var inputEl = document.getElementById('customerNameInput');
  var clearBtn = document.getElementById('clearCustomerBtn');
  if (inputEl && inputEl.value !== customCustomerName) {
    inputEl.value = customCustomerName;
  }
  if (clearBtn) {
    clearBtn.style.display = 'inline-block';
  }
  if (getFinalCustomerLabel()) {
    hideInlineNotice('customerInlineNotice');
  }
}

function toggleTableSelect(tableName) {
  selectedTable = tableName;
  customCustomerName = "";
  var inputEl = document.getElementById('customerNameInput');
  if (inputEl) inputEl.value = "";
  saveCustomerState();
  updateCustomerUI();
}

function onCustomerNameFocus() {
  if (selectedTable) {
    selectedTable = "";
    saveCustomerState();
    updateCustomerUI();
  }
}

// ==================== ระบบล็อคคำหยาบ ====================
function normalizeProfanityText(text) {
  if (!text) return "";
  return String(text)
    .toLowerCase()
    .replace(/[\s\u200b\u200c\u200d._\-~`!@#$%^&*()+=|\\/<>,?;:'"\[\]{}]+/g, "")
    .replace(/(.)\1{2,}/g, "$1$1");
}

function containsProfanity(text) {
  var rawLower = String(text || "").toLowerCase();
  var norm = normalizeProfanityText(text);

  for (var i = 0; i < PROFANITY_WORDS.length; i++) {
    var word = PROFANITY_WORDS[i].toLowerCase();
    if (!word) continue;
    var normWord = normalizeProfanityText(word);
    if (rawLower.indexOf(word) !== -1 || (normWord && norm.indexOf(normWord) !== -1)) {
      return true;
    }
  }
  return false;
}

function sanitizeProfanityInput(inputEl, noticeId, scrollTargetId, labelText) {
  if (!inputEl) return false;
  var val = inputEl.value || "";
  if (containsProfanity(val)) {
    var keepScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    inputEl.value = "";
    if (inputEl.id === "customerNameInput") {
      customCustomerName = "";
      saveCustomerState();
      updateCustomerUI();
    }
    hideAllInlineNotices();
    var el = document.getElementById(noticeId);
    if (el) {
      el.innerText = "ไม่อนุญาตให้พิมพ์คำไม่สุภาพหรือคำหยาบใน" + labelText + "จ้า";
      el.style.display = "block";
    }
    window.scrollTo({ top: keepScrollY, behavior: "auto" });
    requestAnimationFrame(function() {
      window.scrollTo({ top: keepScrollY, behavior: "auto" });
    });
    return true;
  }
  return false;
}

function onCustomerNameInput() {
  var inputEl = document.getElementById('customerNameInput');
  if (sanitizeProfanityInput(inputEl, 'customerInlineNotice', 'customerSection', 'ชื่อผู้สั่ง')) {
    return;
  }
  var keepScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  customCustomerName = inputEl ? inputEl.value : "";
  if (customCustomerName.trim().length > 0 && selectedTable) {
    selectedTable = "";
  }
  saveCustomerState();
  updateCustomerUI();
  window.scrollTo({ top: keepScrollY, behavior: "auto" });
}

// ==================== ข้อ 2: ปุ่มล้าง ล้างทั้งชื่อและโต๊ะที่เลือกไว้ให้เหมือนยังไม่เคยเลือก ====================
function clearCustomerName() {
  selectedTable = "";
  customCustomerName = "";
  var inputEl = document.getElementById('customerNameInput');
  if (inputEl) {
    inputEl.value = "";
    inputEl.blur();
  }
  hideInlineNotice('customerInlineNotice');
  saveCustomerState();
  updateCustomerUI();
}

function getFinalCustomerLabel() {
  var n = (customCustomerName || "").trim();
  if (n) return n;
  var t = (selectedTable || "").trim();
  if (t) return t;
  return "";
}

// ==================== ตรวจสอบสถานะเมนู & สุ่มเมนู + สุ่มเส้น + สุ่มขนาด ====================
function isMenuEnabledByAdmin(menuObj) {
  if (!menuObj) return false;
  if (!hasAnyAvailableIngredientForMenu(menuObj)) return false;

  if (menuObj.id === "noodle-kaicheek") {
    if (adminConfig.kaicheekOverride === false) return false;
    if (adminConfig.kaicheekOverride === true) return true;
  }
  return !adminConfig.disabledMenus[menuObj.id];
}

function isMenuAvailableToday(menuObj) {
  if (!menuObj) return false;
  if (!isMenuEnabledByAdmin(menuObj)) return false;

  if (menuObj.id === "noodle-kaicheek") {
    return isKaicheekActiveToday();
  }

  if (!Array.isArray(menuObj.allowedDays) || menuObj.allowedDays.length === 0) {
    return true;
  }
  var todayDow = new Date().getDay();
  return menuObj.allowedDays.indexOf(todayDow) !== -1;
}

function pickRandomMenu(isReroll) {
  if (adminConfig.shopClosed) return;
  hideAllInlineNotices();

  var currentId = selectedMenuObj ? selectedMenuObj.id : "";
  var candidates = [];

  for (var i = 0; i < MENU_LIST.length; i++) {
    var m = MENU_LIST[i];
    if (m.id === "rice") continue;
    if (!isMenuAvailableToday(m)) continue;

    var visibleIngs = getVisibleIngredients(m);
    if (visibleIngs.length > 0 && m.maxMix !== 0 && !m.optionalIngredient) {
      var availableIngs = visibleIngs.filter(function(ing) {
        return !ing.isExtraSide && !isIngredientOutOfStockForMenu(m.id, ing);
      });
      if (availableIngs.length === 0) continue;
      candidates.push({ menu: m, availableIngs: availableIngs });
    } else {
      candidates.push({ menu: m, availableIngs: [] });
    }
  }

  if (candidates.length === 0) {
    showInlineNotice('menuBrowserNotice', 'ตอนนี้ไม่มีเมนูที่เปิดขายจ้า', 'menuSectionAnchor');
    return;
  }

  var pool = candidates;
  if (isReroll && currentId && candidates.length > 1) {
    var filteredPool = candidates.filter(function(c) { return c.menu.id !== currentId; });
    if (filteredPool.length > 0) pool = filteredPool;
  }

  var chosen = pool[Math.floor(Math.random() * pool.length)];
  openMenuCustomization(chosen.menu, false);

  if (chosen.availableIngs.length > 0) {
    var randIng = chosen.availableIngs[Math.floor(Math.random() * chosen.availableIngs.length)];
    var chk = document.querySelector('input[name="ingredientChoice"][value="' + randIng.id + '"]');
    if (chk && !chk.disabled) {
      chk.checked = true;
      onIngredientToggle(chk);
    }
  }

  if (chosen.menu.hasNoodle) {
    var noodleRadios = document.querySelectorAll('input[name="noodleType"]');
    if (noodleRadios.length > 0) {
      var randNoodle = noodleRadios[Math.floor(Math.random() * noodleRadios.length)];
      randNoodle.checked = true;
      hideInlineNotice('noodleInlineNotice');
      updateDynamicMenuPreview();
    }
  }

  if (chosen.menu.hasSize !== false) {
    var sizeRadios = document.querySelectorAll('input[name="portionSize"]');
    if (sizeRadios.length > 0) {
      var randSize = sizeRadios[Math.floor(Math.random() * sizeRadios.length)];
      randSize.checked = true;
      hideInlineNotice('sizeInlineNotice');
    }
  }

  window.scrollTo({ top: 0, behavior: 'auto' });
}

function findMenuByName(name) {
  if (!name) return null;
  var target = name.replace(/\n/g, "").trim();
  for (var i = 0; i < MENU_LIST.length; i++) {
    var clean = MENU_LIST[i].name.replace(/\n/g, "").trim();
    if (MENU_LIST[i].name === name || clean === target) {
      return MENU_LIST[i];
    }
  }
  for (var j = 0; j < MENU_LIST.length; j++) {
    var base = MENU_LIST[j].name.replace(/\n/g, "").trim();
    if (target.indexOf(base) === 0) {
      return MENU_LIST[j];
    }
  }
  return null;
}

// ==================== สไลด์แบนเนอร์ ====================
var validBanners = [];
var promoSlideIndex = 0;
var promoAutoTimer = null;
var promoSwipeReady = false;
var promoIsDragging = false;
var promoHasMoved = false;
var promoStartX = 0;
var promoDeltaX = 0;
var promoResetTimer = null;

function setTopSectionsHidden(hidden) {
  var headerWrap = document.querySelector('.shop-header-wrap');
  var promoEl = document.getElementById('promoCarousel');
  var customerEl = document.getElementById('customerSection');
  var browserEl = document.getElementById('menuBrowserSection');

  if (adminConfig.shopClosed) return;

  if (hidden) {
    if (headerWrap) headerWrap.style.display = 'none';
    if (promoEl) promoEl.style.display = 'none';
    if (customerEl) customerEl.style.display = 'none';
    if (browserEl) browserEl.style.display = 'none';
    stopPromoAutoPlay();
  } else {
    if (headerWrap) headerWrap.style.display = 'flex';
    if (promoEl && validBanners.length > 0) {
      promoEl.style.display = 'block';
      startPromoAutoPlay();
    }
    if (customerEl) customerEl.style.display = 'block';
    if (browserEl) browserEl.style.display = 'block';
  }
}

function initPromoCarousel() {
  var carousel = document.getElementById('promoCarousel');
  var track = document.getElementById('promoTrack');
  var dotsWrap = document.getElementById('promoDots');
  if (!carousel || !track || !dotsWrap) return;

  if (!Array.isArray(PROMO_BANNERS) || PROMO_BANNERS.length === 0) {
    carousel.style.display = 'none';
    return;
  }

  var normalizedList = [];
  for (var n = 0; n < PROMO_BANNERS.length; n++) {
    var entry = PROMO_BANNERS[n];
    if (typeof entry === 'string') {
      normalizedList.push({ src: entry, targetMenu: "" });
    } else if (entry && entry.src) {
      normalizedList.push({ src: entry.src, targetMenu: entry.targetMenu || "" });
    }
  }

  if (normalizedList.length === 0) {
    carousel.style.display = 'none';
    return;
  }

  var checkedCount = 0;
  var loadedMap = {};

  function finalizeBanners() {
    validBanners = [];
    for (var k = 0; k < normalizedList.length; k++) {
      if (loadedMap[k]) {
        validBanners.push(loadedMap[k]);
      }
    }
    buildPromoDOM();
  }

  for (var i = 0; i < normalizedList.length; i++) {
    (function(bannerObj, idx) {
      var probe = new Image();
      probe.onload = function() {
        loadedMap[idx] = bannerObj;
        checkedCount++;
        if (checkedCount === normalizedList.length) finalizeBanners();
      };
      probe.onerror = function() {
        checkedCount++;
        if (checkedCount === normalizedList.length) finalizeBanners();
      };
      probe.src = bannerObj.src;
    })(normalizedList[i], i);
  }
}

function onBannerClick(bannerObj) {
  if (!bannerObj || !bannerObj.targetMenu || adminConfig.shopClosed) return;
  filterCategory('all', document.querySelector('.cat-btn'));
  selectMenu(bannerObj.targetMenu);
}

function createPromoSlideNode(bannerObj, altText) {
  var slide = document.createElement('div');
  slide.className = 'promo-slide' + (bannerObj.targetMenu ? ' has-link' : '');
  var img = document.createElement('img');
  img.src = bannerObj.src;
  img.alt = altText;
  img.draggable = false;
  slide.appendChild(img);

  slide.addEventListener('click', function() {
    if (promoHasMoved) return;
    onBannerClick(bannerObj);
  });

  return slide;
}

function buildPromoDOM() {
  var carousel = document.getElementById('promoCarousel');
  var track = document.getElementById('promoTrack');
  var dotsWrap = document.getElementById('promoDots');
  if (!carousel || !track || !dotsWrap) return;

  var total = validBanners.length;
  if (total === 0) {
    carousel.style.display = 'none';
    stopPromoAutoPlay();
    return;
  }

  carousel.style.display = (selectedMenuObj || adminConfig.shopClosed) ? 'none' : 'block';
  track.innerHTML = "";
  dotsWrap.innerHTML = "";
  promoSlideIndex = 0;
  track.style.transition = 'none';
  track.style.transform = 'translate3d(0%, 0, 0)';

  for (var i = 0; i < total; i++) {
    track.appendChild(createPromoSlideNode(validBanners[i], "โปรโมชั่นร้านยายแต้ม " + (i + 1)));
  }

  if (total <= 1) {
    dotsWrap.style.display = 'none';
    stopPromoAutoPlay();
    return;
  }

  track.appendChild(createPromoSlideNode(validBanners[0], "โปรโมชั่นร้านยายแต้ม 1"));

  dotsWrap.style.display = 'flex';
  for (var d = 0; d < total; d++) {
    var dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'promo-dot' + (d === 0 ? ' active' : '');
    dot.setAttribute('aria-label', 'แบนเนอร์ที่ ' + (d + 1));
    dot.onclick = (function(targetIdx) {
      return function(e) {
        e.stopPropagation();
        jumpPromoToIndex(targetIdx);
        restartPromoAutoPlay();
      };
    })(d);
    dotsWrap.appendChild(dot);
  }

  bindPromoSwipeEvents();
  if (!selectedMenuObj && !adminConfig.shopClosed) startPromoAutoPlay();
}

function updatePromoActiveDot() {
  var total = validBanners.length;
  if (total === 0) return;
  var activeDotIdx = ((promoSlideIndex % total) + total) % total;
  var dots = document.querySelectorAll('#promoDots .promo-dot');
  for (var i = 0; i < dots.length; i++) {
    if (i === activeDotIdx) {
      dots[i].classList.add('active');
    } else {
      dots[i].classList.remove('active');
    }
  }
}

function advancePromoForward() {
  var track = document.getElementById('promoTrack');
  var total = validBanners.length;
  if (!track || total <= 1) return;

  clearTimeout(promoResetTimer);

  if (promoSlideIndex >= total) {
    promoSlideIndex = 0;
    track.style.transition = 'none';
    track.style.transform = 'translate3d(0%, 0, 0)';
    void track.offsetWidth;
  }

  promoSlideIndex += 1;
  track.style.transition = 'transform 0.38s cubic-bezier(0.25, 0.8, 0.25, 1)';
  track.style.transform = 'translate3d(-' + (promoSlideIndex * 100) + '%, 0, 0)';
  updatePromoActiveDot();

  if (promoSlideIndex === total) {
    promoResetTimer = setTimeout(function() {
      track.style.transition = 'none';
      promoSlideIndex = 0;
      track.style.transform = 'translate3d(0%, 0, 0)';
    }, 400);
  }
}

function movePromoBackwardBySwipe() {
  var track = document.getElementById('promoTrack');
  var total = validBanners.length;
  if (!track || total <= 1) return;

  clearTimeout(promoResetTimer);

  if (promoSlideIndex <= 0) {
    track.style.transition = 'none';
    promoSlideIndex = total;
    track.style.transform = 'translate3d(-' + (total * 100) + '%, 0, 0)';
    void track.offsetWidth;
  }

  promoSlideIndex -= 1;
  track.style.transition = 'transform 0.38s cubic-bezier(0.25, 0.8, 0.25, 1)';
  track.style.transform = 'translate3d(-' + (promoSlideIndex * 100) + '%, 0, 0)';
  updatePromoActiveDot();
}

function jumpPromoToIndex(targetIdx) {
  var track = document.getElementById('promoTrack');
  var total = validBanners.length;
  if (!track || total <= 1) return;

  clearTimeout(promoResetTimer);
  var currentReal = promoSlideIndex % total;

  if (currentReal === total - 1 && targetIdx === 0) {
    advancePromoForward();
    return;
  }

  promoSlideIndex = targetIdx;
  track.style.transition = 'transform 0.38s cubic-bezier(0.25, 0.8, 0.25, 1)';
  track.style.transform = 'translate3d(-' + (promoSlideIndex * 100) + '%, 0, 0)';
  updatePromoActiveDot();
}

function bindPromoSwipeEvents() {
  if (promoSwipeReady) return;
  var carousel = document.getElementById('promoCarousel');
  var track = document.getElementById('promoTrack');
  if (!carousel || !track) return;
  promoSwipeReady = true;

  function onDragStart(clientX) {
    var total = validBanners.length;
    if (total <= 1) return;

    clearTimeout(promoResetTimer);
    stopPromoAutoPlay();

    if (promoSlideIndex >= total) {
      promoSlideIndex = 0;
      track.style.transition = 'none';
      track.style.transform = 'translate3d(0%, 0, 0)';
      void track.offsetWidth;
    }

    promoIsDragging = true;
    promoHasMoved = false;
    promoStartX = clientX;
    promoDeltaX = 0;
    track.style.transition = 'none';
  }

  function onDragMove(clientX) {
    if (!promoIsDragging) return;
    var width = carousel.clientWidth || 1;
    promoDeltaX = clientX - promoStartX;
    if (Math.abs(promoDeltaX) > 6) {
      promoHasMoved = true;
    }
    var basePercent = -(promoSlideIndex * 100);
    var dragPercent = (promoDeltaX / width) * 100;
    track.style.transform = 'translate3d(' + (basePercent + dragPercent) + '%, 0, 0)';
  }

  function onDragEnd() {
    if (!promoIsDragging) return;
    promoIsDragging = false;
    var width = carousel.clientWidth || 1;
    var threshold = Math.min(45, width * 0.14);

    if (promoDeltaX < -threshold) {
      advancePromoForward();
    } else if (promoDeltaX > threshold) {
      movePromoBackwardBySwipe();
    } else {
      track.style.transition = 'transform 0.28s cubic-bezier(0.25, 0.8, 0.25, 1)';
      track.style.transform = 'translate3d(-' + (promoSlideIndex * 100) + '%, 0, 0)';
    }

    promoDeltaX = 0;
    setTimeout(function() {
      promoHasMoved = false;
    }, 50);
    restartPromoAutoPlay();
  }

  carousel.addEventListener('touchstart', function(e) {
    if (e.touches && e.touches.length === 1) {
      onDragStart(e.touches[0].clientX);
    }
  }, { passive: true });

  carousel.addEventListener('touchmove', function(e) {
    if (promoIsDragging && e.touches && e.touches.length === 1) {
      onDragMove(e.touches[0].clientX);
    }
  }, { passive: true });

  carousel.addEventListener('touchend', onDragEnd);
  carousel.addEventListener('touchcancel', onDragEnd);

  carousel.addEventListener('mousedown', function(e) {
    if (e.button !== 0) return;
    onDragStart(e.clientX);
  });
  window.addEventListener('mousemove', function(e) {
    if (promoIsDragging) onDragMove(e.clientX);
  });
  window.addEventListener('mouseup', function() {
    if (promoIsDragging) onDragEnd();
  });
}

function startPromoAutoPlay() {
  stopPromoAutoPlay();
  if (validBanners.length <= 1 || selectedMenuObj || adminConfig.shopClosed) return;
  promoAutoTimer = setInterval(function() {
    advancePromoForward();
  }, 4000);
}

function stopPromoAutoPlay() {
  if (promoAutoTimer) {
    clearInterval(promoAutoTimer);
    promoAutoTimer = null;
  }
}

function restartPromoAutoPlay() {
  startPromoAutoPlay();
}

function getTodayDateKey() {
  var d = new Date();
  var y = d.getFullYear();
  var m = (d.getMonth() + 1).toString().padStart(2, '0');
  var day = d.getDate().toString().padStart(2, '0');
  return y + "-" + m + "-" + day;
}

function formatThaiDateLabel(dateKey) {
  if (!dateKey || dateKey === "ไม่ระบุวันที่") return "วันก่อนหน้า";
  var parts = dateKey.split("-");
  if (parts.length !== 3) return dateKey;
  var months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  var day = parseInt(parts[2], 10);
  var mIdx = parseInt(parts[1], 10) - 1;
  var thaiYear = parseInt(parts[0], 10) + 543;
  return day + " " + (months[mIdx] || parts[1]) + " " + thaiYear;
}

function setCookieFallback(key, value) {
  try {
    var expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toUTCString();
    document.cookie = key + "=" + encodeURIComponent(value) + "; expires=" + expires + "; path=/; SameSite=Lax";
  } catch (e) {}
}

function getCookieFallback(key) {
  try {
    var nameEQ = key + "=";
    var ca = document.cookie.split(';');
    for (var i = 0; i < ca.length; i++) {
      var c = ca[i];
      while (c.charAt(0) === ' ') c = c.substring(1, c.length);
      if (c.indexOf(nameEQ) === 0) return decodeURIComponent(c.substring(nameEQ.length, c.length));
    }
  } catch (e) {}
  return "";
}

function persistDeviceId(id) {
  if (!id) return;
  try { localStorage.setItem(DEVICE_ID_KEY, id); } catch (e) {}
  setCookieFallback(DEVICE_ID_KEY, id);
}

function getOrCreateDeviceId() {
  var existing = "";
  try { existing = localStorage.getItem(DEVICE_ID_KEY) || ""; } catch (e) {}
  if (!existing) {
    existing = getCookieFallback(DEVICE_ID_KEY) || "";
  }
  if (existing) {
    persistDeviceId(existing);
    return existing;
  }
  var newId = "dev_" + Date.now().toString(36) + "_" + Math.random().toString(36).substring(2, 8);
  persistDeviceId(newId);
  return newId;
}

function persistCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      date: getTodayDateKey(),
      items: cartItems
    }));
  } catch (e) {}
}

function loadPersistedCart() {
  try {
    var raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return;
    var parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items)) {
      cartItems = parsed.items;
    }
  } catch (e) {}
}

function persistAllHistory() {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify({
      items: orderedItems
    }));
  } catch (e) {}
}

function loadAllHistory() {
  var today = getTodayDateKey();
  try {
    var raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return;
    var parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items)) {
      var fallbackDate = parsed.date || today;
      for (var i = 0; i < parsed.items.length; i++) {
        if (!parsed.items[i].orderDate) {
          parsed.items[i].orderDate = fallbackDate;
        }
      }
      orderedItems = parsed.items;
    }
  } catch (e) {}
}

function toggleCartHistoryDrawer() {
  showCartHistory = !showCartHistory;
  renderHistory();
}

function togglePastHistory() {
  showPastHistory = !showPastHistory;
  renderHistory();
}

function showThaiAlert(message, onClose) {
  document.getElementById('thaiModalMsg').innerText = message;
  modalCallback = onClose || null;
  document.getElementById('thaiModal').style.display = 'flex';
}

function closeThaiAlert() {
  document.getElementById('thaiModal').style.display = 'none';
  if (typeof modalCallback === 'function') {
    var cb = modalCallback;
    modalCallback = null;
    cb();
  }
}

document.addEventListener('gesturestart', function(e) {
  e.preventDefault();
});

function clearTakeawayPackSelection() {
  var packRadios = document.querySelectorAll('input[name="takeawayPack"]');
  for (var i = 0; i < packRadios.length; i++) {
    packRadios[i].checked = false;
  }
}

function updateTakeawayPackVisibility() {
  var packWrap = document.getElementById('takeawayPackWrap');
  var orderTypeEl = document.querySelector('input[name="orderType"]:checked');
  var orderType = orderTypeEl ? orderTypeEl.value : "";

  if (selectedMenuObj && selectedMenuObj.canAsDish && orderType === "กลับบ้าน") {
    packWrap.style.display = "block";
  } else {
    packWrap.style.display = "none";
    clearTakeawayPackSelection();
    hideInlineNotice('takeawayPackInlineNotice');
  }
}

function onOrderTypeChange() {
  hideInlineNotice('orderTypeInlineNotice');
  updateTakeawayPackVisibility();
  renderTakeawayOptions();
  updateFormQtyUnitLabel();
  var orderTypeEl = document.querySelector('input[name="orderType"]:checked');
  if (selectedMenuObj && selectedMenuObj.canAsDish && orderTypeEl && orderTypeEl.value === "กลับบ้าน") {
    scrollElementToCenter('takeawayPackWrap');
  } else {
    scrollElementToCenter('orderTypeSection');
  }
}

function onTakeawayPackChange() {
  hideInlineNotice('takeawayPackInlineNotice');
  updateFormQtyUnitLabel();
  scrollElementToCenter('takeawayPackWrap');
}

function onPortionSizeChange() {
  hideInlineNotice('sizeInlineNotice');
  scrollElementToCenter('sizeSection');
}

function updateFormQtyUI() {
  var disp = document.getElementById('formQtyDisplay');
  var minusBtn = document.getElementById('btnFormQtyMinus');
  if (disp) disp.innerText = currentQty;
  if (minusBtn) minusBtn.disabled = currentQty <= 1;
  updateFormQtyUnitLabel();
}

function changeFormQty(delta) {
  var next = currentQty + delta;
  if (next < 1) return;
  currentQty = next;
  updateFormQtyUI();
}

function updateEditModeUI() {
  var badgeEl = document.getElementById('selectedPreviewBadge');
  var addBtn = document.getElementById('addToCartBtn');
  var cancelEditBtn = document.getElementById('cancelEditBtn');
  var rerollBtn = document.getElementById('rerollInsideBtn');

  if (editingCartIndex !== -1) {
    if (badgeEl) badgeEl.innerText = "กำลังแก้ไขรายการในตะกร้า";
    if (addBtn) {
      addBtn.innerText = "บันทึกการแก้ไข";
      addBtn.classList.add('editing-mode');
    }
    if (cancelEditBtn) cancelEditBtn.style.display = 'block';
    if (rerollBtn) rerollBtn.style.display = 'none';
  } else {
    if (badgeEl) badgeEl.innerText = "เมนูที่เลือก";
    if (addBtn) {
      addBtn.innerText = "เพิ่มลงตะกร้า";
      addBtn.classList.remove('editing-mode');
    }
    if (cancelEditBtn) cancelEditBtn.style.display = 'none';
    if (rerollBtn) rerollBtn.style.display = 'inline-flex';
  }
}

// ==================== ระบบคำนวณชื่อจานอาหาร + พรีวิวรูป + สลับวัตถุดิบ ====================
function getSelectedIngredientsList(menuObj) {
  if (!menuObj) return [];
  var availableIngs = getVisibleIngredients(menuObj);
  var checkedEls = document.querySelectorAll('input[name="ingredientChoice"]:checked');
  var selectedIds = {};
  for (var i = 0; i < checkedEls.length; i++) {
    selectedIds[checkedEls[i].value] = true;
  }
  var ordered = [];
  for (var j = 0; j < availableIngs.length; j++) {
    var ing = availableIngs[j];
    if (selectedIds[ing.id]) {
      ordered.push(ing);
    }
  }
  return ordered;
}

function findMatchingSpecialCombo(menuObj, selectedIngs) {
  if (!menuObj || !Array.isArray(menuObj.specialCombos) || selectedIngs.length < 2) return null;
  var selIds = selectedIngs.map(function(x) { return x.id; });
  for (var i = 0; i < menuObj.specialCombos.length; i++) {
    var combo = menuObj.specialCombos[i];
    if (combo.ids.length === selIds.length) {
      var allMatch = true;
      for (var k = 0; k < combo.ids.length; k++) {
        if (selIds.indexOf(combo.ids[k]) === -1) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) return combo;
    }
  }
  return null;
}

function computeComposedDishName(menuObj, selectedIngs) {
  if (!menuObj) return "";
  var baseTitle = menuObj.name.replace(/\n/g, "");
  if (!selectedIngs || selectedIngs.length === 0) {
    return baseTitle;
  }

  var mainIngs = selectedIngs.filter(function(x) { return !x.isExtraSide; });
  var sideIngs = selectedIngs.filter(function(x) { return Boolean(x.isExtraSide); });
  var sideSuffix = sideIngs.length > 0 ? (" + " + sideIngs.map(function(s) { return s.label; }).join(" + ")) : "";

  if (mainIngs.length === 0) {
    return baseTitle + sideSuffix;
  }

  var special = findMatchingSpecialCombo(menuObj, mainIngs);
  if (special && special.label) {
    var specialTitle = special.label;
    if (specialTitle.indexOf("{BASE}") !== -1) {
      var noodleEl = document.querySelector('input[name="noodleType"]:checked');
      var sukiBase = noodleEl ? noodleEl.value : "สุกี้";
      specialTitle = specialTitle.replace("{BASE}", sukiBase);
    }
    return specialTitle + sideSuffix;
  }

  if (mainIngs.length === 1 && mainIngs[0].fullLabel) {
    return mainIngs[0].fullLabel + sideSuffix;
  }

  var ingText = mainIngs.map(function(x) { return x.label; }).join(" + ");

  if (menuObj.namePattern === "khao_garlic") {
    return "ข้าว" + ingText + "กระเทียม" + sideSuffix;
  }
  if (menuObj.namePattern === "suki") {
    var noodleEl = document.querySelector('input[name="noodleType"]:checked');
    var sukiBase = noodleEl ? noodleEl.value : "สุกี้";
    return sukiBase + ingText + sideSuffix;
  }
  if (menuObj.namePattern === "noodle_soup") {
    return "ก๋วยเตี๋ยว" + ingText + (menuObj.soupSuffix || "") + sideSuffix;
  }

  return baseTitle + ingText + sideSuffix;
}

function resolveStrictPreviewImageCandidates(menuObj, selectedIngs) {
  if (!menuObj) return [];
  var candidates = [];

  function pushUnique(src) {
    if (src && candidates.indexOf(src) === -1) {
      candidates.push(src);
    }
  }

  var mainIngs = (selectedIngs || []).filter(function(x) { return !x.isExtraSide; });

  if (mainIngs.length === 0) {
    pushUnique(menuObj.defaultImg);
    return candidates;
  }

  if (mainIngs.length === 1) {
    if (mainIngs[0] && mainIngs[0].img) {
      pushUnique(mainIngs[0].img);
    }
    pushUnique(menuObj.defaultImg);
    return candidates;
  }

  var special = findMatchingSpecialCombo(menuObj, mainIngs);
  if (special && special.img) {
    pushUnique(special.img);
  }

  if (menuObj.imgPrefix) {
    pushUnique("images/" + menuObj.imgPrefix + "-" + mainIngs[0].id + "-" + mainIngs[1].id + ".jpeg");
    pushUnique("images/" + menuObj.imgPrefix + "-" + mainIngs[1].id + "-" + mainIngs[0].id + ".jpeg");
  }

  pushUnique(menuObj.defaultImg);
  return candidates;
}

function setPreviewImageWithFallback(candidates, altText) {
  var thumbEl = document.getElementById('selectedPreviewThumb');
  if (!thumbEl) return;

  if (!candidates || candidates.length === 0) {
    currentPreviewImgUrl = "";
    thumbEl.classList.remove('has-image');
    thumbEl.innerHTML = "<span class='selected-preview-fallback'>" + altText + "</span>";
    return;
  }

  var idx = 0;
  function tryLoadNext() {
    if (idx >= candidates.length) {
      currentPreviewImgUrl = "";
      thumbEl.classList.remove('has-image');
      thumbEl.innerHTML = "<span class='selected-preview-fallback'>" + altText + "</span>";
      return;
    }
    var testSrc = candidates[idx];
    var probe = new Image();
    probe.onload = function() {
      thumbEl.classList.add('has-image');
      if (currentPreviewImgUrl !== testSrc || !thumbEl.querySelector('img')) {
        currentPreviewImgUrl = testSrc;
        thumbEl.innerHTML = "";
        var img = document.createElement('img');
        img.src = testSrc;
        img.alt = altText;
        thumbEl.appendChild(img);
      } else {
        var existingImg = thumbEl.querySelector('img');
        if (existingImg) existingImg.alt = altText;
      }
    };
    probe.onerror = function() {
      idx++;
      tryLoadNext();
    };
    probe.src = testSrc;
  }

  tryLoadNext();
}

function fitSingleLineText(el, basePx, minPx) {
  if (!el) return;
  el.style.fontSize = basePx + "px";
  var currentPx = basePx;
  while (el.scrollWidth > el.clientWidth + 1 && currentPx > minPx) {
    currentPx -= 0.5;
    el.style.fontSize = currentPx + "px";
  }
}

function updateDynamicMenuPreview() {
  if (!selectedMenuObj) return;
  var titleEl = document.getElementById('selectedPreviewTitle');
  var selectedIngs = getSelectedIngredientsList(selectedMenuObj);
  var composedName = computeComposedDishName(selectedMenuObj, selectedIngs);

  var displayTitle = composedName;
  if (selectedMenuObj.hasNoodle && selectedMenuObj.id !== "suki") {
    var noodleEl = document.querySelector('input[name="noodleType"]:checked');
    if (noodleEl && noodleEl.value) {
      displayTitle += " (" + noodleEl.value + ")";
    }
  }

  if (titleEl) {
    titleEl.innerText = displayTitle;
    fitSingleLineText(titleEl, 17, 11.5);
  }

  var candidates = resolveStrictPreviewImageCandidates(selectedMenuObj, selectedIngs);
  setPreviewImageWithFallback(candidates, displayTitle);
}

function updateIngredientLockStates() {
  if (!selectedMenuObj) return;
  var maxMix = selectedMenuObj.maxMix || 1;
  var selectedIngs = getSelectedIngredientsList(selectedMenuObj);

  var mainSelected = selectedIngs.filter(function(x) { return !x.isExtraSide; });
  var hasMainSelection = mainSelected.length > 0;
  var activeGroup = (hasMainSelection && mainSelected[0].group) ? mainSelected[0].group : null;
  var isSingleOnlySelected = hasMainSelection && (Boolean(mainSelected[0].singleSelect) || !activeGroup);

  var includedMap = {};
  for (var s = 0; s < selectedIngs.length; s++) {
    if (Array.isArray(selectedIngs[s].includes)) {
      for (var inc = 0; inc < selectedIngs[s].includes.length; inc++) {
        includedMap[selectedIngs[s].includes[inc]] = true;
      }
    }
  }

  var labels = document.querySelectorAll('#ingredientOptions .chip');
  for (var i = 0; i < labels.length; i++) {
    var inp = labels[i].querySelector('input[name="ingredientChoice"]');
    if (!inp) continue;

    if (labels[i].classList.contains('is-out-of-stock')) {
      inp.disabled = true;
      continue;
    }

    labels[i].classList.remove('is-dimmed', 'is-included-preview');
    inp.disabled = false;

    if (inp.checked) {
      continue;
    }

    if (includedMap[inp.value]) {
      labels[i].classList.add('is-included-preview');
      continue;
    }

    var isExtraSide = inp.getAttribute('data-extra-side') === "1";
    if (isExtraSide) {
      continue;
    }

    var itemGroup = inp.getAttribute('data-group') || "";
    var itemRequires = inp.getAttribute('data-requires') || "";
    var isSingleBtn = inp.getAttribute('data-single') === "1";
    var shouldDim = false;

    if (maxMix === 1 && hasMainSelection) {
      shouldDim = true;
    } else if (maxMix > 1 && mainSelected.length >= maxMix) {
      shouldDim = true;
    } else if (isSingleOnlySelected || (hasMainSelection && isSingleBtn)) {
      shouldDim = true;
    } else if (activeGroup && itemGroup !== activeGroup) {
      shouldDim = true;
    } else if (itemRequires && maxMix > 1) {
      var hasReq = mainSelected.some(function(x) { return x.id === itemRequires; });
      if (!hasReq && mainSelected.length >= (maxMix - 1)) {
        shouldDim = true;
      }
    }

    if (shouldDim) {
      labels[i].classList.add('is-dimmed');
    }
  }
}

function autoSwitchComboChipIfMatched() {
  if (!selectedMenuObj || !Array.isArray(selectedMenuObj.ingredients)) return;
  var checkedNow = Array.prototype.slice.call(document.querySelectorAll('input[name="ingredientChoice"]:checked')).filter(function(el) {
    return el.getAttribute('data-extra-side') !== "1";
  });
  if (checkedNow.length < 2) return;

  var checkedIds = checkedNow.map(function(el) { return el.value; });

  for (var i = 0; i < selectedMenuObj.ingredients.length; i++) {
    var candidateIng = selectedMenuObj.ingredients[i];
    if (!candidateIng.singleSelect || !Array.isArray(candidateIng.includes) || candidateIng.includes.length < 2) {
      continue;
    }
    if (candidateIng.includes.length === checkedIds.length) {
      var isExactMatch = candidateIng.includes.every(function(reqId) {
        return checkedIds.indexOf(reqId) !== -1;
      });
      if (isExactMatch) {
        var targetComboInput = document.querySelector('input[name="ingredientChoice"][value="' + candidateIng.id + '"]');
        if (targetComboInput && !targetComboInput.disabled) {
          for (var k = 0; k < checkedNow.length; k++) {
            checkedNow[k].checked = false;
          }
          targetComboInput.checked = true;
        }
        break;
      }
    }
  }
}

function onIngredientToggle(changedInput) {
  if (!selectedMenuObj) return;
  hideInlineNotice('ingredientInlineNotice');
  var maxMix = selectedMenuObj.maxMix || 1;
  var ingId = changedInput.value;
  var changedGroup = changedInput.getAttribute('data-group') || "";
  var requiresId = changedInput.getAttribute('data-requires') || "";
  var isSingleBtn = changedInput.getAttribute('data-single') === "1";
  var isExtraSide = changedInput.getAttribute('data-extra-side') === "1";

  if (!isExtraSide) {
    if (maxMix === 1 || isSingleBtn) {
      if (changedInput.checked) {
        var allChecks = document.querySelectorAll('input[name="ingredientChoice"]');
        for (var i = 0; i < allChecks.length; i++) {
          if (allChecks[i] !== changedInput && allChecks[i].getAttribute('data-extra-side') !== "1") {
            allChecks[i].checked = false;
          }
        }
      }
    } else {
      if (changedInput.checked) {
        var singleChecks = document.querySelectorAll('input[name="ingredientChoice"][data-single="1"]:checked');
        for (var s = 0; s < singleChecks.length; s++) {
          singleChecks[s].checked = false;
        }

        var prevChecked = document.querySelectorAll('input[name="ingredientChoice"]:checked');
        for (var p = 0; p < prevChecked.length; p++) {
          if (prevChecked[p] === changedInput) continue;
          if (prevChecked[p].getAttribute('data-extra-side') !== "1") {
            var prevGroup = prevChecked[p].getAttribute('data-group') || "";
            if (!changedGroup || prevGroup !== changedGroup) {
              prevChecked[p].checked = false;
            }
          }
        }

        if (requiresId) {
          var reqInput = document.querySelector('input[name="ingredientChoice"][value="' + requiresId + '"]');
          if (reqInput && !reqInput.checked && !reqInput.disabled) {
            reqInput.checked = true;
          }
        }

        var checkedMainNow = Array.prototype.slice.call(document.querySelectorAll('input[name="ingredientChoice"]:checked')).filter(function(el) {
          return el.getAttribute('data-extra-side') !== "1";
        });
        if (checkedMainNow.length > maxMix) {
          for (var r = 0; r < checkedMainNow.length; r++) {
            if (checkedMainNow[r] !== changedInput && checkedMainNow[r].value !== requiresId) {
              checkedMainNow[r].checked = false;
              var remainingMain = Array.prototype.slice.call(document.querySelectorAll('input[name="ingredientChoice"]:checked')).filter(function(el) {
                return el.getAttribute('data-extra-side') !== "1";
              });
              if (remainingMain.length <= maxMix) {
                break;
              }
            }
          }
        }

        autoSwitchComboChipIfMatched();
      } else {
        var dependentInputs = document.querySelectorAll('input[name="ingredientChoice"][data-requires="' + ingId + '"]');
        for (var d = 0; d < dependentInputs.length; d++) {
          dependentInputs[d].checked = false;
        }
      }
    }
  }

  updateIngredientLockStates();
  updateDynamicMenuPreview();
  scrollElementToCenter('ingredientSection');
}

function renderIngredientOptions(menuObj) {
  var section = document.getElementById('ingredientSection');
  var titleEl = document.getElementById('ingredientTitle');
  var container = document.getElementById('ingredientOptions');

  var visibleIngs = getVisibleIngredients(menuObj);

  if (!menuObj || visibleIngs.length === 0 || menuObj.maxMix === 0) {
    section.style.display = "none";
    container.innerHTML = "";
    container.classList.remove('ingredient-grid-2', 'ingredient-grid-3');
    return;
  }

  var maxMix = menuObj.maxMix || 1;
  if (menuObj.ingredientTitle) {
    titleEl.innerHTML = menuObj.ingredientTitle;
  } else if (maxMix > 1) {
    titleEl.innerHTML = 'เลือกวัตถุดิบ <span class="sub-hint">(เลือก 1 หรือมิกซ์ได้เฉพาะคู่ที่เข้ากัน)</span>';
  } else {
    titleEl.innerHTML = 'เลือกวัตถุดิบ <span class="sub-hint">(เลือกได้ 1 อย่าง)</span>';
  }

  container.innerHTML = "";
  container.classList.remove('ingredient-grid-2', 'ingredient-grid-3');
  container.classList.add(visibleIngs.length <= 4 ? 'ingredient-grid-2' : 'ingredient-grid-3');

  for (var i = 0; i < visibleIngs.length; i++) {
    var ing = visibleIngs[i];
    var blockedByKaicheek = isIngredientBlockedByKaicheek(ing);
    var outOfStock = isIngredientOutOfStockForMenu(menuObj.id, ing);
    var label = document.createElement('label');
    label.className = 'chip' + (ing.wide ? ' ingredient-chip-wide' : '') + (outOfStock ? ' is-out-of-stock' : '');

    var input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'ingredientChoice';
    input.value = ing.id;
    if (ing.group) input.setAttribute('data-group', ing.group);
    if (ing.requires) input.setAttribute('data-requires', ing.requires);
    if (ing.singleSelect) input.setAttribute('data-single', '1');
    if (ing.isExtraSide) input.setAttribute('data-extra-side', '1');
    if (outOfStock) input.disabled = true;

    input.onchange = function() {
      onIngredientToggle(this);
    };

    label.appendChild(input);
    label.appendChild(document.createTextNode(" " + (ing.chipLabel || ing.label)));
    if (outOfStock) {
      var badge = document.createElement('span');
      badge.className = 'out-of-stock-tag';
      badge.innerText = blockedByKaicheek ? 'งด' : 'หมด';
      label.appendChild(badge);
    }
    container.appendChild(label);
  }

  section.style.display = "block";
}

function renderNoodleOptions(menuObj) {
  var section = document.getElementById('noodleTypeSection');
  var titleEl = section.querySelector('.section-title');
  var container = document.getElementById('noodleOptions');

  if (!menuObj || !menuObj.hasNoodle) {
    section.style.display = "none";
    container.innerHTML = "";
    container.classList.remove('noodle-row-2', 'noodle-row-3', 'noodle-grid-6');
    return;
  }

  var customTitle = menuObj.noodleTitle || "เลือกเส้น";
  titleEl.innerHTML = customTitle + ' <span class="sub-hint">(กรุณาเลือก)</span>';

  var options = menuObj.noodleOptions || DEFAULT_NOODLES;
  container.innerHTML = "";
  container.classList.remove('noodle-row-2', 'noodle-row-3', 'noodle-grid-6');

  if (options.length === 2) {
    container.classList.add('noodle-row-2');
  } else if (options.length === 3) {
    container.classList.add('noodle-row-3');
  } else if (options.length >= 5) {
    container.classList.add('noodle-grid-6');
  }

  for (var i = 0; i < options.length; i++) {
    var label = document.createElement('label');
    label.className = 'chip';
    var input = document.createElement('input');
    input.type = 'radio';
    input.name = 'noodleType';
    input.value = options[i];
    input.onchange = function() {
      hideInlineNotice('noodleInlineNotice');
      updateDynamicMenuPreview();
      scrollElementToCenter('noodleTypeSection');
    };

    label.appendChild(input);
    label.appendChild(document.createTextNode(" " + options[i]));
    container.appendChild(label);
  }

  section.style.display = "block";
}

function renderToppingOptions() {
  var section = document.getElementById('toppingSection');
  var titleEl = document.getElementById('toppingTitle');
  var container = document.getElementById('toppingOptions');

  var tType = selectedMenuObj ? selectedMenuObj.toppingType : "rice_egg";

  if (tType === "none") {
    section.style.display = "none";
    container.innerHTML = "";
    return;
  }

  container.innerHTML = "";
  var items = [];
  var isSingleEgg = false;

  if (tType === "rice_egg") {
    titleEl.innerHTML = 'ท็อปปิ้ง <span class="sub-hint">(ไข่เลือกได้ 1 อย่าง)</span>';
    items = ["ไข่ดาวสุก", "ไข่ดาวไม่สุก", "ไข่เจียว"];
    isSingleEgg = true;
  }

  for (var i = 0; i < items.length; i++) {
    var label = document.createElement('label');
    label.className = 'chip';
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'addon';
    input.value = items[i];
    if (isSingleEgg) {
      input.className = 'egg-option';
      input.onchange = function() {
        selectOnlyOneEgg(this);
        scrollElementToCenter('toppingSection');
      };
    }
    label.appendChild(input);
    label.appendChild(document.createTextNode(" " + items[i]));
    container.appendChild(label);
  }

  section.style.display = "block";
}

function syncMenuSpecificCard() {
  var card = document.getElementById('menuSpecificCard');
  var previewHeader = document.getElementById('selectedPreviewHeader');
  var subIds = [
    'ingredientSection',
    'noodleTypeSection',
    'spicySection',
    'kapraoOptionSection',
    'toppingSection'
  ];

  var visibleCount = 0;
  for (var i = 0; i < subIds.length; i++) {
    var el = document.getElementById(subIds[i]);
    if (el.style.display === 'block') {
      if (visibleCount === 0) {
        el.classList.remove('has-divider');
      } else {
        el.classList.add('has-divider');
      }
      visibleCount++;
    } else {
      el.classList.remove('has-divider');
    }
  }

  if (selectedMenuObj) {
    card.style.display = 'block';
    if (visibleCount === 0) {
      previewHeader.classList.add('no-sub-options');
    } else {
      previewHeader.classList.remove('no-sub-options');
    }
  } else {
    card.style.display = 'none';
  }
}

function renderTakeawayOptions() {
  var section = document.getElementById('takeawaySection');
  var container = document.getElementById('takeawayOptions');
  var orderTypeEl = document.querySelector('input[name="orderType"]:checked');
  var orderType = orderTypeEl ? orderTypeEl.value : "";
  var cType = selectedMenuObj ? selectedMenuObj.condimentType : "rice";

  if (!selectedMenuObj || orderType !== "กลับบ้าน" || cType === "skip") {
    section.style.display = "none";
    container.innerHTML = "";
    return;
  }

  var options = [];

  if (cType === "rice") {
    options.push("ไม่รับน้ำปลาพริก", "ไม่รับช้อน");
  } else if (cType === "noodle_only") {
    options.push("ไม่รับเครื่องปรุง");
  }

  container.innerHTML = "";
  for (var i = 0; i < options.length; i++) {
    var label = document.createElement('label');
    label.className = 'chip';
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'takeawayExtra';
    input.value = options[i];
    input.onchange = function() {
      scrollElementToCenter('takeawaySection');
    };
    label.appendChild(input);
    label.appendChild(document.createTextNode(" " + options[i]));
    container.appendChild(label);
  }
  section.style.display = "block";
}

function selectOnlyOneEgg(clickedEl) {
  var eggs = document.querySelectorAll('.egg-option');
  for (var i = 0; i < eggs.length; i++) {
    if (eggs[i] !== clickedEl) {
      eggs[i].checked = false;
    }
  }
}

function getCartCountForMenuId(menuId) {
  var count = 0;
  for (var i = 0; i < cartItems.length; i++) {
    if (cartItems[i].options && cartItems[i].options.menuId === menuId) {
      count += (cartItems[i].qty || 1);
    }
  }
  return count;
}

function renderMenuGrid() {
  var grid = document.getElementById('menuGrid');
  grid.innerHTML = "";
  var matchedEntries = [];

  for (var i = 0; i < MENU_LIST.length; i++) {
    var item = MENU_LIST[i];
    var inCategory = (currentCategory === "all") ||
      (Array.isArray(item.cats) ? item.cats.indexOf(currentCategory) !== -1 : item.cat === currentCategory);
    if (!inCategory) continue;

    matchedEntries.push({
      item: item,
      origIndex: i
    });
  }

  for (var m = 0; m < matchedEntries.length; m++) {
    var item = matchedEntries[m].item;
    var enabledByAdmin = isMenuEnabledByAdmin(item);
    var availableToday = isMenuAvailableToday(item);
    var isSelected = availableToday && selectedMenuObj && selectedMenuObj.id === item.id;
    var inCartCount = getCartCountForMenuId(item.id);
    var isLastClosed = !selectedMenuObj && availableToday && lastClosedMenuName && item.name === lastClosedMenuName;

    var card = document.createElement('div');
    card.className = 'menu-card' +
      (isSelected ? ' selected' : '') +
      (!selectedMenuObj && inCartCount > 0 ? ' has-in-cart' : '') +
      (isLastClosed && inCartCount === 0 ? ' is-last-selected' : '') +
      (!availableToday ? ' unavailable-day' : '');
    card.setAttribute('data-menu-name', item.name);

    if (availableToday) {
      card.onclick = (function(name) {
        return function() { selectMenu(name); };
      })(item.name);
    }

    if (!enabledByAdmin) {
      var closedBadge = document.createElement('span');
      closedBadge.className = 'menu-day-badge is-closed-badge';
      closedBadge.innerText = "หมดชั่วคราว";
      card.appendChild(closedBadge);
    } else if (Array.isArray(item.allowedDays) && item.allowedDays.length > 0) {
      var badge = document.createElement('span');
      badge.className = 'menu-day-badge is-mcd-yellow';
      badge.innerText = "เมนูพิเศษ";
      card.appendChild(badge);
    }

    if (!selectedMenuObj && inCartCount > 0) {
      var cartBadge = document.createElement('span');
      cartBadge.className = 'menu-cart-badge';
      cartBadge.innerText = "เลือกแล้ว ×" + inCartCount;
      card.appendChild(cartBadge);
    } else if (isLastClosed) {
      var lastBadge = document.createElement('span');
      lastBadge.className = 'menu-last-badge';
      lastBadge.innerText = "เลือกล่าสุด";
      card.appendChild(lastBadge);
    }

    var thumb = document.createElement('div');
    thumb.className = 'menu-thumb';

    var img = document.createElement('img');
    img.src = item.defaultImg;
    img.alt = item.name;
    img.onerror = (function(menuName, container) {
      return function() {
        container.innerHTML = "<span class='menu-fallback-text'>" + menuName + "</span>";
      };
    })(item.name, thumb);

    thumb.appendChild(img);

    var label = document.createElement('div');
    label.className = 'menu-card-name';
    label.innerText = item.name;

    card.appendChild(thumb);
    card.appendChild(label);
    grid.appendChild(card);
    fitSingleLineText(label, 14.5, 11);
  }

  if (matchedEntries.length === 0) {
    var emptyDiv = document.createElement('div');
    emptyDiv.className = 'empty-menu-msg';
    emptyDiv.innerText = 'ไม่มีรายการเมนูในหมวดนี้จ้า';
    grid.appendChild(emptyDiv);
  }
}

function filterCategory(cat, btnEl) {
  var keepScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  var grid = document.getElementById('menuGrid');
  if (grid) {
    grid.style.minHeight = grid.offsetHeight + 'px';
  }

  currentCategory = cat;
  hideInlineNotice('menuBrowserNotice');
  var btns = document.querySelectorAll('.cat-btn');
  for (var i = 0; i < btns.length; i++) {
    btns[i].classList.remove('active');
  }
  if (btnEl) btnEl.classList.add('active');
  renderMenuGrid();

  window.scrollTo({ top: keepScrollY, behavior: 'auto' });
  requestAnimationFrame(function() {
    if (grid) {
      grid.style.minHeight = '';
    }
    window.scrollTo({ top: keepScrollY, behavior: 'auto' });
  });
}

function clearAllOptionSelections() {
  currentQty = 1;
  updateFormQtyUI();
  currentPreviewImgUrl = "";
  document.getElementById('note').value = "";
  hideAllInlineNotices();

  var orderRadios = document.querySelectorAll('input[name="orderType"]');
  for (var o = 0; o < orderRadios.length; o++) {
    orderRadios[o].checked = false;
  }

  clearTakeawayPackSelection();
  document.getElementById('takeawayPackWrap').style.display = "none";

  var sizeRadios = document.querySelectorAll('input[name="portionSize"]');
  for (var s = 0; s < sizeRadios.length; s++) {
    sizeRadios[s].checked = false;
  }

  document.getElementById('defaultSpicy').checked = true;

  var noodleRadios = document.querySelectorAll('input[name="noodleType"]');
  for (var n = 0; n < noodleRadios.length; n++) {
    noodleRadios[n].checked = false;
  }

  var allChecks = document.querySelectorAll('input[type="checkbox"]:checked');
  for (var i = 0; i < allChecks.length; i++) {
    allChecks[i].checked = false;
  }
}

function deselectMenuToInitial(scrollToMenuStart, clearLastHighlight) {
  if (clearLastHighlight) {
    lastClosedMenuName = "";
  } else if (selectedMenuObj) {
    lastClosedMenuName = selectedMenuObj.name;
  }

  selectedMenuObj = null;
  editingCartIndex = -1;
  updateEditModeUI();
  clearAllOptionSelections();

  var subWrap = document.getElementById('menuSubOptions');
  subWrap.style.display = 'none';
  document.getElementById('menuSpecificCard').style.display = 'none';
  document.getElementById('ingredientSection').style.display = 'none';
  document.getElementById('noodleTypeSection').style.display = 'none';
  document.getElementById('spicySection').style.display = 'none';
  document.getElementById('kapraoOptionSection').style.display = 'none';
  document.getElementById('toppingSection').style.display = 'none';
  document.getElementById('takeawaySection').style.display = 'none';

  setTopSectionsHidden(false);
  renderMenuGrid();
  renderCart();
  renderHistory();

  if (scrollToMenuStart) {
    var menuAnchor = document.getElementById('menuSectionAnchor');
    if (menuAnchor) {
      var topY = menuAnchor.getBoundingClientRect().top + window.pageYOffset - 10;
      window.scrollTo({ top: Math.max(0, topY), behavior: 'auto' });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }
}

function jumpToCartBox() {
  if (selectedMenuObj) {
    deselectMenuToInitial(false, false);
  }
  var cartEl = document.getElementById('cartBox');
  if (cartEl && cartEl.style.display !== 'none') {
    cartEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function openMenuCustomization(targetObj, isEditMode) {
  selectedMenuObj = targetObj;
  lastClosedMenuName = targetObj ? targetObj.name : "";
  if (!isEditMode) {
    editingCartIndex = -1;
  }
  updateEditModeUI();
  clearAllOptionSelections();
  updateFormQtyUnitLabel();

  setTopSectionsHidden(true);

  document.getElementById('menuSubOptions').style.display = 'block';
  renderCart();
  renderHistory();

  renderIngredientOptions(selectedMenuObj);
  renderNoodleOptions(selectedMenuObj);
  updateDynamicMenuPreview();

  var spicySec = document.getElementById('spicySection');
  if (selectedMenuObj.spicy) {
    spicySec.style.display = 'block';
  } else {
    spicySec.style.display = 'none';
  }

  var kapraoSec = document.getElementById('kapraoOptionSection');
  if (selectedMenuObj.isKaprao) {
    kapraoSec.style.display = 'block';
  } else {
    kapraoSec.style.display = 'none';
  }

  renderToppingOptions();
  syncMenuSpecificCard();
  updateTakeawayPackVisibility();

  var hasSize = selectedMenuObj.hasSize !== false;
  document.getElementById('sizeSection').style.display = hasSize ? 'block' : 'none';

  renderTakeawayOptions();

  window.scrollTo({ top: 0, behavior: 'auto' });
}

function selectMenu(name) {
  if (adminConfig.shopClosed) return;
  hideInlineNotice('menuBrowserNotice');
  var targetObj = findMenuByName(name);
  if (!targetObj) return;

  if (!isMenuAvailableToday(targetObj)) {
    return;
  }

  openMenuCustomization(targetObj, false);
}

function editCartItem(index, ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  var item = cartItems[index];
  if (!item) return;

  var targetObj = null;
  if (item.options && item.options.menuId) {
    for (var m = 0; m < MENU_LIST.length; m++) {
      if (MENU_LIST[m].id === item.options.menuId) {
        targetObj = MENU_LIST[m];
        break;
      }
    }
  }
  if (!targetObj) {
    targetObj = findMenuByName(item.baseMenu || item.menu);
  }
  if (!targetObj) {
    showInlineNotice('cartInlineNotice', 'ไม่พบข้อมูลเมนูนี้สำหรับแก้ไขจ้า', 'cartBox');
    return;
  }

  editingCartIndex = index;
  openMenuCustomization(targetObj, true);

  var opts = item.options || {};

  if (Array.isArray(opts.ingredientIds)) {
    for (var g = 0; g < opts.ingredientIds.length; g++) {
      var ingChk = document.querySelector('input[name="ingredientChoice"][value="' + opts.ingredientIds[g] + '"]');
      if (ingChk && !ingChk.disabled) ingChk.checked = true;
    }
    updateIngredientLockStates();
  }

  if (opts.noodleType) {
    var noodleRadio = document.querySelector('input[name="noodleType"][value="' + opts.noodleType + '"]');
    if (noodleRadio) noodleRadio.checked = true;
  }

  if (opts.spicy) {
    var spicyRadio = document.querySelector('input[name="spicy"][value="' + opts.spicy + '"]');
    if (spicyRadio) spicyRadio.checked = true;
  }

  if (Array.isArray(opts.kapraoVegs)) {
    for (var v = 0; v < opts.kapraoVegs.length; v++) {
      var vegChk = document.querySelector('input[name="kapraoVeg"][value="' + opts.kapraoVegs[v] + '"]');
      if (vegChk) vegChk.checked = true;
    }
  }

  if (Array.isArray(opts.addons)) {
    for (var a = 0; a < opts.addons.length; a++) {
      var addonChk = document.querySelector('input[name="addon"][value="' + opts.addons[a] + '"]');
      if (addonChk) addonChk.checked = true;
    }
  }

  var oType = opts.orderType || (item.menuLabel && item.menuLabel.indexOf("กลับบ้าน") !== -1 ? "กลับบ้าน" : "ทานที่ร้าน");
  var orderRadio = document.querySelector('input[name="orderType"][value="' + oType + '"]');
  if (orderRadio) {
    orderRadio.checked = true;
    updateTakeawayPackVisibility();
    renderTakeawayOptions();
  }

  if (opts.packType) {
    var packRadio = document.querySelector('input[name="takeawayPack"][value="' + opts.packType + '"]');
    if (packRadio) packRadio.checked = true;
  }

  if (opts.portionSize) {
    var sizeRadio = document.querySelector('input[name="portionSize"][value="' + opts.portionSize + '"]');
    if (sizeRadio) sizeRadio.checked = true;
  }

  if (Array.isArray(opts.takeawayExtras)) {
    for (var t = 0; t < opts.takeawayExtras.length; t++) {
      var tkChk = document.querySelector('input[name="takeawayExtra"][value="' + opts.takeawayExtras[t] + '"]');
      if (tkChk) tkChk.checked = true;
    }
  }

  document.getElementById('note').value = (item.note && item.note !== "-") ? item.note : "";
  currentQty = item.qty || 1;
  updateFormQtyUI();

  updateDynamicMenuPreview();
  renderCart();
}

function removeCartItem(index, ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  var keepScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  if (!cartItems[index]) return;
  if (editingCartIndex === index) {
    deselectMenuToInitial(false, false);
  } else if (editingCartIndex > index) {
    editingCartIndex -= 1;
  }
  cartItems.splice(index, 1);
  persistCart();
  renderMenuGrid();
  renderCart();
  window.scrollTo({ top: keepScrollY, behavior: 'auto' });
}

function clearAllCartItems(ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  var keepScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  cartItems = [];
  editingCartIndex = -1;
  persistCart();
  renderMenuGrid();
  renderCart();
  window.scrollTo({ top: keepScrollY, behavior: 'auto' });
}

function updateCartItemQty(index, delta, ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  if (!cartItems[index]) return;
  var keepScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;

  var currentItemQty = cartItems[index].qty || 1;
  var nextQty = currentItemQty + delta;

  if (nextQty < 1) {
    return;
  }

  cartItems[index].qty = nextQty;
  if (editingCartIndex === index && selectedMenuObj) {
    currentQty = nextQty;
    updateFormQtyUI();
  }

  persistCart();
  renderCart();
  renderMenuGrid();

  window.scrollTo({ top: keepScrollY, behavior: 'auto' });
  requestAnimationFrame(function() {
    window.scrollTo({ top: keepScrollY, behavior: 'auto' });
  });
}

function initApp() {
  loadAdminConfig();
  initPromoCarousel();
  loadCustomerState();

  loadPersistedCart();
  loadAllHistory();
  renderCart();
  renderHistory();

  renderMenuGrid();
  applyShopClosedUI();
  flushPendingOrders();

  syncAdminConfigFromServer();
  startAdminConfigPolling();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}

document.addEventListener("visibilitychange", function() {
  if (!document.hidden) {
    syncAdminConfigFromServer();
    renderMenuGrid();
    renderCart();
    renderHistory();
    if (!selectedMenuObj && !adminConfig.shopClosed) startPromoAutoPlay();
  } else {
    stopPromoAutoPlay();
  }
});

function resetFormInputs() {
  deselectMenuToInitial(false, true);
}

function buildDishCoreLabel(params) {
  var parts = [params.composedMenuName];
  if (params.noodleType && params.menuId !== "suki") {
    parts.push("(" + params.noodleType + ")");
  }
  if (params.kapraoVegs.length > 0) parts.push(params.kapraoVegs.join(" "));
  if (params.hasSpicy) parts.push(params.spicy);
  if (params.addons.length > 0) parts.push("+ " + params.addons.join(" + "));
  if (params.packType) parts.push("(" + params.packType + ")");
  if (params.hasSize) parts.push("(" + params.portionSize + ")");
  return parts.join(" ");
}

function buildOrderTypeSuffix(params) {
  var suffix = params.orderType || "";
  if (params.takeawayExtras && params.takeawayExtras.length > 0) {
    suffix += " (" + params.takeawayExtras.join(", ") + ")";
  }
  return suffix;
}

function buildMenuBaseLabel(params) {
  var core = buildDishCoreLabel(params);
  var suffix = buildOrderTypeSuffix(params);
  return core + " · " + suffix;
}

function buildDetailBaseLabel(params) {
  var detailParts = [params.orderType];
  if (params.packType) detailParts.push(params.packType);
  detailParts.push(params.portionSize);
  if (params.ingredientLabels.length > 0) detailParts.push(params.ingredientLabels.join(" + "));
  if (params.noodleType) detailParts.push(params.noodleType);
  if (params.kapraoVegs.length > 0) detailParts.push(params.kapraoVegs.join(", "));
  if (params.hasSpicy) detailParts.push(params.spicy);
  if (params.addons.length > 0) detailParts.push(params.addons.join(", "));
  if (params.takeawayExtras.length > 0) detailParts.push(params.takeawayExtras.join(", "));
  return detailParts.join(" | ");
}

function addToCart() {
  hideAllInlineNotices();
  if (!selectedMenuObj) {
    showInlineNotice('menuBrowserNotice', 'กรุณาเลือกเมนูอาหารก่อนจ้า', 'menuSectionAnchor');
    return;
  }

  if (!isMenuAvailableToday(selectedMenuObj)) {
    deselectMenuToInitial(true, true);
    return;
  }

  var visibleIngs = getVisibleIngredients(selectedMenuObj);
  var selectedIngs = getSelectedIngredientsList(selectedMenuObj);
  var mainSelectedIngs = selectedIngs.filter(function(x) { return !x.isExtraSide; });
  if (visibleIngs.length > 0 && selectedMenuObj.maxMix !== 0 && !selectedMenuObj.optionalIngredient) {
    if (mainSelectedIngs.length === 0) {
      showInlineNotice('ingredientInlineNotice', 'กรุณาเลือกวัตถุดิบก่อนจ้า', 'ingredientSection');
      return;
    }
  }

  var noodleType = "";
  if (selectedMenuObj.hasNoodle) {
    var noodleEl = document.querySelector('input[name="noodleType"]:checked');
    if (!noodleEl) {
      var promptLabel = selectedMenuObj.noodleTitle || "เลือกเส้น";
      showInlineNotice('noodleInlineNotice', 'กรุณา' + promptLabel + 'ก่อนจ้า', 'noodleTypeSection');
      return;
    }
    noodleType = noodleEl.value;
  }

  var hasSize = selectedMenuObj.hasSize !== false;
  var sizeEl = document.querySelector('input[name="portionSize"]:checked');
  if (hasSize && !sizeEl) {
    showInlineNotice('sizeInlineNotice', 'กรุณาเลือกขนาด (ธรรมดา / พิเศษ) ก่อนจ้า', 'sizeSection');
    return;
  }
  var portionSize = (hasSize && sizeEl) ? sizeEl.value : "ธรรมดา";

  var orderTypeEl = document.querySelector('input[name="orderType"]:checked');
  if (!orderTypeEl) {
    showInlineNotice('orderTypeInlineNotice', 'กรุณาเลือกรูปแบบการสั่ง\n(ทานที่ร้าน / กลับบ้าน) ก่อนจ้า', 'orderTypeSection');
    return;
  }
  var orderType = orderTypeEl.value;

  var packType = "";
  if (selectedMenuObj.canAsDish && orderType === "กลับบ้าน") {
    var packEl = document.querySelector('input[name="takeawayPack"]:checked');
    if (!packEl) {
      showInlineNotice('takeawayPackInlineNotice', 'กรุณาเลือก ใส่กล่องราดข้าว หรือ สั่งเป็นกับข้าว ก่อนจ้า', 'takeawayPackWrap');
      return;
    }
    packType = packEl.value;
  }

  var noteInputEl = document.getElementById('note');
  if (sanitizeProfanityInput(noteInputEl, 'noteInlineNotice', 'noteSection', 'หมายเหตุ')) {
    return;
  }

  var composedMenuName = computeComposedDishName(selectedMenuObj, selectedIngs);
  var imgCandidates = resolveStrictPreviewImageCandidates(selectedMenuObj, selectedIngs);
  var primaryImg = currentPreviewImgUrl || (imgCandidates.length > 0 ? imgCandidates[0] : selectedMenuObj.defaultImg);

  var kapraoVegs = [];
  if (selectedMenuObj.isKaprao) {
    var vegEls = document.querySelectorAll('input[name="kapraoVeg"]:checked');
    for (var v = 0; v < vegEls.length; v++) {
      kapraoVegs.push(vegEls[v].value);
    }
  }

  var hasSpicy = Boolean(selectedMenuObj.spicy);
  var spicyEl = document.querySelector('input[name="spicy"]:checked');
  var spicy = spicyEl ? spicyEl.value : "เผ็ดปกติ";

  var addonEls = document.querySelectorAll('input[name="addon"]:checked');
  var addons = [];
  for (var i = 0; i < addonEls.length; i++) {
    addons.push(addonEls[i].value);
  }

  var takeawayEls = document.querySelectorAll('input[name="takeawayExtra"]:checked');
  var takeawayExtras = [];
  for (var t = 0; t < takeawayEls.length; t++) {
    takeawayExtras.push(takeawayEls[t].value);
  }

  var itemParams = {
    menuId: selectedMenuObj.id,
    composedMenuName: composedMenuName,
    ingredientIds: selectedIngs.map(function(x) { return x.id; }),
    ingredientLabels: selectedIngs.map(function(x) { return x.label; }),
    noodleType: noodleType,
    kapraoVegs: kapraoVegs,
    hasSpicy: hasSpicy,
    spicy: spicy,
    addons: addons,
    packType: packType,
    hasSize: hasSize,
    portionSize: portionSize,
    orderType: orderType,
    takeawayExtras: takeawayExtras,
    previewImg: primaryImg
  };

  var dishCoreLabel = buildDishCoreLabel(itemParams);
  var orderTypeSuffix = buildOrderTypeSuffix(itemParams);
  var menuLabel = buildMenuBaseLabel(itemParams);
  var detailLabel = buildDetailBaseLabel(itemParams);
  var noteText = noteInputEl.value.trim() || "-";
  var itemSignature = menuLabel + "||" + noteText;

  var newItemObj = {
    signature: itemSignature,
    baseMenu: composedMenuName,
    dishCoreLabel: dishCoreLabel,
    orderTypeSuffix: orderTypeSuffix,
    cat: selectedMenuObj.cat,
    cook: selectedMenuObj.cook || "cook2",
    qty: currentQty,
    detail: detailLabel,
    menuLabel: menuLabel,
    menu: menuLabel,
    note: noteText,
    previewImg: primaryImg,
    options: itemParams
  };
  newItemObj.unitWord = getItemUnitWord(newItemObj);

  var wasEditing = editingCartIndex !== -1;

  if (wasEditing && cartItems[editingCartIndex]) {
    var duplicateIdx = -1;
    for (var d = 0; d < cartItems.length; d++) {
      if (d === editingCartIndex) continue;
      var dSig = cartItems[d].signature || ((cartItems[d].menuLabel || cartItems[d].menu) + "||" + cartItems[d].note);
      if (dSig === itemSignature) {
        duplicateIdx = d;
        break;
      }
    }

    if (duplicateIdx !== -1) {
      cartItems[duplicateIdx].qty = (cartItems[duplicateIdx].qty || 1) + currentQty;
      cartItems[duplicateIdx].previewImg = primaryImg;
      cartItems.splice(editingCartIndex, 1);
    } else {
      cartItems[editingCartIndex] = newItemObj;
    }
    editingCartIndex = -1;
    updateEditModeUI();
  } else {
    var existingIndex = -1;
    for (var c = 0; c < cartItems.length; c++) {
      var existingSig = cartItems[c].signature || ((cartItems[c].menuLabel || cartItems[c].menu) + "||" + cartItems[c].note);
      if (existingSig === itemSignature) {
        existingIndex = c;
        break;
      }
    }

    if (existingIndex !== -1) {
      cartItems[existingIndex].qty = (cartItems[existingIndex].qty || 1) + currentQty;
      cartItems[existingIndex].dishCoreLabel = dishCoreLabel;
      cartItems[existingIndex].orderTypeSuffix = orderTypeSuffix;
      cartItems[existingIndex].menuLabel = menuLabel;
      cartItems[existingIndex].menu = menuLabel;
      cartItems[existingIndex].detail = detailLabel;
      cartItems[existingIndex].signature = itemSignature;
      cartItems[existingIndex].previewImg = primaryImg;
      cartItems[existingIndex].options = itemParams;
      cartItems[existingIndex].unitWord = getItemUnitWord(cartItems[existingIndex]);
    } else {
      cartItems.push(newItemObj);
    }
  }

  persistCart();
  deselectMenuToInitial(true, false);
}

function getTotalItems(list) {
  var total = 0;
  for (var i = 0; i < list.length; i++) {
    total += (list[i].qty || 1);
  }
  return total;
}

function resolveCartItemImage(item) {
  if (item.previewImg) return item.previewImg;
  if (item.options && item.options.previewImg) return item.options.previewImg;
  var targetObj = null;
  if (item.options && item.options.menuId) {
    for (var m = 0; m < MENU_LIST.length; m++) {
      if (MENU_LIST[m].id === item.options.menuId) {
        targetObj = MENU_LIST[m];
        break;
      }
    }
  }
  if (!targetObj) {
    targetObj = findMenuByName(item.baseMenu || item.menu);
  }
  return targetObj ? targetObj.defaultImg : "";
}

function renderCart() {
  var cartBox = document.getElementById('cartBox');
  var floatingBtn = document.getElementById('floatingCartBtn');
  var floatingCountEl = document.getElementById('floatingCartCount');
  var clearCartBtn = document.getElementById('btnClearCart');
  var submitBtn = document.getElementById('submitBtn');
  var listEl = document.getElementById('cartList');

  if (!cartBox) return;

  if (adminConfig.shopClosed) {
    cartBox.style.display = 'none';
    if (floatingBtn) floatingBtn.style.display = 'none';
    return;
  }

  var totalItems = getTotalItems(cartItems);

  if (floatingBtn && floatingCountEl) {
    floatingCountEl.innerText = String(totalItems);
    floatingBtn.style.display = 'inline-flex';
  }

  if (selectedMenuObj) {
    cartBox.style.display = 'none';
    return;
  }

  cartBox.style.display = 'block';

  if (cartItems.length === 0) {
    document.getElementById('cartCount').innerText = "0";
    if (clearCartBtn) clearCartBtn.style.display = 'none';
    if (submitBtn) submitBtn.style.display = 'none';
    listEl.innerHTML =
      "<div class='cart-empty-state'>" +
        "<div>ยังไม่มีรายการอาหารในตะกร้าจ้า</div>" +
      "</div>";
    renderHistory();
    return;
  }

  document.getElementById('cartCount').innerText = totalItems;
  if (clearCartBtn) clearCartBtn.style.display = 'inline-block';
  if (submitBtn) {
    submitBtn.style.display = 'block';
    submitBtn.innerText = "ส่งออเดอร์เข้าครัว";
  }

  listEl.innerHTML = "";
  for (var i = 0; i < cartItems.length; i++) {
    var item = cartItems[i];
    var qtyNum = item.qty || 1;
    var unitWord = getItemUnitWord(item);
    var displayTitle = item.menuLabel || item.menu;
    var hasNote = item.note && item.note.trim() !== "" && item.note.trim() !== "-";
    var noteHTML = hasNote ? "<div class='cart-item-note'>หมายเหตุ: " + item.note + "</div>" : "";
    var minusDisabledAttr = qtyNum <= 1 ? " disabled" : "";
    var thumbSrc = resolveCartItemImage(item);
    var shortAlt = (item.baseMenu || displayTitle).replace(/'/g, "");

    var div = document.createElement('div');
    div.className = 'cart-item' + (editingCartIndex === i ? ' is-editing' : '');

    var thumbHTML = thumbSrc
      ? "<img src='" + thumbSrc + "' alt='" + shortAlt + "' onerror=\"this.parentNode.innerHTML='<span class=\\'cart-item-thumb-fallback\\'>" + shortAlt + "</span>'\">"
      : "<span class='cart-item-thumb-fallback'>" + shortAlt + "</span>";

    div.innerHTML =
      "<div class='cart-item-top'>" +
        "<div class='cart-item-thumb'>" + thumbHTML + "</div>" +
        "<div class='cart-item-info'>" +
          "<strong>" + (i + 1) + ". " + displayTitle + "</strong> <span class='qty-pill-badge'>" + qtyNum + " " + unitWord + "</span>" +
          noteHTML +
        "</div>" +
      "</div>" +
      "<div class='cart-item-footer'>" +
        "<div class='cart-item-actions'>" +
          "<button type='button' class='btn-edit-cart' onclick='editCartItem(" + i + ", event)'>แก้ไข</button>" +
          "<button type='button' class='btn-delete-cart' onclick='removeCartItem(" + i + ", event)'>ลบ</button>" +
        "</div>" +
        "<div class='cart-qty-controls'>" +
          "<button type='button' class='btn-cart-qty' onclick='updateCartItemQty(" + i + ", -1, event)' aria-label='ลดจำนวน'" + minusDisabledAttr + ">−</button>" +
          "<span class='cart-qty-num'>" + qtyNum + "</span>" +
          "<button type='button' class='btn-cart-qty plus' onclick='updateCartItemQty(" + i + ", 1, event)' aria-label='เพิ่มจำนวน'>+</button>" +
        "</div>" +
      "</div>";
    listEl.appendChild(div);
  }

  renderHistory();
}

function buildHistoryItemHTML(item, index) {
  var statusBadge = "";
  if (item.syncStatus === "sending") {
    statusBadge = "<span class='sync-status sending'>กำลังบันทึก...</span>";
  } else if (item.syncStatus === "error") {
    statusBadge = "<span class='sync-status error' onclick='retryFailedBatch(\"" + item.batchId + "\")'>ส่งไม่สำเร็จ · แตะลองใหม่</span>";
  } else {
    statusBadge = "<span class='sync-status done'>เข้าครัวแล้ว</span>";
  }

  var qtyNum = item.qty || 1;
  var unitWord = getItemUnitWord(item);
  var displayTitle = item.menuLabel || item.menu;
  var hasNote = item.note && item.note.trim() !== "" && item.note.trim() !== "-";
  var metaParts = [item.customer];
  if (hasNote) metaParts.push("หมายเหตุ: " + item.note);

  return "<strong>" + index + ". " + displayTitle + "</strong>" +
         "<span class='qty-pill-badge'>" + qtyNum + " " + unitWord + "</span>" +
         statusBadge +
         "<div class='history-meta'>" + metaParts.join(" | ") + " (" + item.time + ")</div>";
}

function renderHistory() {
  var drawer = document.getElementById('cartHistoryDrawer');
  var historyBox = document.getElementById('historyBox');
  var drawerLabel = document.getElementById('toggleCartHistoryLabel');
  var drawerArrow = document.getElementById('toggleCartHistoryArrow');

  if (!drawer || !historyBox) return;

  if (orderedItems.length === 0 || adminConfig.shopClosed) {
    drawer.style.display = 'none';
    historyBox.style.display = 'none';
    return;
  }

  drawer.style.display = 'block';
  var todayKey = getTodayDateKey();
  var todayItems = [];
  var pastItems = [];

  for (var i = 0; i < orderedItems.length; i++) {
    var itemDate = orderedItems[i].orderDate || todayKey;
    if (itemDate === todayKey) {
      todayItems.push(orderedItems[i]);
    } else {
      pastItems.push(orderedItems[i]);
    }
  }

  var todayTotal = getTotalItems(todayItems);
  var allTotal = getTotalItems(orderedItems);
  if (drawerLabel) {
    drawerLabel.innerText = "ประวัติที่ส่งเข้าครัวแล้ว (วันนี้ " + todayTotal + " · ทั้งหมด " + allTotal + ")";
  }
  if (drawerArrow) {
    drawerArrow.innerText = showCartHistory ? "▲" : "▼";
  }

  if (!showCartHistory) {
    historyBox.style.display = 'none';
    return;
  }

  historyBox.style.display = 'block';
  document.getElementById('orderCount').innerText = todayTotal;

  var listEl = document.getElementById('historyList');
  listEl.innerHTML = "";
  if (todayItems.length === 0) {
    var emptyToday = document.createElement('div');
    emptyToday.className = 'history-empty-today';
    emptyToday.innerText = 'วันนี้ยังไม่มีรายการที่ส่งเข้าครัวจ้า';
    listEl.appendChild(emptyToday);
  } else {
    for (var t = 0; t < todayItems.length; t++) {
      var div = document.createElement('div');
      div.className = 'history-item';
      div.innerHTML = buildHistoryItemHTML(todayItems[t], t + 1);
      listEl.appendChild(div);
    }
  }

  var toggleBtn = document.getElementById('togglePastHistoryBtn');
  var pastWrap = document.getElementById('pastHistoryWrap');

  if (pastItems.length === 0) {
    toggleBtn.style.display = 'none';
    pastWrap.style.display = 'none';
    pastWrap.innerHTML = "";
    return;
  }

  var pastDishCount = getTotalItems(pastItems);
  toggleBtn.style.display = 'block';
  toggleBtn.innerText = showPastHistory
    ? "ซ่อนประวัติวันก่อนหน้า (" + pastDishCount + " รายการ)"
    : "ดูประวัติที่เคยสั่งวันก่อนหน้า (" + pastDishCount + " รายการ)";

  if (!showPastHistory) {
    pastWrap.style.display = 'none';
    return;
  }

  var groupedByDate = {};
  var dateKeys = [];
  for (var p = pastItems.length - 1; p >= 0; p--) {
    var dKey = pastItems[p].orderDate || "ไม่ระบุวันที่";
    if (!groupedByDate[dKey]) {
      groupedByDate[dKey] = [];
      dateKeys.push(dKey);
    }
    groupedByDate[dKey].push(pastItems[p]);
  }

  pastWrap.innerHTML = "";
  for (var d = 0; d < dateKeys.length; d++) {
    var key = dateKeys[d];
    var header = document.createElement('div');
    header.className = 'past-date-header';
    header.innerText = "วันที่ " + formatThaiDateLabel(key);
    pastWrap.appendChild(header);

    var dayList = groupedByDate[key];
    for (var k = 0; k < dayList.length; k++) {
      var pDiv = document.createElement('div');
      pDiv.className = 'history-item past-item';
      pDiv.innerHTML = buildHistoryItemHTML(dayList[k], k + 1);
      pastWrap.appendChild(pDiv);
    }
  }
  pastWrap.style.display = 'block';
}

function getPendingQueue() {
  try {
    var raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function savePendingQueue(queue) {
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch (e) {}
}

function updateBatchSyncStatus(batchId, status) {
  var changed = false;
  for (var i = 0; i < orderedItems.length; i++) {
    if (orderedItems[i].batchId === batchId) {
      orderedItems[i].syncStatus = status;
      changed = true;
    }
  }
  if (changed) {
    persistAllHistory();
    renderHistory();
  }
}

function retryFailedBatch(batchId) {
  updateBatchSyncStatus(batchId, "sending");
  flushPendingOrders();
}

function sendPayloadWithTimeout(payload, timeoutMs) {
  var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  var timer = controller ? setTimeout(function() { controller.abort(); }, timeoutMs) : null;

  return fetch(SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    keepalive: true,
    signal: controller ? controller.signal : undefined
  })
  .then(function(res) {
    if (timer) clearTimeout(timer);
    return res.text();
  })
  .then(function(text) {
    var result = {};
    try { result = JSON.parse(text); } catch (e) {}
    if (result && result.status === "error") {
      throw new Error(result.message || "บันทึกไม่สำเร็จจ้า");
    }
    return result;
  })
  .catch(function(err) {
    if (timer) clearTimeout(timer);
    throw err;
  });
}

function flushPendingOrders() {
  if (isFlushingQueue) return;
  var queue = getPendingQueue();
  if (queue.length === 0) return;

  isFlushingQueue = true;
  var currentBatch = queue[0];
  updateBatchSyncStatus(currentBatch.batchId, "sending");

  sendPayloadWithTimeout({
    batchId: currentBatch.batchId,
    deviceId: currentBatch.deviceId || getOrCreateDeviceId(),
    orderDate: currentBatch.orderDate || getTodayDateKey(),
    customer: currentBatch.customer,
    telegramEnabled: (typeof currentBatch.telegramEnabled === "boolean") ? currentBatch.telegramEnabled : Boolean(adminConfig.telegramEnabled),
    items: currentBatch.items
  }, 25000)
  .then(function() {
    var latestQueue = getPendingQueue().filter(function(b) {
      return b.batchId !== currentBatch.batchId;
    });
    savePendingQueue(latestQueue);
    updateBatchSyncStatus(currentBatch.batchId, "done");
    isFlushingQueue = false;
    if (latestQueue.length > 0) {
      flushPendingOrders();
    }
  })
  .catch(function(err) {
    isFlushingQueue = false;
    currentBatch.attempts = (currentBatch.attempts || 0) + 1;
    var latestQueue = getPendingQueue();
    for (var i = 0; i < latestQueue.length; i++) {
      if (latestQueue[i].batchId === currentBatch.batchId) {
        latestQueue[i].attempts = currentBatch.attempts;
      }
    }
    savePendingQueue(latestQueue);

    if (currentBatch.attempts <= 2) {
      setTimeout(flushPendingOrders, 2000 * currentBatch.attempts);
    } else {
      updateBatchSyncStatus(currentBatch.batchId, "error");
      showThaiAlert("ส่งออเดอร์เข้าครัวไม่สำเร็จ (" + (err.name === "AbortError" ? "เชื่อมต่อช้าเกินกำหนด" : err.message) + ") กรุณาแตะลองใหม่ในประวัติรายการจ้า");
    }
  });
}

window.addEventListener("online", flushPendingOrders);

// ==================== ขั้นตอนยืนยันรายการก่อนส่งเข้าครัว ====================
function openConfirmOrderModal() {
  hideAllInlineNotices();
  if (adminConfig.shopClosed) {
    showThaiAlert((adminConfig.closedReason || "").trim() || DEFAULT_CLOSED_REASON);
    return;
  }

  if (cartItems.length === 0) {
    showInlineNotice('cartInlineNotice', 'กรุณาเพิ่มรายการอาหารลงตะกร้าก่อนส่งจ้า', 'cartBox');
    return;
  }

  var customer = getFinalCustomerLabel();
  if (!customer) {
    if (selectedMenuObj) {
      deselectMenuToInitial(false, false);
    }
    showInlineNotice('customerInlineNotice', 'กรุณาเลือกโต๊ะ หรือพิมพ์ชื่อผู้สั่งก่อนส่งออเดอร์จ้า', 'customerSection');
    return;
  }

  if (containsProfanity(customer)) {
    customCustomerName = "";
    var cInput = document.getElementById('customerNameInput');
    if (cInput) cInput.value = "";
    saveCustomerState();
    updateCustomerUI();
    if (selectedMenuObj) {
      deselectMenuToInitial(false, false);
    }
    showInlineNotice('customerInlineNotice', 'ไม่อนุญาตให้ใช้คำไม่สุภาพในชื่อผู้สั่งจ้า', 'customerSection');
    return;
  }

  var reviewStep = document.getElementById('confirmReviewStep');
  var successStep = document.getElementById('confirmSuccessStep');
  if (reviewStep) reviewStep.style.display = 'block';
  if (successStep) successStep.style.display = 'none';

  var totalItems = getTotalItems(cartItems);
  document.getElementById('confirmCustomerBadge').innerText = customer + " · รวม " + totalItems + " รายการ";

  var listEl = document.getElementById('confirmOrderList');
  listEl.innerHTML = "";
  for (var i = 0; i < cartItems.length; i++) {
    var item = cartItems[i];
    var qtyNum = item.qty || 1;
    var unitWord = getItemUnitWord(item);
    var hasNote = item.note && item.note.trim() !== "" && item.note.trim() !== "-";

    var coreTitle = item.dishCoreLabel || "";
    var orderTypeEnd = item.orderTypeSuffix || "";
    if (!coreTitle) {
      var fullStr = item.menuLabel || item.menu || "";
      var splitIdx = fullStr.lastIndexOf(" · ");
      if (splitIdx !== -1) {
        coreTitle = fullStr.substring(0, splitIdx);
        orderTypeEnd = fullStr.substring(splitIdx + 3);
      } else {
        coreTitle = fullStr;
      }
    }

    var row = document.createElement('div');
    row.className = 'confirm-order-row';
    row.innerHTML =
      "<strong>" + (i + 1) + ". " + coreTitle + "</strong> " +
      "<span class='qty-pill-badge'>" + qtyNum + " " + unitWord + "</span>" +
      (hasNote ? "<div class='confirm-order-note'>หมายเหตุ: " + item.note + "</div>" : "") +
      (orderTypeEnd ? " <span class='confirm-order-type-tag'>· " + orderTypeEnd + "</span>" : "");
    listEl.appendChild(row);
  }

  document.getElementById('confirmOrderModal').style.display = 'flex';
}

function closeConfirmOrderModal() {
  document.getElementById('confirmOrderModal').style.display = 'none';
  var reviewStep = document.getElementById('confirmReviewStep');
  var successStep = document.getElementById('confirmSuccessStep');
  if (reviewStep) reviewStep.style.display = 'block';
  if (successStep) successStep.style.display = 'none';
}

function confirmAndSubmitOrder() {
  if (adminConfig.shopClosed || cartItems.length === 0) return;
  var customer = getFinalCustomerLabel();
  if (!customer) return;

  var now = new Date();
  var timeStr = now.getHours().toString().padStart(2, '0') + ":" + now.getMinutes().toString().padStart(2, '0') + " น.";
  var todayKey = getTodayDateKey();
  var itemsToSend = cartItems.slice();
  var sentTotalItems = getTotalItems(itemsToSend);
  var batchId = "ord_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
  var isTelegramOn = Boolean(adminConfig.telegramEnabled);

  for (var i = 0; i < itemsToSend.length; i++) {
    var displayTitle = itemsToSend[i].menuLabel || itemsToSend[i].menu;
    var sig = itemsToSend[i].signature || (displayTitle + "||" + itemsToSend[i].note);
    var unitWord = getItemUnitWord(itemsToSend[i]);

    var existingHistIdx = -1;
    for (var h = 0; h < orderedItems.length; h++) {
      var hDate = orderedItems[h].orderDate || todayKey;
      var hSig = orderedItems[h].signature || ((orderedItems[h].menuLabel || orderedItems[h].menu) + "||" + orderedItems[h].note);
      if (hDate === todayKey && orderedItems[h].customer === customer && hSig === sig) {
        existingHistIdx = h;
        break;
      }
    }

    if (existingHistIdx !== -1) {
      orderedItems[existingHistIdx].qty = (orderedItems[existingHistIdx].qty || 1) + (itemsToSend[i].qty || 1);
      orderedItems[existingHistIdx].unitWord = unitWord;
      orderedItems[existingHistIdx].time = timeStr;
      orderedItems[existingHistIdx].batchId = batchId;
      orderedItems[existingHistIdx].syncStatus = "sending";
    } else {
      orderedItems.push({
        batchId: batchId,
        signature: sig,
        syncStatus: "sending",
        orderDate: todayKey,
        customer: customer,
        cat: itemsToSend[i].cat,
        options: itemsToSend[i].options,
        unitWord: unitWord,
        menuLabel: displayTitle,
        menu: displayTitle,
        qty: itemsToSend[i].qty || 1,
        note: itemsToSend[i].note,
        time: timeStr
      });
    }
  }

  if (typeof FIREBASE_DB_URL !== "undefined" && FIREBASE_DB_URL.indexOf("http") === 0) {
    fetch(FIREBASE_DB_URL + "/orders/" + batchId + ".json", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batchId: batchId,
        deviceId: getOrCreateDeviceId(),
        orderDate: todayKey,
        createdAt: Date.now(),
        time: timeStr,
        customer: customer,
        telegramEnabled: isTelegramOn,
        items: itemsToSend
      }),
      keepalive: true
    }).catch(function(err) { console.error(err); });
  }

  var queue = getPendingQueue();
  queue.push({
    batchId: batchId,
    deviceId: getOrCreateDeviceId(),
    orderDate: todayKey,
    customer: customer,
    telegramEnabled: isTelegramOn,
    items: itemsToSend,
    attempts: 0
  });
  savePendingQueue(queue);

  cartItems = [];
  editingCartIndex = -1;
  persistCart();
  persistAllHistory();

  resetFormInputs();
  renderCart();
  renderHistory();

  var reviewStep = document.getElementById('confirmReviewStep');
  var successStep = document.getElementById('confirmSuccessStep');
  var successMsg = document.getElementById('confirmSuccessMsg');
  if (successMsg) {
    successMsg.innerText = "ส่งออเดอร์ " + sentTotalItems + " รายการ เข้าครัวเรียบร้อยจ้า";
  }
  if (reviewStep) reviewStep.style.display = 'none';
  if (successStep) successStep.style.display = 'block';

  flushPendingOrders();
}

// ==================== ข้อ 1: เสียงเป็นเอกลักษณ์ตั้งแต่เข้าแอป ====================
var hasPlayedWelcomeSound = false;
var sharedAudioCtx = null;

function playYayTaemWelcomeChime() {
  if (hasPlayedWelcomeSound) return;
  try {
    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextClass();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume();
    }

    hasPlayedWelcomeSound = true;
    var now = sharedAudioCtx.currentTime;

    var notes = [
      { freq: 523.25, time: 0.00, dur: 0.22, vol: 0.16 }, // โด
      { freq: 659.25, time: 0.11, dur: 0.22, vol: 0.16 }, // มี
      { freq: 783.99, time: 0.22, dur: 0.24, vol: 0.18 }, // ซอล
      { freq: 1046.50, time: 0.34, dur: 0.45, vol: 0.20 } // โดสูง
    ];

    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      var osc = sharedAudioCtx.createOscillator();
      var gain = sharedAudioCtx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, now + n.time);

      gain.gain.setValueAtTime(0.0001, now + n.time);
      gain.gain.exponentialRampToValueAtTime(n.vol, now + n.time + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.time + n.dur);

      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);

      osc.start(now + n.time);
      osc.stop(now + n.time + n.dur + 0.03);
    }
  } catch (e) {}
}

['touchstart', 'pointerdown', 'click'].forEach(function(evtName) {
  document.addEventListener(evtName, function onFirstUserInteraction() {
    playYayTaemWelcomeChime();
    document.removeEventListener(evtName, onFirstUserInteraction);
  }, { passive: true, once: true });
});

// ==================== ล็อกพื้นหลังอัตโนมัติเมื่อเปิดป๊อปอัป (กันเลื่อนทะลุบน iOS/iPadOS) ====================
var lockedScrollY = 0;

function syncBodyScrollLock() {
  var modalIds = ['thaiModal', 'confirmOrderModal', 'adminLoginModal', 'adminPanelModal'];
  var hasOpenModal = false;

  for (var i = 0; i < modalIds.length; i++) {
    var el = document.getElementById(modalIds[i]);
    if (el && el.style.display === 'flex') {
      hasOpenModal = true;
      break;
    }
  }

  if (hasOpenModal) {
    if (!document.body.classList.contains('modal-open')) {
      lockedScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
      document.body.style.top = '-' + lockedScrollY + 'px';
      document.body.classList.add('modal-open');
    }
  } else {
    if (document.body.classList.contains('modal-open')) {
      document.body.classList.remove('modal-open');
      document.body.style.top = '';
      window.scrollTo(0, lockedScrollY);
    }
  }
}

['thaiModal', 'confirmOrderModal', 'adminLoginModal', 'adminPanelModal'].forEach(function(id) {
  var target = document.getElementById(id);
  if (!target || typeof MutationObserver === 'undefined') return;
  var observer = new MutationObserver(syncBodyScrollLock);
  observer.observe(target, { attributes: true, attributeFilter: ['style'] });
});