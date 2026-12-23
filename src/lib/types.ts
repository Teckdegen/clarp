import type { ChainKey } from "./chains";

export type Severity = "red" | "yellow" | "green" | "info";
export type Area = "holders" | "dev" | "tech" | "market" | "contract";

export interface Finding {
  severity: Severity;
  area: Area;
  text: string;
  /** Optional link to the evidence (tx, address, repo...). */
  href?: string;
  /** points this moved its part of the score, and which part */
  points?: number;
  part?: "holders" | "dev" | "tech";
}

export interface MarketInfo {
  priceUsd?: number;
  marketCap?: number;
  liquidityUsd?: number;
  volume24h?: number;
  change1h?: number;
  change24h?: number;
  holders?: number;
  pairAddress?: string;
  dexUrl?: string;
}

export interface V5Info {
  buyTax: number;
  sellTax: number;
  recipients: { address: string; share: number; isCreator: boolean }[];
  split: { creator: number; dividends: number; burn: number; integrator: number };
  antiSnipe: boolean;
  antiSnipeWindow?: number;
  launchBuy?: { eth: number; tokens: number; percentSupply: number; recipient?: string };
  dividendsEnabled: boolean;
  metadataEditable: boolean;
  launchedVia?: string;
}

export interface CreatorInfo {
  fid?: number;
  username?: string;
  displayName?: string;
  pfp?: string;
  verifiedAddresses: string[];
  /** Farcaster profile, fetched live */
  profile?: CreatorProfile;
}

export interface CreatorProfile {
  followers: number;
  following: number;
  bio?: string;
  /** X account verified through Farcaster */
  x?: string;
  custody?: string;
  /** every ETH wallet tied to the account (alts included) */
  ethWallets: string[];
  solanaWallets?: string[];
  /** Farcaster's spam label: 0 spammy, 1 unsure, 2 not spammy */
  spamLabel?: number;
  /** recent casting activity */
  casts: {
    sampled: number;
    last?: string;
    last30d: number;
    avgLikes: number;
    avgRecasts: number;
    /** casts that mention this token (ticker, contract or clanker link) */
    aboutToken: number;
    topAboutToken?: { text: string; likes: number; at: string; hash: string };
  };
}

export interface TokenInfo {
  chain: ChainKey;
  address: string;
  name: string;
  symbol: string;
  image?: string;
  description?: string;
  deployedAt?: string;
  deployTx?: string;
  /** Launchpad / Clanker version label, e.g. "Clanker v4". */
  launchpad?: string;
  isClanker: boolean;
  poolAddress?: string;
  pair?: string;
  warnings: string[];
  clankerTags?: { champagne?: boolean; verified?: boolean; knownInterfaceDeployer?: boolean };
  links: { type: string; url: string }[];
  market: MarketInfo;
  v5?: V5Info;
  creator?: CreatorInfo;
}

export interface Holder {
  address: string;
  percent: number;
  label?: string | null;
  isContract?: boolean;
  /** Tags added by analysis: dev, sniper, cluster id, funded-by-dev... */
  tags: string[];
  cluster?: number;
  funder?: string;
  fundedAt?: string;
  /** outgoing tx count */
  txCount?: number;
  /** few txs, or funded right before buying */
  fresh?: boolean;
  /** how it got its first tokens */
  acquired?: "launch" | "bought" | "dev" | "transfer" | "mint";
  acquiredFrom?: string;
  acquiredAt?: string;
}

export interface Cluster {
  id: number;
  funder: string;
  funderLabel?: string;
  members: string[];
  percent: number;
  /** why these wallets are linked */
  reasons?: string[];
}

export interface HolderAnalysis {
  source: string;
  holderCount?: number;
  top10Percent: number;
  /** Top 10 excluding pool/burn/infra. */
  top10ExInfra: number;
  devPercent: number;
  largestPercent: number;
  sniperCount?: number;
  sniperHeldPercent?: number;
  earlyBuyers: string[];
  clusters: Cluster[];
  linkedPercent: number;
  holders: Holder[];
  /** % of what the launch-window buyers bought that they've since sold */
  sniperSoldShare?: number;
  transfersRead?: number;
  /** the whole transfer history was read */
  historyComplete?: boolean;
  /** several wallets buying in the same block right at launch */
  bundle?: { blocks: { block: number; offset: number; buyers: string[] }[]; wallets: number; boughtPercent?: number; heldPercent: number };
  fresh?: { count: number; sampled: number; percent: number };
  /** tokens the dev wallets sent straight to other wallets */
  devDistribution?: { recipients: number; sentPercent?: number; heldPercent: number; wallets: { address: string; sentPercent?: number; heldPercent: number }[] };
}

