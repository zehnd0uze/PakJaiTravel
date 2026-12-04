/**
 * Places worth a stop on a Chiang Dao trip, for the trip planner.
 *
 * Kept deliberately light: names, one plain line about each, and a Google Maps
 * search. No opening hours, fees or coordinates are stored here, because those
 * change and a wrong pin is worse than none. Google Maps finds the place.
 */
export type PlaceCategory = 'nature' | 'temple' | 'village' | 'market';

export interface ChiangDaoPlace {
  id: string;
  category: PlaceCategory;
  name: { th: string; en: string };
  blurb: { th: string; en: string };
  /** what to search in Google Maps */
  mapsQuery: string;
  /** day of the week it happens (0 = Sunday), for weekly markets */
  onlyOnWeekday?: number;
}

export const CHIANG_DAO_PLACES: ChiangDaoPlace[] = [
  {
    id: 'chiang-dao-cave',
    category: 'temple',
    name: { th: 'ถ้ำเชียงดาว', en: 'Chiang Dao Cave' },
    blurb: {
      th: 'ถ้ำวัดที่เชิงดอยหลวง ส่วนลึกต้องเข้ากับไกด์ท้องถิ่นที่ถือตะเกียงนำทาง',
      en: 'Temple cave at the foot of Doi Luang. The deeper chambers are visited with a local guide and a lantern',
    },
    mapsQuery: 'Chiang Dao Cave',
  },
  {
    id: 'wat-tham-pha-plong',
    category: 'temple',
    name: { th: 'วัดถ้ำผาปล่อง', en: 'Wat Tham Pha Plong' },
    blurb: {
      th: 'วัดป่าเงียบสงบ เดินขึ้นบันไดหินยาว ด้านบนมองเห็นดอยหลวง',
      en: 'Quiet forest temple up a long stone staircase, with views of Doi Luang from the top',
    },
    mapsQuery: 'Wat Tham Pha Plong Chiang Dao',
  },
  {
    id: 'den-ya-khat',
    category: 'nature',
    name: { th: 'เด่นหญ้าขัด', en: 'Den Ya Khat' },
    blurb: {
      th: 'ลานหญ้าบนสันเขาและจุดกางเต็นท์ที่หันหน้าเข้าดอยหลวง ขึ้นชื่อเรื่องพระอาทิตย์ขึ้นและทะเลหมอก',
      en: 'Grassy ridge and campsite facing Doi Luang, known for sunrise and the sea of mist',
    },
    mapsQuery: 'Den Ya Khat Chiang Dao',
  },
  {
    id: 'doi-luang-summit',
    category: 'nature',
    name: { th: 'ยอดดอยหลวงเชียงดาว', en: 'Doi Luang Chiang Dao summit' },
    blurb: {
      th: 'เดินป่าค้างคืนกับไกด์ท้องถิ่นที่ขึ้นทะเบียน เส้นทางเปิดเฉพาะหน้าหนาว ควรเช็กก่อนวางแผน',
      en: 'Overnight trek with a registered local guide. The trail opens only in the cool season, so check before you plan',
    },
    mapsQuery: 'Doi Luang Chiang Dao',
  },
  {
    id: 'si-sangwan-waterfall',
    category: 'nature',
    name: { th: 'น้ำตกศรีสังวาลย์', en: 'Si Sangwan Waterfall' },
    blurb: {
      th: 'น้ำตกหินปูนในอุทยานแห่งชาติผาแดง ทางเหนือของตัวอำเภอ',
      en: 'Limestone falls in Pha Daeng National Park, north of town',
    },
    mapsQuery: 'Si Sangwan Waterfall Chiang Dao',
  },
  {
    id: 'ban-na-lao-mai',
    category: 'village',
    name: { th: 'บ้านนาเลาใหม่', en: 'Ban Na Lao Mai' },
    blurb: {
      th: 'หมู่บ้านโฮมสเตย์และคาเฟ่ที่เห็นวิวดอยหลวงเต็มตา',
      en: 'Village of homestays and cafés with front-row views of the mountain',
    },
    mapsQuery: 'Ban Na Lao Mai Chiang Dao',
  },
  {
    id: 'muang-kong',
    category: 'village',
    name: { th: 'เมืองคอง', en: 'Muang Kong' },
    blurb: {
      th: 'หมู่บ้านในหุบเขาริมน้ำ เดินทางด้วยถนนภูเขาคดเคี้ยว',
      en: 'Valley village by the river, reached on a winding mountain road',
    },
    mapsQuery: 'Muang Kong Chiang Dao',
  },
  {
    id: 'tuesday-market',
    category: 'market',
    name: { th: 'กาดนัดวันอังคาร', en: 'Tuesday morning market' },
    blurb: {
      th: 'ตลาดนัดประจำสัปดาห์ในตัวอำเภอ ชาวบ้านจากหมู่บ้านบนดอยนำผักผลไม้ งานฝีมือ และของกินมาขาย',
      en: 'Weekly market in town where hill-village growers sell produce, crafts and snacks',
    },
    mapsQuery: 'Chiang Dao Tuesday Market',
    onlyOnWeekday: 2,
  },
  {
    id: 'chiang-dao-town',
    category: 'market',
    name: { th: 'ตัวอำเภอเชียงดาว', en: 'Chiang Dao town' },
    blurb: {
      th: 'ร้านอาหารท้องถิ่นและบริการพื้นฐาน ทั้งปั๊มน้ำมัน ตู้ ATM และร้านขายยา',
      en: 'Local food and the basics: fuel, ATMs and pharmacies',
    },
    mapsQuery: 'Chiang Dao District Chiang Mai',
  },
];

export const PLACE_BY_ID = new Map(CHIANG_DAO_PLACES.map(p => [p.id, p]));
