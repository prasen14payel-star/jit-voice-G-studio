export type LanguageCode = 'bn' | 'hi';

export type ReadingMode = 'host' | 'drama';

export type VoiceName =
  | 'Zephyr'
  | 'Fenrir'
  | 'Puck'
  | 'Aoede'
  | 'Leda'
  | 'Charon'
  | 'Orus';

export type CharacterRole =
  | 'Host'
  | 'Narrator'
  | 'Male'
  | 'Male 2'
  | 'Female'
  | 'Child'
  | 'Old Man'
  | 'Old Woman'
  | 'Villain';

export type EmotionType =
  | 'Warm'
  | 'Dramatic'
  | 'Suspenseful'
  | 'Whispering'
  | 'Fearful'
  | 'Angry'
  | 'Sad'
  | 'Joyful'
  | 'Mysterious';

export type SfxId =
  | 'door_open'
  | 'dog_bark'
  | 'rain'
  | 'thunder'
  | 'night_wind'
  | 'scream'
  | 'glass_shatter'
  | 'ghost_laugh'
  | 'footsteps'
  | 'water_splash'
  | 'laugh'
  | 'cry'
  | 'beep';

export type AmbienceId =
  | 'auto'
  | 'clean_host'
  | 'night_wind'
  | 'rain'
  | 'thunderstorm'
  | 'river_water'
  | 'suspense_drone';

export interface ScriptCard {
  id: string;
  speaker: string;
  role: CharacterRole;
  voiceName: VoiceName;
  emotion: EmotionType;
  text: string;
  sfx: SfxId[];
  status: 'idle' | 'generating' | 'ready' | 'error';
  errorMsg?: string;
  audioBuffer?: AudioBuffer;
  duration?: number;
}

export interface VoicePersonaMeta {
  role: CharacterRole;
  defaultVoice: VoiceName;
  label: string;
  description: string;
}

export const VOICE_PERSONAS: VoicePersonaMeta[] = [
  {
    role: 'Host',
    defaultVoice: 'Zephyr',
    label: 'Studio Host (Zephyr)',
    description: 'Warm, clear, gripping storyteller',
  },
  {
    role: 'Narrator',
    defaultVoice: 'Zephyr',
    label: 'Narrator (Zephyr)',
    description: 'Expressive drama narrator',
  },
  {
    role: 'Male',
    defaultVoice: 'Fenrir',
    label: 'Young Male (Fenrir)',
    description: 'Rich, grounded lead male',
  },
  {
    role: 'Male 2',
    defaultVoice: 'Puck',
    label: 'Young Male 2 (Puck)',
    description: 'Energetic, agile male voice',
  },
  {
    role: 'Female',
    defaultVoice: 'Aoede',
    label: 'Young Female (Aoede)',
    description: 'Expressive lead female',
  },
  {
    role: 'Child',
    defaultVoice: 'Leda',
    label: 'Child (Leda)',
    description: 'Light, youthful child tone',
  },
  {
    role: 'Old Man',
    defaultVoice: 'Charon',
    label: 'Elderly Male (Charon)',
    description: 'Deep, weathered elder voice',
  },
  {
    role: 'Old Woman',
    defaultVoice: 'Charon',
    label: 'Elderly Female (Charon)',
    description: 'Measured elder storyteller',
  },
  {
    role: 'Villain',
    defaultVoice: 'Orus',
    label: 'Villain (Orus)',
    description: 'Commanding, menacing antagonist',
  },
];

export const ALL_VOICES: { voice: VoiceName; label: string }[] = [
  { voice: 'Zephyr', label: 'Zephyr · Host / Narrator' },
  { voice: 'Fenrir', label: 'Fenrir · Young Male' },
  { voice: 'Puck', label: 'Puck · Young Male 2' },
  { voice: 'Aoede', label: 'Aoede · Young Female' },
  { voice: 'Leda', label: 'Leda · Child' },
  { voice: 'Charon', label: 'Charon · Elderly' },
  { voice: 'Orus', label: 'Orus · Villain' },
];

export const EMOTION_OPTIONS: EmotionType[] = [
  'Warm',
  'Dramatic',
  'Suspenseful',
  'Whispering',
  'Fearful',
  'Angry',
  'Sad',
  'Joyful',
  'Mysterious',
];

export interface SfxMeta {
  id: SfxId;
  label: string;
  bnLabel: string;
  hiLabel: string;
  approxDuration: number;
}

