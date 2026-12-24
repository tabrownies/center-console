/**
 * Curated party-game categories for Last Word.
 * Each prompt has plenty of creative answers and room for hilarious borderline calls.
 */
export const CATEGORY_PROMPTS = Object.freeze([
  // Food & Drink
  "Pizza toppings",
  "Things you put in a sandwich",
  "Ice cream flavors",
  "Breakfast foods",
  "Fruits with seeds",
  "Things you dip in ketchup",
  "Crunchy snacks",
  "Things in a refrigerator",
  "Fast food items",
  "Kinds of pasta",
  "Things you can grill",
  "Desserts served warm",
  "Vegetables kids hate",
  "Things you drink with a straw",
  "Candies you get at Halloween",
  "Types of cheese",
  "Foods you eat with your hands",
  "Soups and stews",
  "Spices and herbs",
  "Things you find at a bakery",

  // Animals & Nature
  "Animals that can swim",
  "Animals with tails",
  "Animals smaller than a shoebox",
  "Animals that lay eggs",
  "Things you see at a zoo",
  "Creepy crawlies",
  "Dog breeds",
  "Birds that cannot fly (or barely do)",
  "Animals with stripes or spots",
  "Things in the ocean",
  "Weather phenomena",
  "Trees and plants",
  "Things you find in the forest",
  "Animals that live in cold places",
  "Things in outer space",

  // Everyday Objects & Home
  "Things with buttons",
  "Things you find in a junk drawer",
  "Things in a bathroom",
  "Things you plug into a wall",
  "Things made of glass",
  "Things with wheels",
  "Things you keep in your pockets",
  "Things in a kitchen cabinet",
  "Things that have a screen",
  "Things you sit on",
  "Things that make noise",
  "Things you lose all the time",
  "Things with zippers",
  "Things that are round",
  "Things you pack in a suitcase",
  "Things in a garage",
  "Things you buy at a hardware store",
  "Things made of wood",
  "Things that float",
  "Things that are sticky",

  // Places & Travel
  "Countries in Europe",
  "US States",
  "Capital cities",
  "Places you have to wait in line",
  "Things you see on a road trip",
  "Places you have to be quiet",
  "Things at an airport",
  "Vacation destinations",
  "Things you see at the beach",
  "Rooms or buildings on a campus",
  "Things you bring camping",
  "Modes of transportation",
  "Famous landmarks",
  "Places you go on a first date",
  "Things you see at an amusement park",

  // Pop Culture, Games & Arts
  "Animated movies",
  "Superheroes or villains",
  "Musical instruments",
  "Board games or card games",
  "Video game characters",
  "Sports played with a ball",
  "Olympic sports",
  "Things in a movie theater",
  "Famous fictional animals",
  "Music genres",
  "TV show genres or tropes",
  "Classic fairy tale characters",
  "Hobbies people brag about",
  "Dance moves",
  "Things at a concert",

  // People, Jobs & School
  "Jobs that require a uniform",
  "School subjects",
  "Things in a classroom",
  "Things a doctor uses",
  "Historical figures",
  "Things you see at a wedding",
  "Holiday traditions",
  "Things at a birthday party",
  "Things people collect",
  "Excuses for being late",

  // Colors, Shapes & Sensory
  "Things that are yellow",
  "Things that are red",
  "Things that are green",
  "Things that smell amazing",
  "Things that smell terrible",
  "Things that are freezing cold",
  "Things that are super hot",
  "Things that are soft",
  "Things that are sharp",
  "Things that glow in the dark",
  "Things that are heavier than a car",
  "Things that are tiny",

  // Fun & Chaotic Party Categories
  "Things you do before bed",
  "Things you shout when you stub your toe (clean!)",
  "Terrible gifts to receive",
  "Things you should never put in a microwave",
  "Things you find under the couch cushions",
  "Things you can juggle (at least once)",
  "Reasons to call in sick",
  "Things that run on batteries",
  "Things with stripes",
  "Things that melt",
  "Words that rhyme with 'cat'",
  "Things you do on a rainy day",
  "Things at a carnival",
  "Types of shoes",
  "Articles of clothing",
  "Things made of metal",
]);

/**
 * Create a shuffled, non-repeating category prompt deck.
 * @param {() => number} [random]
 */
export function createPromptDeck(random = Math.random) {
  /** @type {string[]} */
  let remaining = [];

  function refill() {
    remaining = [...CATEGORY_PROMPTS];
    for (let index = remaining.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      const temporary = remaining[index];
      remaining[index] = remaining[swapIndex];
      remaining[swapIndex] = temporary;
    }
  }

  return {
    /** @returns {string} */
    next() {
      if (remaining.length === 0) {
        refill();
      }
      return /** @type {string} */ (remaining.pop());
    },
  };
}
