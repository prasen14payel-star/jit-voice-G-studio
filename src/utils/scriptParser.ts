import {
  type AmbienceId,
  type CharacterRole,
  type EmotionType,
  type ReadingMode,
  ROLE_TO_VOICE,
  type ScriptCard,
  type SfxId,
} from '../types/studio';

const SFX_MATCHERS: { id: SfxId; patterns: RegExp[] }[] = [
  {
    id: 'door_open',
    patterns: [
      /দরজা/i,
      /কপাট/i,
      /दरवाज/i,
      /किवाड़/i,
      /\bdoor\b/i,
      /\bcreak\b/i,
      /\bknock\b/i,
    ],
  },
  {
    id: 'dog_bark',
    patterns: [
      /কুকুর/i,
      /ঘেউ/i,
      /कुत्त/i,
      /भौंक/i,
      /\bdog\b/i,
      /\bbark\b/i,
      /\bhowl\b/i,
    ],
  },
  {
    id: 'thunder',
    patterns: [
      /বজ্র/i,
      /বাজ/i,
      /মেঘ/i,
      /बिजली/i,
      /गरज/i,
      /बादल/i,
      /\bthunder\b/i,
      /\blightning\b/i,
    ],
  },
  {
    id: 'rain',
    patterns: [
      /বৃষ্টি/i,
      /বর্ষা/i,
      /ঝড়/i,
      /बारिश/i,
      /बरसात/i,
      /तूफान/i,
      /\brain\b/i,
      /\bstorm\b/i,
    ],
  },
  {
    id: 'night_wind',
    patterns: [
      /বাতাস/i,
      /ঝিঁঝিঁ/i,
      /হাওয়া/i,
      /हवा/i,
      /झींगुर/i,
      /\bwind\b/i,
      /\bcricket/i,
      /\bnight\b/i,
    ],
  },
  {
    id: 'scream',
    patterns: [
      /চিৎকার/i,
      /আর্তনাদ/i,
      /ভয়ের\s*শব্দ/i,
      /चीख/i,
      /चिल्ला/i,
      /\bscream\b/i,
      /\bshriek\b/i,
      /\bhorror\b/i,
    ],
  },
  {
    id: 'glass_shatter',
    patterns: [
      /কাচ/i,
      /কাঁচ/i,
      /झनझनाहट/i,
      /कांच/i,
      /\bglass\b/i,
      /\bshatter\b/i,
      /\bcrash\b/i,
    ],
  },
  {
    id: 'ghost_laugh',
    patterns: [
      /অট্টহাসি/i,
      /ভয়ের\s*হাসি/i,
      /পৈশাচিক/i,
      /अट्टहास/i,
      /डरावनी\s*हंसी/i,
      /\bghost\s*laugh\b/i,
      /\bevil\s*laugh\b/i,
      /\bcackle\b/i,
    ],
  },
  {
    id: 'footsteps',
    patterns: [
      /পায়ের\s*আওয়াজ/i,
      /পায়ের\s*শব্দ/i,
      /পদশব্দ/i,
      /কদম/i,
      /कदम/i,
      /पैरों\s*की\s*आवाज/i,
      /\bfootstep/i,
      /\bsteps\b/i,
      /\bwalking\b/i,
    ],
  },
  {
    id: 'water_splash',
    patterns: [
      /জলের\s*শব্দ/i,
      /জল/i,
      /নদী/i,
      /ঢেউ/i,
      /पानी/i,
      /छपाक/i,
      /नदी/i,
      /\bsplash\b/i,
      /\bwater\b/i,
    ],
  },
  {
    id: 'laugh',
    patterns: [/হাসি/i, /হাসে/i, /हंस/i, /हँस/i, /\blaugh\b/i, /\bgiggle\b/i],
  },
  {
    id: 'cry',
    patterns: [/কান্না/i, /ফুঁপিয়ে/i, /রোদন/i, /रोन/i, /सुबक/i, /\bcry\b/i, /\bsob\b/i],
  },
  {
    id: 'beep',
    patterns: [/বিপ/i, /ফোন/i, /ঘণ্টা/i, /बीप/i, /फोन/i, /घंटी/i, /\bbeep\b/i, /\bring\b/i],
  },
];

export function matchCueToSfx(cueText: string): SfxId[] {
  const matched: SfxId[] = [];
  for (const matcher of SFX_MATCHERS) {
    if (matcher.patterns.some((rx) => rx.test(cueText))) {
      // Avoid triggering plain 'laugh' if 'ghost_laugh' already matched on the same cue
      if (matcher.id === 'laugh' && matched.includes('ghost_laugh')) {
        continue;
      }
      if (!matched.includes(matcher.id)) {
        matched.push(matcher.id);
      }
    }
  }
  return matched;
}

