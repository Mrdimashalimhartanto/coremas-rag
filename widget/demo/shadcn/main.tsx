import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MessageCircle, ShieldCheck, FileText, ListFilter, Sparkles } from 'lucide-react';

import { ShadcnChatWidget } from '../../src/shadcn';
import { Badge } from '../../src/components/ui/badge';
import { Button } from '../../src/components/ui/button';

function Demo() {
  const [open, setOpen] = useState(true);
  const [moduleFilter, setModuleFilter] = useState<string | null>(null);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div
        className="pointer-events-none fixed inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(800px 420px at 8% -4%, rgba(154, 74, 23, 0.14), transparent 62%), radial-gradient(700px 420px at 100% 0%, rgba(20, 184, 166, 0.12), transparent 58%)',
        }}
      />

      <header className="relative border-b border-slate-200/80 bg-white/70 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#9a4a17] text-xs font-bold text-white shadow-sm">
              CE
            </span>
            <div className="leading-tight">
              <div className="text-sm font-bold">Core Emas Assistant</div>
              <div className="text-[11px] text-slate-500">shadcn/ui widget demo</div>
            </div>
          </div>
          <Badge variant="outline" className="border-slate-300 text-slate-600">
            React + Tailwind v4
          </Badge>
        </div>
      </header>

      <main className="relative mx-auto max-w-5xl px-6 py-14">
        <div className="max-w-2xl">
          <p className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#9a4a17]">
            <span className="h-0.5 w-5 rounded bg-amber-500" />
            Frontend Widget
          </p>
          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Chat RAG dengan komponen{' '}
            <span className="bg-gradient-to-r from-[#9a4a17] to-teal-700 bg-clip-text text-transparent">
              shadcn/ui
            </span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-slate-600">
            Widget di kanan bawah sudah terhubung ke{' '}
            <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[12px]">
              POST /api/v1/rag/mint/chat
            </code>
            . Tanyakan sesuatu atau klik pertanyaan cepat di bawah pesan sambutan.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={() => setOpen(true)}
              className="h-10 rounded-xl bg-[#9a4a17] px-4 text-white hover:bg-[#7f3c12]"
            >
              <MessageCircle />
              Buka Chat
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              className="h-10 rounded-xl"
            >
              Tutup Chat
            </Button>
            <span className="text-xs text-slate-500">
              Module filter aktif:{' '}
              <strong className="font-semibold text-slate-700">
                {moduleFilter ?? 'Semua modul'}
              </strong>
            </span>
          </div>
        </div>

        <div className="mt-12 grid max-w-3xl gap-3 sm:grid-cols-2">
          {[
            {
              icon: Sparkles,
              title: 'Answer Markdown',
              desc: 'Render heading, list, bold, inline code, code block, dan blockquote dengan aman.',
            },
            {
              icon: ShieldCheck,
              title: 'Badge confidence',
              desc: 'GROUNDED (hijau), PARTIAL (kuning), NOT_FOUND (merah) tampil di bawah jawaban.',
            },
            {
              icon: FileText,
              title: 'Collapsible citations',
              desc: 'Daftar sumber dengan doc_type, section_key, dan skor yang bisa dibuka-tutup.',
            },
            {
              icon: ListFilter,
              title: 'Dropdown module_filter',
              desc: 'Pilih Semua modul, Branch, atau Handover langsung dari panel chat.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-white/80 p-4 shadow-sm"
            >
              <div className="mb-2 grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-[#9a4a17]">
                <item.icon className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold">{item.title}</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">{item.desc}</p>
            </div>
          ))}
        </div>
      </main>

      <ShadcnChatWidget
        apiBaseUrl="http://127.0.0.1:8100"
        primaryColor="#9a4a17"
        open={open}
        onOpenChange={setOpen}
        moduleFilter={moduleFilter}
        onModuleFilterChange={setModuleFilter}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Demo />);
