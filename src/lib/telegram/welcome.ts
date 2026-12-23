// What people see on /start: the Clarp picture, a short hello and link buttons.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isLive, OFFICIAL } from "../official";
import { siteUrl } from "../site";
import { tg, tgUpload } from "./api";

const X_URL = "https://x.com/clarpdotfun";

export const WELCOME = [
  "👋 <b>Hey, I'm Clarp.</b> I check Clanker v5 tokens before you buy.",
  "",
  "<blockquote>Send me a contract address or a $ticker. No commands needed.</blockquote>",
  "",
  "<b>What I look at</b>",
  "👨‍💻 The dev's past launches and how they ended",
  "💸 Who sent the dev their money",
  "🔗 Holders that are linked to each other",
  "💰 Who's taking profit",
  "🌐 The website and the code behind it",
  "",
  "👥 <b>Got a group?</b> Add me and I'll scan the tokens people paste.",
  ...(isLive() ? ["", `☑️ <b>The only official $${OFFICIAL.symbol}</b>`, `<code>${OFFICIAL.address}</code>`] : []),
  "",
  "<i>Not financial advice, dyor</i>",
].join("\n");

export const welcomeButtons = (username?: string) => ({
  inline_keyboard: [
    ...(username ? [[{ text: "➕ Add me to your group", url: `https://t.me/${username}?startgroup=true` }]] : []),
    [
      { text: "🌐 Website", url: siteUrl() },
      { text: "𝕏 Follow us", url: X_URL },
    ],
    ...(isLive() ? [[{ text: `☑️ $${OFFICIAL.symbol}`, url: `${siteUrl()}/token/${OFFICIAL.chain}/${OFFICIAL.address}` }]] : []),
  ],
});

let me: string | undefined;
/** Telegram's id for the picture, so it's only uploaded once per server. */
let pictureId: string | undefined;

type SentPhoto = { photo?: { file_id: string }[] };

export async function sendWelcome(to: Record<string, unknown>): Promise<void> {
  me ??= (await tg<{ username?: string }>("getMe")).result?.username;
  const base = { ...to, parse_mode: "HTML", reply_markup: welcomeButtons(me) };
  if (pictureId && (await tg("sendPhoto", { ...base, photo: pictureId, caption: WELCOME })).ok) return;
  const file = await readFile(path.join(process.cwd(), "src/assets/tg-welcome.jpg")).catch(() => undefined);
  if (file) {
    const r = await tgUpload<SentPhoto>("sendPhoto", { ...base, caption: WELCOME }, "photo", new Blob([new Uint8Array(file)], { type: "image/jpeg" }), "clarp.jpg");
    if (r.ok) {
      pictureId = r.result?.photo?.at(-1)?.file_id;
      return;
    }
  }
  await tg("sendMessage", { ...base, text: WELCOME, link_preview_options: { is_disabled: true } });
}
