"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError, CURRENCIES, toMajor, toMinor, type Currency, type IllustratorProfileWithChecklist, type ReferenceItem } from "@/lib/api";
import { useMe } from "@/lib/use-me";
import { CountrySelect } from "@/components/country-select";
import { describeError, Field, FormMessage } from "@/components/form";

type Ref = { styles: ReferenceItem[]; genres: ReferenceItem[]; ageGroups: ReferenceItem[] };

type IllustratorProfile = IllustratorProfileWithChecklist;

const MISSING_TEXT: Record<string, string> = {
  bio: "a few words about your work", country: "your country", styles: "at least one style", genres: "at least one genre",
  ageGroups: "at least one age group", price: "your 32-page price range", portfolio: "at least 6 approved portfolio images",
};

const REVIEW_TEXT: Record<IllustratorProfileWithChecklist["reviewStatus"], string> = {
  DRAFT: "Not yet submitted for review.",
  PENDING_REVIEW: "Waiting for review. We aim to review within 2 business days.",
  APPROVED: "Approved. You can apply to projects and be invited.",
  REJECTED: "Not approved yet. See the reason below, update your profile and resubmit.",
};

function Checkboxes({ legend, name, items, selected, error }: { legend: string; name: string; items: ReferenceItem[]; selected: string[]; error?: string }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="grid">
        {items.map((i) => (
          <label key={i.id} style={{ fontWeight: 400 }}>
            <input type="checkbox" name={name} value={i.id} defaultChecked={selected.includes(i.id)} style={{ width: "auto" }} /> {i.name}
          </label>
        ))}
      </div>
      {error && <p className="field-error">{error}</p>}
    </fieldset>
  );
}

