// src/pages/AboutPage.jsx
//
// /about (user, 2026-12-26): what We-Draft.com is, how the Weekly Mock and
// Community Grades are made, and how to cite and link us — the page a
// writer checks before quoting the site, and the one other sites link to.
// Plain text first (it's read by people deciding whether to trust the
// numbers); the methodology says only what the site really does.
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const URL = "https://we-draft.com/about";
const TITLE = "About We-Draft.com: How Our Mock Draft and Community Grades Work";
const DESCRIPTION = "We-Draft.com is a community NFL Draft scouting site. How the weekly mock draft, Community Grades and the Draft Sim work, and how to cite and link them.";
const SOCIAL = [
  ["X", "https://twitter.com/WeDraftSite", "@WeDraftSite"],
  ["Instagram", "https://www.instagram.com/wedraftsite", "@wedraftsite"],
  ["YouTube", "https://www.youtube.com/@kingcoldsports", "King Cold Sports"],
];

const h2 = { fontFamily: "'Arial Black', Arial, sans-serif", fontSize: 20, fontWeight: 900, color: "#0b1426", textTransform: "uppercase", letterSpacing: "0.02em", margin: "36px 0 10px" };
const p = { fontSize: 16, lineHeight: 1.7, color: "#2a313d", margin: "0 0 12px" };
const a = { color: BLUE, fontWeight: 800 };
const li = { ...p, margin: "0 0 8px" };

export default function AboutPage() {
  const ld = [
    {
      "@context": "https://schema.org", "@type": "AboutPage", url: URL, name: TITLE, description: DESCRIPTION, inLanguage: "en-US",
      isPartOf: { "@type": "WebSite", name: "We-Draft.com", url: "https://we-draft.com" },
    },
    {
      "@context": "https://schema.org", "@type": "Organization", name: "We-Draft.com", url: "https://we-draft.com",
      logo: "https://we-draft.com/logo512.png", sameAs: SOCIAL.map(([, href]) => href),
    },
  ];
  return (
    <>
      <Helmet>
        <title>{`${TITLE} | We-Draft`}</title>
        <meta name="description" content={DESCRIPTION} />
        <link rel="canonical" href={URL} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:url" content={URL} />
        <meta property="og:site_name" content="We-Draft.com" />
        <script type="application/ld+json">{JSON.stringify(ld)}</script>
      </Helmet>

      <div style={{ background: BLUE, padding: "36px 20px 28px" }}>
        <div style={{ maxWidth: 820, margin: "0 auto" }}>
          <div style={{ fontSize: 11, fontWeight: 900, color: "rgba(255,255,255,0.65)", textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 8 }}>We-Draft.com</div>
          <h1 style={{ fontFamily: "'Arial Black', Arial, sans-serif", fontSize: "clamp(26px, 4vw, 38px)", fontWeight: 900, color: "#fff", textTransform: "uppercase", letterSpacing: "0.02em", margin: 0 }}>
            About We-Draft.com
          </h1>
        </div>
      </div>
      <div style={{ height: 4, background: GOLD }} />

      <div style={{ maxWidth: 820, margin: "0 auto", padding: "28px 20px 64px" }}>
        <p style={{ ...p, fontSize: 18 }}>
          We-Draft.com is a community NFL Draft scouting site. Fans write scouting evaluations, grade prospects, build big boards
          and run mock drafts in our Draft Sim. We turn all of that into Community Grades, class rankings and a weekly mock draft
          that every fan can check, argue with and add to.
        </p>

        <h2 id="weekly-mock" style={h2}>The weekly mock draft</h2>
        <p style={p}>
          The <Link to="/mocks/2027" style={a}>We-Draft.com mock draft</Link> goes up every week, with a written note on every pick and a page for
          each of the 32 teams. It isn't one person&apos;s picks. Every team drafts through the We-Draft sim:
        </p>
        <ul style={{ paddingLeft: 22, margin: "0 0 12px" }}>
          <li style={li}><strong>Player value</strong> comes from Community Grades, built from fans&apos; scouting evaluations.</li>
          <li style={li}><strong>Team logic</strong> comes from each front office&apos;s draft history and its roster needs.</li>
          <li style={li}><strong>What fans picked</strong> for that team in the Draft Sim pulls on the board too, so the sims fans run each week shape the next mock.</li>
        </ul>
        <p style={p}>
          The upcoming draft&apos;s order is projected from the current standings. Trades the sim makes are marked as sim trades; real traded picks
          show the team they came from.
        </p>

        <h2 id="community-grades" style={h2}>Community Grades</h2>
        <p style={p}>
          Community Grades and rankings come from the scouting evaluations fans submit on each player&apos;s page: an overall grade plus the
          strengths and weaknesses they see on film. They update as new evaluations come in, so the{" "}
          <Link to="/community/2027" style={a}>community big board</Link> reflects what fans think now, not at one point in the season.
        </p>

        <h2 id="draft-sim" style={h2}>The Draft Sim</h2>
        <p style={p}>
          The <Link to="/draftsim" style={a}>Draft Sim</Link> is a free NFL mock draft simulator. Pick any team (or several), draft up to seven rounds,
          make trades and get graded. The other teams draft the way their front offices do: by the community board, positional value and each staff&apos;s
          own draft history.
        </p>

        <h2 id="cite" style={h2}>Citing and linking We-Draft.com</h2>
        <p style={p}>
          Writers, podcasters and creators are welcome to quote and cite our mock drafts, Community Grades, rankings and Draft Sim numbers, and to use our graphics.
          Please credit <strong>We-Draft.com</strong> and link to the page you&apos;re citing.
        </p>
        <ul style={{ paddingLeft: 22, margin: "0 0 12px" }}>
          <li style={li}>
            <strong>Link a week that won&apos;t change.</strong> The mock draft updates every week. Its Share button also gives that week&apos;s own link
            (like <code>we-draft.com/mocks/2027/2026-12-22</code>), so your readers see the picks you wrote about.
          </li>
          <li style={li}><strong>Link one pick.</strong> Click or tap a pick&apos;s number to copy a link straight to it.</li>
          <li style={li}>
            <strong>Use our graphics.</strong> Mock draft cards, rankings and other graphics can be used in articles, videos and posts.
            Keep the We-Draft.com watermark on them and credit or link us where you can.
          </li>
          <li style={li}><strong>Link a player.</strong> Every prospect has a page with his Community Grade, scouting reports and where he lands in our mock.</li>
        </ul>

        <h2 id="contact" style={h2}>Contact</h2>
        <p style={p}>For questions, corrections or quotes, reach us on social:</p>
        <ul style={{ paddingLeft: 22, margin: 0 }}>
          {SOCIAL.map(([name, href, handle]) => (
            <li key={name} style={li}>{name}: <a href={href} target="_blank" rel="noopener noreferrer" style={a}>{handle}</a></li>
          ))}
        </ul>
      </div>
    </>
  );
}
