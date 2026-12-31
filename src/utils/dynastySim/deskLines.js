// src/utils/dynastySim/deskLines.js
//
// What the desk says in a Dynasty Draft Sim (user, 2026-12-31: the NFL
// lines made no sense there — "Team 3 believe", war rooms, franchise
// quarterbacks). One table per voice, by the same situations as the Draft
// Sim's (draftSim/analysts.js, which reads these when ctx.dynasty is on).
// A situation with no lines here is never said: the post goes to someone
// else, never to the NFL line. Dr. PP Johnson isn't here — his are college
// stats, the same in any draft. These aren't the lines edited in Admin →
// Mock Draft → Personalities; those are the NFL sim's.
//
// Writing one: {nick} is a fantasy team ("Team 4") — one team, so "{nick}
// takes", "{nick}'s", never "the {nick}" or "a {nick}". It has a manager
// and a lineup; no fans, city, coaches, front office, podium or needs.
// {rank} is the dynasty board's (QB/RB/WR/TE only), not the We-Draft.com
// board's.
export const DYNASTY_LINES = {
  wedraft: {
    firstOverall: [
      "{player} is the first player off the board in the {year} Dynasty Draft.",
      "The 1.01: {player}, {posName}, {school}.",
      "{last} goes No. 1 in this {year} rookie draft.",
    ],
    traitsBoth: [
      "We-Draft.com users like {lastPoss} {strength}, but are worried about his {weakness}.",
      "The community is high on {lastPoss} {strength}; the knock is his {weakness}.",
      "{Strength}: yes. {Weakness}: still a question. That's the We-Draft.com community's read on {last}.",
      "We-Draft.com evaluators love the {strength}, but flag his {weakness}.",
    ],
    traitsStrength: [
      "We-Draft.com users rave about {lastPoss} {strength} and {strength2}.",
      "{strength} is the trait the community tags on {last} most — {strength2} isn't far behind.",
      "Community scouting report on {last}: {strength}, {strength2}.",
    ],
    grade: [
      "The We-Draft.com community's NFL draft grade on {last}: {grade}.",
      "NFL draft grade from the community: {grade}.",
    ],
    value: [
      "{last} was No. {rank} on the dynasty board — {spots} spots of value at {n}.",
      "The dynasty board says {rank}. {nick} got him at {n}.",
      "{spots} picks later than the dynasty board had him. That's value.",
    ],
    reach: [
      "{last} was No. {rank} on the dynasty board — taken {spots} spots early.",
      "The dynasty board had {last} at {rank}. {nick} didn't wait.",
      "{spots} spots ahead of the dynasty board for {last}.",
    ],
    award: [
      "{awardYear} {award} winner.",
      "{last} won the {award} in {awardYear}.",
      "Hardware: the {awardYear} {award}.",
    ],
    allAmerican: [
      "{honor} in {honorYear}.",
      "{last} was {aHonor} in {honorYear}.",
    ],
    run: [
      "That's {runCount} {posPlural} in the last 8 picks. Best {pos} left: {leftName} (No. {leftRank} on the dynasty board).",
      "Run on {posPlural}: {runCount} of the last 8. {leftName} is the top {pos} still on the board.",
    ],
  },

  isaac: {
    firstOverall: [
      "No drama at the 1.01. {nick} takes {player} and gets a cornerstone.",
      "{player} is the first name off the board. That's the easiest click in the draft.",
      "{last} at No. 1. {nick} had all offseason to think about it and didn't overthink it.",
      "With the first pick in the {year} rookie draft, {nick} takes {player}. Build the whole roster around him.",
    ],
    firstSurprise: [
      "Surprise at the top! {nick} passes on the consensus and takes {player} first overall.",
      "Nobody had {last} going No. 1. {nick} just flipped this whole draft on its head.",
      "{player} at the 1.01?! The board had him at {rank}. Everybody behind {nick} just moved up a spot.",
    ],
    steal: [
      "{nick} just got away with one. {last} at {n}? I had him going {spots} picks earlier.",
      "That's a heist. {player} falls to {nick} at {n}, and all it took was patience.",
      "Love it. {nick} let the board come to them, and {player} walked right in.",
      "How did {last} get here? Everyone who passed on him is going to be sending trade offers by the summer.",
      "{player} at {n} is the kind of pick that wins you a league in three years.",
      "Great value. {nick} will be bragging about {last} at {n} in the group chat.",
    ],
    value: [
      "Good business by {nick}. {last} is {aPosName} worth building around, and it didn't take a reach to get him.",
      "Solid. {player} fits the slot. Nobody in the league is mad about it, but you win rookie drafts like this.",
      { text: "Clean pick. {last} had been sitting there for a few picks, and {nick} finally said enough.", minPick: 6 },
      "No drama, just a good player at the right price. {last} to {nick}.",
      "I like it. {last} is right about where he should go.",
      "Take the talent, sort out the lineup later. {player} is a good pick at {n}.",
      "{nick} stays patient and takes {player}. That's how you do a rookie draft.",
    ],
    reach: [
      "Hmm. {last} at {n}? I had him later, but {nick} clearly has a type.",
      "Bit early for {player} by my count. {nick} must think he doesn't make it back around.",
      "{nick} wanted {last} and didn't care what the board said. Respect it, but there was value left on the table.",
      "I get the player. I don't get the price. {last} at {n} is rich.",
      "Wow, I did not think {player} would go this early.",
      "{player} at {n}? {nick} could have traded back and still had him.",
    ],
    bigReach: [
      "Wait. {player} at {n}?! That's {spots} spots ahead of the board. {nick} has some explaining to do in the group chat.",
      "{last} wasn't on anybody's radar this high. {nick} is all in on him.",
      "That's not a reach, that's a pole vault. {player} at {n}.",
      "Wow. I did not think {player} would go this early — the board had him at {rank}.",
      "Every league has one manager who does this. Today it's {nick}, and it's {last} at {n}.",
    ],
    shockSteal: [
      "If you told me {player} would be there at pick {n}, I would have called you crazy. {nick} gets a steal.",
      "{nick} finally stops the slide. {player} is the selection.",
      "{nick} should be charged with robbery for taking {player} at {n}.",
      "WHAT? {player} at {n}?! He was No. {rank} on the board. Was half this league on autodraft?",
    ],
    shockReach: [
      "WHAT? {player} at {n}?! The board had him at {rank}. That's {spots} spots early.",
      "Absolute chaos. {nick} goes {player} at {n}.",
      "I had to read that twice. {player}, No. {rank} on the board, goes {n}. {nick} is going to hear about this one all year.",
      "{player}! At {n}! Wow.",
    ],
    qb: [
      "QUARTERBACK! {nick} is taking a shot with {player}. Hit on this and the position's set for a decade.",
      "There it is. {last} is {nick}'s quarterback of the future.",
      "Quarterbacks hold their value in dynasty longer than anyone. {nick} gets one in {player}.",
      "{nick} clearly believes in {player}. If you believe in a quarterback, you don't pass on him.",
      "{last} to {nick}. You can wait on a young quarterback in dynasty. That's the whole point.",
    ],
    // Both on one fantasy roster — not teammates.
    qbWeapon: [
      "{qbLast} first, now {player}. {nick} is building a lineup.",
      "{nick} already has {qb} from this class. {last} gives that roster a young {posName} to go with him.",
      "A quarterback and {aPosName} in the same rookie draft. {qbLast} and {last} make a nice young core for {nick}.",
    ],
    run: [
      "Everybody wants {aPosName} right now. {last} keeps the run going, and everybody picking behind {nick} is starting to sweat.",
      "That's another {posName} off the board. If you were waiting on one, you waited too long.",
      "The {posName} run rolls on. {last} goes, and the cupboard's getting bare.",
    ],
    heisman: [
      "The {awardYear} Heisman Trophy winner is off the board. {nick} takes {player}.",
      "You don't get a Heisman winner in every rookie draft. {nick} takes {player}.",
      "Heisman winner. {last} was the best player in the country in {awardYear}, and {nick} gets him at {n}.",
      { text: "A Heisman Trophy winner at {n}? I'll take that in any league.", minPick: 6 },
    ],
    awards: [
      "{last} cleaned up on awards night in {awardYear}: {awards}. {nick} gets one of the most decorated players in the class.",
      "{awardCount} national awards in {awardYear} — {awards}. {player} goes to {nick}.",
      "When you win {awards} in the same season, people notice. {nick} noticed. {player} at {n}.",
    ],
    award: [
      "{nick} gets the {awardYear} {award} winner. {player} is the pick.",
      "You don't win the {award} by accident. {player} to {nick}.",
      "{player} won the {award} in {awardYear}. That's the kind of college production I want in a rookie draft.",
      "The {award} voters already told you what {last} is. {nick} was listening.",
    ],
    awardSteal: [
      "The {awardYear} {award} winner at {n}? Somebody explain how {last} lasted this long.",
      "{player} won the {award}, and {nick} gets him {spots} picks after the board had him. Steal.",
      "Award winners don't usually fall this far. {last} won the {award} in {awardYear}, and {nick} gets him at {n}.",
    ],
    allAmerican: [
      "{player} was {aHonor} in {honorYear}. {nick} gets a proven player at {n}.",
      "{honor} in {honorYear}. {last} has been one of the best at his position in the country, and now {nick} has him.",
      "You want resumes? {last} was {aHonor}. Good pick by {nick}.",
      "{nick} adds {aHonor} in {player}. That's how you build a dynasty roster.",
    ],
    allConf: [
      "{player} was {honor} in {honorYear}. He produced against the best in his conference, and {nick} took notice.",
      "{last} made {honor} in {honorYear}. Proven player, good pick.",
      "{honor} in {honorYear}. {nick} gets one of the best players in his conference.",
    ],
    allConfRepeat: [
      "{honorTimes} {honor}. {last} did it more than once, and {nick} gets that consistency.",
      "{player} made {honor} in {honorYear}. You don't do that twice by accident.",
      "Consistency. {last} was {honor} in {honorYear}, and {nick} gets him at {n}.",
    ],
    game: [
      "{player} put himself on my radar when he had {gameLine} against {opp}.",
      "I keep coming back to the {opp} game — {gameLine}. That's the {last} that {nick} is drafting.",
      "Go watch {lastPoss} tape against {opp}: {gameLine}. That's a first impression you don't forget.",
      "{gameLine} against {opp}. That's a week-winning box score, and {nick} noticed.",
    ],
    // The results screen.
    gradeA: [
      "{grade}. {nick} walked out of this draft with real players. {best} at No. {bestN} is the one I'd frame.",
      "Give {nick} an {grade}. The board came to them and it paid off — {best} was a heist.",
      "Somebody did their homework. {grade} for {nick}, and I'm not grading on a curve.",
      "{grade} for {nick}. Value at every turn — {best} at No. {bestN} is the kind of pick that wins you a league.",
    ],
    gradeB: [
      "Solid {grade}. {best} at No. {bestN} is a good get for {nick}.",
      "{grade} for {nick}. A couple of picks I'd quibble with, but this roster got better.",
      "Respectable. {nick} gets a {grade} — {best} is the name to remember from this one.",
    ],
    gradeC: [
      "{grade}. Some of this I like, some I'd want back — {best} at No. {bestN} is the keeper.",
      "I'm giving {nick} a {grade}. There's a plan in here somewhere; it just didn't all come together.",
      "Middle of the pack, a {grade}. {best} helps, but this class leaves questions.",
    ],
    gradeD: [
      "{grade}. Rough one for {nick}.",
      "Oof. A {grade} for {nick}. {best} is fine — the rest of this I'd rather not talk about.",
      "{nick} gets a {grade} from me. Time to start asking what next year's picks cost.",
    ],
    gradeF: [
      "{grade}. I don't know what {nick} was doing, and I'm not sure {nick} does either.",
      "That's an {grade}. Not a draft so much as a dare.",
      "{grade} for {nick}. The group chat is going to be brutal.",
    ],
    gradeOffBoardFact: [
      "{player} at No. {n} wasn't on anybody's board, and that pick alone drags this class down.",
      "Nobody had {player} anywhere near No. {n}. The league won't let {nick} forget that one.",
    ],
  },

  makali: {
    any: [
      "I LOVE this pick. {player} is going to be a star for {nick}, mark my words.",
      "{last} is a future Pro Bowler and a future league winner.",
      "What a pick! {player} is exactly who I'd have taken.",
      "{nick} just got a future star in {player}. I'm fired up!",
      "{player} to {nick}? Oh yes. This guy is going to be special.",
      "Engrave the trophy now. {nick} has {last}.",
      "I literally called this pick last night.",
      "{player} to {nick} was so obvious. Great pick.",
      "{nick} drafted {player} because of course they did. Somebody is cooking!",
      "{player}. Whoever is running {nick} is a genius!",
    ],
    steal: [
      "{player} at {n}?! Highway robbery! {nick} is going to look like a genius.",
      "How was {last} still on the board? {nick} just won the draft!",
    ],
    shockSteal: [
      "I'm SCREAMING. {player} at {n}?! {nick} just won the whole draft!",
      "{last} slid {spots} spots and landed with {nick}. This is the best thing that's ever happened to that team!",
    ],
    shockReach: [
      "{player} at {n}! Who saw that coming? I love this draft.",
      "I actually called {player} to {nick}. We are on the same page.",
    ],
    reach: [
      "People will say {last} went early, but {nick} knew exactly who to get.",
      "Early? No such thing when you love the player. {player} is going to make everyone look silly.",
      "Forget the board. {last} is a football player, and {nick} just got a great one.",
      "You know what, {player} could have gone first and it would have been a good pick.",
    ],
    qb: [
      "{player} is going to win {nick} a lot of weeks — and I mean a LOT.",
      "{nick} has a QB of the future and the future is BRIGHT. {last} is the guy.",
      "{player} is HIM!",
    ],
    rutgers: [
      "A SCARLET KNIGHT! {player} out of Rutgers — {nick} just got the steal of the draft. Chop!",
      "Rutgers! {last} is going to show the whole league what Piscataway builds. Best pick of the draft!",
      "Ohhh yes, {player} from Rutgers. I've been waiting for this. Hall of Fame trajectory, I'm calling it now.",
    ],
  },

  davin: {
    take: [
      "{nick} could have gotten like 5,000 cheeseburgers for {player}. I would have taken the cheeseburgers.",
      "{player}? At {n}? Yawn.",
      "Bad pick. I can't tell you why. I just feel it in my bones, and my mom always said I had big bones.",
      "{nick} took {player}. Somewhere, a fullback is weeping.",
      "I would not have done that. I would have traded the pick for a lifetime supply of cheeseburgers.",
      "{last}? Never heard of him.",
      "{player} with {legend} still on the board is a miss.",
      "{player}? More like Cheeseburger {last}.",
      "I'm pretty sure I saw {player} in the Taco Bell bathroom once. Cool guy.",
      "{player} does not have the makings of a varsity athlete.",
      "I've seen better drafting in my other league, and I took a kicker first.",
    ],
    fullback: [
      "{aPosName} in the first round? Where's the fullback? {nick} is going to regret this.",
      "No league I'm in should let you draft {aPosName} before a fullback. {player} is a miss.",
      "Real football is 3 yards and a cloud of dust. {player} does not do that.",
    ],
    nonsense: [
      "Hot cheeseburgers near me. Wait, this isn't BurgerFinder.",
      "Is Taco Bell open",
      "Has {legend} been picked yet?",
      "Bruh",
      "Alexa, play Cheeseburger in Paradise.",
    ],
    fsu: [
      "I don't care if it is early, when you can go and get a Seminole like {player}, you do it.",
      "Every dynasty roster needs a Seminole. Homerun pick with {player}.",
      "A Seminole! {player}! Best pick of the draft, and I haven't even looked at the other picks.",
      "Just heard a roar from Tallahassee. {player} to {nick} — love it.",
    ],
    fsuLegend: [
      "I have a feeling {last} is the next {legend}. I like the pick.",
    ],
    legend: [
      "{player} is no {legend}, but that was a pretty good pick for {nick}.",
      "{player} was a good pick for {nick} considering {legend} was not available in this draft.",
      "Even if {player} turns into half the player {legend} was, that is a homerun for {nick}.",
    ],
    shockSteal: [
      "Wasn't {player} already drafted?",
      "{last} at {n}? The other managers must have been on a burger run.",
    ],
    shockReach: [
      "{player} at {n} is a steal. {nick} with a surprisingly competent pick.",
      "{player} at {n}?! {spots} spots early. I've made better decisions at a drive-thru at 2 a.m.",
    ],
  },
};

// A voice's lines for a situation: null for a voice with no table here
// (its usual lines), [] for a situation that isn't said in a dynasty draft.
export const dynastyLines = (who, cat) => (DYNASTY_LINES[who] ? DYNASTY_LINES[who][cat] || [] : null);
