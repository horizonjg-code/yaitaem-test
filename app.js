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

// ==================== ปุ่มทดสอบสุ่มส่งออเดอร์ 4-5 บิล (ทั้งข้าวและก๋วยเตี๋ยว, สุ่มชื่อคน, จำนวน 1-5) ====================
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
    "โต๊ะ 1", "โต๊ะ 2", "โต๊ะ 3", "โต๊ะ 4", "โต๊ะ 5", "โต๊ะ 6",
    "คุณสมชาย", "คุณนิด", "พี่แอน", "น้องมิ้นท์", "ลุงศักดิ์", "ป้าพร", "คุณบอส", "คุณกิ๊ฟ", "พี่เอก"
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

  var sampleNotes = ["-", "-", "-", "ไม่ใส่ผัก", "เผ็ดน้อย", "แยกน้ำ", "ไม่ใส่กระเทียมเจียว"];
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
    var note = sampleNotes[Math.floor(Math.random() * sampleNotes.length)];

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
      note: note,
      done: false,
      options: params
    };
    itemObj.unitWord = getItemUnitWord(itemObj);
    return itemObj;
  }

  var orderCount = Math.floor(Math.random() * 2) + 4;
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
    var rMenu = riceMenus[Math.floor(Math.random() * riceMenus.length)];
    var nMenu = noodleMenus[Math.floor(Math.random() * noodleMenus.length)];

    if (o % 2 === 0) {
      if (rMenu) billItems.push(buildRandomTestDish(rMenu));
      if (nMenu) billItems.push(buildRandomTestDish(nMenu));
    } else {
      if (nMenu) billItems.push(buildRandomTestDish(nMenu));
      if (rMenu && Math.random() > 0.35) billItems.push(buildRandomTestDish(rMenu));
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
        fbEl.innerText = "✓ ส่งออเดอร์ทดสอบ " + orderCount + " บิล (ข้าว + ก๋วยเตี๋ยว) เข้าจอครัวเรียบร้อยแล้ว!";
      }
    })
    .catch(function() {
      if (fbEl) {
        fbEl.innerText = "ส่งออเดอร์ทดสอบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง";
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

function clearAdminPassError() {
  var input = document.getElementById('adminPasswordInput');
  var errEl = document.getElementById('adminPassErrorMsg');
  if (input) input.classList.remove('input-error');
  if (errEl) errEl.style.display = 'none';
}

function openAdminLoginModal() {
  var modal = document.getElementById('adminLoginModal');
  var input = document.getElementById('adminPasswordInput');
  input.value = "";
  clearAdminPassError();
  modal.style.display = 'flex';
  setTimeout(function() {
    input.focus();
  }, 50);
}

function closeAdminLoginModal() {
  clearAdminPassError();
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
    var grpTitle = document.createElement('div');
    grpTitle.className = 'admin-sub-group-title';
    grpTitle.innerText = grp.title + " (" + grp.items.length + " เมนู)";
    container.appendChild(grpTitle);

    var gridWrap = document.createElement('div');
    gridWrap.className = 'admin-menu-grid-wrap';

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

// เลือกทั้งหมด / ล้าง สำหรับ "รายการเมนูทั้งหมด"
function selectAllAdminMenus() {
  var defaultKaicheekToday = getDefaultKaicheekTodayFlag();
  draftAdminState.kaicheekOverride = null;

  var kaicheekIngChk = document.querySelector('#adminIngredientGroupContainer input[data-is-kaicheek="1"]');
  if (kaicheekIngChk) {
    kaicheekIngChk.checked = defaultKaicheekToday;
  }

  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
  for (var m = 0; m < menuChecks.length; m++) {
    menuChecks[m].removeAttribute('data-auto-closed');
    if (menuChecks[m].getAttribute('data-menu-id') === "noodle-kaicheek") {
      menuChecks[m].checked = defaultKaicheekToday;
    } else {
      menuChecks[m].checked = true;
    }
  }

  updateAdminKaicheekVisibilityInModal(defaultKaicheekToday);
  markAdminSettingsDirty();
}

function clearAllAdminMenus() {
  var menuChecks = document.querySelectorAll('#adminMenuListContainer input[type="checkbox"]');
  for (var j = 0; j < menuChecks.length; j++) {
    menuChecks[j].checked = false;
  }

  var kaicheekIngChk = document.querySelector('#adminIngredientGroupContainer input[data-is-kaicheek="1"]');
  if (kaicheekIngChk) {
    kaicheekIngChk.checked = false;
  }

  draftAdminState.kaicheekOverride = false;
  updateAdminKaicheekVisibilityInModal(false);
  markAdminSettingsDirty();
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

function clearCustomerName() {
  customCustomerName = "";
  var inputEl = document.getElementById('customerNameInput');
  if (inputEl) inputEl.value = "";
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