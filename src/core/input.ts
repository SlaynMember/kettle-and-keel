/**
 * Unified input: touch (left-half virtual joystick + right-half look drag),
 * keyboard (WASD/arrows + E to interact, Space to jump/paddle-up), mouse drag
 * to look, and scroll wheel to zoom the camera.
 * Everything downstream reads the same abstraction — which is also the seam
 * where gamepad (Steam) and remote players (co-op) plug in later.
 */

export class Input {
  /** normalized move intent, x = right, y = forward, length <= 1 */
  move = { x: 0, y: 0 };
  /** Space or Jump/Surface: jump on land, paddle up while swimming */
  jump = false;
  /** C/Shift held (or the HUD dive button): swim down while in the water */
  dive = false;
  private jumpPointer: number | null = null;
  private divePointer: number | null = null;
  // A quick tap can start and finish between two animation frames.
  private jumpPressed = false;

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
  private moveOrigin = { x: 0, y: 0 };
  private lookLast = { x: 0, y: 0 };
  private mousePointer: number | null = null;

  // joystick DOM
  private joyBase: HTMLDivElement;
  private joyNub: HTMLDivElement;

  private static readonly JOY_RADIUS = 52;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.joyBase = document.createElement('div');
    this.joyBase.className = 'joystick';
    this.joyNub = document.createElement('div');
    this.joyNub.className = 'joystick-nub';
    this.joyBase.appendChild(this.joyNub);
    uiRoot.appendChild(this.joyBase);

    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('lostpointercapture', this.onUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') e.preventDefault(); // never let the page scroll, even on OS key-repeat
      if (e.code === 'Tab') e.preventDefault(); // must fire on repeats too, or held Tab walks focus into Chrome's UI
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.jumpPressed = true;
      if (e.code === 'KeyE') this.fireInteract();
      if (e.code === 'Tab' || e.code === 'KeyI') this.panelHandlers.forEach((fn) => fn());
      if (e.code === 'Escape') this.escapeHandlers.forEach((fn) => fn());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', this.reset);
    window.addEventListener('pagehide', this.reset);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.reset();
    });
  }

  /** One contact owns each hold, independently of the stick and look drag. */
  bindHold(button: HTMLButtonElement, action: 'jump' | 'dive') {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.button !== 0) return;
      if (action === 'jump') {
        if (this.jumpPointer !== null) return;
        this.jumpPointer = e.pointerId;
        this.jumpPressed = true;
      } else {
        if (this.divePointer !== null) return;
        this.divePointer = e.pointerId;
      }
      if (e.isTrusted) button.setPointerCapture(e.pointerId);
    });
  }

  private reset = () => {
    this.keys.clear();
    this.jumpPointer = this.divePointer = this.mousePointer = this.lookPointer = null;
    this.jumpPressed = this.jump = this.dive = false;
    this.lookDX = this.lookDY = this.wheelDY = 0;
    this.move.x = this.move.y = 0;
    if (this.movePointer !== null) this.hideJoystick();
    this.movePointer = null;
  };

  /** Drop a hold if its control goes away, even if the finger stays down. */
  releaseHold(action: 'jump' | 'dive') {
    if (action === 'jump') {
      this.jumpPointer = null;
      this.jumpPressed = false;
    } else this.divePointer = null;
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

  update(live: boolean) {
    if (!live) {
      this.reset();
      return;
    }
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
    this.jump = this.jumpPressed || this.jumpPointer !== null || this.keys.has('Space');
    this.jumpPressed = false;
    this.dive = this.divePointer !== null || this.keys.has('KeyC') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (e.isTrusted) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') {
      this.mousePointer = e.pointerId;
      this.mouseDownAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.mouseDragged = false;
      return;
    }
    // touch: left 45% of screen drives the joystick, the rest drives the camera
    if (e.clientX < window.innerWidth * 0.45 && this.movePointer === null) {
      this.movePointer = e.pointerId;
      this.moveOrigin = { x: e.clientX, y: e.clientY };
      this.showJoystick(e.clientX, e.clientY);
    } else if (this.lookPointer === null) {
      this.lookPointer = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
    }
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (e.pointerId === this.mousePointer) {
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
      // movementX/Y is 0 for touch on most mobile browsers — track deltas manually
      this.lookDX += e.clientX - this.lookLast.x;
      this.lookDY += e.clientY - this.lookLast.y;
      this.lookLast = { x: e.clientX, y: e.clientY };
    }
  };

  private onUp = (e: PointerEvent) => {
    const released = e.type === 'pointerup';
    if (e.pointerId === this.jumpPointer) {
      this.jumpPointer = null;
      if (!released) this.jumpPressed = false;
    } else if (e.pointerId === this.divePointer) {
      this.divePointer = null;
    } else if (e.pointerId === this.mousePointer) {
      this.mousePointer = null;
      if (!released) this.lookDX = this.lookDY = 0;
      // a short, still click (not a look-drag) triggers the active interaction
      if (released && !this.mouseDragged && performance.now() - this.mouseDownAt.t < 350) {
        this.fireInteract();
      }
    } else if (e.pointerId === this.movePointer) {
      this.movePointer = null;
      this.move.x = 0;
      this.move.y = 0;
      this.hideJoystick();
    } else if (e.pointerId === this.lookPointer) {
      this.lookPointer = null;
      if (!released) this.lookDX = this.lookDY = 0;
    }
  };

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
  }
}
