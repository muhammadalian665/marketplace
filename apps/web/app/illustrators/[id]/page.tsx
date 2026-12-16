import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatMoney, type PublicIllustrator } from "@/lib/api";
import { serverGet } from "@/lib/server-api";

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(id: string): Promise<PublicIllustrator | null> {
  return UUID.test(id) ? serverGet<PublicIllustrator>(`/illustrators/${id}`) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).id);
  if (!p) return { title: "Illustrator not found" };
  return {
    title: `${p.displayName}, children's book illustrator`,
    description: p.bio?.slice(0, 160) ?? `Portfolio of ${p.displayName}`,
    openGraph: { images: p.portfolio[0] ? [p.portfolio[0].image] : [] },
  };
}

const AVAILABILITY: Record<PublicIllustrator["availability"], string> = {
  AVAILABLE: "Available for new projects",
  LIMITED: "Limited availability",
  NOT_TAKING_WORK: "Not taking new work",
};

/** Public illustrator profile and portfolio, server-rendered for search engines (ADR-003, BR-14). */
export default async function IllustratorPage({ params }: Props) {
  const p = await load((await params).id);
  if (!p) notFound();
  const country = p.country ? new Intl.DisplayNames(["en-GB"], { type: "region" }).of(p.country) : null;
  return (
    <article className="stack">
      <header className="stack">
        <h1>{p.displayName}</h1>
        <p className="hint">
          Children's book illustrator{country ? ` · ${country}` : ""}
          {p.booksIllustrated ? ` · ${p.booksIllustrated} books illustrated` : ""}
        </p>
        <p>
          {[...p.styles, ...p.genres, ...p.ageGroups].map((t) => <span key={t.slug} className="tag" style={{ marginRight: 6 }}>{t.name}</span>)}
        </p>
      </header>

      <section aria-labelledby="work">
        <h2 id="work">Portfolio</h2>
        <ul className="grid" style={{ listStyle: "none", padding: 0, gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
          {p.portfolio.map((item, i) => (
            <li key={item.id}>
              <a href={item.image}>
                <img src={item.thumb} alt={item.caption ?? `Artwork ${i + 1} by ${p.displayName}`} width={400} height={300} loading={i < 3 ? "eager" : "lazy"}
                  style={{ width: "100%", height: "auto", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 8 }} />
              </a>
              {item.caption && <p className="hint">{item.caption}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack" aria-labelledby="work-with">
        <h2 id="work-with">Working together</h2>
        {p.bio && <p style={{ whiteSpace: "pre-line" }}>{p.bio}</p>}
        {p.priceMin32 && p.priceMax32 && (
          <p><strong>Typical price for a 32-page picture book:</strong> {formatMoney(p.priceMin32)} to {formatMoney(p.priceMax32)}</p>
        )}
        {p.perSpreadRate && <p><strong>Per spread:</strong> {formatMoney(p.perSpreadRate)}</p>}
        <p>
          <strong>{AVAILABILITY[p.availability]}</strong>
          {p.availableFrom && ` from ${new Date(`${p.availableFrom}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`}
        </p>
        <p className="hint">Authors invite illustrators from a published project.</p>
      </section>
    </article>
  );
}
