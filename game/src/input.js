// Keyboard and mouse controls.
// Arrows / WASD fly the plane, Q and E work the rudder, Shift and Ctrl
// (or R and F) move the throttle. Dragging the mouse also steers, for
// pilots who prefer a stick in hand.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouseSteer = { active: false, x: 0, y: 0 };
    this.pressed = new Set(); // edge-triggered keys, cleared each frame
    this.anyGesture = false;

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (!this.keys.has(key)) this.pressed.add(key);
      this.keys.add(key);
      this.anyGesture = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointerdown', (event) => {
      this.mouseSteer.active = true;
      this.anyGesture = true;
      this.updateMouse(event, canvas);
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.mouseSteer.active) this.updateMouse(event, canvas);
    });
    const release = () => {
      this.mouseSteer.active = false;
      this.mouseSteer.x = 0;
      this.mouseSteer.y = 0;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  updateMouse(event, canvas) {
    const rect = canvas.getBoundingClientRect();
    this.mouseSteer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseSteer.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  }

  down(...names) {
    return names.some((name) => this.keys.has(name));
  }

  // True only on the frame the key first went down.
  tapped(...names) {
    return names.some((name) => this.pressed.has(name));
  }

  endFrame() {
    this.pressed.clear();
  }

  // True while any flight key is held (used to dismiss the help bar).
  flying() {
    return this.down('w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright');
  }

  // Combined flight controls, each in the range -1..1.
  readControls() {
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let throttleDelta = 0;
    if (this.down('w', 'arrowup')) pitch += 1; // climb
    if (this.down('s', 'arrowdown')) pitch -= 1; // descend
    if (this.down('a', 'arrowleft')) roll -= 1; // bank left
    if (this.down('d', 'arrowright')) roll += 1; // bank right
    if (this.down('q')) yaw -= 1;
    if (this.down('e')) yaw += 1;
    if (this.down('shift', 'r', '+', '=')) throttleDelta += 1;
    if (this.down('control', 'f', '-', '_')) throttleDelta -= 1;
    if (this.mouseSteer.active) {
      roll += this.mouseSteer.x * 1.4;
      pitch += -this.mouseSteer.y * 1.2;
    }
    const clampUnit = (v) => Math.max(-1, Math.min(1, v));
    return {
      pitch: clampUnit(pitch),
      roll: clampUnit(roll),
      yaw: clampUnit(yaw),
      throttleDelta,
    };
  }
}