export type LaunchStatus = "ALIVE" | "RUGGED" | "DEAD" | "TOO_NEW" | "UNKNOWN";

export interface Launch {
  chain: ChainKey;
  address: string;
  name?: string;
  symbol?: string;
  image?: string;
  launchpad?: string;
  deployedAt?: string;
  marketCap?: number;
  liquidityUsd?: number;
  holders?: number;
  athMarketCap?: number;
  drawdown?: number;
  status: LaunchStatus;
  reason?: string;
}

export interface LaunchHistory {
  total: number;
  analysed: number;
  rugged: number;
  dead: number;
  alive: number;
  tooNew: number;
  launches: Launch[];
  chainsChecked: ChainKey[];
  notes: string[];
}

/** One Clanker v5 token a wallet holds. */
export interface Bag {
  chain: ChainKey;
  address: string;
  name: string;
  symbol: string;
  image?: string;
  tokens: number;
  valueUsd?: number;
  marketCap?: number;
  liquidityUsd?: number;
  /** this wallet launched it */
  mine: boolean;
  warned: boolean;
  /** the dev's Clanker record, this token included */
  dev?: { launches: number; analysed: number; bad: number };
  flag?: "rugger" | "warned" | "dead";
}

export interface BagsReport {
  wallet: string;
  total: number;
  valueUsd: number;
  bags: Bag[];
  /** chains that didn't answer */
  failed: string[];
  /** tokens that couldn't be looked up */
  unread: number;
}

export interface SolanaCoin {
  mint: string;
  name?: string;
  symbol?: string;
  image?: string;
  launchpad: string;
  createdAt?: string;
  marketCap?: number;
  athMarketCap?: number;
  status: LaunchStatus;
  reason?: string;
}

export interface SolanaWallet {
  address: string;
  /** how it ties to the dev, strongest first */
  link: "farcaster" | "sent" | "received" | "funder";
  via: string;
  /** 0 = tied to the dev, 1+ = funding hops back from there */
  depth: number;
  /** every launch we know of; the statuses cover the ones we could check */
  total: number;
  rugged: number;
  dead: number;
  alive: number;
  coins: SolanaCoin[];
  /** exchange, bot or service: not followed */
  busy?: boolean;
  fundedBy?: string;
  fundedSol?: number;
  fundedAt?: string;
  fundTx?: string;
  /** sources that didn't answer */
  unread: string[];
  isRugger: boolean;
}

export interface SolanaReport {
  wallets: SolanaWallet[];
  /** bridges that didn't answer */
  failed: string[];
}

export type HopKind = "eoa" | "hub" | "contract" | "bridge" | "mixer" | "unknown";

export interface TraceNode {
  address: string;
  depth: number;
  chain: ChainKey;
  kind: HopKind;
  label?: string;
  fundedBy?: string;
  fundTx?: string;
  fundValue?: number;
  fundAt?: string;
  flags: string[];
  /** Clanker launches by this wallet, if any. */
  launches?: number;
  rugs?: number;
  isRugger: boolean;
  /** Outgoing tx count (nonce) when known. */
  txCount?: number;
  /** GoPlus tags this hop for mixer use. */
  mixerFlag?: boolean;
}

/** Evidence that money on the funding trail went through a mixer. */
export interface MixerSignal {
  level: "high" | "possible" | "info";
  depth: number;
  address: string;
  text: string;
}

export interface FundingTrace {
  root: string;
  chain: ChainKey;
  nodes: TraceNode[];
  /** Shallowest hop at which a rugger / flagged wallet appears. */
  ruggerHop?: number;
  stoppedReason?: string;
  /** Mixer evidence on this trail, strongest first. */
  mixer?: MixerSignal[];
}

/** A wallet that received money from a funder in the dev's funding trail. */
export interface FundedWallet {
  address: string;
  value: number;
  hash: string;
  at?: string;
  isDev: boolean;
  isSniper: boolean;
  holdsPercent?: number;
  launches?: number;
  rugs?: number;
  isRugger: boolean;
  flags: string[];
}

