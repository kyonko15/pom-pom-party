export interface InputCallbacks {
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onSwap: () => void;
  onSoftDropChange: (active: boolean) => void;
  onAttack: () => void;
  onDefense: () => void;
  onPause?: () => void;
}

const DAS_DELAY_SEC = 0.145; // Delayed Auto Shift
const ARR_INTERVAL_SEC = 0.052; // Auto Repeat Rate
const STICK_DEADZONE = 0.45;
const TRIGGER_THRESHOLD = 0.35;

/**
 * Unified Keyboard + Native HTML5 Gamepad API input controller.
 *
 * Keyboard:
 *   Move: ArrowLeft/Right or A/D (with DAS/ARR)
 *   Vertical Swap: ArrowUp / W / Z / Space
 *   Soft Drop: ArrowDown / S (no hard drop!)
 *   S-Craft Attack: X / J / Q
 *   S-Craft Defense: C / K / E
 *
 * Gamepad (Standard W3C mapping — Xbox, PlayStation, Switch Pro):
 *   Move: D-Pad Left/Right or Left Stick X (with DAS/ARR)
 *   Vertical Swap: A/Cross (0), B/Circle (1), X/Square (2), Y/Triangle (3), or D-Pad Up (12)
 *   Soft Drop: D-Pad Down (13) or Left Stick Y > 0.45
 *   S-Craft Attack: L2 (6) or R2 (7)
 *   S-Craft Defense: L1 (4) or R1 (5)
 *   Pause: Start / Options (9)
 */
export class InputController {
  private callbacks: InputCallbacks;
  private enabled = true;

  // Keyboard directional state
  private kbLeft = false;
  private kbRight = false;
  private kbDown = false;

  // Gamepad directional & previous edge-trigger state
  private gpLeft = false;
  private gpRight = false;
  private gpDown = false;
  private gpPrevSwap = false;
  private gpPrevAttack = false;
  private gpPrevDefense = false;
  private gpPrevPause = false;

  // Combined DAS/ARR state
  private heldDir: -1 | 0 | 1 = 0;
  private softDropActive = false;
  private dasTimer = 0;
  private arrTimer = 0;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;

  constructor(callbacks: InputCallbacks) {
    this.callbacks = callbacks;
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.resetHeldKeys.bind(this);
  }

