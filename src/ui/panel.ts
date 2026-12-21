/**
 * The Satchel: inventory grid + hand-crafting. Opened with Tab/I or the
 * mobile satchel button. At the kettle it opens in brew mode with the
 * kettle recipes unlocked.
 */
import { store, type Buffs, type Inventory } from '../core/store';
import { ITEMS, RECIPES, ITEM_BY_ID, itemGlyph, type ItemDef, type ItemId, type RecipeDef } from '../data/items';
import { renderTea } from './tea';
import { MYSTERY_TEASES } from '../data/dialogue';
import { audio } from '../audio/audio';

export class SatchelPanel {
  private el: HTMLDivElement;
  private grid: HTMLDivElement;
  private recipeBox: HTMLDivElement;
  private title: HTMLDivElement;
  private tea: HTMLDivElement;
  private kettleMode = false;

  onPlace: ((kind: NonNullable<ItemDef['placeable']>) => void) | null = null;
  onDrink: ((id: ItemId, buff: keyof Buffs, seconds: number) => boolean) | null = null;
  onShare: ((id: ItemId) => void) | null = null;
  private onToast: (msg: string) => void;

  constructor(root: HTMLElement, toast: (msg: string) => void) {
    this.onToast = toast;
    this.el = document.createElement('div');
    this.el.className = 'satchel hidden';
    this.el.inert = true;
    this.el.innerHTML = `
      <div class="satchel-card">
        <div class="satchel-head">
          <div class="satchel-title">Satchel</div>
          <button class="satchel-close" aria-label="Close">✕</button>
        </div>
        <div class="tea-offer" hidden></div>
        <div class="satchel-grid"></div>
        <div class="satchel-sub">Crafting</div>
        <div class="satchel-recipes"></div>
      </div>`;
    root.appendChild(this.el);
    this.grid = this.el.querySelector('.satchel-grid')!;
    this.recipeBox = this.el.querySelector('.satchel-recipes')!;
    this.title = this.el.querySelector('.satchel-title')!;
    this.tea = this.el.querySelector('.tea-offer')!;
    this.el.querySelector('.satchel-close')!.addEventListener('click', () => this.close());
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target === this.el) this.close(); // tap backdrop to close
    });
    let previous = store.get();
    store.subscribe((s) => {
      const inventoryChanged = previous.inventory !== s.inventory;
      const recipesChanged = inventoryChanged || previous.discovered !== s.discovered;
      const teaChanged = inventoryChanged || previous.biscuit !== s.biscuit ||
        previous.gullMet !== s.gullMet || previous.day !== s.day;
      previous = s;
      if (!this.isOpen) return;
      if (this.kettleMode && teaChanged) this.renderOffer();
      if (inventoryChanged) this.renderInventory();
      if (recipesChanged) this.renderRecipes();
    });
  }

  get isOpen(): boolean {
    return !this.el.classList.contains('hidden');
  }

  open(kettleMode = false) {
    this.kettleMode = kettleMode;
    this.title.textContent = kettleMode ? 'The Kettle' : 'Satchel';
    this.el.inert = false;
    this.el.classList.remove('hidden');
    this.renderOffer();
    this.renderInventory();
    this.renderRecipes();
    this.el.querySelector('.satchel-card')!.scrollTop = 0;
    audio.sfx('sfx-ui-click');
  }

  close() {
    this.el.inert = true;
    this.el.classList.add('hidden');
  }

  toggle() {
    this.isOpen ? this.close() : this.open(false);
  }

  showTeaError() {
    this.tea.querySelector('p')!.textContent = 'Couldn’t save. You still have your tea. Try again.';
  }

  private renderOffer() {
    const state = store.get();
    this.tea.hidden = !this.kettleMode || !state.gullMet;
    if (this.tea.hidden) {
      this.tea.replaceChildren();
      return;
    }
    renderTea(this.tea, state, (id) => {
      if (this.isOpen && this.kettleMode) this.onShare?.(id);
    });
  }

  private renderInventory() {
    const inv = store.get().inventory;

    // inventory grid
    this.grid.innerHTML = '';
    const owned = ITEMS.filter((i) => (inv[i.id] ?? 0) > 0);
    if (owned.length === 0) {
      this.grid.innerHTML = '<div class="satchel-empty">Nothing yet — go gather!</div>';
    }
    for (const item of owned) {
      const cell = document.createElement('div');
      cell.className = 'inv-cell';
      cell.innerHTML = `${itemGlyph(item, 'inv-emoji')}<span class="inv-count">${inv[item.id]}</span><span class="inv-name">${item.name}</span>`;
      const action = this.itemAction(item);
      if (action) {
        const btn = document.createElement('button');
        btn.className = 'inv-action';
        btn.textContent = action.label;
        btn.addEventListener('click', action.fn);
        cell.appendChild(btn);
      }
      cell.title = item.desc;
      this.grid.appendChild(cell);
    }
  }

  private renderRecipes() {
    const { inventory: inv, discovered } = store.get();
    this.recipeBox.innerHTML = '';
    const recipes = RECIPES.filter((r) => (this.kettleMode ? true : r.station === 'hand'));
    for (const r of recipes) {
      const out = ITEM_BY_ID.get(r.output)!;

      // mystery gating: the rack/bath/garden/lean-to kits are guidance-goal targets
      // (hiding them would strand the guide chain), so hand recipes that place them
      // always render normally. Everything else — kettle brews, plus the non-placeable
      // hand recipes (loam, shovel) — is masked until its ingredients are all known.
      const isGuidanceKit = r.station === 'hand' && !!out.placeable;
      if (!isGuidanceKit) {
        const inputIds = Object.keys(r.inputs);
        const knownCount = inputIds.filter((id) => discovered.includes(id)).length;
        if (knownCount === 0) continue; // nothing known yet — don't even tease it
        if (knownCount < inputIds.length) {
          this.renderMysteryRow(r, inv, discovered);
          continue;
        }
      }

      const row = document.createElement('div');
      row.className = 'recipe-row';
      const atStation = r.station === 'hand' || this.kettleMode;
      const affordable = Object.entries(r.inputs).every(([id, q]) => (inv[id] ?? 0) >= (q ?? 0));
      const costs = Object.entries(r.inputs)
        .map(([id, q]) => {
          const def = ITEM_BY_ID.get(id as never)!;
          const have = inv[id] ?? 0;
          return `<span class="cost ${have >= (q ?? 0) ? 'ok' : 'short'}">${itemGlyph(def, 'cost-glyph')}${q}</span>`;
        })
        .join('');
      row.innerHTML = `
        <span class="recipe-out">${itemGlyph(out, 'recipe-glyph')} <b>${out.name}</b>${r.station === 'kettle' ? '<span class="station-tag">kettle</span>' : ''}</span>
        <span class="recipe-costs">${costs}</span>`;
      const btn = document.createElement('button');
      btn.className = 'recipe-btn';
      btn.textContent = r.station === 'kettle' && !this.kettleMode ? 'At kettle' : 'Craft';
      btn.disabled = !affordable || !atStation;
      btn.addEventListener('click', () => {
        if (store.spend(r.inputs, { output: { id: r.output, qty: r.outputQty } })) {
          audio.sfx('sfx-levelup');
          this.onToast(`Crafted ${out.name} ${out.emoji}`);
        }
      });
      row.appendChild(btn);
      this.recipeBox.appendChild(row);
    }
  }

  /** at least one input known, but not all — output and unmet inputs stay masked */
  private renderMysteryRow(r: RecipeDef, inv: Inventory, discovered: string[]) {
    const row = document.createElement('div');
    row.className = 'recipe-row recipe-row-mystery';
    // stable per-recipe tease (hover / long-press tooltip)
    const teaseIdx = [...r.id].reduce((a, c) => a + c.charCodeAt(0), 0) % MYSTERY_TEASES.length;
    row.title = MYSTERY_TEASES[teaseIdx];
    const costs = Object.entries(r.inputs)
      .map(([id, q]) => {
        if (!discovered.includes(id)) return '<span class="cost unknown">?</span>';
        const def = ITEM_BY_ID.get(id as never)!;
        const have = inv[id] ?? 0;
        return `<span class="cost ${have >= (q ?? 0) ? 'ok' : 'short'}">${itemGlyph(def, 'cost-glyph')}${q}</span>`;
      })
      .join('');
    row.innerHTML = `
      <span class="recipe-out"><span class="recipe-mystery">?</span> <b>????</b></span>
      <span class="recipe-costs">${costs}</span>`;
    const btn = document.createElement('button');
    btn.className = 'recipe-btn';
    btn.textContent = 'Unknown';
    btn.disabled = true;
    row.appendChild(btn);
    this.recipeBox.appendChild(row);
  }

  private itemAction(item: ItemDef): { label: string; fn: () => void } | null {
    if (item.drinkable) {
      const { buff, seconds } = item.drinkable;
      return {
        label: 'Drink',
        fn: () => {
          if (this.onDrink?.(item.id, buff, seconds)) {
            audio.sfx('sfx-levelup');
            this.onToast(
              buff === 'speed'
                ? 'Light steps! (speed up)'
                : buff === 'glow'
                  ? 'A warm glow surrounds you'
                  : 'Your lungs feel like sails (deeper dives)'
            );
          }
        },
      };
    }
    if (item.placeable) {
      const kind = item.placeable;
      return {
        label: 'Place',
        fn: () => {
          this.close();
          this.onPlace?.(kind);
        },
      };
    }
    return null;
  }
}
