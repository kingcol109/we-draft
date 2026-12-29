// src/utils/prospectSim/phone.js — the phone (Prospect Sim, optional).
//
// Texts from his mom, friends, his agent, scouts, reporters — most just
// color, some decisions that move his stock. About one most weeks, never
// the same one twice in a run, and each has a few wordings (user,
// 2026-12-19: "add a lot of variation"). Turned on or off at the start.
// Tweak freely. Fields:
//   id, from, initials, color (avatar)
//   text              the message, or a list of wordings (one is picked).
//                     {name} {last} {school} {pos} {range} and the talk
//                     variables (stats.js talkVars: {statLine} {stat1}
//                     {trend} {rank} {round} …) fill in
//   weight            how often (1 = normal; 0 = off)
//   fromWeek/toWeek   calendar weeks it can arrive (1–16)
//   trend             "up" | "down": only while his stock's heading that way
//   after             free-week activities that bring it on (×5)
//   only / not / tags storyline filters (events.js rules)
//   choices           [{ label, reply, effect }] — the user's reply
//   ignore            the effect if it's left unanswered when the week ends
//   effect            for a message with no choices (applied when it arrives)
// Effects: stock, interest (all interested teams), attrs, flag, odds.
import { makeRng } from "./core.js";
import { trendOf } from "./stats.js";

const MOM = { from: "Mom", initials: "M", color: "#c2577a" };
const BRO = { from: "Little Bro", initials: "LB", color: "#4b8bd6" };
const AGENT = { from: "Marcus (Agent)", initials: "MH", color: "#1b3156" };
const BEST = { from: "Best Friend", initials: "BF", color: "#d67b4b" };
const MATE = { from: "Old Teammate", initials: "OT", color: "#6c8a3a" };
const QB1 = { from: "Your Old QB", initials: "QB", color: "#2e6b8a" };
const COACH = { from: "College Coach", initials: "HC", color: "#2e6b5e" };
const POSCOACH = { from: "Position Coach", initials: "PC", color: "#3e5f8a" };
const TRAINER = { from: "Trainer", initials: "TR", color: "#3a7ca5" };
const SCOUT = { from: "Team Scout", initials: "SC", color: "#24406b" };
const UNKNOWN = { from: "Unknown Number", initials: "?", color: "#555" };
const REPORTER = { from: "Reporter", initials: "RP", color: "#8a6d2e" };
const DM = { from: "Instagram DM", initials: "IG", color: "#a04bd6" };
const GRANDMA = { from: "Grandma", initials: "G", color: "#b0607e" };
const DAD = { from: "Dad", initials: "D", color: "#5b6f8a" };
const EX = { from: "Your Ex", initials: "EX", color: "#7a4b6b" };
const BARBER = { from: "Your Barber", initials: "B", color: "#6b5a3a" };
const RECRUIT = { from: "A Recruit", initials: "HS", color: "#4b7a6b" };

