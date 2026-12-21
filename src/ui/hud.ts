/**
 * DOM-overlay HUD. Real HTML/CSS, not canvas-drawn shapes — buttons are
 * always crisp, always tappable, and never drift from their hit areas
 * (the exact class of bug that killed the old game's top-right corner).
 */
import { store, type Buffs, type Inventory } from '../core/store';
import type { Input } from '../core/input';
import { ITEMS, itemGlyph } from '../data/items';
import { audio } from '../audio/audio';

const MAX_CHIPS = 5;
const BUFF_IDS = ['speed', 'glow', 'breath'] as const;

export class Hud {
  private inv: HTMLElement;
  private actions: HTMLElement;
  private actionBtn: HTMLButtonElement;
  private cancelBtn: HTMLButtonElement;
  private satchelBtn: HTMLButtonElement;
  private diveBtn: HTMLButtonElement;
  private jumpBtn: HTMLButtonElement;
  private timeChip: HTMLElement;
  private buffBox: HTMLElement;
  private buffChips = new Map<keyof Buffs, HTMLElement>();
  private toastBox: HTMLElement;
  private sleepFade: HTMLElement;
  private underwaterTint: HTMLElement;
  private breathMeter: HTMLElement;
  private breathFill: HTMLElement;

  constructor(
    root: HTMLElement,
    handlers: {
      onAction: () => void;
      onSatchel: () => void;
      onCancel: () => void;
      input: Input;
    }
  ) {
    // top-left: compact inventory chips
    this.inv = document.createElement('div');
    this.inv.className = 'hud-inventory';
    root.appendChild(this.inv);

    // top-right: day/time + mute
    const topRight = document.createElement('div');
    topRight.className = 'hud-topright';
    this.timeChip = document.createElement('div');
    this.timeChip.className = 'chip';
    const muteBtn = document.createElement('button');
    muteBtn.className = 'icon-btn';
    muteBtn.setAttribute('aria-label', 'Toggle sound');
    muteBtn.textContent = store.get().muted ? '🔇' : '🔊';
    muteBtn.addEventListener('click', () => {
      audio.toggleMute();
      muteBtn.textContent = store.get().muted ? '🔇' : '🔊';
      audio.sfx('sfx-ui-click');
    });
    topRight.append(this.timeChip, muteBtn);
    root.appendChild(topRight);

    // buffs under the clock
    this.buffBox = document.createElement('div');
    this.buffBox.className = 'hud-buffs';
    root.appendChild(this.buffBox);

    // bottom-right stack: satchel + action
    this.actions = document.createElement('div');
    this.actions.className = 'hud-actions hidden';
    const context = document.createElement('div');
    const controls = document.createElement('div');
    context.className = 'hud-context';
    controls.className = 'hud-controls';
    this.satchelBtn = document.createElement('button');
    this.satchelBtn.className = 'satchel-btn';
    this.satchelBtn.setAttribute('aria-label', 'Satchel');
    this.satchelBtn.innerHTML = '🎒';
    this.satchelBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handlers.onSatchel();
    });
    this.actionBtn = document.createElement('button');
    this.actionBtn.className = 'gather-btn hidden';
    this.actionBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handlers.onAction();
    });
    this.cancelBtn = document.createElement('button');
    this.cancelBtn.className = 'cancel-btn hidden';
    this.cancelBtn.textContent = 'Cancel';
    this.cancelBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handlers.onCancel();
    });
    this.jumpBtn = document.createElement('button');
    this.jumpBtn.className = 'jump-btn';
    this.jumpBtn.textContent = 'Jump';
    handlers.input.bindHold(this.jumpBtn, 'jump');
    this.diveBtn = document.createElement('button');
    this.diveBtn.className = 'dive-btn hidden';
    this.diveBtn.textContent = 'Dive';
    handlers.input.bindHold(this.diveBtn, 'dive');
    context.append(this.cancelBtn, this.actionBtn);
    controls.append(this.diveBtn, this.jumpBtn, this.satchelBtn);
    this.actions.append(context, controls);
    root.appendChild(this.actions);

    // breath bubbles: bottom-center pill, only while diving matters
    this.breathMeter = document.createElement('div');
    this.breathMeter.className = 'breath-meter hidden';
    this.breathMeter.innerHTML = '<span class="breath-emoji">🫧</span><div class="breath-track"><div class="breath-fill"></div></div>';
    this.breathFill = this.breathMeter.querySelector('.breath-fill')!;
    root.appendChild(this.breathMeter);

    // underwater wash: pure tint, never interactive
    this.underwaterTint = document.createElement('div');
    this.underwaterTint.className = 'underwater-tint';
    root.appendChild(this.underwaterTint);

    // toasts
    this.toastBox = document.createElement('div');
    this.toastBox.className = 'toast-box';
    root.appendChild(this.toastBox);

    // full-screen fade for the sleep sequence; driven by main's tick loop, not CSS transitions
    this.sleepFade = document.createElement('div');
    this.sleepFade.className = 'sleep-fade hidden';
    root.appendChild(this.sleepFade);

    let lastInventory: Inventory | undefined;
    store.subscribe((s) => {
      if (lastInventory === s.inventory) return;
      lastInventory = s.inventory;
      this.inv.innerHTML = '';
      const owned = ITEMS.filter((i) => (s.inventory[i.id] ?? 0) > 0);
      for (const item of owned.slice(0, MAX_CHIPS)) {
        const chip = document.createElement('div');
        chip.className = 'chip';
        chip.innerHTML = `${itemGlyph(item, 'chip-emoji')}<span class="chip-count">${s.inventory[item.id]}</span>`;
        chip.title = item.name;
        this.inv.appendChild(chip);
      }
      if (owned.length > MAX_CHIPS) {
        const more = document.createElement('div');
        more.className = 'chip';
        more.innerHTML = `<span class="chip-count">+${owned.length - MAX_CHIPS}</span>`;
        this.inv.appendChild(more);
      }
    });
  }

  private lastActionLabel: string | null = null;
  private lastDanger = false;
  private lastCancelable = false;

  /** the big context button; null hides it. danger renders the invalid-placement state */
  setAction(label: string | null, opts: { danger?: boolean; cancelable?: boolean } = {}) {
    if (label === this.lastActionLabel && !!opts.danger === this.lastDanger && !!opts.cancelable === this.lastCancelable) return;
    this.lastDanger = !!opts.danger;
    this.lastCancelable = !!opts.cancelable;
    if (label) {
      this.actionBtn.textContent = label;
      this.actionBtn.classList.remove('hidden');
      this.actionBtn.classList.toggle('danger', !!opts.danger);
      // a fresh prompt bounces once so playtesters actually notice it appear
      if (label !== this.lastActionLabel && !opts.danger) {
        this.actionBtn.classList.remove('pop');
        void this.actionBtn.offsetWidth; // restart the animation
        this.actionBtn.classList.add('pop');
      }
    } else {
      this.actionBtn.classList.add('hidden');
    }
    this.lastActionLabel = label;
    this.cancelBtn.classList.toggle('hidden', !opts.cancelable);
  }

  setTime(time: number, day: number, tideRising?: boolean) {
    const hours = Math.floor(time * 24);
    const mins = Math.floor((time * 24 - hours) * 60);
    const icon = time > 0.26 && time < 0.76 ? '☀️' : '🌙';
    const tide = tideRising === undefined ? '' : ` · 🌊${tideRising ? '▲' : '▼'}`;
    const label = `${icon} Day ${day} · ${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}${tide}`;
    if (this.timeChip.textContent !== label) this.timeChip.textContent = label;
  }

  setBuffs(buffs: Buffs) {
    for (const id of BUFF_IDS) {
      const seconds = Math.ceil(buffs[id]);
      let chip = this.buffChips.get(id);
      if (seconds <= 0) {
        if (chip) {
          chip.remove();
          this.buffChips.delete(id);
        }
        continue;
      }
      if (!chip) {
        chip = document.createElement('div');
        chip.className = 'chip buff-chip';
        chip.innerHTML = id === 'breath'
          ? '<span class="buff-emoji">🫧</span>'
          : `<img class="buff-icon" src="/images/icons/buffs/${id}.webp" alt=""/>`;
        chip.appendChild(document.createTextNode(''));
        this.buffBox.appendChild(chip);
        this.buffChips.set(id, chip);
      }
      const label = `${seconds}s`;
      if (chip.lastChild!.nodeValue !== label) chip.lastChild!.nodeValue = label;
    }
  }

  setControls(live: boolean, swimming: boolean, sailing: boolean) {
    this.actions.classList.toggle('hidden', !live);
    this.jumpBtn.classList.toggle('hidden', sailing);
    this.diveBtn.classList.toggle('hidden', sailing || !swimming);
    const label = swimming ? 'Surface' : 'Jump';
    if (this.jumpBtn.textContent !== label) this.jumpBtn.textContent = label;
  }

  /** breath as 0..1, or null to hide the meter entirely */
  setBreath(fraction: number | null) {
    this.breathMeter.classList.toggle('hidden', fraction === null);
    if (fraction === null) return;
    this.breathFill.style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
    this.breathFill.classList.toggle('low', fraction < 0.28);
  }

  /** 0 = above water; 1 = fully submerged wash */
  setUnderwater(amount: number) {
    this.underwaterTint.style.opacity = String(Math.max(0, Math.min(1, amount)));
  }

  /** 0 hides the fade entirely; otherwise sets its opacity directly (main.ts drives the curve) */
  setSleepFade(opacity: number) {
    if (opacity <= 0) {
      this.sleepFade.style.opacity = '0';
      this.sleepFade.classList.add('hidden');
      return;
    }
    this.sleepFade.classList.remove('hidden');
    this.sleepFade.style.opacity = String(opacity);
  }

  toast(msg: string) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    this.toastBox.appendChild(t);
    setTimeout(() => t.classList.add('out'), 1600);
    setTimeout(() => t.remove(), 2100);
  }

  /** intro overlay; resolves on first tap (also unlocks audio) */
  showIntro(): Promise<void> {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'intro';
      overlay.innerHTML = `
        <div class="intro-card">
          <h1>Kettle <span class="amp">&amp;</span> Keel</h1>
          <p class="tagline">wash ashore · gather · brew · sail</p>
          <p class="hint">Left thumb to walk · right thumb to look<br/>Hold Dive or Surface to swim</p>
          <p class="hint desktop-hint">WASD + mouse · click or E to use · Tab for satchel<br/>Space to jump or surface · C or Shift to dive</p>
          <button class="begin-btn">Set foot on the island</button>
        </div>`;
      document.getElementById('app')!.appendChild(overlay);
      overlay.querySelector('.begin-btn')!.addEventListener('pointerdown', () => {
        audio.unlock();
        overlay.classList.add('fade');
        setTimeout(() => overlay.remove(), 650);
        resolve();
      });
    });
  }
}
