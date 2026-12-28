import test from "ava";
import usingSafe, { usingSafeSync } from "./index.js";

const noop = () => undefined;

test("usingSafe preserves both use and disposal failures", async (t) => {
  const useError = new Error("Use failed");
  const disposalError = new Error("Disposal failed");
  const error = await t.throwsAsync(
    usingSafe(
      {
        close() {
          throw disposalError;
        },
      },
      () => {
        throw useError;
      }
    ),
    { instanceOf: AggregateError }
  );
  t.deepEqual(error.errors, [useError, disposalError]);
});

test("usingSafeSync preserves both use and disposal failures", (t) => {
  const useError = new Error("Use failed");
  const disposalError = new Error("Disposal failed");
  const error = t.throws(
    () =>
      usingSafeSync(
        {
          close() {
            throw disposalError;
          },
        },
        () => {
          throw useError;
        }
      ),
    { instanceOf: AggregateError }
  );
  t.deepEqual(error.errors, [useError, disposalError]);
});

test("disposal-only failures keep their original identity", async (t) => {
  const error = new Error("Disposal failed");
  const resource = {
    close() {
      throw error;
    },
  };
  t.is(await t.throwsAsync(usingSafe(resource, noop)), error);
  t.is(
    t.throws(() => usingSafeSync(resource, noop)),
    error
  );
});

test("sync rejects async-dispose-only resources before invoking the callback", (t) => {
  let called = false;
  t.throws(
    () =>
      usingSafeSync(
        {
          async [Symbol.asyncDispose]() {
            /* Intentionally empty disposal fixture. */
          },
        },
        () => {
          called = true;
        }
      ),
    { instanceOf: TypeError }
  );
  t.false(called);
});

// UsingSafe (async) tests

test("usingSafe disposes resource after use via Symbol.asyncDispose", async (t) => {
  let disposed = false;
  const resource = {
    [Symbol.asyncDispose]() {
      disposed = true;
    },
  };
  await usingSafe(resource, noop);
  t.true(disposed);
});

test("usingSafe disposes resource via Symbol.dispose", async (t) => {
  let disposed = false;
  const resource = {
    [Symbol.dispose]() {
      disposed = true;
    },
  };
  await usingSafe(resource, noop);
  t.true(disposed);
});

test("usingSafe falls back to .close()", async (t) => {
  let closed = false;
  const resource = {
    close() {
      closed = true;
    },
  };
  await usingSafe(resource, noop);
  t.true(closed);
});

test("usingSafe falls back to .destroy()", async (t) => {
  let destroyed = false;
  const resource = {
    destroy() {
      destroyed = true;
    },
  };
  await usingSafe(resource, noop);
  t.true(destroyed);
});

test("usingSafe prefers Symbol.asyncDispose over Symbol.dispose", async (t) => {
  const calls = [];
  const resource = {
    [Symbol.asyncDispose]() {
      calls.push("asyncDispose");
    },
    [Symbol.dispose]() {
      calls.push("dispose");
    },
  };
  await usingSafe(resource, noop);
  t.deepEqual(calls, ["asyncDispose"]);
});

test("usingSafe prefers Symbol.dispose over .close()", async (t) => {
  const calls = [];
  const resource = {
    [Symbol.dispose]() {
      calls.push("dispose");
    },
    close() {
      calls.push("close");
    },
  };
  await usingSafe(resource, noop);
  t.deepEqual(calls, ["dispose"]);
});

test("usingSafe prefers .close() over .destroy()", async (t) => {
  const calls = [];
  const resource = {
    close() {
      calls.push("close");
    },
    destroy() {
      calls.push("destroy");
    },
  };
  await usingSafe(resource, noop);
  t.deepEqual(calls, ["close"]);
});

test("usingSafe returns the result of function_", async (t) => {
  const resource = { [Symbol.dispose]: noop };
  const result = await usingSafe(resource, () => 42);
  t.is(result, 42);
});

test("usingSafe returns async result", async (t) => {
  const resource = { [Symbol.dispose]: noop };
  const result = await usingSafe(resource, async () => "hello");
  t.is(result, "hello");
});

for (const method of [Symbol.asyncDispose, "close", "destroy"]) {
  test(`usingSafe awaits ${String(method)} before returning the result`, async (t) => {
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    const calls = [];
    const resource = {
      async [method]() {
        calls.push("dispose started");
        started.resolve();
        await finish.promise;
        calls.push("dispose finished");
      },
    };
    const result = usingSafe(resource, () => {
      calls.push("use");
      return 42;
    }).then((value) => {
      calls.push("returned");
      return value;
    });

    await started.promise;
    await Promise.resolve();
    t.deepEqual(calls, ["use", "dispose started"]);
    finish.resolve();
    t.is(await result, 42);
    t.deepEqual(calls, [
      "use",
      "dispose started",
      "dispose finished",
      "returned",
    ]);
  });
}