export const MESSAGES = [
  // ── Family
  { id: "mom-proud", ...MOM, text: ["Saw your name on the TV this morning baby. So proud of you. Call me when you can ❤️", "Your aunt sent me a video of you running. I watched it 11 times. Call your mother.", "Proud of you. That's it. That's the text ❤️"],
    choices: [
      { label: "Call her tonight", reply: "Talked for an hour. Needed that.", effect: {} },
      { label: "\"Love you, busy week, call soon\"", reply: "\"Ok baby. Eat something green.\"", effect: {} },
    ] },
  { id: "mom-stats", ...MOM, text: ["Baby the man on the radio said {statLine}!! I told him I know 😂", "A lady at church read me your stats. {stat1}! I said that's MY son."] },
  { id: "mom-trend-up", ...MOM, trend: "up", text: ["Everybody at work says you're going up!! {trend}! I don't know what it means but I'm screaming", "Your cousin says you're {trend}. Is that good? It sounds good 🙏"] },
  { id: "mom-trend-down", ...MOM, trend: "down", text: ["I saw something online I didn't like. Don't read it. You're my baby and you're going to be fine.", "People online don't know you. I know you. Call me."] },
  { id: "grandma", ...GRANDMA, text: ["Your grandma watched your workout video 40 times. She says you're too skinny.", "Grandma here. Your mother showed me how to text. Eat more. Love you."] },
  { id: "dad-advice", ...DAD, text: ["Proud of you. Don't let them see you sweat in those interviews.", "Talked to some guys who know football. They say {stat1} is real production. Keep it up.", "Your old man is proud. Don't get a big head."],
    choices: [
      { label: "\"Thanks, Pop\"", reply: "\"👍\" (He doesn't do emojis. This is big.)", effect: {} },
      { label: "Ask him to come to your pro day", reply: "\"Already took off work.\"", effect: {} },
    ] },
  { id: "brother-tickets", ...BRO, text: ["yo can u get me and the boys tickets to the draft. like 9 tickets", "bro when u get drafted can u buy me a jet ski. asking for me", "do u get free cleats now. asking for 4 people"],
    choices: [
      { label: "\"I got you\"", reply: "\"BRO 🐐🐐🐐\"", effect: {} },
      { label: "\"Let me get drafted first\"", reply: "\"fair lol\"", effect: {} },
    ] },
  { id: "brother-stats", ...BRO, text: ["bro ur stats are on a fantasy app?? {stat1}. im drafting u in every league", "my whole class knows ur {statLine} line. i'm famous now too"] },
  // ── Friends and teammates
  { id: "teammate-party", ...MATE, tags: ["character"], text: ["Big party this weekend back at {school}. Everybody's asking if you're coming 👀", "The guys are doing a reunion night at {school}. You in?"],
    choices: [
      { label: "Go — you earned it", reply: "Good night. Maybe too good.", effect: { odds: [0.7, {}, { stock: -4, flag: "partyPhotos" }] } },
      { label: "Stay in and work", reply: "\"Respect. Boring, but respect.\"", effect: {} },
    ] },
  { id: "teammate-trend", ...MATE, trend: "up", text: ["Bro you're {trend}?? The group chat is going crazy 😭", "Saw you're No. {rank} on the board now. Remember us little people."] },
  { id: "qb-shoutout", ...QB1, text: ["Told a scout today you were the most reliable guy I ever played with. Meant it.", "A team asked me about you. I said {stat1} doesn't even tell the story.", "If you go before me I'm never letting you live it down. Proud of you."] },
  { id: "best-friend", ...BEST, text: ["how u holding up for real. this process looks exhausting", "u good? haven't heard from u in a minute", "real talk, how are u. not the draft. u."],
    choices: [
      { label: "\"Honestly? Tired.\"", reply: "\"Take a day. You're allowed.\"", effect: {} },
      { label: "\"Locked in 🔒\"", reply: "\"that's my guy\"", effect: {} },
    ] },
  { id: "best-friend-down", ...BEST, trend: "down", text: ["saw u slipped a little. it's march. nobody remembers march.", "those draft people don't know u like i do. stay up"] },
  { id: "ex-text", ...EX, fromWeek: 3, text: ["hey stranger. saw you on tv 👀", "congrats on everything. we should catch up"],
    choices: [
      { label: "Leave it on read", reply: "", effect: {} },
      { label: "\"Thanks, appreciate it\"", reply: "\"of course 😊\" (Your agent sighs somewhere.)", effect: {} },
    ] },
  { id: "barber", ...BARBER, text: ["Got you this week for the combine cut. On the house. Gotta look right on TV.", "Draft-night fade is booked. Don't let nobody else touch your head."] },
  { id: "recruit-dm", ...RECRUIT, text: ["Hey I'm a junior at your old high school. You're the reason I play {pos}. Any advice?", "My coach showed us your tape. {stat1}!! How do you train in the offseason?"],
    choices: [
      { label: "Send him a real answer", reply: "He posts the screenshot. People love it.", effect: { odds: [0.5, { stock: 1 }, {}] } },
      { label: "\"Keep working 💪\"", reply: "\"Thank you!!\"", effect: {} },
    ] },
  // ── Agent and business
  { id: "agent-check", ...AGENT, weight: 1.2, text: ["Weekly check-in: teams have you {range}. Keep stacking good weeks.", "Where we are: No. {rank} on the We-Draft.com board, {range}. We keep climbing.", "Quick update: {range}. Your {stat1} keeps coming up in my calls."] },
  { id: "agent-trend-up", ...AGENT, trend: "up", text: ["You're {trend}. My phone hasn't stopped. Don't change anything.", "Momentum. {trend}. Teams that ignored my calls in January are calling me now."] },
  { id: "agent-trend-down", ...AGENT, trend: "down", text: ["We're {trend}. It's noise until it isn't. Let's talk about what we can control.", "Not panicking. {trend} in the spring means nothing if April goes right."],
    choices: [
      { label: "\"Get me in front of more teams\"", reply: "\"On it. Two calls tomorrow.\"", effect: { interest: 2 } },
      { label: "\"I'll fix it on the field\"", reply: "\"That's the answer I wanted.\"", effect: {} },
    ] },
  { id: "agent-shoe", ...AGENT, fromWeek: 3, text: ["Shoe company wants to sign you now. Decent money. If you go high, we could get way more later.", "Got a shoe offer on the table. Smaller than I want. Your call."],
    choices: [
      { label: "Sign it now", reply: "\"Done. Money's money.\"", effect: {} },
      { label: "Wait for the draft", reply: "\"Bet on yourself. I like it.\"", effect: { flag: "betOnSelf" } },
    ] },
  { id: "agent-card", ...AGENT, fromWeek: 4, text: ["Trading card company wants an autograph deal. They want 500 signatures by Friday.", "Card deal came in. It's a lot of signing."],
    choices: [
      { label: "Sign the deal", reply: "Your hand hurts. Your bank account doesn't.", effect: {} },
      { label: "Pass for now", reply: "\"Smart. Your value goes up after the draft.\"", effect: {} },
    ] },
  { id: "agent-numbers", ...AGENT, text: ["Every team's analytics people are looking at the same thing: {statLine}. That plays.", "One GM asked me if {stat2} was a typo. I said turn on the tape."] },
  // ── Coaches and trainers
  { id: "coach-congrats", ...COACH, text: ["Proud of how you're handling all this. Whatever you need, my phone's on.", "Had three teams in my office this week asking about you. I told them the truth: you're the real deal.", "Coach here. You represent {school} the right way. Keep it up."] },
  { id: "coach-stats", ...COACH, text: ["Scouts keep asking about {stat1}. I keep telling them it should have been more — we didn't throw you the ball enough.", "Told a team your {statLine} came against our toughest schedule in years."] },
  { id: "poscoach", ...POSCOACH, text: ["Watch your hands on the drills this week. They'll film everything.", "Remember what we worked on. Eyes, feet, then hands. Every rep.", "I've coached a lot of {posWord}s. You're top three. Don't tell the others."] },
  { id: "trainer-push", ...TRAINER, toWeek: 11, text: ["Want to add a Saturday session? Extra work, extra tired.", "Got a track open Sunday morning. 6am. You in?"],
    choices: [
      { label: "Add it", reply: "\"That's what I like to hear.\"", effect: { attrs: { explosiveness: 1 } } },
      { label: "Rest instead", reply: "\"Smart. Recover.\"", effect: {} },
    ] },
  { id: "trainer-speed", ...TRAINER, after: ["speed"], text: ["Your splits this week were the best I've seen from you. Keep that knee drive.", "Watched your sprint film back. The first 10 is there. Now the top end."] },
  { id: "trainer-agility", ...TRAINER, after: ["agility"], text: ["Your hips are opening up. Cone times dropping every week.", "Plant foot was right today. That's a combine cut."] },
  { id: "trainer-lift", ...TRAINER, after: ["weights"], text: ["You moved the bar fast today. That's what they want to see.", "Strength's coming. Don't max out before Indy."] },
  // ── Scouts and teams
  { id: "scout-text", ...UNKNOWN, fromWeek: 6, text: ["This is an area scout. Off the record — how's the body feeling? Honest answer.", "Scout here. Don't tell anyone I texted. Anything we should know before your visit?"],
    choices: [
      { label: "Honest: a little banged up", reply: "\"Appreciate the honesty. That goes a long way with us.\"", effect: { interest: 3 } },
      { label: "\"Never felt better\"", reply: "\"Good to hear.\" (They have your medicals.)", effect: { odds: [0.5, { interest: 2 }, { interest: -3 }] } },
      { label: "Don't answer", reply: "", effect: {} },
    ] },
  { id: "scout-follow", ...SCOUT, fromWeek: 9, text: ["We liked what we saw. Keep your phone on in April.", "Our GM asked about you by name this week. That doesn't happen a lot."], effect: { interest: 3 } },
  { id: "scout-stats", ...SCOUT, fromWeek: 5, text: ["Our analytics guy has you as a top-five {posWord} by the numbers. {stat1} stood out.", "Pulled your season: {statLine}. The production is real."], effect: { interest: 2 } },
  { id: "scout-trend-down", ...SCOUT, fromWeek: 5, trend: "down", text: ["Don't read the noise. We grade the tape, not the mock drafts.", "You've dropped on some boards. Not ours."], effect: { interest: 2 } },
  // ── Media and the internet
  { id: "reporter-rumor", ...REPORTER, fromWeek: 9, text: ["Hearing you bombed one of your interviews. Want to comment before we run it?", "Sources say a team has concerns about your medicals. Comment?"],
    choices: [
      { label: "\"No comment\"", reply: "They ran it anyway. Small story.", effect: { stock: -1 } },
      { label: "Push back on the record", reply: "Your quote made the story.", effect: { odds: [0.55, { stock: 2 }, { stock: -3 }] } },
    ] },
  { id: "reporter-feature", ...REPORTER, text: ["Doing a feature on {school}'s draft class. Five minutes on the phone?", "Writing a piece on the {posWord} class. Got time for a quote?"],
    choices: [
      { label: "Do the interview", reply: "Nice piece. Your mom framed it.", effect: { odds: [0.75, { stock: 1 }, { stock: -1 }] } },
      { label: "Decline", reply: "", effect: {} },
    ] },
  { id: "fan-dm", ...DM, text: ["bro is NOT a top 100 guy 💀 enjoy day 3", "{stat1}?? against who lmao", "overrated. my cousin would cook u"],
    choices: [
      { label: "Screenshot it for motivation", reply: "It's your lock screen now.", effect: {} },
      { label: "Clap back", reply: "It got 20k likes. Teams saw it too.", effect: { odds: [0.4, { stock: 1 }, { stock: -2 }] } },
    ] },
  { id: "fan-love", ...DM, text: ["Been following you since high school. Can't wait to see you on Sundays 🙏", "My son wears your number. He's 7. He thinks you're the best player in the world."] },
  { id: "dm-trend-up", ...DM, trend: "up", text: ["ok i was wrong about u. {trend}. respect", "ur everywhere now lol. {trend}. bandwagon here"] },
  { id: "social-followers", ...DM, after: ["social"], text: ["Your post hit 400k views. Brands are in your DMs.", "Bro your highlight video is on every draft page rn"] },
  { id: "media-producer", ...REPORTER, after: ["media"], text: ["Producer here — loved having you on. Can we have you back on draft week?", "Our show wants you back. The clip of you talking {stat1} did numbers."] },
];