/** FR-PROF-02 and FR-PROF-05: the illustrator's profile, prices and visibility. */
export default function IllustratorProfilePage() {
  const { me } = useMe();
  const [profile, setProfile] = useState<IllustratorProfileWithChecklist | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [ref, setRef] = useState<Ref | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    if (me?.role !== "ILLUSTRATOR") return;
    Promise.all([api.illustratorProfile(), api.reference("styles"), api.reference("genres"), api.reference("age-groups")]).then(
      ([p, s, g, a]) => {
        setProfile(p.data);
        setEtag(p.etag);
        setRef({ styles: s.items, genres: g.items, ageGroups: a.items });
      },
      (e) => setMsg({ error: describeError(e).message }),
    );
  }, [me]);

  if (me && me.role !== "ILLUSTRATOR") return <p>This page is for illustrators.</p>;
  if (!profile || !ref) return <p role="status">Loading…</p>;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const currency = String(f.get("currency")) as Currency;
    const money = (field: string) => {
      const minor = toMinor(String(f.get(field) ?? ""), currency);
      return minor === null ? null : { amountMinor: minor, currency };
    };
    const books = String(f.get("booksIllustrated") ?? "").trim();
    setBusy(true);
    setMsg({});
    setFields({});
    try {
      const r = await api.saveIllustratorProfile(
        {
          bio: String(f.get("bio")) || null,
          country: String(f.get("country")) || null,
          styleIds: f.getAll("styleIds").map(String),
          genreIds: f.getAll("genreIds").map(String),
          ageGroupIds: f.getAll("ageGroupIds").map(String),
          priceMin32: money("priceMin"),
          priceMax32: money("priceMax"),
          perSpreadRate: money("perSpread"),
          availability: String(f.get("availability")) as IllustratorProfile["availability"],
          availableFrom: String(f.get("availableFrom")) || null,
          booksIllustrated: books === "" ? null : Number(books),
          watermarkOptIn: f.get("watermarkOptIn") === "on",
          visibility: f.get("hidden") === "on" ? "HIDDEN" : "VISIBLE",
        },
        etag,
      );
      const fresh = await api.illustratorProfile();
      setProfile(fresh.data);
      setEtag(fresh.etag ?? r.etag);
      setMsg({ ok: "Profile saved." });
    } catch (err) {
      if (err instanceof ApiError && err.status === 412) {
        const fresh = await api.illustratorProfile();
        setProfile(fresh.data);
        setEtag(fresh.etag);
        setFormKey((k) => k + 1);
        setMsg({ error: "Your profile was changed somewhere else. We loaded the latest version; please make your changes again." });
      } else {
        const d = describeError(err);
        setMsg({ error: d.message });
        setFields(d.fields);
      }
    } finally {
      setBusy(false);
    }
  }

  const currency = profile.priceMin32?.currency ?? "GBP";
  return (
    <section className="stack" style={{ maxWidth: 820 }}>
      <h1>Your illustrator profile</h1>
      <div className="card">
        <p><span className="tag">{profile.reviewStatus.replace("_", " ").toLowerCase()}</span> {REVIEW_TEXT[profile.reviewStatus]}</p>
        {profile.rejectionReason && <p className="alert alert-error"><strong>Reviewer's note:</strong> {profile.rejectionReason}</p>}
        <p><Link href="/account/portfolio">Manage your portfolio images</Link></p>
        {profile.reviewStatus === "APPROVED" && me && (
          <p><Link href={`/illustrators/${me.userId}`}>View your public profile</Link> <span className="hint">(shown while visible and with at least 6 approved images)</span></p>
        )}
        {(profile.reviewStatus === "DRAFT" || profile.reviewStatus === "REJECTED") && (
          profile.missingForSubmission.length > 0 ? (
            <div>
              <p>Before you can submit for review, add:</p>
              <ul>{profile.missingForSubmission.map((m) => <li key={m}>{MISSING_TEXT[m] ?? m}</li>)}</ul>
            </div>
          ) : (
            <button className="btn btn-primary" disabled={busy} onClick={async () => {
              setBusy(true);
              setMsg({});
              try {
                await api.submitForReview();
                const fresh = await api.illustratorProfile();
                setProfile(fresh.data);
                setEtag(fresh.etag);
                setMsg({ ok: "Submitted. We aim to review within 2 business days." });
              } catch (err) {
                setMsg({ error: describeError(err).message });
              } finally {
                setBusy(false);
              }
            }}>
              {profile.reviewStatus === "REJECTED" ? "Resubmit for review" : "Submit for review"}
            </button>
          )
        )}
      </div>
      <form key={formKey} className="card stack" onSubmit={onSubmit} noValidate>
        <FormMessage error={msg.error} ok={msg.ok} />
        <div>
          <label htmlFor="bio">About your work</label>
          <textarea id="bio" name="bio" maxLength={2000} defaultValue={profile.bio ?? ""} />
        </div>
        <CountrySelect name="country" defaultValue={profile.country} error={fields.country} />
        <Checkboxes legend="Styles" name="styleIds" items={ref.styles} selected={profile.styleIds} error={fields.styleIds} />
        <Checkboxes legend="Genres" name="genreIds" items={ref.genres} selected={profile.genreIds} error={fields.genreIds} />
        <Checkboxes legend="Age groups" name="ageGroupIds" items={ref.ageGroups} selected={profile.ageGroupIds} error={fields.ageGroupIds} />

        <fieldset className="stack">
          <legend>Price for a standard 32-page picture book</legend>
          <div>
            <label htmlFor="currency">Currency</label>
            <select id="currency" name="currency" defaultValue={currency}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <Field label="From" name="priceMin" inputMode="decimal" defaultValue={toMajor(profile.priceMin32)} error={fields.priceMin32} />
          <Field label="To" name="priceMax" inputMode="decimal" defaultValue={toMajor(profile.priceMax32)} error={fields.priceMax32} />
          <Field label="Per-spread rate (optional)" name="perSpread" inputMode="decimal" defaultValue={toMajor(profile.perSpreadRate)}
            hint="Shown on your profile; searches filter on the 32-page price." error={fields.perSpreadRate} />
        </fieldset>

        <fieldset className="stack">
          <legend>Availability</legend>
          <select name="availability" aria-label="Availability" defaultValue={profile.availability}>
            <option value="AVAILABLE">Available</option>
            <option value="LIMITED">Limited</option>
            <option value="NOT_TAKING_WORK">Not taking work</option>
          </select>
          <label>Available from (optional) <input name="availableFrom" type="date" defaultValue={profile.availableFrom ?? ""} /></label>
        </fieldset>

        <Field label="Books illustrated (optional)" name="booksIllustrated" inputMode="numeric" pattern="[0-9]*" defaultValue={profile.booksIllustrated == null ? "" : String(profile.booksIllustrated)}
          hint="Self-reported; it does not affect search ranking." error={fields.booksIllustrated} />
        <label style={{ fontWeight: 400 }}>
          <input type="checkbox" name="watermarkOptIn" defaultChecked={profile.watermarkOptIn} style={{ width: "auto" }} /> Add my name as a watermark on public portfolio images
        </label>
        <label style={{ fontWeight: 400 }}>
          <input type="checkbox" name="hidden" defaultChecked={profile.visibility === "HIDDEN"} style={{ width: "auto" }} /> Hide my profile from search and invitations
        </label>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
      </form>
    </section>
  );
}
