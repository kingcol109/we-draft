import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, query, where, orderBy } from "firebase/firestore";
import { db } from "../firebase";
import { Helmet } from "react-helmet-async";
import Logo1 from "../assets/Logo1.png";
import LoadingSpinner from "../components/LoadingSpinner";
import MarginSidebars from "../components/MarginSidebars";
import { loadWeeklyMockNews } from "../utils/weeklyMockNews";
import { loadRiserNews } from "../utils/risers";
import { loadPerfNews } from "../utils/seniorBowlPerf";
import { loadClassIntroNews } from "../utils/classIntro";
import { loadEarlyLookNews, EARLY_LOOK } from "../utils/earlyLook";
import { loadPlayerHubNews } from "../utils/playerHubs";
import { isSiteUpdate } from "../utils/siteUpdates";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";

export default function News() {
  const [news, setNews] = useState([]);
  const [loading, setLoading] = useState(true);
  // Site updates (utils/siteUpdates.js) are in the list but hidden until
  // this filter's turned on.
  const [showSiteUpdates, setShowSiteUpdates] = useState(false);
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  const contentRef = useRef(null);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  useEffect(() => {
    const fetch = async () => {
      try {
        const [newsSnap, articlesSnap, weeklyItems, riserItems, perfItems, introItems, earlyItems, hubItems] = await Promise.all([
          getDocs(query(collection(db, "news"), where("active", "==", true), orderBy("publishedAt", "desc"))),
          getDocs(query(collection(db, "articles"), where("status", "==", "published"), orderBy("publishedAt", "desc"))),
          loadWeeklyMockNews(),
          loadRiserNews(),
          loadPerfNews(),
          // Both empty until released in Admin → Content.
          loadClassIntroNews(),
          loadEarlyLookNews(),
          // Released Player News hubs (utils/playerHubs.js), one item each.
          loadPlayerHubNews(),
        ]);

        const newsItems = newsSnap.docs.map((d) => ({ id: d.id, type: "news", ...d.data() }));
        const articleItems = articlesSnap.docs.map((d) => ({ id: d.id, type: "article", ...d.data() }));

        // Reverse chronological — unchanged.
        const combined = [...newsItems, ...articleItems, ...weeklyItems, ...riserItems, ...perfItems, ...introItems, ...earlyItems, ...hubItems].sort((a, b) =>
          (b.publishedAt?.toMillis?.() || 0) - (a.publishedAt?.toMillis?.() || 0)
        );

        setNews(combined);
      } catch (err) { console.error("Error fetching news:", err); }
      finally { setLoading(false); }
    };
    fetch();
  }, []);

  const siteUpdateCount = news.filter(isSiteUpdate).length;
  const shown = showSiteUpdates ? news : news.filter((n) => !isSiteUpdate(n));

  // Group by month
  const grouped = shown.reduce((acc, item) => {
    const date = item.publishedAt?.toDate?.();
    const key = date ? date.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "Other";
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  return (
    <>
      <style>{`
        .wd-news-card { transition: transform 0.15s ease, box-shadow 0.15s ease; }
        .wd-news-card:hover { transform: translateY(-3px); box-shadow: 0 8px 20px rgba(0,0,0,0.1); }
      `}</style>
      <Helmet>
        <title>News | We-Draft</title>
      </Helmet>

      <div ref={contentRef} style={{ maxWidth: "1000px", margin: "0 auto", padding: isMobile ? "12px 10px 60px" : "24px 20px 60px", fontFamily: "'Arial Black', Arial, sans-serif" }}>

        {/* ===== Header ===== */}
        <div style={{ marginBottom: "24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
            <img src={Logo1} alt="We-Draft" style={{ height: isMobile ? "22px" : "28px", objectFit: "contain" }} />
            <div style={{ fontSize: isMobile ? "20px" : "28px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", color: BLUE }}>
              News
            </div>
          </div>
          <div style={{ height: "3px", width: "160px", background: BLUE, borderRadius: "2px", marginBottom: "3px" }} />
          <div style={{ height: "3px", width: "160px", background: GOLD, borderRadius: "2px" }} />
        </div>

        {/* ===== Filter: site updates, off to start ===== */}
        {siteUpdateCount > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "-10px", marginBottom: "20px" }}>
            <button type="button" role="switch" aria-checked={showSiteUpdates} onClick={() => setShowSiteUpdates((v) => !v)}
              style={{ display: "inline-flex", alignItems: "center", gap: "8px", border: `2px solid ${showSiteUpdates ? BLUE : "#dde3ec"}`, background: showSiteUpdates ? BLUE : "#fff", color: showSiteUpdates ? "#fff" : BLUE, borderRadius: "999px", padding: "6px 14px", fontFamily: "inherit", fontWeight: 900, fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.06em", cursor: "pointer" }}>
              <span aria-hidden="true" style={{ width: "14px", height: "14px", borderRadius: "4px", border: `2px solid ${showSiteUpdates ? "#fff" : "#b6c2d3"}`, background: showSiteUpdates ? GOLD : "transparent", boxSizing: "border-box" }} />
              Site Updates ({siteUpdateCount})
            </button>
          </div>
        )}

        {/* ===== Content ===== */}
        {loading ? (
          <LoadingSpinner label="Loading" size={28} minHeight="200px" />
        ) : shown.length === 0 ? (
          <div style={{ padding: "60px", textAlign: "center", color: "#bbb", fontStyle: "italic", fontSize: "14px" }}>
            No news available.
          </div>
        ) : (
          Object.entries(grouped).map(([month, items]) => (
            <div key={month} style={{ marginBottom: "32px" }}>

              {/* Month header */}
              <div style={{ marginBottom: "14px" }}>
                <div style={{ fontSize: isMobile ? "13px" : "15px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: BLUE, marginBottom: "4px" }}>
                  {month}
                </div>
                <div style={{ height: "2px", background: BLUE, borderRadius: "1px" }} />
              </div>

              {/* Cards */}
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, 1fr)", gap: "16px" }}>
                {items.map((n) => {
                  const date = n.publishedAt?.toDate?.();
                  const dayStr = date?.toLocaleDateString(undefined, { month: "short", day: "numeric" });
                  const href = n.href || (n.slug ? `/news/${n.slug}` : null);
                  const accent = n.type === "article" ? GOLD : BLUE;

                  const card = (
                    <div style={{ height: "5px", background: accent }} />
                  );

                  // A post from Instagram (its gallery): its first slide beside the title.
                  const thumb = (n.gallery || []).find((g) => g.type === "image")?.url;
                  const body = (
                    <div style={{ padding: "16px 18px", display: thumb ? "flex" : "block", gap: "14px", alignItems: "center" }}>
                      {thumb && <img src={thumb} alt="" loading="lazy" style={{ width: "72px", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: "8px", flexShrink: 0, border: "1px solid #eee" }} />}
                      <div style={{ minWidth: 0 }}>
                      {dayStr && (
                        <div style={{ marginBottom: "10px" }}>
                          <span style={{ fontSize: "11px", fontWeight: 700, color: "#aaa" }}>{dayStr}</span>
                          {n.type === "weeklyMock" && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.08em" }}>Weekly Mock</span>}
                          {n.type === "risers" && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.08em" }}>Draft Risers</span>}
                          {n.type === "seniorBowl" && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.08em" }}>Senior Bowl</span>}
                          {n.type === "classIntro" && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.08em" }}>Class of 2030</span>}
                          {n.type === "earlyLook" && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.08em" }}>{EARLY_LOOK.name}</span>}
                          {n.type === "playerHub" && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.08em" }}>Player News</span>}
                          {isSiteUpdate(n) && <span style={{ marginLeft: "8px", fontSize: "10px", fontWeight: 900, color: GOLD, textTransform: "uppercase", letterSpacing: "0.08em" }}>Site Update</span>}
                        </div>
                      )}

                      <div style={{ color: BLUE, fontWeight: 900, fontSize: "16px", textTransform: "uppercase", letterSpacing: "0.02em", lineHeight: 1.3, marginBottom: n.summary ? "6px" : 0 }}>
                        {n.title}
                      </div>

                      {n.summary && (
                        <p style={{ margin: 0, fontSize: "12px", fontWeight: 600, color: "#777", lineHeight: 1.5 }}>
                          {n.summary}
                        </p>
                      )}
                      </div>
                    </div>
                  );

                  const cardStyle = {
                    display: "block", background: "#fff", borderRadius: "12px",
                    border: "2px solid #eee", overflow: "hidden", textDecoration: "none",
                  };

                  return href ? (
                    <Link key={n.slug || n.id} to={href} className="wd-news-card" style={cardStyle}>
                      {card}
                      {body}
                    </Link>
                  ) : (
                    <div key={n.slug || n.id} style={cardStyle}>
                      {card}
                      {body}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      <MarginSidebars contentRef={contentRef} isMobile={isMobile} horizontalPadding={20} />
    </>
  );
}
