import Link from "next/link";

export default function Home() {
  return (
    <section className="stack">
      <h1>Find the illustrator your story needs</h1>
      <p>Authors publish projects and invite approved illustrators. Illustrators show their portfolios and apply.</p>
      <p>
        <Link className="btn btn-primary" href="/register">Create an account</Link>{" "}
        <Link className="btn btn-secondary" href="/sign-in">Sign in</Link>
      </p>
    </section>
  );
}
