// src/pages/PrivacyPolicy.jsx
import LegalPageLayout from "../components/LegalPageLayout";

// Mediavine's required privacy policy language, VERBATIM (help.mediavine.com/
// privacy-policy-language, "UPDATED ON 05/09/2022"; required for launch —
// their dashboard's Privacy Policy Health Check looks for this exact text,
// heading and version number included). Don't edit it; replace it whole if
// Mediavine publishes a new version.
const MEDIAVINE_PRIVACY_HTML = `<h3>Mediavine Programmatic Advertising (Ver 1.1)</h3><br><p>The Website works with Mediavine to manage third-party interest-based advertising appearing on the Website. Mediavine serves content and advertisements when you visit the Website, which may use first and third-party cookies. A cookie is a small text file which is sent to your computer or mobile device (referred to in this policy as a “device”) by the web server so that a website can remember some information about your browsing activity on the Website.</p><br><p>First party cookies are created by the website that you are visiting. A third-party cookie is frequently used in behavioral advertising and analytics and is created by a domain other than the website you are visiting. Third-party cookies, tags, pixels, beacons and other similar technologies (collectively, “Tags”) may be placed on the Website to monitor interaction with advertising content and to target and optimize advertising. Each internet browser has functionality so that you can block both first and third-party cookies and clear your browser’s cache. The "help" feature of the menu bar on most browsers will tell you how to stop accepting new cookies, how to receive notification of new cookies, how to disable existing cookies and how to clear your browser’s cache. For more information about cookies and how to disable them, you can consult the information at <a href="https://www.allaboutcookies.org/manage-cookies/" target="_blank" rel="noreferrer noopener nofollow">All About Cookies</a>.</p><br><p>Without cookies you may not be able to take full advantage of the Website content and features. Please note that rejecting cookies does not mean that you will no longer see ads when you visit our Site. In the event you opt-out, you will still see non-personalized advertisements on the Website.</p><br><p>The Website collects the following data using a cookie when serving personalized ads:</p><br><ul><li>IP Address</li><li>Operating System type</li><li>Operating System version</li><li>Device Type</li><li>Language of the website</li><li>Web browser type</li><li>Email (in hashed form)</li></ul><br><p>Mediavine Partners (companies listed below with whom Mediavine shares data) may also use this data to link to other end user information the partner has independently collected to deliver targeted advertisements. Mediavine Partners may also separately collect data about end users from other sources, such as advertising IDs or pixels, and link that data to data collected from Mediavine publishers in order to provide interest-based advertising across your online experience, including devices, browsers and apps. This data includes usage data, cookie information, device information, information about interactions between users and advertisements and websites, geolocation data, traffic data, and information about a visitor’s referral source to a particular website. Mediavine Partners may also create unique IDs to create audience segments, which are used to provide targeted advertising.</p><br><p>If you would like more information about this practice and to know your choices to opt-in or opt-out of this data collection, please visit <a href="https://thenai.org/opt-out/" target="_blank" rel="noreferrer noopener nofollow">National Advertising Initiative opt out page</a>. You may also visit <a href="http://optout.aboutads.info/#/" target="_blank" rel="noreferrer noopener nofollow">Digital Advertising Alliance website</a> and <a href="http://optout.networkadvertising.org/#" target="_blank" rel="noreferrer noopener nofollow">Network Advertising Initiative website</a> to learn more information about interest-based advertising. You may download the AppChoices app at <a href="https://youradchoices.com/appchoices" target="_blank" rel="noreferrer noopener nofollow">Digital Advertising Alliance’s AppChoices app</a> to opt out in connection with mobile apps, or use the platform controls on your mobile device to opt out.</p><br><p>For specific information about Mediavine Partners, the data each collects and their data collection and privacy policies, please visit <a href="https://www.mediavine.com/ad-partners/" target="_blank" rel="noreferrer noopener nofollow">Mediavine Partners</a>.</p>`;

