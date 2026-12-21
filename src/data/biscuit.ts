import type { DialogueLine } from './dialogue';
import type { ItemId } from './items';

interface Tolerance {
  name: string;
  cups: number;
  mood: NonNullable<DialogueLine['mood']>;
  line?: string;
}

// Highest reached tier wins. Derive it from the count so it can't drift on reload.
const TIERS: Tolerance[] = [
  {
    name: 'Secretly Fond', cups: 5, mood: 'pleased',
    line: 'I saved you the warm stone. If anyone asks, I was sitting on it by mistake.',
  },
  {
    name: 'Invested', cups: 3, mood: 'proud',
    line: 'I moved a twig closer to the fire. For tomorrow. In case you bring the kettle.',
  },
  {
    name: 'Suspicious', cups: 1, mood: 'smug',
    line: 'A cup of my own? What are you after, sailor? …Leave the saucer.',
  },
  { name: 'Annoyed', cups: 0, mood: 'annoyed' },
];

export function tolerance(cups: number): Tolerance {
  return TIERS.find(tier => cups >= tier.cups)!;
}

const REACTIONS: Partial<Record<ItemId, DialogueLine>> = {
  seamint_tea: { speaker: 'gull', mood: 'pleased', text: 'Seamint! Tastes even better without my feet in it.' },
  ember_chai: { speaker: 'gull', mood: 'smug', text: 'Ember Chai. My beak is warm all the way to the tip. A rare achievement.' },
  kelp_tea: { speaker: 'gull', mood: 'worried', text: 'Kelp Tea? I know a fish who lives in this. …He can have the next pot.' },
};

export function teaDialogue(id: ItemId, cups: number): DialogueLine[] {
  const tier = tolerance(cups);
  const lines: DialogueLine[] = [REACTIONS[id] ?? { speaker: 'gull', text: 'A fine cup, sailor.' }];
  if (tier.cups === cups && tier.line) lines.push({ speaker: 'gull', mood: tier.mood, text: tier.line });
  return lines;
}
