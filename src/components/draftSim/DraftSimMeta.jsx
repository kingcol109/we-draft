// src/components/draftSim/DraftSimMeta.jsx
//
// The Draft Sim pages' SEO tags — /draftsim, /draftsim/{team}, /draftsim/2028
// and /draftsim/2028/{team}, rendered alongside the page by App.js. The
// tags themselves come from utils/draftSim/meta.js, which the build also
// uses to write each page's static copy for link previews
// (scripts/buildDraftSimPreviewPages.mjs). Team names are the built-in ones
// (coachHistory NFL_TEAMS), so the tags are there before any data loads.
import { useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { simPage, simMeta, SIM_IMAGE_SIZE } from "../../utils/draftSim/meta";

export { simPage, simMeta };

export default function DraftSimMeta() {
  const page = simPage(useParams());
  const { title, description, url, image, images, imageAlt } = simMeta(page);
  // The main page's structured data (a team page's is TeamSimHub's, with
  // its live numbers): the sim as a free web app, its three images.
  const ld = page.team ? null : {
    "@context": "https://schema.org", "@type": "WebApplication", name: title, url, description,
    applicationCategory: "GameApplication", operatingSystem: "Any", isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    image: [images.wide, images.four3, images.square],
    publisher: { "@type": "Organization", name: "We-Draft.com", url: "https://we-draft.com" },
  };
  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={image} />
      <meta property="og:image:width" content={String(SIM_IMAGE_SIZE[0])} />
      <meta property="og:image:height" content={String(SIM_IMAGE_SIZE[1])} />
      <meta property="og:image:alt" content={imageAlt} />
      <meta property="og:site_name" content="We-Draft.com" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={image} />
      {ld && <script type="application/ld+json">{JSON.stringify(ld)}</script>}
    </Helmet>
  );
}
