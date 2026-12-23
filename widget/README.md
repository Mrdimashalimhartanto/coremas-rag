# `@core-emas/rag-widget`

Widget chat embeddable untuk Core Emas RAG — pola yang sama seperti Intercom/Crisp:
bisa dipasang lewat **satu tag `<script>`**, **`npm install`** (ESM/CJS), **Web Component**
`<core-emas-chat>`, atau komponen **React** (`@core-emas/rag-widget/react`).

Widget memanggil endpoint `POST /api/v1/rag/mint/chat` (lihat `api/main.py`) dengan payload
`{ session_id, user_id, question, module_filter }` dan menampilkan jawaban + `confidence_flag` + citations.
Response `GREETING` ditampilkan sebagai balasan sapaan tanpa badge confidence, sedangkan
`SERVICE_LIST` menampilkan daftar `options` sebagai tombol pilihan service yang bisa diklik
(otomatis mengirim pertanyaan lanjutan tentang service tersebut).

## 0. Kenapa `npm install @core-emas/rag-widget` 404?

Package ini **belum dipublikasikan ke registry mana pun** (npmjs.org publik juga tidak
mengizinkan nama scope `@core-emas` tanpa org/akses yang sesuai). Pilih salah satu:

### a) Install langsung dari folder / tarball (tanpa registry)

```bash
# dari monorepo / mesin yang sama: arahkan ke folder widget
npm install ../core-emas-mint-rag/widget

# atau pakai tarball yang sudah di-build
cd core-emas-mint-rag/widget && npm pack   # menghasilkan core-emas-rag-widget-0.1.0.tgz
npm install ../core-emas-mint-rag/widget/core-emas-rag-widget-0.1.0.tgz
```

`npm pack` otomatis menjalankan `npm run build` (hook `prepack`), jadi `dist/` di tarball selalu fresh.

### b) Registry internal (Verdaccio/Nexus/Artifactory/GitHub Packages)

Supaya perintahnya benar-benar `npm install @core-emas/rag-widget`, publish ke registry internal:

```bash
# contoh cepat: Verdaccio lokal via Docker (di folder widget/)
docker compose -f docker-compose.registry.yml up -d

# arahkan scope @core-emas ke registry internal
npm config set @core-emas:registry http://localhost:4873
npm adduser --registry http://localhost:4873   # sekali saja (atau pakai token CI)

cd widget
npm publish --registry http://localhost:4873
```

Lalu di project konsumen cukup:

```bash
npm install @core-emas/rag-widget
```

Contoh isi `.npmrc` ada di `widget/.npmrc.example` (bisa dipasang di `~/.npmrc` atau `.npmrc` project/CI).

### c) Tanpa npm sama sekali (embed script)

Cukup salin `dist/core-emas-widget.iife.js` ke CDN/internal static server lalu embed lewat `<script>` (lihat bagian 2).

## 1. Install via npm

```bash
npm install @core-emas/rag-widget
```

### ESM / bundler (Vite, Next.js client, dll.)

```ts
import { mountWidget } from '@core-emas/rag-widget';

const widget = mountWidget({
  apiBaseUrl: 'https://rag.internal.coreemas.co.id', // atau http://127.0.0.1:8100
  moduleFilter: 'handover', // 'branch' | 'handover' | null (semua)
  userId: 'user-123',
  position: 'bottom-right',
});

widget.open();
```

### React

```tsx
import { useState } from 'react';
import { CoreEmasChat } from '@core-emas/rag-widget/react';

export function App() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Buka Chat</button>
      <CoreEmasChat
        apiBaseUrl="https://rag.internal.coreemas.co.id"
        moduleFilter="handover"
        open={open}
      />
    </>
  );
}
```

### React (shadcn/ui)

Tersedia subpath khusus `@core-emas/rag-widget/shadcn` dengan widget React + Tailwind v4 +
komponen shadcn/ui: jawaban Markdown, badge confidence (`GROUNDED` / `PARTIAL` / `NOT_FOUND`),
citations collapsible, pertanyaan cepat, dropdown `module_filter`, serta dukungan response
`GREETING` dan `SERVICE_LIST` (daftar `options` service tampil sebagai tombol pilihan).

