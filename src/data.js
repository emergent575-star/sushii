export const INGREDIENTS = [
  { id: 'rice', name: 'Rice' },
  { id: 'nori', name: 'Nori' },
  { id: 'salmon', name: 'Salmon' },
  { id: 'tuna', name: 'Tuna' },
  { id: 'egg', name: 'Egg' },
  { id: 'shrimp', name: 'Shrimp' },
  { id: 'noodles', name: 'Noodles' },
  { id: 'broth', name: 'Broth' },
  { id: 'dough', name: 'Dough' },
  { id: 'veg', name: 'Veg' },
  { id: 'mochi', name: 'Mochi' },
  { id: 'sugar', name: 'Sugar' },
];

// box: [minX, maxX] on the front counter where the display dish sits in the kit
export const DISHES = [
  { id: 'maki', name: 'Maki Set', jp: '巻き', recipe: ['rice', 'nori', 'salmon'], station: 'board', unlock: 1, cook: 4.5, box: [15.3, 18.0] },
  { id: 'nigiri', name: 'Nigiri', jp: '握り', recipe: ['rice', 'tuna', 'egg'], station: 'board', unlock: 1, cook: 4.5, box: [18.0, 19.85] },
  { id: 'dango', name: 'Dango', jp: '団子', recipe: ['mochi', 'sugar'], station: 'prep', unlock: 2, cook: 3.5, box: [11.7, 13.45] },
  { id: 'ramen', name: 'Ramen', jp: 'ラーメン', recipe: ['noodles', 'broth', 'egg'], station: 'stove', unlock: 3, cook: 6, box: [9.9, 11.7] },
  { id: 'dumpling', name: 'Dumplings', jp: '小籠包', recipe: ['dough', 'veg', 'broth'], station: 'stove', unlock: 4, cook: 5.5, box: [13.45, 15.3] },
  { id: 'ebi', name: 'Ebi Ramen', jp: '海老', recipe: ['noodles', 'broth', 'shrimp'], station: 'stove', unlock: 5, cook: 6.5, box: [19.85, 21.8] },
];

export const CUSTOMER_NAMES = ['Momo', 'Yuzu', 'Kiko', 'Tofu', 'Miso', 'Nori', 'Ume', 'Sora', 'Hana', 'Pico', 'Taro', 'Kumo'];

export const UPGRADES = [
  { id: 'speed', name: 'Sharp Knives', desc: 'Chefs cook 20% faster per level', max: 3, cost: [300, 700, 1400] },
  { id: 'patience', name: 'Comfy Stools', desc: 'Customers wait 20% longer per level', max: 3, cost: [250, 600, 1200] },
  { id: 'tips', name: 'Tip Jar', desc: '+25% tips per level', max: 3, cost: [400, 900, 1800] },
  { id: 'chef2', name: 'Hire Chef Mochi', desc: 'A second chef joins the kitchen', max: 1, cost: [2000] },
];

export const xpForLevel = (lv) => 3 + lv * 2;
export const customersForShift = (lv) => Math.min(6 + lv * 2, 24);
