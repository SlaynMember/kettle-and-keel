/**
 * Unified input: touch (left-half joystick + right-half drag/pinch camera),
 * keyboard (WASD/arrows + E to interact, Space to jump/paddle-up), mouse drag
 * to look, and scroll wheel to zoom the camera.
 * Everything downstream reads the same abstraction — which is also the seam
 * where gamepad (Steam) and remote players (co-op) plug in later.
 */

export class Input {
  /** normalized move intent, x = right, y = forward, length <= 1 */
  move = { x: 0, y: 0 };
  /** Space held: jump on land, paddle up to the surface while swimming */
  jump = false;
  /** HUD jump/surface button, held just like Space. */
  jumpTouch = false;
  /** C/Shift held (or the HUD dive button): swim down while in the water */
  dive = false;
  /** the HUD dive button sets this on pointerdown/up; merged into `dive` */
  diveTouch = false;

  private lookDX = 0;
  private lookDY = 0;
  private wheelDY = 0;
  private keys = new Set<string>();
  private interactHandlers: Array<() => void> = [];
  private panelHandlers: Array<() => void> = [];
  private escapeHandlers: Array<() => void> = [];
  private mouseDownAt = { x: 0, y: 0, t: 0 };
  private mouseDragged = false;

  // touch tracking
  private movePointer: number | null = null;
  private lookPointer: number | null = null;
  private zoomPointer: number | null = null;
  private pinchLast = { x: 0, y: 0 };
  private moveOrigin = { x: 0, y: 0 };
  private lookLast = { x: 0, y: 0 };
  private mouseDown = false;
  private playActive = false;
  private touchMedia = window.matchMedia('(pointer: coarse)');

  // joystick DOM
  private joyBase: HTMLDivElement;
  private joyNub: HTMLDivElement;

  private static readonly JOY_RADIUS = 52;

