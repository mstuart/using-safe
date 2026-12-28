function combinedError(useError, disposalError) {
  return new AggregateError(
    [useError, disposalError],
    "Resource use and disposal both failed",
    { cause: disposalError }
  );
}

function getSyncDisposer(resource) {
  const disposer = resource[Symbol.dispose];
  if (typeof disposer === "function") {
    return disposer;
  }

  const { close } = resource;
  if (typeof close === "function") {
    return close;
  }

  const { destroy } = resource;
  if (typeof destroy === "function") {
    return destroy;
  }

  throw new TypeError("Expected a synchronous disposal method");
}

async function asyncDispose(resource) {
  const asyncDisposer = resource[Symbol.asyncDispose];
  if (typeof asyncDisposer === "function") {
    await Reflect.apply(asyncDisposer, resource, []);
    return;
  }

  const disposer = resource[Symbol.dispose];
  if (typeof disposer === "function") {
    Reflect.apply(disposer, resource, []);
    return;
  }

  const { close } = resource;
  if (typeof close === "function") {
    await Reflect.apply(close, resource, []);
    return;
  }

  const { destroy } = resource;
  if (typeof destroy === "function") {
    await Reflect.apply(destroy, resource, []);
  }
}

/**
Safely use an async resource and dispose it when done.

@param {object} resource - The resource to use.
@param {(resource: object) => unknown} function_ - The function to run with the resource.
@returns {Promise<unknown>} The result of function_.
*/
export default async function usingSafe(resource, function_) {
  if (resource === null || resource === undefined) {
    throw new TypeError("Resource must not be null or undefined");
  }

  let useFailed = false;
  let useError;
  let result;
  try {
    result = await function_(resource);
  } catch (error) {
    useFailed = true;
    useError = error;
  }
  try {
    await asyncDispose(resource);
  } catch (error) {
    if (useFailed) {
      throw combinedError(useError, error);
    }
    throw error;
  }
  if (useFailed) {
    throw useError;
  }
  return result;
}

/**
Safely use a sync resource and dispose it when done.

@param {object} resource - The resource to use.
@param {(resource: object) => unknown} function_ - The function to run with the resource.
@returns {unknown} The result of function_.
*/
export function usingSafeSync(resource, function_) {
  if (resource === null || resource === undefined) {
    throw new TypeError("Resource must not be null or undefined");
  }

  const disposer = getSyncDisposer(resource);

  let useFailed = false;
  let useError;
  let result;
  try {
    result = function_(resource);
  } catch (error) {
    useFailed = true;
    useError = error;
  }
  try {
    Reflect.apply(disposer, resource, []);
  } catch (error) {
    if (useFailed) {
      throw combinedError(useError, error);
    }
    throw error;
  }
  if (useFailed) {
    throw useError;
  }
  return result;
}