```tsx
import '@core-emas/rag-widget/shadcn.css';
import { ShadcnChatWidget } from '@core-emas/rag-widget/shadcn';

export function App() {
  return (
    <ShadcnChatWidget
      apiBaseUrl="https://rag.internal.coreemas.co.id"
      primaryColor="#9a4a17"
      defaultOpen
    />
  );
}
```

Props mengikuti `WidgetConfig` ditambah `open`, `defaultOpen`, `onOpenChange`,
`onModuleFilterChange`, `className`, dan `style`. Ganti modul lewat dropdown akan mengirim
`module_filter` (`branch` / `handover` / `null`) pada request berikutnya.

Demo lokal:

```bash
npm run dev:shadcn   # buka /demo/shadcn/
```

### Web Component langsung

```html
<core-emas-chat
  api-base-url="http://127.0.0.1:8100"
  module-filter="handover"
  position="bottom-right"
  theme="auto"
></core-emas-chat>
```

## 2. Script embed (IIFE) — ala Intercom/Crisp

```html
<script>
  window.CoreEmasWidgetConfig = {
    apiBaseUrl: 'http://127.0.0.1:8100',
    moduleFilter: 'handover',
    userId: 'user-123',
  };
</script>
<script src="https://cdn.internal.coreemas.co.id/core-emas-widget.iife.js" async></script>
```

Atau pakai atribut `data-*` di tag script:

```html
<script
  src="/core-emas-widget.iife.js"
  data-api-base="http://127.0.0.1:8100"
  data-module="handover"
  data-position="bottom-right"
  data-theme="auto"
  data-open="false"
  async
></script>
```

Setelah script dimuat, tersedia global `window.CoreEmasWidget`:

```js
CoreEmasWidget.open();
CoreEmasWidget.close();
CoreEmasWidget.toggle();
CoreEmasWidget.reset();
CoreEmasWidget.identify('user-456');
CoreEmasWidget.mount({ apiBaseUrl: '...', moduleFilter: 'branch' });
```

Prioritas konfigurasi: argumen `mount(...)` > `window.CoreEmasWidgetConfig` > atribut `data-*`.

## Daftar konfigurasi

| Opsi | Tipe | Default | Keterangan |
| --- | --- | --- | --- |
| `apiBaseUrl` | `string` | `''` | Base URL API RAG (tanpa trailing slash). Kosong = origin halaman. |
| `endpoint` | `string` | `/api/v1/rag/mint/chat` | Path endpoint chat. |
| `healthEndpoint` | `string` | `/health` | Path health check. |
| `serviceCode` | `string` | `mint-service` | Key session & identitas service. |
| `moduleFilter` | `string \| null` | `null` | `'branch'`, `'handover'`, atau `null` untuk semua modul. |
| `userId` | `string` | `widget-user` | User id untuk audit log. |
| `sessionId` | `string` | otomatis | Session tetap; kalau kosong dibuat & disimpan di localStorage. |
| `persistSession` | `boolean` | `true` | Simpan session id di localStorage. |
| `title` | `string` | `Core Emas Assistant` | Judul panel. |
| `subtitle` | `string` | `Asisten dokumentasi Mint Service` | Subjudul panel. |
| `welcomeMessage` | `string` | salam pembuka | Pesan awal asisten. |
| `suggestedQuestions` | `string[]` | pertanyaan cepat sesuai modul | Pertanyaan cepat yang tampil di bawah pesan sambutan; klik untuk langsung mengirim. |
| `showSuggestions` | `boolean` | `true` | Tampilkan/sembunyikan daftar pertanyaan cepat. |
| `placeholder` | `string` | `Tulis pertanyaan...` | Placeholder input. |
| `launcherLabel` | `string` | `Buka chat Core Emas Assistant` | aria-label tombol launcher. |
| `position` | `'bottom-right' \| 'bottom-left'` | `bottom-right` | Posisi widget. |
| `primaryColor` | `string` | `#0f766e` | Warna utama (CSS color). |
| `theme` | `'light' \| 'dark' \| 'auto'` | `light` | Tema panel. |
| `zIndex` | `number` | `2147483000` | z-index host. |
| `width` / `height` | `number` | `380` / `560` | Ukuran panel (px). |
| `openByDefault` | `boolean` | `false` | Langsung buka panel saat mount. |
| `showCitations` | `boolean` | `true` | Tampilkan sumber/citations di bawah jawaban. |
| `requestTimeoutMs` | `number` | `120000` | Timeout request chat (default 2 menit karena respons RAG memanggil LLM). |
| `headers` | `Record<string,string>` | `{}` | Header tambahan (mis. `Authorization`). |
| `autoMount` | `boolean` | `true` | Auto-mount di mode script embed. |
| `onOpen` / `onClose` | `() => void` | — | Callback buka/tutup. |
| `onMessage` | `(msg: ChatMessage) => void` | — | Callback tiap pesan user/asisten. |
| `onError` | `(err: Error) => void` | — | Callback error request. |