  public attach(): void {
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    this.resetHeldKeys();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.resetHeldKeys();
    }
  }

  /**
   * Call every animation frame (even while paused if you want Start button to unpause!).
   */
  public pollPauseOnly(): void {
    const gp = this.getActiveGamepad();
    if (!gp) {
      this.gpPrevPause = false;
      return;
    }
    const pauseNow = isPressed(gp.buttons[9]);
    if (pauseNow && !this.gpPrevPause) {
      this.callbacks.onPause?.();
    }
    this.gpPrevPause = pauseNow;
  }

  public update(dt: number): void {
    this.pollGamepad();

    if (!this.enabled || this.heldDir === 0) return;

    this.dasTimer += dt;
    if (this.dasTimer >= DAS_DELAY_SEC) {
      this.arrTimer += dt;
      while (this.arrTimer >= ARR_INTERVAL_SEC) {
        this.arrTimer -= ARR_INTERVAL_SEC;
        if (this.heldDir === -1) this.callbacks.onMoveLeft();
        else if (this.heldDir === 1) this.callbacks.onMoveRight();
      }
    }
  }

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) return p;
    }
    return null;
  }

  private pollGamepad(): void {
    const gp = this.getActiveGamepad();
    if (!gp) {
      if (this.gpLeft || this.gpRight || this.gpDown) {
        this.gpLeft = false;
        this.gpRight = false;
        this.gpDown = false;
        this.syncCombinedDirections();
      }
      this.gpPrevSwap = false;
      this.gpPrevAttack = false;
      this.gpPrevDefense = false;
      this.gpPrevPause = false;
      return;
    }

    const pauseNow = isPressed(gp.buttons[9]);
    if (pauseNow && !this.gpPrevPause) {
      this.callbacks.onPause?.();
    }
    this.gpPrevPause = pauseNow;

    if (!this.enabled) return;

    const axisX = gp.axes[0] ?? 0;
    const axisY = gp.axes[1] ?? 0;

    const leftNow = isPressed(gp.buttons[14]) || axisX < -STICK_DEADZONE;
    const rightNow = isPressed(gp.buttons[15]) || axisX > STICK_DEADZONE;
    const downNow = isPressed(gp.buttons[13]) || axisY > STICK_DEADZONE;

    const dirChanged = leftNow !== this.gpLeft || rightNow !== this.gpRight;
    this.gpLeft = leftNow;
    this.gpRight = rightNow;
    this.gpDown = downNow;

    if (dirChanged) {
      const prevDir = this.heldDir;
      this.syncCombinedDirections(leftNow && !rightNow ? -1 : rightNow && !leftNow ? 1 : undefined);
      if (this.heldDir !== 0 && this.heldDir !== prevDir) {
        if (this.heldDir === -1) this.callbacks.onMoveLeft();
        else if (this.heldDir === 1) this.callbacks.onMoveRight();
      }
    } else {
      this.syncSoftDrop();
    }

    // Face buttons A/B/X/Y (0..3) or D-Pad Up (12) -> Vertical Swap
    const swapNow =
      isPressed(gp.buttons[0]) ||
      isPressed(gp.buttons[1]) ||
      isPressed(gp.buttons[2]) ||
      isPressed(gp.buttons[3]) ||
      isPressed(gp.buttons[12]);
    if (swapNow && !this.gpPrevSwap) {
      this.callbacks.onSwap();
    }
    this.gpPrevSwap = swapNow;

    // L2 (6) or R2 (7) -> S-Craft Attack
    const attackNow =
      isTriggerPressed(gp.buttons[6]) || isTriggerPressed(gp.buttons[7]);
    if (attackNow && !this.gpPrevAttack) {
      this.callbacks.onAttack();
    }
    this.gpPrevAttack = attackNow;

    // L1 (4) or R1 (5) -> S-Craft Defense
    const defenseNow = isPressed(gp.buttons[4]) || isPressed(gp.buttons[5]);
    if (defenseNow && !this.gpPrevDefense) {
      this.callbacks.onDefense();
    }
    this.gpPrevDefense = defenseNow;
  }

  private syncCombinedDirections(preferred?: -1 | 1): void {
    const left = this.kbLeft || this.gpLeft;
    const right = this.kbRight || this.gpRight;

    let nextDir: -1 | 0 | 1 = 0;
    if (left && right) {
      nextDir = preferred ?? this.heldDir;
    } else if (left) {
      nextDir = -1;
    } else if (right) {
      nextDir = 1;
    }

    if (nextDir !== this.heldDir) {
      this.heldDir = nextDir;
      this.dasTimer = 0;
      this.arrTimer = 0;
    }
    this.syncSoftDrop();
  }

  private syncSoftDrop(): void {
    const nextDown = this.kbDown || this.gpDown;
    if (nextDown !== this.softDropActive) {
      this.softDropActive = nextDown;
      this.callbacks.onSoftDropChange(nextDown);
    }
  }

  private resetHeldKeys(): void {
    this.kbLeft = false;
    this.kbRight = false;
    this.kbDown = false;
    this.gpLeft = false;
    this.gpRight = false;
    this.gpDown = false;
    this.heldDir = 0;
    this.dasTimer = 0;
    this.arrTimer = 0;
    if (this.softDropActive) {
      this.softDropActive = false;
      this.callbacks.onSoftDropChange(false);
    }
  }

  private isTypingInInput(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isTypingInInput(e.target)) return;

    const code = e.code;

    if (code === 'Escape' && !e.repeat) {
      this.callbacks.onPause?.();
      return;
    }

    if (!this.enabled) return;

    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.kbLeft = true;
      this.syncCombinedDirections(-1);
      this.callbacks.onMoveLeft();
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      this.kbRight = true;
      this.syncCombinedDirections(1);
      this.callbacks.onMoveRight();
    } else if (
      code === 'ArrowUp' ||
      code === 'KeyW' ||
      code === 'KeyZ' ||
      code === 'Space'
    ) {
      this.callbacks.onSwap();
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.kbDown = true;
      this.syncSoftDrop();
    } else if (code === 'KeyX' || code === 'KeyJ' || code === 'KeyQ') {
      this.callbacks.onAttack();
    } else if (code === 'KeyC' || code === 'KeyK' || code === 'KeyE') {
      this.callbacks.onDefense();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;

    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.kbLeft = false;
      this.syncCombinedDirections();
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      this.kbRight = false;
      this.syncCombinedDirections();
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.kbDown = false;
      this.syncSoftDrop();
    }
  }
}

function isPressed(btn: GamepadButton | undefined): boolean {
  return Boolean(btn && (btn.pressed || btn.value > 0.5));
}

function isTriggerPressed(btn: GamepadButton | undefined): boolean {
  return Boolean(btn && (btn.pressed || btn.value > TRIGGER_THRESHOLD));
}
