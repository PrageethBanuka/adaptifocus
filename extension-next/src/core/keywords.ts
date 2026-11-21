// Title keyword patterns copied verbatim from backend/agents/context_agent.py.
// All are matched case-insensitively. JS `\b` and `\d` are ASCII-only while
// Python's are Unicode-aware; see README "Known parity diffs".

const compile = (sources: readonly string[]): readonly RegExp[] =>
  sources.map((source) => new RegExp(source, 'i'));

export const STUDY_KEYWORDS = compile([
  String.raw`\b(algorithm|data\s*structure|machine\s*learning|deep\s*learning|neural\s*network)s?\b`,
  String.raw`\b(research|paper|thesis|dissertation|survey|abstract)s?\b`,
  String.raw`\b(programming|coding|software|developer|engineering)s?\b`,
  String.raw`\b(lecture|tutorial|course|lesson|class|assignment|homework|syllabus)s?\b`,
  String.raw`\b(database|network|security|system\s*design|architecture)s?\b`,
  String.raw`\b(python|java|javascript|typescript|c\+\+|rust|golang|react|node)s?\b`,
  String.raw`\b(ieee|acm|arxiv|conference|journal|proceedings)s?\b`,
  String.raw`\b(exam|quiz|test|study|review|notes|textbook)s?\b`,
  String.raw`\b(math|calculus|algebra|statistics|probability|physics|chemistry|biology|discrete|geometry|trigonometry)s?\b`,
  String.raw`\b(theorem|proof|theory|lemma|corollary|axiom)s?\b`,
  String.raw`\b(MIT|Stanford|Harvard|Oxford|Cambridge|Berkeley)\b`,
  String.raw`\b(CS\s?\d|6\.\d{3}|CS\d{2,3}|COMP\s?\d|EE\s?\d|MATH\s?\d)\b`,
  String.raw`\b(introduction\s+to|fundamentals\s+of|principles\s+of|learn)\b`,
  String.raw`\b(how\s+to\s+(code|program|build|implement|solve|debug))s?\b`,
  String.raw`\b(documentation|docs|reference|guide|manual|handbook|API)s?\b`,
  String.raw`\b(open\s*courseware|OCW|MOOC|coursework|curriculum)s?\b`,
  String.raw`\b(analysis|computing|informatics|data\s*science|AI|NLP|CV)\b`,
]);

export const DISTRACTION_KEYWORDS = compile([
  String.raw`\b(viral|meme|celebrity|gossip|prank|fails?|bloopers?)s?\b`,
  String.raw`\b(gaming|gameplay|twitch|lets?\s*play|walkthrough|speedrun|minecraft|roblox|fortnite)s?\b`,
  String.raw`\b(funny|comedy|entertainment|trending|react(ion)?s?)s?\b`,
  String.raw`\b(shopping|sale|discount|deal|coupon|unboxing)s?\b`,
  String.raw`\b(drama|reality\s*TV|vlog|mukbang|ASMR|compilation)s?\b`,
  String.raw`\b(shorts|reel|story|tiktok|snap)s?\b`,
  String.raw`\b(anime|manga|ep(isode)?(\s*\d+)?|season\s*\d+|sub(bed)?|dub(bed)?)s?\b`,
  String.raw`\b(jujutsu\s*kaisen|naruto|one\s*piece|bleach|attack\s*on\s*titan)s?\b`,
  String.raw`\b(cat|dog|kitten|puppy|pets?|animals?)s?\b`,
  String.raw`\b(movie|trailer|teaser|spoiler|review|podcast)(s)?\b`,
]);

export const ADULT_KEYWORDS = compile([
  String.raw`\b(porn|porno|pornography|xxx|nsfw|sex|camgirl|adult\s*video)s?\b`,
]);
