import { batch, signal } from "@preact/signals-core";

export {
  batch,
  computed,
  effect,
  signal,
  untracked,
} from "@preact/signals-core";
export type { ReadonlySignal, Signal } from "@preact/signals-core";

const proxies = new WeakMap<object, object>();
const targets = new WeakMap<object, object>();

function isState(value: unknown): value is object {
  return (
    value !== null &&
    typeof value === "object" &&
    (Array.isArray(value) ||
      Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  );
}

export function reactive<T extends object>(state: T): T {
  if (targets.has(state)) return state;
  const existing = proxies.get(state);
  if (existing) return existing as T;
  if (!isState(state))
    throw new TypeError("reactive() expects a plain object or array");
  const properties = new Map<PropertyKey, ReturnType<typeof signal<number>>>();
  const keys = signal(0);
  const property = (key: PropertyKey) => {
    let dependency = properties.get(key);
    if (!dependency) {
      dependency = signal(0);
      properties.set(key, dependency);
    }
    return dependency;
  };
  const notify = (key: PropertyKey) => {
    const dependency = properties.get(key);
    if (dependency) dependency.value = dependency.peek() + 1;
  };
  const proxy = new Proxy(state, {
    get(target, key, receiver) {
      property(key).value;
      const value: unknown = Reflect.get(target, key, receiver);
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      if (
        descriptor &&
        !descriptor.configurable &&
        "value" in descriptor &&
        !descriptor.writable
      )
        return value;
      return isState(value) ? reactive(value) : value;
    },
    has(target, key) {
      property(key).value;
      return Reflect.has(target, key);
    },
    ownKeys(target) {
      keys.value;
      return Reflect.ownKeys(target);
    },
    set(target, key, value: unknown, receiver) {
      const raw = isState(value) ? (targets.get(value) ?? value) : value;
      const previous: unknown = Reflect.get(target, key);
      const existed = Object.hasOwn(target, key);
      const previousLength = Array.isArray(target) ? target.length : undefined;
      return batch(() => {
        const success = Reflect.set(target, key, raw, receiver);
        if (!success || (existed && Object.is(previous, raw))) return success;
        notify(key);
        if (!existed) keys.value = keys.peek() + 1;
        if (Array.isArray(target) && target.length !== previousLength) {
          if (key !== "length") notify("length");
          if (key === "length") {
            keys.value = keys.peek() + 1;
            for (const tracked of properties.keys()) {
              if (
                typeof tracked === "string" &&
                /^(0|[1-9]\d*)$/.test(tracked) &&
                Number(tracked) >= target.length
              )
                notify(tracked);
            }
          }
        }
        return true;
      });
    },
    deleteProperty(target, key) {
      const existed = Object.hasOwn(target, key);
      const success = Reflect.deleteProperty(target, key);
      if (success && existed)
        batch(() => {
          notify(key);
          keys.value = keys.peek() + 1;
        });
      return success;
    },
  });
  proxies.set(state, proxy);
  targets.set(proxy, state);
  return proxy;
}
