function buildVersionCodeFromDate(d) {
  var dateObj = d instanceof Date ? d : new Date();
  var m = (dateObj.getMonth() + 1).toString().padStart(2, "0");
  var day = dateObj.getDate().toString().padStart(2, "0");
  var hh = dateObj.getHours().toString().padStart(2, "0");
  var mm = dateObj.getMinutes().toString().padStart(2, "0");
  var checkChar = String.fromCharCode(65 + ((dateObj.getHours() + dateObj.getMinutes()) % 26));
  return "YT-" + m + day + "-" + hh + mm + "-" + checkChar;
}

var APP_VERSION = buildVersionCodeFromDate(new Date(2026, 11, 13, 0, 4, 0));
var SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzkvyDA_DmR77QLnwnXOC7-gEKd02AUkTiyqyTHqf3v7lS-rwPawmgYTsE-WQ8h77ygVQ/exec";
var FIREBASE_DB_URL = "https://yaitaem-default-rtdb.asia-southeast1.firebasedatabase.app";
var KITCHEN_SCREEN_URL = "https://horizonjg-code.github.io/yaitaem-test/kitchen.html";

var PROMO_BANNERS = [
  { src: "images/promo-banner-1.jpeg", targetMenu: "" },
  { src: "images/promo-banner-2.jpeg", targetMenu: "ก๋วยเตี๋ยวไก่ฉีกมะระ" },
  { src: "images/promo-banner-3.jpeg", targetMenu: "ผัดไทย" }
];

var QUEUE_STORAGE_KEY = "yaytaem_pending_orders_v1";
var DEVICE_ID_KEY = "yaytaem_device_id_v1";
var CUSTOMER_STATE_KEY = "yaytaem_customer_table_v1";
var ADMIN_CONFIG_KEY = "yaytaem_admin_config_v1";
var CART_STORAGE_KEY = "yaytaem_cart_items_v1";
var HISTORY_STORAGE_KEY = "yaytaem_order_history_v1";

var DEFAULT_NOODLES = ["เส้นหมี่ขาว", "เส้นเล็ก", "เส้นใหญ่", "บะหมี่เหลือง", "เส้นมาม่า", "วุ้นเส้น"];
var DEFAULT_CLOSED_REASON = "ขออภัยในความไม่สะดวก ร้านปิดรับออเดอร์ชั่วคราว";

var MASTER_INGREDIENTS = [
  { key: "moo", label: "หมูชิ้น", ingIds: ["moo"] },
  { key: "moosap", label: "หมูสับ", ingIds: ["moosap"] },
  { key: "mookrob", label: "หมูกรอบ", ingIds: ["mookrob"], menuIds: ["noodle-dry-mookrob"] },
  { key: "tab", label: "ตับ", ingIds: ["tab"] },
  { key: "kai", label: "ไก่", ingIds: ["kai"] },
  { key: "kaicheek", label: "ไก่ฉีก", isKaicheekToggle: true },
  { key: "neuasap", label: "เนื้อสับ", ingIds: ["neuasap"] },
  { key: "neuapuey", label: "เนื้อเปื่อย", ingIds: ["neuapuey"] },
  { key: "kung", label: "กุ้ง", ingIds: ["kung"] },
  { key: "muk", label: "ปลาหมึก", ingIds: ["muk"] },
  { key: "pladuk", label: "ปลาดุก", ingIds: ["pladuk"] },
  { key: "naem", label: "แหนม", ingIds: ["naem"] },
  { key: "kaiyeowma", label: "ไข่เยี่ยวม้า", ingIds: ["kaiyeowma"] },
  { key: "rice", label: "ข้าวเปล่า", ingIds: ["rice"], menuIds: ["rice"] }
];