Event DOM yang di-dispatch dari elemen `<core-emas-chat>`: `core-emas:open`, `core-emas:close`,
`core-emas:message`, `core-emas:error`, `core-emas:reset`.

## Pertanyaan cepat (suggested questions)

Di bawah pesan sambutan, widget menampilkan beberapa pertanyaan cepat agar user bisa langsung
mendapat jawaban tanpa mengetik. Daftar ini hanya muncul sebelum user mengirim pertanyaan pertama
(atau setelah `reset()`), dan otomatis tersembunyi setelah percakapan dimulai.

Default pertanyaan mengikuti `moduleFilter`:

- `null` (semua modul): campuran Branch API & Handover.
- `'branch'`: daftar branch, membuat branch draft, status & action draft, autentikasi Branch API.
- `'handover'`: daftar handover, generate OTP, membuat draft handover, daftar endpoint.

Kustomisasi lewat config, atribut Web Component, atau `data-*` di script embed:

```ts
mountWidget({
  apiBaseUrl: 'http://127.0.0.1:8100',
  suggestedQuestions: [
    'Apa saja endpoint Branch API?',
    'Bagaimana cara generate OTP handover?',
  ],
});
```

```html
<core-emas-chat
  api-base-url="http://127.0.0.1:8100"
  suggested-questions='["Apa saja endpoint Branch API?","Bagaimana cara generate OTP handover?"]'
></core-emas-chat>

<!-- atau dipisah tanda | / baris baru -->
<core-emas-chat suggested-questions="Apa saja endpoint Branch API? | Bagaimana cara generate OTP handover?"></core-emas-chat>
```

```html
<script
  src="/core-emas-widget.iife.js"
  data-suggested-questions="Apa saja endpoint Branch API?|Bagaimana cara generate OTP handover?"
  data-show-suggestions="true"
  async
></script>
```

Aturan:

- Maksimal 6 pertanyaan; entri kosong dan duplikat dibuang otomatis.
- `suggestedQuestions: []` atau `showSuggestions: false` menyembunyikan daftar.
- Jika `suggestedQuestions` tidak diisi, mengganti `moduleFilter` saat runtime ikut mengganti
  pertanyaan default ke modul yang baru.
- Klik salah satu pertanyaan akan langsung mengirimkannya sebagai pesan user (event
  `core-emas:message` tetap terpicu).

## CORS

Karena widget biasanya dipasang di origin yang berbeda dari API, backend FastAPI sudah
menambahkan `CORSMiddleware` (lihat `api/main.py`). Atur origin yang diizinkan lewat env
`CORS_ORIGINS` (pisahkan dengan koma, default `*` untuk dev internal):

```bash
CORS_ORIGINS=https://portal.internal.coreemas.co.id,http://localhost:5173
```

## Development

```bash
cd widget
npm install
npm run dev        # build + buka demo di /demo/
npm run build      # dist/index.js(.cjs), dist/react.js(.cjs), dist/core-emas-widget.iife.js, *.d.ts
npm run typecheck
```

Demo ada di `demo/index.html` dan memakai `../dist/core-emas-widget.iife.js`.

## Publikasi internal

Build menghasilkan:

```
dist/
├── index.js / index.cjs       # SDK (mountWidget, defineWidget, client, types)
├── react.js / react.cjs       # CoreEmasChat (React)
├── core-emas-widget.iife.js   # embed <script> -> global CoreEmasWidget
├── index.d.ts, react.d.ts, ...
```

Untuk registry internal (Verdaccio/Artifactory/Nexus):

```bash
npm run build
npm publish --registry https://npm.internal.coreemas.co.id/ --access restricted
```

Atau jadikan file `dist/core-emas-widget.iife.js` sebagai static asset di CDN/internal
web server untuk pemakaian script embed.
