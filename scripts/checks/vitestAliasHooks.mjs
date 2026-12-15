export const resolve = (specifier, context, next) =>
  specifier === "vitest"
    ? {
        url: new URL("./vitestShim.mjs", import.meta.url).href,
        shortCircuit: true,
      }
    : next(specifier, context);
