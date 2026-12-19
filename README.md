# ad-mc-plugin

Minecraft সার্ভার + বিজ্ঞাপনের ওয়েবসাইট — সব এক প্লাগিনে:

1. **সার্ভার কানেক্ট** — `/admc` চালিয়ে joining code নাও, সাইটে কোড বসিয়ে সার্ভার কানেক্ট করো।
2. **সার্ভারের অ্যাড-অনলি লিংক** — কানেক্ট হলে `https://<site>/a/<server-name-xxxx>` লিংক পাওয়া যায় (শুধু বিজ্ঞাপন)।
3. **অ্যাড দেখে ক্রেডিট + ডিপোজিট** — প্লেয়ার `https://<site>/earn` পেজে গিয়ে অ্যাড দেখে ক্রেডিট জমায়, ডিপোজিট কোড নেয়, তারপর গেমে `/admc deposit <code>` দিলে কনফিগে সেট করা টাকার কমান্ড দিয়ে টাকা পায়।

## কীভাবে কাজ করে

### ১. সার্ভার কানেক্ট ও অ্যাড লিংক

1. সার্ভারে প্লাগিন বসিয়ে `/admc` কমান্ড দাও (প্লেয়ার বা কনসোল, OP permission `admc.admin`)।
2. প্লাগইন সাইটে সার্ভার রেজিস্টার করে একটি **joining code** (যেমন `8X9C-TJSL`) আর **ad link** দেয়।
3. ওয়েবসাইটে (`/`) গিয়ে "Advertise your server with this website" বক্সে সেই joining code বসিয়ে **Connect** চাপো।
4. কানেক্ট হলে ওয়েবসাইট সার্ভারের লিংক দেয়: `https://<site>/a/<server-name-xxxx>` — এই লিংকে শুধু বিজ্ঞাপন দেখায়।

### ২. অ্যাড দেখে ক্রেডিট ও ডিপোজিট কোড

1. প্লেয়ার সাইটের `/earn` পেজে যায় (গেমে `/admc earn` দিলেও লিংক পাওয়া যায়)।
2. নিজের Minecraft নাম দিয়ে **Continue** চাপে।
3. নিচের **Start watching ad** বাটনে চাপলে ৩০ সেকেন্ডের অ্যাড (টাইমারসহ) আসে। টাইমার শেষে **Claim** চাপলে ক্রেডিট যোগ হয়।
4. **Get deposit code** চাপলে একটি কোড (যেমন `AB12-CD34`) আসে। সেই কোড শুধু ওই প্লেয়ার নামের জন্যই কাজ করে।
5. গেমে `/admc deposit <code>` দিলে প্লাগইন সাইটে কোড যাচাই করে টাকার কমান্ড চালায় আর প্লেয়ার টাকা পায়।

ডিফল্ট: এক অ্যাড = ৩০ সেকেন্ড = ১ ক্রেডিট, কোড ২৪ ঘণ্টা বৈধ, কোড একবারই ব্যবহার করা যায়। সাইটের env দিয়ে বদলানো যায়।

## টাকার কমান্ড সেট করা (যেকোনো ইকোনমি প্লাগিন)

`plugins/ad-mc-plugin/config.yml`:

```yaml
site:
  base-url: "https://ad-mc-plugin-site.onrender.com"
  api-key: "your-secret"
  timeout-seconds: 30
  poll-seconds: 30
server-name: ""

rewards:
  credit-value: 100.0        # ১ ক্রেডিট = কত টাকা; {amount} = credits × credit-value
  money-command: "eco give {player} {amount}"
```

`money-command` কনসোল হিসেবে চলে। প্লেসহোল্ডার: `{player}` (প্লেয়ার নাম), `{credits}` (ক্রেডিট সংখ্যা), `{amount}` (টাকার পরিমাণ)।

নিজের ইকোনমি প্লাগিনের অ্যাডমিন টাকা-দেওয়ার কমান্ড বসিয়ে দাও, যেমন:

| ইকোনমি প্লাগিন | `money-command` |
| --- | --- |
| EssentialsX | `eco give {player} {amount}` |
| CMI | `cmi money give {player} {amount}` |
| অন্য যেকোনো | `<টাকা দেওয়ার অ্যাডমিন কমান্ড> {player} {amount}` |

উদাহরণ: `credit-value: 100` আর ২ ক্রেডিটের কোডে `{amount}` = `200`, অর্থাৎ `eco give Steve 200` চলে।

## কমান্ড

- `/admc` — joining code আর সার্ভারের ad link দেখায় (অ্যাডমিন)।
- `/admc status` — কানেক্ট হয়েছে কিনা, অ্যাড পেজের ভিউ কত (অ্যাডমিন)।
- `/admc refresh` — সাইটের সাথে আবার কথা বলে কোড/লিংক আপডেট করে (অ্যাডমিন)।
- `/admc earn` — রিওয়ার্ড পেজের লিংক দেয় (সবাই)।
- `/admc deposit <code>` — ডিপোজিট কোড বসিয়ে টাকা নেয় (সব প্লেয়ার)।

## ফোল্ডার

- `site/` — Node 24 + Express 5 + `node:sqlite` ওয়েবসাইট। `ads.js`-এ সব অ্যাড কোড।
- `plugin/` — Paper 26.3 প্লাগইন (Java 25), কমান্ড `/admc`।

## সাইট চালানো

```bash
cd site
npm install
PORT=3000 BASE_URL=http://127.0.0.1:3000 API_KEY=dev node server.js
```

পরিবেশ ভেরিয়েবল: `PORT`, `BASE_URL`, `API_KEY`, `DATA_DIR`, `AD_SECONDS` (ডিফল্ট 30), `CREDIT_PER_AD` (ডিফল্ট 1), `DEPOSIT_CODE_HOURS` (ডিফল্ট 24)। `.env.example` দেখো।

## প্লাগইন বিল্ড ও ইনস্টল

```bash
cd plugin
mvn -DskipTests package
# → target/ad-mc-plugin-1.0.0.jar কে সার্ভারের plugins/ ফোল্ডারে দাও
```

## টেস্ট

```bash
cd site && npm run smoke
```

## পাবলিক সাইট (Render)

সাইটটা Render-এ ফ্রি প্ল্যানে ডিপ্লয় করা আছে: **https://ad-mc-plugin-site.onrender.com**

- পেজ: `/` (সার্ভার কানেক্ট), `/a/<slug>` (সার্ভারের অ্যাড পেজ), `/earn` (অ্যাড দেখে ক্রেডিট)।
- GitHub রিপো: `sabbirmustakim800-netizen/ad-mc-plugin-site` (`main` ব্রাঞ্চে push করলে Render নিজেই ডিপ্লয় করে)।
- Render সার্ভিসের env: `API_KEY`, `BASE_URL=https://ad-mc-plugin-site.onrender.com`, `NODE_VERSION=24` (রিওয়ার্ডের ডিফল্ট মান বসানো আছে; বদলাতে চাইলে `AD_SECONDS`, `CREDIT_PER_AD`, `DEPOSIT_CODE_HOURS` যোগ করো)।
- ফ্রি প্ল্যানে persistent disk নেই: Render সার্ভিস রিস্টার্ট/রিডিপ্লয় করলে SQLite ডাটা (সার্ভার, প্লেয়ার ক্রেডিট, ডিপোজিট কোড) মুছে যায়। সার্ভার নিজে আবার রেজিস্টার হয়ে নতুন joining code দেয়; আগের ডিপোজিট কোডও তখন আর কাজ করবে না।
- ফ্রি সার্ভিস ১৫ মিনিট নিষ্ক্রিয় থাকলে ঘুমিয়ে যায়; প্রথম রিকোয়েস্টে জাগতে ~৩০–৬০ সেকেন্ড লাগতে পারে, তাই `timeout-seconds: 30`।

### লোকাল টেস্টের নোট

```bash
cd site
PORT=3000 BASE_URL=http://127.0.0.1:3000 API_KEY=dev node server.js
```
