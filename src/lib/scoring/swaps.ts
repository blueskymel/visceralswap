import type { VisceralScoreResult } from "./types.ts";

export interface SwapSuggestion {
  title: string;
  reason: string;
  source: "ai" | "guide" | "database";
  score?: number;
  barcode?: string;
}

export interface AiSwap {
  name: string;
  reason: string;
}

/** Scores at or above this value get healthier-swap suggestions. */
export const SWAP_THRESHOLD = 35;

const MAX_SWAPS = 4;

interface KeywordRule {
  pattern: RegExp;
  swaps: Array<Pick<SwapSuggestion, "title" | "reason">>;
}

const KEYWORD_RULES: KeywordRule[] = [
  {
    pattern: /\b(cola|soda|soft drink|lemonade|fizzy|pop|energy drink|sports drink)\b/i,
    swaps: [
      { title: "Sparkling water with fresh lime or lemon", reason: "Keeps the fizz with no liquid sugar for your liver to process." },
      { title: "Zero-sugar version of the same drink", reason: "Removes the liquid fructose, the main driver of this score." },
    ],
  },
  {
    pattern: /\b(juice|smoothie|nectar)\b/i,
    swaps: [
      { title: "Whole fruit and a glass of water", reason: "Whole fruit keeps its fibre, which slows sugar absorption." },
      { title: "Water infused with citrus, berries or mint", reason: "Flavour without a concentrated sugar load." },
    ],
  },
  {
    pattern: /\b(beer|lager|ale|stout|wine|cider|vodka|whisk(e)?y|gin|rum|tequila|cocktail|spritz|prosecco|champagne|sake|soju)\b/i,
    swaps: [
      { title: "Alcohol-free beer or wine", reason: "Alcohol is processed by the liver first and strongly promotes visceral fat storage." },
      { title: "Soda water with bitters and lime", reason: "A social drink with no alcohol and no sugar." },
    ],
  },
  {
    pattern: /\b(bubble tea|boba|milk tea|frappuccino|frappe|iced coffee|mocha|caramel latte|hot chocolate|milkshake)\b/i,
    swaps: [
      { title: "Unsweetened tea or a plain latte", reason: "Cuts the syrup, which is where most of the sugar comes from." },
      { title: "Ask for half sugar / no syrup", reason: "An easy step down if you still want the treat." },
    ],
  },
  {
    pattern: /\b(chips|crisps|corn chips|tortilla chips|cheezels|twisties|pretzels)\b/i,
    swaps: [
      { title: "A small handful of unsalted nuts", reason: "Protein, fibre and healthy fats instead of refined starch." },
      { title: "Air-popped popcorn or roasted chickpeas", reason: "Crunchy, whole-grain or legume based, with more fibre." },
    ],
  },
  {
    pattern: /\b(cookie|biscuit|cake|donut|doughnut|pastry|croissant|muffin|brownie|slice|tart)\b/i,
    swaps: [
      { title: "Greek yoghurt with berries", reason: "Protein and fibre instead of refined flour and added sugar." },
      { title: "Fruit with a spoon of nut butter", reason: "Sweetness with fibre and protein to blunt the sugar spike." },
    ],
  },
  {
    pattern: /\b(candy|lollies|lolly|sweets|gummy|gummies|chocolate bar|milk chocolate)\b/i,
    swaps: [
      { title: "Two squares of 85% dark chocolate", reason: "Much less sugar per bite than milk chocolate or lollies." },
      { title: "Frozen grapes or berries", reason: "A sweet hit with fibre and water." },
    ],
  },
  {
    pattern: /\b(ice cream|gelato|frozen yogurt|sundae)\b/i,
    swaps: [
      { title: "Frozen banana and berry 'nice cream'", reason: "Creamy texture with no added sugar." },
      { title: "Plain Greek yoghurt with frozen berries", reason: "Protein-rich and much lower in added sugar." },
    ],
  },
  {
    pattern: /\b(white bread|bagel|bun|roll|wrap|toast|pizza|baguette)\b/i,
    swaps: [
      { title: "Wholegrain, rye or sourdough bread", reason: "More fibre and a slower rise in blood sugar." },
      { title: "Lettuce wrap or a wholegrain wrap", reason: "Reduces refined starch in the meal." },
    ],
  },
  {
    pattern: /\b(white rice|fried rice|pasta|noodles|ramen|spaghetti)\b/i,
    swaps: [
      { title: "Brown rice, quinoa or legume pasta", reason: "More fibre and protein per serve." },
      { title: "Half the carbs, double the vegetables", reason: "Keeps the meal filling while lowering the refined carb load." },
    ],
  },
  {
    pattern: /\b(fries|french fries|hot chips|wedges|hash brown|potato gems)\b/i,
    swaps: [
      { title: "Oven-roasted potatoes with skin on", reason: "Less oil and more fibre than deep-fried chips." },
      { title: "Side salad or steamed vegetables", reason: "Adds fibre and cuts energy density." },
    ],
  },
  {
    pattern: /\b(fried chicken|nuggets|schnitzel|battered|tempura|fish and chips)\b/i,
    swaps: [
      { title: "Grilled or baked chicken or fish", reason: "Same protein without the batter and frying oil." },
    ],
  },
  {
    pattern: /\b(sausage|bacon|salami|ham|hot dog|pepperoni|burger|kebab)\b/i,
    swaps: [
      { title: "Lean chicken, fish, eggs or legumes", reason: "Protein with less saturated fat and fewer processed-meat additives." },
      { title: "Homemade lean-mince burger on wholegrain", reason: "You control the fat and the bun." },
    ],
  },
  {
    pattern: /\b(cereal|granola|frosted|coco pops|fruit loops)\b/i,
    swaps: [
      { title: "Rolled oats with nuts and berries", reason: "Whole-grain fibre with no added sugar." },
      { title: "Eggs on wholegrain toast", reason: "A protein-rich start keeps you fuller for longer." },
    ],
  },
  {
    pattern: /\b(muesli bar|granola bar|cereal bar|protein bar|snack bar)\b/i,
    swaps: [
      { title: "An apple with a handful of almonds", reason: "Whole-food fibre and protein without the syrups." },
    ],
  },
  {
    pattern: /\b(flavoured yogurt|flavored yogurt|fruit yogurt|yoghurt pouch)\b/i,
    swaps: [
      { title: "Plain Greek yoghurt with fresh fruit", reason: "Far less added sugar and more protein." },
    ],
  },
  {
    pattern: /\b(nutella|hazelnut spread|chocolate spread|jam|honey|syrup|marmalade)\b/i,
    swaps: [
      { title: "Natural peanut or almond butter (no added sugar)", reason: "Protein and healthy fats instead of a sugar-based spread." },
      { title: "Mashed berries or ricotta on wholegrain toast", reason: "Sweetness with fibre and far less added sugar." },
    ],
  },
  {
    pattern: /\b(ketchup|tomato sauce|bbq sauce|sweet chilli|teriyaki|mayo|mayonnaise)\b/i,
    swaps: [
      { title: "Salsa, mustard, herbs or lemon juice", reason: "Flavour without the hidden sugar or fat." },
    ],
  },
];