export const SFX_CATALOG: SfxMeta[] = [
  { id: 'door_open', label: 'Door Creak', bnLabel: 'দরজা খোলা', hiLabel: 'दरवाजा', approxDuration: 1.6 },
  { id: 'dog_bark', label: 'Dog Bark', bnLabel: 'কুকুরের ডাক', hiLabel: 'कुत्ते की भौंक', approxDuration: 1.2 },
  { id: 'rain', label: 'Rain Burst', bnLabel: 'বৃষ্টি', hiLabel: 'बारिश', approxDuration: 2.5 },
  { id: 'thunder', label: 'Thunder', bnLabel: 'বজ্রপাত', hiLabel: 'बिजली', approxDuration: 3.0 },
  { id: 'night_wind', label: 'Night Wind', bnLabel: 'রাতের বাতাস', hiLabel: 'रात की हवा', approxDuration: 2.6 },
  { id: 'scream', label: 'Horror Scream', bnLabel: 'চিৎকার', hiLabel: 'चीख', approxDuration: 1.8 },
  { id: 'glass_shatter', label: 'Glass Shatter', bnLabel: 'কাচ ভাঙা', hiLabel: 'कांच टूटना', approxDuration: 1.4 },
  { id: 'ghost_laugh', label: 'Ghost Laugh', bnLabel: 'অট্টহাসি', hiLabel: 'अट्टहास', approxDuration: 2.1 },
  { id: 'footsteps', label: 'Footsteps', bnLabel: 'পায়ের আওয়াজ', hiLabel: 'कदमों की आवाज', approxDuration: 2.2 },
  { id: 'water_splash', label: 'Water Splash', bnLabel: 'জলের শব্দ', hiLabel: 'पानी की छपाक', approxDuration: 1.5 },
  { id: 'laugh', label: 'Laugh', bnLabel: 'হাসি', hiLabel: 'हंसी', approxDuration: 1.3 },
  { id: 'cry', label: 'Sob / Cry', bnLabel: 'কান্না', hiLabel: 'रोना', approxDuration: 1.8 },
  { id: 'beep', label: 'Signal Beep', bnLabel: 'বিপ / ঘণ্টা', hiLabel: 'बीप', approxDuration: 0.6 },
];

export const AMBIENCE_OPTIONS: {
  id: AmbienceId;
  label: string;
  description: string;
}[] = [
  { id: 'auto', label: 'Auto (Smart Match)', description: 'Clean Host pad or auto-detected drama bed' },
  { id: 'clean_host', label: 'Clean Host Studio', description: 'Soft warm studio ambient pad' },
  { id: 'night_wind', label: 'Night Wind', description: 'Eerie night breeze & distant crickets' },
  { id: 'rain', label: 'Rain', description: 'Steady natural rainfall ambience' },
  { id: 'thunderstorm', label: 'Thunderstorm', description: 'Heavy rain with distant thunder rolls' },
  { id: 'river_water', label: 'River Water', description: 'Flowing midnight stream & ripples' },
  { id: 'suspense_drone', label: 'Suspense Drone', description: 'Deep cinematic tension pad' },
];

export const ROLE_TO_VOICE: Record<CharacterRole, VoiceName> = {
  Host: 'Zephyr',
  Narrator: 'Zephyr',
  Male: 'Fenrir',
  'Male 2': 'Puck',
  Female: 'Aoede',
  Child: 'Leda',
  'Old Man': 'Charon',
  'Old Woman': 'Charon',
  Villain: 'Orus',
};

export const SAMPLE_SCRIPTS: Record<LanguageCode, string> = {
  bn: `[SFX: বৃষ্টি] [বজ্রপাত]
কথক: রাত তখন প্রায় দুটো। বাইরে অঝোর ধারায় বৃষ্টি পড়ছে, আর দূরে শোনা যাচ্ছে একটানা কুকুরের ডাক।
[কুকুরের ডাক] [পায়ের আওয়াজ]
অনিমেষ: শুনছো মীরা? পুরোনো জমিদার বাড়ির সদর দরজায় যেন কেউ টোকা দিচ্ছে!
মীরা: চুপ করো তো! এই ঝড়ের রাতে কে আসবে এখানে? তোমার মনের ভুল।
[দরজা খোলার শব্দ]
বৃদ্ধ: সাবধান খোকা... এই দরজা খুলো না! ভেতরে অন্ধকার অপেক্ষা করছে।
রহস্যময় কণ্ঠ: [অট্টহাসি] অনেক দেরি হয়ে গেছে... আজ কেউ আর ফিরতে পারবে না!
[কাচ ভাঙা] [চিৎকার]`,
  hi: `[SFX: बारिश] [बिजली कड़कना]
सूत्रधार: रात के ठीक दो बज रहे थे। पुरानी हवेली के बाहर तेज बारिश हो रही थी और गलियारे में किसी के कदमों की आवाज गूंज रही थी।
[कदमों की आवाज] [कुत्ते की भौंक]
रोहन: प्रिया, क्या तुमने सुना? मुख्य दरवाजे के पास कोई खड़ा है!
प्रिया: धीरे बोलो रोहन... इस तूफानी रात में यहाँ भला कौन आ सकता है?
[दरवाजा खुलने की आवाज]
बूढ़े दादा: रुक जाओ बच्चों! उस बंद कमरे की ओर मत जाना, वरना बहुत देर हो जाएगी।
विलेन: [अट्टहास] अब कोई नहीं बच पाएगा... इस हवेली का राज यहीं दफन रहेगा!
[कांच टूटना] [चीख]`,
};