var MENU_LIST = [
  // ================= หมวดข้าว / ตามสั่ง (แม่ครัว 2) =================
  {
    id: "kaprao",
    name: "ข้าวกะเพรา",
    cat: "rice",
    cook: "cook2",
    isKaprao: true,
    hasNoodle: false,
    canAsDish: true,
    toppingType: "rice_egg",
    condimentType: "rice",
    spicy: true,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "kaprao",
    defaultImg: "images/kaprao-moosap.jpeg",
    ingredients: [
      { id: "moosap", label: "หมูสับ", group: "kaprao_egg_pair", img: "images/kaprao-moosap.jpeg" },
      { id: "moo", label: "หมูชิ้น", img: "images/kaprao-moo.jpeg" },
      { id: "mookrob", label: "หมูกรอบ", img: "images/kaprao-mookrob.jpeg" },
      { id: "tab", label: "ตับ", img: "images/kaprao-tab.jpeg" },
      { id: "kai", label: "ไก่", img: "images/kaprao-kai.jpeg" },
      { id: "neuasap", label: "เนื้อสับ", img: "images/kaprao-neuasap.jpeg" },
      { id: "neuapuey", label: "เนื้อเปื่อย", hideWhenKaicheekActive: true, img: "images/kaprao-neuapuey.jpeg" },
      { id: "kung", label: "กุ้ง", group: "seafood", img: "images/kaprao-kung.jpeg" },
      { id: "muk", label: "ปลาหมึก", group: "seafood", img: "images/kaprao-muk.jpeg" },
      { id: "pladuk", label: "ปลาดุก", img: "images/kaprao-pladuk.jpeg" },
      {
        id: "kaiyeowma",
        label: "ไข่เยี่ยวม้า",
        group: "kaprao_egg_pair",
        requires: "moosap",
        img: "images/kaprao-moosap-kaiyeowma.jpeg"
      },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/kaprao-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moosap", "kung", "muk"], img: "images/kaprao-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["moosap", "kaiyeowma"], label: "ข้าวกะเพราหมูสับไข่เยี่ยวม้า", img: "images/kaprao-moosap-kaiyeowma.jpeg" },
      { ids: ["kung", "muk"], label: "ข้าวกะเพราทะเล", img: "images/kaprao-talay.jpeg" }
    ]
  },
  {
    id: "prikgaeng",
    name: "ข้าวผัดพริกแกง",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: true,
    toppingType: "rice_egg",
    condimentType: "rice",
    spicy: true,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "prikgaeng",
    defaultImg: "images/prikgaeng-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมูชิ้น", group: "pork", img: "images/prikgaeng-moo.jpeg" },
      { id: "mookrob", label: "หมูกรอบ", img: "images/prikgaeng-mookrob.jpeg" },
      { id: "tab", label: "ตับ", group: "pork", img: "images/prikgaeng-tab.jpeg" },
      { id: "kai", label: "ไก่", img: "images/prikgaeng-kai.jpeg" },
      { id: "kung", label: "กุ้ง", group: "seafood", img: "images/prikgaeng-kung.jpeg" },
      { id: "muk", label: "ปลาหมึก", group: "seafood", img: "images/prikgaeng-muk.jpeg" },
      { id: "pladuk", label: "ปลาดุก", img: "images/prikgaeng-pladuk.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/prikgaeng-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung", "muk"], img: "images/prikgaeng-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["kung", "muk"], label: "ข้าวผัดพริกแกงทะเล", img: "images/prikgaeng-talay.jpeg" }
    ]
  },
  {
    id: "prikpao",
    name: "ข้าวผัดพริกเผา",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: true,
    toppingType: "rice_egg",
    condimentType: "rice",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "prikpao",
    defaultImg: "images/prikpao-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมูชิ้น", group: "pork", img: "images/prikpao-moo.jpeg" },
      { id: "mookrob", label: "หมูกรอบ", img: "images/prikpao-mookrob.jpeg" },
      { id: "kai", label: "ไก่", img: "images/prikpao-kai.jpeg" },
      { id: "kung", label: "กุ้ง", group: "seafood", img: "images/prikpao-kung.jpeg" },
      { id: "muk", label: "ปลาหมึก", group: "seafood", img: "images/prikpao-muk.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/prikpao-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung", "muk"], img: "images/prikpao-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["kung", "muk"], label: "ข้าวผัดพริกเผาทะเล", img: "images/prikpao-talay.jpeg" }
    ]
  },
  {
    id: "khaopad",
    name: "ข้าวผัด",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: false,
    toppingType: "rice_egg",
    condimentType: "rice",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "khaopad",
    defaultImg: "images/khaopad-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมู", img: "images/khaopad-moo.jpeg" },
      { id: "kai", label: "ไก่", img: "images/khaopad-kai.jpeg" },
      { id: "kung", label: "กุ้ง", group: "seafood", img: "images/khaopad-kung.jpeg" },
      { id: "muk", label: "ปลาหมึก", group: "seafood", img: "images/khaopad-muk.jpeg" },
      { id: "naem", label: "แหนม", img: "images/khaopad-naem.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/khaopad-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung", "muk"], img: "images/khaopad-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["kung", "muk"], label: "ข้าวผัดทะเล", img: "images/khaopad-talay.jpeg" }
    ]
  },
  {
    id: "garlic",
    name: "ข้าวทอดกระเทียม",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: true,
    toppingType: "rice_egg",
    condimentType: "rice",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "khao_garlic",
    imgPrefix: "garlic",
    defaultImg: "images/garlic-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมู", group: "pork", img: "images/garlic-moo.jpeg" },
      { id: "mookrob", label: "หมูกรอบ", img: "images/garlic-mookrob.jpeg" },
      { id: "tab", label: "ตับ", group: "pork", img: "images/garlic-tab.jpeg" },
      { id: "kai", label: "ไก่", img: "images/garlic-kai.jpeg" },
      { id: "kung", label: "กุ้ง", group: "seafood", img: "images/garlic-kung.jpeg" },
      { id: "muk", label: "หมึก", group: "seafood", img: "images/garlic-muk.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/garlic-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung", "muk"], img: "images/garlic-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["kung", "muk"], label: "ข้าวทะเลทอดกระเทียม", img: "images/garlic-talay.jpeg" }
    ]
  },
  {
    id: "kana",
    name: "ข้าวผัดคะน้า",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: true,
    toppingType: "rice_egg",
    condimentType: "rice",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "kana",
    defaultImg: "images/kana-mookrob.jpeg",
    ingredients: [
      { id: "mookrob", label: "หมูกรอบ", img: "images/kana-mookrob.jpeg" },
      { id: "moo", label: "หมูชิ้น", img: "images/kana-moo.jpeg" },
      { id: "kai", label: "ไก่", img: "images/kana-kai.jpeg" },
      { id: "kung", label: "กุ้ง", img: "images/kana-kung.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung"], img: "images/kana-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung"], img: "images/kana-ruammit.jpeg" }
    ]
  },
  {
    id: "omelet",
    name: "ข้าวไข่เจียว",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: true,
    toppingType: "none",
    condimentType: "rice",
    spicy: false,
    hasSize: true,
    maxMix: 0,
    defaultImg: "images/omelet-moo.jpeg"
  },
  {
    id: "padseeew",
    name: "ผัดซีอิ๊ว",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: true,
    noodleOptions: ["เส้นหมี่ขาว", "เส้นใหญ่"],
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "padseeew",
    defaultImg: "images/padseeew-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมู", group: "mix_all", img: "images/padseeew-moo.jpeg" },
      { id: "kai", label: "ไก่", img: "images/padseeew-kai.jpeg" },
      { id: "kung", label: "กุ้ง", group: "mix_all", img: "images/padseeew-kung.jpeg" },
      { id: "muk", label: "ปลาหมึก", group: "mix_all", img: "images/padseeew-muk.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/padseeew-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung", "muk"], img: "images/padseeew-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["kung", "muk"], label: "ผัดซีอิ๊วทะเล", img: "images/padseeew-talay.jpeg" },
      { ids: ["moo", "kung"], label: "ผัดซีอิ๊วรวมมิตร", img: "images/padseeew-ruammit.jpeg" },
      { ids: ["moo", "muk"], label: "ผัดซีอิ๊วรวมมิตร", img: "images/padseeew-ruammit.jpeg" }
    ]
  },
  {
    id: "radna",
    name: "ราดหน้า",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: true,
    noodleOptions: ["เส้นหมี่ขาว", "เส้นใหญ่", "หมี่กรอบ"],
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "radna",
    defaultImg: "images/radna-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมู", group: "mix_all", img: "images/radna-moo.jpeg" },
      { id: "kung", label: "กุ้ง", group: "mix_all", img: "images/radna-kung.jpeg" },
      { id: "muk", label: "ปลาหมึก", group: "mix_all", img: "images/radna-muk.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/radna-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung", "muk"], img: "images/radna-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["kung", "muk"], label: "ราดหน้าทะเล", img: "images/radna-talay.jpeg" },
      { ids: ["moo", "kung"], label: "ราดหน้ารวมมิตร", img: "images/radna-ruammit.jpeg" },
      { ids: ["moo", "muk"], label: "ราดหน้ารวมมิตร", img: "images/radna-ruammit.jpeg" }
    ]
  },
  {
    id: "padthai",
    name: "ผัดไทย",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: false,
    toppingType: "none",
    condimentType: "skip",
    spicy: false,
    hasSize: true,
    maxMix: 1,
    namePattern: "prefix",
    imgPrefix: "padthai",
    defaultImg: "images/padthai-kung.jpeg",
    ingredients: [
      { id: "kung", label: "กุ้งสด", img: "images/padthai-kung.jpeg" },
      { id: "mookrob", label: "หมูกรอบ", img: "images/padthai-mookrob.jpeg" }
    ]
  },
  {
    id: "suki",
    name: "สุกี้",
    cat: "rice",
    cook: "cook2",
    isKaprao: false,
    hasNoodle: true,
    noodleTitle: "เลือกรูปแบบ",
    noodleOptions: ["สุกี้แห้ง", "สุกี้น้ำ"],
    canAsDish: false,
    toppingType: "none",
    condimentType: "skip",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "suki",
    imgPrefix: "suki",
    defaultImg: "images/suki-dry-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมู", group: "mix_all", img: "images/suki-dry-moo.jpeg" },
      { id: "kung", label: "กุ้ง", group: "mix_all", img: "images/suki-dry-kung.jpeg" },
      { id: "muk", label: "ปลาหมึก", group: "mix_all", img: "images/suki-dry-muk.jpeg" },
      { id: "talay", label: "ทะเล", singleSelect: true, includes: ["kung", "muk"], img: "images/suki-dry-talay.jpeg" },
      { id: "ruammit", label: "รวมมิตร", singleSelect: true, includes: ["moo", "kung", "muk"], img: "images/suki-dry-ruammit.jpeg" }
    ],
    specialCombos: [
      { ids: ["kung", "muk"], label: "{BASE}ทะเล", img: "images/suki-dry-talay.jpeg" },
      { ids: ["moo", "kung"], label: "{BASE}รวมมิตร", img: "images/suki-dry-ruammit.jpeg" },
      { ids: ["moo", "muk"], label: "{BASE}รวมมิตร", img: "images/suki-dry-ruammit.jpeg" }
    ]
  },

  // ================= หมวดก๋วยเตี๋ยว (แม่ครัว 1) =================
  {
    id: "noodle-kaicheek",
    name: "ก๋วยเตี๋ยวไก่ฉีกมะระ",
    cat: "noodle",
    cook: "cook1",
    allowedDays: [1, 2],
    dayTagLabel: "เมนูพิเศษ",
    activeDayBadge: "เมนูพิเศษ",
    isKaprao: false,
    hasNoodle: true,
    noodleOptions: DEFAULT_NOODLES,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 0,
    defaultImg: "images/noodle-kaicheek-mara.jpeg"
  },
  {
    id: "noodle-tomyum",
    name: "ก๋วยเตี๋ยวต้มยำหมู",
    cat: "noodle",
    cook: "cook1",
    isKaprao: false,
    hasNoodle: true,
    noodleOptions: DEFAULT_NOODLES,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: true,
    hasSize: true,
    maxMix: 0,
    defaultImg: "images/noodle-tomyum-moo.jpeg"
  },
  {
    id: "noodle-pork",
    name: "ก๋วยเตี๋ยวหมู",
    cat: "noodle",
    cook: "cook1",
    isKaprao: false,
    hasNoodle: true,
    noodleOptions: DEFAULT_NOODLES,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 1,
    ingredientTitle: 'เลือกน้ำซุป <span class="sub-hint">(กรุณาเลือก)</span>',
    namePattern: "full_label",
    defaultImg: "images/noodle-clear-moo.jpeg",
    ingredients: [
      { id: "clear", label: "น้ำใส", fullLabel: "ก๋วยเตี๋ยวหมูน้ำใส", img: "images/noodle-clear-moo.jpeg" },
      { id: "namtok", label: "น้ำตก", fullLabel: "ก๋วยเตี๋ยวหมูน้ำตก", img: "images/noodle-namtok-moo.jpeg" }
    ]
  },
  {
    id: "noodle-yentafo",
    name: "ก๋วยเตี๋ยวเย็นตาโฟ",
    cat: "noodle",
    cook: "cook1",
    isKaprao: false,
    hasNoodle: true,
    noodleOptions: DEFAULT_NOODLES,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 0,
    defaultImg: "images/noodle-yentafo.jpeg"
  },
  {
    id: "wonton",
    name: "เกี๊ยวหมู",
    cat: "noodle",
    cook: "cook1",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 1,
    ingredientTitle: "เลือกรูปแบบ",
    namePattern: "full_label",
    imgPrefix: "wonton",
    defaultImg: "images/wonton-soup-moo.jpeg",
    ingredients: [
      { id: "soup", label: "เกี๊ยวน้ำหมู", fullLabel: "เกี๊ยวน้ำหมู", img: "images/wonton-soup-moo.jpeg" },
      { id: "dry", label: "เกี๊ยวแห้งหมู", fullLabel: "เกี๊ยวแห้งหมู", img: "images/wonton-dry-moo.jpeg" }
    ]
  },
  {
    id: "noodle-dry-mookrob",
    name: "บะหมี่แห้งหมูกรอบ",
    cat: "noodle",
    cook: "cook1",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 0,
    defaultImg: "images/noodle-dry-mookrob.jpeg"
  },
  {
    id: "kaolao",
    name: "เกาเหลา",
    cat: "noodle",
    cook: "cook1",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 2,
    namePattern: "prefix",
    imgPrefix: "kaolao",
    defaultImg: "images/kaolao-moo.jpeg",
    ingredients: [
      { id: "moo", label: "หมู", group: "kaolao_main", img: "images/kaolao-moo.jpeg" },
      { id: "neuasod", label: "เนื้อสด", group: "beef", hideWhenKaicheekActive: true, img: "images/kaolao-neuasod.jpeg" },
      { id: "neuapuey", label: "เนื้อเปื่อย", group: "beef", hideWhenKaicheekActive: true, img: "images/kaolao-neuapuey.jpeg" },
      { id: "rice", label: "ข้าวเปล่า", chipLabel: "+ ข้าวเปล่า", isExtraSide: true, compatibleGroups: ["kaolao_main", "beef"], img: "images/kaolao-moo.jpeg" }
    ],
    specialCombos: [
      { ids: ["neuasod", "neuapuey"], label: "เกาเหลาเนื้อสด + เนื้อเปื่อย", img: "images/kaolao-neua-mix.jpeg" }
    ]
  },
  {
    id: "tom-luad-moo",
    name: "ต้มเลือดหมู",
    cat: "noodle",
    cook: "cook1",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: false,
    toppingType: "none",
    condimentType: "noodle_only",
    spicy: false,
    hasSize: true,
    maxMix: 1,
    optionalIngredient: true,
    ingredientTitle: "เพิ่มข้าวเปล่า (ไม่บังคับ)",
    namePattern: "prefix",
    defaultImg: "images/tom-luad-moo.jpeg",
    ingredients: [
      { id: "rice", label: "ข้าวเปล่า", chipLabel: "+ ข้าวเปล่า", isExtraSide: true, img: "images/tom-luad-moo.jpeg" }
    ]
  },
  {
    id: "rice",
    name: "ข้าวเปล่า",
    cat: "noodle",
    cats: ["rice", "noodle"],
    cook: "cook1",
    isKaprao: false,
    hasNoodle: false,
    canAsDish: false,
    toppingType: "none",
    condimentType: "skip",
    spicy: false,
    hasSize: false,
    maxMix: 0,
    defaultImg: "images/rice.jpeg"
  }
];