/** Everyone a funder in the trail also funded: other ruggers, snipers, top holders. */
export interface FunderNetwork {
  funder: string;
  chain: ChainKey;
  depth: number;
  label?: string;
  totalFunded: number;
  checked: number;
  wallets: FundedWallet[];
  ruggers: number;
  holders: number;
  holdersPercent: number;
  snipers: number;
  /** what kind of wallet the funder is (private wallets count against the dev, exchanges don't) */
  kind?: HopKind;
  /** other token creators this funder paid, matched against the local Clanker launch index */
  launchers?: FundedLauncher[];
  launcherScan?: LauncherScan;
}

/** A token creator that a funder in the dev's trail also paid. */
export interface FundedLauncher {
  address: string;
  value: number;
  at?: string;
  hash: string;
  isDev: boolean;
  /** recent launches seen in the index */
  recent: { address: string; symbol: string; chainId: number; at: string }[];
  /** full Clanker record */
  launches?: number;
  rugs?: number;
  analysed?: number;
}

export interface LauncherScan {
  /** funder payments read */
  payments: number;
  paymentsSince?: string;
  capped: boolean;
  /** launch index coverage */
  indexTokens: number;
  indexSince?: string;
  indexComplete: boolean;
  /** creators found (excluding the dev) and how many of their tokens died */
  creators: number;
  tokens: number;
  rugs: number;
}

export interface TraderPnl {
  address: string;
  role?: "dev" | "sniper" | "linked" | "split";
  buys: number;
  sells: number;
  boughtTokens: number;
  soldTokens: number;
  buyUsd: number;
  sellUsd: number;
  holdTokens: number;
  holdUsd: number;
  /** realized + unrealized */
  pnlUsd: number;
  /** profit on what was sold, whatever the rest is worth now */
  realizedUsd?: number;
  roi?: number;
  firstBuyAt?: string;
  lastSellAt?: string;
  funder?: string;
  fundedAt?: string;
  txCount?: number;
  /** why this wallet looks tied to insiders */
  links: string[];
  /** tokens that arrived by plain transfer (no cost basis) */
  receivedTokens?: number;
  receivedFrom?: string;
}

/** Who made money on this token, and are the winners insiders. */
export interface TraderAnalysis {
  pool: string;
  swaps: number;
  /** % of swaps we could price */
  pricedShare: number;
  complete: boolean;
  wallets: number;
  profitable: number;
  losing: number;
  totalProfit: number;
  totalLoss: number;
  /** % of all profit taken by the top 10 */
  top10Share: number;
  insiderProfit: number;
  /** the dev's own wallets' part of insiderProfit */
  devProfit?: number;
  /** what the dev's own wallets sold for, profit or not */
  devSold?: number;
  /** normal wallets (no dev, no linked) that bought, and how many of those sold */
  exits?: { buyers: number; sellers: number };
  /** sold minus bought, dev + linked */
  insiderCashedOut: number;
  linkedWinners: number;
  sniperProfit: number;
  /** most profitable, traced */
  top: TraderPnl[];
  /** wallets that split tokens across several wallets which then sold */
  distributors: { address: string; recipients: number; soldUsd: number; isDev: boolean; members: string[] }[];
  biggestLosers: TraderPnl[];
  /** price chart for the main pool */
  chart?: { frame: string; candles: { t: number; o: number; h: number; l: number; c: number; v: number }[] };
  /** every dev-wallet swap, for chart markers */
  devTrades: DevTrade[];
}

export interface DevTrade {
  at: number;
  kind: "buy" | "sell";
  /** 0 when the price at the time couldn't be read */
  usd: number;
  wallet: string;
  /** missing on scans saved before these were kept */
  tokens?: number;
  hash?: string;
  /** the buy made in the launch itself */
  launch?: boolean;
}

export interface TradeInsider {
  wallet: string;
  role: "dev" | "cluster" | "sniper" | "funder-linked";
  cluster?: number;
  trades: number;
  buyUsd: number;
  sellUsd: number;
}

