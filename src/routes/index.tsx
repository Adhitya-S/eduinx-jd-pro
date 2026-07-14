import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { parseJD } from "@/lib/jd-parser";
import { JDDocument } from "@/components/JDDocument";
import logo from "@/assets/eduinx-logo.png";

export const Route = createFileRoute("/")({
  component: JDStudio,
});

const SAMPLE = `*Academic Counsellor*( Inside Sales Executive )

*Location:* Bengaluru, Karnataka (On-site)
*Work Schedule:* 6 Days a Week | Day Shift
*Company:* Eduinx Education Services Pvt. Ltd.

## About Eduinx

Eduinx Education Services Pvt. Ltd. is a rapidly growing EdTech company committed to empowering professionals through industry-relevant, career-focused learning solutions.

Driven by our philosophy, **"Be Good. Do Good."**, we help learners accelerate their careers through programs in emerging technologies such as **Data Science with Generative AI**, **AI in Product Management**, and other future-ready domains.

## Key Responsibilities

* Counsel prospective learners regarding Eduinx programs and career opportunities.
* Engage with leads through phone calls, WhatsApp, emails, and virtual consultations.
* Manage the complete sales lifecycle—from lead generation to enrollment.
* Consistently achieve monthly revenue and enrollment targets.

**Apply Now**

📧 **Email your resume:** [hr@eduinx.com](mailto:hr@eduinx.com)
🌐 **Website:** [www.eduinx.com](http://www.eduinx.com)`;

