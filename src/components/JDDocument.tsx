import { forwardRef } from "react";
import type { Block, InlinePart, ParsedJD } from "@/lib/jd-parser";
import logo from "@/assets/eduinx-logo.png";

const TINTS = ["tinted-blue", "tinted-mint", "tinted-sun", "tinted-coral", "tinted-lavender"] as const;

function Inline({ parts }: { parts: InlinePart[] }) {
  return (
    <>
      {parts.map((p, i) => {
        const content = p.bold ? <strong>{p.text}</strong> : p.italic ? <em>{p.text}</em> : p.text;
        if (p.link) return <a key={i} href={p.link}>{content}</a>;
        return <span key={i}>{content}</span>;
      })}
    </>
  );
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) =>
        b.kind === "para" ? (
          <p key={i}><Inline parts={b.parts} /></p>
        ) : (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}><Inline parts={it} /></li>
            ))}
          </ul>
        )
      )}
    </>
  );
}

type Props = { jd: ParsedJD; variant: "pdf" | "png" };

function ContactIcon({ type }: { type: "email" | "website" }) {
  return <span className={`contact-icon ${type}`} aria-hidden="true" />;
}

export const JDDocument = forwardRef<HTMLDivElement, Props>(function JDDocument({ jd, variant }, ref) {
  const company = jd.company || "Eduinx Education Services Pvt. Ltd.";
  return (
    <div ref={ref} className={`jd-doc ${variant}`}>
      <div className="jd-hero">
        <div className="brand-row">
          <img src={logo} alt="Eduinx" />
          <div>
            <div className="tag">Now Hiring · {company}</div>
          </div>
        </div>
        <h1>{jd.title}</h1>
        {jd.subtitle && <div className="subtitle">{jd.subtitle}</div>}
        {jd.meta.length > 0 && (
          <div className="meta-row">
            {jd.meta.map((m, i) => (
              <span className="chip" key={i}><b>{m.label}:</b> {m.value}</span>
            ))}
          </div>
        )}
      </div>

      <div className="jd-body">
        {jd.intro.length > 0 && (
          <div className={`jd-section ${TINTS[0]}`}>
            <h2><span className="dot" />Overview</h2>
            <Blocks blocks={jd.intro} />
          </div>
        )}

        {jd.sections.map((s, i) => {
          const tint = TINTS[(i + 1) % TINTS.length];
          return (
            <div key={i} className={`jd-section ${tint}`}>
              <h2><span className="dot" />{s.title}</h2>
              <Blocks blocks={s.blocks} />
            </div>
          );
        })}

        {(jd.contact.email || jd.contact.website) && (
          <div className="jd-cta">
            <h3>Ready to apply?</h3>
            {jd.contact.email && (
              <p><ContactIcon type="email" /> Email your resume: <a href={`mailto:${jd.contact.email}`}>{jd.contact.email}</a></p>
            )}
            {jd.contact.website && (() => {
              const raw = jd.contact.website;
              const href = raw.startsWith("http") ? raw : `https://${raw}`;
              const display = raw.replace(/^https?:\/\//i, "").replace(/\/$/, "");
              return (
                <p><ContactIcon type="website" /> Website: <a href={href} target="_blank" rel="noopener noreferrer">{display}</a></p>
              );
            })()}
          </div>
        )}
      </div>

      <div className="jd-footer">
        <span>© {new Date().getFullYear()} {company} · Lead with Skills</span>
        <a href={jd.contact.website ? (jd.contact.website.startsWith("http") ? jd.contact.website : `https://${jd.contact.website}`) : "https://www.eduinx.com"} target="_blank" rel="noopener noreferrer" style={{ color: "#1E5EFF", fontWeight: 700, textDecoration: "none" }}>
          www.eduinx.com
        </a>
      </div>
    </div>
  );
});