/** Who is trading, and is the volume real. */
export interface TradeFlow {
  windows: { key: string; buys: number; sells: number; buyers: number; sellers: number; traders?: number; volumeUsd?: number }[];
  /** recent trades read */
  sampled: number;
  since?: string;
  volumeUsd: number;
  buyUsd: number;
  sellUsd: number;
  traders: number;
  /** wallets that bought and sold about the same dollars */
  roundTrippers: number;
  /** % of sampled volume from those wallets */
  roundTripShare: number;
  /** wallets with 5+ trades in the sample */
  heavyTraders: number;
  /** % of sampled volume from the top 3 wallets */
  top3Share: number;
  /** coefficient of variation of trade sizes (low = bot-uniform) */
  sizeSpread?: number;
  insiders: TradeInsider[];
  insiderSellUsd: number;
  insiderBuyUsd: number;
  topTraders: { wallet: string; buys: number; sells: number; buyUsd: number; sellUsd: number; holdsPercent?: number; role?: TradeInsider["role"] }[];
}

export interface DevInfo {
  primary: string;
  wallets: { address: string; role: string }[];
  ens?: string;
  soldPercent?: number;
  receivedTokens?: number;
  sentTokens?: number;
  flagged: boolean;
  goplusFlags: string[];
}

export interface RepoInfo {
  url: string;
  fullName: string;
  createdAt: string;
  pushedAt: string;
  fork: boolean;
  parent?: string;
  stars: number;
  sizeKb: number;
  language?: string;
  commits: number;
  commitsCapped: boolean;
  firstCommit?: string;
  lastCommit?: string;
  authors: number;
  ownerCreatedAt?: string;
  /** where we found the link: the token's own metadata, or its website */
  source?: "token" | "website";
  deep?: RepoDeep;
  packages?: PublishedPackage[];
}

/** Every repo looked at, so a project split over several repos is judged as a whole. */
export interface Codebase {
  repos: { fullName: string; url: string; createdAt: string; pushedAt: string; homepage?: string; totalFiles: number; codeFiles: number; codeBytes: number; languages: { ext: string; files: number }[]; hasTests: boolean; hasCI: boolean; truncated: boolean; fork?: boolean; stars?: number }[];
  /** repos that couldn't be read: "no code" can't be claimed while there are any */
  unread: number;
  /** README of the account's profile page */
  profileReadme?: string;
}

export interface RepoDeep {
  defaultBranch: string;
  homepage?: string;
  description?: string;
  archived: boolean;
  totalFiles: number;
  codeFiles: number;
  codeBytes: number;
  languages: { ext: string; files: number }[];
  hasTests: boolean;
  hasCI: boolean;
  manifests: string[];
  treeTruncated: boolean;
  /** the file list could not be read, so the counts above mean nothing */
  treeUnread?: boolean;
  readme?: string;
  templateReadme?: string;
  /** commits whose author date is >2 days older than their commit date (history rewritten with --date) */
  backdated: number;
  /** span between first and last push (committer dates), hours */
  pushSpanHours?: number;
  uploadCommits: number;
  firstCommitAdditions?: number;
  commitDates: string[];
  ownerType?: string;
  ownerRepos?: number;
  ownerFollowers?: number;
  ownerLogin: string;
  releases: number;
  latestRelease?: string;
  stars: number;
  /** most stars landing in any 48h window, out of the first 100 */
  starBurst?: number;
  packageName?: string;
  pyName?: string;
  crateName?: string;
}

export interface PublishedPackage {
  registry: "npm" | "PyPI" | "crates.io";
  name: string;
  url: string;
  linksBack: boolean;
  downloads?: number;
  versions?: number;
  firstPublished?: string;
}

export interface SiteLink {
  label: string;
  url: string;
  ok: boolean;
  finalUrl?: string;
  title?: string;
  error?: string;
  web3?: string[];
}

export interface SiteInfo {
  url: string;
  ok: boolean;
  status?: number;
  title?: string;
  description?: string;
  mentionsContract: boolean;
  mentionsToken?: boolean;
  templateHints: string[];
  /** site builder / AI site generator it was made with */
  builder?: string;
  /** hosted on a free subdomain (x.vercel.app, carrd.co...) */
  freeHost?: string;
  /** canonical/og:url says the page really lives on another site */
  canonicalElsewhere?: string;
  words?: number;
  scripts?: number;
  bundleKb?: number;
  /** wallet / web3 libraries found in the page or its bundles */
  web3?: string[];
  app?: SiteLink;
  docs?: SiteLink;
  domainCreated?: string;
  /** first Wayback Machine capture */
  archivedSince?: string;
  /** links on the page that point at known auditors */
  auditLinks?: string[];
  githubLinks: string[];
  error?: string;
}