function isParentheticalSoundOrDirection(inner: string): boolean {
  if (/^(?:sfx|sound|foley|audio|bgm|music|শব্দ|আওয়াজ|आवाज|ध्वनि)\s*[:\-]/i.test(inner)) {
    return true;
  }
  return matchCueToSfx(inner).length > 0;
}

export function extractSfxAndCleanLine(rawLine: string): {
  cleanText: string;
  sfx: SfxId[];
} {
  const foundSfx: SfxId[] = [];

  // 1. Strip ALL [...] blocks and inspect them for Foley SFX
  let stripped = rawLine.replace(/\[([^\]]+)\]/g, (_full, inner: string) => {
    const cues = matchCueToSfx(inner);
    for (const c of cues) {
      if (!foundSfx.includes(c)) foundSfx.push(c);
    }
    return ' ';
  });

  // 2. Strip (...) blocks that are Sound/SFX/stage cues (so they are never read aloud)
  stripped = stripped.replace(/\(([^)]+)\)/g, (full, inner: string) => {
    if (isParentheticalSoundOrDirection(inner)) {
      const cues = matchCueToSfx(inner);
      for (const c of cues) {
        if (!foundSfx.includes(c)) foundSfx.push(c);
      }
      return ' ';
    }
    // Also strip short non-dialogue stage cues inside parentheses
    if (/^(?:pause|whispering|angrily|softly|slowly|হাসতে\s*হাসতে|কাঁদতে\s*কাঁদতে|धीरे\s*से|गुस्से\s*में)/i.test(inner.trim())) {
      return ' ';
    }
    return full;
  });

  const cleanText = stripped.replace(/\s+/g, ' ').trim();
  return { cleanText, sfx: foundSfx };
}

function inferRoleFromSpeaker(
  speaker: string,
  maleCounter: { count: number },
  speakerRoleCache: Map<string, CharacterRole>
): CharacterRole {
  const key = speaker.toLowerCase().trim();
  const cached = speakerRoleCache.get(key);
  if (cached) return cached;

  let role: CharacterRole = 'Male';

  if (
    /^(narrator|host|storyteller|কথক|বর্ণনাকারী|সঞ্চালক|ন্যারেটর|सूत्रधार|कथावाचक|होस्ट)$/i.test(
      key
    )
  ) {
    role = 'Narrator';
  } else if (
    /(villain|ghost|monster|demon|devil|ভিলেন|রহস্যময়|ভূত|রাক্ষস|দৈত্য|শয়তান|ডাকু|विलेन|भूत|राक्षस|शैतान|डाकू|अजनबी)/i.test(
      key
    )
  ) {
    role = 'Villain';
  } else if (
    /(old\s*woman|grandma|বৃদ্ধা|বুড়ি|ঠাকুমা|দিদা|দিদিমা|बूढ़ी|दादी|नानी)/i.test(key)
  ) {
    role = 'Old Woman';
  } else if (
    /(old\s*man|elder|grandpa|বৃদ্ধ|বুড়ো|দাদু|দাদা|ঠাকুরদা|बूढ़ा|बूढ़े|दादा|नाना|बाबा)/i.test(
      key
    )
  ) {
    role = 'Old Man';
  } else if (
    /(child|kid|boy|girl|খোকা|খুকু|বাচ্চা|শিশু|ছেলেটি|মেয়েটি|बच्चा|बच्ची|लड़का|छोटू|मुन्ना|मुन्नी)/i.test(
      key
    )
  ) {
    role = 'Child';
  } else if (
    /(female|woman|girl|mother|mom|aunt|sister|মীরা|সীতা|রীতা|প্রিয়া|অনন্যা|সুমনা|তানিয়া|মা|দিদি|বোন|মেয়ে|স্ত্রী|বৌদি|प्रिया|सीता|रीता|नेहा|अंजलि|माँ|मां|दीदी|बहन|लड़की|औरत|पत्नी)/i.test(
      key
    ) ||
    /[াী]\b/.test(key) && /(?:িতা|ীতা|িকা|ন্যা|য়া|রা|মা|লি|নী)$/i.test(key)
  ) {
    role = 'Female';
  } else {
    maleCounter.count += 1;
    role = maleCounter.count % 2 === 1 ? 'Male' : 'Male 2';
  }

  speakerRoleCache.set(key, role);
  return role;
}

