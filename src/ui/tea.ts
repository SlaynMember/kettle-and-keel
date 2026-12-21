import type { GameState } from '../core/store';
import { tolerance } from '../data/biscuit';
import { ITEMS, itemGlyph, type ItemId } from '../data/items';

/** A separate offer beside the kettle. Drinking remains an inventory action. */
export function renderTea(
  root: HTMLElement,
  state: Readonly<GameState>,
  share: (id: ItemId) => void,
) {
  const { cups, lastSharedDay } = state.biscuit;
  const tier = tolerance(cups);
  const served = lastSharedDay === state.day;
  const teas = ITEMS.filter(i => i.drinkable && state.inventory[i.id] > 0);
  const hint = served
    ? 'Come back tomorrow.'
    : teas.length ? 'One cup a day.' : 'Brew a cup below to share.';
  root.innerHTML = `
    <div class="tea-guest">
      <img src="/images/portraits/biscuit-${tier.mood}.webp" alt=""/>
      <div>
        <strong>Admiral Biscuit</strong>
        <span class="tea-mood">${tier.name}</span>
        <p role="status">${cups} ${cups === 1 ? 'cup' : 'cups'} shared · ${hint}</p>
      </div>
    </div>`;
  if (served || !teas.length) return;

  const tray = document.createElement('div');
  tray.className = 'tea-tray';
  for (const tea of teas) {
    const button = document.createElement('button');
    button.className = 'share-btn';
    button.setAttribute('aria-label', `Share ${tea.name} with Biscuit`);
    button.innerHTML = `${itemGlyph(tea, 'recipe-glyph')}<span>Share<br/>${tea.name}</span>`;
    button.addEventListener('click', () => share(tea.id));
    tray.appendChild(button);
  }
  root.appendChild(tray);
}