const sections = [
  {
    id: "overview",
    heading: "1. Overview",
    body: [
      { type: "p", text: "This Privacy Policy explains what information We-Draft.com (\"We-Draft,\" \"we,\" \"us\") collects, how we use it, and the choices you have. It applies to everyone who visits or creates an account on the Service." },
    ],
  },
  {
    id: "information-we-collect",
    heading: "2. Information We Collect",
    body: [
      { type: "p", text: "Account information — when you create an account, we (through Firebase Authentication) collect your email address and, if you sign up or sign in with Google, your Google account's name and profile photo. If you sign up with email/password instead, we never see or store your raw password — that's handled directly by our authentication provider." },
      { type: "p", text: "Content you provide — your username, scouting evaluations and grades, per-game notes, community board posts and comments, mock draft boards, We-Pick predictions, friend codes/connections, and anything else you submit through the Service." },
      { type: "p", text: "Usage & device information — pages you visit, features you use, general location (city/region level, inferred from IP address), device/browser type, and referring pages, collected automatically through analytics tools described below." },
      { type: "p", text: "Cookies and similar technologies — see our Cookie Policy for details." },
    ],
  },
  {
    id: "how-we-use",
    heading: "3. How We Use Information",
    body: [
      {
        type: "ul",
        items: [
          "Operate the Service — create and secure your account, save and display your evaluations, boards, and predictions, and compute community stats, standings, and badges.",
          "Improve the Service — understand which features people use (via aggregated analytics) so we can fix what's broken and build what's useful.",
          "Communicate with you — respond to support requests, and, if applicable, send account-related notices.",
          "Keep the Service safe — enforce our Terms of Service and Community Guidelines, and detect abuse.",
          "Show advertising — support the free Service with ads served by our advertising partners (see Advertising below).",
        ],
      },
    ],
  },
  {
    id: "cookies-analytics",
    heading: "4. Cookies & Analytics",
    body: [
      { type: "p", text: "We use Firebase Authentication to keep you signed in, and analytics tools — including Google Analytics and Vercel Analytics — to understand traffic and usage patterns in aggregate. These tools may use cookies or similar technologies. See our Cookie Policy for the full list and your choices." },
    ],
  },
  {
    id: "advertising",
    heading: "5. Advertising",
    body: [
      { type: "p", text: "We-Draft.com is supported by advertising. We work with third-party advertising partners, including Mediavine, to show ads on the Service. Members with an ad-free plan don't see these ads." },
      { type: "p", text: "Our advertising partners and the companies they work with (ad exchanges, advertisers, and measurement providers) may use cookies, web beacons, pixels, and similar technologies to collect information about your visits to We-Draft.com and other websites, such as your IP address, device and browser type, pages viewed, and ad interactions. They use it to show ads, measure how ads perform, prevent fraud, and, where permitted, show ads based on your interests." },
      { type: "p", text: "We don't sell your personal information for money. Some US state laws, however, treat sharing information with advertising partners for interest-based ads as a \"sale\" or \"sharing\" of personal information. Where those laws apply, you can opt out using the privacy or \"Do Not Sell or Share My Personal Information\" choices shown on the Service, or by turning on the Global Privacy Control (GPC) signal in your browser. Visitors in the EEA, UK, and Switzerland are asked for consent before ads use their information for personalization." },
      { type: "p", text: "You can also opt out of interest-based advertising from many companies at optout.aboutads.info, optout.networkadvertising.org, or (in the EU) youronlinechoices.eu, and limit ad tracking through your browser or device settings. Opting out doesn't stop ads from appearing; it means the ads you see are less likely to be based on your interests." },
      { type: "html", html: MEDIAVINE_PRIVACY_HTML },
    ],
  },
  {
    id: "sharing",
    heading: "6. How We Share Information",
    body: [
      { type: "p", text: "We don't sell your personal information for money. We share it only in these situations:" },
      {
        type: "ul",
        items: [
          "Service providers — companies that host and operate parts of the Service on our behalf, such as Google/Firebase (authentication, database, hosting) and analytics providers, under obligations to protect your data.",
          "Advertising partners — as described in the Advertising section above, our ad partners may collect information through cookies and similar technologies on the Service.",
          "Public by design — content you choose to make public (a public evaluation, a community board post, your username on a leaderboard) is visible to other visitors and users, that's the point of those features.",
          "Legal reasons — if required by law, subpoena, or legal process, or to protect the rights, property, or safety of We-Draft, our users, or the public.",
          "Business transfers — if We-Draft is ever involved in a merger, acquisition, or sale of assets, your information may be transferred as part of that transaction, subject to this Policy or a successor policy.",
        ],
      },
    ],
  },
  {
    id: "retention",
    heading: "7. Data Retention",
    body: [
      { type: "p", text: "We keep your account information and content for as long as your account is active. If you delete your account or ask us to remove your data, we'll delete or anonymize it within a reasonable time, except where we need to keep certain records to comply with the law, resolve disputes, or enforce our agreements." },
    ],
  },
  {
    id: "your-rights",
    heading: "8. Your Rights & Choices",
    body: [
      { type: "p", text: "You can review and update most of your account information directly on your profile page. You can also ask us to access, correct, or delete your personal information by contacting us at the email below — we'll respond as required by applicable law (which may grant you additional rights depending on where you live, such as under the GDPR or CCPA)." },
      { type: "p", text: "You can opt out of Google Analytics using its browser add-on, opt out of interest-based ads as described in the Advertising section, and control cookies through your browser settings — see our Cookie Policy for details." },
    ],
  },
  {
    id: "childrens-privacy",
    heading: "9. Children's Privacy",
    body: [
      { type: "p", text: "The Service is not directed to children under 13, and we don't knowingly collect personal information from anyone under 13. If you believe a child under 13 has created an account or provided us information, please contact us and we'll delete it." },
    ],
  },
  {
    id: "security",
    heading: "10. Security",
    body: [
      { type: "p", text: "We rely on our infrastructure providers' (Google Firebase, Vercel) security practices and apply reasonable measures of our own to protect your information. No method of transmission or storage is 100% secure, though, so we can't guarantee absolute security." },
    ],
  },
  {
    id: "changes",
    heading: "11. Changes to This Policy",
    body: [
      { type: "p", text: "We may update this Privacy Policy from time to time. If we make material changes, we'll update the \"Last updated\" date above and, where appropriate, provide additional notice." },
    ],
  },
  {
    id: "contact",
    heading: "12. Contact Us",
    body: [
      { type: "p", text: "Questions about this Privacy Policy, or want to exercise a data right described above? Reach us at privacy@we-draft.com." },
    ],
  },
];

export default function PrivacyPolicy() {
  return (
    <LegalPageLayout
      title="Privacy Policy"
      description="What information We-Draft.com collects, how it's used, and your choices."
      lastUpdated="December 16, 2026"
      intro="Your privacy matters to us. This policy explains what we collect through We-Draft.com, why, and the choices available to you."
      sections={sections}
    />
  );
}
