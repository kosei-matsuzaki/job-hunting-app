// 定数: 状況・選考の種類・業界など

export const DEFAULT_REPO = "kosei-matsuzaki/job-hunting";

export const DATA_PATH = "data/companies.json";

export const DOC_GROUPS = [
  { dir: "profile", label: "ES・面接の素材" },
  { dir: "notes", label: "企業研究・ES下書き" },
];

export const EXTRA_DOCS = [{ path: "links.md", name: "就活サイト・対策" }];

// 設問の種類。name は ES の情報の行と正典のノードの「種類」。素材で正典のノードをこれで絞り込む
export const TOPICS = [
  { key: "gakuchika", name: "ガクチカ", ask: "学生時代に力を入れたこと・挑戦" },
  { key: "hardship", name: "困難・挫折", ask: "苦労した経験・困難をどう乗り越えたか" },
  { key: "pr", name: "自己PR", ask: "自己PR・強み・人柄" },
  { key: "team", name: "チーム", ask: "チームでの経験・リーダー経験" },
  { key: "research", name: "研究", ask: "研究内容・卒業研究・学んでいること" },
  { key: "motive", name: "志望動機", ask: "志望理由・なぜこの会社か・入社後にやりたいこと" },
  { key: "skill", name: "経験・スキル", ask: "インターン・開発経験・言語・制作物" },
  { key: "other", name: "その他", ask: "参加理由・興味のある技術・URL など" },
];

// 正典: ESの文章と事実の、ただ1つの共通資料。各社のESは情報の行の「元: K1」でノードにつながる
export const CANON_PATH = "profile/正典.md";

// 選考ルートごとの状況。「応募前 → 選考中 → 内定」と進み、途中で終わったら見送り・辞退・不合格。
// 選考中で、そのルートにこれからの予定がなければ「結果待ち」と表示する（予定から決まるので手では切り替えない）。
// 鍵は古い版と同じ plan・todo を使う（古い版の画面で開いても状況が崩れないように）
export const STATES = {
  plan: { label: "応募前", hint: "まだ応募していない。応募しないなら「見送り」に" },
  todo: { label: "選考中", hint: "応募した。通過したら段階を進める" },
  offer: { label: "内定", hint: "内定をもらった" },
  skip: { label: "見送り", hint: "応募しないと決めた" },
  declined: { label: "辞退", hint: "選考の途中や内定のあとに辞退した" },
  rejected: { label: "不合格", hint: "選考で不合格だった" },
};

// 以前の状況（気になる・応募予定・対応中・結果待ち など）の読み替え
export const OLD_STATES = { watch: "plan", before: "plan", waiting: "todo" };

export const STATE_GROUPS = [
  { label: "進んでいる", states: ["plan", "todo", "offer"] },
  { label: "終わった", states: ["skip", "declined", "rejected"] },
];

export const ENDED = new Set(["skip", "declined", "rejected"]);

export const STATE_RANK = { offer: 0, todo: 1, plan: 2, skip: 3, declined: 4, rejected: 5 };

// 企業一覧のタブは志望度で分ける（行きたい企業は、選考がなくても落ちても同じ場所に残す）。選考の状況は行のラベルで
// 企業として見送った企業は志望度のタブから外し、「見送り」のタブにまとめる
export const COMPANY_TABS = [
  { v: "p3", label: "第一志望群", test: (c) => !c.dropped && c.priority === 3 },
  { v: "p2", label: "受けたい", test: (c) => !c.dropped && c.priority === 2 },
  { v: "p1", label: "様子見", test: (c) => !c.dropped && c.priority === 1 },
  { v: "p0", label: "未設定", test: (c) => !c.dropped && !c.priority },
  { v: "dropped", label: "見送り", test: (c) => !!c.dropped },
];

// 志望の企業で選考がないとき、何日確認していなければ目立たせるか
export const CHECK_DAYS = 14;

export const KINDS = ["本選考", "インターン", "早期選考", "説明会・イベント"];

// 一覧で使う短い名前
export const KIND_SHORT = { 本選考: "本選考", インターン: "インターン", 早期選考: "早期", "説明会・イベント": "説明会" };

export const KIND_CLASS = { 本選考: "main", インターン: "intern", 早期選考: "early", "説明会・イベント": "info" };

export const OPEN_STATUSES = ["受付中", "受付前", "終了", "不明"];

export const INDUSTRIES = ["ゲーム", "IT・Web", "AI・R&D", "SIer・通信", "コンサル", "メーカー", "商社", "金融"];

export const IND_CLASS = { ゲーム: "game", "IT・Web": "web", "AI・R&D": "ai", "SIer・通信": "sier", コンサル: "consult", メーカー: "maker", 商社: "trade", 金融: "finance" };

export const SORTS = [
  { v: "deadline", label: "締切が近い順" },
  { v: "salary", label: "初任給が高い順" },
  { v: "priority", label: "志望度順" },
];

export const DEFAULT_FLOW = ["ES", "Webテスト", "一次面接", "最終面接"];

export const PRIORITY_LABEL = { 3: "第一志望群", 2: "受けたい", 1: "様子見" };

// ホームに予定を出す志望度の下限（受けたい以上）
export const HOME_PRIORITY = 2;

export const EVENT_KINDS = [
  { v: "deadline", label: "締切（ES・Webテスト・エントリーなど）" },
  { v: "event", label: "日程（面接・説明会・インターン当日など）" },
  { v: "result", label: "結果の連絡（この日までに来る予定）" },
];

// 選考の段階の色分け（予定の札・カレンダー）。段階の名前（分からなければ予定の題名）に、上から順に当てる。
// 朱は締切と内定の印なので、段階の色には使わない（内定だけ朱）
export const STAGES = [
  { k: "offer", label: "内定", re: /内定|内々定/ },
  { k: "final", label: "最終面接", re: /最終|役員/ },
  { k: "test", label: "テスト", re: /テスト|適性|SPI|試験|筆記|コーディング|検査/ },
  { k: "iv", label: "面接", re: /面接|面談|GD|グループディスカッション|インタビュー/ },
  { k: "doc", label: "ES・書類", re: /ES|書類|履歴書|課題|作品|提出/ },
  { k: "entry", label: "応募・登録", re: /エントリー|応募|申込|申し込み|登録|予約|アンケート|職種選択|基本情報|抽選/ },
  { k: "event", label: "説明会・参加", re: /説明会|セミナー|インターン|参加|1day|ハッカソン|イベント|仕事紹介|座談会/i },
];

export const WD = "日月火水木金土";

export const PAST_DAYS = 14;