function inferEmotion(text: string, role: CharacterRole, sfx: SfxId[]): EmotionType {
  if (role === 'Villain' || sfx.includes('ghost_laugh')) return 'Mysterious';
  if (sfx.includes('scream')) return 'Fearful';
  if (sfx.includes('cry')) return 'Sad';
  if (sfx.includes('laugh')) return 'Joyful';
  if (/(!|সাবধান|খবরদার|थमो|रुको|खबरदार)/i.test(text)) return 'Dramatic';
  if (/(\?|কে|কিভাবে|কেন|कौन|कैसे|क्या)/i.test(text)) return 'Suspenseful';
  if (role === 'Narrator' || role === 'Host') return 'Warm';
  return 'Dramatic';
}

export function parseScriptToCards(
  rawScript: string,
  mode: ReadingMode
): ScriptCard[] {
  const rawLines = rawScript
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const cards: ScriptCard[] = [];
  let pendingSfx: SfxId[] = [];
  const maleCounter = { count: 0 };
  const speakerRoleCache = new Map<string, CharacterRole>();

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const { cleanText: preStripped, sfx: lineSfx } = extractSfxAndCleanLine(raw);

    // If this line was ONLY sound cues (e.g. "[দরজা খোলার শব্দ]") with no spoken words:
    if (!preStripped) {
      for (const s of lineSfx) {
        if (!pendingSfx.includes(s)) pendingSfx.push(s);
      }
      continue;
    }

    let speaker = mode === 'host' ? 'Studio Host' : 'Narrator';
    let spokenText = preStripped;

    // Detect "Speaker: dialogue" or "Speaker :- dialogue" or "Speaker — dialogue"
    const speakerMatch = preStripped.match(
      /^([^\n:：—–-]{1,36})\s*(?::|：|:-|—)\s*(.+)$/
    );

    if (speakerMatch) {
      const candidateSpeaker = speakerMatch[1].trim();
      const candidateLine = speakerMatch[2].trim();
      // Ensure speaker label isn't actually a sentence or number/timestamp
      if (
        candidateSpeaker.length >= 1 &&
        candidateSpeaker.split(/\s+/).length <= 4 &&
        !/^\d+$/.test(candidateSpeaker) &&
        candidateLine.length > 0
      ) {
        if (mode === 'drama') {
          speaker = candidateSpeaker;
        }
        spokenText = candidateLine;
      }
    }

    // Re-strip in case speaker prefix had trailing brackets
    const { cleanText: finalSpoken, sfx: extraSfx } = extractSfxAndCleanLine(spokenText);
    const combinedSfx: SfxId[] = [...pendingSfx];
    for (const s of [...lineSfx, ...extraSfx]) {
      if (!combinedSfx.includes(s)) combinedSfx.push(s);
    }
    pendingSfx = [];

    if (!finalSpoken) {
      pendingSfx = combinedSfx;
      continue;
    }

    const role: CharacterRole =
      mode === 'host'
        ? 'Host'
        : inferRoleFromSpeaker(speaker, maleCounter, speakerRoleCache);

    const voiceName = ROLE_TO_VOICE[role];
    const emotion =
      mode === 'host' ? 'Warm' : inferEmotion(finalSpoken, role, combinedSfx);

    cards.push({
      id: `line-${i}-${Math.random().toString(36).slice(2, 7)}`,
      speaker: mode === 'host' ? 'Studio Host' : speaker,
      role,
      voiceName,
      emotion,
      text: finalSpoken,
      sfx: combinedSfx,
      status: 'idle',
    });
  }

  // If trailing SFX remained at end of script, attach to the last card
  if (pendingSfx.length > 0 && cards.length > 0) {
    const last = cards[cards.length - 1];
    for (const s of pendingSfx) {
      if (!last.sfx.includes(s)) last.sfx.push(s);
    }
  }

  return cards;
}

export function resolveAutoAmbience(
  mode: ReadingMode,
  selected: AmbienceId,
  cards: ScriptCard[],
  rawText: string
): Exclude<AmbienceId, 'auto'> {
  if (selected !== 'auto') {
    return selected;
  }
  if (mode === 'host') {
    return 'clean_host';
  }
  const allSfx = new Set(cards.flatMap((c) => c.sfx));
  if (allSfx.has('thunder') || (allSfx.has('rain') && /ঝড়|বজ্র|तूफान|बिजली/i.test(rawText))) {
    return 'thunderstorm';
  }
  if (allSfx.has('rain') || /বৃষ্টি|बारिश/i.test(rawText)) {
    return 'rain';
  }
  if (allSfx.has('water_splash') || /নদী|জল|नदी|पानी/i.test(rawText)) {
    return 'river_water';
  }
  if (allSfx.has('night_wind') || /রাত|বাতাস|रात|हवा/i.test(rawText)) {
    return 'night_wind';
  }
  return 'suspense_drone';
}