function driverSwaps(
  impact: VisceralScoreResult,
  isLiquid: boolean
): Array<Pick<SwapSuggestion, "title" | "reason">> {
  const swaps: Array<Pick<SwapSuggestion, "title" | "reason">> = [];
  const positive = impact.drivers
    .filter((driver) => driver.points > 0 && driver.factor !== "baseline")
    .sort((a, b) => b.points - a.points);

  for (const driver of positive) {
    switch (driver.factor) {
      case "alcohol":
        swaps.push({ title: "An alcohol-free alternative", reason: "Alcohol is the biggest contributor to this score." });
        break;
      case "added_sugar":
        swaps.push(
          isLiquid
            ? { title: "Water, sparkling water or unsweetened tea", reason: "Liquid sugar is the biggest contributor to this score." }
            : { title: "A version with under 5 g sugar per 100 g", reason: "Added sugar is a major contributor to this score." }
        );
        break;
      case "processing":
        swaps.push({ title: "A less processed, whole-food version", reason: "Ultra-processed foods are linked with more visceral fat gain." });
        break;
      case "saturated_fat":
        swaps.push({ title: "A lower saturated-fat option", reason: "Saturated fat is adding to this score; nuts, fish, lean meat or olive-oil based foods are better picks." });
        break;
      case "refined_carbs":
        swaps.push({ title: "Add vegetables, legumes or whole grains", reason: "This is energy-dense with little fibre to slow digestion." });
        break;
      case "energy":
        swaps.push({ title: "A smaller portion, topped up with salad or vegetables", reason: "The amount of energy in this serving is a big part of the score." });
        break;
      case "fried":
        swaps.push({ title: "An oven-baked, grilled or air-fried version", reason: "Deep-frying adds a lot of oil and energy." });
        break;
    }
  }

  return swaps;
}

function normalise(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function suggestSwaps(options: {
  name: string;
  impact: VisceralScoreResult;
  isLiquid: boolean;
  aiSwaps?: AiSwap[];
}): SwapSuggestion[] {
  if (options.impact.score < SWAP_THRESHOLD) {
    return [];
  }

  const swaps: SwapSuggestion[] = [];
  const seen = new Set<string>();

  const add = (swap: SwapSuggestion) => {
    const key = normalise(swap.title);
    if (!key || seen.has(key) || swaps.length >= MAX_SWAPS) return;
    seen.add(key);
    swaps.push(swap);
  };

  for (const swap of options.aiSwaps ?? []) {
    add({ title: swap.name, reason: swap.reason, source: "ai" });
  }

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(options.name)) {
      rule.swaps.forEach((swap) => add({ ...swap, source: "guide" }));
    }
  }

  driverSwaps(options.impact, options.isLiquid).forEach((swap) =>
    add({ ...swap, source: "guide" })
  );

  return swaps;
}
