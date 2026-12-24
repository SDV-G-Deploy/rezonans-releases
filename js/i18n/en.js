/* English — the REFERENCE dictionary (1.9). Every key of the app is here; other languages may omit keys
 * (missing → English). Translators work only from this file: lines starting with // above a key explain the context.
 *
 * Rules for every language:
 *  - {name}, {n}, {hz}… are placeholders: keep them, you may move them. {n} selects the plural form.
 *  - A value {one, other} (plus few, many, two, zero for languages that need them — see Intl.PluralRules) is a plural.
 *  - Glossary (English): Tone: Steady / Wave / Wide · Endless mode · Breathe · Play the bowl · Headphone beat (never
 *    “binaural” in the UI) · Smooth sweep · Room echo · Character · Hush · Night screen · Quiet night ·
 *    Mix with other audio · Haptic feedback · Light mode · Uninterrupted sound.
 *  - Calm, honest copy. NO medical claims: never “heal”, “cure”, “therapy”, “clinically proven”, “removes anxiety/pain”,
 *    “DNA repair”, “guaranteed abundance”. Frequency labels name a tradition, not an effect.
 * How to add a language: docs/i18n.md. */

export default {

  /* ===== App and language ===== */
  // App name (brand). Keep as is or transliterate; it is also the Android launcher label.
  "app.name": "Rezonans",
  // Name of THIS language written in itself (shown in the language picker): Español, Deutsch, 日本語…
  "lang.name": "English",
  // Shown ONCE, always in Russian, to people who used the Russian-only version and whose phone is in another language. Only ru.js needs a real translation; other languages may copy English. {name} = this language name.
  "lang.note": "The app now follows your phone's language ({name}). You can switch back to Russian in Settings.",
  // Settings: language picker title.
  "set.lang": "Language",
  // First chip in the language picker: follow the phone setting. {name} = the language that is used now, e.g. “Phone language (English)”.
  "set.lang.auto": "Phone language ({name})",
  // Settings / first screen: the chosen language’s file did not load; the previous language stays.
  "lang.loadFail": "Couldn’t load this language. Try again later.",

  /* ===== Units and durations ===== */
  // A frequency with its unit. {f} is already formatted (432, 136.1, “174 + 888”, “150–250”). Keep the unit after or before the number as your language does.
  "unit.hz": "{f} Hz",
  // Unit shown small next to a big number.
  "unit.hzShort": "Hz",
  // Seconds, short (slider values, “every 30 s”).
  "dur.s": {one: "{n} s", other: "{n} s"},
  // Minutes, short (chips, timer label “30 min”).
  "dur.min": {one: "{n} min", other: "{n} min"},
  // Hours, short; {n} may be 1.5.
  "dur.h": {one: "{n} h", other: "{n} h"},
  // Hours and minutes, short: “1 h 20 min”.
  "dur.hm": "{h} h {m} min",
  // Minutes, full words. Used in “The sound will fade in {d}”.
  "dur.minLong": {one: "{n} minute", other: "{n} minutes"},
  // Hours, full words; {n} may be 1.5.
  "dur.hLong": {one: "{n} hour", other: "{n} hours"},
  // Timer list: no timer (full form).
  "timer.offLong": "Off",
  // Timer chip: no timer.
  "timer.none": "No timer",
  // Small lowercase status under a button: timer off, sweep off, echo off.
  "common.off": "off",
  // Chip: feature switched off.
  "common.offCap": "Off",

  /* ===== Frequencies ===== */
  // Traditional label of this frequency in sound-healing folklore. Shown with the note “traditionally:” and a disclaimer. Translate the TRADITIONAL NAME; never turn it into a promise of an effect (no “heals”, “removes anxiety”).
  "freq.174": "Grounding",
  "freq.285": "Renewal",
  "freq.396": "Letting go",
  "freq.417": "Change and clearing",
  "freq.432": "Harmony",
  "freq.528": "“Love frequency”",
  "freq.639": "Connection",
  "freq.741": "Clarity",
  "freq.852": "Intuition",
  "freq.963": "Oneness",
  "freq.888": "Abundance",
  "freq.136.1": "Om, “Earth tone”",
  // 40 Hz: name of a brainwave band, not a promise.
  "freq.40": "Gamma rhythm",
  // 440 Hz: the standard tuning pitch (A4).
  "freq.440": "Concert A",
  // A frequency that is not in the list.
  "freq.custom": "Custom frequency",
  // Under the big number in the player. {name} = one of the freq.* labels. Keep the meaning “this is a tradition, not a fact”.
  "freq.trad": "traditionally: {name}",
  // Screen reader: the frequency ruler.
  "freq.aria": "Frequency",
  // Screen reader: tapping the big number opens a number field.
  "freq.enterAria": "Enter an exact frequency",
  "freq.proof": "The frequency is exact — check it with any tuner",
  // Instead of freq.proof / np.proof below 20 Hz: a tuner can’t check an inaudible frequency.
  "freq.proofLow": "The frequency is exact",
  // Frequencies tab, small caps line while a mix plays: “pure tone · turn on a frequency in the list”.
  "freq.ctxMix": "turn on a frequency in the list",
  // Screen reader for the −1 step button.
  "freq.minus1": "Minus 1 hertz",
  "freq.minus01": "Minus 0.1 hertz",
  "freq.plus01": "Plus 0.1 hertz",
  "freq.plus1": "Plus 1 hertz",
  // Step button text. Usually unchanged; localize the digits/decimal mark only if your language needs it.
  "freq.step.m1": "−1",
  "freq.step.m01": "−0.1",
  "freq.step.p01": "+0.1",
  "freq.step.p1": "+1",
  // {hz} = “150 Hz”.
  "freq.warn.lowHp": "Phone speakers barely play below ~{hz} — use headphones or a speaker with good bass.",
  "freq.warn.lowSpk": "Below ~{hz} you need a speaker with good bass.",
  "freq.warn.high": "High frequencies tire the ears — turn the volume down.",

  /* ===== Scenes and time of day ===== */
  // Scene name: short title on a tile (two tiles per row on a 360 px phone). Keep it short; title case is fine in English.
  "scene.harmony-432": "Harmony 432",
  // Scene description: lowercase list of what you hear, shown after “136.1 Hz · ” on a half-width tile (~160 px at 360 px). MUST fit 2 lines there — keep it to 2–3 short items.
  "scene.harmony-432.d": "tone, bowl, light chimes",
  "scene.bright-morning": "Bright Morning",
  "scene.bright-morning.d": "two tones, crystal bowl, chimes",
  "scene.deep-sleep": "Deep Sleep",
  "scene.deep-sleep.d": "slow rhythm, ocean, bowl",
  "scene.reset-417": "Reset 417",
  "scene.reset-417.d": "bowl, tuning fork, rare bell",
  "scene.temple": "Temple",
  "scene.temple.d": "low “Om”, temple bell, bowl",
  "scene.clarity": "Clarity",
  "scene.clarity.d": "focus rhythm, rain, tuning fork",
  "scene.sound-bath": "Sound Bath",
  "scene.sound-bath.d": "bowls, bell, chimes",
  "scene.warm-night": "Warm Night",
  "scene.warm-night.d": "low tone, ocean, rare bowl",
  "scene.gong-meditation": "Gong Meditation",
  "scene.gong-meditation.d": "wind gong, big bowl, echo",
  "scene.chakras": "Chakras",
  "scene.chakras.d": "seven bowls, slow cascade",
  "scene.morning-breath": "Morning Breath",
  "scene.morning-breath.d": "breathing 5–5, bowls, rain",
  "scene.deep-gong": "Deep Gong",
  "scene.deep-gong.d": "soft gong now and then, ocean",
  // Section title on Listen: scenes for this time of day.
  "tod.morning": "Morning",
  // Section for daytime scenes (a pause in the work day).
  "tod.day": "Daytime",
  "tod.evening": "Evening",
  "tod.sleep": "Sleep",
  // Small badge next to the section for the current time of day.
  "tod.now": "now",
  // Label above the suggested scene.
  "todNow.morning": "It’s morning",
  "todNow.day": "Time for a break",
  "todNow.evening": "It’s evening",
  "todNow.sleep": "Time to sleep",
  "greet.morning": "Good morning",
  "greet.day": "Good afternoon",
  "greet.evening": "Good evening",
  // Greeting shown 23:00–5:00. A neutral late greeting, NOT a farewell (“Good night” in English means “bye”).
  "greet.night": "Hello",

  /* ===== Layers ===== */
  // Layer name (sheet title).
  "layer.tone1": "Main tone",
  // Layer subtitle under the sheet title.
  "layer.tone1.d": "the tone of the main frequency: steady, wave or wide",
  // One sentence “why this layer” in the layer sheet. No health promises.
  "layer.tone1.why": "The base of the sound: a tone at the chosen frequency. Everything else is tuned to it.",
  "layer.tone2": "Second tone",
  "layer.tone2.d": "a second frequency over the first",
  "layer.tone2.why": "A second frequency over the first one, so two tones sound together.",
  "layer.body": "Deep bass",
  "layer.body.d": "a low 40–80 Hz tone, for a speaker with bass",
  "layer.body.why": "A soft low hum you can feel in your body — best on a speaker with bass.",
  "layer.bowl": "Bowl",
  "layer.bowl.d": "a singing bowl tuned to the main frequency",
  "layer.bowl.why": "The main live sound: strikes or the bowl’s singing give your attention something gentle to rest on.",
  "layer.bell": "Bell",
  "layer.bell.d": "a low, long strike",
  "layer.bell.why": "A rare deep strike — like a full stop that brings your attention back to the here and now.",
  "layer.gong": "Gong",
  "layer.gong.d": "a long hum and shimmer, tuned to the base",
  "layer.gong.why": "A gong rings for a long time and its sound keeps changing: first a soft hum, then shimmering overtones. It can start with a warm-up — a series of quiet strikes, as in a gong meditation.",
  "layer.chimes": "Wind chimes",
  "layer.chimes.d": "chimes in the wind",
  "layer.chimes.why": "Light random chimes keep the background alive, so the sound never feels monotonous.",
  "layer.fork": "Tuning fork",
  "layer.fork.d": "a clean strike exactly on the frequency",
  "layer.fork.why": "A short clean ring exactly on the frequency — a clear accent.",
  // Glossary: “Headphone beat”. Never say “binaural” in the UI.
  "layer.bin": "Headphone beat",
  "layer.bin.d": "each ear gets its own tone — works only in headphones",
  "layer.bin.why": "Each ear gets its own tone and you hear a soft pulse. Its rate is traditionally chosen for sleep, calm or focus.",
  // Layer name on a small tile (3 tiles per row, ~100 px). As short as possible; may wrap to 2 lines.
  "tile.tone1": "Tone",
  "tile.tone2": "Second tone",
  "tile.body": "Bass",
  "tile.bowl": "Bowl",
  "tile.bell": "Bell",
  "tile.gong": "Gong",
  "tile.chimes": "Chimes",
  "tile.fork": "Tuning fork",
  "tile.bin": "Headphone beat",
  // Tiny label on a disabled tile: this layer needs headphones.
  "tile.hpOnly": "headphones",
  // Screen reader: the “⋯” button on a tile.
  "tile.moreAria": "Layer settings: {name}",
  "tile.aria.hp": "{name}, headphones only",
  "tile.aria.vol": "{name}, volume {v}%",
  "layers.title": "Layers",
  // How many layers are on: “3 of 10”.
  "layers.count": "{n} of {total}",
  "layers.hint": "Tap ⋯ or press and hold for settings",
  // 2.0.1: player of a mix made only of sounds — button that shows the (empty, collapsed) layer grid.
  "layers.show": "Add tones and bowls",
  "layer.hpOnly": "works only in headphones",
  "layer.onAria": "Turn the layer on",
  "layer.rubHint": "In rim singing the bowl sounds continuously, without strikes.",
  // {hz} = “432 · 486 · 540 Hz”.
  "layer.setHint": "Bowls: {hz} — notes of a scale built on the base.",
  "layer.tone1Hint": "Main frequency of the mix: {hz}. Change it with the ruler above the tiles.",
  "layer.bodyHint": "You feel it on a speaker with good bass; in headphones it is barely audible.",

  /* ===== Tone ===== */
  // Glossary: the “Tone” control with three options Steady / Wave / Wide.
  "live.title": "Tone",
  // Glossary. Tone option: one unchanging tone.
  "live.flat": "Steady",
  // Glossary. Tone option: volume gently sways.
  "live.wave": "Wave",
  // Glossary. Tone option: wave plus soft overtones.
  "live.wide": "Wide",
  "live.sub.flat": "one steady, unchanging tone",
  "live.sub.wave": "the volume gently sways, the frequency stays the same",
  "live.sub.wide": "a wave and soft overtones around the tone",
  // Lowercase, on the tile: “432 Hz · steady”.
  "live.word.flat": "steady",
  "live.word.wave": "wave",
  "live.word.wide": "wide",
  "live.hint.flat": "One steady, unchanging tone.",
  "live.hint.wave": "The volume gently sways, the frequency stays the same. The sound never feels monotonous.",
  "live.hint.wide": "A wave and soft overtones around the tone. The frequency stays exact, with a sense of space around it.",
  "live.off": "Turn on the main tone",
  // {name} = Steady / Wave / Wide.
  "live.toastSet": "Tone: {name}.",
  "live.toastBack": "Tone: {name}",
  "liveCard.title": "New: Tone",
  "liveCard.text": "The tone can sway gently or sound wider. The frequency stays exact.",
  "liveCard.go": "Listen",

  /* ===== Timbres ===== */
  // Bowl sound: what the mallet is wrapped in (felt / suede / wood) or the bowl type. Lowercase chip.
  "timbre.bowl.felt": "felt",
  "timbre.bowl.suede": "suede",
  "timbre.bowl.wood": "wood",
  "timbre.bowl.rub": "rim singing",
  "timbre.bowl.crystal": "crystal bowl",
  "timbre.bowl.small": "small, high",
  "timbre.bowl.large": "large, deep",
  "timbre.bell.temple": "temple bonshō",
  "timbre.bell.church": "church",
  "timbre.gong.wind": "wind gong",
  "timbre.gong.tamtam": "tam-tam",
  "timbre.gong.planet": "planetary",
  "timbre.gong.chau": "chau",
  "timbre.chimes.metal": "metal",
  // Brand names of chimes: keep.
  "timbre.chimes.koshi": "Koshi",
  "timbre.chimes.zaphir": "Zaphir",

  /* ===== Breathe ===== */
  // Breathing pattern name; digits are seconds.
  "breath.44": "Equal 4–4",
  "breath.44.sub": "a calm, even rhythm",
  "breath.478": "4–7–8",
  "breath.478.sub": "for sleep: a long exhale",
  "breath.4444": "Box 4–4–4–4",
  "breath.4444.sub": "in, hold, out, hold",
  "breath.55": "Resonant 5–5",
  "breath.55.sub": "about 6 breaths a minute",
  // Glossary: “Breathe” (the guided-breathing feature and its button).
  "breath.title": "Breathe",
  "breath.sub": "The ring around the bowl grows as you breathe in and shrinks as you breathe out",
  // Big word on the bowl during the phase.
  "breath.ph.in": "Breathe in",
  "breath.ph.hold": "Hold",
  "breath.ph.out": "Breathe out",
  "breath.ariaOn": "Breathe: {name}. Adjust or stop",
  "breath.aria": "Breathe: a guided rhythm",
  "breath.cue": "Soft sound on each in- and out-breath",
  "breath.cueSub": "a barely audible tap on a small bowl, while the sound is playing",
  "breath.vib": "Vibrate on each phase",
  "breath.vibSub": "a short pulse, so you can breathe with your eyes closed",
  "breath.lastsTimer": "Runs while the sound plays, until the timer ends.",
  "breath.lastsSound": "Runs while the sound plays.",
  "breath.lastsOff": "Runs until you turn it off.",
  "breath.easy": "Breathe without effort; if it feels uncomfortable, go back to your normal breathing.",
  "breath.stop": "Stop the breathing guide",
  "breath.start": "Start",

  /* ===== Room echo ===== */
  // Room echo option (chip).
  "room.dry": "No echo",
  // Small lowercase status under the “Room echo” button.
  "room.short.dry": "no echo",
  "room.room": "Room",
  "room.short.room": "room",
  "room.temple": "Temple",
  "room.short.temple": "temple",
  "room.forest": "Forest",
  "room.short.forest": "forest",

  /* ===== Layer options ===== */
  "opt.tone2.f": "Second tone frequency",
  // Layer sheet: choose the timbre.
  "opt.sound": "Sound",
  "opt.bowl.set": "Bowl set",
  "opt.bowl.set.one": "one bowl",
  "opt.bowl.set.penta": "pentatonic",
  // A seven-note major scale from the base (often called “chakra” set).
  "opt.bowl.set.chakra": "seven notes",
  // Harmonic series.
  "opt.bowl.set.harm": "harmonic",
  "opt.bowl.n": "Bowls in the set",
  "opt.bowl.pat": "How they play",
  "opt.bowl.pat.round": "in turn",
  "opt.bowl.pat.random": "at random",
  // Neighboring bowls down and back up.
  "opt.bowl.pat.cascade": "cascade",
  // Followed by chips “6 s”, “1 min”.
  "opt.every": "Plays every",
  "opt.gong.hit": "Strike",
  "opt.gong.hit.soft": "soft",
  "opt.gong.hit.norm": "normal",
  // A series of soft strikes before the full strike, as at the start of a gong meditation.
  "opt.gong.roll": "Warm-up",
  "opt.gong.roll.0": "no warm-up",
  "opt.gong.roll.1": "a series of soft strikes",
  "opt.chimes.ev": "How often",
  "opt.chimes.ev.1": "rarely",
  "opt.chimes.ev.2": "sometimes",
  "opt.chimes.ev.4": "often",
  "opt.bin.beat": "Beat",
  // Headphone-beat rate: band name + beat frequency + what it is traditionally chosen for. {hz} = “2 Hz”.
  "beat.2": "Delta {hz} · for sleep",
  "beat.6": "Theta {hz} · for meditation",
  "beat.10": "Alpha {hz} · for calm",
  "beat.16": "Beta {hz} · for focus",
  "beat.40": "Gamma {hz}",
  // Lowercase band name in a short mix summary.
  "beat.word.delta": "delta",
  "beat.word.theta": "theta",
  "beat.word.alpha": "alpha",
  "beat.word.beta": "beta",
  "beat.word.gamma": "gamma",

  /* ===== Mix summary words ===== */
  // Very short lowercase word in a one-line mix summary like “174 Hz · ocean · delta”. Keep it 1–2 words.
  "sum.tamtam": "tam-tam",
  "sum.gong": "gong",
  "sum.bonsho": "bonshō",
  "sum.bell": "bell",
  "sum.bowlSet": "bowl set",
  "sum.rub": "bowl singing",
  "sum.crystal": "crystal",
  "sum.bowl": "bowl",
  "sum.large": "large bowl",
  "sum.chimes": "chimes",
  "sum.fork": "tuning fork",
  "sum.body": "bass",
  "sum.pure": "pure tone",

  /* ===== Player ===== */
  // Mode: a single exact tone without a mix.
  "pure.title": "Pure tone",
  // Lowercase, inside lines like “432 Hz · pure tone”.
  "pure.word": "pure tone",
  "pure.waveform": "Waveform",
  "pure.sine": "Sine",
  "pure.triangle": "Triangle",
  // Switch for the pure tone. Never “binaural” in the UI.
  "pure.bin": "Headphone beat",
  "pure.binAria": "Headphone beat mode",
  "pure.binOff": "headphones only — switch the output at the top",
  "pure.binNote": "the tone is higher in the right ear",
  "pure.beat": "Difference between ears",
  "pure.bodySub": "a quiet tone octaves lower, 40–80 Hz",
  // A mix the person builds from layers.
  "mix.custom": "Custom mix",
  // Fallback name of a saved mix without a name.
  "mix.defaultName": "Mix",
  "mix.addSub": "build a sound from {n} layers",
  // Keep the no-break space between number and word.
  "mix.layers": {one: "{n}\u00a0layer", other: "{n}\u00a0layers"},
  "mix.layersSp": {one: "{n} layer", other: "{n} layers"},
  // {d} = “30 min”.
  "mix.timer": "timer {d}",
  "mix.deleted": "Mix “{name}” deleted",
  "mix.deleteSure": "Tap again to delete",
  // Lowercase status on the player. Never “binaural”.
  "np.s.bin": "headphone beat",
  // Lowercase status: the Smooth sweep is on.
  "np.s.wave": "smooth sweep",
  // Lowercase status: Endless mode is on.
  "np.s.evo": "endless",
  // Tiny badge on the playing scene tile; also “paused · …” in the mini player.
  "eq.paused": "paused",
  "eq.playing": "playing",
  "st.paused": "Paused",
  "st.playing": "Now playing",
  // Label on the big “continue what you listened to last” card.
  "st.continue": "Continue",
  "st.aria": "{st}: {name}",
  "sc.aria.paused": "{name}, paused. Tap to continue",
  "sc.aria.playing": "{name}, playing. Tap to pause",
  "sugg.aria.paused": "{st}: {name}. Tap to continue",
  "sugg.aria.playing": "{st}: {name}. Tap to pause",
  "aria.pause": "Pause",
  "aria.resume": "Resume",
  "aria.play": "Play",
  "aria.pauseName": "Pause: {name}",
  "aria.playName": "Play: {name}",
  "aria.deleteName": "Delete: {name}",
  // Small caps above the title in the player.
  "np.kind.paused": "Paused",
  "np.kind.ready": "Ready to play",
  // Shown under the number while “Play the bowl” is on.
  "np.playHint": "tap the bowl or trace a circle",
  // Status under the Smooth sweep button when it is on.
  "np.wave.on": "looping",
  // Small text under the star button: what is saved.
  "np.save.freq": "frequency",
  // Under “Save”: it goes to the My library tab (nav.mine). Use the same tab name as nav.mine.
  "np.save.toMine": "to My library",
  "np.proof": "{hz} is exact — check it with any tuner",
  "np.proofLow": "{hz} is exact",
  "np.proofBowls": "Bowls and bells are tuned to {hz}",
  "np.tm.left": "Timer: {d} left",
  "np.tm": "Timer: {d}",
  "np.close": "Minimize player",
  "np.more": "More",
  "np.simpleHint": "Touch the bowl and it will answer",
  // Opens the full player with layers.
  "np.full": "Adjust sound",
  "like.q": "Like it?",
  "coach.text": "Tap a layer to turn it on. Slide up or down to change the volume. Press and hold for settings.",

  /* ===== Output ===== */
  "out.hp.txt": "The cleanest sound, and the headphone beat works.",
  "out.spk.txt": "We’ll add deep bass. The headphone beat doesn’t work on a speaker, so we’ll turn it off.",
  "out.ask": "How do you listen?",
  "out.askSub": "The sound will adapt. You can change this any time with the icon at the top or in Settings.",
  "out.hp": "With headphones",
  "out.spk": "On a speaker",
  // Label next to the icon in the top bar before the person has chosen. Same question as out.ask.
  "out.btn.ask": "How do you listen?",
  "out.btn.hp": "Headphones",
  "out.btn.spk": "Speaker",
  "out.aria.ask": "How are you listening: headphones or a speaker",
  "out.aria.hp": "Sound: headphones. Switch to speaker",
  "out.aria.spk": "Sound: speaker. Switch to headphones",

  /* ===== Toasts ===== */
  "toast.outSpk": "Speaker: deep bass added, headphone beat off",
  "toast.outHp": "Headphones: the headphone beat is available",
  "toast.binHp": "The headphone beat works only in headphones",
  "toast.focusDenied": "Another app is using the sound right now",
  "toast.noisy": "Headphones disconnected — paused",
  // Glossary: “Endless mode”.
  "toast.evoOn": "Endless mode: the mix will slowly change on its own",
  "toast.evoOff": "Endless mode off",
  "toast.reset": "Layers are back to the start",
  "toast.vibOn": "Vibration with bowl and bell strikes is on",
  // Glossary: “Light mode” = a lighter sound engine for slow phones (not a color theme).
  "toast.liteOn": "Light mode: fewer overtones, no echo",
  "toast.liteOff": "Full sound",
  "toast.liteAuto": "The phone couldn’t keep up with the sound — Light mode is on",

  /* ===== Common ===== */
  "common.close": "Close",
  "common.undo": "Undo",
  "common.notNow": "Not now",
  "common.save": "Save",
  "common.done": "Done",
  "common.volume": "Volume",
  "common.delete": "Delete",
  "common.check": "Check",
  "common.checking": "Checking…",
  "common.back": "Back",
  "common.ok": "OK",
  "common.gotIt": "Got it",
  "common.cancel": "Cancel",
  // Link “All →” next to a section title.
  "common.all": "All",

  /* ===== Favorites and My library ===== */
  "fav.add": "Add to favorites",
  "fav.remove": "Remove from favorites",
  "fav.in": "In favorites",
  "fav.addAria": "Add to favorites: {hz}",
  "fav.removeAria": "Remove from favorites: {hz}",
  "fav.playAria": "Play {hz}",
  "fav.removed": "Removed from favorites",
  "fav.added": "{hz} added to favorites",
  "mine.mixes": "Mixes",
  "mine.emptyMixes": "Your mixes will appear here",
  "mine.emptyMixesP": "Play a scene or a Custom mix, adjust the layers and tap Save in the player.",
  "mine.emptyFavs": "No favorite frequencies",
  "mine.emptyFavsP": "Mark frequencies with a star on the Frequencies tab.",
  // Calm listening stat on My library. {time} = “1 h 20 min”.
  "stat.week": "This week: {time}",
  "stat.streak": {one: "{n} day in a row", other: "{n} days in a row"},

  /* ===== Navigation ===== */
  // Bottom tab.
  "nav.listen": "Listen",
  // Bottom tab and section title.
  "nav.freq": "Frequencies",
  // Bottom tab: the person’s own mixes and favorites. The same name is used in np.save.toMine, save.full, save.done.
  "nav.mine": "My library",
  "nav.aria": "Sections",
  "listen.myMixes": "My mixes",
  "listen.scenes": "Scenes",
  "listen.scenesHint": "Tap to play",
  "mini.open": "Open player",
  // Screen reader name of the bottom sheet.
  "sheet.aria": "Panel",

  /* ===== Sheets ===== */
  // Glossary: “Uninterrupted sound” — the feature and wizard that stops Android from cutting the sound at night.
  "bat.title": "Uninterrupted sound",
  "bat.sub": "Android, especially on Samsung, may stop the sound when the screen is off",
  // Use the exact menu names of Android/One UI in your language.
  "bat.hint": "Allow Rezonans to run in the background without restrictions. On Samsung also: Settings → Apps → Rezonans → Battery → “Unrestricted”.",
  "bat.allow": "Allow background activity",
  "bat.app": "Open app settings",
  "timer.title": "Timer",
  "timer.left": "{t} left.",
  "timer.fade": "At the end the sound fades out over about a minute",
  // {what} = “for the pure tone” / “for the scene “Temple””.
  "timer.remember": "We’ll remember it {what}",
  "timer.forPure": "for the pure tone",
  "timer.forScene": "for the scene “{name}”",
  "timer.forMix": "for the mix “{name}”",
  "timer.night": "Quiet night is on, so the sound always turns off by itself.",
  // {d} = “30 minutes” (dur.minLong / dur.hLong).
  "timer.toast": "The sound will fade out in {d}",
  "timer.toastOff": "Timer off",
  // Glossary: “Smooth sweep” — the base frequency glides between chosen frequencies in a loop.
  "wave.title": "Smooth sweep",
  "wave.sub": "The base of the mix glides smoothly between the frequencies you mark, in a loop",
  "wave.list": "Frequencies in the loop",
  "wave.hold": "Stay on each",
  "wave.glide": "Glide",
  // Glossary: “Room echo”.
  "space.title": "Room echo",
  "space.sub": "Where the bowls and bells seem to sound",
  "space.room": "Space",
  "space.lite": "Echo is off in Light mode.",
  "space.pan": "Sound from different sides",
  "space.panSub": "bowls, bells and chimes move between left and right",
  "space.mvol": "Mix volume",
  "save.title": "Save mix",
  "save.sub": "Frequency, layers, sweep, room echo and timer",
  "save.nameAria": "Mix name",
  // Default name of a new mix.
  "save.myMix": "My mix {n}",
  // Default name of a saved scene: “Deep Sleep · night”.
  "save.tod.morning": "morning",
  "save.tod.day": "day",
  "save.tod.evening": "evening",
  "save.tod.sleep": "night",
  "save.full": "You already have {n} mixes — delete some in My library",
  "save.done": "“{name}” is in My library",
  "save.err.space": "Couldn’t save: the phone is low on storage",
  "more.stop": "Stop",
  "more.stopSub": "turn off the sound and the notification",
  // Phone vibrates with each bowl or bell strike.
  "vib.title": "Vibrate with strikes",
  "more.vibSub": "with the bowl and bell — rest the phone on your chest",
  "set.vibSub": "the phone vibrates with the bowl and bell",
  // Glossary: “Endless mode”.
  "evo.title": "Endless mode",
  "evo.sub": "the mix slowly changes on its own: layer volumes and how often strikes come",
  "evo.glide": "Shift the base now and then",
  "evo.glideSub": "every few minutes — gently to a related frequency and back",
  "evo.glideWave": "Has no effect while Smooth sweep is on",
  "simple.title": "Simple player",
  "simple.sub": "just the bowl, timer and pause; layers are behind “Adjust sound”",
  "reset.title": "Reset layers",
  "reset.scene": "back to the scene “{name}”",
  "reset.mix": "back to the mix “{name}”",
  "reset.basic": "tone and bowl",
  "set.title": "Settings",
  "more.setSub": "language, headphones or speaker, soft start, data transfer",
  "fin.title": "Exact frequency",
  // {min} = “1”, {max} = “20,000 Hz”.
  "fin.subMix": "Base of the mix, from {min} to {max}",
  "fin.subPure": "Pure tone, from {min} to {max}",
  "fin.aria": "Frequency in hertz",
  "fin.err": "Enter a number from {min} to {max}",
  // Exact-frequency field: “20.000” / “4,320” could be thousands or a decimal. {a} = 20000, {b} = 4.32 — already formatted with your decimal sign.
  "fin.errAmbig": "Is that thousands or a decimal? Write it as {a} or {b}",
  // The person typed kHz / “2k”. {a} = 2000.
  "fin.errKhz": "Enter the frequency in hertz, for example {a}",
  // Legal-ish: keep the meaning exactly. No claims.
  "disclaimer": "Labels describe traditions, not medical properties. This is not medical treatment.",
  "how.title": "How to listen for the cleanest sound",
  "how.hp": "Headphones",
  "how.hpTxt": "the cleanest frequency. Required for the headphone beat.",
  "how.spk": "A speaker with bass",
  "how.spkTxt": "the sound fills the room and you feel the low end. In Room echo, turn on “Sound from different sides”.",
  "how.phone": "Phone speaker",
  "how.phoneTxt": "only to preview and choose: below ~{hz} it barely plays.",
  "how.exact": "The tone is calculated precisely, to a tenth of a hertz. Turn off the equalizer, Dolby Atmos and “sound enhancement”, and don’t set the volume to maximum.",
  "how.bt": "Bluetooth compresses the sound but doesn’t change the frequency.",
  // Settings: label above two chips (set.out.hp / set.out.spk).
  "set.out": "Listening on",
  "set.out.hp": "Headphones",
  "set.out.spk": "Speaker",
  "set.soft": "Soft start",
  "set.softSub": "the sound fades in over 6 seconds, or 1.5 seconds after a pause",
  // Glossary: “Haptic feedback”.
  "set.haptic": "Haptic feedback",
  "set.hapticSub": "a light tap when you strike the bowl or press\u00a0▶",
  // Glossary: “Light mode” — fewer overtones and no echo for slow phones. NOT a color theme.
  "set.lite": "Light mode",
  "set.liteSub": "fewer overtones, no echo — if the sound stutters",
  "set.liteAuto": "Turned on automatically: the phone couldn’t keep up with the sound",
  "set.roomDef": "Room echo for your own mixes",
  "set.upd": "Updates",
  "set.transfer": "Data transfer",
  "set.transferSub": "move favorites, mixes and settings to another phone",
  "set.export": "Export",
  "set.import": "Import",
  // Legal disclaimer. Keep the meaning; do not soften it.
  "set.fine": "Many people find such sounds relaxing, but there is no scientific evidence that specific frequencies have health effects. This app is not a medical device and does not replace seeing a doctor. Listen at a comfortable volume.",
  "upd.latest": "You have the latest version",
  "upd.noapp": "Update checks work in the Android app",
  "upd.fail": "Couldn’t check: no internet or the server is unavailable",
  "upd.installed": "Installed version {v}",
  "upd.web": "Web version",
  // Settings → Updates, Google Play build (no «Check» button there): shown after the installed version.
  "upd.store": "Updates come through Google Play",
  "upd.available": "Version {v} is available",
  "upd.hint": "Download the APK and open it — the new version installs over the old one, your favorites and mixes stay.",
  "upd.later": "Later",
  "upd.get": "Download",
  "exp.sub": "Favorite frequencies: {f}, mixes: {m}",
  "exp.hint": "Copy the text and keep it, for example in your notes. On the other phone: Settings → Import.",
  "exp.aria": "Data to transfer",
  "exp.share": "Share",
  "exp.copy": "Copy",
  "exp.copied": "Copied",
  "exp.copyFail": "Couldn’t copy — select the text by hand",
  "exp.shareTitle": "Rezonans: favorites and mixes",
  "imp.sub": "Frequencies and mixes are added to yours; nothing is deleted",
  "imp.aria": "Text to import",
  "imp.go": "Import",
  // Counts inside imp.added / imp.addedSet.
  "imp.n.freq": {one: "{n} frequency", other: "{n} frequencies"},
  "imp.n.mix": {one: "{n} mix", other: "{n} mixes"},
  // {f} = imp.n.freq, {m} = imp.n.mix (“3 frequencies”, “1 mix”): the plural is chosen there.
  "imp.added": "Added {f} and {m}",
  // Only frequencies were added ({f} = imp.n.freq) / only mixes ({m} = imp.n.mix).
  "imp.addedF": "Added {f}",
  "imp.addedM": "Added {m}",
  "imp.addedSet": "Added {f} and {m}; settings updated",
  "imp.settings": "Settings updated",
  "imp.nothing": "You already have all of this",
  // {n} = how many did not fit (selects the plural); {m}, {f} = the limits (200, 100).
  "imp.skipped": {one: "{n} item didn’t fit (limit: {m} mixes, {f} frequencies)", other: "{n} items didn’t fit (limit: {m} mixes, {f} frequencies)"},
  "import.err.unreadable": "This doesn’t look like a Rezonans file: the text can’t be read",
  "import.err.empty": "The text has no favorites or mixes",
  // Import with an empty field.
  "import.err.blank": "Paste the text you copied with Export",

  /* ===== Play the bowl, gong ===== */
  // Glossary: “Play the bowl”. Small button on the bowl; may wrap to 2 lines.
  "hand.btn": "Play the bowl",
  "hand.aria": "Play the bowl",
  "hand.ariaOn": "Play the bowl: on. Turn off",
  "hand.bowlAria": "Bowl: tap to strike. Trace a circle with your finger and the bowl sings",
  "hand.needSound": "Turn on the sound and the bowl will answer your touch",
  "gong.oct.same": "exactly on the base",
  "gong.oct.below": {one: "an octave below the base: {hz}", other: "{n} octaves below the base: {hz}"},
  "gong.oct.above": {one: "an octave above the base: {hz}", other: "{n} octaves above the base: {hz}"},
  // {oct} = gong.oct.* (“an octave below the base: 68 Hz”).
  "gong.planet": "The planetary gong sounds {oct}.",
  "gong.planet.same": "The planetary gong sounds exactly on the base: {hz}.",
  "gong.planet.sameNamed": "The planetary gong sounds exactly on the base: {hz} — in the planetary gong tradition this is “{name}”.",
  // Planetary gong tradition names.
  "gong.planet.earth": "Earth",
  "gong.planet.sun": "Sun",
  "gong.planet.moon": "Moon",
  "gong.planet.platonic": "Platonic Year",
  "gong.hint.wind": "Wind gong — flat, bright, with a long shimmer.",
  "gong.hint.tamtam": "Tam-tam — dark and low, it blooms slowly; it sounds in a lower octave of the base: {hz}.",
  "gong.hint.chau": "Chau — after the strike the pitch slides down a little, like a real Chinese gong.",

  /* ===== First run ===== */
  "first.aria": "Welcome",
  "first.bowlAria": "Touch the bowl to make it ring",
  // Big call to action inside the bowl on the first launch.
  "first.tap": "Touch the bowl",
  "first.tapMore": "Touch it again",
  "first.sub": "Real nature, living tones. No ads, no sign-up.",
  "first.hpSub": "the cleanest sound; the headphone beat works",
  "first.spk": "Phone or speaker",
  "first.spkSub": "we’ll add a soft deep bass",
  "first.skip": "Skip",
  "first.need": "What do you need right now?",
  "first.needAria": "{need}: {name}, {d}",
  "first.needAriaNow": "{need}: {name}, {d}. Fits right now",
  "first.freq": "Just listen to frequencies",
  // First-run choice. A wish, not a promise.
  "need.calm": "Unwind",
  "need.focus": "Focus",
  "need.sleep": "Fall asleep",

  /* ===== Uninterrupted sound, Quiet night ===== */
  // Small label above the card.
  "rel.card.small": "Uninterrupted sound",
  // {when} = Last night / Today / Yesterday / a date; {time} = 03:12.
  "rel.card.one": "{when} the sound stopped at {time}",
  // {when} = rel.when.*.mid (mid-sentence form) or a date.
  "rel.card.many": {one: "The sound stopped once, {when} at {time}", other: "The sound stopped {n} times, most recently {when} at {time}"},
  "rel.card.fix": "{lead} — fix it?",
  "rel.card.sub": "Change a couple of phone settings so Android is less likely to turn it off",
  "rel.card.subCrash": "This was a crash in the app itself, not your settings. Sorry about that.",
  "rel.card.fixBtn": "Fix",
  "rel.card.hide": "Hide",
  "rel.when.night": "Last night",
  "rel.when.today": "Today",
  "rel.when.yesterday": "Yesterday",
  // Same as rel.when.night but in the middle of a sentence.
  "rel.when.night.mid": "last night",
  "rel.when.today.mid": "today",
  "rel.when.yesterday.mid": "yesterday",
  "rel.what.lowMemory": "the phone ran out of memory and the system closed the app",
  "rel.what.freezer": "the system froze the app in the background",
  "rel.what.crash": "the app closed because of a crash",
  "rel.what.excessive": "the system decided the app uses too much energy",
  "rel.what.killed": "the system closed the app in the background",
  "rel.what.serviceKilled": "the system stopped background playback",
  "rel.what.rendererGone": "the built-in sound engine restarted",
  "rel.what.activityDestroyed": "the system closed the app window",
  "rel.what.fgsRefused": "Android didn’t allow playing in the background",
  "rel.what.osSuspend": "the system paused the sound",
  "rel.what.gap": "the sound froze for about {d}",
  "rel.what.gapShort": "the sound froze briefly",
  "rel.what.other": "the sound was interrupted",
  // Numbered wizard step.
  "rel.step.n": "{n}. {title}",
  "rel.step.bg": "Allow background activity",
  // Use the exact Android menu names in your language.
  "rel.step.bg.dialog": "An Android window will appear — tap “Allow”. If there is no window: Battery → Unrestricted.",
  "rel.step.bg.settings": "Rezonans settings will open: Battery → Unrestricted.",
  "rel.step.bg.btn": "Allow",
  // Samsung One UI: the exact name of this list in Settings → Battery → Background usage limits, in your language.
  "rel.step.never": "Add to “Never sleeping apps”",
  "rel.step.never.opened": "In the list that opens, tap “+”, select Rezonans and tap “Add”. Samsung will stop putting it to sleep.",
  // Use the exact One UI menu names in your language.
  "rel.step.never.how": "Samsung puts apps to sleep in the background. In Battery settings open “Background usage limits” → “Never sleeping apps” → “+” → Rezonans.",
  "rel.step.never.btn": "Open the list",
  "rel.step.never.ok": "Already added",
  "rel.step.power": "Power saving is on",
  "rel.step.power.d": "In this mode the phone stops background sound sooner. Turn it off for the night, or put the phone on charge.",
  "rel.wiz.sub": "Android, especially on Samsung, may stop the sound when the screen is off, to save battery",
  "rel.wiz.fin": "Done. Android should no longer stop Rezonans in the background. If the sound still stops, we’ll let you know.",
  "rel.androidOnly": "These settings exist only in the Android app",
  "rel.openFail": "Couldn’t open the settings. Open them yourself: Settings → Apps → Rezonans → Battery",
  "rel.log": "When the sound stopped",
  "rel.log.when": "{when}, {time}",
  "rel.log.none": "No interruptions",
  "rel.st.fix": "a few phone settings need attention",
  "rel.st.ok": "all set",
  "rel.st.na": "not available in this version of the app",
  // Glossary: “Quiet night” — sleep/kids mode: gentle start, volume ceiling, always a timer.
  "night.title": "Quiet night",
  "night.sub": "for sleep and for kids: the sound fades in gently, never gets louder than you chose and turns itself off with a timer",
  "night.max": "Maximum volume",
  "night.timer": "Default timer",
  // Volume ceiling in words (never decibels).
  "night.lvl.1": "very quiet",
  "night.lvl.2": "quiet",
  "night.lvl.3": "soft",
  "night.lvl.4": "almost normal",
  "night.lvl.5": "normal",
  "night.toastOn": "Quiet night: gentle start, lower volume, always a timer",
  "night.toastOff": "Quiet night off",

  /* ===== Hush, Night screen, Dial, Character ===== */
  // Glossary: “Hush” — fades everything out over 3 seconds and pauses.
  "hush.btn": "Hush",
  "hush.aria": "Hush: fade out and pause",
  "hush.cancelAria": "Cancel the fade-out",
  "hush.toast": "Hush: the sound will fade out in 3 seconds. Tap again to cancel",
  // Short button label for the Night screen.
  "nightScr.btn": "Night",
  // Glossary: “Night screen” — black screen with a dim ring.
  "nightScr.aria": "Night screen",
  "nightScr.hint": "Double-tap\u00a0to\u00a0pause · Swipe\u00a0down\u00a0to\u00a0exit · Hold\u00a0to\u00a0hush",
  "nightScr.bright": "Tip: lower the screen brightness to make it even darker",
  "nightScr.exit": "Exit the night screen",
  "nightScr.hushing": "Hushing…",
  "nightScr.already": "Already paused",
  "nightScr.back": "Sound is back",
  "nightScr.ended": "The sound has ended",
  "nightScr.left": {one: "{n} min left", other: "{n} min left"},
  "nightScr.playing": "Playing",
  "nightScr.auto": "Auto night screen",
  "nightScr.autoHint": "Turns on when sound is playing at night (from {from} to {to}) or in a Sleep scene and the screen hasn’t been touched. Double-tap to pause, swipe down to exit.",
  // Glossary: “Mix with other audio”.
  "mixwith.title": "Mix with other audio",
  "mixwith.sub": "when another sound starts, Rezonans gets quieter instead of pausing",
  "mixwith.androidOnly": "Works in the Android app",
  "dial.aria": "Frequency control",
  "dial.ruler": "Ruler",
  // A rotary knob instead of the ruler.
  "dial.disc": "Dial",
  "dial.discAria": "Frequency, dial",
  "dial.pureAria": "Pure tone frequency, dial",
  // Button: fine mode with 0.1 Hz steps; {hz} = “0.1 Hz”.
  "dial.fine": "Fine · {hz}",
  "dial.fineOn": "fine",
  // Glossary: “Character” — tone color softer ↔ brighter; frequencies stay the same.
  "tilt.title": "Character",
  "tilt.menu": "Sound character",
  "tilt.menuSub": "softer or brighter, same frequencies",
  // In the menu row: “softer or brighter, same frequencies · now: 20% softer”. {v} = the current value; keep your language’s colon.
  "tilt.now": "now: {v}",
  "tilt.nowCap": "Now",
  "tilt.sub": "Tone color for this scene or mix",
  "tilt.softer": "softer",
  "tilt.brighter": "brighter",
  "tilt.note": "Softer means quieter high overtones; brighter means more sparkle. Frequencies stay the same. Remembered for each scene or mix and saved with the mix. Double-tap the slider to reset.",
  "tilt.reset": "As designed",
  "tilt.asIs": "as designed",
  "tilt.softerBy": "{p}% softer",
  "tilt.brighterBy": "{p}% brighter",

  /* ===== Widget ===== */
  // Home-screen widget subtitle when nothing is playing.
  "widget.idle": "Tap to continue",

  /* ===== 2.0 “Sound constructor”: UI ===== */
  // 2.0 “Sound constructor”: the section with noise, water, air & fire, birds and voices (Listen screen, player, picker sheet).
  "amb.title": "Sounds",
  // Listen screen, hint next to “Sounds”: the chips start a sound immediately.
  "amb.quickHint": "One tap — and it plays",
  // Last chip of the quick sounds row: opens the full sound picker.
  "amb.all": "All sounds",
  // Player: accessible name of the “+ Sounds” tile.
  "amb.add": "Add sounds",
  // Player, small counter on the “+ Sounds” tile: sounds in the mix / maximum (e.g. 2/6).
  "amb.count": "{n}/{max}",
  // Sound picker subtitle: how many sounds are in the mix out of the maximum.
  "amb.countLong": "{n} of {max} in the mix",
  // Message when the mix already has the maximum number of sounds ({n} = 6).
  "amb.full": "Up to {n} sounds in one mix",
  // Name of a sound whose module did not load (generic).
  "amb.unknown": "Sound",
  // Mix description when nothing is switched on.
  "amb.silent": "silence",
  // Sound picker when no sound family could be loaded.
  "amb.none": "Sounds didn’t load. Restart the app.",
  // Sound sheet: the sound came from a newer version or its module failed to load.
  "amb.missing": "This sound isn’t available in this version. It stays in the mix but is silent.",
  // Sound sheet switch (⚡): the sound slowly varies by itself like in nature.
  "amb.live": "Living sound",
  // Explanation under “Living sound”.
  "amb.liveSub": "Changes slowly and naturally, never on a loop",
  // Sound sheet button: remove the sound from the mix.
  "amb.remove": "Remove",
  // Message after removing a sound; {name} = sound name.
  "amb.removed": "Removed: {name}",
  // Settings switch: also show sounds marked as not finished.
  "amb.beta": "Experimental sounds",
  "amb.betaSub": "Show sounds that are still being tuned",
  // Tiny tag on an experimental sound tile.
  "amb.betaTag": "beta",
  // Sound family tab: white, pink, brown noise, fan, train…
  "fam.noise": "Noise",
  // Sound family tab: rain, sea, stream, waterfall.
  "fam.water": "Water",
  // Sound family tab: wind, leaves, fireplace, crickets.
  "fam.air": "Air & fire",
  // Sound family tab.
  "fam.birds": "Birds",
  // Sound family tab: wordless om, monks, choir, hum (they follow the tone’s key).
  "fam.voice": "Voices",
  // Slider: volume of everything in the mix at once (not the phone volume).
  "mix.master": "Whole mix volume",
  // Turns off every layer and removes all sounds from the current mix (Undo is offered).
  "mix.clear": "Clear all",
  "mix.clearSub": "Turn off all layers and remove sounds",
  "mix.cleared": "Mix cleared",
  // Timer sheet: section to stop the sound at a clock time (e.g. 07:00) instead of after N minutes.
  "timer.until": "Until a time",
  // Timer label; {time} is a formatted clock time.
  "timer.untilLbl": "until {time}",
  // Button next to the clock field: use this time.
  "timer.untilSet": "Set",
  "timer.untilToast": "The sound will fade out at {time}",
  // Scene name (2.0, built on the new sounds).
  "scene.white-noise": "White Noise",
  "scene.white-noise.d": "an even hiss for focus or sleep",
  // Scene name (2.0, built on the new sounds).
  "scene.rain-roof": "Rain on the Roof",
  "scene.rain-roof.d": "rain overhead, a rare soft bowl",
  // Scene name (2.0, built on the new sounds).
  "scene.sea-night": "Night by the Sea",
  "scene.sea-night.d": "waves, crickets, a low tone",
  // Scene name (2.0, built on the new sounds).
  "scene.fireplace": "Fireplace",
  "scene.fireplace.d": "crackling fire, wind outside",
  // Scene name (2.0, built on the new sounds).
  "scene.forest-morning": "Forest Morning",
  "scene.forest-morning.d": "birdsong, a stream, chimes",
  // Scene name (2.0, built on the new sounds).
  "scene.om": "Om",
  "scene.om.d": "a low om, tone and large bowl",

  // @amb-sounds-begin (generated by scripts/merge-amb-i18n.mjs — edit www/js/ambient/*.i18n.json or scripts/amb-i18n-extra.json, not here)
  // Sound names (snd.<id>) and short descriptions (snd.<id>.d, ≤ 40 chars). Honest: what you hear, no health claims.
  "snd.air.campfire": "Campfire",
  "snd.air.campfire.d": "Open fire and crickets",
  "snd.air.crickets": "Crickets",
  "snd.air.crickets.d": "Crickets at night",
  "snd.air.fire": "Fireplace",
  "snd.air.fire.d": "Flames, crackle and pops",
  "snd.air.frogs": "Frogs",
  "snd.air.frogs.d": "A rice field at night",
  "snd.air.leaves": "Breeze in leaves",
  "snd.air.leaves.d": "Light wind and rustling leaves",
  "snd.air.night": "Summer night",
  "snd.air.night.d": "Night insects in September",
  "snd.air.wind": "Wind",
  "snd.air.wind-storm": "Storm wind",
  "snd.air.wind-storm.d": "A strong gale",
  "snd.air.wind.d": "Wind in the reeds by the sea",
  "snd.birds.cuckoo": "Cuckoo",
  "snd.birds.cuckoo.d": "Distant cuckoo and a few birds",
  "snd.birds.dawn": "Dawn birds",
  "snd.birds.dawn.d": "Dawn chorus in Brittany",
  "snd.birds.evening": "Nightingales",
  "snd.birds.evening.d": "Nightingales in Provence",
  "snd.birds.forest": "Forest birds",
  "snd.birds.forest.d": "Birds in the woods",
  "snd.noise.ac": "Air conditioner",
  "snd.noise.ac.d": "Steady airflow with a low hum",
  "snd.noise.airplane": "Airplane cabin",
  "snd.noise.airplane.d": "Cabin rumble and engine drone",
  "snd.noise.blue": "Blue noise",
  "snd.noise.blue.d": "Bright, airy high hiss",
  "snd.noise.brown": "Brown noise",
  "snd.noise.brown-deep": "Deep brown",
  "snd.noise.brown-deep.d": "Smoothed brown, a soft low rumble",
  "snd.noise.brown.d": "Dark and low, like distant surf",
  "snd.noise.fan": "Fan",
  "snd.noise.fan.d": "A real box fan",
  "snd.noise.green": "Green noise",
  "snd.noise.green.d": "Mid-range noise around 500 Hz",
  "snd.noise.grey": "Grey noise",
  "snd.noise.grey.d": "Tuned to sound even to the ear",
  "snd.noise.heartbeat": "Heartbeat",
  "snd.noise.heartbeat.d": "Slow beat and a muffled whoosh",
  "snd.noise.pink": "Pink noise",
  "snd.noise.pink.d": "Balanced, like steady rain",
  "snd.noise.shush": "Shush",
  "snd.noise.shush.d": "Rhythmic \"shhh\", like a parent's",
  "snd.noise.train": "Train",
  "snd.noise.train.d": "Between carriages, wheels clacking",
  "snd.noise.white": "White noise",
  "snd.noise.white-soft": "Soft white",
  "snd.noise.white-soft.d": "White noise with the hiss softened",
  "snd.noise.white.d": "Even hiss across all pitches",
  "snd.voice.choir": "Choir",
  "snd.voice.choir.d": "Wordless aah/ooh chord on your tone",
  "snd.voice.hum": "Humming",
  "snd.voice.hum.d": "Soft mmm on the out-breath",
  "snd.voice.monks": "Monks' drone",
  "snd.voice.monks.d": "Low throat drone with overtones",
  "snd.voice.om": "Om",
  "snd.voice.om.d": "Sung A-U-M, tuned to your tone",
  "snd.water.rain": "Rain",
  "snd.water.rain-car": "Rain on a car",
  "snd.water.rain-car.d": "Heard from inside the car",
  "snd.water.rain-heavy": "Heavy rain",
  "snd.water.rain-heavy.d": "Dense downpour, covers other noise",
  "snd.water.rain-leaves": "Rain on leaves",
  "snd.water.rain-leaves.d": "Rain in the forest",
  "snd.water.rain-light": "Light rain",
  "snd.water.rain-light.d": "A rainy night in Kyoto",
  "snd.water.rain-roof": "Rain on a roof",
  "snd.water.rain-roof.d": "Drops on a tin roof",
  "snd.water.rain-tent": "Rain on a tent",
  "snd.water.rain-tent.d": "Soft taps on the fabric",
  "snd.water.rain-window": "Rain on the window",
  "snd.water.rain-window.d": "Ticks on glass, rain muffled outside",
  "snd.water.rain.d": "Steady rain over a lake",
  "snd.water.river": "River",
  "snd.water.river.d": "Wide, even flow",
  "snd.water.sea-calm": "Calm sea",
  "snd.water.sea-calm.d": "Tide among the rocks",
  "snd.water.sea-room": "Distant sea from the room",
  "snd.water.sea-room.d": "Muffled surf through the wall",
  "snd.water.shore": "Waves on the shore",
  "snd.water.shore.d": "Waves on a Hawaiian beach",
  "snd.water.storm": "Rain with distant thunder",
  "snd.water.storm.d": "Rolling thunder and rain",
  "snd.water.stream": "Babbling brook",
  "snd.water.stream.d": "Water bubbling over stones",
  "snd.water.surf": "Surf",
  "snd.water.surf.d": "Bigger waves crashing",
  "snd.water.waterfall": "Distant waterfall",
  "snd.water.waterfall.d": "Dense, steady roar",
  // @amb-sounds-end,
  "share.title": "Share this mix",
  "share.sub": "A link that opens and plays in any browser",
  "share.empty": "Turn on at least one sound first",
  "shared.title": "A mix for you",
  "shared.sub": "Tap Listen — turn the volume down first if it’s loud",
  "shared.bad": "This link is broken or incomplete. Ask for it again.",
  "shared.new": "This mix was made in a newer version. Update the app to open it.",
  "shared.play": "Listen",
  "shared.save": "Save to my mixes",
  "web.install": "Install as an app",
  "web.installSub": "Opens from the home screen and works offline",
  "web.installIos": "Safari: Share → Add to Home Screen",
  "web.installMenu": "Your browser’s menu → Install or Add to Home Screen",
  "web.installGo": "Install",
  "set.privacy": "Privacy",
  "rec.title": "Sound recordings",
  "rec.sub": "Tones, bowls and noise are generated on your phone. Nature sounds are real recordings by these people, cut and levelled for the app. Thank you!",
};
