// fontkit builds its classes with `__proto__`, which Deno (and so the edge runtime) switches off: put back before it loads.
Object.defineProperty(Object.prototype, '__proto__', {
  configurable: true, enumerable: false,
  get() { return Object.getPrototypeOf(this) }, set(v) { if (v === null || typeof v === 'object' || typeof v === 'function') Object.setPrototypeOf(this, v) },
})
export {}
