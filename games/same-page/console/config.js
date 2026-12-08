export const CONFIG = {
  totalRounds: 3,
  maxClueWords: 5,

  // Chill countdown timers (seconds)
  introSeconds: 12,
  writeSeconds: 75,
  guessSeconds: 45,
  revealSeconds: 8,
  standingsSeconds: 8,

  // Target range on 0..100 scale (kept slightly off the extreme edges so bands fit nicely)
  targetMin: 8,
  targetMax: 92,

  // Scoring band half-widths (in 0..100 units from target center)
  // Bullseye (4 pts): within +/- 3.5 | Close (3 pts): within +/- 9.5 | Near (2 pts): within +/- 15.5
  band4HalfWidth: 3.5,
  band3HalfWidth: 9.5,
  band2HalfWidth: 15.5,
};

export const PLAYER_COLORS = [
  "#ef4444", // red
  "#3b82f6", // blue
  "#22c55e", // green
  "#f59e0b", // amber
  "#a855f7", // purple
  "#06b6d4", // cyan
  "#ec4899", // pink
  "#84cc16", // lime
  "#f97316", // orange
  "#14b8a6", // teal
  "#eab308", // yellow
  "#e879f9", // fuchsia
];

/** @type {import("../types.js").SpectrumPair[]} */
export const SPECTRUM_PAIRS = [
  // Classic & Physical
  ["Cold", "Hot"],
  ["Soft", "Hard"],
  ["Quiet", "Loud"],
  ["Dry", "Wet"],
  ["Heavy", "Light"],
  ["Dark", "Bright"],
  ["Smooth", "Rough"],
  ["Short", "Long"],
  ["Tiny", "Massive"],
  ["Slow", "Fast"],
  ["Fragile", "Indestructible"],
  ["Soggy", "Crunchy"],
  ["Sticky", "Slippery"],
  ["Fluffy", "Spiky"],
  ["Stale", "Fresh"],
  ["Wobbly", "Rock Solid"],
  ["Clean", "Filthy"],
  ["Dull", "Razor Sharp"],
  ["Empty", "Packed"],
  ["Flat", "Bouncy"],

  // Food & Senses
  ["Sweet", "Savory"],
  ["Mild", "Spicy"],
  ["Bland", "Flavor Explosion"],
  ["Healthy", "Unhealthy"],
  ["Snack", "Full Meal"],
  ["Better Hot", "Better Cold"],
  ["Disgusting", "Delicious"],
  ["Smells Bad", "Smells Amazing"],
  ["Feels Bad", "Feels Amazing"],
  ["Bad Pizza Topping", "Great Pizza Topping"],

  // Vibes & Everyday Life
  ["Boring", "Exciting"],
  ["Cheap", "Expensive"],
  ["Underrated", "Overrated"],
  ["Guilty Pleasure", "Actually Good"],
  ["Weak", "Strong"],
  ["Cute", "Terrifying"],
  ["Harmless", "Deadly"],
  ["Messy", "Neat"],
  ["Lazy", "Productive"],
  ["Easy to Do", "Impossible to Do"],
  ["Useless", "Essential"],
  ["Old-Fashioned", "Futuristic"],
  ["Awkward", "Smooth"],
  ["Weird", "Normal"],
  ["Low Effort", "High Effort"],
  ["Forgettable", "Iconic"],
  ["Scam", "Total Bargain"],
  ["Cringe", "Cool"],
  ["Chaotic", "Orderly"],
  ["Trashy", "Classy"],
  ["Relaxing", "Stressful"],
  ["Common", "Rare"],
  ["Silly", "Serious"],
  ["Annoying", "Delightful"],
  ["Risky", "Safe"],
  ["Tacky", "Timeless"],
  ["Underwhelming", "Mind-Blowing"],
  ["Predictable", "Shocking"],
  ["Uncomfortable", "Cozy"],
  ["Cluttered", "Minimalist"],
  ["Plain", "Fancy"],
  ["Ugly", "Gorgeous"],
  ["Clumsy", "Graceful"],
  ["Casual", "Formal"],
  ["Sad", "Joyful"],
  ["Scary", "Wholesome"],
  ["Rude", "Polite"],
  ["Selfish", "Generous"],
  ["Dumb", "Genius"],
  ["Lucky", "Skillful"],
  ["Guilty", "Innocent"],
  ["Rebellious", "By the Book"],
  ["Childish", "Mature"],
  ["Humble", "Massive Flex"],

  // Social, Opinions & Pop Culture
  ["Red Flag", "Green Flag"],
  ["NPC Energy", "Main Character Energy"],
  ["Feels Illegal", "Totally Normal"],
  ["Unpopular Opinion", "Universal Truth"],
  ["Small Talk", "Deep Conversation"],
  ["Bad Excuse", "Valid Excuse"],
  ["Bad Advice", "Life-Changing Advice"],
  ["Forgivable", "Unforgivable"],
  ["Ruins the Mood", "Makes the Night"],
  ["Fake Smile", "Genuine Joy"],
  ["Villain", "Hero"],
  ["Sidekick", "Lead Role"],
  ["Underdog", "Favorite to Win"],
  ["Niche", "Mainstream"],
  ["Local", "Global"],
  ["Amateur", "Professional"],
  ["Outdated", "Trendy"],
  ["Nerd Thing", "Jock Thing"],
  ["Introvert Activity", "Extrovert Activity"],
  ["Morning Thing", "Late-Night Thing"],
  ["Weekend Vibe", "Monday Vibe"],
  ["Needs Talent", "Anyone Can Do It"],
  ["Needs Instructions", "Completely Intuitive"],
  ["Tourist Trap", "Hidden Gem"],
  ["Forgettable Movie", "Masterpiece"],
  ["Forgettable Song", "Absolute Banger"],
  ["Needs a Sequel", "Never Touch It Again"],
  ["Boring Name", "Cool Name"],
  ["Bad Band Name", "Great Band Name"],
  ["Bad Tattoo", "Awesome Tattoo"],

  // Hypotheticals & Party Debates
  ["Bad Superpower", "Great Superpower"],
  ["Worst Gift", "Best Gift"],
  ["Bad First Date", "Great First Date"],
  ["Bad Pet", "Great Pet"],
  ["Worst Chore", "Best Chore"],
  ["Bad Habit", "Good Habit"],
  ["Low Stakes", "Life or Death"],
  ["Worst Place to Nap", "Best Place to Nap"],
  ["Worst Place to Get Stuck", "Best Place to Get Stuck"],
  ["Useless in an Apocalypse", "Saves Your Life"],
  ["Bad Time Machine Stop", "Best Time Machine Stop"],
  ["Worst Name for a Boat", "Best Name for a Boat"],
  ["Easy to Lose", "Impossible to Lose"],
  ["Hard to Pronounce", "Rolls Off the Tongue"],
  ["Better as a Kid", "Better as an Adult"],
  ["Waste of Time", "Time Well Spent"],
];

/**
 * @param {number} guess
 * @param {number} target
 * @returns {0 | 2 | 3 | 4}
 */
export function scoreGuess(guess, target) {
  const distance = Math.abs(guess - target);
  if (distance <= CONFIG.band4HalfWidth) return 4;
  if (distance <= CONFIG.band3HalfWidth) return 3;
  if (distance <= CONFIG.band2HalfWidth) return 2;
  return 0;
}

/**
 * @param {string} text
 * @returns {number}
 */
export function countWords(text) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
