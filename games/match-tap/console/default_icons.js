/**
 * 57 distinct, bold, colorful hand-crafted SVG icons on transparent backgrounds.
 * Powers the full 8-per-card (57-symbol) Match Tap deck out of the box and
 * cleanly tops up custom packs that have fewer images than a chosen card tier.
 */

/** @typedef {import("../types.js").CatalogImage} CatalogImage */

/** @type {Array<[string, string, string]>} */
const ICON_DEFINITIONS = [
  // ---- Animals (12) ----
  [
    "cat",
    "Cat",
    `<polygon points="34,64 40,20 72,44" fill="#fb923c" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <polygon points="126,64 120,20 88,44" fill="#fb923c" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="80" cy="88" r="48" fill="#fb923c" stroke="#1e293b" stroke-width="6"/>
     <circle cx="62" cy="82" r="7" fill="#1e293b"/><circle cx="98" cy="82" r="7" fill="#1e293b"/>
     <polygon points="73,94 87,94 80,103" fill="#ec4899" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
     <path d="M68,108 Q80,118 92,108" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
     <path d="M26,90 H50 M26,102 H50 M110,90 H134 M110,102 H134" stroke="#1e293b" stroke-width="4.5" stroke-linecap="round"/>`,
  ],
  [
    "dog",
    "Dog",
    `<ellipse cx="32" cy="86" rx="18" ry="34" transform="rotate(14 32 86)" fill="#92400e" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="128" cy="86" rx="18" ry="34" transform="rotate(-14 128 86)" fill="#92400e" stroke="#1e293b" stroke-width="6"/>
     <circle cx="80" cy="84" r="46" fill="#d97706" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="80" cy="100" rx="22" ry="16" fill="#fef3c7" stroke="#1e293b" stroke-width="4"/>
     <circle cx="63" cy="74" r="7" fill="#1e293b"/><circle cx="97" cy="74" r="7" fill="#1e293b"/>
     <ellipse cx="80" cy="92" rx="10" ry="7" fill="#1e293b"/>
     <path d="M74,108 Q80,122 86,108" fill="#f43f5e" stroke="#1e293b" stroke-width="4"/>`,
  ],
  [
    "fox",
    "Fox",
    `<polygon points="28,74 36,18 72,50" fill="#ea580c" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <polygon points="132,74 124,18 88,50" fill="#ea580c" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <polygon points="80,136 24,78 44,48 116,48 136,78" fill="#f97316" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <polygon points="80,136 32,84 62,84 80,104 98,84 128,84" fill="#fffbeb" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <circle cx="60" cy="76" r="6.5" fill="#1e293b"/><circle cx="100" cy="76" r="6.5" fill="#1e293b"/>
     <circle cx="80" cy="126" r="9" fill="#1e293b"/>`,
  ],
  [
    "owl",
    "Owl",
    `<ellipse cx="80" cy="88" rx="46" ry="52" fill="#8b5cf6" stroke="#1e293b" stroke-width="6"/>
     <polygon points="40,46 34,20 62,38" fill="#7c3aed" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <polygon points="120,46 126,20 98,38" fill="#7c3aed" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="62" cy="74" r="20" fill="#ffffff" stroke="#1e293b" stroke-width="5"/>
     <circle cx="98" cy="74" r="20" fill="#ffffff" stroke="#1e293b" stroke-width="5"/>
     <circle cx="62" cy="74" r="9" fill="#1e293b"/><circle cx="98" cy="74" r="9" fill="#1e293b"/>
     <polygon points="72,88 88,88 80,104" fill="#facc15" stroke="#1e293b" stroke-width="4" stroke-linejoin="round"/>
     <path d="M58,118 Q80,132 102,118" fill="none" stroke="#ddd6fe" stroke-width="7" stroke-linecap="round"/>`,
  ],
  [
    "penguin",
    "Penguin",
    `<ellipse cx="80" cy="84" rx="46" ry="54" fill="#1e293b" stroke="#0f172a" stroke-width="6"/>
     <ellipse cx="80" cy="96" rx="30" ry="38" fill="#f8fafc"/>
     <circle cx="64" cy="64" r="7" fill="#ffffff"/><circle cx="65" cy="64" r="3.5" fill="#0f172a"/>
     <circle cx="96" cy="64" r="7" fill="#ffffff"/><circle cx="95" cy="64" r="3.5" fill="#0f172a"/>
     <polygon points="68,74 92,74 80,92" fill="#f97316" stroke="#0f172a" stroke-width="4" stroke-linejoin="round"/>
     <ellipse cx="60" cy="136" rx="14" ry="8" fill="#f97316" stroke="#0f172a" stroke-width="4"/>
     <ellipse cx="100" cy="136" rx="14" ry="8" fill="#f97316" stroke="#0f172a" stroke-width="4"/>`,
  ],
  [
    "frog",
    "Frog",
    `<circle cx="52" cy="48" r="20" fill="#22c55e" stroke="#1e293b" stroke-width="6"/>
     <circle cx="108" cy="48" r="20" fill="#22c55e" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="80" cy="94" rx="54" ry="42" fill="#22c55e" stroke="#1e293b" stroke-width="6"/>
     <circle cx="52" cy="48" r="10" fill="#ffffff"/><circle cx="52" cy="48" r="5" fill="#1e293b"/>
     <circle cx="108" cy="48" r="10" fill="#ffffff"/><circle cx="108" cy="48" r="5" fill="#1e293b"/>
     <circle cx="46" cy="96" r="8" fill="#f472b6" opacity="0.7"/>
     <circle cx="114" cy="96" r="8" fill="#f472b6" opacity="0.7"/>
     <path d="M52,102 Q80,124 108,102" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>`,
  ],
  [
    "octopus",
    "Octopus",
    `<path d="M36,92 C22,118 32,140 46,134 C54,130 56,112 60,104 C62,126 68,144 80,144 C92,144 98,126 100,104 C104,112 106,130 114,134 C128,140 138,118 124,92" fill="#ec4899" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="80" cy="64" r="44" fill="#ec4899" stroke="#1e293b" stroke-width="6"/>
     <circle cx="64" cy="68" r="9" fill="#ffffff" stroke="#1e293b" stroke-width="4"/>
     <circle cx="96" cy="68" r="9" fill="#ffffff" stroke="#1e293b" stroke-width="4"/>
     <circle cx="64" cy="68" r="4" fill="#1e293b"/><circle cx="96" cy="68" r="4" fill="#1e293b"/>`,
  ],
  [
    "whale",
    "Whale",
    `<path d="M22,94 C22,56 54,44 90,48 C118,52 132,74 128,96 C125,112 110,122 80,122 L38,122 C26,122 22,110 22,94 Z" fill="#0284c7" stroke="#1e293b" stroke-width="6"/>
     <path d="M122,86 C140,74 146,56 134,48 C126,58 122,68 118,76" fill="#0284c7" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M24,104 Q54,104 72,120 L38,122 C26,122 24,114 24,104 Z" fill="#e0f2fe"/>
     <circle cx="48" cy="84" r="6" fill="#1e293b"/>
     <path d="M74,44 Q70,22 56,22 M74,44 Q78,22 92,22" fill="none" stroke="#38bdf8" stroke-width="6" stroke-linecap="round"/>`,
  ],
  [
    "duck",
    "Duck",
    `<ellipse cx="76" cy="104" rx="48" ry="32" fill="#facc15" stroke="#1e293b" stroke-width="6"/>
     <circle cx="64" cy="58" r="28" fill="#facc15" stroke="#1e293b" stroke-width="6"/>
     <path d="M38,56 L16,62 L38,70 Z" fill="#f97316" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <circle cx="56" cy="52" r="5.5" fill="#1e293b"/>
     <path d="M68,98 Q96,92 108,110 Q86,118 68,108 Z" fill="#eab308" stroke="#1e293b" stroke-width="4.5"/>`,
  ],
  [
    "butterfly",
    "Butterfly",
    `<ellipse cx="46" cy="58" rx="30" ry="26" fill="#38bdf8" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="114" cy="58" rx="30" ry="26" fill="#38bdf8" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="52" cy="104" rx="22" ry="22" fill="#f472b6" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="108" cy="104" rx="22" ry="22" fill="#f472b6" stroke="#1e293b" stroke-width="6"/>
     <rect x="72" y="38" width="16" height="84" rx="8" fill="#1e293b"/>
     <path d="M76,40 Q64,18 54,22 M84,40 Q96,18 106,22" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>`,
  ],
  [
    "ladybug",
    "Ladybug",
    `<circle cx="80" cy="40" r="20" fill="#1e293b"/>
     <ellipse cx="80" cy="92" rx="46" ry="48" fill="#ef4444" stroke="#1e293b" stroke-width="6"/>
     <line x1="80" y1="44" x2="80" y2="140" stroke="#1e293b" stroke-width="6"/>
     <circle cx="58" cy="76" r="8" fill="#1e293b"/><circle cx="102" cy="76" r="8" fill="#1e293b"/>
     <circle cx="54" cy="108" r="8" fill="#1e293b"/><circle cx="106" cy="108" r="8" fill="#1e293b"/>
     <path d="M68,26 L56,14 M92,26 L104,14" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>`,
  ],
  [
    "bee",
    "Bee",
    `<ellipse cx="64" cy="44" rx="20" ry="14" transform="rotate(-24 64 44)" fill="#e0f2fe" stroke="#1e293b" stroke-width="5"/>
     <ellipse cx="96" cy="44" rx="20" ry="14" transform="rotate(24 96 44)" fill="#e0f2fe" stroke="#1e293b" stroke-width="5"/>
     <ellipse cx="80" cy="90" rx="50" ry="36" fill="#facc15" stroke="#1e293b" stroke-width="6"/>
     <path d="M64,56 V124 M86,54 V126 M108,62 V118" stroke="#1e293b" stroke-width="11"/>
     <polygon points="128,90 144,90 130,98" fill="#1e293b"/>
     <circle cx="46" cy="84" r="5.5" fill="#1e293b"/>`,
  ],

  // ---- Food & Drink (12) ----
  [
    "pizza",
    "Pizza",
    `<path d="M80,18 L138,132 Q80,148 22,132 Z" fill="#facc15" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M22,126 Q80,144 138,126" fill="none" stroke="#d97706" stroke-width="14" stroke-linecap="round"/>
     <path d="M22,126 Q80,144 138,126" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
     <circle cx="80" cy="64" r="10" fill="#dc2626" stroke="#1e293b" stroke-width="3.5"/>
     <circle cx="60" cy="100" r="10" fill="#dc2626" stroke="#1e293b" stroke-width="3.5"/>
     <circle cx="98" cy="102" r="10" fill="#dc2626" stroke="#1e293b" stroke-width="3.5"/>`,
  ],
  [
    "burger",
    "Burger",
    `<path d="M24,72 C24,34 136,34 136,72 Z" fill="#f59e0b" stroke="#1e293b" stroke-width="6"/>
     <path d="M20,76 Q36,90 52,78 Q68,90 84,78 Q100,90 116,78 Q132,90 140,76" fill="none" stroke="#22c55e" stroke-width="11" stroke-linecap="round"/>
     <rect x="20" y="88" width="120" height="22" rx="10" fill="#78350f" stroke="#1e293b" stroke-width="6"/>
     <rect x="24" y="110" width="112" height="22" rx="10" fill="#f59e0b" stroke="#1e293b" stroke-width="6"/>
     <circle cx="62" cy="52" r="4" fill="#fef3c7"/><circle cx="82" cy="46" r="4" fill="#fef3c7"/><circle cx="102" cy="54" r="4" fill="#fef3c7"/>`,
  ],
  [
    "taco",
    "Taco",
    `<path d="M18,112 C18,46 142,46 142,112 Z" fill="#fbbf24" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M26,76 Q46,52 68,62 Q88,46 108,62 Q126,54 134,76" fill="none" stroke="#22c55e" stroke-width="12" stroke-linecap="round"/>
     <circle cx="56" cy="64" r="8" fill="#ef4444" stroke="#1e293b" stroke-width="3"/>
     <circle cx="102" cy="64" r="8" fill="#ef4444" stroke="#1e293b" stroke-width="3"/>
     <circle cx="54" cy="96" r="4" fill="#b45309"/><circle cx="80" cy="90" r="4" fill="#b45309"/><circle cx="106" cy="98" r="4" fill="#b45309"/>`,
  ],
  [
    "donut",
    "Donut",
    `<circle cx="80" cy="80" r="56" fill="#f59e0b" stroke="#1e293b" stroke-width="6"/>
     <path d="M26,80 A54,54 0 1,1 134,80 Q120,96 106,84 Q92,98 80,86 Q68,98 54,84 Q40,96 26,80 Z" fill="#f472b6" stroke="#1e293b" stroke-width="5"/>
     <circle cx="80" cy="80" r="20" fill="#ffffff" stroke="#1e293b" stroke-width="6"/>
     <line x1="56" y1="48" x2="66" y2="54" stroke="#facc15" stroke-width="6" stroke-linecap="round"/>
     <line x1="94" y1="46" x2="104" y2="54" stroke="#38bdf8" stroke-width="6" stroke-linecap="round"/>
     <line x1="112" y1="74" x2="122" y2="70" stroke="#4ade80" stroke-width="6" stroke-linecap="round"/>`,
  ],
  [
    "cupcake",
    "Cupcake",
    `<polygon points="34,84 126,84 114,140 46,140" fill="#60a5fa" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M28,84 C22,60 44,50 56,54 C60,34 100,34 104,54 C116,50 138,60 132,84 Z" fill="#f472b6" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="80" cy="28" r="12" fill="#ef4444" stroke="#1e293b" stroke-width="5"/>
     <line x1="64" y1="90" x2="68" y2="134" stroke="#1e293b" stroke-width="4"/>
     <line x1="96" y1="90" x2="92" y2="134" stroke="#1e293b" stroke-width="4"/>`,
  ],
  [
    "strawberry",
    "Strawberry",
    `<path d="M80,142 C46,126 30,88 38,62 C44,44 64,40 80,46 C96,40 116,44 122,62 C130,88 114,126 80,142 Z" fill="#ef4444" stroke="#1e293b" stroke-width="6"/>
     <polygon points="46,44 66,30 80,46 94,30 114,44 94,54 80,46 66,54" fill="#22c55e" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <circle cx="62" cy="76" r="4" fill="#fef08a"/><circle cx="98" cy="76" r="4" fill="#fef08a"/>
     <circle cx="80" cy="92" r="4" fill="#fef08a"/><circle cx="68" cy="112" r="4" fill="#fef08a"/><circle cx="92" cy="112" r="4" fill="#fef08a"/>`,
  ],
  [
    "watermelon",
    "Watermelon",
    `<path d="M18,56 L142,56 A62,62 0 0,1 18,56 Z" fill="#22c55e" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M30,56 L130,56 A50,50 0 0,1 30,56 Z" fill="#f43f5e" stroke="#1e293b" stroke-width="4" stroke-linejoin="round"/>
     <circle cx="60" cy="76" r="4.5" fill="#1e293b"/><circle cx="80" cy="88" r="4.5" fill="#1e293b"/>
     <circle cx="100" cy="76" r="4.5" fill="#1e293b"/>`,
  ],
  [
    "banana",
    "Banana",
    `<path d="M34,116 C64,132 118,112 132,38 C134,26 120,22 114,34 C102,84 66,100 32,96 C20,96 20,110 34,116 Z" fill="#facc15" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M122,26 L130,16" stroke="#78350f" stroke-width="8" stroke-linecap="round"/>`,
  ],
  [
    "cherry",
    "Cherry",
    `<path d="M54,96 Q68,36 92,24 M108,104 Q102,48 92,24" fill="none" stroke="#15803d" stroke-width="7" stroke-linecap="round"/>
     <ellipse cx="110" cy="34" rx="18" ry="10" transform="rotate(-18 110 34)" fill="#22c55e" stroke="#1e293b" stroke-width="5"/>
     <circle cx="52" cy="110" r="26" fill="#dc2626" stroke="#1e293b" stroke-width="6"/>
     <circle cx="106" cy="116" r="26" fill="#dc2626" stroke="#1e293b" stroke-width="6"/>
     <circle cx="44" cy="100" r="5" fill="#fecaca"/><circle cx="98" cy="106" r="5" fill="#fecaca"/>`,
  ],
  [
    "pineapple",
    "Pineapple",
    `<polygon points="56,56 44,24 70,42 80,14 90,42 116,24 104,56" fill="#22c55e" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <ellipse cx="80" cy="100" rx="38" ry="44" fill="#facc15" stroke="#1e293b" stroke-width="6"/>
     <path d="M54,74 L106,126 M50,96 L94,140 M66,60 L112,106 M106,74 L54,126 M94,60 L48,106" stroke="#b45309" stroke-width="4"/>`,
  ],
  [
    "ice-cream",
    "Ice Cream",
    `<polygon points="48,78 112,78 80,146" fill="#f59e0b" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="62" cy="64" r="24" fill="#f472b6" stroke="#1e293b" stroke-width="6"/>
     <circle cx="98" cy="64" r="24" fill="#38bdf8" stroke="#1e293b" stroke-width="6"/>
     <circle cx="80" cy="40" r="24" fill="#fef08a" stroke="#1e293b" stroke-width="6"/>`,
  ],
  [
    "coffee",
    "Coffee Mug",
    `<path d="M114,68 H130 C142,68 142,110 130,110 H114" fill="none" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/>
     <rect x="30" y="56" width="84" height="74" rx="16" fill="#0ea5e9" stroke="#1e293b" stroke-width="6"/>
     <path d="M54,42 Q48,28 56,18 M74,42 Q68,28 76,18 M94,42 Q88,28 96,18" fill="none" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>`,
  ],

  // ---- Space & Weather (10) ----
  [
    "sun",
    "Sun",
    `<g stroke="#f59e0b" stroke-width="10" stroke-linecap="round">
       <line x1="80" y1="14" x2="80" y2="30"/><line x1="80" y1="130" x2="80" y2="146"/>
       <line x1="14" y1="80" x2="30" y2="80"/><line x1="130" y1="80" x2="146" y2="80"/>
       <line x1="33" y1="33" x2="45" y2="45"/><line x1="115" y1="115" x2="127" y2="127"/>
       <line x1="127" y1="33" x2="115" y2="45"/><line x1="45" y1="115" x2="33" y2="127"/>
     </g>
     <circle cx="80" cy="80" r="34" fill="#facc15" stroke="#1e293b" stroke-width="6"/>`,
  ],
  [
    "moon",
    "Moon",
    `<path d="M114,26 A56,56 0 1,0 114,134 A42,42 0 1,1 114,26 Z" fill="#6366f1" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="56" cy="64" r="6" fill="#a5b4fc"/><circle cx="64" cy="102" r="8" fill="#a5b4fc"/>`,
  ],
  [
    "star",
    "Star",
    `<polygon points="80,14 99,56 146,61 111,92 121,138 80,115 39,138 49,92 14,61 61,56" fill="#facc15" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "rainbow",
    "Rainbow",
    `<path d="M20,120 A60,60 0 0,1 140,120" fill="none" stroke="#ef4444" stroke-width="14" stroke-linecap="round"/>
     <path d="M34,120 A46,46 0 0,1 126,120" fill="none" stroke="#facc15" stroke-width="14" stroke-linecap="round"/>
     <path d="M48,120 A32,32 0 0,1 112,120" fill="none" stroke="#22c55e" stroke-width="14" stroke-linecap="round"/>
     <path d="M62,120 A18,18 0 0,1 98,120" fill="none" stroke="#3b82f6" stroke-width="14" stroke-linecap="round"/>`,
  ],
  [
    "cloud",
    "Cloud",
    `<path d="M42,118 H120 C136,118 144,104 140,90 C136,78 124,72 114,74 C112,50 92,36 72,42 C56,46 46,60 46,74 C30,74 18,86 20,100 C22,112 30,118 42,118 Z" fill="#93c5fd" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "lightning",
    "Lightning",
    `<polygon points="94,14 30,86 76,86 64,146 132,70 86,70" fill="#f59e0b" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "snowflake",
    "Snowflake",
    `<g stroke="#06b6d4" stroke-width="10" stroke-linecap="round">
       <line x1="80" y1="18" x2="80" y2="142"/>
       <line x1="26" y1="49" x2="134" y2="111"/>
       <line x1="134" y1="49" x2="26" y2="111"/>
     </g>
     <circle cx="80" cy="80" r="14" fill="#cffafe" stroke="#155e75" stroke-width="5"/>`,
  ],
  [
    "rocket",
    "Rocket",
    `<polygon points="48,108 24,132 54,126" fill="#ef4444" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <polygon points="112,108 136,132 106,126" fill="#ef4444" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <path d="M80,14 C106,36 114,74 106,118 H54 C46,74 54,36 80,14 Z" fill="#f8fafc" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M62,40 Q80,30 98,40 L80,14 Z" fill="#ef4444" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <circle cx="80" cy="70" r="14" fill="#38bdf8" stroke="#1e293b" stroke-width="5"/>
     <polygon points="66,118 94,118 80,146" fill="#facc15" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>`,
  ],
  [
    "saturn",
    "Planet",
    `<circle cx="80" cy="80" r="36" fill="#a855f7" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="80" cy="80" rx="64" ry="18" transform="rotate(-24 80 80)" fill="none" stroke="#facc15" stroke-width="11"/>
     <ellipse cx="80" cy="80" rx="64" ry="18" transform="rotate(-24 80 80)" fill="none" stroke="#1e293b" stroke-width="3.5"/>`,
  ],
  [
    "ufo",
    "Spaceship",
    `<path d="M50,74 C50,42 110,42 110,74 Z" fill="#38bdf8" stroke="#1e293b" stroke-width="6"/>
     <ellipse cx="80" cy="84" rx="60" ry="22" fill="#94a3b8" stroke="#1e293b" stroke-width="6"/>
     <circle cx="48" cy="84" r="6" fill="#facc15"/><circle cx="80" cy="90" r="6" fill="#4ade80"/><circle cx="112" cy="84" r="6" fill="#f472b6"/>
     <polygon points="60,104 100,104 118,142 42,142" fill="#fde047" opacity="0.5"/>`,
  ],

  // ---- Nature & Plants (8) ----
  [
    "pine-tree",
    "Pine Tree",
    `<rect x="68" y="114" width="24" height="30" rx="4" fill="#92400e" stroke="#1e293b" stroke-width="6"/>
     <polygon points="80,16 32,72 52,72 24,118 136,118 108,72 128,72" fill="#16a34a" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "cactus",
    "Cactus",
    `<path d="M64,142 V36 C64,22 96,22 96,36 V142 Z" fill="#22c55e" stroke="#1e293b" stroke-width="6"/>
     <path d="M64,90 H42 C32,90 32,80 32,74 V56 C32,46 48,46 48,56 V74 H64" fill="#22c55e" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M96,104 H118 C128,104 128,94 128,88 V70 C128,60 112,60 112,70 V88 H96" fill="#22c55e" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "mushroom",
    "Mushroom",
    `<rect x="58" y="84" width="44" height="56" rx="14" fill="#fef3c7" stroke="#1e293b" stroke-width="6"/>
     <path d="M20,90 C20,30 140,30 140,90 Z" fill="#ef4444" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="56" cy="64" r="10" fill="#ffffff"/><circle cx="96" cy="56" r="12" fill="#ffffff"/><circle cx="114" cy="76" r="7" fill="#ffffff"/>`,
  ],
  [
    "tulip",
    "Tulip",
    `<line x1="80" y1="86" x2="80" y2="144" stroke="#16a34a" stroke-width="9" stroke-linecap="round"/>
     <path d="M80,126 Q50,116 42,96 Q64,98 80,116 Z" fill="#22c55e" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
     <path d="M44,58 C44,96 116,96 116,58 L112,26 L94,48 L80,22 L66,48 L48,26 Z" fill="#ec4899" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "sunflower",
    "Sunflower",
    `<g fill="#facc15" stroke="#1e293b" stroke-width="5">
       <ellipse cx="80" cy="28" rx="14" ry="20"/><ellipse cx="80" cy="132" rx="14" ry="20"/>
       <ellipse cx="28" cy="80" rx="20" ry="14"/><ellipse cx="132" cy="80" rx="20" ry="14"/>
       <ellipse cx="44" cy="44" rx="14" ry="20" transform="rotate(-45 44 44)"/>
       <ellipse cx="116" cy="116" rx="14" ry="20" transform="rotate(-45 116 116)"/>
       <ellipse cx="116" cy="44" rx="14" ry="20" transform="rotate(45 116 44)"/>
       <ellipse cx="44" cy="116" rx="14" ry="20" transform="rotate(45 44 116)"/>
     </g>
     <circle cx="80" cy="80" r="30" fill="#78350f" stroke="#1e293b" stroke-width="6"/>`,
  ],
  [
    "clover",
    "Clover",
    `<path d="M80,84 Q78,124 64,144" fill="none" stroke="#15803d" stroke-width="9" stroke-linecap="round"/>
     <circle cx="80" cy="44" r="24" fill="#22c55e" stroke="#1e293b" stroke-width="6"/>
     <circle cx="44" cy="80" r="24" fill="#22c55e" stroke="#1e293b" stroke-width="6"/>
     <circle cx="116" cy="80" r="24" fill="#22c55e" stroke="#1e293b" stroke-width="6"/>
     <circle cx="80" cy="76" r="18" fill="#22c55e"/>`,
  ],
  [
    "leaf",
    "Maple Leaf",
    `<path d="M80,16 L96,50 L134,42 L114,76 L142,96 L104,106 L112,130 L80,118 L48,130 L56,106 L18,96 L46,76 L26,42 L64,50 Z" fill="#f97316" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <line x1="80" y1="118" x2="80" y2="146" stroke="#1e293b" stroke-width="7" stroke-linecap="round"/>`,
  ],
  [
    "acorn",
    "Acorn",
    `<path d="M40,68 C40,122 80,144 80,144 C80,144 120,122 120,68 Z" fill="#d97706" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M28,72 C28,36 132,36 132,72 Z" fill="#78350f" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <line x1="80" y1="38" x2="84" y2="20" stroke="#1e293b" stroke-width="8" stroke-linecap="round"/>`,
  ],

  // ---- Objects & Fun (15) ----
  [
    "crown",
    "Crown",
    `<polygon points="20,124 20,46 54,78 80,32 106,78 140,46 140,124" fill="#facc15" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="52" cy="104" r="7" fill="#ef4444"/><circle cx="80" cy="104" r="7" fill="#3b82f6"/><circle cx="108" cy="104" r="7" fill="#22c55e"/>`,
  ],
  [
    "diamond",
    "Diamond",
    `<polygon points="44,30 116,30 144,68 80,140 16,68" fill="#06b6d4" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <polyline points="16,68 144,68" fill="none" stroke="#1e293b" stroke-width="5"/>
     <polyline points="44,30 62,68 80,140 98,68 116,30" fill="none" stroke="#cffafe" stroke-width="5"/>`,
  ],
  [
    "heart",
    "Heart",
    `<path d="M80,140 C30,106 16,78 16,52 C16,30 34,16 54,16 C67,16 75,24 80,34 C85,24 93,16 106,16 C126,16 144,30 144,52 C144,78 130,106 80,140 Z" fill="#e11d48" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "anchor",
    "Anchor",
    `<circle cx="80" cy="34" r="14" fill="none" stroke="#1e293b" stroke-width="9"/>
     <line x1="80" y1="48" x2="80" y2="136" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/>
     <line x1="50" y1="68" x2="110" y2="68" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/>
     <path d="M32,102 C38,136 122,136 128,102" fill="none" stroke="#2563eb" stroke-width="12" stroke-linecap="round"/>`,
  ],
  [
    "key",
    "Key",
    `<circle cx="48" cy="80" r="28" fill="#f59e0b" stroke="#1e293b" stroke-width="6"/>
     <circle cx="48" cy="80" r="10" fill="#ffffff" stroke="#1e293b" stroke-width="5"/>
     <path d="M76,72 H142 V88 H128 V104 H114 V88 H100 V100 H86 V88 H76 Z" fill="#f59e0b" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>`,
  ],
  [
    "trophy",
    "Trophy",
    `<path d="M44,30 H116 V70 C116,96 98,106 80,106 C62,106 44,96 44,70 Z" fill="#facc15" stroke="#1e293b" stroke-width="6"/>
     <path d="M44,44 H24 C24,72 34,82 46,82 M116,44 H136 C136,72 126,82 114,82" fill="none" stroke="#1e293b" stroke-width="7" stroke-linecap="round"/>
     <rect x="70" y="106" width="20" height="22" fill="#f59e0b" stroke="#1e293b" stroke-width="5"/>
     <rect x="46" y="126" width="68" height="16" rx="6" fill="#78350f" stroke="#1e293b" stroke-width="6"/>`,
  ],
  [
    "guitar",
    "Guitar",
    `<line x1="88" y1="72" x2="134" y2="26" stroke="#78350f" stroke-width="12" stroke-linecap="round"/>
     <circle cx="136" cy="24" r="10" fill="#1e293b"/>
     <circle cx="58" cy="102" r="32" fill="#f97316" stroke="#1e293b" stroke-width="6"/>
     <circle cx="80" cy="80" r="22" fill="#f97316" stroke="#1e293b" stroke-width="6"/>
     <circle cx="64" cy="96" r="10" fill="#1e293b"/>`,
  ],
  [
    "camera",
    "Camera",
    `<path d="M56,42 L66,28 H94 L104,42 Z" fill="#475569" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <rect x="20" y="42" width="120" height="86" rx="16" fill="#334155" stroke="#1e293b" stroke-width="6"/>
     <circle cx="80" cy="86" r="26" fill="#38bdf8" stroke="#1e293b" stroke-width="6"/>
     <circle cx="80" cy="86" r="12" fill="#0f172a"/>
     <circle cx="118" cy="60" r="6" fill="#ef4444"/>`,
  ],
  [
    "soccer",
    "Soccer Ball",
    `<circle cx="80" cy="80" r="56" fill="#ffffff" stroke="#1e293b" stroke-width="6"/>
     <polygon points="80,58 100,72 92,96 68,96 60,72" fill="#1e293b"/>
     <path d="M80,58 V24 M100,72 L132,62 M92,96 L114,124 M68,96 L46,124 M60,72 L28,62" stroke="#1e293b" stroke-width="5"/>`,
  ],
  [
    "magnet",
    "Magnet",
    `<path d="M36,34 V86 A44,44 0 0,0 124,86 V34 H98 V86 A18,18 0 0,1 62,86 V34 Z" fill="#ef4444" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <rect x="36" y="34" width="26" height="22" fill="#cbd5e1" stroke="#1e293b" stroke-width="6"/>
     <rect x="98" y="34" width="26" height="22" fill="#cbd5e1" stroke="#1e293b" stroke-width="6"/>`,
  ],
  [
    "lightbulb",
    "Lightbulb",
    `<path d="M56,104 C40,92 34,74 38,56 C44,32 62,20 80,20 C98,20 116,32 122,56 C126,74 120,92 104,104 V116 H56 Z" fill="#fde047" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <rect x="58" y="116" width="44" height="24" rx="8" fill="#94a3b8" stroke="#1e293b" stroke-width="6"/>
     <path d="M70,76 Q80,62 90,76" fill="none" stroke="#ca8a04" stroke-width="6" stroke-linecap="round"/>`,
  ],
  [
    "umbrella",
    "Umbrella",
    `<path d="M20,82 C20,34 140,34 140,82 Q120,70 100,82 Q80,70 60,82 Q40,70 20,82 Z" fill="#8b5cf6" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M80,82 V128 A14,14 0 0,1 52,128" fill="none" stroke="#1e293b" stroke-width="8" stroke-linecap="round"/>`,
  ],
  [
    "gift",
    "Gift Box",
    `<rect x="28" y="64" width="104" height="76" rx="10" fill="#ec4899" stroke="#1e293b" stroke-width="6"/>
     <rect x="20" y="48" width="120" height="24" rx="8" fill="#f472b6" stroke="#1e293b" stroke-width="6"/>
     <rect x="70" y="48" width="20" height="92" fill="#facc15" stroke="#1e293b" stroke-width="5"/>
     <ellipse cx="64" cy="36" rx="18" ry="12" transform="rotate(-20 64 36)" fill="#facc15" stroke="#1e293b" stroke-width="5"/>
     <ellipse cx="96" cy="36" rx="18" ry="12" transform="rotate(20 96 36)" fill="#facc15" stroke="#1e293b" stroke-width="5"/>`,
  ],
  [
    "bell",
    "Bell",
    `<path d="M80,22 C50,22 36,48 36,84 L22,112 H138 L124,84 C124,48 110,22 80,22 Z" fill="#facc15" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <circle cx="80" cy="126" r="14" fill="#d97706" stroke="#1e293b" stroke-width="6"/>`,
  ],
  [
    "campfire",
    "Campfire",
    `<path d="M80,18 C110,48 122,74 114,104 C108,122 96,128 80,128 C64,128 52,122 46,104 C38,74 50,48 80,18 Z" fill="#f97316" stroke="#1e293b" stroke-width="6" stroke-linejoin="round"/>
     <path d="M80,58 C96,76 100,94 94,110 C90,118 84,122 80,122 C76,122 70,118 66,110 C60,94 64,76 80,58 Z" fill="#fde047"/>
     <rect x="26" y="122" width="108" height="16" rx="8" fill="#78350f" stroke="#1e293b" stroke-width="5"/>`,
  ],
];

/**
 * @param {string} innerSvg
 * @returns {string}
 */
function wrapSvg(innerSvg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">${innerSvg}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** @type {CatalogImage[]} */
export const DEFAULT_ICONS = ICON_DEFINITIONS.map(([slug, name, innerSvg]) => ({
  id: `default_${slug}`,
  name,
  src: wrapSvg(innerSvg),
  isPlaceholder: true,
}));

/**
 * Return up to `countNeeded` built-in default icons (excluding any IDs already present).
 *
 * @param {number} countNeeded
 * @param {Set<string>} [existingIds]
 * @returns {CatalogImage[]}
 */
export function getDefaultIcons(countNeeded, existingIds = new Set()) {
  /** @type {CatalogImage[]} */
  const result = [];
  for (const icon of DEFAULT_ICONS) {
    if (result.length >= countNeeded) break;
    if (existingIds.has(icon.id)) continue;
    result.push(icon);
  }
  return result;
}