  constructor(private readonly canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.joyBase = document.createElement('div');
    this.joyBase.className = 'joystick';
    this.joyBase.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.toggle('touch-play', this.touchMedia.matches);
    this.touchMedia.addEventListener('change', (e) => {
      if (e.matches) this.useTouch();
      else document.documentElement.classList.remove('touch-play');
    });
    this.joyNub = document.createElement('div');
    this.joyNub.className = 'joystick-nub';
    this.joyBase.appendChild(this.joyNub);
    uiRoot.appendChild(this.joyBase);

    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('lostpointercapture', this.onUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') e.preventDefault(); // never let the page scroll, even on OS key-repeat
      if (e.code === 'Tab') e.preventDefault(); // must fire on repeats too, or held Tab walks focus into Chrome's UI
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE') this.fireInteract();
      if (e.code === 'Tab' || e.code === 'KeyI') this.panelHandlers.forEach((fn) => fn());
      if (e.code === 'Escape') this.escapeHandlers.forEach((fn) => fn());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
  }

  /** Mobile controls are discoverable when playing, never behind modal overlays. */
  setGameplayActive(active: boolean) {
    if (this.playActive === active) return;
    this.playActive = active;
    this.joyBase.classList.toggle('available', active);
    if (!active) this.reset();
  }

  private useTouch() {
    document.documentElement.classList.add('touch-play');
  }

  private reset() {
    const pointers = [this.movePointer, this.lookPointer, this.zoomPointer];
    this.movePointer = this.lookPointer = this.zoomPointer = null;
    for (const id of pointers) {
      if (id !== null && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    }
    this.keys.clear();
    this.move.x = this.move.y = 0;
    this.jumpTouch = this.diveTouch = this.jump = this.dive = false;
    this.mouseDown = false;
    this.lookDX = this.lookDY = this.wheelDY = 0;
    this.hideJoystick();
  }

  onInteract(fn: () => void) {
    this.interactHandlers.push(fn);
  }

  /** Tab / I — toggle the satchel */
  onTogglePanel(fn: () => void) {
    this.panelHandlers.push(fn);
  }

  /** Escape — close panel / cancel placement */
  onEscape(fn: () => void) {
    this.escapeHandlers.push(fn);
  }

  fireInteract() {
    this.interactHandlers.forEach((fn) => fn());
  }

  /** per-frame look delta in pixels; consuming resets it */
  consumeLook(): { dx: number; dy: number } {
    const out = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = 0;
    this.lookDY = 0;
    return out;
  }

  /** per-frame scroll-wheel deltaY sum (camera zoom); consuming resets it */
  consumeZoom(): number {
    const out = this.wheelDY;
    this.wheelDY = 0;
    return out;
  }

  update() {
    // keyboard movement merges with (and yields to) touch joystick
    if (this.movePointer === null) {
      let x = 0;
      let y = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
      const len = Math.hypot(x, y);
      this.move.x = len > 0 ? x / len : 0;
      this.move.y = len > 0 ? y / len : 0;
    }
    this.jump = this.jumpTouch || this.keys.has('Space');
    this.dive = this.diveTouch || this.keys.has('KeyC') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  private onDown = (e: PointerEvent) => {
    if (!this.playActive) return;
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      this.mouseDown = true;
      this.mouseDownAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.mouseDragged = false;
      return;
    }
    // Touch: left 45% of the current canvas drives the joystick, the rest orbits.
    // Pointer capture keeps both thumbs dependable when they drift across HUD buttons.
    this.useTouch();
    const rect = this.canvas.getBoundingClientRect();
    if (e.clientX < rect.left + rect.width * 0.45 && this.movePointer === null) {
      this.movePointer = e.pointerId;
      this.moveOrigin = { x: e.clientX, y: e.clientY };
      this.showJoystick(e.clientX, e.clientY);
    } else if (this.lookPointer === null) {
      this.lookPointer = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
    } else if (e.clientX >= rect.left + rect.width * 0.45 && this.zoomPointer === null) {
      this.zoomPointer = e.pointerId;
      this.pinchLast = { x: e.clientX, y: e.clientY };
    }
    if (e.pointerId === this.movePointer || e.pointerId === this.lookPointer || e.pointerId === this.zoomPointer) {
      if (this.canvas.hasPointerCapture(e.pointerId) === false) {
        // Playtests may dispatch synthetic events without an active pointer.
        try { this.canvas.setPointerCapture(e.pointerId); } catch { /* no live pointer */ }
      }
    }
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (this.mouseDown) {
        this.lookDX += e.movementX;
        this.lookDY += e.movementY;
        if (Math.hypot(e.clientX - this.mouseDownAt.x, e.clientY - this.mouseDownAt.y) > 6) {
          this.mouseDragged = true;
        }
      }
      return;
    }
    if (e.pointerId === this.movePointer) {
      const dx = e.clientX - this.moveOrigin.x;
      const dy = e.clientY - this.moveOrigin.y;
      const len = Math.hypot(dx, dy);
      const r = Input.JOY_RADIUS;
      const clamped = Math.min(len, r);
      const nx = len > 0 ? dx / len : 0;
      const ny = len > 0 ? dy / len : 0;
      this.move.x = (nx * clamped) / r;
      this.move.y = (-ny * clamped) / r; // screen-up = forward
      this.joyNub.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
    } else if (e.pointerId === this.lookPointer) {
      // movementX/Y is 0 for touch on most mobile browsers — track deltas manually.
      // Two touches in the camera region pinch instead of rotating the camera.
      if (this.zoomPointer !== null) {
        this.accumulatePinch(this.lookLast, this.pinchLast, { x: e.clientX, y: e.clientY });
      } else {
        this.lookDX += e.clientX - this.lookLast.x;
        this.lookDY += e.clientY - this.lookLast.y;
      }
      this.lookLast = { x: e.clientX, y: e.clientY };
    } else if (e.pointerId === this.zoomPointer) {
      this.accumulatePinch(this.pinchLast, this.lookLast, { x: e.clientX, y: e.clientY });
      this.pinchLast = { x: e.clientX, y: e.clientY };
    }
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (!this.mouseDown) return;
      this.mouseDown = false;
      // A canceled or non-canvas click is not a gameplay interaction.
      if (e.type === 'pointerup' && e.target === this.canvas && !this.mouseDragged && performance.now() - this.mouseDownAt.t < 350) {
        this.fireInteract();
      }
      return;
    }
    if (e.pointerId === this.movePointer) {
      this.movePointer = null;
      this.move.x = 0;
      this.move.y = 0;
      this.hideJoystick();
    } else if (e.pointerId === this.lookPointer) {
      // Keep the remaining finger orbiting with no discontinuity after a pinch.
      this.lookPointer = this.zoomPointer;
      if (this.zoomPointer !== null) this.lookLast = this.pinchLast;
      this.zoomPointer = null;
    } else if (e.pointerId === this.zoomPointer) {
      this.zoomPointer = null;
    }
  };

  private accumulatePinch(old: { x: number; y: number }, other: { x: number; y: number }, next: { x: number; y: number }) {
    const before = Math.hypot(old.x - other.x, old.y - other.y);
    const after = Math.hypot(next.x - other.x, next.y - other.y);
    this.wheelDY += (before - after) * 5;
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault(); // never let the page scroll under the canvas
    this.wheelDY += e.deltaY;
  };

  private showJoystick(x: number, y: number) {
    this.joyBase.style.left = `${x}px`;
    this.joyBase.style.top = `${y}px`;
    this.joyBase.classList.add('active');
    this.joyNub.style.transform = 'translate(0,0)';
  }

  private hideJoystick() {
    this.joyBase.classList.remove('active');
    this.joyBase.style.removeProperty('left');
    this.joyBase.style.removeProperty('top');
    this.joyNub.style.transform = 'translate(0,0)';
  }
}