export type TechGroup = "code" | "history" | "ownership" | "product" | "website" | "claims";

/** One line of the "is the tech real" checklist. */
export interface TechCheck {
  group: TechGroup;
  status: "pass" | "warn" | "fail" | "info";
  title: string;
  detail?: string;
  href?: string;
  /** score contribution */
  delta: number;
}

export interface TechInfo {
  repos: RepoInfo[];
  codebase?: Codebase;
  site?: SiteInfo;
  hasProduct: boolean;
  notes: string[];
  checks?: TechCheck[];
  /** product claims picked out of the token description */
  claims?: string[];
  links?: SiteLink[];
  telegram?: { handle: string; exists: boolean; isBot: boolean; title?: string }[];
  /** GitHub rate limit was hit: the repo part is incomplete */
  githubLimited?: boolean;
  /** one-line answer */
  verdict?: string;
}

export interface ContractSecurity {
  honeypot?: boolean;
  buyTax?: number;
  sellTax?: number;
  mintable?: boolean;
  hiddenOwner?: boolean;
  canTakeBackOwnership?: boolean;
  transferPausable?: boolean;
  blacklist?: boolean;
  raw?: Record<string, unknown>;
}

export type HoldersLabel = "OK" | "NEUTRAL" | "SKETCHY" | "RIGGED";
export type DevLabel = "CLEAN" | "MIXED" | "RISKY" | "RUGGER";
export type TechLabel = "REAL" | "UNVERIFIED" | "WEAK" | "FAKE" | "NO PRODUCT";
export type Verdict = "LOOKS LEGIT" | "MIXED" | "SKETCHY" | "LIKELY RUG";

export interface Scores {
  holders: number;
  holdersLabel: HoldersLabel;
  dev: number;
  devLabel: DevLabel;
  tech: number | null;
  techLabel: TechLabel;
  total: number;
  verdict: Verdict;
  summary: string;
}

/** Which score-moving checks got their data in this scan. */
export interface Coverage {
  checked: number;
  total: number;
  missing: string[];
}

export interface TwinToken {
  address: string;
  chain?: ChainKey;
  name: string;
  symbol: string;
  image?: string;
  marketCap?: number;
  deployedAt?: string;
  v5: boolean;
  sameDev: boolean;
}

/** Other Clanker tokens with the same ticker. */
export interface SameTicker {
  /** exact ticker matches we saw */
  count: number;
  /** there are more results than we read */
  capped: boolean;
  sameDev: number;
  top: TwinToken[];
  /** one that is clearly bigger than this token */
  bigger?: TwinToken;
}

export interface TokenReport {
  coverage?: Coverage;
  sameTicker?: SameTicker;
  /** filled in by the browser: what moved since the scan before this one */
  since?: { at: string; changes: { text: string; tone: "red" | "green" | "plain" }[] };
  version: 1;
  /** engine + key fingerprint at scan time */
  stamp?: string;
  flow?: TradeFlow;
  traders?: TraderAnalysis;
  scannedAt: string;
  token: TokenInfo;
  holders?: HolderAnalysis;
  dev?: DevInfo;
  launches?: LaunchHistory;
  solana?: SolanaReport;
  trace?: FundingTrace;
  network?: FunderNetwork[];
  tech?: TechInfo;
  security?: ContractSecurity;
  findings: Finding[];
  scores: Scores;
  errors: { step: string; message: string }[];
}

export interface WalletReport {
  coverage?: Coverage;
  version: 1;
  stamp?: string;
  scannedAt: string;
  chain: ChainKey;
  address: string;
  launches?: LaunchHistory;
  solana?: SolanaReport;
  trace?: FundingTrace;
  network?: FunderNetwork[];
  goplusFlags: string[];
  flagged: boolean;
  findings: Finding[];
  devScore: number;
  devLabel: DevLabel;
  errors: { step: string; message: string }[];
}

/** NDJSON stream events from the scan routes. */
export type ScanEvent =
  | { t: "step"; id: string; label: string; status: "run" | "ok" | "warn" | "fail" | "skip"; detail?: string }
  | { t: "result"; kind: "token"; data: TokenReport }
  | { t: "result"; kind: "wallet"; data: WalletReport }
  | { t: "error"; message: string };

/** Local lists the browser sends with each scan. */
export interface LocalLists {
  flagged: string[];
  hubs: { address: string; label: string }[];
}
