export type CategoryId =
  | "silly"
  | "challenge"
  | "quick-play"
  | "chill"
  | "experimental"
  | "kid-ideas";

export type DeviceType = "pc" | "tablet" | "mobile";

export interface CategoryDefinition {
  id: "all" | CategoryId;
  labelEn: string;
  labelJa: string;
  accentColor: string;
}

/**
 * ブランド名・ロゴ・コピー・機能フラグを一元管理する設定ファイル。
 * 正式なブランド名が決定した際は、ここを変更するだけでサイト全体に反映されます。
 */
export const siteConfig = {
  brand: {
    name: "NOEL",
    nameJa: "ノエルのゲーム倉庫",
    subLabel: "INDIE PLAYGROUND",
    monogram: "N",
    taglineEn: "Seriously unserious.",
    taglineJa: "くだらないことを、本気で遊ぶ。",
    descriptionJa:
      "子どもの自由な発想と大人の制作力から生まれる、ちょっと変わったブラウザゲームの遊び場。登録不要・無料で今すぐ遊べます。",
    descriptionEn:
      "A small indie browser game playground where wild ideas meet serious craft. Play instantly—no install, no sign-up.",
  },
  features: {
    showAds: false,
    showCounters: true,
  },
  initialStats: {
    total: 1240,
    games: {
      "pantsman": 312,
      "cat-vs-alien-mice": 243,
      "takoyaki-gunkann": 215,
      "salada-da": 186,
      "sara-flappy-angel": 178,
      "niksen-forest": 64,
      "shinobineko": 58,
      "koneko-daibouken": 42,
    } as Record<string, number>,
  },
  categories: [
    { id: "all", labelEn: "ALL", labelJa: "すべて", accentColor: "#242424" },
    { id: "silly", labelEn: "SILLY", labelJa: "アホゲー", accentColor: "#FF805D" },
    { id: "challenge", labelEn: "CHALLENGE", labelJa: "チャレンジ", accentColor: "#5271FF" },
    { id: "quick-play", labelEn: "QUICK PLAY", labelJa: "ひまつぶし", accentColor: "#FFD84D" },
    { id: "chill", labelEn: "CHILL", labelJa: "まったり", accentColor: "#A8DDA8" },
    { id: "experimental", labelEn: "EXPERIMENTAL", labelJa: "じっけん", accentColor: "#5271FF" },
    { id: "kid-ideas", labelEn: "KID IDEAS", labelJa: "キッズ発案", accentColor: "#FF805D" },
  ] as CategoryDefinition[],
  nav: [
    { href: "/", labelEn: "HOME", labelJa: "HOME" },
    { href: "/#games", labelEn: "GAMES", labelJa: "GAMES" },
    { href: "/#about", labelEn: "ABOUT", labelJa: "ABOUT" },
  ],
  footerLinks: [
    { href: "/terms", labelJa: "利用規約", labelEn: "Terms" },
    { href: "/privacy", labelJa: "プライバシーポリシー", labelEn: "Privacy" },
    { href: "/contact", labelJa: "お問い合わせ", labelEn: "Contact" },
  ],
} as const;

export const VALID_CATEGORY_IDS: CategoryId[] = [
  "silly",
  "challenge",
  "quick-play",
  "chill",
  "experimental",
  "kid-ideas",
];

export const VALID_DEVICES: DeviceType[] = ["pc", "tablet", "mobile"];

export function getCategoryMeta(id: string): CategoryDefinition | undefined {
  return siteConfig.categories.find((cat) => cat.id === id);
}