// A week's text is likely, not certain.
export const PHONE_CHANCE = 0.6;
const AFTER_PULL = 5;

// Messages arriving in a week: [message] (seeded, no repeats, within weeks),
// its wording picked.
export function drawMessages(run, weekN, deck = MESSAGES) {
  const rng = makeRng(run.seed + 4243 * weekN);
  if (rng.next() > PHONE_CHANCE) return [];
  const seen = new Set((run.phone?.messages || []).map((m) => m.id));
  const tags = run.storylineTags || [];
  const trend = run.stock ? trendOf(run).dir : "flat";
  const last = (run.weekLog || []).slice(-1)[0];
  const lastAct = last && last.wi === run.wi - 1 ? last.activity : null;
  const pool = deck.filter((m) => (m.weight ?? 1) > 0 && !seen.has(m.id)
    && (!m.fromWeek || weekN >= m.fromWeek) && (!m.toWeek || weekN <= m.toWeek)
    && (!m.trend || m.trend === trend) && (!m.after || m.after.includes(lastAct))
    && (!m.only || m.only.includes(run.storyline)) && !(m.not || []).includes(run.storyline));
  if (!pool.length) return [];
  const m = rng.weighted(pool, (x) => (x.weight ?? 1) * ((x.tags || []).some((t) => tags.includes(t)) ? 3 : 1) * (x.after ? AFTER_PULL : 1) * (x.trend ? 1.5 : 1));
  const text = Array.isArray(m.text) ? m.text[Math.floor(rng.next() * m.text.length)] : m.text;
  return [{ ...m, text }];
}