function JDStudio() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const jd = useMemo(() => parseJD(text), [text]);

  const previewRef = useRef<HTMLDivElement>(null); // on-screen preview

  const EXPORT_SCALE = 3;

  const fileBase = useMemo(() => {
    const t = (jd.title || "job-description").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return `eduinx-${t || "jd"}`;
  }, [jd.title]);

  async function waitForExportAssets(el: HTMLElement) {
    await document.fonts?.ready;
    const images = Array.from(el.querySelectorAll("img"));
    await Promise.all(
      images.map(async (img) => {
        if (img.complete && img.naturalWidth > 0) return;
        try {
          await img.decode();
        } catch {
          // Keep exporting even if the browser cannot decode one image.
        }
      }),
    );
  }

  async function renderCanvas(el: HTMLElement, scale = EXPORT_SCALE) {
    const html2canvas = (await import("html2canvas-pro")).default;
    await waitForExportAssets(el);
    return html2canvas(el, {
      scale,
      useCORS: true,
      backgroundColor: "#ffffff",
      width: el.scrollWidth,
      height: el.scrollHeight,
      windowWidth: Math.max(794, el.scrollWidth),
      windowHeight: Math.max(1123, el.scrollHeight),
      imageTimeout: 30000,
      logging: false,
    });
  }

  async function saveCanvas(canvas: HTMLCanvasElement, filename: string, mime: string, quality?: number) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
    if (!blob) throw new Error("Could not prepare the download file.");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadPDF() {
    if (!previewRef.current) return;
    setBusy("pdf");
    try {
      const { jsPDF } = await import("jspdf");
      const root = previewRef.current;

      // 1. Clone the root element to isolate it from parent layout/transform constraints (scale, etc.)
      const clone = root.cloneNode(true) as HTMLDivElement;
      
      // Position inside the active viewport (0,0) to force browser's full subpixel text antialiasing and rendering quality
      // Hide using negative z-index and pointerEvents: none so it doesn't cover actual interface
      clone.style.position = "fixed";
      clone.style.left = "0";
      clone.style.top = "0";
      clone.style.zIndex = "-1";
      clone.style.pointerEvents = "none";
      clone.style.width = "794px";
      clone.style.transform = "none";
      clone.style.transition = "none";
      clone.style.webkitFontSmoothing = "antialiased";
      clone.style.mozOsxFontSmoothing = "grayscale";
      clone.style.textRendering = "optimizeLegibility";

      document.body.appendChild(clone);

      // Wait for fonts and decode all images in the cloned element
      await waitForExportAssets(clone);

      // 2. Measure blocks relative to the clone container to compute clean page breaks
      const rootRect = clone.getBoundingClientRect();
      const blocks: { name: string; top: number; bottom: number }[] = [];

      const heroEl = clone.querySelector(".jd-hero");
      if (heroEl) {
        const r = heroEl.getBoundingClientRect();
        blocks.push({ name: "hero", top: r.top - rootRect.top, bottom: r.bottom - rootRect.top });
      }

      const sectionEls = Array.from(clone.querySelectorAll(".jd-body > *"));
      sectionEls.forEach((el, idx) => {
        const r = el.getBoundingClientRect();
        blocks.push({ name: `section-${idx}`, top: r.top - rootRect.top, bottom: r.bottom - rootRect.top });
      });

      const footerEl = clone.querySelector(".jd-footer");
      if (footerEl) {
        const r = footerEl.getBoundingClientRect();
        blocks.push({ name: "footer", top: r.top - rootRect.top, bottom: r.bottom - rootRect.top });
      }

      // 3. Paginate blocks cleanly into A4 bounds (794px width, 1123px height)
      const containerPageH = 1123;
      const firstPageTopPadding = 0;      // Zero top padding on page 1 so branded hero background touches the top
      const normalPageTopPadding = 40;    // Standard top padding on pages 2+ to prevent text touching page edge
      const bottomPadding = 40;

      const pages: { startY: number; endY: number }[] = [];
      let currentPageStart = 0;
      let currentPageEnd = 0;

      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        if (currentPageStart === currentPageEnd) {
          currentPageStart = block.top;
          currentPageEnd = block.bottom;
          continue;
        }

        const isFirstPage = pages.length === 0;
        const currentTopPadding = isFirstPage ? firstPageTopPadding : normalPageTopPadding;
        const currentUsablePageH = containerPageH - currentTopPadding - bottomPadding;

        if (block.bottom - currentPageStart > currentUsablePageH) {
          pages.push({ startY: currentPageStart, endY: currentPageEnd });
          currentPageStart = block.top;
          currentPageEnd = block.bottom;
        } else {
          currentPageEnd = block.bottom;
        }
      }

      if (currentPageEnd > currentPageStart) {
        pages.push({ startY: currentPageStart, endY: currentPageEnd });
      }

      // 4. Render the clone container to high resolution canvas
      const canvas = await renderCanvas(clone, EXPORT_SCALE);

      // Clean up the clone immediately
      clone.remove();

      // 5. Generate the PDF pages from the sliced canvas
      const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: "portrait" });
      const pageW = pdf.internal.pageSize.getWidth();   // 595.28 pt
      const pageH = pdf.internal.pageSize.getHeight();  // 841.89 pt

      for (let p = 0; p < pages.length; p++) {
        if (p > 0) pdf.addPage();
        const { startY, endY } = pages[p];
        const sliceH = endY - startY;

        const slice = document.createElement("canvas");
        slice.width = 794 * EXPORT_SCALE;
        slice.height = containerPageH * EXPORT_SCALE;
        const ctx = slice.getContext("2d")!;
        
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, slice.width, slice.height);

        const currentTopPadding = p === 0 ? firstPageTopPadding : normalPageTopPadding;

        ctx.drawImage(
          canvas,
          0,
          startY * EXPORT_SCALE,
          canvas.width,
          sliceH * EXPORT_SCALE,
          0,
          currentTopPadding * EXPORT_SCALE,
          canvas.width,
          sliceH * EXPORT_SCALE
        );

        pdf.addImage(
          slice.toDataURL("image/jpeg", 0.85),
          "JPEG",
          0,
          0,
          pageW,
          pageH
        );
      }

      pdf.link(0, 0, pageW, pageH, { url: "https://www.eduinx.com" });
      pdf.save(`${fileBase}.pdf`);
    } catch (err) {
      console.error("PDF export failed:", err);
      alert("PDF export failed: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-white/80 backdrop-blur sticky top-0 z-10">
        <div className="mx-auto max-w-[1400px] px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={logo} alt="Eduinx" className="h-9 w-auto" />
            <div>
              <div className="text-[15px] font-bold text-ink leading-tight">JD Studio</div>
              <div className="text-[11px] text-muted-foreground tracking-wider uppercase">Lead with Skills</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={downloadPDF} disabled={!!busy}
              className="px-5 py-2 rounded-lg text-sm font-bold text-primary-foreground bg-primary hover:opacity-90 transition disabled:opacity-50 shadow-lg shadow-primary/30">
              {busy === "pdf" ? "Building PDF…" : "Download PDF"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-6 py-6 grid gap-6 lg:grid-cols-[minmax(320px,420px)_1fr]">
        {/* Editor */}
        <section className="flex flex-col gap-3">
          <div className="rounded-2xl border border-border bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-ink">Paste the Job Description</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Paste plain text or markdown. Headings, lists, meta details, and links are formatted automatically.
            </p>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
              className="mt-3 w-full h-[70vh] resize-none rounded-xl border border-input bg-secondary/40 p-3 text-[13px] font-mono text-ink outline-none focus:ring-2 focus:ring-ring"
              placeholder="Paste JD here…"
            />
          </div>
          <div className="rounded-2xl border border-border bg-gradient-to-br from-brand/5 to-transparent p-4 text-xs text-muted-foreground">
            <b className="text-ink">Tip:</b> PDF preserves every section across as many pages as needed — sections never break mid-way.
            PNG/JPG always exports a single premium A4 sheet.
          </div>
        </section>

        {/* Preview */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-semibold text-ink">Live Preview</div>
            <div className="text-xs text-muted-foreground">
              Scaled to fit · exports render at full A4 resolution
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-[repeating-linear-gradient(45deg,#f3f5fb_0_10px,#eef1f9_10px_20px)] p-6 overflow-auto">
            <div className="mx-auto origin-top" style={{ width: 794, transform: "scale(0.85)", transformOrigin: "top center", marginBottom: -160 }}>
              <JDDocument ref={previewRef} jd={jd} variant="pdf" />
            </div>
          </div>
        </section>
      </main>

      {/* Off-screen export sources are no longer needed since we use cloneNode dynamically */}
    </div>
  );
}