// คำกรองไม่สุภาพ
var PROFANITY_WORDS = [
  "ควย", "เหี้ย", "สัส", "สัตว์", "เย็ด", "หี", "แตด", "กระหรี่", "กะหรี่",
  "ตอแหล", "ส้นตีน", "ระยำ", "จัญไร", "ชิบหาย", "ไอ้สัตว์", "ไอ้เหี้ย", "ไอ้ควย",
  "ควาย", "ควายเอ้ย", "ไอ้ควาย", "สถุน", "กวนตีน", "ตีน", "หน้าด้าน", "หน้าตัวเมีย",
  "ขี้ข้า", "ขี้คุก", "สารเลว", "ชั่ว", "เลว", "เปรต", "นรก", "ห่า", "ฟาย",
  "อีตัว", "อีแก่", "อีบ้า", "อีเพี้ยน", "อีดอก", "ดอกทอง", "ตอปิโด", "ถ่อย",
  "เห็บ", "หมัด", "ปลิง", "หมา", "หมาหมู่", "ไอ้หมา", "อีหมา", "ขี้หมา",
  "ค ว ย", "ค.ว.ย", "ควยย", "เหีย", "เหี้ยย", "หยัง", "สัสส", "สัด",
  "เยด", "เย็ดด", "หีี", "แตดด", "ตอแหง", "ส้นตรีน", "ตรีน", "ชิบผาย", "ฉิบหาย",
  "จังไร", "กวนตรีน", "ฟวย", "พ่อง", "แม่มึง", "พ่อมึง", "มึง", "กู",
  "fuck", "fucking", "fucker", "fck", "fuk", "shit", "bullshit", "bitch",
  "asshole", "ass", "dick", "cock", "pussy", "whore", "slut", "bastard", "idiot", "stupid"
];