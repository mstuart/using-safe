<div align="center">
  <img
    src="docs/assets/logo.svg"
    alt="using-safe — Safely use and dispose resources, even without the using declaration"
    width="720"
  >
</div>

<p align="center">
  <strong
    >Safely use and dispose resources, even without the using
    declaration</strong
  >
</p>

<p align="center">
  <a href="https://github.com/mstuart/using-safe/actions/workflows/main.yml"
    ><img
      src="https://github.com/mstuart/using-safe/actions/workflows/main.yml/badge.svg"
      alt="CI"
    ></a
  >
  <a href="LICENSE"
    ><img
      src="https://img.shields.io/badge/license-MIT-blue.svg"
      alt="License: MIT"
    ></a
  >
  <a href="https://www.npmjs.com/package/using-safe"
    ><img src="https://img.shields.io/npm/v/using-safe?label=npm" alt="npm"></a
  >
  <img
    src="https://img.shields.io/badge/node-%E2%89%A522-339933.svg"
    alt="Node 22+"
  >
  <a href="https://deepwiki.com/mstuart/using-safe"
    ><img src="https://deepwiki.com/badge.svg" alt="Ask DeepWiki"></a
  >
  <a href="https://socket.dev/npm/package/using-safe"
    ><img
      src="https://socket.dev/api/badge/npm/package/using-safe"
      alt="Socket"
    ></a
  >
</p>

---

## Install

```sh
npm install using-safe
```

## Usage

```js
import usingSafe from "using-safe";

const result = await usingSafe(resource, async (r) => {
  return await r.doWork();
});
// Resource is automatically disposed
```

## API

### usingSafe(resource, function_)

Runs `function_` with `resource`, then disposes `resource`, including when `function_` throws.

Disposal order: `Symbol.asyncDispose` -> `Symbol.dispose` -> `.close()` -> `.destroy()`

Returns a promise for the result of `function_`. An asynchronous disposal method (`Symbol.asyncDispose`, `.close()`, or `.destroy()`) is awaited before that promise settles.
This also applies when `function_` rejects: the original failure is propagated
only after disposal completes, unless disposal also fails.
These asynchronous disposers may return either a native promise or another promise-like value.
TypeScript infers the awaited callback result, including a union of different
synchronous and asynchronous return values.

### usingSafeSync(resource, function_)

Synchronous version.

The disposal method is selected before the callback runs and invoked afterward with the resource as its receiver. Both the callback and the selected disposal method must be synchronous. TypeScript rejects promise-returning callbacks and disposers; use `usingSafe` for asynchronous work. A resource with only `Symbol.asyncDispose` is rejected before the callback runs.

Disposal order: `Symbol.dispose` -> `.close()` -> `.destroy()`

Returns the result of `function_`.

If both resource use and disposal fail, either API throws an `AggregateError` whose `errors` array contains the use error first and disposal error second. A single failure is rethrown unchanged.

## Related

- [disposable-from](https://github.com/mstuart/disposable-from) - Create Disposable wrappers for timers, event listeners, intervals, and custom cleanup

## License

MIT