test("usingSafe awaits a promise-like disposer", async (t) => {
  const events = [];
  const resource = {
    close() {
      return {
        // biome-ignore lint/suspicious/noThenProperty: This fixture intentionally implements PromiseLike.
        then(resolve) {
          queueMicrotask(() => {
            events.push("disposed");
            resolve();
          });
        },
      };
    },
  };
  const result = await usingSafe(resource, () => {
    events.push("used");
    return 42;
  });
  t.is(result, 42);
  t.deepEqual(events, ["used", "disposed"]);
});

test("usingSafe propagates errors and still disposes", async (t) => {
  let disposed = false;
  const resource = {
    [Symbol.dispose]() {
      disposed = true;
    },
  };
  await t.throwsAsync(
    () =>
      usingSafe(resource, () => {
        throw new Error("test error");
      }),
    { message: "test error" }
  );
  t.true(disposed);
});

test("usingSafe awaits cleanup before propagating an asynchronous use failure", async (t) => {
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const failure = new Error("use failed");
  const calls = [];
  const result = usingSafe(
    {
      async close() {
        calls.push("cleanup started");
        started.resolve();
        await finish.promise;
        calls.push("cleanup finished");
      },
    },
    async () => {
      await Promise.resolve();
      throw failure;
    }
  ).catch((error) => {
    calls.push("rejected");
    throw error;
  });
  const rejection = t.throwsAsync(result);

  await started.promise;
  await Promise.resolve();
  t.deepEqual(calls, ["cleanup started"]);
  finish.resolve();
  t.is(await rejection, failure);
  t.deepEqual(calls, ["cleanup started", "cleanup finished", "rejected"]);
});

test("usingSafe throws TypeError for null resource", async (t) => {
  await t.throwsAsync(() => usingSafe(null, noop), {
    instanceOf: TypeError,
  });
});

test("usingSafe throws TypeError for undefined resource", async (t) => {
  await t.throwsAsync(() => usingSafe(undefined, noop), {
    instanceOf: TypeError,
  });
});

test("usingSafe passes resource to function_", async (t) => {
  const resource = {
    value: "test",
    [Symbol.dispose]: noop,
  };
  const result = await usingSafe(resource, (r) => r.value);
  t.is(result, "test");
});

// UsingSafeSync tests

test("usingSafeSync disposes resource via Symbol.dispose", (t) => {
  let disposed = false;
  const resource = {
    [Symbol.dispose]() {
      disposed = true;
    },
  };
  usingSafeSync(resource, noop);
  t.true(disposed);
});

test("usingSafeSync falls back to .close()", (t) => {
  let closed = false;
  const resource = {
    close() {
      closed = true;
    },
  };
  usingSafeSync(resource, noop);
  t.true(closed);
});

test("usingSafeSync falls back to .destroy()", (t) => {
  let destroyed = false;
  const resource = {
    destroy() {
      destroyed = true;
    },
  };
  usingSafeSync(resource, noop);
  t.true(destroyed);
});

test("usingSafeSync returns the result of function_", (t) => {
  const resource = { [Symbol.dispose]: noop };
  const result = usingSafeSync(resource, () => "result");
  t.is(result, "result");
});

test("usingSafeSync propagates errors and still disposes", (t) => {
  let disposed = false;
  const resource = {
    [Symbol.dispose]() {
      disposed = true;
    },
  };
  t.throws(
    () =>
      usingSafeSync(resource, () => {
        throw new Error("sync error");
      }),
    { message: "sync error" }
  );
  t.true(disposed);
});

test("usingSafeSync throws TypeError for null resource", (t) => {
  t.throws(() => usingSafeSync(null, noop), { instanceOf: TypeError });
});

test("usingSafeSync throws TypeError for undefined resource", (t) => {
  t.throws(() => usingSafeSync(undefined, noop), { instanceOf: TypeError });
});

test("usingSafeSync passes resource to function_", (t) => {
  const resource = {
    data: 123,
    [Symbol.dispose]: noop,
  };
  const result = usingSafeSync(resource, (r) => r.data);
  t.is(result, 123);
});

test("usingSafeSync prefers Symbol.dispose over .close()", (t) => {
  const calls = [];
  const resource = {
    [Symbol.dispose]() {
      calls.push("dispose");
    },
    close() {
      calls.push("close");
    },
  };
  usingSafeSync(resource, noop);
  t.deepEqual(calls, ["dispose"]);
});

test("usingSafe calls the disposal method returned by a single accessor read", async (t) => {
  let reads = 0;
  let receiver;
  const resource = {
    get close() {
      reads += 1;
      if (reads !== 1) {
        throw new Error("Close was read twice");
      }
      const close = function () {
        receiver = this;
        return Promise.resolve();
      };
      close.call = undefined;
      return close;
    },
  };

  t.is(await usingSafe(resource, () => 42), 42);
  t.is(reads, 1);
  t.is(receiver, resource);
});

test("usingSafeSync selects a disposer once before running the callback", (t) => {
  let reads = 0;
  const events = [];
  const resource = {
    get close() {
      reads += 1;
      if (reads !== 1) {
        throw new Error("Close was read twice");
      }
      return function () {
        events.push(this);
      };
    },
  };

  const result = usingSafeSync(resource, () => {
    events.push("use");
    return 42;
  });

  t.is(result, 42);
  t.is(reads, 1);
  t.deepEqual(events, ["use", resource]);
});
