/**
 * DOM-overlay HUD. Real HTML/CSS, not canvas-drawn shapes — buttons are
 * always crisp, always tappable, and never drift from their hit areas
 * (the exact class of bug that killed the old game's top-right corner).
 */
import { store } from '../core/store';
import { ITEMS, itemGlyph } from '../data/items';
import { audio } from '../audio/audio';

const MAX_CHIPS = 5;

/** Hold buttons must release even when a finger slides outside or the OS cancels it. */
function bindHoldButton(button: HTMLButtonElement, onHold: (held: boolean) => void) {
  let pointer: number | null = null;
  const release = () => {
    const id = pointer;
    pointer = null;
    if (id !== null && button.hasPointerCapture(id)) button.releasePointerCapture(id);
    onHold(false);
  };
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pointer !== null) return;
    e.preventDefault();
    pointer = e.pointerId;
    try { button.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    onHold(true);
  });
  const releasePointer = (e: PointerEvent) => {
    if (pointer === e.pointerId) release();
  };
  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);
  button.addEventListener('lostpointercapture', releasePointer);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  return release;
}

export class Hud {
  private inv: HTMLElement;
  private actionBtn: HTMLButtonElement;
  private cancelBtn: HTMLButtonElement;
  private satchelBtn: HTMLButtonElement;
  private diveBtn: HTMLButtonElement;
  private jumpBtn: HTMLButtonElement;
  private actionStack: HTMLElement;
  private releaseDive: () => void;
  private releaseJump: () => void;
  private timeChip: HTMLElement;
  private buffBox: HTMLElement;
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
      onDiveHold: (held: boolean) => void;
      onJumpHold: (held: boolean) => void;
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
    const stack = document.createElement('div');
    stack.className = 'hud-actions suspended';
    this.actionStack = stack;
    this.satchelBtn = document.createElement('button');
    this.satchelBtn.className = 'satchel-btn';
    this.satchelBtn.innerHTML = '🎒';
    this.satchelBtn.setAttribute('aria-label', 'Open satchel');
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
    // hold-to-dive button: only visible while swimming (main.ts toggles it)
    this.diveBtn = document.createElement('button');
    this.diveBtn.className = 'dive-btn hidden';
    this.diveBtn.textContent = 'Dive ↓';
    this.diveBtn.setAttribute('aria-label', 'Hold to dive');
    this.releaseDive = bindHoldButton(this.diveBtn, handlers.onDiveHold);
    this.jumpBtn = document.createElement('button');
    this.jumpBtn.className = 'jump-btn hidden';
    this.jumpBtn.textContent = 'Jump ↑';
    this.jumpBtn.setAttribute('aria-label', 'Hold to jump');
    this.releaseJump = bindHoldButton(this.jumpBtn, handlers.onJumpHold);
    const movement = document.createElement('div');
    movement.className = 'hud-vertical';
    movement.append(this.diveBtn, this.jumpBtn);
    stack.append(this.cancelBtn, this.actionBtn, movement, this.satchelBtn);
    root.appendChild(stack);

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

    store.subscribe((s) => {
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

  /** the big context button; null hides it. danger renders the invalid-placement state */
  setAction(label: string | null, opts: { danger?: boolean; cancelable?: boolean } = {}) {
    if (label) {
      if (label !== this.lastActionLabel) this.actionBtn.textContent = label;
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

  private lastTimeLabel = '';
  private lastBuffLabel = '';

  setTime(time: number, day: number, tideRising?: boolean) {
    const hours = Math.floor(time * 24);
    const mins = Math.floor((time * 24 - hours) * 60);
    const icon = time > 0.26 && time < 0.76 ? '☀️' : '🌙';
    const tide = tideRising === undefined ? '' : ` · 🌊${tideRising ? '▲' : '▼'}`;
    const label = `${icon} Day ${day} · ${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}${tide}`;
    if (label !== this.lastTimeLabel) {
      this.lastTimeLabel = label;
      this.timeChip.textContent = label;
    }
  }

  setBuffs(buffs: { speed: number; glow: number; breath: number }) {
    const label = [buffs.speed, buffs.glow, buffs.breath].map(Math.ceil).join(':');
    if (label === this.lastBuffLabel) return;
    this.lastBuffLabel = label;
    this.buffBox.innerHTML = '';
    const entries: Array<[string, number]> = [
      ['/images/icons/buffs/speed.webp', buffs.speed],
      ['/images/icons/buffs/glow.webp', buffs.glow],
    ];
    for (const [icon, secs] of entries) {
      if (secs <= 0) continue;
      const chip = document.createElement('div');
      chip.className = 'chip buff-chip';
      chip.innerHTML = `<img class="buff-icon" src="${icon}" alt=""/> ${Math.ceil(secs)}s`;
      this.buffBox.appendChild(chip);
    }
    // kelp lungs: emoji chip until the next icon batch lands
    if (buffs.breath > 0) {
      const chip = document.createElement('div');
      chip.className = 'chip buff-chip';
      chip.innerHTML = `<span class="buff-emoji">🫧</span> ${Math.ceil(buffs.breath)}s`;
      this.buffBox.appendChild(chip);
    }
  }

  /** show/hide the hold-to-dive button (main.ts: while swimming, not sailing) */
  setDiveVisible(visible: boolean) {
    if (visible === this.diveBtn.classList.contains('hidden')) {
      this.diveBtn.classList.toggle('hidden', !visible);
      if (!visible) this.releaseDive();
    }
  }

  /** Jump/surface is a distinct touch control, not an overloaded interaction. */
  setPlayControls(visible: boolean, sailing: boolean, swimming: boolean) {
    this.actionStack.classList.toggle('suspended', !visible);
    const jumpVisible = visible && !sailing;
    if (jumpVisible === this.jumpBtn.classList.contains('hidden')) {
      this.jumpBtn.classList.toggle('hidden', !jumpVisible);
      if (!jumpVisible) this.releaseJump();
    }
    const label = swimming ? 'Swim ↑' : 'Jump ↑';
    if (this.jumpBtn.textContent !== label) {
      this.jumpBtn.textContent = label;
      this.jumpBtn.setAttribute('aria-label', swimming ? 'Hold to swim up' : 'Hold to jump');
    }
  }

  /** breath as 0..1, or null to hide the meter entirely */
  setBreath(fraction: number | null) {
    if (fraction === null) {
      this.breathMeter.classList.add('hidden');
      return;
    }
    this.breathMeter.classList.remove('hidden');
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
          <p class="hint touch-hint">left thumb to walk · drag right to look<br/>pinch right to zoom · hold Jump / Swim or Dive<br/>tap action to use · bag for satchel</p>
          <p class="hint keyboard-hint">WASD + mouse · click or E to use<br/>Space to jump · Tab for satchel</p>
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
